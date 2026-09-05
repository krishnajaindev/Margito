"""
Multi-API job search manager with automatic fallback.

Priority chain: JSearch → Jooble → Adzuna → SerpAPI → ScrapeDo → Remotive → Arbeitnow
When an API returns 429 or is exhausted, the next API in the chain is tried.
In-memory cache (24h TTL) prevents redundant calls across APIs.
"""
import asyncio
import hashlib
import logging
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import httpx

from ..config import settings

logger = logging.getLogger("margito.job_apis")

# ─── Currency ───────────────────────────────────────────────────────
# Source APIs report salaries in USD; Margito displays them in INR (₹) so the
# platform feels local. Kept as a module constant for easy adjustment.
USD_TO_INR = 83.0


def _inr(usd):
    """Convert a USD amount to an integer INR amount."""
    try:
        return int(round(float(usd) * USD_TO_INR))
    except (TypeError, ValueError):
        return None


def _inr_grouped(amount):
    """Format an integer using Indian digit grouping, e.g. 12,34,567."""
    try:
        n = int(amount)
    except (TypeError, ValueError):
        return ""
    neg = n < 0
    s = str(abs(n))
    if len(s) <= 3:
        return ("-" if neg else "") + s
    last3 = s[-3:]
    rest = s[:-3]
    groups = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    groups.append(rest)
    return ("-" if neg else "") + ",".join(reversed(groups)) + "," + last3

# ─── Cache ──────────────────────────────────────────────────────────

_CACHE: Dict[str, tuple] = {}  # key -> (jobs, timestamp)
_CACHE_TTL = 86400  # 24 hours


def _cache_key(query: str, location: str, page: int) -> str:
    raw = f"{query.lower().strip()}|{location.lower().strip()}|{page}"
    return hashlib.md5(raw.encode()).hexdigest()


def _get_cached(key: str) -> Optional[List[Dict]]:
    if key in _CACHE:
        jobs, ts = _CACHE[key]
        if time.time() - ts < _CACHE_TTL:
            return jobs
        del _CACHE[key]
    return None


def _set_cache(key: str, jobs: List[Dict]):
    _CACHE[key] = (jobs, time.time())
    # Evict old entries if cache grows too large
    if len(_CACHE) > 500:
        now = time.time()
        expired = [k for k, (_, ts) in _CACHE.items() if now - ts >= _CACHE_TTL]
        for k in expired:
            del _CACHE[k]


# ─── Rate limit tracking ────────────────────────────────────────────

@dataclass
class ApiHealth:
    name: str
    priority: int
    calls_this_month: int = 0
    monthly_limit: int = 999999
    exhausted_until: float = 0.0  # timestamp when quota resets
    consecutive_errors: int = 0
    last_error: str = ""
    requires_key: bool = True
    has_key: bool = True

    @property
    def is_available(self) -> bool:
        if self.exhausted_until and time.time() < self.exhausted_until:
            return False
        if self.calls_this_month >= self.monthly_limit:
            return False
        if not self.requires_key or self.has_key:
            if self.consecutive_errors < 5:
                return True
        return self.requires_key and not self.has_key and False

    def mark_rate_limited(self, retry_after: float = 2592000):
        """Mark as exhausted until retry_after (default: 30 days)."""
        self.exhausted_until = time.time() + retry_after
        logger.warning("API %s marked as exhausted for %.0fs", self.name, retry_after)

    def mark_error(self, error: str):
        self.consecutive_errors += 1
        self.last_error = error
        if self.consecutive_errors >= 5:
            self.exhausted_until = time.time() + 300  # 5 min cooldown

    def mark_success(self):
        self.consecutive_errors = 0
        self.calls_this_month += 1
        self.last_error = ""


_health: Dict[str, ApiHealth] = {}

