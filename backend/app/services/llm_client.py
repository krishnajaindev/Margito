"""
Dual-provider LLM client: Groq (primary) → Gemini (fallback).

Every call degrades gracefully: returns None when no API key is configured
or all providers fail, so features fall back to rule-based logic.

Architecture:
  1. Try Groq primary model (and configured Groq fallback models) first
  2. On failure/rate-limit, automatically retry with Gemini via native generateContent
     using x-goog-api-key (supports both AI Studio AQ.* keys and Vertex Express AQ.* keys,
     and disables Gemini 2.5 thinking tokens so maxOutputTokens isn't exhausted)
  3. Supports both single-turn (system + user) and multi-turn message arrays
  4. Tracks last provider/model/error for backend diagnostics (never shown as UI errors)
"""
import json
import logging
import re
from typing import Dict, List, Optional

import httpx

from ..config import settings

logger = logging.getLogger("margito.llm")

_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)

_LAST_STATUS: Dict[str, Optional[str]] = {
    "provider": None,
    "model": None,
    "error": None,
}


def get_llm_diagnostics() -> Dict:
    """Return current LLM configuration and last call status (never exposes keys)."""
    groq_ok = bool((settings.GROQ_API_KEY or "").strip())
    gemini_ok = bool((settings.GEMINI_API_KEY or "").strip())
    return {
        "groq_configured": groq_ok,
        "gemini_configured": gemini_ok,
        "groq_model": settings.GROQ_MODEL,
        "gemini_model": settings.GEMINI_MODEL,
        "active_provider": _LAST_STATUS["provider"],
        "active_model": _LAST_STATUS["model"],
        "last_error": _LAST_STATUS["error"],
    }


def _strip_think(text: str) -> str:
    """Remove <think>...</think> blocks that reasoning models may emit."""
    return _THINK_RE.sub("", text or "").strip()


def _normalize_chat_url(base_url: str) -> str:
    """Ensure OpenAI-compatible endpoints end with /chat/completions."""
    url = (base_url or "").strip().rstrip("/")
    if not url:
        return url
    if not url.endswith("/chat/completions"):
        url = f"{url}/chat/completions"
    return url


def _model_candidates(primary: str, fallbacks_csv: str) -> List[str]:
    models: List[str] = []
    for raw in [primary, *(fallbacks_csv.split(",") if fallbacks_csv else [])]:
        m = raw.strip()
        if m and m not in models:
            models.append(m)
    return models


def _supports_reasoning_effort_none(model: str) -> bool:
    """Only send reasoning_effort='none' for models known to support it."""
    lower = (model or "").lower()
    return "qwen3" in lower or "qwen-3" in lower


def _build_headers(api_key: str) -> dict:
    return {
        "Authorization": f"Bearer {api_key.strip()}",
        "Content-Type": "application/json",
    }


def _build_messages(
    system_prompt: str,
    user_prompt: str,
    messages: Optional[List[Dict[str, str]]] = None,
) -> List[Dict[str, str]]:
    """Build a strictly alternating OpenAI-compatible message list."""
    built: List[Dict[str, str]] = []
    if system_prompt and system_prompt.strip():
        built.append({"role": "system", "content": system_prompt.strip()})

    convo: List[Dict[str, str]] = []
    if messages:
        for msg in messages:
            role = msg.get("role", "")
            content = (msg.get("content") or "").strip()
            if role in {"user", "assistant"} and content:
                if convo and convo[-1]["role"] == role:
                    convo[-1]["content"] = f"{convo[-1]['content']}\n\n{content}"
                else:
                    convo.append({"role": role, "content": content})

    if user_prompt and user_prompt.strip():
        if convo and convo[-1]["role"] == "user":
            convo[-1]["content"] = f"{convo[-1]['content']}\n\n{user_prompt.strip()}"
        else:
            convo.append({"role": "user", "content": user_prompt.strip()})

    if convo and convo[0]["role"] == "assistant":
        convo.insert(0, {"role": "user", "content": "Please begin the interview."})

    built.extend(convo)
    return built


def _build_payload(
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    messages: Optional[List[Dict[str, str]]] = None,
    max_tokens: int = 600,
    temperature: float = 0.7,
    json_mode: bool = False,
    stream: bool = False,
) -> dict:
    payload: dict = {
        "model": model,
        "messages": _build_messages(system_prompt, user_prompt, messages=messages),
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    if stream:
        payload["stream"] = True
    if not stream and _supports_reasoning_effort_none(model):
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
    messages: Optional[List[Dict[str, str]]] = None,
    max_tokens: int = 600,
    temperature: float = 0.7,
    json_mode: bool = False,
    timeout: float = 30,
) -> str | None:
    """Generic OpenAI-compatible chat completion call (used for Groq)."""
    if not api_key or not api_key.strip():
        return None

    url = _normalize_chat_url(base_url)
    headers = _build_headers(api_key)
    payload = _build_payload(
        model,
        system_prompt,
        user_prompt,
        messages=messages,
        max_tokens=max_tokens,
        temperature=temperature,
        json_mode=json_mode,
    )

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code == 400 and json_mode:
            payload.pop("response_format", None)
            resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise httpx.HTTPStatusError(
                f"{resp.status_code} from {url} ({model}): {resp.text[:300]}",
                request=resp.request,
                response=resp,
            )
        data = resp.json()
        content = data["choices"][0]["message"].get("content") or ""
        cleaned = _strip_think(content)
        return cleaned or None


