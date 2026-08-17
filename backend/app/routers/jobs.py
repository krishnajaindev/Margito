import logging
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, User
from ..deps import get_current_user
from ..services.job_fetcher import search_and_match, search_jobs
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