# Pre-register all known APIs so get_api_status works before any call
for _name, _kw in {
    "jsearch": dict(priority=1, monthly_limit=500, requires_key=True, has_key=bool(settings.JSEARCH_API_KEY)),
    "jooble": dict(priority=2, monthly_limit=999999, requires_key=True, has_key=bool(settings.JOOBLE_API_KEY)),
    "adzuna": dict(priority=3, monthly_limit=250, requires_key=True, has_key=bool(settings.ADZUNA_APP_ID and settings.ADZUNA_API_KEY)),
    "serpapi": dict(priority=4, monthly_limit=100, requires_key=True, has_key=bool(settings.SERPAPI_KEY)),
    "scrapedo": dict(priority=5, monthly_limit=1000, requires_key=True, has_key=bool(settings.SCRAPEDO_TOKEN)),
    "remotive": dict(priority=6, monthly_limit=999999, requires_key=False, has_key=True),
    "arbeitnow": dict(priority=7, monthly_limit=999999, requires_key=False, has_key=True),
}.items():
    _health[_name] = ApiHealth(name=_name, **_kw)


def _get_health(name: str, **kwargs) -> ApiHealth:
    if name not in _health:
        _health[name] = ApiHealth(name=name, **kwargs)
    return _health[name]


# ─── Normalized job format ──────────────────────────────────────────

def _normalize(
    *,
    title: str,
    company: str,
    location: str = "Remote",
    description: str = "",
    url: str = "",
    source: str = "",
    logo: str = "",
    employment_type: str = "Full-time",
    posted_at: str = "",
    is_remote: bool = False,
    salary: str = "",
    min_salary: Optional[float] = None,
    max_salary: Optional[float] = None,
    skills: Optional[List[str]] = None,
    benefits: Optional[List[str]] = None,
    raw_id: str = "",
) -> Dict:
    short_id = hashlib.md5(raw_id.encode()).hexdigest()[:12] if raw_id else hashlib.md5(f"{title}{company}".encode()).hexdigest()[:12]

    # Convert USD salaries to INR and rebuild a localized salary string.
    min_inr = _inr(min_salary)
    max_inr = _inr(max_salary)
    inr_salary = _build_inr_salary(salary, min_inr, max_inr)

    return {
        "id": f"live-{short_id}",
        "title": title or "Unknown Role",
        "company": company or "Unknown Company",
        "location": location or "Remote",
        "employment_type": (employment_type or "Full-time").title(),
        "posted_at": posted_at[:10] if posted_at else "",
        "description": (description or "")[:2000],
        "required_skills": skills or [],
        "nice_to_have": [],
        "url": url,
        "source": source,
        "employer_logo": logo or "",
        "employer_website": "",
        "is_remote": is_remote,
        "salary": inr_salary,
        "min_salary": min_inr,
        "max_salary": max_inr,
        "benefits": benefits or [],
    }


def _build_inr_salary(original_salary: str, min_inr, max_inr) -> str:
    """
    Rebuild the salary display string in INR (₹).

    Preserves the pay period (/yr, /mo, /hr  …) from the original USD string
    when present, otherwise defaults to annual.
    """
    period = ""
    for p in ("/yr", "/year", "/mo", "/month", "/wk", "/week", "/hr", "/hour"):
        if p in (original_salary or "").lower():
            period = p
            break
    if not period:
        period = "/yr"
    label = {"mo": "mo", "month": "mo", "wk": "wk", "week": "wk",
             "hr": "hr", "hour": "hr", "yr": "yr", "year": "yr"}.get(period[1:], "yr")

    if max_inr:
        return f"₹{_inr_grouped(min_inr)} - ₹{_inr_grouped(max_inr)}/{label}"
    if min_inr:
        return f"₹{_inr_grouped(min_inr)}/{label}"
    return original_salary or ""


# ═══════════════════════════════════════════════════════════════════
# API ADAPTERS
# ═══════════════════════════════════════════════════════════════════

# ─── 1. JSearch (RapidAPI) ──────────────────────────────────────

