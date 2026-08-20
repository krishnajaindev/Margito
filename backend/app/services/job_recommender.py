"""
Advanced job recommendation engine.

Multi-signal scoring pipeline:
  1. Skill taxonomy alignment (exact + category-level fuzzy matching)
  2. Semantic similarity (HashingVectorizer cosine distance)
  3. Experience level fit
  4. Work mode alignment
  5. Employment type alignment
  6. Salary signal
  7. Location relevance
  8. Career trajectory bonus (nice-to-have skills user already has)
"""
import json
import logging
import math
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from .embedding_service import get_embedding

logger = logging.getLogger("margito.recommender")

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

_taxonomy: Optional[Dict] = None
_role_reqs: Optional[List[Dict]] = None
_category_index: Optional[Dict[str, str]] = None
_alias_index: Optional[Dict[str, str]] = None


def _load_taxonomy() -> Dict:
    global _taxonomy
    if _taxonomy is None:
        path = DATA_DIR / "skill_taxonomy.json"
        with open(path, "r", encoding="utf-8") as f:
            _taxonomy = json.load(f)
    return _taxonomy


def _load_roles() -> List[Dict]:
    global _role_reqs
    if _role_reqs is None:
        path = DATA_DIR / "role_requirements.json"
        with open(path, "r", encoding="utf-8") as f:
            _role_reqs = json.load(f)
    return _role_reqs


def _get_category_index() -> Dict[str, str]:
    global _category_index
    if _category_index is None:
        tax = _load_taxonomy()
        _category_index = {}
        for cat in tax.get("categories", []):
            for skill in cat.get("skills", []):
                _category_index[skill.lower()] = cat["name"]
    return _category_index


def _get_alias_index() -> Dict[str, str]:
    global _alias_index
    if _alias_index is None:
        tax = _load_taxonomy()
        _alias_index = {k.lower(): v.lower() for k, v in tax.get("aliases", {}).items()}
    return _alias_index


def _normalize_skill(skill: str) -> str:
    s = skill.strip().lower()
    alias_idx = _get_alias_index()
    return alias_idx.get(s, s)


def _skill_category(skill: str) -> Optional[str]:
    cat_idx = _get_category_index()
    return cat_idx.get(skill.lower())


def _extract_profile_skills(profile: Dict) -> Tuple[List[str], Set[str], Set[str]]:
    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        skill_names = raw_skills
    else:
        skill_names = [
            s.get("name", s) if isinstance(s, dict) else str(s)
            for s in raw_skills
        ]

    normalized = [_normalize_skill(s) for s in skill_names]
    categories = set()
    for s in normalized:
        cat = _skill_category(s)
        if cat:
            categories.add(cat)

    return normalized, set(normalized), categories


def _skill_match_score(
    profile_skills: List[str],
    profile_skill_set: Set[str],
    profile_categories: Set[str],
    job_skills: List[str],
    job_nice_to_have: List[str],
) -> Tuple[float, List[str], List[str], float]:
    if not job_skills:
        return 0.0, [], [], 0.0

    matched_exact = []
    matched_category = []
    missing = []

    for skill in job_skills:
        norm = _normalize_skill(skill)
        if norm in profile_skill_set:
            matched_exact.append(skill)
        else:
            cat = _skill_category(norm)
            if cat and cat in profile_categories:
                matched_category.append(skill)
            else:
                missing.append(skill)

    exact_ratio = len(matched_exact) / len(job_skills)
    category_ratio = len(matched_category) / len(job_skills)

    boosted_exact = exact_ratio ** 0.55
    exact_weight = boosted_exact * 60

    category_weight = category_ratio * 20
    skill_score = min(80.0, exact_weight + category_weight)

    nice_matched = 0
    if job_nice_to_have:
        for skill in job_nice_to_have:
            norm = _normalize_skill(skill)
            if norm in profile_skill_set:
                nice_matched += 1
        trajectory_bonus = (nice_matched / len(job_nice_to_have)) * 15
    else:
        trajectory_bonus = 0.0

    all_matched = matched_exact + matched_category
    all_missing = missing

    return skill_score, all_matched, all_missing, trajectory_bonus


