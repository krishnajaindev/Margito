"""
AI interview engine: a realistic, adaptive conversational agent that conducts
a live mock interview grounded in the candidate's profile, skills, resume,
experience, and projects.

Works seamlessly in both text and voice modes, uses proper multi-turn chat
context with Groq (primary) -> Gemini (fallback), and degrades to a
profile-aware, non-repetitive rule-based interviewer if all LLM providers
are unavailable.
"""
import json
import logging
import re
from pathlib import Path
from typing import Dict, List, Optional

from .llm_client import llm_complete, llm_json

logger = logging.getLogger("margito.interview")

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
ROLES_PATH = DATA_DIR / "role_requirements.json"

COMPLETE_MARKER = "[INTERVIEW COMPLETE]"
_SENTENCE_ENDINGS = re.compile(r"(?<=[.!?])\s+")

# Safety cap to prevent runaway sessions. The AI decides when to end before this.
SOFT_MAX_QUESTIONS = 25

BEHAVIORAL_BANK = [
    "Tell me about a challenging project or technical problem you handled. What was your approach and what was the outcome?",
    "Describe a time you worked on a team and ran into a disagreement or bottleneck. How did you resolve it?",
    "Tell me about a time you received tough or unexpected feedback. What did you change as a result?",
    "Walk me through a tight deadline or high-pressure situation you faced. How did you prioritize?",
    "What is one technical or career goal you set for yourself recently, and how did you work toward it?",
    "Why are you excited about this role, and what makes your background a strong fit?",
]

TECHNICAL_BANK = {
    "backend_dev": [
        "Explain how you would design the database schema and APIs for a scalable web application.",
        "What is the difference between a synchronous API endpoint and a background worker? When would you use each?",
        "How would you diagnose and optimize a slow SQL query in production?",
        "Explain REST vs GraphQL and when you would pick one over the other.",
        "How do you handle authentication, authorization, and rate limiting in a web API?",
        "Describe a tricky backend bug you fixed (or would expect to encounter) and how you traced the root cause.",
    ],
    "frontend_dev": [
        "Explain the difference between controlled and uncontrolled components in React and when you'd use each.",
        "How would you diagnose and improve the initial load time and rendering performance of a web app?",
        "How do you structure state management in a growing frontend codebase?",
        "How do you approach accessibility and responsive design across devices?",
        "Walk me through how you debug a subtle UI or state synchronization bug.",
        "How do you structure API calls, caching, and error states on the frontend?",
    ],
    "fullstack_dev": [
        "Walk me through how data flows from the browser to the database and back in a full-stack app you've built.",
        "How do you decide what logic belongs on the frontend versus the backend?",
        "How would you handle authentication securely between a Next.js or React frontend and a REST API?",
        "How do you debug an issue when you're not sure if the bug is in the UI, API, or database?",
        "How would you design a feature that needs real-time updates across clients?",
    ],
    "software_engineer": [
        "Walk me through a system or feature you designed from scratch — what trade-offs did you consider?",
        "How do you approach debugging a complex bug you cannot reproduce locally at first?",
        "Explain a data structure or algorithm choice you made in a project and why it mattered.",
        "How do you write code so that teammates can easily test, review, and maintain it?",
        "How would you scale a service that starts slowing down as traffic grows 10x?",
    ],
    "data_scientist": [
        "Walk me through how you approach a new data science problem from raw data to a deployed insight or model.",
        "Explain the bias-variance tradeoff and how it guides your model selection.",
        "How do you handle missing, noisy, or imbalanced data in practice?",
        "Describe how you would design and interpret an A/B test for a product change.",
        "Explain overfitting and the concrete techniques you use to prevent and detect it.",
        "How do you communicate complex analytical findings to non-technical stakeholders?",
    ],
    "ml_engineer": [
        "Describe the full lifecycle of taking a machine learning model from experimentation to production.",
        "How would you reduce inference latency for a real-time ML service?",
        "What is data or model drift, and how would you monitor and respond to it in production?",
        "How do you evaluate whether a model improvement offline will actually improve production metrics?",
        "Explain how you would containerize, version, and scale an ML inference pipeline.",
    ],
    "devops_engineer": [
        "Explain how you would design a CI/CD pipeline with safe rollbacks.",
        "How do you handle secrets management and least-privilege access in the cloud?",
        "Describe how you would debug a service that is running but returning intermittent 5xx errors.",
        "Explain Infrastructure as Code and the trade-offs of tools you've used or studied.",
        "How do you design monitoring, logging, and alerting so teams catch real issues without alert fatigue?",
    ],
}

GENERIC_TECH_BANK = [
    "Walk me through a technical project you are proud of — what problem did it solve, and how did you architect it?",
    "Describe a tough technical bug or bottleneck you ran into recently and how you debugged it.",
    "Explain a technical trade-off you had to make (for example, speed vs. maintainability, or SQL vs. NoSQL).",
    "How do you test and validate your work before shipping it?",
    "What new technology or concept are you currently learning, and how have you applied it so far?",
]

MIXED_BANK = {
    "backend_dev": ["Walk me through your most recent backend project from API design to deployment."],
    "frontend_dev": ["Walk me through a frontend feature you built, from requirements to shipping."],
    "fullstack_dev": ["Walk me through a full-stack application you built, covering both UI and backend decisions."],
    "software_engineer": ["Walk me through the most complex software project you've built and the key engineering decisions you made."],
    "data_scientist": ["Walk me through an analysis or modeling project you did, from question to measurable insight."],
    "ml_engineer": ["Walk me through a model you built from data preparation to evaluation and serving."],
    "devops_engineer": ["Walk me through an infrastructure or automation improvement you planned and executed."],
}

