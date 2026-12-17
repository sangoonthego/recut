"""Level 1 — Reusable SKU product profile annotation stage."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

from ...core.hashing import AnnotationFingerprintContext, compute_stage_fingerprint
from ...core.registry import ProcessingRegistry
from ...core.schemas import (
    AnnotationEntityType,
    AnnotationLevel,
    AnnotationTaxonomy,
    ExecutionScope,
    ProcessingArtifactRecord,
)
from ...core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageError,
    StageResult,
    StageTaskInput,
)
from ..contracts import (
    ANNOTATION_ENGINE_SCHEMA_VERSION,
    AnnotationConfig,
    ProductProfileAnnotationPayload,
)
from ..providers.base import VLMProvider, VLMProviderError, VLMRequest, prepare_api_image_input
from ..request_ledger import BudgetEnforcer, RequestLedger, execute_tracked_vlm_request
from ..validator import AnnotationValidationError, build_validated_annotation_record


class ProductProfileAnnotationStage(Stage):
    """Per-product reusable Level 1 annotation stage."""

    stage_name = "annotate_product_profile"
    stage_version = "1.0.0"
    output_schema_version = ANNOTATION_ENGINE_SCHEMA_VERSION
    scope = ExecutionScope.PER_PRODUCT
    dependencies: tuple[str, ...] = ()
    relevant_config_keys = (
        "provider",
        "model_identifier",
        "model_revision",
        "cache_version",
        "prompt_template_hash",
        "api_image_profile",
        "generation_config",
    )

    def __init__(
        self,
        *,
        provider: VLMProvider,
        config: AnnotationConfig,
        taxonomy: AnnotationTaxonomy,
        ledger: RequestLedger,
        enforcer: BudgetEnforcer,
        prompt_text: str,
        prompt_hash: str,
        tasks: list[StageTaskInput],
        batch_id: str | None = None,
        allow_retry_unknown: bool = False,
    ) -> None:
        self.provider = provider
        self.config = config
        self.taxonomy = taxonomy
        self.ledger = ledger
        self.enforcer = enforcer
        self.prompt_text = prompt_text
        self.prompt_hash = prompt_hash
        self._tasks = tasks
        self.batch_id = batch_id
        self.allow_retry_unknown = allow_retry_unknown

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        return list(self._tasks)

    def compute_fingerprint(
        self,
        task_input: StageTaskInput,
        stage_config: Mapping[str, Any],
        upstream_artifacts: Mapping[str, tuple[ProcessingArtifactRecord, ...]],
    ) -> str:
        caps = self.provider.capabilities
        gen_cfg = {
            **dict(stage_config.get("generation_config", {})),
            "cache_version": caps.cache_version,
            "api_image_profile": stage_config.get("api_image_profile", ""),
        }
        ctx = AnnotationFingerprintContext(
            ordered_reference_hashes=list(task_input.input_content_hashes),
            target_image_hash=None,
            provider=caps.provider_name,
            model_identifier=caps.model_identifier,
            model_revision=caps.model_revision,
            prompt_template_hash=self.prompt_hash,
            response_schema_version=self.output_schema_version,
            generation_config=gen_cfg,
        )
        return compute_stage_fingerprint(
            stage_name=self.stage_name,
            stage_version=self.effective_version(stage_config),
            output_schema_version=self.output_schema_version,
            input_content_hashes=task_input.input_content_hashes,
            metadata={"sku_id": task_input.entity_id},
            annotation_context=ctx,
        )

    def execute(self, task_input: StageTaskInput, context: StageContext) -> StageResult:
        fp = self.compute_fingerprint(task_input, context.stage_config, context.upstream_artifacts)
        sku_id = task_input.entity_id
        ref_specs: list[dict[str, Any]] = list(task_input.payload.get("reference_images", []))

        prepared_images = tuple(
            prepare_api_image_input(
                asset_id=str(spec["asset_id"]),
                role="reference",
                original_content_sha256=str(spec["content_sha256"]),
                source_abs_path=context.storage_root / str(spec["image_path"]),
                source_rel_path=str(spec["image_path"]),
                policy=self.config.image_input_policy,
            )
            for spec in ref_specs
        )
        req_id = f"req_prod_{fp[:16]}"
        vlm_req = VLMRequest(
            request_id=req_id,
            request_fingerprint=fp,
            task_kind="product",
            system_prompt=self.prompt_text,
            user_payload={
                "sku_id": sku_id,
                **dict(task_input.payload.get("product_metadata", {})),
                "reference_asset_ids": [spec["asset_id"] for spec in ref_specs],
            },
            images=prepared_images,
            response_model=ProductProfileAnnotationPayload,
            generation_config=dict(context.stage_config.get("generation_config", {})),
            timeout_seconds=self.config.execution.request_timeout_seconds,
        )

        try:
            parsed, response, raw_artifact_id = execute_tracked_vlm_request(
                provider=self.provider,
                request=vlm_req,
                response_model=ProductProfileAnnotationPayload,
                expected_entity_ids={"sku_id": sku_id},
                ledger=self.ledger,
                enforcer=self.enforcer,
                cache=context.cache,
                stage_name=self.stage_name,
                stage_version=self.effective_version(context.stage_config),
                entity_type="product",
                entity_id=sku_id,
                entity_ids=[sku_id, *[spec["asset_id"] for spec in ref_specs]],
                batch_id=self.batch_id,
                max_retries=self.config.execution.max_retries,
                retry_backoff_seconds=self.config.execution.retry_backoff_seconds,
                allow_retry_unknown=self.allow_retry_unknown,
            )
            ann_id = f"ann_prod_{fp[:16]}"
            ann_record = build_validated_annotation_record(
                annotation_id=ann_id,
                entity_type=AnnotationEntityType.PRODUCT,
                entity_id=sku_id,
                annotation_level=AnnotationLevel.LEVEL_1_PRODUCT,
                taxonomy_payload=parsed.to_taxonomy_payload(),
                provider=response.provider,
                model_identifier=response.model_identifier,
                model_revision=response.model_revision,
                prompt_version=f"{self.config.prompts.product_template}@{self.prompt_hash[:12]}",
                evidence=[f"vlm_request:{req_id}", f"raw_artifact:{raw_artifact_id}"],
                input_fingerprint=fp,
                taxonomy=self.taxonomy,
            )
            context.registry.register_annotation(ann_record)
        except (VLMProviderError, AnnotationValidationError) as exc:
            code = exc.kind.value if isinstance(exc, VLMProviderError) else "ANNOTATION_VALIDATION_ERROR"
            raise StageError(code, str(exc), retryable=False) from exc

        parsed_doc = {
            "annotation_id": ann_record.annotation_id,
            "request_id": req_id,
            "raw_response_artifact_id": raw_artifact_id,
            "input_fingerprint": fp,
            "provider": response.provider,
            "model_identifier": response.model_identifier,
            "model_revision": response.model_revision,
            "is_mock": response.is_mock,
            "submitted_images": [img.input_record.model_dump(mode="json") for img in prepared_images],
            "payload": parsed.model_dump(mode="json"),
        }
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="product_profile_annotation_json",
                    data=json.dumps(parsed_doc, indent=2, sort_keys=True).encode("utf-8"),
                    extension="json",
                ),
            ),
            metrics={
                "input_tokens": response.usage.input_tokens,
                "output_tokens": response.usage.output_tokens,
                "latency_ms": response.latency_ms,
            },
        )
