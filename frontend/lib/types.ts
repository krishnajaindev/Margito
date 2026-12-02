export interface SkillRating {
  name: string
  proficiency: number
}

export interface ProjectItem {
  name: string
  description?: string | null
  link?: string | null
}

export interface ProfileInput {
  name: string
  education_level?: string | null
  field_of_study?: string | null
  education_institution?: string | null
  graduation_year?: number | null
  skills: SkillRating[]
  interests: string[]
  career_goal?: string | null
  resume_text?: string | null
  pinned_role?: string | null
  career_stage?: string | null
  years_of_experience?: number | null
  current_job_title?: string | null
  target_seniority?: string | null
  work_mode?: string[]
  employment_type?: string[]
  availability?: string | null
  projects?: ProjectItem[]
  experience?: string[]
  summary?: string | null
  email?: string | null
  phone?: string | null
  certifications?: string[]
  languages?: string[]
  links?: Record<string, string>
  location?: string | null
  achievements?: string[]
  leadership?: string[]
  training?: string[]
  publications?: string[]
  volunteer?: string[]
  coursework?: string[]
  competitions?: string[]
}

export interface ProfileOutput extends ProfileInput {
  id: string
  normalized_skills: string[]
  categories: string[]
  pinned_role?: string | null
}

export interface RoleRecommendation {
  role_id: string
  title: string
  fit_score: number
  missing_skills: string[]
  matched_skills: string[]
  explanation: string
}

export interface RoadmapMilestone {
  title: string
  description: string
  skills: string[]
  resources: Array<{ title?: string; url: string }>
  estimated_hours: number
}

export interface Roadmap {
  role_id: string
  role_title: string
  stages: RoadmapMilestone[]
  percent_complete: number
  completed?: string[]
}

export interface ResumeAnalysis {
  ats_score: number
  sub_scores: {
    keyword_match: number
    formatting_parseability: number
    section_completeness: number
    action_verb_usage: number
    quantified_impact: number
  }
  suggestions: string[]
  matched_keywords: string[]
  parsed_sections: Record<string, string>
}

export interface ResumeExtract {
  name: string
  email: string
  phone: string
  location: string
  summary: string
  experience: string[]
  education: string[]
  education_fields: {
    education_level?: string | null
    field_of_study?: string | null
    education_institution?: string | null
    graduation_year?: string | null
  }
  projects: { name: string; description?: string; link?: string }[]
  skills: string[]
  certifications: string[]
  languages: string[]
  links: { linkedin: string; github: string; portfolio: string }
  achievements?: string[]
  leadership?: string[]
  training?: string[]
  publications?: string[]
  volunteer?: string[]
  interests?: string[]
  coursework?: string[]
  competitions?: string[]
  references?: string[]
  custom_sections?: Record<string, string[]>
}

export interface ResumeUploadResult {
  analysis: ResumeAnalysis
  resume_text: string
  structure: ResumeExtract
}

export interface JobMatch {
  id: string
  title: string
  company: string
  location: string
  url: string
  match_score: number
  explanation: string
  matched_skills: string[]
  missing_skills: string[]
  strengths?: string[]
  gaps?: string[]
  learning_path?: string[]
  employment_type?: string
  posted_at?: string
  source?: string
  employer_logo?: string
  employer_website?: string
  description?: string
  salary?: string
  min_salary?: number
  max_salary?: number
  is_remote?: boolean
  benefits?: string[]
}

export interface RoleInfo {
  id: string
  title: string
  description: string
  seniority: string
  category: string
  required_skills: string[]
  nice_to_have: string[]
}

export interface SkillCategory {
  name: string
  skills: string[]
}

export interface DashboardStats {
  profile_present: boolean
  profile_completeness: number
  roadmap_progress: number
  resume_strength: number
  match_strength: number
  interview_readiness: number
  interview_count: number
  interview_avg_score: number
  interview_latest_score: number
  pinned_role: string | null
  total_roles: number
  categories: number
  skills: number
  aliases: number
}

export interface ContentStats {
  roles: number
  categories: number
  skills: number
  resources: number
}

export interface InterviewMessage {
  role: string
  content: string
  at?: string | null
}

export interface InterviewSession {
  id: string
  role_id: string | null
  role_title: string | null
  interview_type: string | null
  status: string
  question_index: number
  total_questions: number
  current_question: string | null
  transcript: InterviewMessage[]
  report: Record<string, unknown> | null
  started_at?: string | null
  completed_at?: string | null
}

export interface InterviewAnswerResult {
  session_id: string
  question_index: number
  total_questions: number
  done: boolean
  next_question: string | null
  message?: string | null
}

export interface InterviewQuestionReview {
  question: string
  candidate_answer?: string
  evaluation: string
  score: number
  strengths: string
  improvements: string
  correctness?: string
}

export interface InterviewReport {
  summary?: string
  overall_score: number
  readiness_level?: string
  competencies: Record<string, number>
  question_breakdown?: InterviewQuestionReview[]
  strengths: string[]
  gaps: string[]
  suggestions: string[]
  verdict?: string
  interview_insights?: {
    what_went_well?: string
    what_to_improve?: string
    surprising_moments?: string
  }
  resume_alignment?: string
}

export interface PublicQuizQuestion {
  id: string
  index: number
  difficulty: 'easy' | 'medium' | 'hard' | string
  topic: string
  question: string
  options: string[]
}

export interface SkillVerificationStartResponse {
  attempt_id: string
  skill_name: string
  time_limit_sec: number
  pass_threshold: number
  total_questions: number
  difficulty_counts: Record<string, number>
  started_at: string
  questions: PublicQuizQuestion[]
}

export interface DifficultyMetric {
  total: number
  correct: number
  accuracy_pct: number
  avg_time_sec: number
}

export interface QuestionReviewItem {
  id: string
  index: number
  difficulty: string
  topic: string
  question: string
  options: string[]
  selected_index: number | null
  correct_index: number
  is_correct: boolean
  time_sec: number
  explanation: string
}

export interface SkillVerificationResult {
  attempt_id: string
  skill_name: string
  passed: boolean
  pass_threshold: number
  final_score: number
  weighted_score: number
  raw_score: number
  correct_count: number
  total_questions: number
  total_time_sec: number
  time_limit_sec: number
  avg_time_per_question_sec: number
  speed_index: number
  pace_rating: string
  mastery_tier: string
  suggested_proficiency: number
  tab_switches: number
  integrity_note?: string | null
  difficulty_breakdown: Record<string, DifficultyMetric>
  weak_topics: string[]
  question_review: QuestionReviewItem[]
  completed_at?: string | null
}

export interface SkillStatusItem {
  skill_name: string
  self_proficiency: number | null
  verified: boolean
  best_score: number | null
  latest_score: number | null
  attempts_count: number
  mastery_tier?: string | null
  suggested_proficiency?: number | null
  verified_at?: string | null
}

export interface SkillVerificationSummary {
  total_skills: number
  verified_count: number
  unverified_count: number
  verification_rate: number
  pass_threshold: number
  skills: SkillStatusItem[]
}

export interface SkillVerificationHistoryItem {
  attempt_id: string
  skill_name: string
  final_score: number
  raw_score: number
  passed: boolean
  total_time_sec: number
  mastery_tier: string
  completed_at?: string | null
}