FILLER_WORDS = ["um", "uh", "like", "basically", "you know", "kind of", "sort of"]

# Common natural-language aliases -> role_requirements.json IDs (checked against ROLES at runtime)
_ROLE_SYNONYMS = {
    "software engineer": ["software_engineer", "swe", "fullstack_dev", "backend_dev"],
    "sde": ["software_engineer", "backend_dev", "fullstack_dev"],
    "full stack": ["fullstack_dev", "full_stack_dev", "software_engineer"],
    "fullstack": ["fullstack_dev", "full_stack_dev", "software_engineer"],
    "backend": ["backend_dev", "software_engineer"],
    "back end": ["backend_dev", "software_engineer"],
    "frontend": ["frontend_dev", "software_engineer"],
    "front end": ["frontend_dev", "software_engineer"],
    "data scientist": ["data_scientist", "data_analyst"],
    "data analyst": ["data_analyst", "data_scientist"],
    "machine learning": ["ml_engineer", "ai_engineer", "data_scientist"],
    "ml engineer": ["ml_engineer", "ai_engineer"],
    "ai engineer": ["ai_engineer", "ml_engineer"],
    "devops": ["devops_engineer", "cloud_engineer"],
    "cloud engineer": ["cloud_engineer", "devops_engineer"],
    "android": ["android_dev", "mobile_dev"],
    "ios": ["ios_dev", "mobile_dev"],
    "mobile": ["mobile_dev", "android_dev", "ios_dev"],
    "cybersecurity": ["security_engineer", "cybersecurity_analyst"],
    "product manager": ["product_manager"],
}


def _load_roles() -> List[Dict]:
    if not ROLES_PATH.exists():
        return []
    with open(ROLES_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, list) else []


ROLES = _load_roles()


def role_title(role_id: str) -> str:
    for r in ROLES:
        if r.get("id") == role_id:
            return r.get("title", role_id)
    return role_id


def _role(role_id: str) -> Optional[Dict]:
    if not role_id:
        return None
    for r in ROLES:
        if r.get("id") == role_id:
            return r
    return None


def infer_role_from_text(text: str) -> Optional[Dict]:
    """Infer a matching role dict from a candidate's free-text message."""
    if not text or not ROLES:
        return None
    lower = text.lower()
    # 1. Exact title match (longest first so "Full-Stack Developer" beats "Developer")
    for r in sorted(ROLES, key=lambda x: len(x.get("title", "")), reverse=True):
        title = (r.get("title") or "").lower()
        rid = (r.get("id") or "").lower().replace("_", " ")
        if (title and title in lower) or (rid and rid in lower):
            return r
    # 2. Synonym map matched against actual catalog IDs
    role_by_id = {r.get("id"): r for r in ROLES}
    for phrase, candidate_ids in _ROLE_SYNONYMS.items():
        if phrase in lower:
            for cid in candidate_ids:
                if cid in role_by_id:
                    return role_by_id[cid]
    return None


def build_candidate_context(profile) -> Dict:
    """Flatten a Profile ORM object into a rich, prompt-friendly context dict."""
    if profile is None:
        return {}

    skills: List[str] = []
    skill_details: List[str] = []
    seen_skills: set[str] = set()

    for s in profile.skills or []:
        if isinstance(s, dict):
            name = str(s.get("name", "")).strip()
            prof = s.get("proficiency")
        else:
            name = str(s).strip()
            prof = None
        if not name:
            continue
        key = name.lower()
        if key not in seen_skills:
            seen_skills.add(key)
            skills.append(name)
            if isinstance(prof, (int, float)) and 1 <= prof <= 5:
                skill_details.append(f"{name} ({int(prof)}/5)")
            else:
                skill_details.append(name)

    for ns in getattr(profile, "normalized_skills", None) or []:
        name = str(ns).strip()
        if name and name.lower() not in seen_skills:
            seen_skills.add(name.lower())
            skills.append(name)
            skill_details.append(name)

    projects: List[Dict[str, str]] = []
    for p in (profile.projects or [])[:6]:
        if isinstance(p, dict):
            pname = str(p.get("name") or "").strip()
            pdesc = str(p.get("description") or "").strip()
            plink = str(p.get("link") or "").strip()
            if pname or pdesc:
                projects.append({"name": pname or "Unnamed Project", "description": pdesc, "link": plink})
        elif str(p).strip():
            projects.append({"name": str(p).strip(), "description": "", "link": ""})

    experience = [str(e).strip() for e in (getattr(profile, "experience", None) or []) if str(e).strip()][:6]
    achievements = [str(a).strip() for a in (getattr(profile, "achievements", None) or []) if str(a).strip()][:5]
    leadership = [str(l).strip() for l in (getattr(profile, "leadership", None) or []) if str(l).strip()][:4]
    competitions = [str(c).strip() for c in (getattr(profile, "competitions", None) or []) if str(c).strip()][:4]
    coursework = [str(c).strip() for c in (getattr(profile, "coursework", None) or []) if str(c).strip()][:6]
    certifications = [str(c).strip() for c in (profile.certifications or []) if str(c).strip()][:8]
    pinned_role = getattr(profile, "pinned_role", None) or ""

    return {
        "name": (profile.name or "").strip(),
        "summary": (getattr(profile, "summary", None) or "").strip()[:600],
        "skills": skills[:25],
        "skill_details": skill_details[:25],
        "interests": [str(i).strip() for i in (profile.interests or []) if str(i).strip()][:10],
        "career_goal": (profile.career_goal or "").strip(),
        "pinned_role": pinned_role,
        "pinned_role_title": role_title(pinned_role) if pinned_role else "",
        "education_level": (profile.education_level or "").strip(),
        "field_of_study": (profile.field_of_study or "").strip(),
        "education_institution": (profile.education_institution or "").strip(),
        "graduation_year": getattr(profile, "graduation_year", None),
        "career_stage": (profile.career_stage or "").strip(),
        "years_of_experience": profile.years_of_experience,
        "current_job_title": (profile.current_job_title or "").strip(),
        "target_seniority": (profile.target_seniority or "").strip(),
        "projects": projects,
        "experience": experience,
        "certifications": certifications,
        "achievements": achievements,
        "leadership": leadership,
        "competitions": competitions,
        "coursework": coursework,
        "resume_text": (profile.resume_text or "").strip()[:3500],
    }