def _semantic_score(profile_text: str, job_text: str) -> float:
    profile_emb = get_embedding(profile_text)
    job_emb = get_embedding(job_text)
    if profile_emb is None or job_emb is None:
        return 0.0

    dot = sum(a * b for a, b in zip(profile_emb, job_emb))
    norm_a = math.sqrt(sum(a * a for a in profile_emb))
    norm_b = math.sqrt(sum(b * b for b in job_emb))
    if norm_a == 0 or norm_b == 0:
        return 0.0

    cosine = dot / (norm_a * norm_b)
    return max(0.0, cosine) * 100


def _experience_score(profile: Dict, job: Dict) -> float:
    years = profile.get("years_of_experience") or 0
    title = (job.get("title") or "").lower()
    emp_type = (job.get("employment_type") or "").lower()

    if "intern" in emp_type or "intern" in title:
        if years <= 1:
            return 10.0
        return 3.0

    if any(w in title for w in ["junior", "entry", "associate", "trainee"]):
        if years <= 2:
            return 10.0
        if years <= 5:
            return 7.0
        return 4.0

    if any(w in title for w in ["senior", "lead", "principal", "staff"]):
        if years >= 5:
            return 10.0
        if years >= 3:
            return 7.0
        return 3.0

    if any(w in title for w in ["director", "vp", "head", "executive"]):
        if years >= 8:
            return 10.0
        return 4.0

    if years >= 2:
        return 8.0
    return 6.0


def _work_mode_score(profile: Dict, job: Dict) -> float:
    work_modes = [m.lower() for m in (profile.get("work_mode") or [])]
    if not work_modes:
        return 5.0

    is_remote_job = job.get("is_remote", False)
    job_location = (job.get("location") or "").lower()
    is_remote_location = "remote" in job_location

    if is_remote_job or is_remote_location:
        if any("remote" in m for m in work_modes):
            return 10.0
        if "hybrid" in work_modes:
            return 6.0
        return 2.0

    if any(("onsite" in m or "in-office" in m) for m in work_modes):
        return 10.0
    if "hybrid" in work_modes:
        return 7.0
    return 5.0


def _employment_score(profile: Dict, job: Dict) -> float:
    desired = [t.lower() for t in (profile.get("employment_type") or [])]
    emp_type = (job.get("employment_type") or "").lower()

    if not desired:
        return 5.0

    for t in desired:
        if t in emp_type:
            return 10.0

    fulltime_flexible = any("full" in t for t in desired)
    if fulltime_flexible and "full" in emp_type:
        return 9.0

    return 3.0


def _salary_score(profile: Dict, job: Dict) -> float:
    max_sal = job.get("max_salary") or job.get("min_salary") or 0
    if max_sal <= 0:
        return 5.0

    career_stage = (profile.get("career_stage") or "").lower()
    if career_stage in ("student", "fresher"):
        return 8.0
    if career_stage in ("mid", "experienced"):
        if max_sal >= 80000:
            return 10.0
        if max_sal >= 50000:
            return 7.0
        return 4.0
    if career_stage in ("senior", "lead"):
        if max_sal >= 120000:
            return 10.0
        if max_sal >= 80000:
            return 7.0
        return 4.0

    return 7.0


def _location_score(profile: Dict, job: Dict) -> float:
    user_loc = (profile.get("location") or "").lower()
    job_loc = (job.get("location") or "").lower()
    work_modes = [m.lower() for m in (profile.get("work_mode") or [])]

    if not user_loc:
        return 5.0

    is_remote = job.get("is_remote", False) or "remote" in job_loc
    if is_remote and any("remote" in m for m in work_modes):
        return 10.0
    if is_remote:
        return 7.0

    if user_loc.split(",")[0].strip() in job_loc:
        return 10.0
    if any(part.strip() in job_loc for part in user_loc.split(",") if len(part.strip()) > 2):
        return 8.0

    return 4.0


def _build_profile_text(profile: Dict) -> str:
    parts = []

    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        parts.append("Skills: " + ", ".join(raw_skills[:20]))
    else:
        skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills[:20]]
        parts.append("Skills: " + ", ".join(skill_names))

    interests = profile.get("interests") or []
    if interests:
        parts.append("Interests: " + ", ".join(interests[:10]))

    title = profile.get("current_job_title") or ""
    if title:
        parts.append(f"Current role: {title}")

    goal = profile.get("career_goal") or ""
    if goal:
        parts.append(f"Career goal: {goal}")

    field = profile.get("field_of_study") or ""
    if field:
        parts.append(f"Education: {field}")

    return ". ".join(parts)


