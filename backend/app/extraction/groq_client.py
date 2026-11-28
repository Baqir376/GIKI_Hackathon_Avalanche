"""Minimal Groq (OpenAI-compatible) client: strict JSON-schema output, backoff, and a per-model circuit breaker.

Free-tier reality (measured): ~8K tokens/minute and 200K tokens/day *per model*. Per-minute limits are retried with
exponential backoff. When a model's daily cap (or any long retry-after) is hit, the client fails fast and blocks that
model until Groq says it is available again, so callers fall back immediately instead of stalling a live demo.
"""
from __future__ import annotations

import json
import threading
import time

import httpx

from app.config import get_settings

LONG_WAIT_S = 60  # anything longer than this is not worth waiting for inside a user request
_blocked_until: dict[str, float] = {}
_lock = threading.Lock()


class GroqError(RuntimeError):
    def __init__(self, message: str, *, model: str | None = None, retry_in_s: float | None = None):
        super().__init__(message)
        self.model = model
        self.retry_in_s = retry_in_s


def model_status() -> dict[str, float]:
    """model -> seconds until available (only blocked models)."""
    now = time.time()
    return {m: round(t - now) for m, t in _blocked_until.items() if t > now}


def chat_json(*, model: str, system: str, user_content: list[dict] | str, schema: dict, schema_name: str,
              temperature: float = 0.0, max_retries: int = 6, timeout: float = 60.0) -> tuple[dict, dict]:
    """Returns (parsed_json, meta). Uses response_format json_schema strict=true (constrained decoding)."""
    s = get_settings()
    if not s.groq_api_key:
        raise GroqError("GROQ_API_KEY not set", model=model)
    wait = _blocked_until.get(model, 0) - time.time()
    if wait > 0:
        raise GroqError(f"{model} rate-limited (daily cap); available again in {wait:.0f}s", model=model, retry_in_s=wait)

    body = {
        "model": model,
        "temperature": temperature,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user_content}],
        "response_format": {"type": "json_schema", "json_schema": {"name": schema_name, "strict": True, "schema": schema}},
    }
    headers = {"Authorization": f"Bearer {s.groq_api_key}"}
    delay = 2.0
    last: Exception | None = None
    for attempt in range(max_retries):
        t0 = time.monotonic()
        try:
            r = httpx.post(f"{s.groq_base_url}/chat/completions", json=body, headers=headers, timeout=timeout)
        except httpx.HTTPError as exc:
            last = exc
            time.sleep(delay)
            delay = min(delay * 2, 30)
            continue
        if r.status_code == 429 or r.status_code >= 500:
            retry_after = float(r.headers.get("retry-after", 0) or 0)
            daily = "per day" in r.text or "TPD" in r.text or "RPD" in r.text
            if daily or retry_after > LONG_WAIT_S:
                with _lock:
                    _blocked_until[model] = time.time() + max(retry_after, LONG_WAIT_S)
                raise GroqError(f"{model}: {'daily' if daily else 'long'} rate limit; retry in {retry_after:.0f}s",
                                model=model, retry_in_s=retry_after)
            # Per-minute window: Groq's retry-after can be ~0.1s even when the window is exhausted, so never wait
            # less than our own exponential backoff (2, 4, 8, 16, 30s).
            last = GroqError(f"{r.status_code}: {r.text[:200]}", model=model)
            time.sleep(min(max(retry_after, delay), 30))
            delay = min(delay * 2, 30)
            continue
        if r.status_code == 400 and "json_validate_failed" in r.text and attempt == 0:
            # Model produced schema-invalid JSON (seen with gpt-oss on nested arrays): one retry, slightly warmer.
            last = GroqError(f"schema validation failed: {r.text[:200]}", model=model)
            body["temperature"] = 0.3
            continue
        if r.status_code != 200:
            raise GroqError(f"{r.status_code}: {r.text[:500]}", model=model)
        data = r.json()
        content = data["choices"][0]["message"]["content"]
        meta = {"model": data.get("model", model), "usage": data.get("usage", {}),
                "latency_ms": int((time.monotonic() - t0) * 1000), "attempts": attempt + 1}
        return json.loads(content), meta
    raise GroqError(f"Groq request failed after {max_retries} attempts: {last}", model=model)
