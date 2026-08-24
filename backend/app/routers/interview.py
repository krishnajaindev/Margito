import asyncio
import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, WebSocket
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_db
from ..db_models import InterviewSession, Profile, User
from ..deps import get_current_user
from ..models.interview import (
    InterviewAnswer,
    InterviewAnswerOut,
    InterviewCreate,
    InterviewSessionOut,
)
from ..services.auth_service import decode_access_token
from ..services.interview_service import (
    SOFT_MAX_QUESTIONS,
    build_candidate_context,
    generate_interviewer_turn,
    generate_report,
    role_title,
    stream_interviewer_turn,
    user_wants_to_end,
)
from ..services.stt import transcribe_audio
from ..services.tts import stream_speech

logger = logging.getLogger("margito.interview")

router = APIRouter(prefix="/interview", tags=["interview"])

_WRAPUP_PHRASES = [
    "that's everything i need",
    "that covers everything",
    "i have enough",
    "put together your report",
    "wrap up",
    "that's all i have",
    "thank you, that was great",
    "great, thank you",
    "i think we've covered",
    "that concludes",
]


def _looks_like_wrapup(text: str) -> bool:
    lower = text.lower()
    return any(phrase in lower for phrase in _WRAPUP_PHRASES)


async def _candidate_context(db: AsyncSession, user_id: str) -> dict:
    profile = (
        await db.execute(select(Profile).where(Profile.user_id == user_id))
    ).scalar_one_or_none()
    return build_candidate_context(profile) if profile else {}


def _session_out(session: InterviewSession) -> InterviewSessionOut:
    transcript = list(session.transcript or [])
    interviewer_msgs = [m for m in transcript if m["role"] == "interviewer"]
    current_question = interviewer_msgs[-1]["content"] if interviewer_msgs else None
    return InterviewSessionOut(
        id=session.id,
        role_id=session.role_id,
        role_title=session.role_title,
        interview_type=session.interview_type,
        status=session.status,
        question_index=len(interviewer_msgs),
        total_questions=SOFT_MAX_QUESTIONS,
        current_question=current_question,
        transcript=transcript,
        report=session.report,
        started_at=session.started_at,
        completed_at=session.completed_at,
    )


