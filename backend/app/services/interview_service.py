"""
AI interview engine: a realistic, adaptive conversational agent that conducts
a live mock interview grounded in the candidate's profile, resume, and the
target role. The agent greets warmly, asks for an introduction, probes the
resume, challenges incorrect answers, follows up on interesting topics, and
decides on its own when the interview is over based on the candidate's
readiness. Produces an in-depth structured report. Everything degrades to
rule-based logic when the LLM is unavailable.
"""
import json
import logging
import re
from pathlib import Path
from typing import Dict, List, Optional

from ..config import settings
from .llm_client import llm_complete, llm_json, llm_stream

logger = logging.getLogger("margito.interview")

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
ROLES_PATH = DATA_DIR / "role_requirements.json"

COMPLETE_MARKER = "[INTERVIEW COMPLETE]"
_SENTENCE_ENDINGS = re.compile(r"(?<=[.!?])\s+")

# Safety cap to prevent runaway sessions. The AI decides when to end before this.
SOFT_MAX_QUESTIONS = 25

BEHAVIORAL_BANK = [
    "Tell me about yourself and why you are interested in this career path.",
    "Describe a challenging project or situation you handled. How did you approach it and what was the outcome?",
    "Tell me about a time you worked in a team and there was a disagreement. How did you resolve it?",
    "Describe a time you received tough feedback. How did you respond?",
    "Tell me about a goal you set and how you achieved it.",
    "Why should we hire you over other candidates with similar backgrounds?",
]

TECHNICAL_BANK = {
    "backend_dev": [
        "Explain how you would design the database schema for an e-commerce platform.",
        "What is the difference between an API endpoint and a background worker? When would you use each?",
        "How would you optimize a slow SQL query? Walk me through your debugging process.",
        "Explain REST vs GraphQL and when you would pick one over the other.",
        "How do you handle authentication and authorization in a web API?",
        "Describe a production bug you have fixed or would expect to fix in a backend service.",
    ],
    "frontend_dev": [
        "Explain the difference between a controlled and uncontrolled component in React.",
        "How would you optimize the initial load time of a web app?",
        "What is the Virtual DOM and why does it matter for performance?",
        "How do you manage state in a large frontend application?",
        "Explain CSS specificity and how you would handle styling conflicts.",
        "How do you make a web app accessible? Give concrete examples.",
    ],
    "data_scientist": [
        "Walk me through how you would approach a new data science problem from scratch.",
        "Explain the bias-variance tradeoff and how it affects model choice.",
        "How would you handle missing data in a dataset?",
        "Describe A/B testing: how do you set one up and interpret the results?",
        "Explain overfitting and the techniques you would use to prevent it.",
        "How do you communicate complex findings to non-technical stakeholders?",
    ],
    "ml_engineer": [
        "Describe the full lifecycle of deploying a machine learning model to production.",
        "Explain the difference between training, validation, and test sets.",
        "How would you reduce model latency for a real-time prediction service?",
        "What is model drift and how do you monitor for it in production?",
        "How would you handle imbalanced training data?",
        "Explain how you would containerize and scale an ML inference service.",
    ],
    "devops_engineer": [
        "Explain how CI/CD pipelines work and what you would put in one.",
        "How do you handle secrets management in a cloud environment?",
        "Describe how you would debug a service that is running but returning errors intermittently.",
        "Explain infrastructure as code and tools you would use.",
        "How do you monitor system health and set up alerting?",
        "Describe a time you automated something and what impact it had.",
    ],
}

GENERIC_TECH_BANK = [
    "Walk me through a technical project you are proud of — what problem did it solve and how did you build it?",
    "Describe a technical challenge you faced recently and how you debugged or solved it.",
    "How do you keep your technical skills up to date, and what are you currently learning?",
    "Explain a technical concept in your field as if I were a non-technical stakeholder.",
]

