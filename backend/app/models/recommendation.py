from pydantic import BaseModel
from typing import List

class RoleRecommendation(BaseModel):
    role_id: str
    title: str
    fit_score: float
    missing_skills: List[str]
    matched_skills: List[str]
    explanation: str

class RecommendationsOut(BaseModel):
    recommendations: List[RoleRecommendation]
