"""
Seed the PostgreSQL database with seed job postings + pgvector embeddings.

Usage (from backend/):
    python -m scripts.seed_db

Job postings come from app/data/seed_job_postings.json. Embeddings are computed
with the local sentence-transformers model (all-MiniLM-L6-v2) when available.
"""
import asyncio
import json
import os
from pathlib import Path

from sqlalchemy import select

from app.db import async_session_maker, engine, init_db
from app.db_models import JobPosting
from app.services.embedding_service import get_embedding
from app.services.job_matcher import _load_seed_jobs
from scripts.migrate_profile_fields import migrate as migrate_profiles

DATA_DIR = Path(__file__).resolve().parents[1] / "app" / "data"


async def seed_job_postings():
    jobs = _load_seed_jobs()
    if not jobs:
        print("No seed jobs found.")
        return
    async with async_session_maker() as db:
        count = 0
        for j in jobs:
            row = await db.get(JobPosting, j["id"])
            if row is None:
                row = JobPosting(
                    id=j["id"],
                    title=j.get("title", ""),
                    company=j.get("company"),
                    location=j.get("location"),
                    employment_type=j.get("employment_type"),
                    posted_at=j.get("posted_at"),
                    description=j.get("description"),
                    required_skills=j.get("required_skills", []),
                    nice_to_have=j.get("nice_to_have", []),
                    url=j.get("url"),
                    source=j.get("source", "seed"),
                )
                db.add(row)
                count += 1
        await db.commit()
    print(f"Upserted {count} new job postings.")


async def seed_embeddings(force: bool = False):
    if get_embedding("test") is None:
        print("Embedding model unavailable — skipping embeddings.")
        return
    async with async_session_maker() as db:
        rows = (await db.execute(select(JobPosting))).scalars().all()
        updated = 0
        for row in rows:
            if row.embedding and not force:
                continue
            text = " ".join(
                [
                    row.title or "",
                    row.description or "",
                    " ".join(row.required_skills or []),
                    " ".join(row.nice_to_have or []),
                ]
            )
            emb = get_embedding(text)
            if emb:
                row.embedding = emb
                updated += 1
        await db.commit()
        print(f"Computed embeddings for {updated} job postings.")


async def main():
    await migrate_profiles()
    await init_db()
    await seed_job_postings()
    await seed_embeddings(force=True)
    print("Seed complete.")


if __name__ == "__main__":
    asyncio.run(main())
