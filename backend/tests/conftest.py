import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.config import settings
from app.db import Base, _normalize_url, get_db
from app.main import app

# Keep tests hermetic + fast: never call the external LLM.
settings.GROQ_API_KEY = ""

TEST_DB_NAME = "margito_test"


def _test_url() -> str:
    url = _normalize_url(settings.DATABASE_URL)
    head, tail = url.rsplit("/", 1)
    dbname, _, query = tail.partition("?")
    new = f"{head}/{TEST_DB_NAME}"
    if query:
        new += "?" + query
    return new


test_engine = create_async_engine(_test_url(), poolclass=NullPool)
TestSession = async_sessionmaker(test_engine, expire_on_commit=False)


@pytest.fixture(scope="session")
async def _db_ready():
    async with test_engine.begin() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        await conn.run_sync(Base.metadata.create_all)
    from scripts.migrate_profile_fields import migrate

    await migrate(test_engine)
    yield
    await test_engine.dispose()


@pytest.fixture(autouse=True)
async def _clean_db(_db_ready):
    async with test_engine.begin() as conn:
        await conn.execute(
            text(
                "TRUNCATE users, profiles, roadmap_progress, interview_sessions, "
                "job_postings RESTART IDENTITY CASCADE"
            )
        )
    yield


@pytest.fixture
async def client():
    async def override_get_db():
        async with TestSession() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def register_user(client: httpx.AsyncClient, email: str = "pilot@example.com", name: str = "Test Pilot") -> dict:
    resp = await client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": "Margito123"},
    )
    assert resp.status_code in (200, 201), resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def auth_headers(client):
    return await register_user(client)


@pytest.fixture
async def profile_payload():
    return {
        "name": "Test User",
        "education_level": "Bachelors",
        "field_of_study": "Computer Science",
        "skills": [
            {"name": "Python", "proficiency": 4},
            {"name": "React", "proficiency": 3},
        ],
        "interests": ["Web Development"],
        "career_goal": "Become a backend developer",
    }