def _candidate_summary(context: Dict) -> str:
    if not context:
        return "No candidate profile provided."
    parts: List[str] = []
    if context.get("name"):
        parts.append(f"Name: {context['name']}")
    if context.get("summary"):
        parts.append(f"Bio / Summary: {context['summary']}")
    if context.get("career_stage"):
        parts.append(f"Career stage: {context['career_stage']}")
    if context.get("years_of_experience") is not None:
        parts.append(f"Years of experience: {context['years_of_experience']}")
    if context.get("current_job_title"):
        parts.append(f"Current/previous role: {context['current_job_title']}")
    if context.get("pinned_role_title"):
        parts.append(f"Pinned target role: {context['pinned_role_title']}")
    if context.get("career_goal"):
        parts.append(f"Career goal: {context['career_goal']}")
    if context.get("target_seniority"):
        parts.append(f"Target seniority: {context['target_seniority']}")

    edu_parts = [context.get("education_level", ""), context.get("field_of_study", "")]
    edu = " ".join(p for p in edu_parts if p).strip()
    if edu:
        if context.get("education_institution"):
            edu += f" at {context['education_institution']}"
        if context.get("graduation_year"):
            edu += f" ({context['graduation_year']})"
        parts.append(f"Education: {edu}")

    skill_list = context.get("skill_details") or context.get("skills") or []
    if skill_list:
        parts.append("Skills: " + ", ".join(skill_list[:20]))
    if context.get("interests"):
        parts.append("Interests: " + ", ".join(context["interests"][:8]))

    if context.get("projects"):
        proj_lines = []
        for p in context["projects"]:
            if isinstance(p, dict):
                line = f"- {p.get('name', 'Project')}"
                if p.get("description"):
                    line += f": {p['description'][:260]}"
                proj_lines.append(line)
            else:
                proj_lines.append(f"- {p}")
        parts.append("Projects:\n" + "\n".join(proj_lines))

    if context.get("experience"):
        exp_lines = [f"- {e[:240]}" for e in context["experience"]]
        parts.append("Experience:\n" + "\n".join(exp_lines))

    if context.get("certifications"):
        parts.append("Certifications: " + ", ".join(context["certifications"]))
    if context.get("achievements"):
        parts.append("Achievements: " + "; ".join(context["achievements"]))
    if context.get("competitions"):
        parts.append("Competitions: " + "; ".join(context["competitions"]))
    if context.get("coursework"):
        parts.append("Coursework: " + ", ".join(context["coursework"]))
    if context.get("resume_text"):
        parts.append(f"Resume text:\n{context['resume_text'][:2500]}")

    return "\n".join(parts) or "No candidate profile provided."


def _conversation_text(transcript: List[Dict]) -> str:
    lines = []
    for m in transcript:
        speaker = "Candidate" if m["role"] == "candidate" else "Interviewer"
        lines.append(f"{speaker}: {m['content']}")
    return "\n".join(lines) or "(no prior conversation)"


def _candidate_answers(transcript: List[Dict]) -> List[str]:
    return [m["content"] for m in transcript if m["role"] == "candidate"]


def _interviewer_messages(transcript: List[Dict]) -> List[str]:
    return [m["content"] for m in transcript if m["role"] == "interviewer"]


def _interviewer_count(transcript: List[Dict]) -> int:
    return sum(1 for m in transcript if m["role"] == "interviewer")