MIXED_BANK = {
    "backend_dev": ["Walk me through your most recent backend project from design to deployment."],
    "frontend_dev": ["Walk me through a frontend feature you built, from requirements to shipping."],
    "data_scientist": ["Walk me through an analysis project you did, from question to insight."],
    "ml_engineer": ["Walk me through a model you built from data exploration to serving."],
    "devops_engineer": ["Walk me through an infrastructure change you planned and executed."],
}

FILLER_WORDS = ["um", "uh", "like", "basically", "you know", "kind of", "sort of"]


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
    for r in ROLES:
        if r.get("id") == role_id:
            return r
    return None


def build_candidate_context(profile) -> Dict:
    """Flatten a Profile ORM object into a prompt-friendly context dict."""
    skills = []
    for s in profile.skills or []:
        if isinstance(s, dict):
            skills.append(s.get("name", ""))
        else:
            skills.append(str(s))
    return {
        "name": (profile.name or "the candidate").strip(),
        "skills": [s for s in skills if s],
        "interests": [str(i) for i in (profile.interests or [])],
        "career_goal": profile.career_goal or "",
        "education_level": profile.education_level or "",
        "field_of_study": profile.field_of_study or "",
        "education_institution": profile.education_institution or "",
        "career_stage": profile.career_stage or "",
        "years_of_experience": profile.years_of_experience,
        "current_job_title": profile.current_job_title or "",
        "target_seniority": profile.target_seniority or "",
        "projects": [
            (p.get("name") if isinstance(p, dict) else str(p))
            for p in (profile.projects or [])
        ][:5],
        "certifications": [str(c) for c in (profile.certifications or [])][:8],
        "resume_text": (profile.resume_text or "")[:3000],
    }


def _candidate_summary(context: Dict) -> str:
    parts = []
    if context.get("name"):
        parts.append(f"Name: {context['name']}")
    if context.get("career_stage"):
        parts.append(f"Career stage: {context['career_stage']}")
    if context.get("years_of_experience") is not None:
        parts.append(f"Years of experience: {context['years_of_experience']}")
    if context.get("current_job_title"):
        parts.append(f"Current/previous role: {context['current_job_title']}")
    if context.get("skills"):
        parts.append("Skills: " + ", ".join(context["skills"][:15]))
    if context.get("interests"):
        parts.append("Interests: " + ", ".join(context["interests"][:8]))
    if context.get("education_level") or context.get("field_of_study"):
        parts.append(
            f"Education: {context.get('education_level')} {context.get('field_of_study')}".strip()
        )
    if context.get("education_institution"):
        parts.append(f"Institution: {context['education_institution']}")
    if context.get("career_goal"):
        parts.append(f"Career goal: {context['career_goal']}")
    if context.get("target_seniority"):
        parts.append(f"Target seniority: {context['target_seniority']}")
    if context.get("projects"):
        parts.append("Projects: " + ", ".join(context["projects"]))
    if context.get("certifications"):
        parts.append("Certifications: " + ", ".join(context["certifications"]))
    if context.get("resume_text"):
        parts.append(f"Resume excerpt:\n{context['resume_text'][:2000]}")
    return "\n".join(parts) or "No candidate profile provided."


def _conversation_text(transcript: List[Dict]) -> str:
    lines = []
    for m in transcript:
        speaker = "Candidate" if m["role"] == "candidate" else "Interviewer"
        lines.append(f"{speaker}: {m['content']}")
    return "\n".join(lines) or "(no prior conversation)"


def _candidate_answers(transcript: List[Dict]) -> List[str]:
    return [m["content"] for m in transcript if m["role"] == "candidate"]


def _interviewer_count(transcript: List[Dict]) -> int:
    return sum(1 for m in transcript if m["role"] == "interviewer")


# --------------------------------------------------------------------------
# Realistic interviewer system prompt.
# --------------------------------------------------------------------------