def _generate_explanation(
    skill_score: float,
    matched: List[str],
    missing: List[str],
    semantic: float,
    exp_score: float,
    mode_score: float,
    emp_score: float,
    total: float,
    profile: Dict,
    job: Dict,
) -> str:
    parts = []

    if total >= 80:
        parts.append("Excellent match")
    elif total >= 65:
        parts.append("Strong match")
    elif total >= 45:
        parts.append("Good match with growth potential")
    elif total >= 25:
        parts.append("Moderate match")
    else:
        parts.append("Stretch opportunity")

    if matched:
        if len(matched) <= 3:
            parts.append(f"Your {', '.join(matched)} skills align directly")
        else:
            parts.append(f"You have {len(matched)} matching skills including {', '.join(matched[:3])}")

    if missing and len(missing) <= 3:
        parts.append(f"Would benefit from learning {', '.join(missing)}")
    elif missing:
        parts.append(f"{len(missing)} skills to develop for this role")

    if mode_score >= 8:
        parts.append("Matches your work preference")
    if emp_score >= 8:
        parts.append("Fits your employment type")
    if exp_score >= 8:
        parts.append("Right for your experience level")
    elif exp_score <= 4:
        parts.append("May be a stretch for your current level")

    if semantic >= 60:
        parts.append("Strong semantic alignment with your profile")

    return ". ".join(parts) + "."


def score_job(profile: Dict, job: Dict) -> Dict:
    profile_skills, profile_skill_set, profile_categories = _extract_profile_skills(profile)
    job_skills = job.get("required_skills") or []
    job_nice = job.get("nice_to_have") or []

    skill_s, matched, missing, trajectory = _skill_match_score(
        profile_skills, profile_skill_set, profile_categories,
        job_skills, job_nice,
    )

    profile_text = _build_profile_text(profile)
    job_text = " ".join([
        job.get("title", ""),
        job.get("description", ""),
        " ".join(job_skills),
        " ".join(job_nice),
    ])
    semantic_s = _semantic_score(profile_text, job_text)

    exp_s = _experience_score(profile, job)
    mode_s = _work_mode_score(profile, job)
    emp_s = _employment_score(profile, job)
    sal_s = _salary_score(profile, job)
    loc_s = _location_score(profile, job)

    weights = {
        "skill": 0.38,
        "semantic": 0.08,
        "trajectory": 0.12,
        "experience": 0.08,
        "work_mode": 0.10,
        "employment": 0.06,
        "salary": 0.06,
        "location": 0.12,
    }

    raw_score = (
        skill_s * weights["skill"]
        + semantic_s * weights["semantic"]
        + trajectory * weights["trajectory"]
        + exp_s * weights["experience"]
        + mode_s * weights["work_mode"]
        + emp_s * weights["employment"]
        + sal_s * weights["salary"]
        + loc_s * weights["location"]
    )

    max_possible = (
        80 * weights["skill"]
        + 100 * weights["semantic"]
        + 15 * weights["trajectory"]
        + 10 * weights["experience"]
        + 10 * weights["work_mode"]
        + 10 * weights["employment"]
        + 10 * weights["salary"]
        + 10 * weights["location"]
    )

    total = round(min(100.0, max(0.0, raw_score * (100.0 / max_possible))), 1)

    explanation = _generate_explanation(
        skill_s, matched, missing, semantic_s, exp_s, mode_s, emp_s, total, profile, job,
    )

    return {
        "match_score": total,
        "matched_skills": matched,
        "missing_skills": missing,
        "explanation": explanation,
        "scores": {
            "skill": round(skill_s, 1),
            "semantic": round(semantic_s, 1),
            "trajectory": round(trajectory, 1),
            "experience": round(exp_s, 1),
            "work_mode": round(mode_s, 1),
            "employment": round(emp_s, 1),
            "salary": round(sal_s, 1),
            "location": round(loc_s, 1),
        },
    }


def rank_jobs(profile: Dict, jobs: List[Dict], top_k: int = 100) -> List[Dict]:
    scored = []
    for job in jobs:
        result = score_job(profile, job)
        job_copy = {**job}
        job_copy["match_score"] = result["match_score"]
        job_copy["matched_skills"] = result["matched_skills"]
        job_copy["missing_skills"] = result["missing_skills"]
        job_copy["explanation"] = result["explanation"]
        scored.append(job_copy)

    scored.sort(key=lambda j: j["match_score"], reverse=True)
    return scored[:top_k]