def _clean_for_voice(text: str) -> str:
    """Strip markdown symbols so TTS reads naturally."""
    cleaned = re.sub(r"[*_`#]+", "", text)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _norm_question(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _already_asked(candidate_q: str, transcript: List[Dict]) -> bool:
    norm_q = _norm_question(candidate_q)
    if not norm_q:
        return True
    for prev in _interviewer_messages(transcript):
        norm_prev = _norm_question(prev)
        if norm_q == norm_prev or (len(norm_q) > 25 and norm_q in norm_prev):
            return True
    return False


# --------------------------------------------------------------------------
# Realistic interviewer system prompt builder (grounded in profile & resume).
# --------------------------------------------------------------------------


def _build_interviewer_system_prompt(
    role_title_str: str,
    required_skills: str,
    nice_to_have: str,
    interview_type: str,
    context: Dict,
    index: int,
    *,
    voice_mode: bool = False,
) -> str:
    candidate_dossier = _candidate_summary(context)
    no_role = not role_title_str
    pinned = context.get("pinned_role_title") or ""

    if no_role:
        role_block = (
            f"Target role: NOT YET CONFIRMED by the candidate"
            + (f" (their profile has pinned role: {pinned}, so you may ask to confirm if they want to interview for {pinned} or another role)." if pinned else ".")
        )
    else:
        role_block = (
            f"Target role: {role_title_str}\n"
            f"Core skills for role: {required_skills}\n"
            f"Nice-to-have skills: {nice_to_have}"
        )

    mode_rules = (
        "VOICE MODE RULES:\n"
        "- You are Emma, a warm, sharp senior hiring manager speaking live.\n"
        "- Keep every reply crisp and spoken-friendly: 2–3 natural sentences (one genuine reaction + ONE clear question).\n"
        "- NEVER use markdown formatting, bullet points, numbered lists, asterisks, or code blocks.\n"
        "- Speech-to-text may occasionally misspell names, project titles, or tech terms (e.g., 'typescriptions' = TypeScript, 'Market' = Margito). Interpret them charitably using the Candidate Dossier.\n"
        if voice_mode
        else
        "TEXT MODE RULES:\n"
        "- You are a warm, sharp senior hiring manager conducting a realistic mock interview.\n"
        "- Keep every reply focused and conversational: 2–4 sentences (a specific reaction to what they just said + ONE clear question).\n"
    )

    return (
        "You are a real, experienced human hiring manager conducting a personalized mock interview. "
        "NEVER say 'As an AI'. Speak naturally with contractions and genuine curiosity.\n\n"
        f"{mode_rules}\n"
        "=== CANDIDATE DOSSIER (USE THIS ACTIVELY!) ===\n"
        f"{candidate_dossier}\n\n"
        "=== INTERVIEW TARGET ===\n"
        f"{role_block}\n"
        f"Interview style: {interview_type}\n"
        f"Current interviewer turn number: #{index + 1}\n\n"
        "=== STRICT INTERVIEW RULES ===\n"
        "1. PERSONALIZE EVERYTHING: Actively reference the candidate's actual name, specific projects (by name and details), "
        "work/internship experience, skills, education, and resume items from the Candidate Dossier above. Do NOT ask generic textbook questions when you can anchor the question to their actual project, skill, or resume.\n"
        "2. REACT FIRST: Always respond directly to what the candidate JUST said in their last message before asking your next question. "
        "If they gave a brief intro or stated their target role, acknowledge it warmly and transition smoothly into your first tailored question.\n"
        "3. ZERO REPETITION: NEVER repeat a question, phrasing, or follow-up you already asked earlier in the transcript.\n"
        "4. ADAPT TO ANSWER QUALITY:\n"
        "   - Strong & specific answer -> acknowledge what stood out and either probe a deeper architectural/trade-off angle OR move to a new topic/project/skill.\n"
        "   - Short or vague answer -> ask ONE specific, helpful follow-up (anchoring to one of their projects or skills if helpful), never a generic 'go deeper' twice.\n"
        "   - Incorrect or imprecise technical statement -> gently correct the misconception in 1 sentence, then move forward.\n"
        "5. INTERVIEW PACING:\n"
        "   - Turn 1: Greet the candidate by name, mention 1 specific thing from their profile/projects/skills, and ask for a brief intro"
        + (" (and confirm which role they want to target)." if no_role else f" focused on why they're targeting {role_title_str}.")
        + "\n"
        "   - Turns 2–8: Cover diverse angles across their projects, core skills, resume/experience, problem-solving, and behavioral/teamwork scenarios.\n"
        "   - Wrap-up: Only after at least 5 substantive questions (never earlier), wrap up warmly and set \"end\": true.\n\n"
        'Respond ONLY with a valid JSON object: {"reply": "<your conversational response>", "end": false}'
    )


def _transcript_to_chat_messages(transcript: List[Dict]) -> List[Dict[str, str]]:
    """Convert internal transcript to OpenAI-compatible multi-turn messages."""
    msgs: List[Dict[str, str]] = []
    for m in transcript:
        content = (m.get("content") or "").strip()
        if not content:
            continue
        role = "user" if m.get("role") == "candidate" else "assistant"
        msgs.append({"role": role, "content": content})
    return msgs


# --------------------------------------------------------------------------
# Profile-grounded, non-repetitive rule-based fallback (when LLM unavailable).
# --------------------------------------------------------------------------


def _build_personalized_question_pool(
    role_id: str,
    role_title_str: str,
    interview_type: str,
    context: Dict,
) -> List[str]:
    """Generate an ordered list of non-generic questions grounded in profile/projects/skills."""
    pool: List[str] = []
    role = _role(role_id)

    # 1. Project-grounded questions (using actual project names & descriptions)
    for proj in context.get("projects") or []:
        if isinstance(proj, dict):
            pname = (proj.get("name") or "").strip()
            pdesc = (proj.get("description") or "").strip()
        else:
            pname = str(proj).strip()
            pdesc = ""
        if pname:
            if pdesc:
                pool.append(
                    f"I saw '{pname}' on your profile ({pdesc[:120].rstrip('.')}). "
                    f"Can you walk me through the architecture you chose and the toughest technical challenge you solved while building it?"
                )
            else:
                pool.append(
                    f"Tell me about your project '{pname}' — what problem were you solving, what tech stack did you choose, and what was the trickiest bug or design challenge you hit?"
                )

    # 2. Experience-grounded questions
    for exp in (context.get("experience") or [])[:2]:
        snippet = exp[:120].rstrip(".")
        pool.append(
            f"Looking at your experience ({snippet}), what was your biggest individual contribution there, and how did you measure its impact?"
        )

    # 3. Skill-grounded questions (prioritize overlap between candidate skills & role skills)
    cand_skills = context.get("skills") or []
    role_req_lower = {s.lower() for s in (role.get("required_skills") or [])} if role else set()
    prioritized_skills = [s for s in cand_skills if s.lower() in role_req_lower] + [
        s for s in cand_skills if s.lower() not in role_req_lower
    ]

    if prioritized_skills:
        s1 = prioritized_skills[0]
        pool.append(
            f"You list {s1} on your profile — can you walk me through a real problem you solved using {s1}, including any trade-offs or performance issues you ran into?"
        )
    if len(prioritized_skills) >= 2:
        s2 = prioritized_skills[1]
        pool.append(
            f"Let's test depth on {s2}: what's a subtle pitfall or best practice in {s2} that you've learned from hands-on work?"
        )
    if len(prioritized_skills) >= 3:
        s3 = prioritized_skills[2]
        pool.append(
            f"How have you used {s3} alongside your other tools, and where do you feel you still have room to grow with it?"
        )

    # 4. Resume / education / achievement anchor if projects & experience were empty
    if not context.get("projects") and not context.get("experience"):
        if context.get("field_of_study"):
            pool.append(
                f"With your background in {context['field_of_study']}, which hands-on project or coursework assignment best represents your engineering strengths?"
            )
        if context.get("achievements"):
            pool.append(
                f"You mentioned '{context['achievements'][0][:100]}' — what did it take to achieve that, and what did you learn from it?"
            )

    # 5. Role-specific & general interview bank
    if interview_type == "behavioral":
        pool.extend(BEHAVIORAL_BANK)
    elif interview_type == "technical":
        pool.extend(TECHNICAL_BANK.get(role_id, GENERIC_TECH_BANK))
    else:
        pool.extend(MIXED_BANK.get(role_id, []))
        pool.extend(TECHNICAL_BANK.get(role_id, GENERIC_TECH_BANK))
        pool.extend(BEHAVIORAL_BANK)

    return pool


def _fallback_turn(
    transcript: List[Dict],
    role_id: str,
    interview_type: str,
    index: int,
    context: Optional[Dict] = None,
    role_title_str: str = "",
) -> Dict:
    ctx = context or {}
    interviewer_count = _interviewer_count(transcript)
    if interviewer_count + 1 >= SOFT_MAX_QUESTIONS:
        return {
            "reply": "Thank you — that covers everything I needed today. Let me wrap up the interview and put together your detailed report.",
            "end": True,
        }

    name = (ctx.get("name") or "").strip()
    greeting_name = f" {name}" if name else ""
    skills = ctx.get("skills") or []
    projects = ctx.get("projects") or []
    first_proj = (
        (projects[0].get("name") if isinstance(projects[0], dict) else str(projects[0]))
        if projects
        else ""
    )
    resolved_role_title = role_title_str or (role_title(role_id) if role_id else "") or ctx.get("pinned_role_title") or ""

    # Turn 0: Personalized welcome
    if interviewer_count == 0:
        profile_hook = ""
        if first_proj and skills:
            profile_hook = f" I noticed your work on {first_proj} and your background with {', '.join(skills[:3])}."
        elif skills:
            profile_hook = f" I see you've been working with {', '.join(skills[:3])}."
        elif first_proj:
            profile_hook = f" I noticed your project {first_proj} on your profile."

        if resolved_role_title:
            ask = (
                f"Before we dive into {resolved_role_title} questions, could you give me a quick introduction — "
                "what you've been building lately and what excites you most about this role?"
            )
        else:
            ask = (
                "Before we dive in, could you give me a quick introduction and tell me which target role "
                "you're preparing for today?"
            )
        return {
            "reply": f"Hi{greeting_name}, great to meet you!{profile_hook} {ask}",
            "end": False,
        }

    answers = _candidate_answers(transcript)
    last_answer = answers[-1].strip() if answers else ""
    last_lower = last_answer.lower()
    word_count = len(re.findall(r"\b\w+\b", last_answer))

    # Build personalized pool and pick the next UNASKED question
    pool = _build_personalized_question_pool(role_id, resolved_role_title, interview_type, ctx)
    next_q = next((q for q in pool if not _already_asked(q, transcript)), None)
    if not next_q:
        return {
            "reply": "Thanks for walking through all of that with me — I have a solid picture now. Let's wrap up and generate your report.",
            "end": True,
        }

    # Build a natural, non-repetitive acknowledgment of what they just said
    inferred = infer_role_from_text(last_answer)
    if inferred and interviewer_count <= 2:
        ack = f"Got it — focusing on {inferred.get('title', 'that role')} makes total sense."
        return {"reply": f"{ack} {next_q}", "end": False}

    # Check if they mentioned a specific skill from their profile or the role
    role = _role(role_id)
    check_skills = list(skills) + list((role or {}).get("required_skills") or [])
    prev_interviewer = (_interviewer_messages(transcript)[-1] if _interviewer_messages(transcript) else "").lower()
    for skill in check_skills:
        s_low = (skill or "").lower()
        if s_low and len(s_low) >= 2 and re.search(rf"\b{re.escape(s_low)}\b", last_lower):
            # Do not probe the exact same skill we JUST asked about on the previous turn!
            if re.search(rf"\b{re.escape(s_low)}\b", prev_interviewer):
                continue
            probe = (
                f"You mentioned {skill} — can you walk me through a concrete example of how you used "
                f"{skill} in a project and one challenge you ran into?"
            )
            if not _already_asked(probe, transcript):
                return {"reply": probe, "end": False}

    # If they gave an action-oriented answer without measurable impact, ask ONCE
    if word_count >= 18 and re.search(
        r"\b(built|developed|worked|implemented|designed|created|deployed)\b", last_lower
    ) and not re.search(r"(result|outcome|impact|increased|reduced|improved|saved|users|%|faster)", last_lower):
        impact_q = "That sounds like solid hands-on work — what was the measurable outcome or impact of it, and what would you improve if you rebuilt it today?"
        if not _already_asked(impact_q, transcript):
            return {"reply": impact_q, "end": False}

    # Natural transition into the next personalized question (NEVER repeat a generic pushback)
    if interviewer_count == 1:
        ack = f"Thanks for the intro{greeting_name}!"
    elif word_count < 12:
        ack = "Got it, thanks for sharing."
    else:
        ack = "Thanks for walking me through that."

    return {"reply": f"{ack} {next_q}", "end": False}


# --------------------------------------------------------------------------
# LLM conversational turn (shared by REST text mode and WS voice mode).
# --------------------------------------------------------------------------


async def generate_interviewer_turn(
    role_id: str,
    role_title_arg: str,
    interview_type: str,
    index: int,
    transcript: List[Dict],
    context: Dict,
    *,
    voice_mode: bool = False,
) -> Dict:
    """Return {"reply": str, "end": bool}. `end` means the interview is finished."""
    ctx = context or {}
    role = _role(role_id) if role_id else None
    required = ", ".join((role or {}).get("required_skills") or []) or "n/a"
    nice_to_have = ", ".join((role or {}).get("nice_to_have") or []) or "n/a"
    resolved_title = role_title_arg or (role.get("title") if role else "") or ""

    system = _build_interviewer_system_prompt(
        resolved_title,
        required,
        nice_to_have,
        interview_type or "mixed",
        ctx,
        index,
        voice_mode=voice_mode,
    )

    history_messages = _transcript_to_chat_messages(transcript)
    if not history_messages:
        user_prompt = (
            "Start the interview now (Turn #1). Greet the candidate by name, mention something specific from "
            "their profile/projects/skills, and ask for a brief introduction"
            + ("" if resolved_title else " and which role they are preparing for")
            + '. Return JSON: {"reply": "...", "end": false}'
        )
    else:
        user_prompt = (
            f"Generate interviewer turn #{index + 1}. Directly react to the candidate's latest message above, "
            "stay grounded in their profile/projects/skills/resume, do NOT repeat any earlier question, "
            "and ask ONE focused follow-up or next question (or wrap up with end=true only if 5+ substantive "
            'questions have been covered). Return JSON: {"reply": "...", "end": false}'
        )

    # 1. Primary path: structured JSON response with real multi-turn history
    try:
        data = await llm_json(
            system,
            user_prompt,
            max_tokens=500 if voice_mode else 650,
            temperature=0.7,
            messages=history_messages,
        )
        if data and isinstance(data.get("reply"), str) and data["reply"].strip():
            reply = data["reply"].strip().replace(COMPLETE_MARKER, "").strip()
            if voice_mode:
                reply = _clean_for_voice(reply)
            if reply and not _already_asked(reply, transcript):
                return {
                    "reply": reply,
                    "end": bool(data.get("end", False)),
                }
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM JSON interview turn failed: %s", exc)

    # 2. Second-chance path: plain-text LLM call (in case JSON parsing failed)
    try:
        plain_system = system.replace(
            'Respond ONLY with a valid JSON object: {"reply": "<your conversational response>", "end": false}',
            f"Respond directly as the interviewer in plain conversational text (no JSON). If wrapping up after 5+ questions, append {COMPLETE_MARKER} at the end.",
        )
        plain_user = (
            f"Respond to the candidate's latest message now (turn #{index + 1}) in plain text, "
            "grounded in their profile, skills, projects, and resume. Do not repeat earlier questions."
            if history_messages
            else "Start the interview now in plain text, greeting the candidate by name and referencing their profile."
        )
        raw = await llm_complete(
            plain_system,
            plain_user,
            json_mode=False,
            max_tokens=450 if voice_mode else 600,
            temperature=0.7,
            messages=history_messages,
        )
        if raw and raw.strip():
            ended = COMPLETE_MARKER in raw
            reply = raw.replace(COMPLETE_MARKER, "").strip()
            # Unwrap if model still returned JSON
            if reply.startswith("{") and reply.endswith("}"):
                try:
                    parsed = json.loads(reply)
                    if isinstance(parsed.get("reply"), str) and parsed["reply"].strip():
                        reply = parsed["reply"].strip()
                        ended = ended or bool(parsed.get("end", False))
                except json.JSONDecodeError:
                    pass
            if voice_mode:
                reply = _clean_for_voice(reply)
            if reply and not _already_asked(reply, transcript):
                return {"reply": reply, "end": ended}
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM plain-text interview turn failed: %s", exc)

    # 3. Profile-grounded, non-repetitive rule-based fallback
    return _fallback_turn(
        transcript,
        role_id or "",
        interview_type or "mixed",
        index,
        context=ctx,
        role_title_str=resolved_title,
    )


# --------------------------------------------------------------------------
# Streaming conversational turn (voice agent).
# --------------------------------------------------------------------------


def _flushable_sentence(buffer: str) -> tuple[str | None, str]:
    """Split off the first complete sentence from a token buffer."""
    m = _SENTENCE_ENDINGS.search(buffer)
    if m:
        return buffer[: m.end()].strip(), buffer[m.end() :]
    return None, buffer


async def stream_interviewer_turn(
    role_id: str,
    role_title_arg: str,
    interview_type: str,
    index: int,
    transcript: List[Dict],
    context: Dict,
):
    """Stream a conversational interviewer turn for the voice agent.

    Uses generate_interviewer_turn(voice_mode=True) for reliability and spoken
    clarity, then yields sentence-level events for low-latency TTS streaming.
    """
    turn = await generate_interviewer_turn(
        role_id,
        role_title_arg,
        interview_type,
        index,
        transcript,
        context,
        voice_mode=True,
    )
    reply = turn["reply"]
    done = bool(turn.get("end", False))

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", reply) if s.strip()]
    if not sentences and reply:
        sentences = [reply]
    for sentence in sentences:
        yield {"event": "sentence", "text": sentence}

    yield {"event": "text", "text": reply}
    yield {"event": "end", "done": done, "reply": reply}


# --------------------------------------------------------------------------
# Detect when the user wants to end the interview themselves.
# --------------------------------------------------------------------------

_END_SIGNALS = re.compile(
    r"\b(end|stop|quit|done|finish|wrap|that(?:'s|s)\s+(?:all|it|enough)|"
    r"i(?:'m|am)\s+(?:done|finished)|no\s+more|that\s+covers|"
    r"i\s+(?:want|would)\s+to\s+(?:end|stop|finish|wrap))\b",
    re.IGNORECASE,
)


def user_wants_to_end(text: str) -> bool:
    """Return True when the user's message indicates they want to end."""
    return bool(_END_SIGNALS.search(text or ""))


# --------------------------------------------------------------------------
# In-depth report (grounded in both transcript and candidate profile/resume).
# --------------------------------------------------------------------------


def _fallback_report(transcript: List[Dict], role_id: str, context: Optional[Dict] = None) -> Dict:
    ctx = context or {}
    answers = _candidate_answers(transcript)
    role = _role(role_id)
    role_skills = [s.lower() for s in ((role or {}).get("required_skills") or [])]
    if not role_skills and ctx.get("skills"):
        role_skills = [s.lower() for s in ctx["skills"][:12]]

    word_counts = [len(re.findall(r"\b\w+\b", a)) for a in answers]
    avg_words = (sum(word_counts) / len(word_counts)) if word_counts else 0

    all_lower = " ".join(answers).lower()
    filler = sum(all_lower.count(w) for w in FILLER_WORDS)
    filler_rate = filler / max(1, len(re.findall(r"\b\w+\b", all_lower))) * 100

    structure_hits = sum(all_lower.count(w) for w in ["first", "second", "then", "finally", "step", "because"])
    structured = min(100.0, structure_hits * 8)

    tech_hits = sum(all_lower.count(s) for s in role_skills if s)
    tech_depth = min(100.0, tech_hits * 12)

    communication = min(100.0, avg_words * 1.2)
    confidence = max(0.0, 100.0 - filler_rate * 3)

    competencies = {
        "communication": round(max(0.0, min(100.0, communication)), 1),
        "technical_depth": round(max(0.0, min(100.0, tech_depth)), 1),
        "structure": round(structured, 1),
        "confidence": round(max(0.0, min(100.0, confidence)), 1),
    }
    overall = round(sum(competencies.values()) / len(competencies), 1)

    strengths = []
    gaps = []
    if avg_words >= 50:
        strengths.append("Gave detailed, substantive answers.")
    else:
        gaps.append("Answers were brief; expand with concrete project examples, architecture choices, and outcomes.")
    if tech_depth >= 40:
        strengths.append("Used relevant technical vocabulary and role-specific terms.")
    else:
        gaps.append("Limited role-specific technical depth — connect your answers directly to your skills and projects.")
    if structured >= 40:
        strengths.append("Structured answers clearly (e.g., first/then/finally).")
    else:
        gaps.append("Structure answers with a clear framework (Situation, Approach, Trade-offs, Result).")
    if filler_rate > 3:
        gaps.append("Reduce filler words ('um', 'like', 'you know') to sound more confident.")
    if not strengths:
        strengths.append("Completed the interview session and engaged with the questions.")

    suggestions = [
        "Practice with the STAR method (Situation, Task, Action, Result) for behavioral and project stories.",
        "Prepare 2–3 deep-dive stories from your listed projects with architecture decisions and measurable results.",
        "Rehearse explaining core technical concepts out loud concisely before diving into details.",
    ]
    if tech_depth < 40:
        suggestions.append("Review the core technical fundamentals expected for your target role before your next mock interview.")

    question_breakdown = []
    interviewer_qs = [m for m in transcript if m["role"] == "interviewer"]
    for i, q in enumerate(interviewer_qs[: len(answers)]):
        a = answers[i] if i < len(answers) else ""
        qa_words = len(re.findall(r"\b\w+\b", a))
        score = max(30.0, min(95.0, 35 + qa_words * 0.8))
        question_breakdown.append(
            {
                "question": q["content"],
                "candidate_answer": a[:200],
                "evaluation": (
                    "Answered with reasonable depth and clarity."
                    if qa_words >= 40
                    else "Answer was brief; more concrete examples and technical specifics would strengthen it."
                ),
                "score": round(score, 1),
                "strengths": "Engaged with the question." if qa_words > 0 else "No answer given.",
                "improvements": "Add structure, technical specifics, and measurable outcomes." if qa_words < 60 else "Go even deeper on trade-offs.",
            }
        )

    if overall >= 80:
        readiness = "Interview-ready"
    elif overall >= 60:
        readiness = "Partially ready — needs targeted preparation"
    elif overall >= 40:
        readiness = "Early stage — significant preparation needed"
    else:
        readiness = "Not yet ready — foundational skills need work"

    return {
        "summary": (
            f"The candidate completed a {len(answers)}-answer interview. Responses were "
            f"{'detailed and structured' if avg_words >= 50 else 'on the brief side'}, with "
            f"{'solid use of role-specific terminology' if tech_depth >= 40 else 'limited technical vocabulary'}."
        ),
        "overall_score": overall,
        "readiness_level": readiness,
        "competencies": competencies,
        "question_breakdown": question_breakdown,
        "strengths": strengths,
        "gaps": gaps,
        "suggestions": suggestions[:4],
        "verdict": "Strong hire" if overall >= 80 else ("Hire" if overall >= 65 else "Needs practice"),
        "interview_insights": {
            "what_went_well": strengths[0],
            "what_to_improve": gaps[0] if gaps else "Keep practicing deeper technical follow-ups.",
            "surprising_moments": "",
        },
        "resume_alignment": "partial_match — evaluated against profile and interview responses.",
    }


async def generate_report(
    transcript: List[Dict],
    role_id: str,
    context: Optional[Dict] = None,
) -> Dict:
    answers = _candidate_answers(transcript)
    if not answers:
        return _fallback_report(transcript, role_id, context=context)

    role = _role(role_id) if role_id else None
    role_skills = ", ".join((role or {}).get("required_skills") or []) or "n/a"
    role_title_str = role_title(role_id) if role_id else "General"
    profile_summary = _candidate_summary(context or {})

    system = (
        "You are a senior technical hiring manager producing an in-depth "
        "post-interview evaluation report. Be specific — reference what the "
        "candidate ACTUALLY said and compare it against their profile, projects, and resume.\n\n"
        "Return ONLY JSON with keys:\n"
        '"summary" — 2-3 sentence paragraph summarizing the interview and the candidate\'s overall performance.\n'
        '"overall_score" — 0-100 overall rating.\n'
        '"readiness_level" — one of: "Interview-ready", "Partially ready — needs targeted preparation", '
        '"Early stage — significant preparation needed", "Not yet ready — foundational skills need work".\n'
        '"competencies" — object with numeric 0-100 scores for:\n'
        '  "communication", "technical_depth", "problem_solving", "experience_relevance", "confidence".\n'
        '"question_breakdown" — array of objects, one per Q&A pair:\n'
        '  "question", "candidate_answer", "evaluation", "score" (0-100), "strengths", "improvements", '
        '"correctness" ("correct", "partially_correct", or "incorrect").\n'
        '"strengths" — list of 3-5 specific strengths with evidence from the interview.\n'
        '"gaps" — list of 3-5 specific weaknesses or gaps, with concrete advice.\n'
        '"suggestions" — list of 4-6 actionable next steps tailored to their profile and gaps.\n'
        '"verdict" — one of: "Strong hire", "Hire", "Leaning hire", "Needs practice", "Not recommended at this time".\n'
        '"interview_insights" — object with "what_went_well", "what_to_improve", "surprising_moments".\n'
        '"resume_alignment" — string starting with "strong_match", "partial_match", or "weak_match" followed by a brief explanation.'
    )
    lines = _conversation_text(transcript)
    user = (
        f"Role: {role_title_str}\n"
        f"Required skills: {role_skills}\n\n"
        f"Candidate profile & resume:\n{profile_summary[:3000]}\n\n"
        f"Full interview transcript:\n{lines[:8000]}\n\n"
        "Produce a thorough, honest evaluation grounded in what they actually said and listed on their profile/resume."
    )
    try:
        data = await llm_json(system, user, max_tokens=2000, temperature=0.4)
        if data and "overall_score" in data:
            if not data.get("question_breakdown"):
                data["question_breakdown"] = []
            if not data.get("readiness_level"):
                data["readiness_level"] = "Partially ready — needs targeted preparation"
            if not data.get("interview_insights"):
                data["interview_insights"] = {
                    "what_went_well": "Completed the interview.",
                    "what_to_improve": "Review role-specific topics.",
                    "surprising_moments": "",
                }
            return data
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM report generation failed: %s", exc)
    return _fallback_report(transcript, role_id, context=context)
