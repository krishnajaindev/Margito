from httpx import AsyncClient, ASGITransport
from app.main import app
import pytest


@pytest.mark.asyncio
async def test_root():
    transport = ASGITransport(app=app)

    async with AsyncClient(
        transport=transport,
        base_url="http://test",
    ) as ac:
        resp = await ac.get("/")

    assert resp.status_code == 200
    assert "Margito backend is running" in resp.json().get("message", "")


@pytest.mark.asyncio
async def test_health():
    transport = ASGITransport(app=app)

    async with AsyncClient(
        transport=transport,
        base_url="http://test",
    ) as ac:
        resp = await ac.get("/health")

    assert resp.status_code == 200
    assert resp.json().get("status") == "ok"