async def _jsearch(query: str, location: str = "", page: int = 1) -> List[Dict]:
    health = _get_health("jsearch", priority=1, monthly_limit=500, requires_key=True, has_key=bool(settings.JSEARCH_API_KEY))
    if not health.is_available:
        return []

    params = {"query": query, "page": str(page), "num_pages": "1"}
    if location:
        params["location"] = location
    else:
        params["country"] = "us"

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                "https://jsearch.p.rapidapi.com/search",
                params=params,
                headers={
                    "x-rapidapi-host": "jsearch.p.rapidapi.com",
                    "x-rapidapi-key": settings.JSEARCH_API_KEY,
                },
            )
            if resp.status_code == 429:
                retry = int(resp.headers.get("Retry-After", "2592000"))
                health.mark_rate_limited(retry)
                logger.warning("JSearch 429, marked exhausted for %ds", retry)
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            return [_parse_jsearch(j) for j in (data.get("data") or [])]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("JSearch failed: %s", exc)
        return []


def _parse_jsearch(raw: Dict) -> Dict:
    skills = raw.get("job_required_skills") or []
    desc = raw.get("job_description") or ""
    if not skills:
        words = set()
        for term in [
            "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
            "Django", "FastAPI", "Go", "Rust", "Java", "C++", "Swift",
            "PostgreSQL", "MySQL", "MongoDB", "Docker", "Kubernetes",
            "AWS", "GCP", "Azure", "Machine Learning", "PyTorch", "TensorFlow",
            "SQL", "HTML", "CSS", "Vue.js", "Angular", "Figma", "Git",
            "CI/CD", "Linux", "REST", "GraphQL", "Agile", "Scrum",
        ]:
            if term.lower() in desc.lower():
                words.add(term)
        skills = list(words)[:10]

    city = raw.get("job_city") or ""
    state = raw.get("job_state") or ""
    country = raw.get("job_country") or ""
    loc_parts = [p for p in [city, state, country] if p]

    apply_link = raw.get("job_apply_link") or ""
    if not apply_link:
        opts = raw.get("apply_options") or []
        if opts:
            apply_link = opts[0].get("apply_link") or ""

    min_sal = raw.get("job_min_salary")
    max_sal = raw.get("job_max_salary")
    salary_period = (raw.get("job_salary_period") or "").upper()
    salary_str = raw.get("job_salary_string") or ""
    if not salary_str and min_sal:
        period = {"YEAR": "/yr", "MONTH": "/mo", "HOUR": "/hr", "WEEK": "/wk"}.get(salary_period, "")
        salary_str = f"${int(min_sal):,} - ${int(max_sal):,}{period}" if max_sal else f"${int(min_sal):,}{period}"

    return _normalize(
        title=raw.get("job_title") or "",
        company=raw.get("employer_name") or "",
        location=", ".join(loc_parts) if loc_parts else "Remote",
        description=desc,
        url=apply_link,
        source=raw.get("job_publisher") or "jsearch",
        logo=raw.get("employer_logo") or "",
        employment_type=raw.get("job_employment_type") or "Full-time",
        posted_at=raw.get("job_posted_at_datetime_utc") or "",
        is_remote=bool(raw.get("job_is_remote")),
        salary=salary_str,
        min_salary=min_sal,
        max_salary=max_sal,
        skills=skills,
        benefits=raw.get("job_benefits_strings") or raw.get("job_benefits") or [],
        raw_id=raw.get("job_id") or f"{title}{company}",
    )


# ─── 2. Jooble ───────────────────────────────────────────────────

async def _jooble(query: str, location: str = "", page: int = 1) -> List[Dict]:
    health = _get_health("jooble", priority=2, monthly_limit=999999, requires_key=True, has_key=bool(settings.JOOBLE_API_KEY))
    if not health.is_available:
        return []

    body = {"query": query, "page": str(page)}
    if location:
        body["location"] = location

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                f"https://jooble.org/api/{settings.JOOBLE_API_KEY}",
                json=body,
            )
            if resp.status_code == 429:
                health.mark_rate_limited()
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            jobs = data.get("jobs") or []
            return [_parse_jooble(j) for j in jobs[:10]]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("Jooble failed: %s", exc)
        return []


