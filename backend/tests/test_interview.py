import json

import pytest
from httpx import AsyncClient

from app.config import settings
from app.main import app
from app.services.interview_service import (
    COMPLETE_MARKER,
    SOFT_MAX_QUESTIONS,
    _flushable_sentence,
    stream_interviewer_turn,
    user_wants_to_end,
)


@pytest.mark.asyncio
async def test_interview_flow(client: AsyncClient, auth_headers: dict):
    # Start a session
    create = await client.post(
        "/interview/sessions",
        json={"role_id": "backend_dev", "interview_type": "behavioral"},
        headers=auth_headers,
    )
    assert create.status_code == 201, create.text
    session = create.json()
    session_id = session["id"]
    assert session["current_question"]
    assert session["status"] == "in_progress"

    # Answer a few rounds — the conversational agent may decide to end early,
    # otherwise the session completes once SOFT_MAX_QUESTIONS is reached.
    done = False
    for _ in range(SOFT_MAX_QUESTIONS):
        resp = await client.post(
            f"/interview/sessions/{session_id}/answer",
            json={"answer": "I worked on a team project where I owned the API layer. I structured my work into clear steps and delivered on time."},
            headers=auth_headers,
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        done = body["done"]
        if done:
            break
        assert body["next_question"]

    assert done is True

    # Complete -> report generated
    complete = await client.post(
        f"/interview/sessions/{session_id}/complete",
        headers=auth_headers,
    )
    assert complete.status_code == 200
    report = complete.json()["report"]
    assert report is not None
    assert "overall_score" in report
    assert "competencies" in report

    # List sessions
    listing = await client.get("/interview/sessions", headers=auth_headers)
    assert listing.status_code == 200
    assert any(s["id"] == session_id for s in listing.json())

    # Fetch detail
    detail = await client.get(f"/interview/sessions/{session_id}", headers=auth_headers)
    assert detail.status_code == 200
    assert len(detail.json()["transcript"]) >= 1


def test_flushable_sentence():
    sentence, remaining = _flushable_sentence("Hello there. How are you? Fine.")
    assert sentence == "Hello there."
    assert remaining == "How are you? Fine."
    assert _flushable_sentence("Hello there") == (None, "Hello there")


def test_user_wants_to_end():
    assert user_wants_to_end("I'm done, thanks") is True
    assert user_wants_to_end("That's enough for today") is True
    assert user_wants_to_end("Let's wrap this up") is True
    assert user_wants_to_end("I want to end the interview") is True
    assert user_wants_to_end("No more questions please") is True
    assert user_wants_to_end("I'm finished") is True
    assert user_wants_to_end("That covers it") is True
    assert user_wants_to_end("Can we stop here") is True
    assert user_wants_to_end("I worked on a Django project") is False
    assert user_wants_to_end("Tell me more about the role") is False
    assert user_wants_to_end("That sounds great") is False


@pytest.mark.asyncio
async def test_stream_interviewer_turn_fallback():
    # No LLM key in tests -> rule-based fallback path must stream cleanly.
    settings.GROQ_API_KEY = ""
    events = [
        ev
        async for ev in stream_interviewer_turn(
            "backend_dev",
            "Backend Developer",
            "mixed",
            0,
            [],
            {},
        )
    ]
    assert [e["event"] for e in events] == ["sentence", "text", "end"]
    end = events[-1]
    assert "reply" in end
    assert isinstance(end["done"], bool)


@pytest.mark.asyncio
async def test_stream_interviewer_turn_ends_at_cap():
    # Once the transcript already holds the max interviewer messages, the
    # fallback (and router cap logic) must end the interview. No marker leaks
    # into the spoken reply.
    settings.GROQ_API_KEY = ""
    transcript = [{"role": "interviewer", "content": "q"} for _ in range(SOFT_MAX_QUESTIONS)]
    transcript += [{"role": "candidate", "content": "ok"}]
    events = [
        ev
        async for ev in stream_interviewer_turn(
            "backend_dev",
            "Backend Developer",
            "mixed",
            SOFT_MAX_QUESTIONS,
            transcript,
            {},
        )
    ]
    end = events[-1]
    assert end["event"] == "end"
    assert end["done"] is True
    assert COMPLETE_MARKER not in end["reply"]


@pytest.mark.asyncio
async def test_voice_ws_greeting_and_turn(monkeypatch, client: AsyncClient, auth_headers: dict):
    """The real-time voice endpoint must connect and stream a full turn.

    Regression guard: the WS handler used to open its own DB session that
    bypassed the test override, and referenced a non-existent import, which
    killed the connection immediately after accept.
    """
    from starlette.testclient import TestClient

    import app.routers.interview as interview_router

    async def _fake_stream(text: str):  # noqa: ARG001 - no real TTS in tests
        yield b"\x00\x00"

    monkeypatch.setattr(interview_router, "stream_speech", _fake_stream)

    create = await client.post(
        "/interview/sessions",
        json={"role_id": "backend_dev", "interview_type": "behavioral"},
        headers=auth_headers,
    )
    assert create.status_code == 201, create.text
    sid = create.json()["id"]
    token = auth_headers["Authorization"].split(" ")[1]

    def _next_json(ws):
        while True:
            msg = ws.receive()
            if "bytes" in msg:
                continue  # audio chunk (dummy MP3)
            assert "text" in msg
            payload = json.loads(msg["text"])
            assert payload["type"] != "error"
            return payload

    sc = TestClient(app)
    with sc.websocket_connect(
        f"/interview/sessions/{sid}/ws",
        headers={"Cookie": f"margito_token={token}"},
    ) as ws:
        # Greeting: stored first question is streamed as TTS audio.
        first = _next_json(ws)
        assert first["type"] == "turn_start"
        assert first.get("greeting") is True
        while _next_json(ws)["type"] != "turn_end":
            pass

        # User answer -> interviewer turn streams back.
        ws.send_json({"type": "user_text", "text": "I built a Django API with async workers and Postgres."})
        start = _next_json(ws)
        assert start["type"] == "turn_start"
        end = None
        while True:
            payload = _next_json(ws)
            if payload["type"] == "turn_end":
                end = payload
                break
        assert end["done"] is False
        assert any(m["role"] == "candidate" for m in end["transcript"])
        assert any(m["role"] == "interviewer" and m["content"] for m in end["transcript"])

        ws.send_json({"type": "stop"})
