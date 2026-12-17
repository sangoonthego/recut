"""Persistent VLM request ledger, cost estimation, and strict budget enforcement."""

from __future__ import annotations

from datetime import datetime, timezone
import time
from typing import Any, Sequence, TypeVar

from pydantic import BaseModel

from ..core.cache import ArtifactCache, atomic_write_json
from ..core.hashing import hash_bytes_sha256
from ..core.registry import ProcessingRegistry
from .contracts import (
    AnnotationConfig,
    AnnotationStrategy,
    BudgetConfig,
    BudgetEstimate,
    ProviderConfig,
    ProviderErrorKind,
    RequestLedgerStatus,
)
from .providers.base import VLMProvider, VLMProviderError, VLMRequest, VLMResponse
from .validator import AnnotationValidationError, parse_and_validate_response

TModel = TypeVar("TModel", bound=BaseModel)


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def estimate_single_request_cost(
    *,
    pricing_input_per_1m: float,
    pricing_output_per_1m: float,
    input_tokens: int,
    output_tokens: int,
) -> float:
    return round(
        (max(0, input_tokens) / 1_000_000.0) * pricing_input_per_1m
        + (max(0, output_tokens) / 1_000_000.0) * pricing_output_per_1m,
        6,
    )


def build_budget_estimate(
    *,
    strategy: AnnotationStrategy,
    provider_name: str,
    provider_cfg: ProviderConfig,
    total_pairs: int,
    total_skus: int,
    total_unique_assets: int,
    planned_request_specs: Sequence[dict[str, Any]],
    cached_request_count: int,
    reserve_safety_multiplier: float = 1.15,
) -> BudgetEstimate:
    """Estimate request counts, tokens, and USD cost from documented pricing config."""
    pricing = provider_cfg.pricing
    new_specs = [s for s in planned_request_specs if not s.get("cached", False)]
    est_images = sum(int(s.get("image_count", 1)) for s in new_specs)
    est_in_tokens = sum(
        pricing.avg_prompt_text_tokens + pricing.tokens_per_image_estimate * int(s.get("image_count", 1))
        for s in new_specs
    )
    est_out_tokens = len(new_specs) * pricing.avg_output_tokens
    est_cost = estimate_single_request_cost(
        pricing_input_per_1m=pricing.input_per_1m_tokens_usd,
        pricing_output_per_1m=pricing.output_per_1m_tokens_usd,
        input_tokens=est_in_tokens,
        output_tokens=est_out_tokens,
    )
    reserved = round(est_cost * reserve_safety_multiplier, 6)
    return BudgetEstimate(
        strategy=strategy,
        provider=provider_name,
        model_identifier=provider_cfg.model_identifier,
        model_revision=provider_cfg.model_revision,
        cache_version=provider_cfg.cache_version,
        total_pairs=total_pairs,
        total_skus=total_skus,
        total_unique_assets=total_unique_assets,
        planned_requests=len(planned_request_specs),
        cached_requests=cached_request_count,
        new_requests_required=len(new_specs),
        estimated_input_images=est_images,
        estimated_input_tokens=est_in_tokens,
        estimated_output_tokens=est_out_tokens,
        estimated_cost_usd=est_cost,
        reserved_budget_usd=reserved,
        currency=pricing.currency,
        pricing_source=pricing.pricing_source,
        pricing_as_of=pricing.pricing_as_of,
        pricing_verified_live=pricing.pricing_verified_live,
        is_estimated_only=True,
    )