def _parse_jooble(raw: Dict) -> Dict:
    salary_parts = []
    if raw.get("salary"):
        salary_parts.append(raw["salary"])

    return _normalize(
        title=raw.get("title") or "",
        company=raw.get("company") or "",
        location=raw.get("location") or "Remote",
        description=raw.get("snippet") or raw.get("description") or "",
        url=raw.get("link") or raw.get("url") or "",
        source="jooble",
        logo=raw.get("company_logo") or "",
        employment_type=raw.get("employmentType") or "Full-time",
        posted_at=raw.get("date") or "",
        is_remote="remote" in (raw.get("location") or "").lower(),
        salary=" ".join(salary_parts),
        skills=[],
        raw_id=raw.get("id") or raw.get("link") or f"{raw.get('title','')}{raw.get('company','')}",
    )


# ─── 3. Adzuna ───────────────────────────────────────────────────

async def _adzuna(query: str, location: str = "", page: int = 1) -> List[Dict]:
    health = _get_health("adzuna", priority=3, monthly_limit=250, requires_key=True, has_key=bool(settings.ADZUNA_APP_ID and settings.ADZUNA_API_KEY))
    if not health.is_available:
        return []

    params = {
        "results_per_page": "10",
        "page": str(page),
        "what": query,
        "content-type": "application/json",
    }
    if location:
        params["where"] = location

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                f"https://api.adzuna.com/v1/api/jobs/us/search/1",
                params=params,
                auth=(settings.ADZUNA_APP_ID, settings.ADZUNA_API_KEY),
            )
            if resp.status_code == 429:
                health.mark_rate_limited()
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            return [_parse_adzuna(j) for j in (data.get("results") or [])[:10]]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("Adzuna failed: %s", exc)
        return []


def _parse_adzuna(raw: Dict) -> Dict:
    loc = raw.get("location") or {}
    display = loc.get("display_name") or "Remote"
    title = raw.get("title") or ""
    company = (raw.get("company") or {}).get("display_name") or ""
    desc = raw.get("description") or ""
    # Strip HTML tags from Adzuna descriptions
    import re
    desc = re.sub(r"<[^>]+>", " ", desc).strip()

    min_sal = raw.get("salary_min")
    max_sal = raw.get("salary_max")
    salary_str = ""
    if min_sal:
        salary_str = f"${int(min_sal):,} - ${int(max_sal):,}/yr" if max_sal else f"${int(min_sal):,}/yr"

    return _normalize(
        title=title,
        company=company,
        location=display,
        description=desc,
        url=raw.get("redirect_url") or "",
        source="adzuna",
        logo=(raw.get("company") or {}).get("logo") or "",
        employment_type=raw.get("contract_type") or "Full-time",
        posted_at=raw.get("created") or "",
        is_remote="remote" in display.lower(),
        salary=salary_str,
        min_salary=min_sal,
        max_salary=max_sal,
        skills=[],
        raw_id=str(raw.get("id") or ""),
    )


# ─── 4. Remotive ─────────────────────────────────────────────────

async def _remotive(query: str, location: str = "", page: int = 1) -> List[Dict]:
    health = _get_health("remotive", priority=4, monthly_limit=999999, requires_key=False, has_key=True)
    if not health.is_available:
        return []

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                "https://remotive.com/api/remote-jobs",
                params={"search": query, "limit": "10"},
            )
            if resp.status_code == 429:
                health.mark_rate_limited(retry_after=86400)
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            jobs = data.get("jobs") or []
            return [_parse_remotive(j) for j in jobs[:10]]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("Remotive failed: %s", exc)
        return []


