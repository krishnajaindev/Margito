"""
Feature Engine — extracts 35+ numerical features per (profile, job) pair.

All features are normalized to [0, 1] for the ranker. The feature vector is
organized into interpretable groups:

  Skill features (8):    exact_match, category_match, related_match, coverage,
                         importance_weighted, trajectory_bonus, skill_diversity,
                         prerequisite_satisfaction
  Semantic features (3): cosine_similarity, keyword_overlap, tfidf_jaccard
  Experience features (4): seniority_gap, title_similarity, years_fit, readiness
  Preference features (6): work_mode_fit, employment_fit, location_proximity,
                           salary_fit, career_stage_fit, field_alignment
  Market features (3):   freshness, source_reliability, benefits_count
  Profile features (4):  skill_count_signal, interest_overlap, goal_alignment,
                         experience_maturity
  Structural features (3): description_quality, skills_listed, title_keyword_match
"""
import math
import re
from typing import Dict, List, Optional, Set, Tuple

from .skill_graph import get_graph, SkillGraph
from .embedding_service import get_embedding

STOPWORDS = frozenset({
    "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "do", "does", "did", "will", "would",
    "could", "should", "may", "might", "shall", "can", "need", "must",
    "we", "you", "they", "it", "this", "that", "these", "those", "our",
    "your", "their", "its", "not", "no", "if", "then", "than", "so",
    "as", "about", "up", "out", "into", "over", "after", "before", "between",
    "under", "above", "more", "most", "other", "some", "such", "only",
    "own", "same", "also", "just", "including", "well", "like", "new",
    "work", "working", "experience", "ability", "team", "years",
})


def _tokenize(text: str) -> List[str]:
    return [w for w in re.findall(r"[a-z0-9+#]+", text.lower()) if w not in STOPWORDS and len(w) > 1]


def _jaccard(a: Set, b: Set) -> float:
    if not a and not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union else 0.0


