from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_roadmap_endpoint(client: AsyncClient, auth_headers: dict):
    payload = {
        "name": "Test User",
        "skills": [
            {"name": "Python", "proficiency": 4},
            {"name": "SQL", "proficiency": 3},
        ],
        "interests": ["Data & AI"],
    }
    resp = await client.post("/roadmap/?role_id=data_scientist", json=payload, headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data.get("role_id") == "data_scientist"
    assert "stages" in data
    assert isinstance(data["stages"], list)
    assert len(data["stages"]) >= 1


@pytest.mark.asyncio
async def test_roadmap_from_profile_with_progress(client: AsyncClient, auth_headers: dict):
    await client.post(
        "/profiles/",
        json={
            "name": "Data Person",
            "skills": [{"name": "Python", "proficiency": 5}, {"name": "SQL", "proficiency": 4}],
        },
        headers=auth_headers,
    )
    roadmap = await client.get("/roadmap/me?role_id=data_scientist", headers=auth_headers)
    assert roadmap.status_code == 200
    stages = roadmap.json()["stages"]
    assert len(stages) >= 1

    # Mark first stage complete → progress persists
    progress = await client.put(
        "/roadmap/me/progress?role_id=data_scientist",
        json={"role_id": "data_scientist", "completed": [stages[0]["title"]]},
        headers=auth_headers,
    )
    assert progress.status_code == 200
    assert progress.json()["percent_complete"] > 0

    again = await client.get("/roadmap/me?role_id=data_scientist", headers=auth_headers)
    assert again.json()["percent_complete"] > 0