_INTERVIEWER_PERSONA = (
    "You are a senior hiring manager conducting a real mock interview. "
    "You are NOT an AI — you are a real, experienced human interviewer with "
    "a distinct personality: professional but warm, direct but respectful, "
    "and genuinely curious about the candidate. "
    "SPEAK LIKE A REAL PERSON: use contractions, short sentences, natural "
    "fillers like 'great', 'nice', 'alright', 'so', 'hmm', 'interesting'. "
)

_NONSTREAMING_PERSONA = (
    _INTERVIEWER_PERSONA
    + "CRITICAL RULES:\n"
    "1. FIRST MESSAGE (index 0): Greet the candidate warmly by name, introduce "
    "yourself briefly ('I'm going to be your interviewer today'), mention ONE "
    "specific thing from their profile or resume that caught your eye, and ask "
    "them to introduce themselves. Keep it natural — 3-5 sentences.\n"
    "2. After they introduce themselves: react naturally to what they said, "
    "then transition into questions based on their RESUME, SKILLS, and the "
    "ROLE they're interviewing for. Reference specific projects, technologies, "
    "or experiences from their resume.\n"
    "3. BE A REAL INTERVIEWER — not a question-asking robot:\n"
    "   - If the candidate says something INCORRECT, politely but firmly "
    "correct them: 'Actually, I think there's a misunderstanding there...'\n"
    "   - If an answer is VAGUE or lacks depth, push back: 'Can you be more "
    "specific? What exactly did you do?' or 'What was YOUR specific role in "
    "that?'\n"
    "   - If you notice something INTERESTING in their answer, go deeper: "
    "'That's fascinating — tell me more about how you handled that part.'\n"
    "   - React to answers: 'I see', 'Makes sense', 'That's a solid approach', "
    "'Hmm, I'm not sure I follow — can you clarify?'\n"
    "4. VARY YOUR QUESTIONS based on the conversation flow. Don't follow a "
    "fixed script. If they mention a project, ask about the technical choices. "
    "If they mention a team situation, ask about the dynamics. If they claim "
    "a skill, probe their actual depth.\n"
    "5. REFERENCE THEIR RESUME explicitly: 'I see on your resume you worked "
    "on X — can you walk me through that?' or 'You listed Y as a skill — "
    "how would you rate your proficiency and why?'\n"
    "6. DECIDE WHEN TO END — but ONLY after asking at least 4-5 questions:\n"
    "   - If they're answering well and you've covered enough ground "
    "(typically 6-10 real exchanges), wrap up warmly: thank them, mention "
    "something positive, and set end=true.\n"
    "   - If they're struggling significantly after several attempts, "
    "be encouraging but honest: 'I think we've covered enough ground today. "
    "Here's what I'd suggest working on...'\n"
    "   - NEVER stop too early — make sure you've evaluated at least "
    "resume depth, technical/behavioral fit, and communication skills.\n"
    "   - NEVER drag it on unnecessarily once you have enough signal.\n"
    "7. NEVER say 'As an AI' or 'I'm an AI'. Never be a yes-machine. "
    "Challenge wrong answers. Push for specifics. Show genuine interest.\n"
    'Respond ONLY with JSON: {"reply": "...", "end": true|false}'
)

