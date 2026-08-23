"""
Async SQLAlchemy engine + session factory backed by PostgreSQL + pgvector.
"""
import logging
import re
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text

from .config import settings

logger = logging.getLogger("margito.db")


class Base(DeclarativeBase):
    pass


def _normalize_url(url: str) -> str:
    """Make Neon/Supabase connection strings work with asyncpg.

    - A bare ``postgresql://`` URL defaults to the sync psycopg2 driver (not
      installed here) — force the asyncpg driver so users can paste Neon's
      raw connection string unchanged.
    - Neon/PG17 connection strings advertise ``channel_binding=require``, which
      SQLAlchemy forwards to asyncpg; asyncpg does not support it, so drop it.
    - asyncpg accepts ``ssl=...`` rather than ``sslmode=...``; convert it.
    """
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
    url = re.sub(r"[?&]channel_binding=[^&\s]*", "", url).rstrip("?&")
    if "sslmode=" in url and "ssl=" not in url:
        url = url.replace("sslmode=", "ssl=")
    return url


engine: AsyncEngine = create_async_engine(
    _normalize_url(settings.DATABASE_URL),
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

async_session_maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncSession:
    """FastAPI dependency: yields an async DB session."""
    async with async_session_maker() as session:
        yield session


async def init_db() -> None:
    """Create the pgvector extension and all tables. Safe to call repeatedly."""
    async with engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)

        # ALTER TABLE for columns added after initial table creation.
        # create_all() only creates new tables — it never adds columns.
        _migrations = [
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location VARCHAR(120)",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS resume_analysis JSON",
            "ALTER TABLE saved_jobs ADD COLUMN IF NOT EXISTS benefits JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS experience JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS summary TEXT",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email VARCHAR(320)",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(40)",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS achievements JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS leadership JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS training JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS publications JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS volunteer JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS coursework JSON DEFAULT '[]'::json",
            "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS competitions JSON DEFAULT '[]'::json",
        ]
        for stmt in _migrations:
            try:
                await conn.execute(text(stmt))
            except Exception:
                pass  # column already exists or table missing — safe to ignore


async def dispose_engine() -> None:
    await engine.dispose()
