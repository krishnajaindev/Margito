from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_recommendations_endpoint(client: AsyncClient, auth_headers: dict):
    payload = {
        "name": "Test User",
        "skills": [
            {"name": "Python", "proficiency": 4},
            {"name": "SQL", "proficiency": 3},
        ],
        "interests": ["Data & AI"],
    }
    resp = await client.post("/recommendations/", json=payload, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "recommendations" in data
    assert isinstance(data["recommendations"], list)
    assert len(data["recommendations"]) >= 1
    rec = data["recommendations"][0]
    assert rec["role_id"]
    assert rec["fit_score"] >= 0
    assert rec["explanation"]


@pytest.mark.asyncio
async def test_recommendations_from_profile(client: AsyncClient, auth_headers: dict):
    # No profile yet → 404
    resp = await client.get("/recommendations/me", headers=auth_headers)
    assert resp.status_code == 404

    # Create a profile then fetch recommendations from it
    await client.post(
        "/profiles/",
        json={
            "name": "Data Person",
            "skills": [{"name": "Python", "proficiency": 5}, {"name": "SQL", "proficiency": 4}],
            "interests": ["Data & AI"],
        },
        headers=auth_headers,
    )
    resp = await client.get("/recommendations/me", headers=auth_headers)
    assert resp.status_code == 200
    assert len(resp.json()["recommendations"]) >= 1
