"""
Minimal Groq (OpenAI-compatible) chat-completion client.
Every call degrades gracefully: returns None when no API key is configured
or the request fails, so features fall back to rule-based logic.
"""
import json
import logging
import re

import httpx

from ..config import settings

logger = logging.getLogger("margito.llm")

_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def _strip_think(text: str) -> str:
    """Remove <think>...</think> blocks that some models emit before the real answer.

    Kept as a safety net in case ``reasoning_effort`` is ignored by some model
    variant; the primary mechanism is ``reasoning_effort="none"`` in the payload.
    """
    return _THINK_RE.sub("", text).strip()


async def llm_complete(
    system_prompt: str,
    user_prompt: str,
    json_mode: bool = False,
    max_tokens: int = 600,
    temperature: float = 0.7,
) -> str | None:
    if not settings.GROQ_API_KEY:
        return None

    headers = {
        "Authorization": f"Bearer {settings.GROQ_API_KEY}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.GROQ_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
        "reasoning_effort": "none",
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(settings.GROQ_BASE_URL, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return _strip_think(data["choices"][0]["message"]["content"])
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("Groq request failed: %s", exc)
        return None


async def llm_json(system_prompt: str, user_prompt: str, max_tokens: int = 800) -> dict | None:
    """Ask the LLM for a JSON object; returns parsed dict or None."""
    content = await llm_complete(system_prompt, user_prompt, json_mode=True, max_tokens=max_tokens)
    if not content:
        return None
    try:
        start = content.find("{")
        end = content.rfind("}")
        if start != -1 and end != -1 and end > start:
            content = content[start : end + 1]
        return json.loads(content)
    except json.JSONDecodeError:
        logger.warning("LLM returned invalid JSON: %s", content[:200])
        return None


async def llm_stream(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 600,
    temperature: float = 0.7,
):
    """Stream text deltas from the Groq chat API (SSE).

    Yields the incremental ``content`` of each chunk, with any
    ``<think>...</think>`` blocks (Qwen-style thinking) automatically stripped.
    Produces nothing when no API key is configured.
    """
    if not settings.GROQ_API_KEY:
        return

    headers = {
        "Authorization": f"Bearer {settings.GROQ_API_KEY}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.GROQ_MODEL,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": True,
        "reasoning_effort": "none",
    }
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            async with client.stream("POST", settings.GROQ_BASE_URL, headers=headers, json=payload) as resp:
                resp.raise_for_status()
                think_buf = ""
                in_think = False
                think_done = False
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[len("data:"):].strip()
                    if not data or data == "[DONE]":
                        break
                    try:
                        delta = json.loads(data)["choices"][0]["delta"].get("content")
                    except (json.JSONDecodeError, KeyError, IndexError, TypeError):
                        continue
                    if not delta:
                        continue
                    # Strip <think>...</think> blocks token-by-token.
                    if think_done:
                        yield delta
                    else:
                        think_buf += delta
                        if "<think>" in think_buf and "</think>" in think_buf:
                            think_done = True
                            tail = think_buf.split("</think>", 1)[1]
                            if tail:
                                yield tail
                        elif "<think>" in think_buf:
                            in_think = True
                        else:
                            if not in_think:
                                yield delta
    except Exception as exc:  # noqa: BLE001 - degrade gracefully
        logger.warning("Groq streaming request failed: %s", exc)
