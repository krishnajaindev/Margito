"""
LLM Re-ranker — uses Groq to re-rank top candidates and generate rich explanations.

Architecture:
  1. Takes top-20 candidates from the ranker
  2. Batch-sends structured prompts to Groq (2 batches of 10 to stay under token limits)
  3. LLM returns: adjusted_score, strengths, gaps, learning_path, explanation
  4. Falls back to rule-based explanations if LLM unavailable

The LLM call is optional — the system works fully without it. When available,
it adds personalized, nuanced explanations that the rule-based system can't match.
"""
import json
import logging
import math
from typing import Dict, List, Optional

from .feature_engine import get_graph

logger = logging.getLogger("margito.llm_reranker")

_llm_client = None


def _get_llm():
    global _llm_client
    if _llm_client is not None:
        return _llm_client
    try:
        from ..llm_client import llm_client
        _llm_client = llm_client
        return _llm_client
    except Exception:
        return None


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


async def rerank_with_llm(
    profile: Dict,
    candidates: List[Dict],
    batch_size: int = 10,
) -> List[Dict]:
    llm = _get_llm()

    if llm is None:
        for job in candidates:
            enrichment = _rule_based_enrichment(profile, job)
            job["llm_analysis"] = enrichment
            job["match_score"] = enrichment["adjusted_score"]
            job["explanation"] = enrichment["explanation"]
            job["strengths"] = enrichment["strengths"]
            job["gaps"] = enrichment["gaps"]
            job["learning_path"] = enrichment["learning_path"]
        return candidates

    all_enrichments = {}

    for batch_start in range(0, len(candidates), batch_size):
        batch = candidates[batch_start:batch_start + batch_size]
        prompt = _build_rerank_prompt(profile, batch)

        try:
            if hasattr(llm, "generate"):
                response = await llm.generate(
                    prompt,
                    system="You are a career matching expert. Return only valid JSON arrays.",
                    temperature=0.3,
                    max_tokens=4000,
                )
            elif hasattr(llm, "chat"):
                messages = [
                    {"role": "system", "content": "You are a career matching expert. Return only valid JSON arrays."},
                    {"role": "user", "content": prompt},
                ]
                response = await llm.chat(messages, temperature=0.3, max_tokens=4000)
            else:
                response = None

            if response:
                parsed = _parse_llm_response(response)
                if parsed:
                    for item in parsed:
                        idx = batch_start + (item.get("id", 1) - 1)
                        if 0 <= idx < len(candidates):
                            all_enrichments[idx] = item
        except Exception as e:
            logger.warning(f"LLM rerank batch failed: {e}")

    for i, job in enumerate(candidates):
        if i in all_enrichments:
            enrichment = all_enrichments[i]
            job["llm_analysis"] = enrichment
            adj = enrichment.get("adjusted_score", job.get("match_score", 50))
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
