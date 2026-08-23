"""
Smart job fetching pipeline.

Phase 1: LLM generates targeted job titles from full profile context.
Phase 2: Verification pipeline validates titles against user data.
Phase 3: Top 2-3 verified titles are sent to JSearch API.
Phase 4: Results run through the 5-stage recommendation pipeline.

This replaces the old approach of blindly generating 7-9 skill-combo queries.
"""
import logging
import hashlib
from typing import List, Dict, Optional

import httpx

from ..config import settings
from .llm_client import llm_json
from .recommender import recommend
from .job_api_manager import search_jobs_multi, get_api_status

logger = logging.getLogger("margito.job_fetcher")

JSEARCH_BASE = "https://jsearch.p.rapidapi.com"
MAX_SEARCH_QUERIES = 3
MAX_LLM_TITLES = 8

TITLE_GENERATION_SYSTEM = """You are a senior career advisor and job market expert.

Given a candidate's full profile, generate the BEST job titles/positions that match their skills, experience, and career goals.

RULES:
- Generate SPECIFIC, real job titles that exist on job boards (LinkedIn, Indeed, Glassdoor)
- Match the candidate's seniority level (don't suggest "Staff Engineer" for 0 years experience)
- Consider their skills, projects, education, interests, and career goal
- Each title must be a searchable query that will return real job listings
- Include a brief reason WHY this role fits the candidate
- 5-8 titles maximum, ordered by best fit first
- Titles should be concise and specific (e.g. "React Frontend Developer" not "Frontend Developer with React and TypeScript and JavaScript experience")

Return JSON: {"titles": [{"title": "...", "search_query": "...", "reason": "...", "fit_score": 85}]}
- title: the job title
- search_query: optimized search query for job boards (keep it short, 2-4 keywords)
- reason: 1 sentence why this fits
- fit_score: 0-100 estimate of how well this matches (be realistic, not everyone is 90+)"""

SENIORITY_MAP = {
    "intern": ["intern", "internship"],
    "entry_level": ["junior", "entry level", "associate"],
    "mid_level": ["mid level", "intermediate"],
    "senior": ["senior", "lead", "principal"],
    "executive": ["director", "vp", "head of", "chief"],
}


def _build_profile_context(profile: Dict) -> str:
    """Build a rich text summary of the user for the LLM."""
    parts = []

    if profile.get("name"):
        parts.append(f"Candidate: {profile['name']}")

    if profile.get("current_job_title"):
        parts.append(f"Current role: {profile['current_job_title']}")

    if profile.get("years_of_experience") is not None:
        yoe = profile["years_of_experience"]
        if yoe == 0:
            parts.append("Experience: Fresh graduate / no professional experience")
        elif yoe < 2:
            parts.append(f"Experience: {yoe} years (junior level)")
        elif yoe < 5:
            parts.append(f"Experience: {yoe} years (mid level)")
        elif yoe < 10:
            parts.append(f"Experience: {yoe} years (senior level)")
        else:
            parts.append(f"Experience: {yoe} years (staff/principal level)")

    if profile.get("target_seniority"):
        parts.append(f"Target seniority: {profile['target_seniority'].replace('_', ' ')}")

    if profile.get("career_stage"):
        parts.append(f"Career stage: {profile['career_stage'].replace('_', ' ')}")

    if profile.get("education_level"):
        edu = profile["education_level"]
        if profile.get("field_of_study"):
            edu += f" in {profile['field_of_study']}"
        parts.append(f"Education: {edu}")

    if profile.get("education_institution"):
        parts.append(f"Institution: {profile['education_institution']}")

    skills = profile.get("skills") or []
    if skills:
        if isinstance(skills[0], str):
            skill_names = skills[:15]
        else:
            skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in skills[:15]]
        parts.append(f"Technical skills: {', '.join(skill_names)}")

    if profile.get("interests"):
        parts.append(f"Interests: {', '.join(profile['interests'][:5])}")

    if profile.get("career_goal"):
        parts.append(f"Career goal: {profile['career_goal']}")

    if profile.get("work_mode"):
        parts.append(f"Preferred work mode: {', '.join(profile['work_mode'])}")

    if profile.get("employment_type"):
        parts.append(f"Preferred employment: {', '.join(profile['employment_type'])}")

    projects = profile.get("projects") or []
    if projects:
        proj_lines = []
        for p in projects[:5]:
            if isinstance(p, dict) and p.get("name"):
                desc = f" ({p['description'][:80]})" if p.get("description") else ""
                proj_lines.append(f"  - {p['name']}{desc}")
        if proj_lines:
            parts.append("Projects:\n" + "\n".join(proj_lines))

    if profile.get("certifications"):
        parts.append(f"Certifications: {', '.join(profile['certifications'][:5])}")

    if profile.get("location"):
        parts.append(f"Location: {profile['location']}")

    return "\n".join(parts)


