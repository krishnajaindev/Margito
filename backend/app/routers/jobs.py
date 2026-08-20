import logging
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, SavedJob, User
from ..deps import get_current_user
from ..services.job_fetcher import search_and_match, search_jobs, auto_fetch_jobs
from ..services.job_matcher import match_jobs, seed_embeddings_for_jobs
from ..services.profile_text import build_profile_text

router = APIRouter(prefix="/jobs", tags=["jobs"])
logger = logging.getLogger(__name__)


class MatchIn(BaseModel):
    profile_text: str = ""
    top_k: int = Field(default=10, ge=1, le=50)


class LiveSearchIn(BaseModel):
    query: str = Field(min_length=1, max_length=200)
    location: str = ""
    page: int = Field(default=1, ge=1, le=10)
    top_k: int = Field(default=20, ge=1, le=50)


class SaveJobIn(BaseModel):
    job_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=200)
    company: str = Field(min_length=1, max_length=200)
    location: str = ""
    url: str = ""
    match_score: float = 0.0
    employment_type: str = ""
    posted_at: str = ""
    source: str = ""
    employer_logo: str = ""
    employer_website: str = ""
    description: str = ""
    salary: str = ""
    is_remote: bool = False
    benefits: list = []
    matched_skills: list = []
    missing_skills: list = []


async def _profile_text_for_user(db: AsyncSession, user_id: str) -> str:
    result = await db.execute(select(Profile).where(Profile.user_id == user_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
    text = build_profile_text(profile)
    if not text:
        raise HTTPException(status_code=400, detail="Your profile is empty. Complete onboarding first.")
    return text


async def _profile_skills_for_user(db: AsyncSession, user_id: str) -> list:
    result = await db.execute(select(Profile).where(Profile.user_id == user_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        return []
    return profile.normalized_skills or profile.skills or []


@router.post("/match")
async def jobs_match(
    payload: MatchIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        profile_text = payload.profile_text.strip()
        if not profile_text:
            profile_text = await _profile_text_for_user(db, user.id)
        matches = await match_jobs(db, profile_text, top_k=payload.top_k)
        return {"matches": matches}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Job match failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to match jobs.")


@router.get("/me")
async def jobs_for_me(
    top_k: int = Query(default=10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        profile_text = await _profile_text_for_user(db, user.id)
        matches = await match_jobs(db, profile_text, top_k=top_k)
        return {"matches": matches}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Jobs fetch failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to load jobs.")


@router.post("/live-search")
async def live_job_search(
    payload: LiveSearchIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        profile_skills = await _profile_skills_for_user(db, user.id)
        profile_text = ""
        if not profile_skills:
            try:
                profile_text = await _profile_text_for_user(db, user.id)
            except HTTPException:
                pass

        matches = await search_and_match(
            query=payload.query,
            profile_text=profile_text,
            profile_skills=profile_skills or None,
            location=payload.location,
            page=payload.page,
            top_k=payload.top_k,
        )
        return {"matches": matches, "total": len(matches)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Live job search failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to search jobs.")


@router.get("/search")
async def search_jobs_public(
    q: str = Query(min_length=1, max_length=200),
    location: str = Query(default=""),
    page: int = Query(default=1, ge=1, le=10),
):
    try:
        jobs = await search_jobs(q, location=location, page=page)
        return {"jobs": jobs, "total": len(jobs)}
    except Exception as exc:
        logger.warning("Job search failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to search jobs.")


@router.get("/auto-fetch")
async def auto_fetch(
    top_k: int = Query(default=100, ge=1, le=150),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        result = await db.execute(select(Profile).where(Profile.user_id == user.id))
        profile = result.scalar_one_or_none()
        if profile is None:
            raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")

        profile_data = {
            "skills": profile.normalized_skills or profile.skills or [],
            "interests": profile.interests or [],
            "location": profile.location or "",
            "work_mode": profile.work_mode or [],
            "employment_type": profile.employment_type or [],
            "target_seniority": profile.target_seniority or "",
            "career_stage": profile.career_stage or "",
            "years_of_experience": profile.years_of_experience or 0,
            "current_job_title": profile.current_job_title or "",
            "field_of_study": profile.field_of_study or "",
            "career_goal": profile.career_goal or "",
        }

        matches = await auto_fetch_jobs(profile_data, top_k=top_k)
        return {"matches": matches, "total": len(matches)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Auto-fetch failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch jobs.")


@router.post("/save")
async def save_job(
    payload: SaveJobIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        existing = await db.execute(
            select(SavedJob).where(
                SavedJob.user_id == user.id,
                SavedJob.url == payload.url,
            )
        )
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Job already saved.")

        saved = SavedJob(
            user_id=user.id,
            job_id=payload.job_id,
            title=payload.title,
            company=payload.company,
            location=payload.location,
            url=payload.url,
            match_score=payload.match_score,
            employment_type=payload.employment_type,
            posted_at=payload.posted_at,
            source=payload.source,
            employer_logo=payload.employer_logo,
            employer_website=payload.employer_website,
            description=payload.description,
            salary=payload.salary,
            is_remote=payload.is_remote,
            benefits=payload.benefits,
            matched_skills=payload.matched_skills,
            missing_skills=payload.missing_skills,
        )
        db.add(saved)
        await db.commit()
        return {"saved": True, "id": saved.id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Save job failed: %s", exc)
        await db.rollback()
        raise HTTPException(status_code=500, detail="Failed to save job.")


@router.delete("/save")
async def unsave_job(
    url: str = Query(..., min_length=1),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        result = await db.execute(
            select(SavedJob).where(
                SavedJob.user_id == user.id,
                SavedJob.url == url,
            )
        )
        saved = result.scalar_one_or_none()
        if not saved:
            raise HTTPException(status_code=404, detail="Saved job not found.")
        await db.delete(saved)
        await db.commit()
        return {"saved": False}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Unsave job failed: %s", exc)
        await db.rollback()
        raise HTTPException(status_code=500, detail="Failed to unsave job.")


@router.get("/saved")
async def list_saved_jobs(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        result = await db.execute(
            select(SavedJob)
            .where(SavedJob.user_id == user.id)
            .order_by(SavedJob.saved_at.desc())
        )
        jobs = result.scalars().all()
        return {"saved": [
            {
                "id": j.job_id,
                "title": j.title,
                "company": j.company,
                "location": j.location,
                "url": j.url,
                "match_score": j.match_score or 0.0,
                "explanation": f"Saved on {j.saved_at.strftime('%b %d')}" if j.saved_at else "",
                "matched_skills": j.matched_skills or [],
                "missing_skills": j.missing_skills or [],
                "employment_type": j.employment_type or "",
                "posted_at": j.posted_at or "",
                "source": j.source or "",
                "employer_logo": j.employer_logo or "",
                "employer_website": j.employer_website or "",
                "description": j.description or "",
                "salary": j.salary or "",
                "is_remote": j.is_remote or False,
                "benefits": j.benefits or [],
            }
            for j in jobs
        ]}
    except Exception as exc:
        logger.warning("List saved jobs failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to load saved jobs.")


@router.post("/seed-embeddings")
async def jobs_seed_embeddings(
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        updated = await seed_embeddings_for_jobs(db, force=force)
        return {"updated": updated}
    except Exception as exc:
        logger.warning("Seed embeddings failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to seed embeddings.")
