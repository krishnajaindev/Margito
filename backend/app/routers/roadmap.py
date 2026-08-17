import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, RoadmapProgress, User
from ..deps import get_current_user
from ..models.roadmap import RoadmapOut, RoadmapProgressIn
from ..services.roadmap_generator import generate_roadmap_for_role

router = APIRouter(prefix="/roadmap", tags=["roadmap"])
logger = logging.getLogger(__name__)


async def _roadmap(db: AsyncSession, user_id: str, role_id: str, user_skills: list) -> RoadmapOut:
    roadmap = generate_roadmap_for_role(role_id, user_skills)

    progress = (
        await db.execute(
            select(RoadmapProgress).where(
                RoadmapProgress.user_id == user_id,
                RoadmapProgress.role_id == role_id,
            )
        )
    ).scalar_one_or_none()

    completed = (progress.completed or []) if progress and progress.completed else []
    stage_titles = [s["title"] for s in roadmap["stages"]]
    if stage_titles:
        roadmap["percent_complete"] = round(
            len([c for c in completed if c in stage_titles]) / len(stage_titles) * 100.0, 1
        )
    return RoadmapOut(**roadmap, completed=completed)


@router.get("/me", response_model=RoadmapOut)
async def get_my_roadmap(
    role_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        result = await db.execute(select(Profile).where(Profile.user_id == user.id))
        profile = result.scalar_one_or_none()
        if profile is None:
            raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
        return await _roadmap(db, user.id, role_id, [s["name"] for s in (profile.skills or [])])
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Roadmap fetch failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to load roadmap.")


@router.put("/me/progress", response_model=RoadmapOut)
async def update_roadmap_progress(
    payload: RoadmapProgressIn,
    role_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    progress = (
        await db.execute(
            select(RoadmapProgress).where(
                RoadmapProgress.user_id == user.id,
                RoadmapProgress.role_id == role_id,
            )
        )
    ).scalar_one_or_none()
    if progress is None:
        progress = RoadmapProgress(user_id=user.id, role_id=role_id, completed=list(payload.completed))
        db.add(progress)
    else:
        progress.completed = list(payload.completed)
    await db.commit()

    result = await db.execute(select(Profile).where(Profile.user_id == user.id))
    profile = result.scalar_one_or_none()
    user_skills = [s["name"] for s in (profile.skills or [])] if profile else []
    return await _roadmap(db, user.id, role_id, user_skills)
