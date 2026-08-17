"""
Groq Whisper speech-to-text. Degrades gracefully: returns None when no API
key is configured or the request fails, so callers fall back to browser-side
speech recognition or typed answers.
"""
import logging

import httpx

from ..config import settings

logger = logging.getLogger("margito.stt")


async def transcribe_audio(audio_bytes: bytes, content_type: str = "audio/webm") -> str | None:
    if not settings.GROQ_API_KEY:
        logger.info("STT skipped: no GROQ_API_KEY configured")
        return None
    if not audio_bytes:
        return None

    ext = {"audio/webm": "webm", "audio/wav": "wav", "audio/mp3": "mp3", "audio/mpeg": "mp3"}.get(
        content_type, "webm"
    )
    files = {"file": (f"voice.{ext}", audio_bytes, content_type)}
    data = {
        "model": settings.GROQ_STT_MODEL,
        "response_format": "text",
        "temperature": 0.0,
    }
    headers = {"Authorization": f"Bearer {settings.GROQ_API_KEY}"}
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            resp = await client.post(
                settings.GROQ_STT_URL, headers=headers, data=data, files=files
            )
            resp.raise_for_status()
            text = resp.text.strip()
            return text or None
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("Groq STT request failed: %s", exc)
        return None
