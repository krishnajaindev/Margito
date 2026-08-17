from pydantic import BaseModel
from typing import List

class Milestone(BaseModel):
    title: str
    description: str
    skills: List[str]
    resources: List[dict]
    estimated_hours: int

class RoadmapOut(BaseModel):
    role_id: str
    role_title: str
    stages: List[Milestone]
    percent_complete: float = 0.0
    completed: List[str] = []


class RoadmapProgressIn(BaseModel):
    completed: List[str] = []
