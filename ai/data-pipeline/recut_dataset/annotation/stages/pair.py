"""Level 3 — Reference-target pair annotation stages (Strategy B Hierarchical & Strategy A Joint)."""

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
    AnnotationStrategy,
    JointPairAnnotationPayload,
    PairAnnotationPayload,
)
from ..providers.base import VLMProvider, VLMProviderError, VLMRequest, prepare_api_image_input
from ..request_ledger import BudgetEnforcer, RequestLedger, execute_tracked_vlm_request
from ..validator import AnnotationValidationError, build_validated_annotation_record


class PairAnnotationStage(Stage):
    """Strategy B — Pair-specific visual comparison reusing upstream product and image artifacts."""

    stage_name = "annotate_pair"
    stage_version = "1.0.0"
    output_schema_version = ANNOTATION_ENGINE_SCHEMA_VERSION
    scope = ExecutionScope.PER_PAIR
    dependencies: tuple[str, ...] = ("annotate_product_profile", "annotate_image")
    relevant_config_keys = (
        "provider",
        "model_identifier",
        "model_revision",
        "cache_version",
        "prompt_template_hash",
        "api_image_profile",
        "generation_config",
        "risk_routing",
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
        ref_hashes = list(task_input.payload["ordered_reference_hashes"])
        target_hash = str(task_input.payload["target_content_hash"])
        gen_cfg = {
            **dict(stage_config.get("generation_config", {})),
            "cache_version": caps.cache_version,
            "api_image_profile": stage_config.get("api_image_profile", ""),
            "strategy": AnnotationStrategy.HIERARCHICAL.value,
        }
        ctx = AnnotationFingerprintContext(
            ordered_reference_hashes=ref_hashes,
            target_image_hash=target_hash,
            provider=caps.provider_name,
            model_identifier=caps.model_identifier,
            model_revision=caps.model_revision,
            prompt_template_hash=self.prompt_hash,
            response_schema_version=self.output_schema_version,
            generation_config=gen_cfg,
        )
        upstream_hashes = {
            dep: [
                {"artifact_type": a.artifact_type, "artifact_checksum": a.artifact_checksum}
                for a in upstream_artifacts.get(dep, ())
            ]
            for dep in sorted(self.dependencies)
        }
        return compute_stage_fingerprint(
            stage_name=self.stage_name,
            stage_version=self.effective_version(stage_config),
            output_schema_version=self.output_schema_version,
            input_content_hashes=task_input.input_content_hashes,
            upstream_artifact_hashes=upstream_hashes,
            metadata={
                "pair_id": task_input.entity_id,
                "risk_category": task_input.metadata.get("risk_category", "STANDARD"),
            },
            stage_config={"risk_routing": stage_config.get("risk_routing", {})},
            annotation_context=ctx,
        )

    def execute(self, task_input: StageTaskInput, context: StageContext) -> StageResult:
        fp = self.compute_fingerprint(task_input, context.stage_config, context.upstream_artifacts)
        pair_id = task_input.entity_id
        sku_id = str(task_input.payload["sku_id"])
        ref_specs: list[dict[str, Any]] = list(task_input.payload["references"])
        tgt_spec: dict[str, Any] = dict(task_input.payload["target"])

        images = [
            prepare_api_image_input(
                asset_id=str(rs["asset_id"]),
                role="reference",
                original_content_sha256=str(rs["content_sha256"]),
                source_abs_path=context.storage_root / str(rs["image_path"]),
                source_rel_path=str(rs["image_path"]),
                policy=self.config.image_input_policy,
            )
            for rs in ref_specs
        ]
        images.append(
            prepare_api_image_input(
                asset_id=str(tgt_spec["asset_id"]),
                role="target",
                original_content_sha256=str(tgt_spec["content_sha256"]),
                source_abs_path=context.storage_root / str(tgt_spec["image_path"]),
                source_rel_path=str(tgt_spec["image_path"]),
                policy=self.config.image_input_policy,
            )
        )
        req_id = f"req_pair_{fp[:16]}"
        ref_ids = [str(rs["asset_id"]) for rs in ref_specs]
        tgt_id = str(tgt_spec["asset_id"])

        vlm_req = VLMRequest(
            request_id=req_id,
            request_fingerprint=fp,
            task_kind="pair",
            system_prompt=self.prompt_text,
            user_payload={
                "pair_id": pair_id,
                "sku_id": sku_id,
                "reference_asset_ids": ref_ids,
                "target_asset_id": tgt_id,
                "risk_category": task_input.metadata.get("risk_category", "STANDARD"),
                "targeted_semantic_checks": task_input.payload.get("targeted_semantic_checks", []),
                "category": task_input.payload.get("category", "unknown"),
                "mock_identity_hint": task_input.payload.get("mock_identity_hint"),
            },
            images=tuple(images),
            response_model=PairAnnotationPayload,
            generation_config=dict(context.stage_config.get("generation_config", {})),
            timeout_seconds=self.config.execution.request_timeout_seconds,
        )

        try:
            parsed, response, raw_artifact_id = execute_tracked_vlm_request(
                provider=self.provider,
                request=vlm_req,
                response_model=PairAnnotationPayload,
                expected_entity_ids={
                    "pair_id": pair_id,
                    "sku_id": sku_id,
                    "reference_asset_ids": ref_ids,
                    "target_asset_id": tgt_id,
                },
                ledger=self.ledger,
                enforcer=self.enforcer,
                cache=context.cache,
                stage_name=self.stage_name,
                stage_version=self.effective_version(context.stage_config),
                entity_type="pair",
                entity_id=pair_id,
                entity_ids=[pair_id, sku_id, *ref_ids, tgt_id],
                batch_id=self.batch_id,
                max_retries=self.config.execution.max_retries,
                retry_backoff_seconds=self.config.execution.retry_backoff_seconds,
                allow_retry_unknown=self.allow_retry_unknown,
            )
            ann_id = f"ann_pair_{fp[:16]}"
            ann_record = build_validated_annotation_record(
                annotation_id=ann_id,
                entity_type=AnnotationEntityType.PAIR,
                entity_id=pair_id,
                annotation_level=AnnotationLevel.LEVEL_3_PAIR,
                taxonomy_payload=parsed.to_taxonomy_payload(),
                provider=response.provider,
                model_identifier=response.model_identifier,
                model_revision=response.model_revision,
                prompt_version=f"{self.config.prompts.pair_template}@{self.prompt_hash[:12]}",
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
            "submitted_images": [img.input_record.model_dump(mode="json") for img in images],
            "payload": parsed.model_dump(mode="json"),
        }
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="pair_annotation_json",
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


class JointPairAnnotationStage(Stage):
    """Strategy A — Single multimodal request emitting Level 1, 2, and 3 annotations together."""

    stage_name = "annotate_joint_pair"
    stage_version = "1.0.0"
    output_schema_version = ANNOTATION_ENGINE_SCHEMA_VERSION
    scope = ExecutionScope.PER_PAIR
    dependencies: tuple[str, ...] = ()
    relevant_config_keys = (
        "provider",
        "model_identifier",
        "model_revision",
        "cache_version",
        "prompt_template_hash",
        "api_image_profile",
        "generation_config",
        "risk_routing",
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
        ref_hashes = list(task_input.payload["ordered_reference_hashes"])
        target_hash = str(task_input.payload["target_content_hash"])
        gen_cfg = {
            **dict(stage_config.get("generation_config", {})),
            "cache_version": caps.cache_version,
            "api_image_profile": stage_config.get("api_image_profile", ""),
            "strategy": AnnotationStrategy.JOINT_PAIR.value,
        }
        ctx = AnnotationFingerprintContext(
            ordered_reference_hashes=ref_hashes,
            target_image_hash=target_hash,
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
            metadata={
                "pair_id": task_input.entity_id,
                "risk_category": task_input.metadata.get("risk_category", "STANDARD"),
            },
            stage_config={"risk_routing": stage_config.get("risk_routing", {})},
            annotation_context=ctx,
        )

    def execute(self, task_input: StageTaskInput, context: StageContext) -> StageResult:
        fp = self.compute_fingerprint(task_input, context.stage_config, context.upstream_artifacts)
        pair_id = task_input.entity_id
        sku_id = str(task_input.payload["sku_id"])
        ref_specs: list[dict[str, Any]] = list(task_input.payload["references"])
        tgt_spec: dict[str, Any] = dict(task_input.payload["target"])

        images = [
            prepare_api_image_input(
                asset_id=str(rs["asset_id"]),
                role="reference",
                original_content_sha256=str(rs["content_sha256"]),
                source_abs_path=context.storage_root / str(rs["image_path"]),
                source_rel_path=str(rs["image_path"]),
                policy=self.config.image_input_policy,
            )
            for rs in ref_specs
        ]
        images.append(
            prepare_api_image_input(
                asset_id=str(tgt_spec["asset_id"]),
                role="target",
                original_content_sha256=str(tgt_spec["content_sha256"]),
                source_abs_path=context.storage_root / str(tgt_spec["image_path"]),
                source_rel_path=str(tgt_spec["image_path"]),
                policy=self.config.image_input_policy,
            )
        )
        req_id = f"req_joint_{fp[:16]}"
        ref_ids = [str(rs["asset_id"]) for rs in ref_specs]
        tgt_id = str(tgt_spec["asset_id"])

        vlm_req = VLMRequest(
            request_id=req_id,
            request_fingerprint=fp,
            task_kind="joint_pair",
            system_prompt=self.prompt_text,
            user_payload={
                "pair_id": pair_id,
                "sku_id": sku_id,
                "reference_asset_ids": ref_ids,
                "target_asset_id": tgt_id,
                "risk_category": task_input.metadata.get("risk_category", "STANDARD"),
                "targeted_semantic_checks": task_input.payload.get("targeted_semantic_checks", []),
                "category": task_input.payload.get("category", "unknown"),
                "mock_identity_hint": task_input.payload.get("mock_identity_hint"),
                "producer_primary_role": task_input.payload.get("producer_primary_role"),
                "producer_primary_theme": task_input.payload.get("producer_primary_theme"),
            },
            images=tuple(images),
            response_model=JointPairAnnotationPayload,
            generation_config=dict(context.stage_config.get("generation_config", {})),
            timeout_seconds=self.config.execution.request_timeout_seconds,
        )

        try:
            parsed, response, raw_artifact_id = execute_tracked_vlm_request(
                provider=self.provider,
                request=vlm_req,
                response_model=JointPairAnnotationPayload,
                expected_entity_ids={
                    "pair_id": pair_id,
                    "sku_id": sku_id,
                    "reference_asset_ids": ref_ids,
                    "target_asset_id": tgt_id,
                },
                ledger=self.ledger,
                enforcer=self.enforcer,
                cache=context.cache,
                stage_name=self.stage_name,
                stage_version=self.effective_version(context.stage_config),
                entity_type="pair",
                entity_id=pair_id,
                entity_ids=[pair_id, sku_id, *ref_ids, tgt_id],
                batch_id=self.batch_id,
                max_retries=self.config.execution.max_retries,
                retry_backoff_seconds=self.config.execution.retry_backoff_seconds,
                allow_retry_unknown=self.allow_retry_unknown,
            )

            # Persist all 3 logical annotation levels from ONE single API request!
            ann_ids: list[str] = []
            prod_rec = build_validated_annotation_record(
                annotation_id=f"ann_jp_prod_{fp[:14]}",
                entity_type=AnnotationEntityType.PRODUCT,
                entity_id=sku_id,
                annotation_level=AnnotationLevel.LEVEL_1_PRODUCT,
                taxonomy_payload=parsed.product_profile.to_taxonomy_payload(),
                provider=response.provider,
                model_identifier=response.model_identifier,
                model_revision=response.model_revision,
                prompt_version=f"joint:{self.config.prompts.pair_template}@{self.prompt_hash[:12]}",
                evidence=[f"vlm_request:{req_id}", f"raw_artifact:{raw_artifact_id}"],
                input_fingerprint=fp,
                taxonomy=self.taxonomy,
            )
            context.registry.register_annotation(prod_rec)
            ann_ids.append(prod_rec.annotation_id)

            for idx, r_ann in enumerate(parsed.reference_annotations):
                ref_rec = build_validated_annotation_record(
                    annotation_id=f"ann_jp_ref{idx}_{fp[:12]}",
                    entity_type=AnnotationEntityType.ASSET,
                    entity_id=r_ann.asset_id,
                    annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
                    taxonomy_payload=r_ann.to_taxonomy_payload(),
                    provider=response.provider,
                    model_identifier=response.model_identifier,
                    model_revision=response.model_revision,
                    prompt_version=f"joint:{self.config.prompts.pair_template}@{self.prompt_hash[:12]}",
                    evidence=[f"vlm_request:{req_id}", f"raw_artifact:{raw_artifact_id}"],
                    input_fingerprint=fp,
                    taxonomy=self.taxonomy,
                )
                context.registry.register_annotation(ref_rec)
                ann_ids.append(ref_rec.annotation_id)

            tgt_rec = build_validated_annotation_record(
                annotation_id=f"ann_jp_tgt_{fp[:14]}",
                entity_type=AnnotationEntityType.ASSET,
                entity_id=parsed.target_annotation.asset_id,
                annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
                taxonomy_payload=parsed.target_annotation.to_taxonomy_payload(),
                provider=response.provider,
                model_identifier=response.model_identifier,
                model_revision=response.model_revision,
                prompt_version=f"joint:{self.config.prompts.pair_template}@{self.prompt_hash[:12]}",
                evidence=[f"vlm_request:{req_id}", f"raw_artifact:{raw_artifact_id}"],
                input_fingerprint=fp,
                taxonomy=self.taxonomy,
            )
            context.registry.register_annotation(tgt_rec)
            ann_ids.append(tgt_rec.annotation_id)

            pair_rec = build_validated_annotation_record(
                annotation_id=f"ann_jp_pair_{fp[:14]}",
                entity_type=AnnotationEntityType.PAIR,
                entity_id=pair_id,
                annotation_level=AnnotationLevel.LEVEL_3_PAIR,
                taxonomy_payload=parsed.pair_annotation.to_taxonomy_payload(),
                provider=response.provider,
                model_identifier=response.model_identifier,
                model_revision=response.model_revision,
                prompt_version=f"joint:{self.config.prompts.pair_template}@{self.prompt_hash[:12]}",
                evidence=[f"vlm_request:{req_id}", f"raw_artifact:{raw_artifact_id}"],
                input_fingerprint=fp,
                taxonomy=self.taxonomy,
            )
            context.registry.register_annotation(pair_rec)
            ann_ids.append(pair_rec.annotation_id)
        except (VLMProviderError, AnnotationValidationError) as exc:
            code = exc.kind.value if isinstance(exc, VLMProviderError) else "ANNOTATION_VALIDATION_ERROR"
            raise StageError(code, str(exc), retryable=False) from exc

        parsed_doc = {
            "annotation_ids": ann_ids,
            "request_id": req_id,
            "raw_response_artifact_id": raw_artifact_id,
            "input_fingerprint": fp,
            "provider": response.provider,
            "model_identifier": response.model_identifier,
            "model_revision": response.model_revision,
            "is_mock": response.is_mock,
            "submitted_images": [img.input_record.model_dump(mode="json") for img in images],
            "payload": parsed.model_dump(mode="json"),
        }
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="joint_pair_annotation_json",
                    data=json.dumps(parsed_doc, indent=2, sort_keys=True).encode("utf-8"),
                    extension="json",
                ),
            ),
            metrics={
                "logical_annotations_emitted": len(ann_ids),
                "input_tokens": response.usage.input_tokens,
                "output_tokens": response.usage.output_tokens,
                "latency_ms": response.latency_ms,
            },
        )
