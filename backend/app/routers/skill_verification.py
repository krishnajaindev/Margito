from datetime import datetime, timezone
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, SkillVerificationAttempt, User
from ..deps import get_current_user
from ..models.skill_verification import (
    SkillStatusItem,
    SkillVerificationHistoryItem,
    SkillVerificationResult,
    SkillVerificationStartRequest,
    SkillVerificationStartResponse,
    SkillVerificationSubmitRequest,
    SkillVerificationSummary,
)
from ..services.skill_verification_service import (
    PASS_THRESHOLD,
    TARGET_DIFFICULTY_COUNTS,
    TIME_LIMIT_SEC,
    evaluate_skill_quiz,
    generate_skill_quiz,
    normalize_skill_key,
    strip_answers_for_client,
)

router = APIRouter(prefix="/skills/verification", tags=["skill-verification"])


@router.get("/status", response_model=SkillVerificationSummary)
async def get_verification_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return every skill on the user's profile with its verified / not-verified status."""
    profile = (
        await db.execute(select(Profile).where(Profile.user_id == user.id))
    ).scalar_one_or_none()

    attempts = (
        await db.execute(
            select(SkillVerificationAttempt)
            .where(
                SkillVerificationAttempt.user_id == user.id,
                SkillVerificationAttempt.status == "completed",
            )
            .order_by(SkillVerificationAttempt.completed_at.desc())
        )
    ).scalars().all()

    by_key: Dict[str, List[SkillVerificationAttempt]] = {}
    for att in attempts:
        by_key.setdefault(att.skill_key, []).append(att)

    # Collect unique skills from profile (preserving order & self-rated proficiency)
    skill_entries: List[tuple[str, int | None]] = []
    seen_keys: set[str] = set()
    if profile:
        for s in profile.skills or []:
            if isinstance(s, dict):
                name = str(s.get("name") or "").strip()
                prof = s.get("proficiency")
                prof_int = int(prof) if isinstance(prof, (int, float)) else None
            else:
                name = str(s).strip()
                prof_int = None
            key = normalize_skill_key(name)
            if name and key not in seen_keys:
                seen_keys.add(key)
                skill_entries.append((name, prof_int))

        for ns in profile.normalized_skills or []:
            name = str(ns).strip()
            key = normalize_skill_key(name)
            if name and key not in seen_keys:
                seen_keys.add(key)
                skill_entries.append((name, None))

    # Also include any verified/attempted skill not currently listed in profile
    for key, att_list in by_key.items():
        if key not in seen_keys and att_list:
            seen_keys.add(key)
            skill_entries.append((att_list[0].skill_name, None))

    items: List[SkillStatusItem] = []
    verified_count = 0
    for name, self_prof in skill_entries:
        key = normalize_skill_key(name)
        history = by_key.get(key, [])
        if not history:
            items.append(
                SkillStatusItem(
                    skill_name=name,
                    self_proficiency=self_prof,
                    verified=False,
                    attempts_count=0,
                )
            )
            continue

        best_att = max(history, key=lambda a: float(a.final_score or 0.0))
        latest_att = history[0]
        passed_atts = [a for a in history if a.passed]
        is_verified = len(passed_atts) > 0
        if is_verified:
            verified_count += 1
        best_analytics = best_att.analytics or {}

        items.append(
            SkillStatusItem(
                skill_name=name,
                self_proficiency=self_prof,
                verified=is_verified,
                best_score=round(float(best_att.final_score or 0.0), 1),
                latest_score=round(float(latest_att.final_score or 0.0), 1),
                attempts_count=len(history),
                mastery_tier=best_analytics.get("mastery_tier"),
                suggested_proficiency=best_analytics.get("suggested_proficiency"),
                verified_at=passed_atts[0].completed_at if passed_atts else None,
            )
        )

    total = len(items)
    rate = round((verified_count / total) * 100.0, 1) if total > 0 else 0.0

    return SkillVerificationSummary(
        total_skills=total,
        verified_count=verified_count,
        unverified_count=total - verified_count,
        verification_rate=rate,
        pass_threshold=PASS_THRESHOLD,
        skills=items,
    )


