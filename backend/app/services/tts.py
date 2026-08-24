"""
Neural text-to-speech via edge-tts (Microsoft Edge neural voices, free, no API
key). Returns MP3 bytes or None so the frontend can fall back to browser
speechSynthesis when synthesis fails.
"""
import io
import logging

from ..config import settings

logger = logging.getLogger("margito.tts")


async def synthesize_speech(text: str) -> bytes | None:
    if not text or not text.strip():
        return None
    try:
        import edge_tts
    except ImportError:
        logger.warning("edge-tts not installed; TTS unavailable")
        return None

    communicate = edge_tts.Communicate(
        text.strip()[:2000],
        voice=settings.EDGE_TTS_VOICE,
        rate=settings.EDGE_TTS_RATE,
        pitch=settings.EDGE_TTS_PITCH,
    )
    try:
        buffer = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                buffer.write(chunk["data"])
        data = buffer.getvalue()
        return data or None
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("edge-tts synthesis failed: %s", exc)
        return None


async def stream_speech(text: str):
    """Stream MP3 audio chunks for ``text`` (per-sentence voice replies).

    Yields raw MP3 bytes as edge-tts synthesizes them, so the frontend can start
    playing before the whole reply is ready. Yields nothing on failure or when
    the input is empty.
    """
    if not text or not text.strip():
        return
    try:
        import edge_tts
    except ImportError:
        logger.warning("edge-tts not installed; TTS unavailable")
        return

    communicate = edge_tts.Communicate(
        text.strip()[:2000],
        voice=settings.EDGE_TTS_VOICE,
        rate=settings.EDGE_TTS_RATE,
        pitch=settings.EDGE_TTS_PITCH,
    )
    try:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                yield chunk["data"]
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("edge-tts streaming synthesis failed: %s", exc)
