"""
LLM Re-ranker — uses Cohere Rerank (primary) + LLM explanations.

Architecture:
  1. Cohere Rerank re-scores top-20 candidates by neural relevance (fast, free)
  2. LLM (Groq → Gemini fallback) generates personalized strengths/gaps/explanation
  3. Falls back to rule-based explanations when neither is available

The Cohere call is optional — the system works fully without it. When available,
it provides significantly better relevance scoring than cosine similarity alone.
"""
import json
import logging
from typing import Dict, List, Optional

import httpx

from ..config import settings
from .feature_engine import get_graph

logger = logging.getLogger("margito.llm_reranker")


# ═══════════════════════════════════════════════════════════════════
# Cohere Rerank (neural relevance scoring)
# ═══════════════════════════════════════════════════════════════════

async def _cohere_rerank(
    query: str,
    documents: List[str],
    top_n: int = 20,
) -> List[Dict]:
    """Call Cohere Rerank API to get neural relevance scores.

    Returns list of {"index": int, "relevance_score": float} sorted by score desc.
    Returns empty list on any failure (graceful degradation).
    """
    if not settings.COHERE_API_KEY or not documents:
        return []

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                "https://api.cohere.com/v2/rerank",
                headers={
                    "Authorization": f"Bearer {settings.COHERE_API_KEY}",
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={
                    "model": settings.COHERE_RERANK_MODEL,
                    "query": query,
                    "documents": documents,
                    "top_n": min(top_n, len(documents)),
                    "return_documents": False,
                },
            )
            if resp.status_code != 200:
                logger.warning("Cohere rerank returned HTTP %d: %s", resp.status_code, resp.text[:200])
                return []
            data = resp.json()
            results = data.get("results") or []
            return [
                {"index": r["index"], "relevance_score": r["relevance_score"]}
                for r in results
                if "index" in r and "relevance_score" in r
            ]
    except Exception as exc:
        logger.warning("Cohere rerank failed: %s", exc)
        return []


def _build_cohere_query(profile: Dict) -> str:
    """Build a natural-language query from the user's profile for Cohere."""
    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        skill_names = raw_skills[:10]
    else:
        skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills[:10]]

    goal = profile.get("career_goal") or ""
    title = profile.get("current_job_title") or ""
    parts = []
    if title:
        parts.append(title)
    if skill_names:
        parts.append(", ".join(skill_names))
    if goal:
        parts.append(goal)
    return " ".join(parts) if parts else "software engineer"


# ═══════════════════════════════════════════════════════════════════
# LLM enrichment (Groq → Gemini fallback)
# ═══════════════════════════════════════════════════════════════════

def _build_rerank_prompt(profile: Dict, jobs: List[Dict]) -> str:
    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        skill_names = raw_skills[:15]
    else:
        skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills[:15]]

    interests = profile.get("interests") or []
    goal = profile.get("career_goal") or "Not specified"
    exp = profile.get("years_of_experience") or 0
    career_stage = profile.get("career_stage") or "unknown"
    current_title = profile.get("current_job_title") or "N/A"
    field = profile.get("field_of_study") or "N/A"
    work_modes = profile.get("work_mode") or []
    emp_types = profile.get("employment_type") or []

    profile_block = f"""Candidate Profile:
- Skills: {', '.join(skill_names)}
- Interests: {', '.join(interests[:8]) if interests else 'N/A'}
- Career Goal: {goal}
- Current Role: {current_title}
- Experience: {exp} years
- Career Stage: {career_stage}
- Education: {field}
- Preferred Work Mode: {', '.join(work_modes) if work_modes else 'Flexible'}
- Employment Type: {', '.join(emp_types) if emp_types else 'Open'}"""

    jobs_block = []
    for i, job in enumerate(jobs):
        match = job.get("match_score", 0)
        group = job.get("_group_scores", {})
        exact = job.get("_features", {}).get("f_exact_match", 0)
        matched = job.get("matched_skills") or []
        missing = job.get("missing_skills") or []

        skill_info = f"Matched: {', '.join(matched[:5]) if matched else 'none'} | Gaps: {', '.join(missing[:5]) if missing else 'none'}"
        group_info = " | ".join(f"{k}={v:.2f}" for k, v in group.items() if v > 0)

        jobs_block.append(
            f"[{i+1}] {job.get('title', 'Unknown')} at {job.get('company', 'Unknown')}\n"
            f"    Score: {match} | Exact skill match: {exact:.2f}\n"
            f"    {skill_info}\n"
            f"    Group scores: {group_info}\n"
            f"    Location: {job.get('location', 'N/A')} | Remote: {job.get('is_remote', False)}\n"
            f"    Employment: {job.get('employment_type', 'N/A')} | Salary: {job.get('salary', 'N/A')}"
        )

    return f"""You are an expert career advisor and job matching analyst. Analyze each job's fit for this candidate and provide structured JSON output.

{profile_block}

Jobs to analyze:
{chr(10).join(jobs_block)}

For EACH job, return a JSON object with:
- "id": the job number (1-based)
- "adjusted_score": a refined fit score 0-100 (can differ from the original based on your analysis)
- "strengths": array of 2-3 specific strengths of this match
- "gaps": array of 1-3 specific skill or experience gaps
- "learning_path": array of 1-2 specific resources or steps to bridge the gaps
- "explanation": a 2-3 sentence personalized explanation of why this job fits (or doesn't)

Return a JSON array of objects. Do NOT include markdown, code fences, or any text outside the JSON array.
Return ONLY the JSON array."""


