from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, User
from ..deps import get_current_user
from ..models.recommendation import RecommendationsOut, RoleRecommendation
from ..services.profile_text import build_profile_text
from ..services.recommendation_engine import (
    enhance_recommendations,
    recommend_roles,
    role_catalog,
)

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.get("/roles")
async def list_roles():
    """Public role catalog for frontend pickers."""
    return role_catalog()


def _to_out(recs: list) -> RecommendationsOut:
    return RecommendationsOut(
        recommendations=[
            RoleRecommendation(
                role_id=r["role_id"],
                title=r["title"],
                fit_score=round(r["score"] * 100, 1),
                missing_skills=r["missing"],
                matched_skills=r["matched"],
                explanation=r["explanation"],
            )
            for r in recs
        ]
    )


def _recommend_common(
    user_skills: list, interests: list, career_goal: str | None, profile_text: str | None
) -> list:
    return recommend_roles(
        user_skills,
        interests,
        profile_text=profile_text,
        career_goal=career_goal,
        top_k=5,
    )


async def _recommend_from_profile(db: AsyncSession, user_id: str) -> RecommendationsOut:
    result = await db.execute(select(Profile).where(Profile.user_id == user_id))
    profile = result.scalar_one_or_none()
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
    user_skills = [s["name"] for s in (profile.skills or []) if s.get("name")]
    interests = profile.interests or []
    profile_text = build_profile_text(profile)
    recs = _recommend_common(user_skills, interests, profile.career_goal, profile_text)
    recs = await enhance_recommendations(recs, user_skills, interests)
    return _to_out(recs)


@router.get("/me", response_model=RecommendationsOut)
async def get_my_recommendations(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await _recommend_from_profile(db, user.id)
