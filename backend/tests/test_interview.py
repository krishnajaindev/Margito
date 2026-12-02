import json
from types import SimpleNamespace

import pytest
from httpx import AsyncClient

from app.config import settings
from app.main import app
from app.services.interview_service import (
    COMPLETE_MARKER,
    SOFT_MAX_QUESTIONS,
    _fallback_report,
    _fallback_turn,
    _flushable_sentence,
    build_candidate_context,
    infer_role_from_text,
    stream_interviewer_turn,
    user_wants_to_end,
)
from app.services.llm_client import _build_payload, _normalize_chat_url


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


def test_llm_client_url_and_payload_safety():
    assert _normalize_chat_url("https://generativelanguage.googleapis.com/v1beta/openai") == (
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    )
    assert _normalize_chat_url("https://api.groq.com/openai/v1/chat/completions") == (
        "https://api.groq.com/openai/v1/chat/completions"
    )
    # Non-qwen3 models must NOT receive reasoning_effort (prevents HTTP 400 on Llama & Gemini)
    llama_payload = _build_payload("llama-3.3-70b-versatile", "sys", "usr")
    assert "reasoning_effort" not in llama_payload
    gemini_payload = _build_payload("gemini-2.5-flash", "sys", "usr")
    assert "reasoning_effort" not in gemini_payload
    qwen_payload = _build_payload("qwen/qwen3-32b", "sys", "usr")
    assert qwen_payload.get("reasoning_effort") == "none"


def test_profile_grounded_non_repetitive_fallback():
    fake_profile = SimpleNamespace(
        name="Krishna Jain",
        summary="Final-year CSE student building AI web apps.",
        skills=[{"name": "Python", "proficiency": 5}, {"name": "FastAPI", "proficiency": 4}],
        normalized_skills=["python", "fastapi", "nextjs"],
        interests=["Software Engineering", "AI"],
        career_goal="Become a Software Engineer",
        pinned_role="fullstack_dev",
        education_level="B.Tech",
        field_of_study="Computer Science",
        education_institution="BPIT",
        graduation_year=2026,
        career_stage="student",
        years_of_experience=0.5,
        current_job_title="Software Engineering Intern",
        target_seniority="entry",
        projects=[
            {"name": "MARGITO", "description": "AI career guidance platform using Next.js, FastAPI, and pgvector", "link": ""},
        ],
        experience=["Backend Intern at TechCorp building REST APIs"],
        certifications=["AWS Cloud Practitioner"],
        achievements=["Hackathon Winner"],
        leadership=[],
        competitions=[],
        coursework=["DBMS", "Operating Systems"],
        resume_text="Krishna Jain — Built MARGITO with FastAPI and Next.js.",
    )
    ctx = build_candidate_context(fake_profile)
    assert ctx["name"] == "Krishna Jain"
    assert ctx["projects"][0]["name"] == "MARGITO"
    assert "pgvector" in ctx["projects"][0]["description"]
    assert ctx["experience"][0].startswith("Backend Intern")

    transcript = []
    # Turn 0: personalized greeting mentioning name & project/skills
    t0 = _fallback_turn(transcript, "", "mixed", 0, context=ctx)
    assert "Krishna Jain" in t0["reply"]
    assert "MARGITO" in t0["reply"]
    transcript.append({"role": "interviewer", "content": t0["reply"]})

    # Turn 1: short intro -> should NOT repeat generic "That was a good start"
    transcript.append({"role": "candidate", "content": "hello i am krishna jain"})
    t1 = _fallback_turn(transcript, "", "mixed", 1, context=ctx)
    transcript.append({"role": "interviewer", "content": t1["reply"]})

    # Turn 2: stating target role -> must be DIFFERENT from t1 and personalized
    transcript.append({"role": "candidate", "content": "i want to be a software engineer"})
    t2 = _fallback_turn(transcript, "", "mixed", 2, context=ctx)
    assert t1["reply"] != t2["reply"]
    assert "That was a good start" not in t1["reply"]
    assert "That was a good start" not in t2["reply"]

    # Fallback report with empty role_id must not crash
    report = _fallback_report(transcript, "", context=ctx)
    assert "overall_score" in report
    assert "resume_alignment" in report


def test_infer_role_from_text():
    role = infer_role_from_text("I want to be a software engineer")
    assert role is not None
    assert role.get("id")


@pytest.mark.asyncio
async def test_stream_interviewer_turn_fallback():
    settings.GROQ_API_KEY = ""
    settings.GEMINI_API_KEY = ""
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
    assert events[-2]["event"] == "text"
    assert events[-1]["event"] == "end"
    assert any(e["event"] == "sentence" for e in events)
    end = events[-1]
    assert "reply" in end
    assert isinstance(end["done"], bool)


@pytest.mark.asyncio
async def test_stream_interviewer_turn_ends_at_cap():
    settings.GROQ_API_KEY = ""
    settings.GEMINI_API_KEY = ""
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
                continue
            assert "text" in msg
            payload = json.loads(msg["text"])
            assert payload["type"] != "error"
            return payload

    sc = TestClient(app)
    with sc.websocket_connect(
        f"/interview/sessions/{sid}/ws",
        headers={"Cookie": f"margito_token={token}"},
    ) as ws:
        first = _next_json(ws)
        assert first["type"] == "turn_start"
        assert first.get("greeting") is True
        while _next_json(ws)["type"] != "turn_end":
            pass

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
