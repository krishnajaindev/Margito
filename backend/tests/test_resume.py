from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_resume_analyze(client: AsyncClient, auth_headers: dict):
    resume_text = """
    John Doe
    Experience
    - Developed backend services in Python and Django. Increased throughput by 30%.
    Education
    - B.Tech in Computer Science
    Skills
    - Python, Django, SQL
    """
    payload = {
        "resume_text": resume_text,
        "job_description": "Looking for a Backend Developer with Python, Django, SQL and Docker experience",
    }
    resp = await client.post("/resume/analyze", json=payload, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "ats_score" in data
    assert "sub_scores" in data
    assert isinstance(data["suggestions"], list)
    assert isinstance(data["matched_keywords"], list)

    # Persisted → GET /resume/me works
    mine = await client.get("/resume/me", headers=auth_headers)
    assert mine.status_code == 200
    assert mine.json()["ats_score"] == data["ats_score"]