def _parse_llm_response(text: str) -> Optional[List[Dict]]:
    text = text.strip()
    if text.startswith("```"):
        lines = text.split("\n")
        lines = [l for l in lines if not l.strip().startswith("```")]
        text = "\n".join(lines)

    try:
        data = json.loads(text)
        if isinstance(data, list):
            return data
    except json.JSONDecodeError:
        pass

    start = text.find("[")
    end = text.rfind("]")
    if start >= 0 and end > start:
        try:
            data = json.loads(text[start:end+1])
            if isinstance(data, list):
                return data
        except json.JSONDecodeError:
            pass

    return None


async def _llm_enrich_batch(profile: Dict, jobs: List[Dict]) -> Dict[int, Dict]:
    """Send a batch of jobs to LLM for enrichment. Returns {index: enrichment}."""
    from .llm_client import llm_complete

    prompt = _build_rerank_prompt(profile, jobs)
    system = "You are a career matching expert. Return only valid JSON arrays."

    try:
        response = await llm_complete(system, prompt, json_mode=False, max_tokens=4000, temperature=0.3)
        if response:
            parsed = _parse_llm_response(response)
            if parsed:
                result = {}
                for item in parsed:
                    idx = item.get("id", 1) - 1
                    if 0 <= idx < len(jobs):
                        result[idx] = item
                return result
    except Exception as exc:
        logger.warning("LLM enrichment batch failed: %s", exc)

    return {}


# ═══════════════════════════════════════════════════════════════════
# Rule-based enrichment (always available, no API needed)
# ═══════════════════════════════════════════════════════════════════

def _rule_based_enrichment(profile: Dict, job: Dict) -> Dict:
    g = get_graph()
    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        skill_names = raw_skills[:15]
    else:
        skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills[:15]]

    normalized = [g.normalize(s) for s in skill_names]
    profile_set = set(normalized)

    matched = job.get("matched_skills") or []
    missing = job.get("missing_skills") or []
    exact = job.get("_features", {}).get("f_exact_match", 0)
    semantic = job.get("_features", {}).get("f_cosine_similarity", 0)
    mode_fit = job.get("_features", {}).get("f_work_mode_fit", 0)
    salary_fit = job.get("_features", {}).get("f_salary_fit", 0)

    strengths = []
    gaps = []
    learning = []

    if exact >= 0.6:
        strengths.append(f"Strong skill coverage ({len(matched)}/{len(matched)+len(missing)} required skills)")
    elif exact >= 0.3:
        strengths.append("Moderate skill alignment with relevant experience")

    if mode_fit >= 0.8:
        strengths.append("Matches your work preference")

    if semantic >= 0.5:
        strengths.append("Highly relevant to your career profile")

    if salary_fit >= 0.8:
        strengths.append("Competitive compensation for your level")

    for sk in missing[:3]:
        cat = g.category(sk)
        if cat:
            gaps.append(f"Lacks {sk} ({cat} domain)")
        else:
            gaps.append(f"Needs to develop {sk}")
        learning.append(f"Learn {sk} via official docs or a focused project")

    if not gaps:
        gaps.append("Minor gaps in optional skills")
    if not learning:
        learning.append("Continue building depth in current strengths")

    if exact >= 0.7:
        explanation = f"Excellent match — you cover {len(matched)} of {len(matched)+len(missing)} required skills directly."
    elif exact >= 0.4:
        explanation = f"Strong fit with {len(matched)} matching skills. Focus on developing {', '.join(missing[:2])} to become an ideal candidate."
    elif exact >= 0.2:
        explanation = f"Moderate match. Your {', '.join(matched[:2])} skills transfer well, but {len(missing)} gaps need attention."
    else:
        explanation = f"Stretch opportunity. You have {len(matched)} relevant skills but significant upskilling needed in {', '.join(missing[:2])}."

    if mode_fit >= 0.8:
        explanation += " Perfect alignment with your work preference."

    return {
        "adjusted_score": job.get("match_score", 50),
        "strengths": strengths,
        "gaps": gaps,
        "learning_path": learning,
        "explanation": explanation,
    }


