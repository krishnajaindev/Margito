"""
Dual-provider LLM client: Groq (primary) → Gemini (fallback).

Every call degrades gracefully: returns None when no API key is configured
or both providers fail, so features fall back to rule-based logic.

Architecture:
  1. Try Groq first (fastest, free tier 1K req/day)
  2. On failure/rate-limit, automatically retry with Gemini (free 1M tokens/day)
  3. Both use OpenAI-compatible chat completions format
  4. Callers never need to know which provider answered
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


def _build_headers(api_key: str) -> dict:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _build_payload(
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    max_tokens: int = 600,
    temperature: float = 0.7,
    json_mode: bool = False,
    stream: bool = False,
) -> dict:
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    if stream:
        payload["stream"] = True
    # Groq-specific: suppress chain-of-thought. Gemini ignores unknown keys safely.
    if not stream:
        payload["reasoning_effort"] = "none"
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    return payload


async def _call_openai_compatible(
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    max_tokens: int = 600,
    temperature: float = 0.7,
    json_mode: bool = False,
    timeout: float = 30,
) -> str | None:
    """Generic OpenAI-compatible chat completion call."""
    if not api_key:
        return None

    headers = _build_headers(api_key)
    payload = _build_payload(
        model, system_prompt, user_prompt,
        max_tokens=max_tokens, temperature=temperature, json_mode=json_mode,
    )

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(base_url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
        return _strip_think(data["choices"][0]["message"]["content"])


async def _stream_openai_compatible(
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    max_tokens: int = 600,
    temperature: float = 0.7,
    timeout: float = 60,
):
    """Generic OpenAI-compatible streaming chat completion."""
    if not api_key:
        return

    headers = _build_headers(api_key)
    payload = _build_payload(
        model, system_prompt, user_prompt,
        max_tokens=max_tokens, temperature=temperature, stream=True,
    )

    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream("POST", base_url, headers=headers, json=payload) as resp:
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


# ═══════════════════════════════════════════════════════════════════
# Public API — Groq primary → Gemini fallback
# ═══════════════════════════════════════════════════════════════════


async def llm_complete(
    system_prompt: str,
    user_prompt: str,
    json_mode: bool = False,
    max_tokens: int = 600,
    temperature: float = 0.7,
) -> str | None:
    """Chat completion with automatic Groq → Gemini fallback.

    Returns the assistant's text response, or None when all providers fail.
    """
    # ── Try Groq first ──
    if settings.GROQ_API_KEY:
        try:
            return await _call_openai_compatible(
                settings.GROQ_BASE_URL,
                settings.GROQ_API_KEY,
                settings.GROQ_MODEL,
                system_prompt, user_prompt,
                max_tokens=max_tokens, temperature=temperature, json_mode=json_mode,
            )
        except Exception as exc:
            logger.warning("Groq failed, trying Gemini fallback: %s", exc)

    # ── Fallback: Gemini ──
    if settings.GEMINI_API_KEY:
        try:
            return await _call_openai_compatible(
                settings.GEMINI_BASE_URL,
                settings.GEMINI_API_KEY,
                settings.GEMINI_MODEL,
                system_prompt, user_prompt,
                max_tokens=max_tokens, temperature=temperature, json_mode=json_mode,
            )
        except Exception as exc:
            logger.warning("Gemini fallback also failed: %s", exc)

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
    """Stream text deltas with automatic Groq → Gemini fallback.

    Yields the incremental ``content`` of each chunk, with any
    ``<think>...</think>`` blocks (Qwen-style thinking) automatically stripped.
    Produces nothing when no API key is configured.
    """
    # ── Try Groq first ──
    if settings.GROQ_API_KEY:
        try:
            async for chunk in _stream_openai_compatible(
                settings.GROQ_BASE_URL,
                settings.GROQ_API_KEY,
                settings.GROQ_MODEL,
                system_prompt, user_prompt,
                max_tokens=max_tokens, temperature=temperature,
            ):
                yield chunk
            return  # Groq succeeded
        except Exception as exc:
            logger.warning("Groq streaming failed, trying Gemini fallback: %s", exc)

    # ── Fallback: Gemini ──
    if settings.GEMINI_API_KEY:
        try:
            async for chunk in _stream_openai_compatible(
                settings.GEMINI_BASE_URL,
                settings.GEMINI_API_KEY,
                settings.GEMINI_MODEL,
                system_prompt, user_prompt,
                max_tokens=max_tokens, temperature=temperature,
            ):
                yield chunk
        except Exception as exc:
            logger.warning("Gemini streaming fallback also failed: %s", exc)
