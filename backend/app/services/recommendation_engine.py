"""
Hybrid role recommendation engine.

Scoring blends (when data is available):
- skill coverage: matched required + nice-to-have skills vs user skills
- semantic similarity: cosine(user profile embedding, role embedding)
- interest & career-goal keyword overlap

Degrades gracefully: if embeddings are unavailable (no sentence-transformers /
ONNX model), it falls back to pure rule-based coverage scoring.
"""
import asyncio
import json
import logging
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from ..config import settings
from .embedding_service import get_embedding
from .llm_client import llm_json

logger = logging.getLogger("margito.recommendation_engine")

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
ROLES_PATH = DATA_DIR / "role_requirements.json"

# Lazy cache: role_id -> embedding
_ROLE_EMBEDDINGS: Dict[str, List[float]] = {}
_roles_cache: Optional[List[Dict]] = None


def _load_roles() -> List[Dict]:
    global _roles_cache
    if _roles_cache is not None:
        return _roles_cache
    if not ROLES_PATH.exists():
        _roles_cache = []
        return _roles_cache
    with open(ROLES_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    _roles_cache = data if isinstance(data, list) else []
    return _roles_cache


def _role_text(role: Dict) -> str:
    parts = [
        role.get("title", ""),
        role.get("description", ""),
        role.get("category", ""),
        " ".join(role.get("required_skills", [])),
        " ".join(role.get("nice_to_have", [])),
    ]
    return " ".join(p for p in parts if p)


def _cosine(a: Optional[List[float]], b: Optional[List[float]]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def _role_embedding(role: Dict) -> Optional[List[float]]:
    rid = role.get("id")
    if not rid:
        return None
    cached = _ROLE_EMBEDDINGS.get(rid)
    if cached is not None:
        return cached
    try:
        emb = get_embedding(_role_text(role))
        if emb:
            _ROLE_EMBEDDINGS[rid] = emb
            return emb
    except Exception:  # noqa: BLE001
        logger.warning("embedding failed for role %s", rid, exc_info=True)
    return None


def _skill_coverage(user_skills: List[str], role: Dict) -> Tuple[float, List[str], List[str]]:
    required = [s.lower() for s in role.get("required_skills", [])]
    nice = [s.lower() for s in role.get("nice_to_have", [])]
    user = {s.lower() for s in user_skills}

    matched = [r for r in required if r in user]
    missing = [r for r in required if r not in user]
    nice_matched = [n for n in nice if n in user]

    required_score = len(matched) / len(required) if required else 0.0
    nice_score = len(nice_matched) / len(nice) if nice else 0.0
    coverage = 0.7 * required_score + 0.3 * nice_score
    return coverage, matched, missing


def _keyword_overlap(text: str, terms: List[str]) -> float:
    if not terms:
        return 0.0
    hay = text.lower()
    hits = 0
    for t in terms:
        t = t.strip().lower()
        if not t:
            continue
        if t in hay:
            hits += 1
    return min(1.0, hits / max(1, len([t for t in terms if t.strip()])))


def recommend_roles(
    user_skills: List[str],
    interests: List[str],
    profile_text: Optional[str] = None,
    career_goal: Optional[str] = None,
    top_k: int = 5,
) -> List[Dict]:
    """
    Rank all roles by a hybrid score.

    Returns a list of dicts:
      {role_id, title, score (0-1), matched, missing, explanation,
       category, seniority}
    """
    roles = _load_roles()
    if not roles:
        return []

    # Embed the user profile once (cheap short-circuit if unavailable)
    user_embedding = None
    if profile_text:
        try:
            user_embedding = get_embedding(profile_text)
        except Exception:  # noqa: BLE001
            user_embedding = None

    semantic_available = user_embedding is not None
    query_terms = list(interests or [])
    if career_goal:
        query_terms.append(career_goal)

    results = []
    for role in roles:
        coverage, matched, missing = _skill_coverage(user_skills, role)

        semantic = 0.0
        if semantic_available:
            semantic = _cosine(user_embedding, _role_embedding(role))

        interest = _keyword_overlap(
            f"{role.get('title', '')} {role.get('category', '')} {role.get('description', '')}",
            query_terms,
        )

        if semantic_available:
            score = 0.55 * coverage + 0.30 * semantic + 0.15 * interest
        else:
            score = 0.85 * coverage + 0.15 * interest
        score = max(0.0, min(1.0, score))

        explanation = _explain(role, matched, missing)

        results.append(
            {
                "role_id": role["id"],
                "title": role["title"],
                "score": round(score, 4),
                "matched": matched,
                "missing": missing,
                "explanation": explanation,
                "category": role.get("category", ""),
                "seniority": role.get("seniority", ""),
            }
        )

    results.sort(key=lambda r: r["score"], reverse=True)
    return results[:top_k]


def _explain(role: Dict, matched: List[str], missing: List[str]) -> str:
    title = role.get("title", "this role")
    if not missing:
        return f"You already cover every core skill for {title}. Focus on building a portfolio and interview prep."
    top_missing = ", ".join(missing[:3])
    if not matched:
        return f"Your profile overlaps minimally with {title}. Start with the missing fundamentals: {top_missing}."
    return (
        f"You match {len(matched)} core skill(s) for {title}. "
        f"Next focus area: {top_missing}."
    )


def role_catalog() -> List[Dict]:
    """Public, lightweight role list for pickers and content endpoints."""
    roles = _load_roles()
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "description": r.get("description", ""),
            "seniority": r.get("seniority", "Mid"),
            "category": r.get("category", ""),
            "required_skills": r.get("required_skills", []),
            "nice_to_have": r.get("nice_to_have", []),
        }
        for r in roles
    ]


def count_roles() -> int:
    return len(_load_roles())


async def enhance_recommendations(
    recs: List[Dict], user_skills: List[str], interests: List[str]
) -> List[Dict]:
    """
    Use the LLM to produce natural-language why-this-fits explanations.
    Returns recs unchanged when the LLM is unavailable or the call fails
    (rule-based explanations from `_explain` remain).
    """
    if not recs or not settings.GROQ_API_KEY:
        return recs

    system = (
        "You are a career guidance expert. Given a candidate's skills and interests, "
        "write ONE-PARAGRAPH, honest, evidence-based explanations for why each role fits or "
        "does not fit. Never invent skills the candidate has. Focus on transferable skills, "
        "learning paths, and realistic next steps."
    )
    user_text = "Skills: " + ", ".join(user_skills) + "\nInterests: " + ", ".join(interests)

    try:
        outcomes = await asyncio.gather(
            *[
                llm_json(
                    system,
                    f"{user_text}\nRole: {r['title']}\nMatched skills: {', '.join(r['matched'])}\n"
                    f"Missing skills: {', '.join(r['missing'])}",
                )
                for r in recs
            ],
            return_exceptions=True,
        )
    except Exception:  # noqa: BLE001
        return recs

    for r, outcome in zip(recs, outcomes):
        if isinstance(outcome, dict) and outcome.get("explanation"):
            r["explanation"] = outcome["explanation"]

    return recs