def _extract_profile_skills(profile: Dict) -> List[str]:
    """Extract flat list of skill names from profile."""
    skills = profile.get("skills") or []
    if not skills:
        return []
    if isinstance(skills[0], str):
        return [s.lower() for s in skills]
    return [(s.get("name", "").lower()) for s in skills if s.get("name")]


def _verify_titles(
    llm_titles: List[Dict],
    profile: Dict,
) -> List[Dict]:
    """
    Phase 2: Validate each LLM-generated title against user data.

    Checks:
    1. Skill relevance — does the user have at least some matching skills?
    2. Seniority alignment — is the title appropriate for experience level?
    3. Deduplication — remove near-duplicate titles
    4. Length/quality — filter out garbage titles
    """
    profile_skills = _extract_profile_skills(profile)
    yoe = profile.get("years_of_experience") or 0
    target_seniority = (profile.get("target_seniority") or "").lower()

    verified = []
    seen_titles = set()

    for item in llm_titles:
        title = (item.get("title") or "").strip()
        search_query = (item.get("search_query") or title).strip()
        reason = (item.get("reason") or "").strip()
        fit_score = item.get("fit_score") or 50

        # --- Quality gates ---
        if not title or len(title) < 3 or len(title) > 80:
            continue

        # Deduplicate by normalized title
        norm_title = title.lower().replace("-", " ").replace("  ", " ").strip()
        if norm_title in seen_titles:
            continue
        # Also skip if title is substring of an already-seen title
        if any(norm_title in s or s in norm_title for s in seen_titles):
            continue
        seen_titles.add(norm_title)

        # --- Skill relevance check ---
        title_words = set(title.lower().replace("-", " ").split())
        skill_overlap = len(title_words & set(profile_skills))
        # At least 1 skill word should appear in the user's profile
        if profile_skills and skill_overlap == 0:
            # Check if the title is generic enough to be a fallback
            generic_titles = {
                "software engineer", "developer", "engineer", "analyst",
                "manager", "designer", "consultant", "specialist",
            }
            title_core = norm_title.split()[0] if norm_title.split() else ""
            if title_core not in generic_titles and not any(
                gt in norm_title for gt in generic_titles
            ):
                fit_score = max(fit_score - 30, 10)

        # --- Seniority alignment ---
        if yoe == 0 and any(senior in norm_title for senior in ["senior", "lead", "principal", "staff", "director"]):
            fit_score = max(fit_score - 40, 10)
        if yoe >= 8 and any(junior in norm_title for junior in ["junior", "entry", "intern", "associate"]):
            fit_score = max(fit_score - 30, 10)

        # --- Minimum threshold ---
        if fit_score < 25:
            continue

        verified.append({
            "title": title,
            "search_query": search_query,
            "reason": reason,
            "fit_score": fit_score,
        })

    # Sort by fit_score descending
    verified.sort(key=lambda x: x["fit_score"], reverse=True)
    return verified[:MAX_LLM_TITLES]


async def _generate_job_titles(profile_context: str) -> List[Dict]:
    """Phase 1: Send profile to LLM, get back targeted job titles."""
    result = await llm_json(
        system_prompt=TITLE_GENERATION_SYSTEM,
        user_prompt=profile_context,
        max_tokens=800,
    )
    if not result or not isinstance(result.get("titles"), list):
        return []
    return result["titles"]


def _pick_search_queries(
    verified_titles: List[Dict],
    location: str,
    is_remote: bool,
) -> List[Dict]:
    """Phase 3: Pick top 2-3 search queries from verified titles."""
    location_for_query = "" if is_remote else location
    queries = []

    for item in verified_titles[:MAX_SEARCH_QUERIES]:
        queries.append({
            "query": item["search_query"],
            "location": location_for_query,
            "title": item["title"],
            "reason": item.get("reason", ""),
        })

    return queries


# --- Job search now uses multi-API manager (job_api_manager.py) ---


async def search_jobs(
    query: str,
    location: str = "",
    page: int = 1,
    num_pages: int = 1,
) -> List[Dict]:
    """Search jobs using the multi-API fallback chain (JSearch → Jooble → Adzuna → Remotive → Arbeitnow)."""
    return await search_jobs_multi(query, location=location, page=page)


def _deduplicate_jobs(jobs: List[Dict]) -> List[Dict]:
    seen = set()
    unique = []
    for job in jobs:
        key = f"{(job.get('title') or '').lower()}|{(job.get('company') or '').lower()}"
        if key not in seen:
            seen.add(key)
            unique.append(job)
    return unique


# --- Main pipeline ---