@router.post("/sessions", response_model=InterviewSessionOut, status_code=201)
async def create_session(
    payload: InterviewCreate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rid = payload.role_id or ""
    session = InterviewSession(
        user_id=user.id,
        role_id=rid or None,
        role_title=role_title(rid) if rid else None,
        interview_type=payload.interview_type,
        status="in_progress",
        transcript=[],
    )
    db.add(session)
    await db.commit()
    await db.refresh(session)

    context = await _candidate_context(db, user.id)
    turn = await generate_interviewer_turn(
        session.role_id or "",
        session.role_title or "",
        session.interview_type or "mixed",
        0,
        [],
        context,
    )
    session.transcript = [{"role": "interviewer", "content": turn["reply"], "at": datetime.now(timezone.utc).isoformat()}]
    await db.commit()
    await db.refresh(session)
    return _session_out(session)


@router.post("/sessions/{session_id}/answer", response_model=InterviewAnswerOut)
async def submit_answer(
    session_id: str,
    payload: InterviewAnswer,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    session = (
        await db.execute(
            select(InterviewSession).where(
                InterviewSession.id == session_id,
                InterviewSession.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    if session.status == "completed":
        raise HTTPException(status_code=400, detail="This interview is already completed.")

    transcript = list(session.transcript or [])
    transcript.append(
        {"role": "candidate", "content": payload.answer, "at": datetime.now(timezone.utc).isoformat()}
    )

    interviewer_count = sum(1 for m in transcript if m["role"] == "interviewer")
    context = await _candidate_context(db, user.id)

    # If the user explicitly asked to end, respect that immediately.
    user_end = user_wants_to_end(payload.answer)

    turn = await generate_interviewer_turn(
        session.role_id,
        session.role_title,
        session.interview_type,
        interviewer_count,
        transcript,
        context,
    )

    # Dynamic ending: count questions, detect wrap-up signals.
    reached_cap = interviewer_count + 1 >= SOFT_MAX_QUESTIONS
    min_reached = interviewer_count + 1 >= 5
    wrap_up = min_reached and _looks_like_wrapup(turn.get("reply", ""))
    done = reached_cap or wrap_up or user_end

    if done:
        session.transcript = transcript
        session.status = "completed"
        session.completed_at = datetime.now(timezone.utc)
        await db.commit()
        msg = "Interview complete. Generating your report..."
        if user_end:
            msg = "No problem — wrapping up the interview. Generating your report..."
        elif reached_cap:
            msg = "That covers everything. Generating your report..."
        return InterviewAnswerOut(
            session_id=session.id,
            question_index=interviewer_count,
            total_questions=SOFT_MAX_QUESTIONS,
            done=True,
            message=msg,
        )

    next_question = turn["reply"]
    transcript.append(
        {"role": "interviewer", "content": next_question, "at": datetime.now(timezone.utc).isoformat()}
    )
    session.transcript = transcript
    await db.commit()
    await db.refresh(session)
    return InterviewAnswerOut(
        session_id=session.id,
        question_index=interviewer_count,
        total_questions=SOFT_MAX_QUESTIONS,
        done=False,
        next_question=next_question,
    )


@router.post("/sessions/{session_id}/complete", response_model=InterviewSessionOut)
async def complete_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    session = (
        await db.execute(
            select(InterviewSession).where(
                InterviewSession.id == session_id,
                InterviewSession.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=404, detail="Interview session not found.")

    report = await generate_report(list(session.transcript or []), session.role_id or "")
    session.report = report
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(session)
    return _session_out(session)


@router.get("/sessions", response_model=list[InterviewSessionOut])
async def list_sessions(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(InterviewSession)
            .where(InterviewSession.user_id == user.id)
            .order_by(InterviewSession.started_at.desc())
        )
    ).scalars().all()
    return [_session_out(r) for r in rows]


@router.get("/sessions/{session_id}", response_model=InterviewSessionOut)
async def get_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    session = (
        await db.execute(
            select(InterviewSession).where(
                InterviewSession.id == session_id,
                InterviewSession.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if session is None:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return _session_out(session)


@router.websocket("/sessions/{session_id}/ws")
async def interview_voice_ws(
    websocket: WebSocket,
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Real-time full-duplex voice interview over WebSocket.

    Streaming architecture (Vapi-style UX, all free tiers):
      STT: browser Web Speech API sends final transcripts as JSON frames.
      LLM: Groq streams token deltas; the server splits them into sentences.
      TTS: edge-tts streams MP3 chunks per sentence as they finish, so audio
           starts while the model is still talking.

    Protocol:
      client -> server : JSON {"type": "user_text", "text": "..."}
                         JSON {"type": "interrupt"}   (barge-in: stop the agent)
                         JSON {"type": "stop"}         (close gracefully)
                         binary frame (fallback: recorded utterance -> Groq Whisper)
      server -> client : JSON {"type": "turn_start", ...}
                         binary MP3 audio chunks (streaming TTS)
                         JSON {"type": "turn_end", "done", "question_index",
                               "total_questions", "transcript", "reply"}
                         JSON {"type": "report", "transcript", "report", "role_title"}
                         JSON {"type": "error", "message"} on failure
    """
    await websocket.accept()
    # Accept token from cookie (same-origin) or query parameter (cross-origin
    # WebSocket from Vercel frontend → Render backend where cookies don't travel).
    token = websocket.cookies.get(settings.ACCESS_TOKEN_COOKIE)
    if not token:
        token = websocket.query_params.get("token")
    payload = decode_access_token(token) if token else None
    if not payload or not payload.get("sub"):
        await websocket.send_json({"type": "error", "message": "Not authenticated. Please sign in again."})
        await websocket.close(code=1008)
        return

    user_id = payload["sub"]
    session = (
        await db.execute(
            select(InterviewSession).where(
                InterviewSession.id == session_id,
                InterviewSession.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if session is None:
        await websocket.send_json({"type": "error", "message": "Interview session not found."})
        await websocket.close(code=1008)
        return

    context = await _candidate_context(db, user_id)

    # Shared state between the speaker task and the receiver task.
    interrupted = asyncio.Event()      # set when the user barges in
    stop = asyncio.Event()             # set when the interview is over
    user_queue: asyncio.Queue[str] = asyncio.Queue()

    async def run_turn(transcript: list, interviewer_count: int) -> bool:
        """Stream one interviewer turn (LLM -> sentences -> TTS). Returns True when done."""
        sentences: asyncio.Queue = asyncio.Queue(maxsize=16)
        state: dict = {"done": False, "reply": ""}

        async def producer():
            async for ev in stream_interviewer_turn(
                session.role_id or "",
                session.role_title or "",
                session.interview_type or "mixed",
                interviewer_count,
                transcript,
                context,
            ):
                if interrupted.is_set():
                    break
                if ev["event"] == "sentence":
                    while True:
                        if interrupted.is_set():
                            return
                        try:
                            sentences.put_nowait(ev["text"])
                            break
                        except asyncio.QueueFull:
                            await asyncio.sleep(0.01)
                elif ev["event"] == "end":
                    state["done"] = bool(ev["done"])
                    state["reply"] = ev["reply"]
            for _ in range(400):
                try:
                    sentences.put_nowait(None)
                    break
                except asyncio.QueueFull:
                    await asyncio.sleep(0.01)

        async def consumer():
            full_reply = ""
            while True:
                sentence = await sentences.get()
                if sentence is None or interrupted.is_set():
                    break
                full_reply = f"{full_reply} {sentence}".strip()
                # Stream TTS audio chunks FIRST, then signal the frontend.
                # This ensures the frontend has audio to play when it receives
                # the partial message.
                try:
                    async for chunk in stream_speech(sentence):
                        if interrupted.is_set():
                            return
                        await websocket.send_bytes(chunk)
                except Exception as exc:  # noqa: BLE001 - keep the conversation going
                    logger.warning("Voice TTS stream failed: %s", exc)
                # Now signal the frontend that this sentence's audio is ready.
                await websocket.send_json({"type": "partial", "text": full_reply})

        await websocket.send_json({"type": "turn_start", "done": False})
        try:
            async with asyncio.TaskGroup() as tg:
                tg.create_task(producer())
                tg.create_task(consumer())
        except* Exception as exc:  # noqa: BLE001 - degrade gracefully
            logger.warning("Voice pipeline error: %s", exc)

        reply = state["reply"]
        # Dynamic ending: count how many real questions we've asked.
        # After 5+ questions, look for natural wrap-up signals in the reply.
        # Always end at SOFT_MAX_QUESTIONS.
        at_max = interviewer_count + 1 >= SOFT_MAX_QUESTIONS
        min_reached = interviewer_count + 1 >= 5
        wrap_up = min_reached and reply and _looks_like_wrapup(reply)
        done = at_max or wrap_up
        if interrupted.is_set():
            return False  # user barged in: drop the partial reply, wait for their turn

        if reply:
            transcript.append(
                {"role": "interviewer", "content": reply, "at": datetime.now(timezone.utc).isoformat()}
            )
        session.transcript = transcript
        await db.commit()
        await websocket.send_json(
            {
                "type": "turn_end",
                "done": done,
                "question_index": interviewer_count,
                "total_questions": SOFT_MAX_QUESTIONS,
                "transcript": transcript,
                "reply": reply,
            }
        )
        return done

    async def speaker():
        # Speak the stored first question as the greeting.
        transcript = list(session.transcript or [])
        initial = next(
            (m for m in reversed(transcript) if m["role"] == "interviewer"),
            None,
        )
        if initial and not interrupted.is_set():
            await websocket.send_json({"type": "turn_start", "done": False, "greeting": True})
            try:
                async for chunk in stream_speech(initial["content"]):
                    if interrupted.is_set():
                        break
                    await websocket.send_bytes(chunk)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Voice TTS stream failed: %s", exc)
            await websocket.send_json(
                {
                    "type": "turn_end",
                    "done": False,
                    "question_index": 0,
                    "total_questions": SOFT_MAX_QUESTIONS,
                    "transcript": transcript,
                    "reply": initial["content"],
                }
            )

        while not stop.is_set():
            text = await user_queue.get()
            if text is None:
                break
            if interrupted.is_set():
                interrupted.clear()

            transcript = list(session.transcript or [])
            transcript.append(
                {
                    "role": "candidate",
                    "content": text.strip(),
                    "at": datetime.now(timezone.utc).isoformat(),
                }
            )
            interviewer_count = sum(1 for m in transcript if m["role"] == "interviewer")

            done = await run_turn(transcript, interviewer_count)
            if interrupted.is_set() or stop.is_set():
                continue
            if done:
                session.status = "completed"
                session.completed_at = datetime.now(timezone.utc)
                report = await generate_report(transcript, session.role_id or "")
                session.report = report
                await db.commit()
                await websocket.send_json(
                    {
                        "type": "report",
                        "transcript": transcript,
                        "report": report,
                        "role_title": session.role_title,
                    }
                )
                stop.set()
                break

    async def receiver():
        while not stop.is_set():
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                stop.set()
                await user_queue.put(None)
                return
            if message.get("bytes"):
                audio_text = await transcribe_audio(message["bytes"])
                if audio_text and audio_text.strip():
                    interrupted.set()
                    await user_queue.put(audio_text.strip())
                continue
            raw = message.get("text")
            if not raw:
                continue
            try:
                data = json.loads(raw)
            except (json.JSONDecodeError, TypeError):
                continue
            mtype = data.get("type")
            if mtype == "user_text":
                t = (data.get("text") or "").strip()
                if t:
                    interrupted.set()
                    await user_queue.put(t)
            elif mtype == "interrupt":
                interrupted.set()
            elif mtype == "stop":
                stop.set()
                await user_queue.put(None)

    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(receiver())
            tg.create_task(speaker())
    except* asyncio.CancelledError:
        pass
    except* Exception:  # noqa: BLE001 - close cleanly on any failure
        pass
    finally:
        try:
            await websocket.close()
        except Exception:
            pass
