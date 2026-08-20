"""
Learning-to-Rank scorer with adaptive weights and Maximal Marginal Relevance diversity.

Architecture:
  1. Feature normalization (z-score style, but with fixed ranges since features are [0,1])
  2. Group-weighted scoring (each feature group contributes to a sub-score)
  3. Adaptive weight adjustment based on profile completeness
  4. Final score = weighted combination of group scores
  5. MMR diversity re-ranking to avoid redundant results

The weights are manually tuned to mimic what a learned ranker would produce,
but they're interpretable and auditable. In production, these would come from
a LambdaMART or XGBoost model trained on click-through data.
"""
from typing import Dict, List, Tuple

from .feature_engine import FEATURE_GROUPS


GROUP_WEIGHTS_DEFAULT = {
    "skill": 0.35,
    "semantic": 0.12,
    "experience": 0.10,
    "preference": 0.15,
    "market": 0.08,
    "profile": 0.05,
    "structural": 0.05,
}

GROUP_WEIGHTS_MMR_LAMBDA = 0.6


def _compute_group_score(features: Dict[str, float], group: str) -> float:
    names = FEATURE_GROUPS.get(group, [])
    if not names:
        return 0.0

    sub_weights = {
        "f_exact_match": 0.25, "f_category_match": 0.15, "f_related_match": 0.10,
        "f_coverage": 0.10, "f_importance_weighted": 0.15, "f_trajectory_bonus": 0.10,
        "f_skill_diversity": 0.08, "f_prerequisite_satisfaction": 0.07,
        "f_cosine_similarity": 0.45, "f_keyword_overlap": 0.30, "f_bigram_overlap": 0.25,
        "f_seniority_gap": 0.30, "f_title_similarity": 0.25, "f_years_fit": 0.25,
        "f_readiness": 0.20,
        "f_work_mode_fit": 0.25, "f_employment_fit": 0.20, "f_location_proximity": 0.20,
        "f_salary_fit": 0.15, "f_career_stage_fit": 0.10, "f_field_alignment": 0.10,
        "f_freshness": 0.40, "f_source_reliability": 0.35, "f_benefits_count": 0.25,
        "f_skill_count_signal": 0.30, "f_interest_signal": 0.25,
        "f_goal_signal": 0.25, "f_experience_maturity": 0.20,
        "f_description_quality": 0.40, "f_skills_listed": 0.30,
        "f_title_keyword_match": 0.30,
    }

    total = 0.0
    weight_sum = 0.0
    for name in names:
        w = sub_weights.get(name, 1.0 / len(names))
        total += features.get(name, 0.0) * w
        weight_sum += w

    return total / weight_sum if weight_sum else 0.0


def _adaptive_weights(profile: Dict) -> Dict[str, float]:
    weights = dict(GROUP_WEIGHTS_DEFAULT)

    skills = profile.get("skills") or []
    if len(skills) < 3:
        weights["semantic"] += 0.08
        weights["skill"] -= 0.05
        weights["profile"] -= 0.03
    elif len(skills) > 10:
        weights["skill"] += 0.05
        weights["semantic"] -= 0.03
        weights["structural"] -= 0.02

    interests = profile.get("interests") or []
    if len(interests) > 3:
        weights["profile"] += 0.03
        weights["market"] -= 0.03

    goal = profile.get("career_goal") or ""
    if len(goal) > 20:
        weights["semantic"] += 0.03
        weights["structural"] -= 0.03

    exp = profile.get("years_of_experience") or 0
    if exp > 5:
        weights["experience"] += 0.04
        weights["market"] -= 0.02
        weights["profile"] -= 0.02
    elif exp == 0:
        weights["skill"] += 0.03
        weights["experience"] -= 0.03

    total = sum(weights.values())
    for k in weights:
        weights[k] /= total

    return weights


def score_features(features: Dict[str, float], profile: Dict) -> Tuple[float, Dict[str, float]]:
    weights = _adaptive_weights(profile)

    group_scores = {}
    for group in FEATURE_GROUPS:
        group_scores[group] = _compute_group_score(features, group)

    total = 0.0
    for group, group_weight in weights.items():
        total += group_scores.get(group, 0.0) * group_weight

    raw_score = total * 100
    final_score = round(min(99.0, max(1.0, raw_score)), 1)

    return final_score, group_scores


def mmr_diversify(
    candidates: List[Dict],
    lambda_param: float = GROUP_WEIGHTS_MMR_LAMBDA,
    top_k: int = 50,
) -> List[Dict]:
    if not candidates or len(candidates) <= top_k:
        return candidates

    scored = [(j, j.get("_match_score", 0.0), j.get("_features", {})) for j in candidates]
    scored.sort(key=lambda x: -x[1])

    selected = [scored[0]]
    remaining = scored[1:]

    while len(selected) < top_k and remaining:
        best_idx = -1
        best_mmr = -1

        for i, (job, score, feats) in enumerate(remaining):
            relevance = score

            max_sim = 0.0
            job_skills = set(s.lower() for s in (job.get("required_skills") or []))
            job_title = (job.get("title") or "").lower()

            for sel_job, _, _ in selected:
                sel_skills = set(s.lower() for s in (sel_job.get("required_skills") or []))
                sel_title = (sel_job.get("title") or "").lower()

                skill_jaccard = len(job_skills & sel_skills) / max(1, len(job_skills | sel_skills))
                title_sim = 1.0 if job_title == sel_title else (0.5 if job_title[:5] == sel_title[:5] else 0.0)
                sim = 0.7 * skill_jaccard + 0.3 * title_sim
                max_sim = max(max_sim, sim)

            mmr = lambda_param * relevance - (1 - lambda_param) * max_sim
            if mmr > best_mmr:
                best_mmr = mmr
                best_idx = i

        if best_idx >= 0:
            selected.append(remaining.pop(best_idx))

    return [job for job, _, _ in selected]


def explain_score(group_scores: Dict[str, float], features: Dict[str, float]) -> str:
    strengths = []
    weaknesses = []

    for group, score in group_scores.items():
        if score >= 0.7:
            strengths.append(group)
        elif score <= 0.3:
            weaknesses.append(group)

    parts = []
    if strengths:
        parts.append(f"Strong in: {', '.join(strengths)}")
    if weaknesses:
        parts.append(f"Gaps in: {', '.join(weaknesses)}")

    exact = features.get("f_exact_match", 0)
    semantic = features.get("f_cosine_similarity", 0)
    mode_fit = features.get("f_work_mode_fit", 0)

    if exact >= 0.8:
        parts.append("Excellent skill coverage")
    elif exact >= 0.5:
        parts.append("Good skill alignment")
    elif exact < 0.2:
        parts.append("Limited direct skill match")

    if semantic >= 0.6:
        parts.append("High semantic relevance")
    if mode_fit >= 0.8:
        parts.append("Perfect work preference match")

    return ". ".join(parts) if parts else "Moderate match across dimensions"
