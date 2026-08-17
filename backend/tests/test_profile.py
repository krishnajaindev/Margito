from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_profile_crud(client: AsyncClient, auth_headers: dict, profile_payload: dict):
    # Create
    resp = await client.post("/profiles/", json=profile_payload, headers=auth_headers)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data.get("id")
    assert any(s.lower() == "python" for s in data.get("normalized_skills", []))
    assert len(data.get("normalized_skills", [])) >= 1

    # Read
    mine = await client.get("/profiles/me", headers=auth_headers)
    assert mine.status_code == 200
    assert mine.json()["name"] == "Test User"

    # Update (pin a role)
    profile_payload["pinned_role"] = "backend_dev"
    updated = await client.put("/profiles/me", json=profile_payload, headers=auth_headers)
    assert updated.status_code == 200
    assert updated.json()["pinned_role"] == "backend_dev"


@pytest.mark.asyncio
async def test_profile_requires_auth(client: AsyncClient, profile_payload: dict):
    resp = await client.post("/profiles/", json=profile_payload)
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_profile_rich_fields_round_trip(client: AsyncClient, auth_headers: dict):
    payload = {
        "name": "Rich User",
        "education_level": "Masters",
        "field_of_study": "Data Science",
        "education_institution": "IIT Delhi",
        "graduation_year": 2021,
        "career_stage": "working_professional",
        "years_of_experience": 3.5,
        "current_job_title": "Data Analyst",
        "target_seniority": "Senior",
        "work_mode": ["Hybrid"],
        "employment_type": ["Full-time"],
        "availability": "immediately",
        "skills": [{"name": "Python", "proficiency": 4}],
        "interests": ["Data & AI"],
        "career_goal": "Become a Senior ML Engineer",
        "projects": [{"name": "Fraud Detector", "description": "ML model", "link": "https://example.com"}],
        "certifications": ["AWS Solutions Architect"],
        "languages": ["English", "Hindi"],
        "links": {"linkedin": "https://linkedin.com/in/test", "github": "https://github.com/test"},
    }
    created = await client.post("/profiles/", json=payload, headers=auth_headers)
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["career_stage"] == "working_professional"
    assert data["years_of_experience"] == 3.5
    assert data["current_job_title"] == "Data Analyst"
    assert data["target_seniority"] == "Senior"
    assert data["education_institution"] == "IIT Delhi"
    assert data["graduation_year"] == 2021
    assert data["work_mode"] == ["Hybrid"]
    assert data["employment_type"] == ["Full-time"]
    assert data["availability"] == "immediately"
    assert data["projects"][0]["name"] == "Fraud Detector"
    assert data["certifications"] == ["AWS Solutions Architect"]
    assert data["languages"] == ["English", "Hindi"]
    assert data["links"]["github"] == "https://github.com/test"

    updated = await client.put(
        "/profiles/me",
        json={**payload, "career_stage": "career_switcher", "years_of_experience": 0},
        headers=auth_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["career_stage"] == "career_switcher"
    assert updated.json()["years_of_experience"] == 0