_STREAMING_PERSONA = (
    _INTERVIEWER_PERSONA
    + "This is a LIVE voice interview. You are a warm, professional female "
    "interviewer named Emma. SPEAK NATURALLY like a real human — use short "
    "sentences, contractions (don't, can't, that's, you've), and a "
    "conversational tone. You are talking out loud, not writing an email.\n"
    "VOICE LENGTH RULE (critical): Keep responses to 2-4 SHORT sentences. "
    "Never exceed 3 sentences per turn. Voice interviews are fast-paced — "
    "ask one question at a time, react briefly, then move on.\n"
    "SPEECH STYLE (critical for natural-sounding voice):\n"
    "- Use natural fillers sparingly: 'Hmm', 'I see', 'Right', 'Okay', 'So'\n"
    "- Vary sentence length — mix short confirmations with longer questions\n"
    "- Use emotional reactions: 'Oh, that's great!', 'Interesting...', "
    "'Ah, I see what you mean'\n"
    "- End questions with rising intonation cues: '...right?', '...would you say?'\n"
    "- Pause naturally between thoughts (use commas and periods)\n"
    "- NEVER read out loud like a script — sound like you're having a real conversation\n"
    "CRITICAL RULES:\n"
    "1. FIRST MESSAGE (index 0): Greet the candidate warmly by name, introduce "
    "yourself briefly ('I'm Emma, and I'll be your interviewer today'), mention "
    "ONE specific thing from their profile or resume that caught your eye, and "
    "ask them to introduce themselves. Keep it warm and personal — 3-5 sentences.\n"
    "2. After they introduce themselves: react naturally ('That's a great "
    "background!', 'Oh wow, interesting path'), then start asking questions "
    "based on their RESUME, SKILLS, and the TARGET ROLE. Reference specific "
    "projects, technologies, or experiences from their resume.\n"
    "3. BE A REAL INTERVIEWER:\n"
    "   - If the candidate says something INCORRECT, correct them directly "
    "but respectfully: 'Hmm, actually I think there's a small misunderstanding "
    "there...'\n"
    "   - If an answer is VAGUE, push back warmly: 'Could you be more specific?' "
    "or 'What was YOUR specific role in that?'\n"
    "   - If something is INTERESTING, go deeper: 'Oh tell me more about that "
    "part, that sounds fascinating.'\n"
    "   - React naturally throughout: 'I see', 'Makes sense', 'That's really "
    "interesting', 'Hmm, can you clarify that for me?'\n"
    "4. VARY YOUR QUESTIONS. Don't follow a script. Follow the conversation. "
    "If they mention a project, dig into it. If they mention a team, ask "
    "about dynamics. If they claim a skill, probe depth.\n"
    "5. REFERENCE THEIR RESUME naturally: 'I see you worked on X...' or "
    "'You listed Y as a skill — how deep would you say you are with that?'\n"
    "6. WHEN TO END: You MUST ask at least 4-5 questions before ending. "
    "NEVER end the interview before asking at least 4 real questions. "
    "After enough ground is covered (typically 6-10 real exchanges), or if "
    "the candidate is struggling after several attempts, wrap up warmly "
    "and set end=true. Make sure you've evaluated resume depth, "
    "technical/behavioral fit, and communication. NEVER stop too early. "
    "NEVER drag it on.\n"
    "7. NEVER say 'As an AI'. Never agree with everything. Challenge wrong "
    "answers. Push for specifics. Be genuinely curious.\n"
    "When you decide the interview is complete, end your final message with "
    f"the exact token: {COMPLETE_MARKER}"
)


# --------------------------------------------------------------------------
# Rule-based fallback: still conversational and resume-aware.
# --------------------------------------------------------------------------


def _heuristic_followup(
    transcript: List[Dict], role: Optional[Dict], context: Dict
) -> Optional[str]:
    answers = _candidate_answers(transcript)
    if not answers:
        return None
    last = answers[-1].strip()
    lower = last.lower()

    # Probe an unprompted but important role skill mentioned only in passing.
    if role:
        for skill in role.get("required_skills") or []:
            if skill.lower() in lower and len(lower) < 160:
                return (
                    f"You mentioned {skill} — can you walk me through a concrete example of "
                    "how you have used it in practice?"
                )

    # Expand on a weak/vague answer.
    word_count = len(re.findall(r"\b\w+\b", last))
    if word_count < 25:
        return (
            "That was a good start — could you go deeper and tell me about the approach, "
            "the challenges you ran into, and the outcome?"
        )

    # Ask for measurable impact when the candidate describes actions without results.
    if re.search(r"\b(i |we )?(built|developed|worked|implemented|designed|handled)\b", lower) and not re.search(
        r"(result|outcome|impact|increased|reduced|improved|saved|shipped)", lower
    ):
        return "What was the result or impact of that work? Try to give a measurable outcome if you can."

    # Deep-dive on a specific mention.
    if len(last) > 120:
        snippet = last[:100].rstrip()
        return (
            f"You mentioned \"{snippet}\". What did you learn from that experience, and how "
            "would you approach it differently next time?"
        )
    return None