def _cosine(a: List[float], b: List[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return max(0.0, dot / (na * nb))


def _extract_profile_skills(profile: Dict) -> Tuple[List[str], Set[str], Set[str]]:
    raw = profile.get("skills") or []
    if isinstance(raw[0] if raw else None, str):
        names = raw
    else:
        names = [s.get("name", s) if isinstance(s, dict) else str(s) for s in raw]
    g = get_graph()
    normalized = [g.normalize(s) for s in names]
    categories = set()
    for s in normalized:
        cat = g.category(s)
        if cat:
            categories.add(cat)
    return normalized, set(normalized), categories


def _job_skills_list(job: Dict) -> Tuple[List[str], Set[str]]:
    required = job.get("required_skills") or []
    nice = job.get("nice_to_have") or []
    all_raw = required + nice
    g = get_graph()
    normalized = [g.normalize(s) for s in all_raw]
    return normalized, set(normalized)


def _skill_features(
    profile_skills: List[str],
    profile_set: Set[str],
    profile_cats: Set[str],
    job_skills: List[str],
    job_set: Set[str],
    nice_to_have: List[str],
) -> Dict[str, float]:
    g = get_graph()

    if not job_skills:
        return {
            "f_exact_match": 0.0,
            "f_category_match": 0.0,
            "f_related_match": 0.0,
            "f_coverage": 0.0,
            "f_importance_weighted": 0.0,
            "f_trajectory_bonus": 0.0,
            "f_skill_diversity": 0.0,
            "f_prerequisite_satisfaction": 0.0,
        }

    exact_matches = profile_set & job_set
    exact_ratio = len(exact_matches) / len(job_skills)

    category_matches = 0
    for sk in job_skills:
        if sk not in profile_set:
            cat = g.category(sk)
            if cat and cat in profile_cats:
                category_matches += 1
    category_ratio = category_matches / len(job_skills)

    related_score = 0.0
    for sk in job_skills:
        if sk not in profile_set:
            rels = g.related_skills(sk, max_hops=1)
            best = max((0.9 if s in profile_set else 0.0) for s, _ in rels) if rels else 0.0
            related_score += best
    related_ratio = related_score / len(job_skills)

    coverage = len(exact_matches) / len(job_set) if job_set else 0.0

    importance_sum = 0.0
    for sk in exact_matches:
        importance_sum += g.skill_importance(sk)
    importance_avg = importance_sum / len(exact_matches) if exact_matches else 0.0

    nice_norm = [g.normalize(s) for s in nice_to_have]
    nice_matches = sum(1 for s in nice_norm if s in profile_set)
    trajectory = nice_matches / len(nice_norm) if nice_norm else 0.0

    unique_cats = set()
    for s in profile_skills:
        cat = g.category(s)
        if cat:
            unique_cats.add(cat)
    diversity = min(1.0, len(unique_cats) / 5.0)

    prereq_score = 0.0
    prereq_count = 0
    for sk in job_skills:
        chain = g.prerequisite_chain(sk)
        if len(chain) > 1:
            prereq_count += 1
            chain_set = set(chain[1:])
            if chain_set & profile_set:
                prereq_score += 1.0
    prereq_ratio = prereq_score / prereq_count if prereq_count else 1.0

    boosted_exact = exact_ratio ** 0.55
    return {
        "f_exact_match": min(1.0, boosted_exact),
        "f_category_match": min(1.0, category_ratio),
        "f_related_match": min(1.0, related_ratio),
        "f_coverage": min(1.0, coverage),
        "f_importance_weighted": min(1.0, importance_avg),
        "f_trajectory_bonus": min(1.0, trajectory),
        "f_skill_diversity": min(1.0, diversity),
        "f_prerequisite_satisfaction": min(1.0, prereq_ratio),
    }


def _semantic_features(profile_text: str, job_text: str) -> Dict[str, float]:
    profile_emb = get_embedding(profile_text)
    job_emb = get_embedding(job_text)

    cosine_sim = _cosine(profile_emb, job_emb) if profile_emb and job_emb else 0.0

    p_tokens = set(_tokenize(profile_text))
    j_tokens = set(_tokenize(job_text))
    keyword_jaccard = _jaccard(p_tokens, j_tokens)

    p_bigrams = set()
    j_bigrams = set()
    p_list = _tokenize(profile_text)
    j_list = _tokenize(job_text)
    for i in range(len(p_list) - 1):
        p_bigrams.add(f"{p_list[i]}_{p_list[i+1]}")
    for i in range(len(j_list) - 1):
        j_bigrams.add(f"{j_list[i]}_{j_list[i+1]}")
    tfidf_jaccard = _jaccard(p_bigrams, j_bigrams)

    return {
        "f_cosine_similarity": min(1.0, max(0.0, cosine_sim)),
        "f_keyword_overlap": min(1.0, keyword_jaccard),
        "f_bigram_overlap": min(1.0, tfidf_jaccard),
    }


SENIORITY_MAP = {
    "intern": 0, "entry_level": 1, "junior": 1, "associate": 2,
    "mid": 3, "senior": 4, "lead": 5, "principal": 6,
    "director": 7, "vp": 8, "head": 8, "executive": 9,
}


def _title_tokens(title: str) -> Set[str]:
    return set(_tokenize(title))


def _experience_features(profile: Dict, job: Dict) -> Dict[str, float]:
    years = profile.get("years_of_experience") or 0
    user_level = SENIORITY_MAP.get((profile.get("target_seniority") or "").lower(), 3)

    title = (job.get("title") or "").lower()
    if "intern" in title:
        job_level = 0
    elif any(w in title for w in ["junior", "entry", "associate", "trainee"]):
        job_level = 1
    elif any(w in title for w in ["senior", "lead", "principal", "staff"]):
        job_level = 4
    elif any(w in title for w in ["director", "vp", "head", "executive"]):
        job_level = 7
    else:
        job_level = 3

    level_gap = abs(user_level - job_level)
    seniority_fit = max(0.0, 1.0 - (level_gap / 5.0))

    user_title = (profile.get("current_job_title") or "").lower()
    user_toks = _title_tokens(user_title) if user_title else set()
    job_toks = _title_tokens(title)
    title_sim = _jaccard(user_toks, job_toks) if user_toks else 0.3

    if "intern" in title:
        years_fit = 1.0 if years <= 1 else max(0.3, 1.0 - (years - 1) * 0.15)
    elif job_level >= 4:
        years_fit = min(1.0, years / 7.0)
    else:
        years_fit = min(1.0, years / 5.0)

    readiness = seniority_fit * 0.5 + years_fit * 0.3 + title_sim * 0.2

    return {
        "f_seniority_gap": seniority_fit,
        "f_title_similarity": min(1.0, title_sim),
        "f_years_fit": min(1.0, years_fit),
        "f_readiness": min(1.0, readiness),
    }


def _preference_features(profile: Dict, job: Dict) -> Dict[str, float]:
    work_modes = [m.lower() for m in (profile.get("work_mode") or [])]
    emp_types = [t.lower() for t in (profile.get("employment_type") or [])]
    user_loc = (profile.get("location") or "").lower()
    career_stage = (profile.get("career_stage") or "").lower()
    field = (profile.get("field_of_study") or "").lower()

    is_remote = job.get("is_remote", False)
    job_loc = (job.get("location") or "").lower()
    emp_type = (job.get("employment_type") or "").lower()
    title = (job.get("title") or "").lower()
    desc = (job.get("description") or "").lower()

    if is_remote or "remote" in job_loc:
        if any("remote" in m for m in work_modes):
            mode_fit = 1.0
        elif "hybrid" in work_modes:
            mode_fit = 0.6
        elif not work_modes:
            mode_fit = 0.7
        else:
            mode_fit = 0.2
    else:
        if any(("onsite" in m or "in-office" in m) for m in work_modes):
            mode_fit = 1.0
        elif "hybrid" in work_modes:
            mode_fit = 0.7
        elif not work_modes:
            mode_fit = 0.7
        else:
            mode_fit = 0.3

    if emp_types:
        emp_fit = 1.0 if any(t in emp_type for t in emp_types) else 0.3
    else:
        emp_fit = 0.7

    if user_loc:
        job_parts = set(p.strip() for p in job_loc.replace(",", " ").split() if len(p.strip()) > 2)
        user_parts = set(p.strip() for p in user_loc.replace(",", " ").split() if len(p.strip()) > 2)
        overlap = len(user_parts & job_parts)
        location_prox = min(1.0, 0.3 + overlap * 0.25) if is_remote else min(1.0, overlap * 0.2)
    else:
        location_prox = 0.5 if is_remote else 0.3

    max_sal = job.get("max_salary") or job.get("min_salary") or 0
    if max_sal > 0:
        stage_ranges = {
            "student": (20000, 60000), "fresher": (30000, 70000),
            "mid": (50000, 120000), "experienced": (60000, 150000),
            "senior": (80000, 200000), "lead": (100000, 250000),
        }
        low, high = stage_ranges.get(career_stage, (40000, 120000))
        if low <= max_sal <= high * 1.5:
            sal_fit = 0.9
        elif max_sal < low * 0.7:
            sal_fit = 0.4
        elif max_sal > high * 2:
            sal_fit = 0.5
        else:
            sal_fit = 0.7
    else:
        sal_fit = 0.6

    if career_stage:
        stage_match = 1.0 if career_stage in ("fresher", "student") and "intern" in title else 0.7
    else:
        stage_match = 0.6

    field_keywords = set(_tokenize(field)) if field else set()
    job_text = f"{title} {desc}"
    job_kw = set(_tokenize(job_text))
    field_overlap = _jaccard(field_keywords, job_kw) if field_keywords else 0.3

    return {
        "f_work_mode_fit": mode_fit,
        "f_employment_fit": emp_fit,
        "f_location_proximity": location_prox,
        "f_salary_fit": sal_fit,
        "f_career_stage_fit": stage_match,
        "f_field_alignment": min(1.0, field_overlap * 3),
    }


def _market_features(job: Dict) -> Dict[str, float]:
    posted = job.get("posted_at") or ""
    freshness = 0.7
    if posted:
        try:
            from datetime import datetime, timedelta
            if "day" in posted:
                d = int(re.search(r"(\d+)", posted).group(1)) if re.search(r"(\d+)", posted) else 7
                freshness = max(0.1, 1.0 - d / 30.0)
            elif "hour" in posted:
                freshness = 0.95
            elif "month" in posted:
                d = int(re.search(r"(\d+)", posted).group(1)) if re.search(r"(\d+)", posted) else 1
                freshness = max(0.1, 1.0 - d * 3 / 30.0)
        except Exception:
            pass

    source = (job.get("source") or "").lower()
    reliability = {
        "linkedin": 0.9, "indeed": 0.85, "glassdoor": 0.8,
        "google": 0.85, "ziprecruiter": 0.7, "built in": 0.75,
    }.get(source, 0.65)

    benefits = job.get("benefits") or []
    benefits_score = min(1.0, len(benefits) / 5.0)

    return {
        "f_freshness": freshness,
        "f_source_reliability": reliability,
        "f_benefits_count": benefits_score,
    }


def _profile_features(profile: Dict) -> Dict[str, float]:
    raw_skills = profile.get("skills") or []
    skill_count = len(raw_skills)
    skill_count_signal = min(1.0, skill_count / 12.0)

    interests = [i.lower() for i in (profile.get("interests") or [])]
    interest_signal = min(1.0, len(interests) / 5.0)

    goal = (profile.get("career_goal") or "").lower()
    goal_signal = 0.5 if goal else 0.2

    years = profile.get("years_of_experience") or 0
    exp_maturity = min(1.0, years / 10.0)

    return {
        "f_skill_count_signal": skill_count_signal,
        "f_interest_signal": interest_signal,
        "f_goal_signal": goal_signal,
        "f_experience_maturity": exp_maturity,
    }


def _structural_features(profile: Dict, job: Dict) -> Dict[str, float]:
    desc = job.get("description") or ""
    desc_len = len(desc)
    desc_quality = min(1.0, desc_len / 500.0) if desc_len > 50 else 0.3

    job_skills = job.get("required_skills") or []
    skills_listed = min(1.0, len(job_skills) / 8.0)

    title = (job.get("title") or "").lower()
    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        profile_names = [s.lower() for s in raw_skills]
    else:
        profile_names = [(s.get("name", "") if isinstance(s, dict) else str(s)).lower() for s in raw_skills]

    title_tokens = set(_tokenize(title))
    profile_tokens = set(profile_names)
    title_match = _jaccard(title_tokens, profile_tokens) if title_tokens else 0.0

    return {
        "f_description_quality": desc_quality,
        "f_skills_listed": skills_listed,
        "f_title_keyword_match": min(1.0, title_match * 2),
    }


def build_feature_vector(profile: Dict, job: Dict) -> Tuple[Dict[str, float], List[str]]:
    g = get_graph()

    profile_skills, profile_set, profile_cats = _extract_profile_skills(profile)
    job_skills_norm = [g.normalize(s) for s in (job.get("required_skills") or [])]
    job_nice_norm = [g.normalize(s) for s in (job.get("nice_to_have") or [])]
    all_job_skills = job_skills_norm + job_nice_norm
    all_job_set = set(all_job_skills)

    raw_skills = profile.get("skills") or []
    if isinstance(raw_skills[0] if raw_skills else None, str):
        skill_text = ", ".join(raw_skills[:20])
    else:
        skill_text = ", ".join([s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills[:20]])

    interests = profile.get("interests") or []
    goal = profile.get("career_goal") or ""
    field = profile.get("field_of_study") or ""
    title = profile.get("current_job_title") or ""
    profile_text = f"{skill_text}. Interests: {', '.join(interests[:10])}. Goal: {goal}. Education: {field}. Role: {title}"

    job_text = " ".join([
        job.get("title", ""),
        job.get("description", ""),
        " ".join(job.get("required_skills") or []),
        " ".join(job.get("nice_to_have") or []),
    ])

    feature_groups = [
        _skill_features(profile_skills, profile_set, profile_cats, all_job_skills, all_job_set, job_nice_norm),
        _semantic_features(profile_text, job_text),
        _experience_features(profile, job),
        _preference_features(profile, job),
        _market_features(job),
        _profile_features(profile),
        _structural_features(profile, job),
    ]

    features = {}
    for group in feature_groups:
        features.update(group)

    return features, all(all_job_skills)


ALL_FEATURE_NAMES = [
    "f_exact_match", "f_category_match", "f_related_match", "f_coverage",
    "f_importance_weighted", "f_trajectory_bonus", "f_skill_diversity",
    "f_prerequisite_satisfaction",
    "f_cosine_similarity", "f_keyword_overlap", "f_bigram_overlap",
    "f_seniority_gap", "f_title_similarity", "f_years_fit", "f_readiness",
    "f_work_mode_fit", "f_employment_fit", "f_location_proximity",
    "f_salary_fit", "f_career_stage_fit", "f_field_alignment",
    "f_freshness", "f_source_reliability", "f_benefits_count",
    "f_skill_count_signal", "f_interest_signal", "f_goal_signal",
    "f_experience_maturity",
    "f_description_quality", "f_skills_listed", "f_title_keyword_match",
]

FEATURE_GROUPS = {
    "skill": ["f_exact_match", "f_category_match", "f_related_match", "f_coverage",
              "f_importance_weighted", "f_trajectory_bonus", "f_skill_diversity",
              "f_prerequisite_satisfaction"],
    "semantic": ["f_cosine_similarity", "f_keyword_overlap", "f_bigram_overlap"],
    "experience": ["f_seniority_gap", "f_title_similarity", "f_years_fit", "f_readiness"],
    "preference": ["f_work_mode_fit", "f_employment_fit", "f_location_proximity",
                   "f_salary_fit", "f_career_stage_fit", "f_field_alignment"],
    "market": ["f_freshness", "f_source_reliability", "f_benefits_count"],
    "profile": ["f_skill_count_signal", "f_interest_signal", "f_goal_signal",
                "f_experience_maturity"],
    "structural": ["f_description_quality", "f_skills_listed", "f_title_keyword_match"],
}