class BudgetEnforcer:
    """Enforces live authorization, request/token/cost caps, and in-flight spend reservations."""

    def __init__(
        self,
        *,
        budget: BudgetConfig,
        provider_cfg: ProviderConfig,
        provider_name: str,
        live_authorized: bool,
        allow_mock: bool = True,
    ) -> None:
        self.budget = budget
        self.provider_cfg = provider_cfg
        self.provider_name = provider_name
        self.live_authorized = live_authorized
        self.allow_mock = allow_mock

        self.requests_submitted = 0
        self.input_tokens_used = 0
        self.output_tokens_used = 0
        self.estimated_spend_usd = 0.0
        self.reserved_spend_usd = 0.0

    def assert_live_authorized(self) -> None:
        if self.provider_name == "mock" and self.allow_mock:
            return
        if not self.live_authorized:
            raise VLMProviderError(
                f"Paid/live execution for provider {self.provider_name!r} is disabled by default. "
                "Explicit --live flag and positive --max-cost-usd budget are required.",
                kind=ProviderErrorKind.NOT_AUTHORIZED,
            )
        if self.budget.max_cost_usd <= 0.0:
            raise VLMProviderError(
                "Live execution requires a strictly positive max_cost_usd spending cap.",
                kind=ProviderErrorKind.BUDGET_EXCEEDED,
            )

    def estimate_next_request(self, *, image_count: int) -> tuple[int, int, float]:
        p = self.provider_cfg.pricing
        est_in = p.avg_prompt_text_tokens + p.tokens_per_image_estimate * max(1, image_count)
        est_out = p.avg_output_tokens
        est_usd = estimate_single_request_cost(
            pricing_input_per_1m=p.input_per_1m_tokens_usd,
            pricing_output_per_1m=p.output_per_1m_tokens_usd,
            input_tokens=est_in,
            output_tokens=est_out,
        )
        return est_in, est_out, est_usd

    def reserve_for_request(self, *, image_count: int) -> float:
        """Reserve estimated cost & enforce all budget caps BEFORE submitting a request."""
        self.assert_live_authorized()
        est_in, est_out, est_usd = self.estimate_next_request(image_count=image_count)

        if self.requests_submitted + 1 > self.budget.max_requests:
            raise VLMProviderError(
                f"Budget max_requests ({self.budget.max_requests}) would be exceeded",
                kind=ProviderErrorKind.BUDGET_EXCEEDED,
            )
        if self.input_tokens_used + est_in > self.budget.max_input_tokens:
            raise VLMProviderError(
                f"Budget max_input_tokens ({self.budget.max_input_tokens}) would be exceeded",
                kind=ProviderErrorKind.BUDGET_EXCEEDED,
            )
        if self.output_tokens_used + est_out > self.budget.max_output_tokens:
            raise VLMProviderError(
                f"Budget max_output_tokens ({self.budget.max_output_tokens}) would be exceeded",
                kind=ProviderErrorKind.BUDGET_EXCEEDED,
            )
        # Apply USD cap whenever pricing > 0 OR live provider is active
        projected_usd = self.estimated_spend_usd + self.reserved_spend_usd + est_usd
        if self.provider_name != "mock" or self.provider_cfg.pricing.input_per_1m_tokens_usd > 0.0 or self.provider_cfg.pricing.output_per_1m_tokens_usd > 0.0:
            if projected_usd > self.budget.max_cost_usd + 1e-9:
                raise VLMProviderError(
                    f"Budget max_cost_usd (${self.budget.max_cost_usd:.4f}) would be exceeded "
                    f"(projected=${projected_usd:.4f})",
                    kind=ProviderErrorKind.BUDGET_EXCEEDED,
                )

        self.requests_submitted += 1
        self.reserved_spend_usd = round(self.reserved_spend_usd + est_usd, 6)
        return est_usd

    def settle_request(
        self,
        *,
        reserved_usd: float,
        actual_input_tokens: int,
        actual_output_tokens: int,
        actual_thinking_tokens: int = 0,
        keep_reserved_on_unknown: bool = False,
    ) -> float:
        """Settle reservation into actual estimated spend (thinking tokens billed at output rate)."""
        self.reserved_spend_usd = max(0.0, round(self.reserved_spend_usd - reserved_usd, 6))
        if keep_reserved_on_unknown:
            # Conservative: assume provider may have billed the timed-out request
            self.estimated_spend_usd = round(self.estimated_spend_usd + reserved_usd, 6)
            return reserved_usd

        p = self.provider_cfg.pricing
        billable_output = max(0, actual_output_tokens) + max(0, actual_thinking_tokens)
        actual_est = estimate_single_request_cost(
            pricing_input_per_1m=p.input_per_1m_tokens_usd,
            pricing_output_per_1m=p.output_per_1m_tokens_usd,
            input_tokens=actual_input_tokens,
            output_tokens=billable_output,
        )
        self.input_tokens_used += max(0, actual_input_tokens)
        self.output_tokens_used += billable_output
        self.estimated_spend_usd = round(self.estimated_spend_usd + actual_est, 6)
        return actual_est

    def summary(self) -> dict[str, Any]:
        return {
            "provider": self.provider_name,
            "live_authorized": self.live_authorized,
            "requests_submitted": self.requests_submitted,
            "max_requests": self.budget.max_requests,
            "input_tokens_used": self.input_tokens_used,
            "max_input_tokens": self.budget.max_input_tokens,
            "output_tokens_used": self.output_tokens_used,
            "max_output_tokens": self.budget.max_output_tokens,
            "estimated_spend_usd": self.estimated_spend_usd,
            "reserved_spend_usd": self.reserved_spend_usd,
            "max_cost_usd": self.budget.max_cost_usd,
        }


