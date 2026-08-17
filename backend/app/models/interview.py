from pydantic import BaseModel, Field, field_validator
from datetime import datetime
from typing import List, Dict, Optional


class InterviewCreate(BaseModel):
    role_id: Optional[str] = None
    interview_type: str = "mixed"

    @field_validator("interview_type")
    @classmethod
    def validate_type(cls, v: str) -> str:
        if v not in {"behavioral", "technical", "mixed"}:
            raise ValueError("interview_type must be one of: behavioral, technical, mixed")
        return v


class InterviewAnswer(BaseModel):
    answer: str = Field(..., min_length=1, max_length=4000)


class InterviewMessage(BaseModel):
    role: str  # "interviewer" | "candidate"
    content: str
    at: Optional[datetime] = None


class InterviewTurn(BaseModel):
    question: str
    answer: str


class InterviewSessionOut(BaseModel):
    id: str
    role_id: Optional[str] = None
    role_title: Optional[str] = None
    interview_type: Optional[str] = None
    status: str
    question_index: int = 0
    total_questions: int = 6
    current_question: Optional[str] = None
    transcript: List[InterviewMessage] = []
    report: Optional[dict] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


class InterviewAnswerOut(BaseModel):
    session_id: str
    question_index: int
    total_questions: int
    done: bool
    next_question: Optional[str] = None
    message: Optional[str] = None


class InterviewReportOut(BaseModel):
    overall_score: float
    competencies: Dict[str, float]
    strengths: List[str]
    gaps: List[str]
    suggestions: List[str]
