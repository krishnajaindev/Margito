from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class SkillVerificationStartRequest(BaseModel):
    skill_name: str = Field(..., min_length=1, max_length=120)


class PublicQuizQuestion(BaseModel):
    id: str
    index: int
    difficulty: str  # "easy" | "medium" | "hard"
    topic: str
    question: str
    options: List[str]


class SkillVerificationStartResponse(BaseModel):
    attempt_id: str
    skill_name: str
    time_limit_sec: int = 600
    pass_threshold: float = 85.0
    total_questions: int = 10
    difficulty_counts: Dict[str, int]
    started_at: datetime
    questions: List[PublicQuizQuestion]


class QuizAnswerItem(BaseModel):
    question_id: str
    selected_index: Optional[int] = Field(default=None, ge=0, le=3)
    time_ms: int = Field(default=0, ge=0, le=3_600_000)


class SkillVerificationSubmitRequest(BaseModel):
    answers: List[QuizAnswerItem]
    total_time_ms: int = Field(default=0, ge=0, le=3_600_000)
    tab_switches: int = Field(default=0, ge=0, le=100)


class DifficultyMetric(BaseModel):
    total: int
    correct: int
    accuracy_pct: float
    avg_time_sec: float


class QuestionReviewItem(BaseModel):
    id: str
    index: int
    difficulty: str
    topic: str
    question: str
    options: List[str]
    selected_index: Optional[int] = None
    correct_index: int
    is_correct: bool
    time_sec: float
    explanation: str


class SkillVerificationResult(BaseModel):
    attempt_id: str
    skill_name: str
    passed: bool
    pass_threshold: float = 85.0
    final_score: float
    weighted_score: float
    raw_score: float
    correct_count: int
    total_questions: int
    total_time_sec: float
    time_limit_sec: int = 600
    avg_time_per_question_sec: float
    speed_index: float
    pace_rating: str
    mastery_tier: str
    suggested_proficiency: int
    tab_switches: int = 0
    integrity_note: Optional[str] = None
    difficulty_breakdown: Dict[str, DifficultyMetric]
    weak_topics: List[str]
    question_review: List[QuestionReviewItem]
    completed_at: Optional[datetime] = None


class SkillStatusItem(BaseModel):
    skill_name: str
    self_proficiency: Optional[int] = None
    verified: bool
    best_score: Optional[float] = None
    latest_score: Optional[float] = None
    attempts_count: int = 0
    mastery_tier: Optional[str] = None
    suggested_proficiency: Optional[int] = None
    verified_at: Optional[datetime] = None


class SkillVerificationSummary(BaseModel):
    total_skills: int
    verified_count: int
    unverified_count: int
    verification_rate: float
    pass_threshold: float = 85.0
    skills: List[SkillStatusItem]


class SkillVerificationHistoryItem(BaseModel):
    attempt_id: str
    skill_name: str
    final_score: float
    raw_score: float
    passed: bool
    total_time_sec: float
    mastery_tier: str
    completed_at: Optional[datetime] = None
