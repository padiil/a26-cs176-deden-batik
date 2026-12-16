"""Minimal Gemini REST client (generateContent with JSON output).

Plain httpx instead of the google-genai SDK keeps the Vercel bundle small. Every failure is
raised as GeminiError with the contract's fallback_reason, so the caller can fall back to the
template; nothing here may turn into a 5xx.
"""

import json
import logging
from typing import Any

import httpx

from app.schemas import FallbackReason

logger = logging.getLogger(__name__)

API_BASE = "https://generativelanguage.googleapis.com/v1beta"

RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "summary": {"type": "STRING"},
        "recommendations": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["summary", "recommendations"],
    "propertyOrdering": ["summary", "recommendations"],
}


def thinking_config(value: str) -> dict[str, Any]:
    """'0' / '-1' / '512' -> thinkingBudget; 'low' / 'minimal' / 'high' -> thinkingLevel."""
    try:
        return {"thinkingBudget": int(value)}
    except ValueError:
        return {"thinkingLevel": value.lower()}


def get_transport() -> httpx.BaseTransport | None:
    """FastAPI dependency; tests override it with httpx.MockTransport. None = real network."""
    return None


class GeminiError(Exception):
    def __init__(self, reason: FallbackReason, detail: str) -> None:
        super().__init__(detail)
        self.reason: FallbackReason = reason
        self.detail = detail


def generate_json(
    *,
    api_key: str,
    model: str,
    system_instruction: str,
    contents: list[dict[str, Any]],
    timeout_seconds: float,
    thinking: str = "",
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Call generateContent and return the parsed JSON object the model produced."""
    body = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": RESPONSE_SCHEMA,
            "temperature": 0.3,
            # Thinking tokens count toward this limit; the JSON answer itself is ~300 tokens.
            "maxOutputTokens": 4096,
        },
    }
    if thinking := thinking.strip():
        body["generationConfig"]["thinkingConfig"] = thinking_config(thinking)
    # Read timeout is the contract's Gemini timeout; connecting gets a short budget of its own.
    timeout = httpx.Timeout(timeout_seconds, connect=min(3.0, timeout_seconds))
    try:
        with httpx.Client(timeout=timeout, transport=transport) as client:
            res = client.post(
                f"{API_BASE}/models/{model}:generateContent",
                headers={"x-goog-api-key": api_key},
                json=body,
            )
    except httpx.TimeoutException as exc:
        raise GeminiError("GEMINI_TIMEOUT", f"timeout after {timeout_seconds}s") from exc
    except httpx.HTTPError as exc:
        raise GeminiError("GEMINI_ERROR", f"request failed: {type(exc).__name__}") from exc

    if res.status_code == 429:
        raise GeminiError("GEMINI_QUOTA_EXCEEDED", "HTTP 429")
    if res.status_code != 200:
        raise GeminiError("GEMINI_ERROR", f"HTTP {res.status_code}: {res.text[:200]}")

    try:
        payload = res.json()
        candidate = payload["candidates"][0]
        parts = candidate["content"]["parts"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        # No candidate usually means the prompt was blocked (promptFeedback.blockReason).
        raise GeminiError("GEMINI_ERROR", "response has no candidate") from exc

    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict) and not p.get("thought"))
    try:
        data = json.loads(text)
    except ValueError as exc:
        finish = candidate.get("finishReason")
        raise GeminiError("GEMINI_OUTPUT_REJECTED", f"output is not JSON (finishReason={finish})") from exc
    if not isinstance(data, dict):
        raise GeminiError("GEMINI_OUTPUT_REJECTED", "output is not a JSON object")
    return data