# ═══════════════════════════════════════════════════════════════════
# Main entry point
# ═══════════════════════════════════════════════════════════════════

async def rerank_with_llm(
    profile: Dict,
    candidates: List[Dict],
    batch_size: int = 10,
) -> List[Dict]:
    """Re-rank candidates with Cohere (neural scoring) + LLM (explanations).

    Pipeline:
      1. Cohere Rerank adjusts match_score based on neural relevance
      2. LLM generates personalized strengths/gaps/explanation per job
      3. Rule-based fallback when APIs unavailable
    """
    # ── Step 1: Cohere neural reranking ──
    cohere_scores: Dict[int, float] = {}
    if settings.COHERE_API_KEY and candidates:
        query = _build_cohere_query(profile)
        doc_texts = []
        for job in candidates:
            parts = [
                job.get("title", ""),
                job.get("company", ""),
                job.get("description", "")[:500],
                ", ".join((job.get("matched_skills") or [])[:5]),
            ]
            doc_texts.append(" | ".join(p for p in parts if p))

        cohere_results = await _cohere_rerank(query, doc_texts, top_n=len(candidates))
        for r in cohere_results:
            idx = r["index"]
            if 0 <= idx < len(candidates):
                # Blend Cohere score (0-1) into existing match_score
                old_score = candidates[idx].get("match_score", 50)
                cohere_score = r["relevance_score"] * 100  # normalize to 0-100
                # Weighted blend: 40% Cohere neural + 60% original
                blended = old_score * 0.6 + cohere_score * 0.4
                candidates[idx]["match_score"] = round(min(99.0, max(1.0, blended)), 1)
                cohere_scores[idx] = r["relevance_score"]

    # ── Step 2: LLM enrichment (strengths, gaps, explanations) ──
    all_enrichments: Dict[int, Dict] = {}
    for batch_start in range(0, len(candidates), batch_size):
        batch = candidates[batch_start:batch_start + batch_size]
        batch_enrichments = await _llm_enrich_batch(profile, batch)
        for local_idx, enrichment in batch_enrichments.items():
            all_enrichments[batch_start + local_idx] = enrichment

    # ── Step 3: Apply enrichments or rule-based fallback ──
    for i, job in enumerate(candidates):
        if i in all_enrichments:
            enrichment = all_enrichments[i]
            job["llm_analysis"] = enrichment
            adj = enrichment.get("adjusted_score", job.get("match_score", 50))
            # If Cohere also scored, use Cohere as tiebreaker
            if i in cohere_scores:
                adj = adj * 0.7 + (cohere_scores[i] * 100) * 0.3
            job["match_score"] = round(min(99.0, max(1.0, float(adj))), 1)
            job["explanation"] = enrichment.get("explanation", job.get("explanation", ""))
            job["strengths"] = enrichment.get("strengths", [])
            job["gaps"] = enrichment.get("gaps", [])
            job["learning_path"] = enrichment.get("learning_path", [])
        else:
            enrichment = _rule_based_enrichment(profile, job)
            job["llm_analysis"] = enrichment
            job["explanation"] = enrichment["explanation"]
            job["strengths"] = enrichment["strengths"]
            job["gaps"] = enrichment["gaps"]
            job["learning_path"] = enrichment["learning_path"]

    return candidates
