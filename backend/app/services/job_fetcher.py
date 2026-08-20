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

logger = logging.getLogger("margito.job_fetcher")

JSEARCH_BASE = "https://jsearch.p.rapidapi.com"
_CACHE: Dict[str, List[Dict]] = {}
_CACHE_TTL = 3600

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


# --- JSearch API (kept from original) ---

def _cache_key(query: str, location: str, page: int) -> str:
    raw = f"{query}|{location}|{page}"
    return hashlib.md5(raw.encode()).hexdigest()


def _parse_job(raw: Dict) -> Dict:
    skills = raw.get("job_required_skills") or []
    desc = raw.get("job_description") or ""
    if not skills:
        words = set()
        for term in [
            "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
            "Django", "FastAPI", "Flask", "Go", "Rust", "Java", "C++", "Swift",
            "Kotlin", "Flutter", "Dart", "PostgreSQL", "MySQL", "MongoDB", "Redis",
            "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Terraform", "CI/CD",
            "Linux", "Git", "REST", "GraphQL", "Machine Learning", "Deep Learning",
            "PyTorch", "TensorFlow", "NLP", "SQL", "HTML", "CSS", "Tailwind CSS",
            "Vue.js", "Angular", "Svelte", "Redux", "Figma", "Selenium", "Jest",
            "Playwright", "Firebase", "Supabase", "Auth0", "Lua", "C#", "Ruby",
            "PHP", "Scala", "Elixir", "Haskell", "Perl", "R", "MATLAB", "SAS",
            "Power BI", "Tableau", "Salesforce", "HubSpot", "SEO", "Google Ads",
            "Facebook Ads", "JIRA", "Confluence", "Agile", "Scrum",
        ]:
            if term.lower() in desc.lower():
                words.add(term)
        skills = list(words)[:10]

    title = raw.get("job_title") or "Unknown Role"
    company = raw.get("employer_name") or "Unknown Company"
    city = raw.get("job_city") or ""
    state = raw.get("job_state") or ""
    country = raw.get("job_country") or ""
    location_parts = [p for p in [city, state, country] if p]
    location = ", ".join(location_parts) if location_parts else "Remote"

    emp_type = (raw.get("job_employment_type") or "Full-time").title()
    posted = raw.get("job_posted_at_datetime_utc") or ""

    apply_link = raw.get("job_apply_link") or ""
    if not apply_link:
        opts = raw.get("apply_options") or []
        if opts:
            apply_link = opts[0].get("apply_link") or ""

    job_id = raw.get("job_id") or ""
    short_id = hashlib.md5(job_id.encode()).hexdigest()[:12]

    min_sal = raw.get("job_min_salary")
    max_sal = raw.get("job_max_salary")
    salary_period = (raw.get("job_salary_period") or "").upper()
    salary_str = raw.get("job_salary_string") or ""
    if not salary_str and min_sal:
        period = {"YEAR": "/yr", "MONTH": "/mo", "HOUR": "/hr", "WEEK": "/wk"}.get(salary_period, "")
        if max_sal:
            salary_str = f"${int(min_sal):,} - ${int(max_sal):,}{period}"
        else:
            salary_str = f"${int(min_sal):,}{period}"

    return {
        "id": f"live-{short_id}",
        "title": title,
        "company": company,
        "location": location,
        "employment_type": emp_type,
        "posted_at": posted[:10] if posted else "",
        "description": (desc or "")[:2000],
        "required_skills": skills,
        "nice_to_have": [],
        "url": apply_link,
        "source": raw.get("job_publisher") or "jsearch",
        "employer_logo": raw.get("employer_logo") or "",
        "employer_website": raw.get("employer_website") or "",
        "is_remote": bool(raw.get("job_is_remote")),
        "salary": salary_str,
        "min_salary": min_sal,
        "max_salary": max_sal,
        "benefits": raw.get("job_benefits_strings") or raw.get("job_benefits") or [],
    }


async def _jsearch_request(query: str, location: str = "", page: int = 1, num_pages: int = 1) -> List[Dict]:
    if not settings.JSEARCH_API_KEY:
        return []

    params = {
        "query": query,
        "page": str(page),
        "num_pages": str(num_pages),
    }
    if location:
        params["location"] = location
        params["num_pages"] = "1"
    else:
        params["country"] = "us"

    headers = {
        "x-rapidapi-host": "jsearch.p.rapidapi.com",
        "x-rapidapi-key": settings.JSEARCH_API_KEY,
    }

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                f"{JSEARCH_BASE}/search",
                params=params,
                headers=headers,
            )
            if resp.status_code != 200:
                logger.warning("JSearch returned %s for query=%s", resp.status_code, query)
                return []
            data = resp.json()
            return [_parse_job(j) for j in (data.get("data") or [])]
    except Exception as exc:
        logger.warning("JSearch API failed for query=%s: %s", query, exc)
        return []


async def search_jobs(
    query: str,
    location: str = "",
    page: int = 1,
    num_pages: int = 1,
) -> List[Dict]:
    cache_key = _cache_key(query, location, page)
    if cache_key in _CACHE:
        return _CACHE[cache_key]

    jobs = await _jsearch_request(query, location=location, page=page, num_pages=num_pages)
    if jobs:
        _CACHE[cache_key] = jobs
    return jobs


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
