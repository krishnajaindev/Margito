from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_jobs_match_endpoint(client: AsyncClient, auth_headers: dict):
    payload = {
        "profile_text": "Experienced in Python, Django, SQL, Docker",
        "top_k": 5,
    }
    resp = await client.post("/jobs/match", json=payload, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "matches" in data
    assert isinstance(data["matches"], list)
    assert len(data["matches"]) >= 1
    job = data["matches"][0]
    assert job["title"]
    assert "match_score" in job


@pytest.mark.asyncio
async def test_jobs_for_me(client: AsyncClient, auth_headers: dict):
    # No profile → 404
    resp = await client.get("/jobs/me", headers=auth_headers)
    assert resp.status_code == 404

    await client.post(
        "/profiles/",
        json={
            "name": "Dev",
            "skills": [{"name": "Python", "proficiency": 5}, {"name": "Django", "proficiency": 4}],
            "career_goal": "Backend developer",
        },
        headers=auth_headers,
    )
    resp = await client.get("/jobs/me", headers=auth_headers)
    assert resp.status_code == 200
    assert len(resp.json()["matches"]) >= 1