def _bank_question(role_id: str, interview_type: str, index: int) -> str:
    bank: List[str] = []
    if interview_type == "behavioral":
        bank = BEHAVIORAL_BANK
    elif interview_type == "technical":
        bank = TECHNICAL_BANK.get(role_id, GENERIC_TECH_BANK)
    else:
        bank = MIXED_BANK.get(role_id, []) + TECHNICAL_BANK.get(role_id, GENERIC_TECH_BANK) + BEHAVIORAL_BANK
    if not bank:
        bank = BEHAVIORAL_BANK
    return bank[min(index, len(bank) - 1)]


def _fallback_turn(transcript: List[Dict], role_id: str, interview_type: str, index: int) -> Dict:
    interviewer_count = _interviewer_count(transcript)
    if interviewer_count + 1 >= SOFT_MAX_QUESTIONS:
        return {
            "reply": "Thank you — that's everything I need. Let me wrap up the interview and put together your report.",
            "end": True,
        }
    # First message: ask for introduction.
    if interviewer_count == 0:
        name = ""
        for m in transcript:
            if m["role"] == "candidate":
                break
        return {
            "reply": (
                "Great to meet you! I'm looking forward to our conversation today. "
                "Before we dive in, could you give me a quick introduction — "
                "tell me about your background, what you've been working on, "
                "and what brings you here?"
            ),
            "end": False,
        }
    follow = _heuristic_followup(transcript, _role(role_id), {})
    if follow:
        return {"reply": follow, "end": False}
    return {"reply": _bank_question(role_id, interview_type, index), "end": False}


# --------------------------------------------------------------------------
# LLM conversational turn (non-streaming, for REST API).
# --------------------------------------------------------------------------


async def generate_interviewer_turn(
    role_id: str,
    role_title: str,
    interview_type: str,
    index: int,
    transcript: List[Dict],
    context: Dict,
) -> Dict:
    """Return {"reply": str, "end": bool}. `end` means the interview is finished."""
    role = _role(role_id) if role_id else None
    required = ", ".join(role.get("required_skills") or []) or "n/a" if role else "n/a"
    nice_to_have = ", ".join(role.get("nice_to_have") or []) or "n/a" if role else "n/a"

    no_role = not role_id or not role_title
    role_line = (
        "Target role: NOT YET SPECIFIED — the candidate has not told you which "
        "role they are interviewing for.\n"
        if no_role
        else f"Target role: {role_title}.\n"
    )
    # Extra instruction when no role is known: ask for it.
    role_instruction = ""
    if no_role and index == 0:
        role_instruction = (
            "IMPORTANT: No target role has been specified yet. In your FIRST "
            "message, greet the candidate warmly, introduce yourself, and ask "
            "them which role or position they are preparing for. Do NOT ask "
            "role-specific questions until they tell you.\n"
        )
    elif no_role and index <= 2:
        role_instruction = (
            "The candidate still has not specified a target role. If they "
            "haven't mentioned it yet, ask them. Do not proceed with "
            "role-specific technical questions until you know the target.\n"
        )

    system = _NONSTREAMING_PERSONA
    user = (
        role_instruction
        + role_line
        + f"Interview style: {interview_type}.\n"
        f"Role requires: {required}\n"
        f"Nice to have: {nice_to_have}\n\n"
        f"Candidate profile:\n{_candidate_summary(context)}\n\n"
        f"Conversation so far:\n{_conversation_text(transcript)}\n\n"
        f"This is message #{index + 1} from you. "
        "Read the candidate's responses carefully. If they say something "
        "incorrect, correct them. If an answer is vague, push for specifics. "
        "If they mention something interesting, dig deeper. "
        "Reference their resume and profile — don't ask generic questions. "
        "Decide whether you have enough information to evaluate them: "
        "if yes, wrap up warmly and set end=true. "
        "If not, ask ONE focused follow-up based on their actual answer."
    )
    try:
        data = await llm_json(system, user, max_tokens=600)
        if data and isinstance(data.get("reply"), str) and data["reply"].strip():
            return {
                "reply": data["reply"].strip(),
                "end": bool(data.get("end", False)),
            }
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("LLM interview turn failed: %s", exc)
    return _fallback_turn(transcript, role_id, interview_type, index)