def _parse_remotive(raw: Dict) -> Dict:
    tags = raw.get("tags") or []
    company_logo = raw.get("company_logo") or ""
    return _normalize(
        title=raw.get("title") or "",
        company=raw.get("company_name") or "",
        location=raw.get("candidate_required_location") or "Worldwide",
        description=raw.get("description") or "",
        url=raw.get("url") or "",
        source="remotive",
        logo=company_logo,
        employment_type=raw.get("job_type") or "Full-time",
        posted_at=raw.get("publication_date") or "",
        is_remote=True,
        salary=raw.get("salary") or "",
        skills=tags[:10],
        raw_id=str(raw.get("id") or ""),
    )


# ─── 5. Arbeitnow ────────────────────────────────────────────────

async def _arbeitnow(query: str, location: str = "", page: int = 1) -> List[Dict]:
    health = _get_health("arbeitnow", priority=7, monthly_limit=999999, requires_key=False, has_key=True)
    if not health.is_available:
        return []

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                "https://www.arbeitnow.com/api/job-board-api",
                params={"page": str(page)},
            )
            if resp.status_code == 429:
                health.mark_rate_limited(retry_after=86400)
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            jobs = data.get("data") or []
            # Client-side filter since API doesn't have search param
            q_lower = query.lower()
            filtered = [
                j for j in jobs
                if q_lower in (j.get("title") or "").lower()
                or q_lower in (j.get("description") or "").lower()
                or any(q_lower in (tag or "").lower() for tag in (j.get("tags") or []))
            ]
            return [_parse_arbeitnow(j) for j in filtered[:10]]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("Arbeitnow failed: %s", exc)
        return []


def _parse_arbeitnow(raw: Dict) -> Dict:
    tags = raw.get("tags") or []
    return _normalize(
        title=raw.get("title") or "",
        company=raw.get("company_name") or "",
        location=raw.get("location") or "Remote",
        description=raw.get("description") or "",
        url=raw.get("url") or raw.get("apply_url") or "",
        source="arbeitnow",
        logo=raw.get("company_logo") or "",
        employment_type="Full-time" if not raw.get("remote") else "Remote",
        posted_at=raw.get("created_at") or "",
        is_remote=bool(raw.get("remote")),
        salary=raw.get("salary") or "",
        skills=tags[:10],
        raw_id=str(raw.get("id") or ""),
    )


# ─── 6. SerpAPI (Google Jobs) ──────────────────────────────────

async def _serpapi(query: str, location: str = "", page: int = 1) -> List[Dict]:
    """Search Google Jobs via SerpAPI. Returns structured job listings."""
    health = _get_health("serpapi", priority=4, monthly_limit=100, requires_key=True, has_key=bool(settings.SERPAPI_KEY))
    if not health.is_available:
        return []

    params = {
        "engine": "google_jobs",
        "q": query,
        "api_key": settings.SERPAPI_KEY,
        "hl": "en",
    }
    if location:
        params["location"] = location

    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.get("https://serpapi.com/search", params=params)
            if resp.status_code == 429:
                health.mark_rate_limited()
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()
            data = resp.json()
            jobs = data.get("jobs_results") or []
            return [_parse_serpapi(j) for j in jobs[:10]]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("SerpAPI failed: %s", exc)
        return []


