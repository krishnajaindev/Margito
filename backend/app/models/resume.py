from pydantic import BaseModel
from typing import List, Dict, Optional


class ResumeIn(BaseModel):
    resume_text: str
    job_description: Optional[str] = None


class ResumeSubScores(BaseModel):
    keyword_match: float
    formatting_parseability: float
    section_completeness: float
    action_verb_usage: float
    quantified_impact: float


class ResumeOut(BaseModel):
    ats_score: float
    sub_scores: ResumeSubScores
    suggestions: List[str]
    matched_keywords: List[str]
    parsed_sections: Dict[str, str] = {}


class ResumeExtract(BaseModel):
    """Structured data pulled out of a resume file by the parser."""
    name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    summary: str = ""
    experience: List[str] = []
    education: List[str] = []
    education_fields: Dict[str, Optional[str]] = {}
    projects: List[dict] = []
    skills: List[str] = []
    certifications: List[str] = []
    languages: List[str] = []
    links: Dict[str, str] = {}
    # Extended sections
    achievements: List[str] = []
    leadership: List[str] = []
    training: List[str] = []
    publications: List[str] = []
    volunteer: List[str] = []
    interests: List[str] = []
    coursework: List[str] = []
    competitions: List[str] = []
    references: List[str] = []
    custom_sections: Dict[str, List[str]] = {}


class ResumeUploadOut(BaseModel):
    """Result of uploading a resume file: analysis + extracted text + structure."""
    analysis: ResumeOut
    resume_text: str
    structure: ResumeExtract


class ResumeGenerateIn(BaseModel):
    """Full user data for generating an ATS-optimized PDF resume."""
    name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin: str = ""
    github: str = ""
    website: str = ""
    title: str = ""
    summary: str = ""
    years_of_experience: Optional[int] = None
    experience: List[str] = []
    education: List[str] = []
    skills: List[str] = []
    projects: List[dict] = []
    certifications: List[str] = []
    languages: List[str] = []
    job_description: str = ""
    # Extended sections
    achievements: List[str] = []
    leadership: List[str] = []
    training: List[str] = []
    publications: List[str] = []
    volunteer: List[str] = []
    coursework: List[str] = []
    competitions: List[str] = []
    interests: List[str] = []
