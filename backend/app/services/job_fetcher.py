import logging
import hashlib
from typing import List, Dict, Optional

import httpx

from ..config import settings

logger = logging.getLogger("margito.job_fetcher")

JSEARCH_BASE = "https://jsearch.p.rapidapi.com"
_CACHE: Dict[str, List[Dict]] = {}
_CACHE_TTL = 3600

SENIORITY_QUERIES = {
    "intern": "intern",
    "entry_level": "entry level junior",
    "mid_level": "mid level",
    "senior": "senior lead",
    "executive": "director VP executive",
}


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


def _skill_overlap(profile_skills: List[str], job_skills: List[str]) -> float:
    if not job_skills:
        return 0.0
    profile_lower = {s.lower() for s in profile_skills}
    matched = sum(1 for s in job_skills if s.lower() in profile_lower)
    return matched / len(job_skills)


def _text_skill_extract(text: str, max_skills: int = 20) -> List[str]:
    known = [
        "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
        "Django", "FastAPI", "Flask", "Spring Boot", "Go", "Rust", "Java", "C++",
        "C#", "Swift", "Kotlin", "Flutter", "Dart", "PostgreSQL", "MySQL",
        "MongoDB", "Redis", "Elasticsearch", "Docker", "Kubernetes", "AWS",
        "GCP", "Azure", "Terraform", "Ansible", "CI/CD", "Linux", "Git",
        "REST API", "GraphQL", "gRPC", "Machine Learning", "Deep Learning",
        "PyTorch", "TensorFlow", "NLP", "Computer Vision", "LLM", "MLOps",
        "Pandas", "NumPy", "Scikit-learn", "SQL", "HTML", "CSS", "Tailwind CSS",
        "Vue.js", "Angular", "Svelte", "Figma", "Selenium", "Jest", "Playwright",
        "Firebase", "Supabase", "Auth0", "R", "Tableau", "Power BI",
        "Google Analytics", "SEO", "JIRA", "Agile", "Scrum",
    ]
    found = []
    text_lower = text.lower()
    for skill in known:
        if skill.lower() in text_lower and skill not in found:
            found.append(skill)
            if len(found) >= max_skills:
                break
    return found


def _build_smart_queries(profile: Dict) -> List[Dict]:
    skills = profile.get("skills") or []
    interests = profile.get("interests") or []
    location = profile.get("location") or ""
    work_mode = profile.get("work_mode") or []
    employment_type = profile.get("employment_type") or []
    seniority = profile.get("target_seniority") or ""
    career_stage = profile.get("career_stage") or ""
    field_of_study = profile.get("field_of_study") or ""

    top_skills = skills[:5] if isinstance(skills[0] if skills else None, str) else [
        s.get("name", s) if isinstance(s, dict) else str(s)
        for s in skills[:5]
    ]

    seniority_term = SENIORITY_QUERIES.get(seniority or career_stage or "", "")
    is_remote = any("remote" in (m or "").lower() for m in work_mode)
    location_for_query = "" if is_remote else location

    queries = []

    if len(top_skills) >= 2:
        queries.append({"query": f"{top_skills[0]} {top_skills[1]}", "location": location_for_query})
    if len(top_skills) >= 3:
        queries.append({"query": f"{top_skills[0]} {top_skills[2]}", "location": location_for_query})

    for skill in top_skills[:3]:
        q = skill
        if seniority_term:
            q += f" {seniority_term}"
        queries.append({"query": q, "location": location_for_query})

    if top_skills:
        queries.append({"query": top_skills[0], "location": location_for_query})

    for interest in interests[:2]:
        q = interest
        if seniority_term:
            q += f" {seniority_term}"
        queries.append({"query": q, "location": location_for_query})

    if field_of_study:
        queries.append({"query": field_of_study, "location": location_for_query})

    if not queries:
        queries.append({"query": "software engineer", "location": ""})

    return queries


def _score_job(job: Dict, profile: Dict) -> float:
    profile_skills = profile.get("skills") or []
    if isinstance(profile_skills[0] if profile_skills else None, str):
        skill_names = [s.lower() for s in profile_skills]
    else:
        skill_names = [(s.get("name", "") if isinstance(s, dict) else str(s)).lower() for s in profile_skills]

    job_skills_lower = [s.lower() for s in (job.get("required_skills") or [])]

    skill_score = 0.0
    if job_skills_lower and skill_names:
        matched = sum(1 for s in job_skills_lower if s in skill_names)
        skill_score = matched / len(job_skills_lower) * 60

    emp_type = (job.get("employment_type") or "").lower()
    desired_types = [t.lower() for t in (profile.get("employment_type") or [])]
    emp_score = 0.0
    if desired_types:
        if any(t in emp_type for t in desired_types):
            emp_score = 15
        elif emp_type in ["full-time", "full_time"]:
            emp_score = 8
    else:
        emp_score = 10

    is_remote_job = job.get("is_remote", False)
    work_modes = [m.lower() for m in (profile.get("work_mode") or [])]
    mode_score = 0.0
    if work_modes:
        if is_remote_job and any("remote" in m for m in work_modes):
            mode_score = 15
        elif not is_remote_job and any(("onsite" in m or "in-office" in m or "hybrid" in m) for m in work_modes):
            mode_score = 15
        elif "hybrid" in work_modes:
            mode_score = 10
    else:
        mode_score = 10

    return round(min(100.0, skill_score + emp_score + mode_score), 1)


def _deduplicate_jobs(jobs: List[Dict]) -> List[Dict]:
    seen = set()
    unique = []
    for job in jobs:
        key = f"{(job.get('title') or '').lower()}|{(job.get('company') or '').lower()}"
        if key not in seen:
            seen.add(key)
            unique.append(job)
    return unique


async def auto_fetch_jobs(profile: Dict, top_k: int = 100) -> List[Dict]:
    queries = _build_smart_queries(profile)
    all_jobs = []

    for q in queries:
        jobs_p1 = await search_jobs(
            query=q["query"],
            location=q.get("location", ""),
            page=1,
            num_pages=1,
        )
        all_jobs.extend(jobs_p1)
        if len(jobs_p1) >= 10:
            jobs_p2 = await search_jobs(
                query=q["query"],
                location=q.get("location", ""),
                page=2,
                num_pages=1,
            )
            all_jobs.extend(jobs_p2)

    unique = _deduplicate_jobs(all_jobs)

    for job in unique:
        job["match_score"] = _score_job(job, profile)
        profile_skills = profile.get("skills") or []
        if isinstance(profile_skills[0] if profile_skills else None, str):
            skill_names = [s.lower() for s in profile_skills]
        else:
            skill_names = [(s.get("name", "") if isinstance(s, dict) else str(s)).lower() for s in profile_skills]

        job_skills_lower = [s.lower() for s in (job.get("required_skills") or [])]
        matched = [s for s in (job.get("required_skills") or []) if s.lower() in skill_names]
        missing = [s for s in (job.get("required_skills") or []) if s.lower() not in skill_names]
        job["matched_skills"] = matched
        job["missing_skills"] = missing

        if job["match_score"] >= 60:
            job["explanation"] = f"Strong match — you cover {len(matched)}/{len(job_skills_lower)} required skills."
        elif job["match_score"] >= 30:
            job["explanation"] = f"Partial match — you have {len(matched)}/{len(job_skills_lower)} of the skills."
        else:
            job["explanation"] = "Stretch role — builds on your existing skills."

    unique.sort(key=lambda j: j["match_score"], reverse=True)
    return unique[:top_k]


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
        text_skills = _text_skill_extract(profile_text)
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
