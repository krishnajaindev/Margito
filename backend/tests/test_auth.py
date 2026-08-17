from httpx import AsyncClient

import pytest


@pytest.mark.asyncio
async def test_auth_flow(client: AsyncClient):
    # Register
    resp = await client.post(
        "/auth/register",
        json={"name": "Pilot", "email": "pilot@example.com", "password": "Margito123"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["access_token"]
    assert data["user"]["email"] == "pilot@example.com"

    # Duplicate email → 409
    dup = await client.post(
        "/auth/register",
        json={"name": "Pilot 2", "email": "pilot@example.com", "password": "Margito123"},
    )
    assert dup.status_code == 409

    # Login
    login = await client.post(
        "/auth/login",
        json={"email": "pilot@example.com", "password": "Margito123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    # /auth/me with token
    me = await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "pilot@example.com"


@pytest.mark.asyncio
async def test_auth_invalid_credentials(client: AsyncClient):
    bad = await client.post(
        "/auth/login",
        json={"email": "nobody@example.com", "password": "Margito123"},
    )
    assert bad.status_code == 401


@pytest.mark.asyncio
async def test_protected_route_requires_token(client: AsyncClient):
    resp = await client.get("/profiles/me")
    assert resp.status_code == 401
