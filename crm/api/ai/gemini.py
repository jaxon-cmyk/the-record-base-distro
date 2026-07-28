from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Mapping
from urllib.parse import quote

import httpx


@dataclass(frozen=True)
class GeminiUsage:
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0


class GeminiAPIError(RuntimeError):
    def __init__(self, code: str, *, retryable: bool, status_code: int | None = None):
        super().__init__(code)
        self.code = code
        self.retryable = retryable
        self.status_code = status_code


@dataclass(frozen=True)
class GeminiSalesAgent:
    api_key: str = field(repr=False)
    model: str = "gemini-3.6-flash"
    timeout_seconds: float = 30.0
    max_output_tokens: int = 4_096
    http_client: httpx.AsyncClient | None = field(default=None, repr=False, compare=False)

    def __post_init__(self) -> None:
        if not self.api_key.strip():
            raise ValueError("Gemini API key is required")
        if not self.model.strip() or len(self.model) > 100:
            raise ValueError("Gemini model is invalid")
        if self.timeout_seconds <= 0:
            raise ValueError("Gemini timeout must be positive")
        if (
            isinstance(self.max_output_tokens, bool)
            or self.max_output_tokens < 1
            or self.max_output_tokens > 32_768
        ):
            raise ValueError("Gemini output token limit is invalid")

    @property
    def endpoint(self) -> str:
        model = quote(self.model, safe="-._")
        return f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    async def _post(self, payload: Mapping[str, Any]) -> httpx.Response:
        kwargs = {
            "headers": {
                "x-goog-api-key": self.api_key,
                "Content-Type": "application/json",
                "User-Agent": "standalone-crm/0.1",
            },
            "json": payload,
            "timeout": self.timeout_seconds,
        }
        if self.http_client is not None:
            return await self.http_client.post(self.endpoint, **kwargs)
        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            return await client.post(self.endpoint, **kwargs)

    async def generate(
        self,
        *,
        system_instruction: str,
        input_text: str,
        response_schema: Mapping[str, Any],
    ) -> tuple[dict[str, Any], GeminiUsage]:
        payload = {
            "systemInstruction": {"parts": [{"text": system_instruction}]},
            "contents": [{"role": "user", "parts": [{"text": input_text}]}],
            "generationConfig": {
                # Bound provider spend and response size even if a model or
                # schema default changes upstream.
                "maxOutputTokens": self.max_output_tokens,
                "responseFormat": {
                    "text": {
                        "mimeType": "application/json",
                        "schema": response_schema,
                    }
                }
            },
            "safetySettings": [
                {"category": category, "threshold": "BLOCK_MEDIUM_AND_ABOVE"}
                for category in (
                    "HARM_CATEGORY_HARASSMENT",
                    "HARM_CATEGORY_HATE_SPEECH",
                    "HARM_CATEGORY_SEXUALLY_EXPLICIT",
                    "HARM_CATEGORY_DANGEROUS_CONTENT",
                )
            ],
        }
        try:
            response = await self._post(payload)
        except httpx.TimeoutException:
            raise GeminiAPIError("timeout", retryable=True) from None
        except httpx.HTTPError:
            raise GeminiAPIError("network_error", retryable=True) from None

        if response.status_code == 429:
            raise GeminiAPIError("rate_limited", retryable=True, status_code=429)
        if response.status_code in {401, 403}:
            raise GeminiAPIError(
                "authentication_failed", retryable=False, status_code=response.status_code
            )
        if response.status_code >= 500:
            raise GeminiAPIError(
                "provider_unavailable", retryable=True, status_code=response.status_code
            )
        if not 200 <= response.status_code < 300:
            raise GeminiAPIError(
                "invalid_request", retryable=False, status_code=response.status_code
            )

        try:
            body = response.json()
            candidates = body.get("candidates") or []
            parts = candidates[0]["content"]["parts"]
            text = "".join(
                part.get("text", "") for part in parts if isinstance(part, dict)
            ).strip()
            if not text:
                finish_reason = str(candidates[0].get("finishReason") or "").lower()
                code = "safety_blocked" if finish_reason == "safety" else "empty_response"
                raise GeminiAPIError(code, retryable=False)
            import json

            output = json.loads(text)
            if not isinstance(output, dict):
                raise ValueError("Gemini output is not an object")
            usage = body.get("usageMetadata") or {}
            return output, GeminiUsage(
                input_tokens=int(usage.get("promptTokenCount") or 0),
                output_tokens=int(usage.get("candidatesTokenCount") or 0),
                total_tokens=int(usage.get("totalTokenCount") or 0),
            )
        except GeminiAPIError:
            raise
        except (KeyError, IndexError, TypeError, ValueError):
            raise GeminiAPIError("invalid_response", retryable=False) from None
