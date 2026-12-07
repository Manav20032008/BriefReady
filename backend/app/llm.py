"""Groq chat-completions client (OpenAI-compatible REST, stdlib only) with JSON output."""
from __future__ import annotations

import json
import re
import socket
import urllib.error
import urllib.request
from typing import Any, Protocol

from .prompts import RESPONSE_SCHEMA, SYSTEM_PROMPT

ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
USER_AGENT = "BriefReady/1.0"


class LLMError(Exception):
    """Transport / provider failure. ``kind`` is used for fallback_reason telemetry."""

    def __init__(self, kind: str, message: str = ""):
        super().__init__(message or kind)
        self.kind = kind


class LLMClient(Protocol):
    def generate(self, user_prompt: str) -> Any: ...

    def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: dict[str, Any] | None = None,
        max_tokens: int = 2048,
    ) -> Any: ...


def parse_model_json(text: str) -> Any:
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        raise LLMError("bad_json", "Model output was not valid JSON") from None


def parse_candidate(payload: dict[str, Any]) -> Any:
    """Pull JSON out of a legacy Gemini generateContent payload (kept for tests)."""
    if payload.get("promptFeedback", {}).get("blockReason"):
        raise LLMError("blocked", "Prompt blocked by provider safety filter")
    try:
        cand = payload["candidates"][0]
        text = "".join(p.get("text", "") for p in cand["content"]["parts"])
    except (KeyError, IndexError, TypeError):
        raise LLMError("empty", "No candidate text in provider response") from None
    return parse_model_json(text)


def parse_groq_response(payload: dict[str, Any]) -> Any:
    """Pull the JSON object out of a Groq chat-completions response."""
    if payload.get("error"):
        message = payload["error"].get("message") if isinstance(payload["error"], dict) else str(payload["error"])
        raise LLMError("bad_response", message or "Groq returned an error")
    try:
        text = payload["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise LLMError("empty", "No message text in Groq response") from None
    if not isinstance(text, str) or not text.strip():
        raise LLMError("empty", "Groq returned an empty message")
    return parse_model_json(text)


def _extract_http_error_detail(err: urllib.error.HTTPError) -> str:
    try:
        raw = err.read().decode("utf-8", errors="replace")
        data = json.loads(raw)
        if isinstance(data, dict) and isinstance(data.get("error"), dict):
            msg = data["error"].get("message")
            if isinstance(msg, str) and msg.strip():
                return msg.strip()
    except Exception:
        pass
    return f"Groq returned HTTP {err.code}"


class GroqClient:
    def __init__(self, api_key: str, model: str, timeout: int = 15):
        self.api_key, self.model, self.timeout = api_key, model, timeout

    def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: dict[str, Any] | None = None,
        max_tokens: int = 2048,
    ) -> Any:
        system = system_prompt
        if response_schema is not None:
            system += (
                "\n\nReturn one JSON object only, with no markdown. "
                "Match this JSON schema:\n"
                + json.dumps(response_schema, ensure_ascii=False)
            )
        body = {
            "model": self.model,
            "temperature": 0,
            "max_tokens": max_tokens,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user_prompt},
            ],
        }
        req = urllib.request.Request(
            ENDPOINT,
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
                "User-Agent": USER_AGENT,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            kind = "rate_limited" if e.code == 429 else f"http_{e.code}"
            raise LLMError(kind, _extract_http_error_detail(e)) from None
        except (socket.timeout, TimeoutError):
            raise LLMError("timeout", "Groq request timed out") from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, (socket.timeout, TimeoutError)):
                raise LLMError("timeout", "Groq request timed out") from None
            raise LLMError("network", "Could not reach Groq") from None
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise LLMError("bad_response", "Groq returned non-JSON") from None
        return parse_groq_response(payload)

    def generate(self, user_prompt: str) -> Any:
        return self.generate_structured(SYSTEM_PROMPT, user_prompt, RESPONSE_SCHEMA, max_tokens=2048)

    