@router.post("/start", response_model=SkillVerificationStartResponse, status_code=201)
async def start_verification_quiz(
    payload: SkillVerificationStartRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Generate a fresh 10-question (3 Easy, 4 Medium, 3 Hard) non-repeating quiz."""
    skill_name = payload.skill_name.strip()
    skill_key = normalize_skill_key(skill_name)
    if not skill_key:
        raise HTTPException(status_code=400, detail="Please provide a valid skill name.")

    # Gather previously asked questions for this user + skill so none repeat
    prev_attempts = (
        await db.execute(
            select(SkillVerificationAttempt)
            .where(
                SkillVerificationAttempt.user_id == user.id,
                SkillVerificationAttempt.skill_key == skill_key,
            )
            .order_by(SkillVerificationAttempt.started_at.desc())
            .limit(5)
        )
    ).scalars().all()

    previously_asked: List[str] = []
    for att in prev_attempts:
        for q in att.questions or []:
            stem = q.get("question")
            if stem:
                previously_asked.append(str(stem))

    profile = (
        await db.execute(select(Profile).where(Profile.user_id == user.id))
    ).scalar_one_or_none()
    cand_ctx = {"pinned_role": profile.pinned_role} if profile and profile.pinned_role else {}

    questions = await generate_skill_quiz(
        skill_name=skill_name,
        previously_asked=previously_asked,
        candidate_context=cand_ctx,
    )

    attempt = SkillVerificationAttempt(
        user_id=user.id,
        skill_name=skill_name,
        skill_key=skill_key,
        status="in_progress",
        questions=questions,
        answers=[],
        time_limit_sec=TIME_LIMIT_SEC,
        started_at=datetime.now(timezone.utc),
    )
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)

    return SkillVerificationStartResponse(
        attempt_id=attempt.id,
        skill_name=attempt.skill_name,
        time_limit_sec=TIME_LIMIT_SEC,
        pass_threshold=PASS_THRESHOLD,
        total_questions=len(questions),
        difficulty_counts=dict(TARGET_DIFFICULTY_COUNTS),
        started_at=attempt.started_at,
        questions=strip_answers_for_client(questions),
    )


@router.post("/{attempt_id}/submit", response_model=SkillVerificationResult)
async def submit_verification_quiz(
    attempt_id: str,
    payload: SkillVerificationSubmitRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Grade the submitted quiz, compute weighted & timing analytics, and persist verification."""
    attempt = (
        await db.execute(
            select(SkillVerificationAttempt).where(
                SkillVerificationAttempt.id == attempt_id,
                SkillVerificationAttempt.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise HTTPException(status_code=404, detail="Verification attempt not found.")
    if attempt.status == "completed" and attempt.analytics:
        return SkillVerificationResult(
            attempt_id=attempt.id,
            skill_name=attempt.skill_name,
            completed_at=attempt.completed_at,
            **attempt.analytics,
        )

    now = datetime.now(timezone.utc)
    server_elapsed: float | None = None
    if attempt.started_at:
        started = attempt.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        server_elapsed = max(0.0, (now - started).total_seconds())

    ans_dicts = [a.model_dump() for a in payload.answers]
    analytics = evaluate_skill_quiz(
        questions=list(attempt.questions or []),
        submitted_answers=ans_dicts,
        total_time_ms=payload.total_time_ms,
        tab_switches=payload.tab_switches,
        server_elapsed_sec=server_elapsed,
    )

    attempt.answers = ans_dicts
    attempt.raw_score = analytics["raw_score"]
    attempt.weighted_score = analytics["weighted_score"]
    attempt.final_score = analytics["final_score"]
    attempt.passed = analytics["passed"]
    attempt.total_time_ms = int(analytics["total_time_sec"] * 1000)
    attempt.tab_switches = payload.tab_switches
    attempt.analytics = analytics
    attempt.status = "completed"
    attempt.completed_at = now

    await db.commit()
    await db.refresh(attempt)

    return SkillVerificationResult(
        attempt_id=attempt.id,
        skill_name=attempt.skill_name,
        completed_at=attempt.completed_at,
        **analytics,
    )


@router.get("/history", response_model=List[SkillVerificationHistoryItem])
async def get_verification_history(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List past completed skill verification attempts for the authenticated user."""
    rows = (
        await db.execute(
            select(SkillVerificationAttempt)
            .where(
                SkillVerificationAttempt.user_id == user.id,
                SkillVerificationAttempt.status == "completed",
            )
            .order_by(SkillVerificationAttempt.completed_at.desc())
            .limit(30)
        )
    ).scalars().all()

    return [
        SkillVerificationHistoryItem(
            attempt_id=r.id,
            skill_name=r.skill_name,
            final_score=round(float(r.final_score or 0.0), 1),
            raw_score=round(float(r.raw_score or 0.0), 1),
            passed=bool(r.passed),
            total_time_sec=round(float(r.total_time_ms or 0) / 1000.0, 1),
            mastery_tier=(r.analytics or {}).get("mastery_tier", "Completed"),
            completed_at=r.completed_at,
        )
        for r in rows
    ]
