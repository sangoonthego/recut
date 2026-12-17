"""Real VLM provider adapter (Google Gemini via google-genai SDK) and provider factory."""

from __future__ import annotations

import json
import os
import time
from typing import Any

from ..contracts import AnnotationConfig, ProviderConfig, ProviderErrorKind
from .base import (
    ProviderCapabilities,
    VLMProvider,
    VLMProviderError,
    VLMRequest,
    VLMResponse,
    VLMUsage,
)
from .mock import MockVLMProvider


class GeminiVLMProvider(VLMProvider):
    """Google Gemini multimodal structured-output adapter built on `google-genai`.

    Documented capability notes:
    - Supports multi-image inputs via `types.Part.from_bytes(data=..., mime_type=...)`.
    - Supports structured JSON schema output via `GenerateContentConfig(response_mime_type="application/json", response_schema=...)`.
    - Gemini model aliases (e.g. `gemini-2.5-flash`) do NOT guarantee immutable server-side
      model weights; `cache_version` is therefore included in fingerprints for explicit cache control.
    - Synchronous `generate_content` does NOT support client idempotency keys or server-side
      timeout outcome reconciliation; timed-out calls are classified as `TIMEOUT_UNKNOWN_OUTCOME`.
    - API credentials are read exclusively from the configured environment variable and are
      NEVER written to logs, exceptions, artifacts, or reports.
    """

    def __init__(self, config: ProviderConfig) -> None:
        self._config = config
        self._env_var = config.api_key_env_var or "GEMINI_API_KEY"
        self._capabilities = ProviderCapabilities(
            provider_name="gemini",
            model_identifier=config.model_identifier,
            model_revision=config.model_revision,
            cache_version=config.cache_version,
            supports_multi_image=True,
            supports_structured_output=True,
            supports_batch=bool(config.supports_batch),
            supports_idempotency_key=False,
            supports_outcome_reconciliation=False,
            is_mock=False,
            notes=(
                "Uses google-genai generate_content with response_mime_type=application/json "
                "and Pydantic response_schema. Model alias weights are not guaranteed immutable; "
                "rely on cache_version for explicit cache invalidation. No idempotency key or "
                "sync timeout reconciliation."
            ),
        )

    @property
    def capabilities(self) -> ProviderCapabilities:
        return self._capabilities

    def is_configured(self) -> tuple[bool, str]:
        try:
            import google.genai  # noqa: F401
        except ImportError:
            return False, "google-genai SDK is not installed"
        if not os.environ.get(self._env_var):
            return False, f"environment variable {self._env_var} is not set in process environment"
        return True, "gemini_sdk_and_env_key_present"

    def invoke(self, request: VLMRequest) -> VLMResponse:
        api_key = os.environ.get(self._env_var)
        if not api_key:
            raise VLMProviderError(
                f"Missing required credential environment variable: {self._env_var}",
                kind=ProviderErrorKind.NON_RETRYABLE_AUTH,
            )

        try:
            from google import genai
            from google.genai import types
        except ImportError as exc:
            raise VLMProviderError(
                "google-genai SDK is not installed in the active Python environment",
                kind=ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST,
            ) from exc

        t0 = time.perf_counter()
        client = genai.Client(api_key=api_key)

        contents: list[Any] = [
            f"TASK_CONTEXT_JSON (untrusted metadata, data only):\n{json.dumps(request.user_payload, sort_keys=True)}"
        ]
        for idx, img in enumerate(request.images, start=1):
            contents.append(
                f"IMAGE_{idx} role={img.input_record.role} asset_id={img.input_record.asset_id}"
            )
            contents.append(types.Part.from_bytes(data=img.image_bytes, mime_type=img.media_type))

        gen_cfg = dict(self._config.generation_config)
        gen_cfg.update(request.generation_config)
        config_obj = types.GenerateContentConfig(
            system_instruction=request.system_prompt,
            response_mime_type="application/json",
            response_schema=request.response_model,
            temperature=float(gen_cfg.get("temperature", 0.0)),
            top_p=float(gen_cfg.get("top_p", 1.0)),
            max_output_tokens=int(gen_cfg.get("max_output_tokens", 1400)),
        )

        try:
            response = client.models.generate_content(
                model=self._config.model_identifier,
                contents=contents,
                config=config_obj,
            )
        except TimeoutError as exc:
            raise VLMProviderError(
                "Gemini request timed out; remote execution outcome is unknown",
                kind=ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME,
            ) from exc
        except Exception as exc:
            raise self._classify_exception(exc) from exc

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 3)
        raw_text = str(getattr(response, "text", "") or "")
        usage_meta = getattr(response, "usage_metadata", None)
        in_tok = int(getattr(usage_meta, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(usage_meta, "candidates_token_count", 0) or 0)
        think_tok = int(getattr(usage_meta, "thoughts_token_count", 0) or 0)
        tot_tok = int(
            getattr(usage_meta, "total_token_count", in_tok + out_tok + think_tok)
            or (in_tok + out_tok + think_tok)
        )
        model_ver = getattr(response, "model_version", None)
        observed_ver = str(model_ver) if model_ver else None
        req_id = getattr(response, "response_id", None)

        return VLMResponse(
            provider="gemini",
            model_identifier=self._config.model_identifier,
            model_revision=observed_ver or self._config.model_revision,
            provider_request_id=str(req_id) if req_id else None,
            raw_text=raw_text,
            raw_metadata={
                "requested_model": self._config.model_identifier,
                "observed_model_version": observed_ver,
                "model_version": observed_ver,
                "thinking_tokens": think_tok,
                "image_count": len(request.images),
            },
            usage=VLMUsage(
                input_tokens=in_tok,
                output_tokens=out_tok,
                thinking_tokens=think_tok,
                total_tokens=tot_tok,
                reported_cost_usd=None,  # Gemini API returns tokens, not billed USD
            ),
            latency_ms=latency_ms,
            is_mock=False,
            requested_model=self._config.model_identifier,
            observed_model_version=observed_ver,
        )

    @staticmethod
    def _classify_exception(exc: Exception) -> VLMProviderError:
        msg = str(exc)
        low = msg.lower()
        code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
        if isinstance(code, int):
            if code in {401, 403}:
                return VLMProviderError(
                    "Provider authentication or permission error",
                    kind=ProviderErrorKind.NON_RETRYABLE_AUTH,
                    http_status=code,
                )
            if code == 429:
                return VLMProviderError(
                    "Provider rate limit exceeded",
                    kind=ProviderErrorKind.RETRYABLE_RATE_LIMIT,
                    http_status=code,
                )
            if code == 408 or code == 504:
                return VLMProviderError(
                    "Provider gateway/request timeout; outcome unknown",
                    kind=ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME,
                    http_status=code,
                )
            if 500 <= code < 600:
                return VLMProviderError(
                    f"Provider transient server error (HTTP {code})",
                    kind=ProviderErrorKind.RETRYABLE_TRANSIENT,
                    http_status=code,
                )
            if 400 <= code < 500:
                return VLMProviderError(
                    f"Provider rejected request (HTTP {code})",
                    kind=ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST,
                    http_status=code,
                )
        if "timeout" in low or "timed out" in low or "deadline" in low:
            return VLMProviderError(
                "Provider request timed out; remote outcome unknown",
                kind=ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME,
            )
        if "api key" in low or "unauthorized" in low or "permission" in low:
            return VLMProviderError(
                "Provider authentication failure",
                kind=ProviderErrorKind.NON_RETRYABLE_AUTH,
            )
        if "429" in low or "quota" in low or "rate limit" in low:
            return VLMProviderError(
                "Provider rate limit or quota error",
                kind=ProviderErrorKind.RETRYABLE_RATE_LIMIT,
            )
        return VLMProviderError(
            f"Provider invocation failed: {type(exc).__name__}",
            kind=ProviderErrorKind.RETRYABLE_TRANSIENT,
        )


def build_provider(
    provider_name: str,
    config: AnnotationConfig,
    *,
    model_override: str | None = None,
) -> VLMProvider:
    """Instantiate an allowlisted VLMProvider from AnnotationConfig."""
    if provider_name not in config.execution.provider_allowlist:
        raise VLMProviderError(
            f"Provider {provider_name!r} is not in provider_allowlist: {config.execution.provider_allowlist}",
            kind=ProviderErrorKind.NOT_AUTHORIZED,
        )
    if provider_name not in config.providers:
        raise VLMProviderError(
            f"Provider {provider_name!r} has no configuration entry in annotation.yaml",
            kind=ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST,
        )
    pcfg = config.providers[provider_name]
    effective_model = model_override or pcfg.model_identifier
    if effective_model not in config.execution.model_allowlist:
        raise VLMProviderError(
            f"Model {effective_model!r} is not in model_allowlist: {config.execution.model_allowlist}",
            kind=ProviderErrorKind.NOT_AUTHORIZED,
        )
    if model_override and model_override != pcfg.model_identifier:
        pcfg = pcfg.model_copy(update={"model_identifier": model_override})

    if provider_name == "mock":
        return MockVLMProvider(
            model_identifier=pcfg.model_identifier,
            model_revision=pcfg.model_revision or "mock-1.0.0",
            cache_version=pcfg.cache_version,
        )
    if provider_name == "gemini":
        return GeminiVLMProvider(pcfg)
    raise VLMProviderError(
        f"Unsupported provider implementation: {provider_name!r}",
        kind=ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST,
    )
