"""
Create the pgvector HNSW index on job_postings.embedding.

Usage (from backend/):
    python -m scripts.create_indexes
"""
import asyncio

from sqlalchemy import text

from app.db import async_session_maker, init_db


async def main():
    await init_db()
    async with async_session_maker() as db:
        await db.execute(
            text(
                "CREATE INDEX IF NOT EXISTS job_embedding_hnsw_idx "
                "ON job_postings USING hnsw (embedding vector_cosine_ops)"
            )
        )
        await db.commit()
    print("pgvector HNSW index ready.")


if __name__ == "__main__":
    asyncio.run(main())
