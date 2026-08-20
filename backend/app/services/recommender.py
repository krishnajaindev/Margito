"""
Recommendation Orchestrator — ties all pipeline stages into a single call.

5-Stage Pipeline:
  Stage 1: Feature Extraction (31 features per candidate)
  Stage 2: Learning-to-Rank Scoring (adaptive group weights)
  Stage 3: MMR Diversity Filtering (remove redundant results)
  Stage 4: LLM Re-ranking (Groq-based, optional, enriches top-20)
  Stage 5: Output Assembly (structured result for each job)

Usage:
    results = await recommend(profile, jobs, top_k=50)
"""
import logging
import time
from typing import Dict, List

from .feature_engine import build_feature_vector, ALL_FEATURE_NAMES, FEATURE_GROUPS
from .ranker import score_features, mmr_diversify, explain_score
from .llm_reranker import rerank_with_llm

logger = logging.getLogger("margito.recommender")


async def recommend(
    profile: Dict,
    jobs: List[Dict],
    top_k: int = 50,
    rerank_top_n: int = 20,
    use_llm: bool = True,
) -> List[Dict]:
    t0 = time.time()

    enriched = []
    for job in jobs:
        features, _ = build_feature_vector(profile, job)
        match_score, group_scores = score_features(features, profile)

        job_copy = {**job}
        job_copy["_features"] = features
        job_copy["_group_scores"] = group_scores
        job_copy["match_score"] = match_score

        g = get_graph()
        raw_skills = profile.get("skills") or []
        if isinstance(raw_skills[0] if raw_skills else None, str):
            profile_skill_names = raw_skills
        else:
            profile_skill_names = [s.get("name", "") if isinstance(s, dict) else str(s) for s in raw_skills]

        profile_set = set(g.normalize(s) for s in profile_skill_names)
        job_required = job.get("required_skills") or []
        job_nice = job.get("nice_to_have") or []

        matched = []
        missing = []
        for sk in job_required:
            norm = g.normalize(sk)
            if norm in profile_set:
                matched.append(sk)
            else:
                missing.append(sk)

        job_copy["matched_skills"] = matched
        job_copy["missing_skills"] = missing
        job_copy["explanation"] = explain_score(group_scores, features)

        enriched.append(job_copy)

    enriched.sort(key=lambda j: j["match_score"], reverse=True)

    diversified = mmr_diversify(enriched, top_k=top_k)

    t1 = time.time()
    logger.info(f"Feature extraction + ranking: {len(jobs)} jobs -> {len(diversified)} diversified in {t1-t0:.2f}s")

    if use_llm and diversified:
        rerank_candidates = diversified[:rerank_top_n]
        diversified = diversified[rerank_top_n:]

        reranked = await rerank_with_llm(profile, rerank_candidates)

        for job in reranked:
            job.pop("_features", None)
            job.pop("_group_scores", None)
        for job in diversified:
            job.pop("_features", None)
            job.pop("_group_scores", None)

        final = reranked + diversified
        final.sort(key=lambda j: j.get("match_score", 0), reverse=True)

        t2 = time.time()
        logger.info(f"LLM re-ranking: {len(rerank_candidates)} jobs in {t2-t1:.2f}s")
        logger.info(f"Total pipeline: {t2-t0:.2f}s for {len(final)} results")
        return final
    else:
        for job in diversified:
            job.pop("_features", None)
            job.pop("_group_scores", None)
        t2 = time.time()
        logger.info(f"Pipeline (no LLM): {t2-t0:.2f}s for {len(diversified)} results")
        return diversified


def get_graph():
    from .skill_graph import get_graph as _get_graph
    return _get_graph()
