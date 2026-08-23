from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import get_db
from ..db_models import Profile, User
from ..deps import get_current_user
from ..models.profile import ProfileIn, ProfileOut
from ..services.recommendation_engine import role_catalog
from ..services.skill_extraction import normalize_skills

router = APIRouter(prefix="/profiles", tags=["profiles"])


class PinnedRoleIn(BaseModel):
    pinned_role: str


def _profile_out(p: Profile) -> ProfileOut:
    return ProfileOut(
        id=p.id,
        name=p.name or "",
        education_level=p.education_level,
        field_of_study=p.field_of_study,
        education_institution=p.education_institution,
        graduation_year=p.graduation_year,
        skills=p.skills or [],
        interests=p.interests or [],
        career_goal=p.career_goal,
        resume_text=p.resume_text,
        pinned_role=p.pinned_role,
        career_stage=p.career_stage,
        years_of_experience=p.years_of_experience,
        current_job_title=p.current_job_title,
        target_seniority=p.target_seniority,
        work_mode=p.work_mode or [],
        employment_type=p.employment_type or [],
        availability=p.availability,
        projects=p.projects or [],
        experience=p.experience or [],
        summary=p.summary,
        email=p.email,
        phone=p.phone,
        certifications=p.certifications or [],
        languages=p.languages or [],
        links=p.links or {},
        normalized_skills=p.normalized_skills or [],
        categories=p.categories or [],
        location=p.location,
        achievements=p.achievements or [],
        leadership=p.leadership or [],
        training=p.training or [],
        publications=p.publications or [],
        volunteer=p.volunteer or [],
        coursework=p.coursework or [],
        competitions=p.competitions or [],
    )


async def _get_profile(db: AsyncSession, user_id: str) -> Profile | None:
    result = await db.execute(select(Profile).where(Profile.user_id == user_id))
    return result.scalar_one_or_none()


def _apply_payload(profile: Profile, payload: ProfileIn) -> None:
    """Copy a validated ProfileIn onto a Profile ORM row (shared by POST/PUT)."""
    skill_names = [s.name for s in payload.skills]
    normalized, categories = normalize_skills(skill_names)

    profile.name = payload.name
    profile.education_level = payload.education_level
    profile.field_of_study = payload.field_of_study
    profile.education_institution = payload.education_institution
    profile.graduation_year = payload.graduation_year
    profile.skills = [s.model_dump() for s in payload.skills]
    profile.interests = payload.interests
    profile.career_goal = payload.career_goal
    if payload.resume_text is not None:
        profile.resume_text = payload.resume_text
    if payload.pinned_role is not None:
        profile.pinned_role = payload.pinned_role
    profile.career_stage = payload.career_stage
    profile.years_of_experience = payload.years_of_experience
    profile.current_job_title = payload.current_job_title
    profile.target_seniority = payload.target_seniority
    profile.work_mode = payload.work_mode
    profile.employment_type = payload.employment_type
    profile.availability = payload.availability
    profile.projects = [p.model_dump() for p in payload.projects]
    profile.experience = payload.experience
    if payload.summary is not None:
        profile.summary = payload.summary
    if payload.email is not None:
        profile.email = payload.email
    if payload.phone is not None:
        profile.phone = payload.phone
    profile.certifications = payload.certifications
    profile.languages = payload.languages
    profile.links = payload.links
    profile.normalized_skills = normalized
    profile.categories = categories
    profile.location = payload.location
    profile.achievements = payload.achievements
    profile.leadership = payload.leadership
    profile.training = payload.training
    profile.publications = payload.publications
    profile.volunteer = payload.volunteer
    profile.coursework = payload.coursework
    profile.competitions = payload.competitions


@router.get("/me", response_model=ProfileOut)
async def get_my_profile(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    profile = await _get_profile(db, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
    return _profile_out(profile)


@router.put("/me", response_model=ProfileOut)
async def upsert_my_profile(
    payload: ProfileIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    profile = await _get_profile(db, user.id)
    if profile is None:
        profile = Profile(user_id=user.id, name=payload.name)
        db.add(profile)

    _apply_payload(profile, payload)

    await db.commit()
    await db.refresh(profile)
    return _profile_out(profile)


@router.put("/me/pinned-role", response_model=ProfileOut)
async def set_pinned_role(
    payload: PinnedRoleIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    profile = await _get_profile(db, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
    valid_ids = {r["id"] for r in role_catalog()}
    if payload.pinned_role not in valid_ids:
        raise HTTPException(status_code=400, detail="Unknown role id.")
    profile.pinned_role = payload.pinned_role
    await db.commit()
    await db.refresh(profile)
    return _profile_out(profile)


@router.delete("/me/pinned-role", response_model=ProfileOut)
async def clear_pinned_role(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    profile = await _get_profile(db, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="No profile found. Complete onboarding first.")
    profile.pinned_role = None
    await db.commit()
    await db.refresh(profile)
    return _profile_out(profile)


@router.post("/", response_model=ProfileOut, status_code=status.HTTP_201_CREATED)
async def create_profile(
    payload: ProfileIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Upsert-style create: identical to PUT /me but returns 201 on first creation."""
    profile = await _get_profile(db, user.id)
    is_new = profile is None
    if profile is None:
        profile = Profile(user_id=user.id, name=payload.name)
        db.add(profile)

    _apply_payload(profile, payload)

    await db.commit()
    await db.refresh(profile)
    response = _profile_out(profile)
    return response