def _parse_serpapi(raw: Dict) -> Dict:
    """Parse a Google Jobs result from SerpAPI into normalized format."""
    import re as _re

    title = raw.get("title") or ""
    company = raw.get("company_name") or ""
    desc = raw.get("description") or ""
    # Strip HTML tags
    desc = _re.sub(r"<[^>]+>", " ", desc).strip()

    extensions = raw.get("detected_extensions") or {}
    salary_str = extensions.get("salary") or ""
    posted_at = extensions.get("posted_at") or ""
    schedule_type = extensions.get("schedule_type") or "Full-time"

    # Extract location from title or dedicated field
    loc = raw.get("location") or ""
    if not loc and " - " in title:
        parts = title.split(" - ")
        if len(parts) > 1:
            loc = parts[-1].strip()

    # Get apply link
    apply_link = raw.get("share_link") or ""
    related = raw.get("related_links") or []
    if related and not apply_link:
        apply_link = related[0].get("link") or ""

    # Extract skills from description (keyword scan)
    skills = []
    skill_terms = [
        "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
        "Django", "FastAPI", "Go", "Rust", "Java", "C++", "Swift",
        "PostgreSQL", "MySQL", "MongoDB", "Docker", "Kubernetes",
        "AWS", "GCP", "Azure", "Machine Learning", "PyTorch", "TensorFlow",
        "SQL", "HTML", "CSS", "Vue.js", "Angular", "Figma", "Git",
        "CI/CD", "Linux", "REST", "GraphQL", "Agile", "Scrum",
    ]
    desc_lower = desc.lower()
    for term in skill_terms:
        if term.lower() in desc_lower:
            skills.append(term)

    return _normalize(
        title=title,
        company=company,
        location=loc or "Remote",
        description=desc,
        url=apply_link,
        source="google_jobs",
        logo=raw.get("thumbnail") or "",
        employment_type=schedule_type,
        posted_at=posted_at,
        is_remote="remote" in loc.lower() or "remote" in title.lower(),
        salary=salary_str,
        skills=skills[:10],
        raw_id=raw.get("job_id") or f"{title}{company}",
    )


# ─── 7. ScrapeDo (scraping proxy for blocked job boards) ───────

async def _scrapedo(query: str, location: str = "", page: int = 1) -> List[Dict]:
    """Use ScrapeDo as a proxy to scrape Indeed job listings.

    ScrapeDo handles CAPTCHAs, IP rotation, and JS rendering.
    Indeed blocks direct API access, so we use ScrapeDo's proxy.
    """
    health = _get_health("scrapedo", priority=5, monthly_limit=1000, requires_key=True, has_key=bool(settings.SCRAPEDO_TOKEN))
    if not health.is_available:
        return []

    # Build Indeed search URL
    search_query = query
    if location:
        search_query += f" {location}"
    indeed_url = f"https://www.indeed.com/jobs?q={search_query.replace(' ', '+')}&sort=date"

    params = {
        "token": settings.SCRAPEDO_TOKEN,
        "url": indeed_url,
        "render": "true",
        "country": "us",
    }

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get("https://api.scrapedo.com/v1", params=params)
            if resp.status_code == 429:
                health.mark_rate_limited(retry_after=86400)
                return []
            if resp.status_code != 200:
                health.mark_error(f"HTTP {resp.status_code}")
                return []
            health.mark_success()

            # ScrapeDo returns HTML — parse job cards
            html = resp.text
            return _parse_indeed_html(html)[:10]
    except Exception as exc:
        health.mark_error(str(exc))
        logger.warning("ScrapeDo/Indeed failed: %s", exc)
        return []