async def _call_gemini_native(
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    messages: Optional[List[Dict[str, str]]] = None,
    max_tokens: int = 600,
    temperature: float = 0.7,
    json_mode: bool = False,
    timeout: float = 30,
) -> str | None:
    """Call native Gemini generateContent with x-goog-api-key.

    - Supports Google AI Studio AQ.* keys on generativelanguage.googleapis.com
    - Automatically retries on Vertex AI Express (aiplatform.googleapis.com) if
      an AQ.* key gets 401/403 on the Studio host
    - Disables thinkingBudget on Gemini 2.5 models so maxOutputTokens isn't
      consumed by hidden thought tokens
    """
    key = (api_key or "").strip()
    if not key:
        return None

    built = _build_messages(system_prompt, user_prompt, messages=messages)
    sys_text = ""
    contents = []
    for msg in built:
        if msg["role"] == "system":
            sys_text = msg["content"]
        else:
            gem_role = "model" if msg["role"] == "assistant" else "user"
            contents.append({"role": gem_role, "parts": [{"text": msg["content"]}]})

    gen_config: dict = {
        "maxOutputTokens": max_tokens,
        "temperature": temperature,
    }
    if "2.5" in model:
        gen_config["thinkingConfig"] = {"thinkingBudget": 0}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload: dict = {
        "contents": contents,
        "generationConfig": gen_config,
    }
    if sys_text:
        payload["systemInstruction"] = {"parts": [{"text": sys_text}]}

    endpoints = [
        (
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            {"Content-Type": "application/json", "x-goog-api-key": key},
        )
    ]
    if key.startswith("AQ."):
        endpoints.append(
            (
                f"https://aiplatform.googleapis.com/v1/publishers/google/models/{model}:generateContent?key={key}",
                {"Content-Type": "application/json"},
            )
        )

    last_exc: Exception | None = None
    async with httpx.AsyncClient(timeout=timeout) as client:
        for url, headers in endpoints:
            req_payload = json.loads(json.dumps(payload))
            resp = await client.post(url, headers=headers, json=req_payload)
            if resp.status_code == 400:
                # Retry without optional thinkingConfig / responseMimeType
                req_payload["generationConfig"].pop("thinkingConfig", None)
                req_payload["generationConfig"].pop("responseMimeType", None)
                resp = await client.post(url, headers=headers, json=req_payload)
            if resp.status_code in (401, 403) and len(endpoints) > 1:
                last_exc = httpx.HTTPStatusError(
                    f"{resp.status_code} from Gemini ({model}): {resp.text[:250]}",
                    request=resp.request,
                    response=resp,
                )
                continue
            if resp.status_code >= 400:
                raise httpx.HTTPStatusError(
                    f"{resp.status_code} from Gemini ({model}): {resp.text[:300]}",
                    request=resp.request,
                    response=resp,
                )
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                return None
            parts = candidates[0].get("content", {}).get("parts") or []
            text = "".join(
                p.get("text", "")
                for p in parts
                if isinstance(p, dict) and not p.get("thought")
            )
            cleaned = _strip_think(text)
            if cleaned:
                return cleaned

    if last_exc is not None:
        raise last_exc
    return None


async def _stream_openai_compatible(
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    *,
    messages: Optional[List[Dict[str, str]]] = None,
    max_tokens: int = 600,
    temperature: float = 0.7,
    timeout: float = 60,
):
    """Generic OpenAI-compatible streaming chat completion."""
    if not api_key or not api_key.strip():
        return

    url = _normalize_chat_url(base_url)
    headers = _build_headers(api_key)
    payload = _build_payload(
        model,
        system_prompt,
        user_prompt,
        messages=messages,
        max_tokens=max_tokens,
        temperature=temperature,
        stream=True,
    )

    async with httpx.AsyncClient(timeout=timeout) as client:
        async with client.stream("POST", url, headers=headers, json=payload) as resp:
            if resp.status_code >= 400:
                body = (await resp.aread()).decode("utf-8", errors="ignore")[:300]
                raise httpx.HTTPStatusError(
                    f"{resp.status_code} from {url} ({model}): {body}",
                    request=resp.request,
                    response=resp,
                )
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
# Public API — Groq primary → Gemini native fallback
# ═══════════════════════════════════════════════════════════════════


