"""Provider-independent multimodal VLM abstraction and API image input preparation."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import io
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps
from pydantic import BaseModel

from ...core.hashing import hash_bytes_sha256
from ..contracts import (
    ImageInputPolicyConfig,
    ProviderErrorKind,
    SubmittedImageInput,
)


@dataclass(frozen=True)
class ProviderCapabilities:
    """Explicit documented capability declaration for a VLM provider."""

    provider_name: str
    model_identifier: str
    model_revision: str | None
    cache_version: str
    supports_multi_image: bool
    supports_structured_output: bool
    supports_batch: bool
    supports_idempotency_key: bool
    supports_outcome_reconciliation: bool = False
    is_mock: bool = False
    notes: str = ""


@dataclass(frozen=True)
class VLMImagePayload:
    """Prepared image bytes and provenance metadata submitted to a VLM provider."""

    input_record: SubmittedImageInput
    image_bytes: bytes
    media_type: str


@dataclass(frozen=True)
class VLMRequest:
    """Provider-independent structured multimodal request."""

    request_id: str
    request_fingerprint: str
    task_kind: str  # "product" | "image" | "pair" | "joint_pair"
    system_prompt: str
    user_payload: dict[str, Any]
    images: tuple[VLMImagePayload, ...]
    response_model: type[BaseModel]
    generation_config: dict[str, Any] = field(default_factory=dict)
    timeout_seconds: float = 45.0


@dataclass(frozen=True)
class VLMUsage:
    input_tokens: int = 0
    output_tokens: int = 0
    thinking_tokens: int = 0
    total_tokens: int = 0
    reported_cost_usd: float | None = None


@dataclass(frozen=True)
class VLMResponse:
    """Raw and parsed structured response returned by a VLM provider."""

    provider: str
    model_identifier: str
    model_revision: str | None
    provider_request_id: str | None
    raw_text: str
    raw_metadata: dict[str, Any]
    usage: VLMUsage
    latency_ms: float
    is_mock: bool = False
    requested_model: str | None = None
    observed_model_version: str | None = None


class VLMProviderError(RuntimeError):
    """Classified provider error with explicit retryability and unknown-outcome semantics."""

    def __init__(
        self,
        message: str,
        *,
        kind: ProviderErrorKind,
        provider_request_id: str | None = None,
        http_status: int | None = None,
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.provider_request_id = provider_request_id
        self.http_status = http_status

    @property
    def is_retryable(self) -> bool:
        return self.kind in {
            ProviderErrorKind.RETRYABLE_RATE_LIMIT,
            ProviderErrorKind.RETRYABLE_TRANSIENT,
        }

    @property
    def has_unknown_outcome(self) -> bool:
        return self.kind == ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME


class VLMProvider(ABC):
    """Abstract provider-independent multimodal structured-output interface."""

    @property
    @abstractmethod
    def capabilities(self) -> ProviderCapabilities:
        """Return explicit provider capabilities and limitations."""

    @abstractmethod
    def is_configured(self) -> tuple[bool, str]:
        """Return (configured, reason) without ever logging or returning secret values."""

    @abstractmethod
    def invoke(self, request: VLMRequest) -> VLMResponse:
        """Execute a single multimodal structured request."""

    def reconcile_unknown_outcome(
        self, *, request_id: str, provider_request_id: str | None
    ) -> VLMResponse | None:
        """Optionally reconcile a previously timed-out request if provider supports it."""
        return None


def prepare_api_image_input(
    *,
    asset_id: str,
    role: str,
    original_content_sha256: str,
    source_abs_path: Path,
    source_rel_path: str,
    policy: ImageInputPolicyConfig,
    escalate_full_res: bool = False,
) -> VLMImagePayload:
    """Prepare aspect-preserving API image bytes without ever mutating Bronze/Silver files.

    If max_long_edge is set and the image exceeds it (and escalate_full_res is False),
    creates an in-memory aspect-preserving derivative and records both original and
    submitted dimensions and SHA-256 digests.
    """
    if not source_abs_path.is_file():
        raise FileNotFoundError(f"Annotation input image not found: {source_abs_path}")

    raw_bytes = source_abs_path.read_bytes()
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        orig_w, orig_h = img.size
        long_edge = max(orig_w, orig_h)
        needs_resize = (
            not escalate_full_res
            and policy.max_long_edge is not None
            and long_edge > policy.max_long_edge
        )
        if needs_resize:
            scale = float(policy.max_long_edge) / float(long_edge)
            new_w = max(1, int(round(orig_w * scale)))
            new_h = max(1, int(round(orig_h * scale)))
            resized = img.resize((new_w, new_h), Image.Resampling.LANCZOS)
            if policy.output_format.upper() == "JPEG":
                if resized.mode != "RGB":
                    bg = Image.new("RGB", resized.size, (255, 255, 255))
                    if resized.mode in {"RGBA", "LA"}:
                        bg.paste(resized, mask=resized.split()[-1])
                    else:
                        bg.paste(resized.convert("RGB"))
                    resized = bg
                buf = io.BytesIO()
                resized.save(buf, format="JPEG", quality=int(policy.jpeg_quality), optimize=True)
                out_bytes = buf.getvalue()
                media_type = "image/jpeg"
            else:
                buf = io.BytesIO()
                resized.save(buf, format="PNG")
                out_bytes = buf.getvalue()
                media_type = "image/png"
            sub_w, sub_h = new_w, new_h
            profile_tag = f"{policy.profile_name}@{policy.profile_version}"
        else:
            out_bytes = raw_bytes
            sub_w, sub_h = orig_w, orig_h
            fmt = (img.format or "PNG").upper()
            media_type = {
                "JPEG": "image/jpeg",
                "JPG": "image/jpeg",
                "PNG": "image/png",
                "WEBP": "image/webp",
            }.get(fmt, "image/png")
            profile_tag = (
                f"{policy.profile_name}@{policy.profile_version}:full_res"
                if escalate_full_res
                else f"{policy.profile_name}@{policy.profile_version}:passthrough"
            )

    submitted_sha = hash_bytes_sha256(out_bytes)
    record = SubmittedImageInput(
        asset_id=asset_id,
        role=role,
        original_content_sha256=original_content_sha256,
        submitted_content_sha256=submitted_sha,
        original_width=orig_w,
        original_height=orig_h,
        submitted_width=sub_w,
        submitted_height=sub_h,
        api_image_profile=profile_tag,
        media_type=media_type,
        source_path=source_rel_path,
        escalated_full_res=escalate_full_res,
    )
    return VLMImagePayload(input_record=record, image_bytes=out_bytes, media_type=media_type)