async def auto_fetch_jobs(profile: Dict, top_k: int = 100) -> List[Dict]:
    """
    Smart job fetching pipeline:
    1. Build rich profile context
    2. LLM generates 5-8 targeted job titles
    3. Verification pipeline validates titles against user data
    4. Top 2-3 verified titles → JSearch (2-3 API calls max)
    5. Results → 5-stage recommendation pipeline
    """
    is_remote = any("remote" in (m or "").lower() for m in (profile.get("work_mode") or []))
    location = profile.get("location") or ""

    # Phase 1: Generate titles via LLM
    profile_context = _build_profile_context(profile)
    llm_titles = await _generate_job_titles(profile_context)

    if not llm_titles:
        # Fallback: use top skills as search queries (max 2)
        skills = profile.get("skills") or []
        if skills:
            if isinstance(skills[0], str):
                top_skills = skills[:2]
            else:
                top_skills = [s.get("name", "") for s in skills[:2] if s.get("name")]
        else:
            top_skills = ["software engineer"]
        queries = [{"query": s, "location": "" if is_remote else location, "title": s, "reason": ""} for s in top_skills]
        logger.info("LLM title generation failed, falling back to skill-based queries: %s", [q["query"] for q in queries])
    else:
        # Phase 2: Verify titles
        verified = _verify_titles(llm_titles, profile)

        if not verified:
            # Fallback: use raw LLM titles even if verification failed
            verified = [{"title": t.get("title", ""), "search_query": t.get("search_query", t.get("title", "")), "reason": t.get("reason", ""), "fit_score": 50} for t in llm_titles[:2]]
            logger.info("All titles failed verification, using raw LLM output")

        # Phase 3: Pick top queries
        queries = _pick_search_queries(verified, location, is_remote)
        logger.info(
            "Job search pipeline: %d LLM titles → %d verified → %d queries: %s",
            len(llm_titles), len(verified), len(queries),
            [q["query"] for q in queries],
        )

    # Phase 4: Execute JSearch queries (2-3 calls max)
    all_jobs = []
    for q in queries:
        jobs = await search_jobs(
            query=q["query"],
            location=q.get("location", ""),
            page=1,
            num_pages=1,
        )
        all_jobs.extend(jobs)

    unique = _deduplicate_jobs(all_jobs)

    if not unique:
        logger.warning("No jobs found for any of the %d queries", len(queries))
        return []

    # Phase 5: Run through 5-stage recommendation pipeline
    ranked = await recommend(profile, unique, top_k=top_k)
    return ranked


# --- Manual search (unchanged) ---

def _skill_overlap(profile_skills: List[str], job_skills: List[str]) -> float:
    if not job_skills:
        return 0.0
    profile_lower = {s.lower() for s in profile_skills}
    matched = sum(1 for s in job_skills if s.lower() in profile_lower)
    return matched / len(job_skills)


async def search_and_match(
    query: str,
    profile_text: str = "",
    profile_skills: Optional[List[str]] = None,
    location: str = "",
    page: int = 1,
    top_k: int = 20,
) -> List[Dict]:
    jobs = await search_jobs(query, location=location, page=page)
    if not jobs:
        return []

    if profile_skills:
        for job in jobs:
            overlap = _skill_overlap(profile_skills, job["required_skills"])
            job["match_score"] = round(max(0.0, min(100.0, overlap * 100)), 1)
            job["explanation"] = (
                f"Your skills match {job['match_score']:.0f}% of this role's requirements."
                if job["match_score"] > 0
                else "This role requires skills not in your current profile."
            )
    elif profile_text:
        # Extract skills from profile text for matching
        known_skills = [
            "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
            "Django", "FastAPI", "Flask", "Go", "Rust", "Java", "C++",
            "PostgreSQL", "MySQL", "MongoDB", "Redis", "Docker", "Kubernetes",
            "AWS", "GCP", "Azure", "Machine Learning", "Deep Learning",
            "PyTorch", "TensorFlow", "NLP", "SQL", "HTML", "CSS",
        ]
        text_skills = [s for s in known_skills if s.lower() in profile_text.lower()]
        for job in jobs:
            overlap = _skill_overlap(text_skills, job["required_skills"])
            job["match_score"] = round(max(0.0, min(100.0, overlap * 100)), 1)
            job["explanation"] = (
                f"Based on your profile, you match {job['match_score']:.0f}% of this role."
                if job["match_score"] > 0
                else "This role may be a stretch — but stretch roles build growth."
            )
    else:
        for job in jobs:
            job["match_score"] = 50.0
            job["explanation"] = "No profile provided — showing based on search relevance."

    jobs.sort(key=lambda j: j["match_score"], reverse=True)
    return jobs[:top_k]