async def llm_complete(
    system_prompt: str,
    user_prompt: str,
    json_mode: bool = False,
    max_tokens: int = 600,
    temperature: float = 0.7,
    messages: Optional[List[Dict[str, str]]] = None,
) -> str | None:
    """Chat completion with automatic Groq → Gemini fallback."""
    has_groq = bool((settings.GROQ_API_KEY or "").strip())
    has_gemini = bool((settings.GEMINI_API_KEY or "").strip())

    if not has_groq and not has_gemini:
        _LAST_STATUS["provider"] = "fallback"
        _LAST_STATUS["model"] = None
        _LAST_STATUS["error"] = "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured."
        logger.warning("[MARGITO LLM] %s", _LAST_STATUS["error"])
        return None

    errors: List[str] = []

    if has_groq:
        for model in _model_candidates(settings.GROQ_MODEL, settings.GROQ_FALLBACK_MODELS):
            try:
                result = await _call_openai_compatible(
                    settings.GROQ_BASE_URL,
                    settings.GROQ_API_KEY,
                    model,
                    system_prompt,
                    user_prompt,
                    messages=messages,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    json_mode=json_mode,
                )
                if result:
                    _LAST_STATUS["provider"] = "groq"
                    _LAST_STATUS["model"] = model
                    _LAST_STATUS["error"] = None
                    return result
            except Exception as exc:  # noqa: BLE001
                err_msg = f"groq/{model}: {exc}"
                errors.append(err_msg)
                logger.warning("[MARGITO LLM] %s", err_msg)

    if has_gemini:
        for model in _model_candidates(settings.GEMINI_MODEL, settings.GEMINI_FALLBACK_MODELS):
            try:
                result = await _call_gemini_native(
                    settings.GEMINI_API_KEY,
                    model,
                    system_prompt,
                    user_prompt,
                    messages=messages,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    json_mode=json_mode,
                )
                if result:
                    _LAST_STATUS["provider"] = "gemini"
                    _LAST_STATUS["model"] = model
                    _LAST_STATUS["error"] = None
                    return result
            except Exception as exc:  # noqa: BLE001
                err_msg = f"gemini/{model}: {exc}"
                errors.append(err_msg)
                logger.warning("[MARGITO LLM] %s", err_msg)

    _LAST_STATUS["provider"] = "fallback"
    _LAST_STATUS["model"] = None
    _LAST_STATUS["error"] = " | ".join(errors[-2:]) if errors else "All LLM providers returned empty output."
    logger.warning("[MARGITO LLM] All providers failed: %s", _LAST_STATUS["error"])
    return None


async def llm_json(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 800,
    temperature: float = 0.7,
    messages: Optional[List[Dict[str, str]]] = None,
) -> dict | None:
    """Ask the LLM for a JSON object; returns parsed dict or None."""
    content = await llm_complete(
        system_prompt,
        user_prompt,
        json_mode=True,
        max_tokens=max_tokens,
        temperature=temperature,
        messages=messages,
    )
    if not content:
        return None
    try:
        start = content.find("{")
        end = content.rfind("}")
        if start != -1 and end != -1 and end > start:
            content = content[start : end + 1]
        return json.loads(content)
    except json.JSONDecodeError:
        logger.warning("[MARGITO LLM] Invalid JSON: %s", content[:200])
        return None


async def llm_stream(
    system_prompt: str,
    user_prompt: str,
    max_tokens: int = 600,
    temperature: float = 0.7,
    messages: Optional[List[Dict[str, str]]] = None,
):
    """Stream text deltas with automatic Groq → Gemini fallback."""
    if (settings.GROQ_API_KEY or "").strip():
        for model in _model_candidates(settings.GROQ_MODEL, settings.GROQ_FALLBACK_MODELS):
            yielded_any = False
            try:
                async for chunk in _stream_openai_compatible(
                    settings.GROQ_BASE_URL,
                    settings.GROQ_API_KEY,
                    model,
                    system_prompt,
                    user_prompt,
                    messages=messages,
                    max_tokens=max_tokens,
                    temperature=temperature,
                ):
                    yielded_any = True
                    yield chunk
                if yielded_any:
                    _LAST_STATUS["provider"] = "groq"
                    _LAST_STATUS["model"] = model
                    _LAST_STATUS["error"] = None
                    return
            except Exception as exc:  # noqa: BLE001
                logger.warning("[MARGITO LLM] Groq streaming (%s) failed: %s", model, exc)
                if yielded_any:
                    return

    if (settings.GEMINI_API_KEY or "").strip():
        for model in _model_candidates(settings.GEMINI_MODEL, settings.GEMINI_FALLBACK_MODELS):
            try:
                text = await _call_gemini_native(
                    settings.GEMINI_API_KEY,
                    model,
                    system_prompt,
                    user_prompt,
                    messages=messages,
                    max_tokens=max_tokens,
                    temperature=temperature,
                )
                if text:
                    _LAST_STATUS["provider"] = "gemini"
                    _LAST_STATUS["model"] = model
                    _LAST_STATUS["error"] = None
                    yield text
                    return
            except Exception as exc:  # noqa: BLE001
                logger.warning("[MARGITO LLM] Gemini fallback (%s) failed: %s", model, exc)