def _parse_indeed_html(html: str) -> List[Dict]:
    """Extract job data from Indeed HTML using regex (no lxml dependency)."""
    import re as _re

    jobs = []
    # Indeed job cards follow predictable patterns
    # Title pattern: <h2 class="jobTitle">...<a ... title="...">TITLE</a>
    title_pattern = _re.compile(
        r'<h2[^>]*class="[^"]*jobTitle[^"]*"[^>]*>.*?<a[^>]*title="([^"]*)"',
        _re.DOTALL | _re.IGNORECASE,
    )
    # Company pattern: <span data-testid="company-name">COMPANY</span>
    company_pattern = _re.compile(
        r'<span[^>]*data-testid="company-name"[^>]*>([^<]+)</span>',
        _re.DOTALL | _re.IGNORECASE,
    )
    # Location pattern: <div data-testid="text-location">LOCATION</div>
    location_pattern = _re.compile(
        r'<div[^>]*data-testid="text-location"[^>]*>([^<]+)</div>',
        _re.DOTALL | _re.IGNORECASE,
    )
    # Snippet pattern: <div id="jobDescriptionText" ...>DESCRIPTION</div>
    snippet_pattern = _re.compile(
        r'<div[^>]*id="jobDescriptionText"[^>]*>(.*?)</div>',
        _re.DOTALL | _re.IGNORECASE,
    )
    # Link pattern: /rc/clk?jk=...&fccid=...
    link_pattern = _re.compile(r'href="(/rc/clk\?[^"]+)"')

    titles = title_pattern.findall(html)
    companies = company_pattern.findall(html)
    locations = location_pattern.findall(html)
    snippets = snippet_pattern.findall(html)
    links = link_pattern.findall(html)

    for i in range(min(len(titles), 10)):
        title = _re.sub(r'<[^>]+>', '', titles[i]).strip() if i < len(titles) else ""
        company = companies[i].strip() if i < len(companies) else "Unknown"
        loc = locations[i].strip() if i < len(locations) else "Remote"
        desc = _re.sub(r'<[^>]+>', ' ', snippets[i]).strip()[:2000] if i < len(snippets) else ""
        link = f"https://www.indeed.com{links[i]}" if i < len(links) else ""

        # Extract skills from description
        skills = []
        skill_terms = [
            "Python", "JavaScript", "TypeScript", "React", "Next.js", "Node.js",
            "Django", "FastAPI", "Go", "Rust", "Java", "C++", "Swift",
            "PostgreSQL", "MySQL", "MongoDB", "Docker", "Kubernetes",
            "AWS", "GCP", "Azure", "Machine Learning", "PyTorch", "TensorFlow",
            "SQL", "HTML", "CSS", "Vue.js", "Angular", "Figma", "Git",
            "CI/CD", "Linux", "REST", "GraphQL", "Agile", "Scrum",
        ]
        desc_lower = desc.lower()
        for term in skill_terms:
            if term.lower() in desc_lower:
                skills.append(term)

        if title:
            jobs.append(_normalize(
                title=title,
                company=company,
                location=loc,
                description=desc,
                url=link,
                source="indeed",
                logo="",
                employment_type="Full-time",
                posted_at="",
                is_remote="remote" in loc.lower(),
                salary="",
                skills=skills[:10],
                raw_id=f"indeed-{title}-{company}",
            ))

    return jobs


# ═══════════════════════════════════════════════════════════════════
# FALLBACK ORCHESTRATOR
# ═══════════════════════════════════════════════════════════════════

# Priority-ordered list of API adapters
_API_CHAIN = [
    ("jsearch", _jsearch),
    ("jooble", _jooble),
    ("adzuna", _adzuna),
    ("serpapi", _serpapi),
    ("scrapedo", _scrapedo),
    ("remotive", _remotive),
    ("arbeitnow", _arbeitnow),
]


async def search_jobs_multi(
    query: str,
    location: str = "",
    page: int = 1,
) -> List[Dict]:
    """
    Search jobs across multiple APIs with automatic fallback.
    Returns results from the first API that succeeds.
    Uses in-memory cache to avoid redundant calls.
    """
    key = _cache_key(query, location, page)
    cached = _get_cached(key)
    if cached is not None:
        logger.debug("Cache hit for query=%s", query)
        return cached

    for name, adapter in _API_CHAIN:
        health = _get_health(name)
        if not health.is_available:
            continue

        try:
            jobs = await adapter(query, location=location, page=page)
            if jobs:
                _set_cache(key, jobs)
                logger.info("Job search: %d results from %s for query=%s", len(jobs), name, query)
                return jobs
        except Exception as exc:
            health.mark_error(str(exc))
            logger.warning("API %s failed for query=%s: %s", name, query, exc)

    logger.warning("All job APIs exhausted or failed for query=%s", query)
    return []


def get_api_status() -> Dict[str, Dict]:
    """Return current status of all APIs for debugging/monitoring."""
    status = {}
    for name, _ in _API_CHAIN:
        h = _get_health(name)
        status[name] = {
            "priority": h.priority,
            "available": h.is_available,
            "calls_this_month": h.calls_this_month,
            "monthly_limit": h.monthly_limit,
            "consecutive_errors": h.consecutive_errors,
            "last_error": h.last_error,
        }
    return status
