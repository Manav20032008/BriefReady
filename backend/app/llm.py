"""Gemini client (REST, stdlib only) with structured JSON output."""
from __future__ import annotations

import json
import re
import socket
import urllib.error
import urllib.request
from typing import Any, Protocol

from .prompts import RESPONSE_SCHEMA, SYSTEM_PROMPT

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


class LLMError(Exception):
    """Transport / provider failure. ``kind`` is used for fallback_reason telemetry."""

    def __init__(self, kind: str, message: str = ""):
        super().__init__(message or kind)
        self.kind = kind


class LLMClient(Protocol):
    def generate(self, user_prompt: str) -> Any: ...


class GeminiClient:
    def __init__(self, api_key: str, model: str, timeout: int = 15):
        self.api_key, self.model, self.timeout = api_key, model, timeout

    def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: dict[str, Any] | None = None,
        max_tokens: int = 2048,
    ) -> Any:
        gen_cfg: dict[str, Any] = {
            "temperature": 0,
            "responseMimeType": "application/json",
            "maxOutputTokens": max_tokens,
        }
        if response_schema is not None:
            gen_cfg["responseSchema"] = response_schema
        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }
        req = urllib.request.Request(
            ENDPOINT.format(model=self.model),
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "x-goog-api-key": self.api_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            kind = "rate_limited" if e.code == 429 else f"http_{e.code}"
            raise LLMError(kind, f"Gemini returned HTTP {e.code}") from None
        except (socket.timeout, TimeoutError):
            raise LLMError("timeout", "Gemini request timed out") from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, (socket.timeout, TimeoutError)):
                raise LLMError("timeout", "Gemini request timed out") from None
            raise LLMError("network", "Could not reach Gemini") from None
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise LLMError("bad_response", "Gemini returned non-JSON") from None
        return parse_candidate(payload)

    def generate(self, user_prompt: str) -> Any:
        return self.generate_structured(SYSTEM_PROMPT, user_prompt, RESPONSE_SCHEMA, max_tokens=2048)


def parse_candidate(payload: dict[str, Any]) -> Any:
    """Pull the JSON object out of a generateContent response."""
    if payload.get("promptFeedback", {}).get("blockReason"):
        raise LLMError("blocked", "Prompt blocked by provider safety filter")
    try:
        cand = payload["candidates"][0]
        text = "".join(p.get("text", "") for p in cand["content"]["parts"])
    except (KeyError, IndexError, TypeError):
        raise LLMError("empty", "No candidate text in provider response") from None
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        raise LLMError("bad_json", "Model output was not valid JSON") from None
