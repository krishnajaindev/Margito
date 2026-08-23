from pydantic import BaseModel, Field
from typing import List, Optional, Dict


class SkillRating(BaseModel):
    name: str
    proficiency: int = Field(..., ge=1, le=5)


class ProjectItem(BaseModel):
    name: str
    description: Optional[str] = None
    link: Optional[str] = None


class ProfileIn(BaseModel):
    name: str = Field(..., min_length=1)
    education_level: Optional[str] = None
    field_of_study: Optional[str] = None
    education_institution: Optional[str] = None
    graduation_year: Optional[int] = Field(default=None, ge=1950, le=2100)
    skills: List[SkillRating] = []
    interests: List[str] = []
    career_goal: Optional[str] = None
    resume_text: Optional[str] = None
    pinned_role: Optional[str] = None
    career_stage: Optional[str] = None
    years_of_experience: Optional[float] = Field(default=None, ge=0, le=60)
    current_job_title: Optional[str] = None
    target_seniority: Optional[str] = None
    work_mode: List[str] = []
    employment_type: List[str] = []
    availability: Optional[str] = None
    projects: List[ProjectItem] = []
    experience: List[str] = []
    summary: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    certifications: List[str] = []
    languages: List[str] = []
    links: Dict[str, str] = {}
    location: Optional[str] = None
    # Extended sections
    achievements: List[str] = []
    leadership: List[str] = []
    training: List[str] = []
    publications: List[str] = []
    volunteer: List[str] = []
    coursework: List[str] = []
    competitions: List[str] = []


class ProfileOut(ProfileIn):
    id: str
    normalized_skills: List[str] = []
    categories: List[str] = []