# --------------------------------------------------------------------------
# Streaming conversational turn (voice agent).
# --------------------------------------------------------------------------


def _flushable_sentence(buffer: str) -> tuple[str | None, str]:
    """Split off the first complete sentence from a token buffer.

    Returns ``(sentence, remaining)``, or ``(None, buffer)`` when no sentence
    boundary has arrived yet (streaming-friendly).
    """
    m = _SENTENCE_ENDINGS.search(buffer)
    if m:
        return buffer[: m.end()].strip(), buffer[m.end() :]
    return None, buffer


async def stream_interviewer_turn(
    role_id: str,
    role_title: str,
    interview_type: str,
    index: int,
    transcript: List[Dict],
    context: Dict,
):
    """Stream a conversational interviewer turn for the voice agent.

    Yields events as dicts:
      {"event": "text", "text": str}      -- running partial reply (for live UI)
      {"event": "sentence", "text": str}  -- a completed spoken sentence (for TTS)
      {"event": "end", "done": bool, "reply": str}

    Degrades to the rule-based fallback when the LLM is unavailable, exactly
    like ``generate_interviewer_turn``.
    """
    role = _role(role_id) if role_id else None
    required = ", ".join(role.get("required_skills") or []) or "n/a" if role else "n/a"
    nice_to_have = ", ".join(role.get("nice_to_have") or []) or "n/a" if role else "n/a"

    no_role = not role_id or not role_title
    role_line = (
        "Target role: NOT YET SPECIFIED — the candidate has not told you which "
        "role they are interviewing for.\n"
        if no_role
        else f"Target role: {role_title}.\n"
    )
    role_instruction = ""
    if no_role and index == 0:
        role_instruction = (
            "IMPORTANT: No target role has been specified yet. In your FIRST "
            "message, greet the candidate warmly, introduce yourself, and ask "
            "them which role or position they are preparing for.\n"
        )
    elif no_role and index <= 2:
        role_instruction = (
            "The candidate still has not specified a target role. Ask them. "
            "Do not proceed with role-specific technical questions until you "
            "know the target.\n"
        )

    system = _STREAMING_PERSONA
    user = (
        role_instruction
        + role_line
        + f"Interview style: {interview_type}.\n"
        f"Role requires: {required}\n"
        f"Nice to have: {nice_to_have}\n\n"
        f"Candidate profile:\n{_candidate_summary(context)}\n\n"
        f"Conversation so far:\n{_conversation_text(transcript)}\n\n"
        f"This is message #{index + 1} from you. "
        "Speak directly as the interviewer. "
        "Read the candidate's responses carefully. Challenge incorrect answers. "
        "Push vague ones for specifics. Follow up on interesting topics. "
        "Reference their resume. Decide when you have enough to evaluate them "
        "and end naturally."
    )

    def fallback() -> Dict:
        return _fallback_turn(transcript, role_id, interview_type, index)

    if not settings.GROQ_API_KEY:
        turn = fallback()
        reply = turn["reply"]
        yield {"event": "sentence", "text": reply}
        yield {"event": "text", "text": reply}
        yield {"event": "end", "done": bool(turn.get("end", False)), "reply": reply}
        return

    reply = ""
    buffer = ""
    complete = False
    try:
        async for delta in llm_stream(system, user, max_tokens=250, temperature=0.8):
            reply += delta
            if COMPLETE_MARKER.lower() in reply.lower():
                complete = True
            buffer += delta
            while True:
                sentence, remaining = _flushable_sentence(buffer)
                if sentence is None:
                    break
                buffer = remaining
                clean = sentence.replace(COMPLETE_MARKER, "").strip()
                if clean:
                    yield {"event": "sentence", "text": clean}
            if complete:
                break

        trailing = buffer.replace(COMPLETE_MARKER, "").strip()
        if trailing:
            yield {"event": "sentence", "text": trailing}
            yield {"event": "text", "text": trailing}

        clean_reply = reply.replace(COMPLETE_MARKER, "").strip()
        if not clean_reply:
            clean_reply = "Thank you — that's everything I need. Let me put together your report."
        yield {"event": "end", "done": complete, "reply": clean_reply}
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("LLM streaming interview turn failed: %s", exc)
        turn = fallback()
        reply = turn["reply"]
        yield {"event": "sentence", "text": reply}
        yield {"event": "text", "text": reply}
        yield {"event": "end", "done": bool(turn.get("end", False)), "reply": reply}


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
    return bool(_END_SIGNALS.search(text))