class RequestLedger:
    """Persistent SQLite-backed VLM request lifecycle tracker."""

    def __init__(self, registry: ProcessingRegistry) -> None:
        self.registry = registry

    def get_existing(
        self, *, request_fingerprint: str, provider: str, model_identifier: str
    ) -> dict[str, Any] | None:
        return self.registry.get_annotation_request_by_fingerprint(
            request_fingerprint=request_fingerprint,
            provider=provider,
            model_identifier=model_identifier,
        )

    def check_unknown_outcome_guard(
        self,
        *,
        request_fingerprint: str,
        provider: str,
        model_identifier: str,
        allow_retry_unknown: bool = False,
    ) -> dict[str, Any] | None:
        """Prevent blind automatic resubmission of UNKNOWN_OUTCOME requests."""
        existing = self.get_existing(
            request_fingerprint=request_fingerprint,
            provider=provider,
            model_identifier=model_identifier,
        )
        if existing and existing["status"] == RequestLedgerStatus.UNKNOWN_OUTCOME.value and not allow_retry_unknown:
            raise VLMProviderError(
                f"Request {existing['request_id']} has status UNKNOWN_OUTCOME from a prior timeout; "
                "blind automatic resubmission is blocked. Reconcile or pass explicit retry authorization.",
                kind=ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME,
                provider_request_id=existing.get("provider_request_id"),
            )
        return existing

    def record_submitted(
        self,
        *,
        request_id: str,
        request_fingerprint: str,
        stage_name: str,
        entity_type: str,
        entity_id: str,
        entity_ids: Sequence[str],
        provider: str,
        model_identifier: str,
        model_revision: str | None,
        batch_id: str | None,
        attempt_count: int,
        input_image_count: int,
        estimated_cost_usd: float,
    ) -> None:
        self.registry.upsert_annotation_request(
            request_id=request_id,
            request_fingerprint=request_fingerprint,
            stage_name=stage_name,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_ids=entity_ids,
            provider=provider,
            model_identifier=model_identifier,
            model_revision=model_revision,
            status=RequestLedgerStatus.SUBMITTED.value,
            batch_id=batch_id,
            attempt_count=attempt_count,
            input_image_count=input_image_count,
            estimated_cost_usd=estimated_cost_usd,
        )

    def record_succeeded(
        self,
        *,
        request_id: str,
        request_fingerprint: str,
        stage_name: str,
        entity_type: str,
        entity_id: str,
        entity_ids: Sequence[str],
        provider: str,
        model_identifier: str,
        model_revision: str | None,
        provider_request_id: str | None,
        batch_id: str | None,
        attempt_count: int,
        input_image_count: int,
        input_tokens: int,
        output_tokens: int,
        estimated_cost_usd: float,
        reported_cost_usd: float | None,
        raw_response_artifact_id: str,
        parsed_artifact_id: str,
    ) -> None:
        self.registry.upsert_annotation_request(
            request_id=request_id,
            request_fingerprint=request_fingerprint,
            stage_name=stage_name,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_ids=entity_ids,
            provider=provider,
            model_identifier=model_identifier,
            model_revision=model_revision,
            status=RequestLedgerStatus.SUCCEEDED.value,
            provider_request_id=provider_request_id,
            batch_id=batch_id,
            attempt_count=attempt_count,
            input_image_count=input_image_count,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            estimated_cost_usd=estimated_cost_usd,
            reported_cost_usd=reported_cost_usd,
            raw_response_artifact_id=raw_response_artifact_id,
            parsed_artifact_id=parsed_artifact_id,
            error_kind=None,
            error_message=None,
            completed_at=_utc_iso(),
        )

    def record_failure(
        self,
        *,
        request_id: str,
        request_fingerprint: str,
        stage_name: str,
        entity_type: str,
        entity_id: str,
        entity_ids: Sequence[str],
        provider: str,
        model_identifier: str,
        model_revision: str | None,
        batch_id: str | None,
        attempt_count: int,
        input_image_count: int,
        estimated_cost_usd: float,
        status: RequestLedgerStatus,
        error_kind: ProviderErrorKind,
        error_message: str,
        raw_response_artifact_id: str | None = None,
    ) -> None:
        self.registry.upsert_annotation_request(
            request_id=request_id,
            request_fingerprint=request_fingerprint,
            stage_name=stage_name,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_ids=entity_ids,
            provider=provider,
            model_identifier=model_identifier,
            model_revision=model_revision,
            status=status.value,
            batch_id=batch_id,
            attempt_count=attempt_count,
            input_image_count=input_image_count,
            estimated_cost_usd=estimated_cost_usd,
            raw_response_artifact_id=raw_response_artifact_id,
            error_kind=error_kind.value,
            error_message=error_message[:500],
            completed_at=_utc_iso() if status in {RequestLedgerStatus.FAILED, RequestLedgerStatus.BLOCKED} else None,
        )

    def recover_interrupted(self) -> list[str]:
        return self.registry.recover_submitted_annotation_requests()

    def summarize(self, *, provider: str | None = None) -> dict[str, Any]:
        return self.registry.summarize_annotation_ledger(provider=provider)


