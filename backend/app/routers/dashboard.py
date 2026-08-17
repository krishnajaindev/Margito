"""
Aggregated dashboard metrics for the authenticated user.

Computes, from real saved data (no hardcoded demo numbers):
- profile completeness: fraction of key profile fields filled (weighted)
- roadmap progress: completed stages vs generated roadmap for the pinned role
- resume strength: ATS score from the resume analysis
- match strength: best job-match score for the user's profile (cached 5 min)
- interview stats: completed count, latest score, average score from real sessions
- interview readiness: composite of the above
"""
import asyncio
import logging
import time
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import InterviewSession, Profile, RoadmapProgress, User
from ..deps import get_current_user
from ..services.job_matcher import match_jobs
from ..services.profile_text import build_profile_text
from ..services.recommendation_engine import count_roles
from ..services.roadmap_generator import generate_roadmap_for_role
from ..services.skill_extraction import taxonomy_stats

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
logger = logging.getLogger(__name__)

_MATCH_TTL = 300  # 5 minutes


class _TTLCache:
    """Simple per-key TTL cache — no external deps."""

    def __init__(self, ttl: int = 300):
        self._ttl = ttl
        self._store: dict[str, tuple[float, float]] = {}

    def get(self, key: str) -> float | None:
        entry = self._store.get(key)
        if entry and time.monotonic() - entry[0] < self._ttl:
            return entry[1]
        return None

    def set(self, key: str, value: float) -> None:
        self._store[key] = (time.monotonic(), value)


_match_cache = _TTLCache(ttl=_MATCH_TTL)


def _clamp(x: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, float(x)))


def _pct(x: float) -> float:
    return round(_clamp(x), 1)


def _completeness(profile: Profile) -> float:
    fields = [
        bool(profile.name),
        bool(profile.education_level),
        bool(profile.field_of_study),
        bool(profile.skills),
        bool(profile.interests),
        bool(profile.career_goal),
        bool(profile.resume_text),
        bool(profile.career_stage),
        profile.years_of_experience is not None,
        bool(profile.current_job_title),
        bool(profile.target_seniority),
        bool(profile.work_mode),
        bool(profile.employment_type),
        bool(profile.projects),
        bool(profile.certifications),
        bool(profile.languages),
    ]
    return round(sum(fields) / len(fields) * 100.0, 1)


async def _roadmap_progress(db: AsyncSession, user_id: str, profile: Profile) -> float:
    if not profile.pinned_role:
        return 0.0
    user_skills = [s.get("name") for s in (profile.skills or []) if s.get("name")]
    roadmap = generate_roadmap_for_role(profile.pinned_role, user_skills)
    stage_titles = [s["title"] for s in roadmap.get("stages", [])]
    if not stage_titles:
        return 0.0
    row = (
        await db.execute(
            select(RoadmapProgress).where(
                RoadmapProgress.user_id == user_id,
                RoadmapProgress.role_id == profile.pinned_role,
            )
        )
    ).scalar_one_or_none()
    completed = (row.completed or []) if row and row.completed else []
    done = [c for c in completed if c in stage_titles]
    return round(len(done) / len(stage_titles) * 100.0, 1)


def _resume_strength(profile: Profile) -> float:
    analysis = profile.resume_analysis or {}
    ats = analysis.get("ats_score")
    if isinstance(ats, (int, float)):
        return _pct(ats)
    return 0.0


async def _match_strength(db: AsyncSession, profile: Profile) -> float:
    cache_key = f"{profile.user_id}:{profile.pinned_role or 'none'}"
    cached = _match_cache.get(cache_key)
    if cached is not None:
        return cached
    try:
        text = build_profile_text(profile)
        if not text:
            return 0.0
        matches = await match_jobs(db, text, top_k=1)
        if matches:
            val = _pct(matches[0].get("match_score", 0.0))
            _match_cache.set(cache_key, val)
            return val
    except Exception:  # noqa: BLE001 - dashboard must never fail
        pass
    return 0.0


async def _interview_stats(db: AsyncSession, user_id: str) -> dict:
    """Return real interview stats from completed sessions."""
    result = await db.execute(
        select(InterviewSession).where(
            InterviewSession.user_id == user_id,
            InterviewSession.status == "completed",
        )
    )
    sessions = list(result.scalars().all())
    count = len(sessions)
    if count == 0:
        return {
            "interview_count": 0,
            "interview_avg_score": 0.0,
            "interview_latest_score": 0.0,
        }

    scores = []
    for s in sessions:
        report = s.report or {}
        score = report.get("overall_score")
        if isinstance(score, (int, float)):
            scores.append(float(score))

    avg = round(sum(scores) / len(scores), 1) if scores else 0.0
    latest = round(scores[-1], 1) if scores else 0.0
    return {
        "interview_count": count,
        "interview_avg_score": avg,
        "interview_latest_score": latest,
    }


@router.get("/me")
async def dashboard_me(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    result = await db.execute(select(Profile).where(Profile.user_id == user.id))
    profile = result.scalar_one_or_none()

    if profile is None:
        return {
            "profile_present": False,
            "profile_completeness": 0.0,
            "roadmap_progress": 0.0,
            "resume_strength": 0.0,
            "match_strength": 0.0,
            "interview_readiness": 0.0,
            "interview_count": 0,
            "interview_avg_score": 0.0,
            "interview_latest_score": 0.0,
            "pinned_role": None,
            "total_roles": count_roles(),
            **taxonomy_stats(),
        }

    completeness = _completeness(profile)
    resume = _resume_strength(profile)
    roadmap, match, iv = await asyncio.gather(
        _roadmap_progress(db, user.id, profile),
        _match_strength(db, profile),
        _interview_stats(db, user.id),
    )

    if iv["interview_count"] > 0:
        readiness = round(
            iv["interview_avg_score"] * 0.50
            + resume * 0.20
            + match * 0.20
            + roadmap * 0.10,
            1,
        )
    else:
        readiness = round((resume + match + roadmap) / 3.0, 1)

    return {
        "profile_present": True,
        "profile_completeness": completeness,
        "roadmap_progress": roadmap,
        "resume_strength": resume,
        "match_strength": match,
        "interview_readiness": readiness,
        "interview_count": iv["interview_count"],
        "interview_avg_score": iv["interview_avg_score"],
        "interview_latest_score": iv["interview_latest_score"],
        "pinned_role": profile.pinned_role,
        "total_roles": count_roles(),
        **taxonomy_stats(),
    }