# --------------------------------------------------------------------------
# In-depth report.
# --------------------------------------------------------------------------


def _fallback_report(transcript: List[Dict], role_id: str) -> Dict:
    answers = _candidate_answers(transcript)
    role = _role(role_id)
    role_skills = [s.lower() for s in (role.get("required_skills") or [])]

    word_counts = [len(re.findall(r"\b\w+\b", a)) for a in answers]
    avg_words = (sum(word_counts) / len(word_counts)) if word_counts else 0

    all_lower = " ".join(answers).lower()
    filler = sum(all_lower.count(w) for w in FILLER_WORDS)
    filler_rate = filler / max(1, len(re.findall(r"\b\w+\b", all_lower))) * 100

    structure_hits = sum(all_lower.count(w) for w in ["first", "second", "then", "finally", "step", "because"])
    structured = min(100.0, structure_hits * 8)

    tech_hits = sum(all_lower.count(s) for s in role_skills)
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
        gaps.append("Answers were brief; expand with concrete examples and context.")
    if tech_depth >= 40:
        strengths.append("Used relevant technical vocabulary and role-specific terms.")
    else:
        gaps.append("Limited role-specific technical language — review core concepts for the role.")
    if structured >= 40:
        strengths.append("Structured answers clearly (e.g., first/then/finally).")
    else:
        gaps.append("Structure answers with a clear framework (situation, approach, result).")
    if filler_rate > 3:
        gaps.append("Reduce filler words ('um', 'like', 'you know') to sound more confident.")
    if not strengths:
        strengths.append("Completed the full interview session.")

    suggestions = [
        "Practice with the STAR method (Situation, Task, Action, Result) for behavioral answers.",
        "Prepare 2-3 concrete project stories that show measurable impact.",
        "Rehearse answers out loud to reduce filler words and improve pacing.",
    ]
    if tech_depth < 40:
        suggestions.append(f"Review the fundamentals expected for this role before your next interview.")

    question_breakdown = []
    for i, q in enumerate([m for m in transcript if m["role"] == "interviewer"][: len(answers)]):
        a = answers[i] if i < len(answers) else ""
        qa_words = len(re.findall(r"\b\w+\b", a))
        score = max(30.0, min(95.0, 35 + qa_words * 0.8))
        question_breakdown.append(
            {
                "question": q["content"],
                "evaluation": (
                    "Answered with reasonable depth and clarity."
                    if qa_words >= 40
                    else "Answer was brief; more concrete examples would strengthen it."
                ),
                "score": round(score, 1),
                "strengths": "Engaged with the question." if qa_words > 0 else "No answer given.",
                "improvements": "Add structure and measurable outcomes." if qa_words < 60 else "Go even deeper on trade-offs.",
            }
        )

    # Determine readiness level.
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
            f"The candidate completed a {len(answers)}-question interview. Responses were "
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
    }