def validate_live_execution_prerequisites(
    *,
    config: AnnotationConfig,
    provider_name: str,
    model_identifier: str,
    live_flag: bool,
    max_cost_usd: float,
    provider_configured: tuple[bool, str],
) -> tuple[bool, list[str]]:
    """Verify every prerequisite for paid live execution without mutating state."""
    if provider_name == "mock":
        return True, []
    blockers: list[str] = []
    if not live_flag and not config.execution.live_execution_enabled:
        blockers.append("live_execution_disabled_by_default (pass --live to authorize)")
    if provider_name not in config.execution.provider_allowlist:
        blockers.append(f"provider {provider_name!r} not in allowlist")
    if model_identifier not in config.execution.model_allowlist:
        blockers.append(f"model {model_identifier!r} not in allowlist")
    if max_cost_usd <= 0.0:
        blockers.append("max_cost_usd must be > 0.0 for live execution")
    ok_cfg, reason = provider_configured
    if not ok_cfg:
        blockers.append(f"provider_not_configured: {reason}")
    return len(blockers) == 0, blockers


def execute_tracked_vlm_request(
    *,
    provider: VLMProvider,
    request: VLMRequest,
    response_model: type[TModel],
    expected_entity_ids: dict[str, Any],
    ledger: RequestLedger,
    enforcer: BudgetEnforcer,
    cache: ArtifactCache,
    stage_name: str,
    stage_version: str,
    entity_type: str,
    entity_id: str,
    entity_ids: Sequence[str],
    batch_id: str | None,
    max_retries: int = 2,
    retry_backoff_seconds: float = 0.2,
    allow_retry_unknown: bool = False,
) -> tuple[TModel, VLMResponse, str]:
    """Execute one VLM request with ledger tracking, budget enforcement, retry safety, and raw artifact capture.

    Returns (parsed_payload, vlm_response, raw_artifact_id).
    Never blindly resubmits UNKNOWN_OUTCOME requests.
    """
    caps = provider.capabilities
    ledger.check_unknown_outcome_guard(
        request_fingerprint=request.request_fingerprint,
        provider=caps.provider_name,
        model_identifier=caps.model_identifier,
        allow_retry_unknown=allow_retry_unknown,
    )

    attempt = 0
    last_error: Exception | None = None
    while attempt <= max_retries:
        attempt += 1
        try:
            reserved_usd = enforcer.reserve_for_request(image_count=len(request.images))
        except VLMProviderError as exc:
            ledger.record_failure(
                request_id=request.request_id,
                request_fingerprint=request.request_fingerprint,
                stage_name=stage_name,
                entity_type=entity_type,
                entity_id=entity_id,
                entity_ids=entity_ids,
                provider=caps.provider_name,
                model_identifier=caps.model_identifier,
                model_revision=caps.model_revision,
                batch_id=batch_id,
                attempt_count=attempt,
                input_image_count=len(request.images),
                estimated_cost_usd=0.0,
                status=RequestLedgerStatus.BLOCKED,
                error_kind=exc.kind,
                error_message=str(exc),
            )
            raise

        ledger.record_submitted(
            request_id=request.request_id,
            request_fingerprint=request.request_fingerprint,
            stage_name=stage_name,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_ids=entity_ids,
            provider=caps.provider_name,
            model_identifier=caps.model_identifier,
            model_revision=caps.model_revision,
            batch_id=batch_id,
            attempt_count=attempt,
            input_image_count=len(request.images),
            estimated_cost_usd=reserved_usd,
        )

        try:
            response = provider.invoke(request)
        except VLMProviderError as exc:
            last_error = exc
            if exc.has_unknown_outcome:
                settled = enforcer.settle_request(
                    reserved_usd=reserved_usd,
                    actual_input_tokens=0,
                    actual_output_tokens=0,
                    keep_reserved_on_unknown=True,
                )
                ledger.record_failure(
                    request_id=request.request_id,
                    request_fingerprint=request.request_fingerprint,
                    stage_name=stage_name,
                    entity_type=entity_type,
                    entity_id=entity_id,
                    entity_ids=entity_ids,
                    provider=caps.provider_name,
                    model_identifier=caps.model_identifier,
                    model_revision=caps.model_revision,
                    batch_id=batch_id,
                    attempt_count=attempt,
                    input_image_count=len(request.images),
                    estimated_cost_usd=settled,
                    status=RequestLedgerStatus.UNKNOWN_OUTCOME,
                    error_kind=exc.kind,
                    error_message=str(exc),
                )
                raise

            enforcer.settle_request(
                reserved_usd=reserved_usd,
                actual_input_tokens=0,
                actual_output_tokens=0,
                keep_reserved_on_unknown=False,
            )
            if exc.is_retryable and attempt <= max_retries:
                if retry_backoff_seconds > 0:
                    time.sleep(retry_backoff_seconds * attempt)
                continue

            ledger.record_failure(
                request_id=request.request_id,
                request_fingerprint=request.request_fingerprint,
                stage_name=stage_name,
                entity_type=entity_type,
                entity_id=entity_id,
                entity_ids=entity_ids,
                provider=caps.provider_name,
                model_identifier=caps.model_identifier,
                model_revision=caps.model_revision,
                batch_id=batch_id,
                attempt_count=attempt,
                input_image_count=len(request.images),
                estimated_cost_usd=0.0,
                status=RequestLedgerStatus.FAILED,
                error_kind=exc.kind,
                error_message=str(exc),
            )
            raise

        # Persist raw provider response atomically BEFORE schema validation so malformed responses leave evidence
        raw_payload_doc = {
            "request_id": request.request_id,
            "provider": response.provider,
            "requested_model": response.requested_model or response.model_identifier,
            "model_identifier": response.model_identifier,
            "observed_model_version": response.observed_model_version or response.model_revision,
            "model_revision": response.model_revision,
            "provider_request_id": response.provider_request_id,
            "raw_text": response.raw_text,
            "raw_metadata": response.raw_metadata,
            "usage": {
                "input_tokens": response.usage.input_tokens,
                "output_tokens": response.usage.output_tokens,
                "thinking_tokens": response.usage.thinking_tokens,
                "total_tokens": response.usage.total_tokens,
                "reported_cost_usd": response.usage.reported_cost_usd,
            },
            "latency_ms": response.latency_ms,
            "is_mock": response.is_mock,
            "submitted_images": [img.input_record.model_dump(mode="json") for img in request.images],
        }
        raw_rel = (
            f"vlm_raw_responses/{stage_name}/{stage_version}/"
            f"{request.request_fingerprint[:2]}/raw_{request.request_fingerprint}.json"
        )
        raw_path = cache.cache_root / raw_rel
        atomic_write_json(raw_path, raw_payload_doc)
        raw_artifact_id = f"raw_{hash_bytes_sha256(raw_path.read_bytes())[:16]}"
        actual_cost = enforcer.settle_request(
            reserved_usd=reserved_usd,
            actual_input_tokens=response.usage.input_tokens,
            actual_output_tokens=response.usage.output_tokens,
            actual_thinking_tokens=response.usage.thinking_tokens,
            keep_reserved_on_unknown=False,
        )

        try:
            parsed = parse_and_validate_response(
                response.raw_text,
                response_model,
                expected_entity_ids=expected_entity_ids,
            )
        except AnnotationValidationError as exc:
            ledger.record_failure(
                request_id=request.request_id,
                request_fingerprint=request.request_fingerprint,
                stage_name=stage_name,
                entity_type=entity_type,
                entity_id=entity_id,
                entity_ids=entity_ids,
                provider=caps.provider_name,
                model_identifier=caps.model_identifier,
                model_revision=response.model_revision,
                batch_id=batch_id,
                attempt_count=attempt,
                input_image_count=len(request.images),
                estimated_cost_usd=actual_cost,
                status=RequestLedgerStatus.FAILED,
                error_kind=ProviderErrorKind.NON_RETRYABLE_SCHEMA,
                error_message=str(exc),
                raw_response_artifact_id=raw_artifact_id,
            )
            raise VLMProviderError(
                str(exc),
                kind=ProviderErrorKind.NON_RETRYABLE_SCHEMA,
                provider_request_id=response.provider_request_id,
            ) from exc

        ledger.record_succeeded(
            request_id=request.request_id,
            request_fingerprint=request.request_fingerprint,
            stage_name=stage_name,
            entity_type=entity_type,
            entity_id=entity_id,
            entity_ids=entity_ids,
            provider=caps.provider_name,
            model_identifier=caps.model_identifier,
            model_revision=response.model_revision,
            provider_request_id=response.provider_request_id,
            batch_id=batch_id,
            attempt_count=attempt,
            input_image_count=len(request.images),
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens + response.usage.thinking_tokens,
            estimated_cost_usd=actual_cost,
            reported_cost_usd=response.usage.reported_cost_usd,
            raw_response_artifact_id=raw_artifact_id,
            parsed_artifact_id=f"parsed_{request.request_fingerprint[:16]}",
        )
        return parsed, response, raw_artifact_id

    raise VLMProviderError(
        f"Exhausted retries ({max_retries}) for request {request.request_id}: {last_error}",
        kind=ProviderErrorKind.RETRYABLE_TRANSIENT,
    )
