"""
Job matching using pgvector semantic search (cosine distance `<=>`),
falling back to keyword-overlap scoring when embeddings are unavailable.
"""
import json
import logging
from pathlib import Path
from typing import List, Dict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db_models import JobPosting
from .embedding_service import get_embedding

logger = logging.getLogger("margito.jobs")

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
SEED_JOBS_PATH = DATA_DIR / "seed_job_postings.json"


def _load_seed_jobs() -> List[Dict]:
    if not SEED_JOBS_PATH.exists():
        return []
    with open(SEED_JOBS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, list) else []


def _row_to_dict(row: JobPosting) -> Dict:
    return {
        "id": row.id,
        "title": row.title,
        "company": row.company,
        "location": row.location,
        "employment_type": row.employment_type,
        "posted_at": row.posted_at,
        "description": row.description,
        "required_skills": row.required_skills or [],
        "nice_to_have": row.nice_to_have or [],
        "url": row.url,
        "source": row.source,
        "embedding": row.embedding,
    }


async def _load_jobs(db: AsyncSession) -> List[Dict]:
    try:
        rows = (await db.execute(select(JobPosting))).scalars().all()
        if rows:
            return [_row_to_dict(r) for r in rows]
    except Exception:  # noqa: BLE001
        pass
    return _load_seed_jobs()


def _keyword_score(profile_text: str, job: Dict) -> float:
    profile_lower = profile_text.lower()
    required = job.get("required_skills") or []
    if not required:
        return 0.0
    matched = [s for s in required if s.lower() in profile_lower]
    return len(matched) / len(required)


def _format(job: Dict, score: float, profile_text: str, explanation: str) -> Dict:
    profile_lower = profile_text.lower()
    required = job.get("required_skills") or []
    matched = [s for s in required if s.lower() in profile_lower]
    missing = [s for s in required if s.lower() not in profile_lower]
    return {
        "id": job.get("id"),
        "title": job.get("title"),
        "company": job.get("company"),
        "location": job.get("location"),
        "employment_type": job.get("employment_type"),
        "url": job.get("url"),
        "match_score": round(max(0.0, min(100.0, score * 100.0)), 1),
        "explanation": explanation,
        "matched_skills": matched,
        "missing_skills": missing,
    }


async def match_jobs(db: AsyncSession, profile_text: str, top_k: int = 10) -> List[Dict]:
    emb = get_embedding(profile_text)

    # Path 1: pgvector semantic search when embeddings exist.
    if emb is not None:
        try:
            dist_expr = JobPosting.embedding.cosine_distance(emb).label("distance")
            stmt = (
                select(JobPosting, dist_expr)
                .where(JobPosting.embedding.isnot(None))
                .order_by(dist_expr)
                .limit(max(top_k * 3, 20))
            )
            rows = list((await db.execute(stmt)).all())
            if rows:
                results = [
                    _format(_row_to_dict(job), 1.0 - float(dist), profile_text, "Semantic match")
                    for job, dist in rows
                ]
                results.sort(key=lambda r: r["match_score"], reverse=True)
                return results[:top_k]
        except Exception as exc:  # noqa: BLE001
            logger.warning("pgvector search failed, falling back: %s", exc)

    # Path 2: keyword-overlap fallback against all known jobs.
    jobs = await _load_jobs(db)
    results = []
    for job in jobs:
        score = _keyword_score(profile_text, job)
        results.append(_format(job, score, profile_text, "Skill overlap" if score > 0 else "No keyword overlap"))
    results.sort(key=lambda r: r["match_score"], reverse=True)
    return results[:top_k]


async def seed_embeddings_for_jobs(db: AsyncSession, force: bool = False) -> int:
    """Compute + store pgvector embeddings for all seed job postings."""
    model_available = get_embedding("test") is not None
    if not model_available:
        return 0
    jobs = await _load_jobs(db)
    updated = 0
    for job in jobs:
        if job.get("embedding") and not force:
            continue
        text = " ".join(
            [
                job.get("title", ""),
                job.get("description", ""),
                " ".join(job.get("required_skills") or []),
                " ".join(job.get("nice_to_have") or []),
            ]
        )
        emb = get_embedding(text)
        if emb:
            row = (await db.execute(select(JobPosting).where(JobPosting.id == job["id"]))).scalar_one_or_none()
            if row:
                row.embedding = emb
                updated += 1
    if updated:
        await db.commit()
    return updated