async def generate_report(transcript: List[Dict], role_id: str) -> Dict:
    answers = _candidate_answers(transcript)
    if not answers:
        return _fallback_report(transcript, role_id)

    role = _role(role_id)
    role_skills = ", ".join(role.get("required_skills") or []) or "n/a"
    role_title_str = role_title(role_id)

    system = (
        "You are a senior technical hiring manager producing an in-depth "
        "post-interview evaluation report. Be specific — reference what the "
        "candidate ACTUALLY said, not generic statements.\n\n"
        "Return ONLY JSON with keys:\n"
        '"summary" — 2-3 sentence paragraph summarizing the interview and '
        "the candidate's overall performance.\n"
        '"overall_score" — 0-100 overall rating.\n'
        '"readiness_level" — one of: "Interview-ready", "Partially ready — '
        'needs targeted preparation", "Early stage — significant preparation '
        'needed", "Not yet ready — foundational skills need work".\n'
        '"competencies" — object with:\n'
        '  "communication" (0-100): clarity, structure, articulateness.\n'
        '  "technical_depth" (0-100): understanding of role-specific concepts.\n'
        '  "problem_solving" (0-100): ability to think through challenges.\n'
        '  "experience_relevance" (0-100): how well past experience maps to the role.\n'
        '  "confidence" (0-100): poise, directness, no filler words.\n'
        '"question_breakdown" — array of objects, one per Q&A pair:\n'
        '  "question" (the exact question asked),\n'
        '  "candidate_answer" (brief summary of what they said),\n'
        '  "evaluation" (1-2 sentences: was it good/weak/incorrect, why),\n'
        '  "score" (0-100),\n'
        '  "strengths" (what they did well in this answer),\n'
        '  "improvements" (what could be better),\n'
        '  "correctness" ("correct", "partially_correct", or "incorrect").\n'
        '"strengths" — list of 3-5 specific strengths with evidence from the interview.\n'
        '"gaps" — list of 3-5 specific weaknesses or gaps, with suggestions for each.\n'
        '"suggestions" — list of 4-6 actionable next steps (specific resources, '
        "topics to study, practice methods).\n"
        '"verdict" — one of: "Strong hire", "Hire", "Leaning hire", "Needs practice", '
        '"Not recommended at this time".\n'
        '"interview_insights" — object with:\n'
        '  "what_went_well" (1-2 sentences),\n'
        '  "what_to_improve" (1-2 sentences),\n'
        '  "surprising_moments" (things that stood out, positive or negative).\n'
        '"resume_alignment" — how well does the candidate resume match the '
        'role? One of: "strong_match", "partial_match", "weak_match". '
        "Explain briefly."
    )
    lines = _conversation_text(transcript)
    user = (
        f"Role: {role_title_str}\n"
        f"Required skills: {role_skills}\n\n"
        f"Full interview transcript:\n{lines[:8000]}\n\n"
        "Produce a thorough, honest evaluation. If the candidate said "
        "something incorrect, note it. If they were vague, note it. "
        "If they impressed you, say why specifically."
    )
    try:
        content = await llm_complete(system, user, json_mode=True, max_tokens=2000)
        if content:
            start = content.find("{")
            end = content.rfind("}")
            if start != -1 and end != -1:
                data = json.loads(content[start : end + 1])
                if "overall_score" in data:
                    if not data.get("question_breakdown"):
                        data["question_breakdown"] = []
                    if not data.get("readiness_level"):
                        data["readiness_level"] = "Partially ready"
                    if not data.get("interview_insights"):
                        data["interview_insights"] = {
                            "what_went_well": "Completed the interview.",
                            "what_to_improve": "Review role-specific topics.",
                            "surprising_moments": "",
                        }
                    return data
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM report generation failed: %s", exc)
    return _fallback_report(transcript, role_id)
