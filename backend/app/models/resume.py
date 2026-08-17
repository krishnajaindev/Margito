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
    summary: str = ""
    experience: List[str] = []
    education: List[str] = []
    education_fields: Dict[str, Optional[str]] = {}
    projects: List[dict] = []
    skills: List[str] = []
    certifications: List[str] = []
    languages: List[str] = []
    links: Dict[str, str] = {}

class ResumeUploadOut(BaseModel):
    """Result of uploading a resume file: analysis + extracted text + structure."""
    analysis: ResumeOut
    resume_text: str
    structure: ResumeExtract
