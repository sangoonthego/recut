"""Zero-VLM deterministic training instruction compilation and semantic gating stage."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping

from ...core.registry import ProcessingRegistry
from ...core.schemas import ExecutionScope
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
    ImageAnnotationPayload,
    JointPairAnnotationPayload,
    PairAnnotationPayload,
    ProductProfileAnnotationPayload,
    RiskRoutingRecord,
)
from ..prompt_compiler import TrainingInstructionCompiler
from ..validator import evaluate_pair_semantic_decision


class InstructionCompilationStage(Stage):
    """Deterministic zero-VLM stage compiling FLUX instructions and conservative semantic decisions.

    Changing `prompt_compiler` settings invalidates ONLY this stage — zero upstream VLM
    requests are triggered.
    """

    stage_name = "compile_training_instruction"
    stage_version = "1.0.0"
    output_schema_version = ANNOTATION_ENGINE_SCHEMA_VERSION
    scope = ExecutionScope.PER_PAIR
    relevant_config_keys = (
        "compiler_template_version",
        "include_secondary_themes",
        "max_visual_attributes_per_group",
    )

    def __init__(
        self,
        *,
        strategy: AnnotationStrategy,
        config: AnnotationConfig,
        tasks: list[StageTaskInput],
        routing_by_pair: dict[str, RiskRoutingRecord],
        batch_id: str,
        provider_name: str,
        model_identifier: str,
    ) -> None:
        self.strategy = strategy
        self.config = config
        self._tasks = tasks
        self.routing_by_pair = routing_by_pair
        self.batch_id = batch_id
        self.provider_name = provider_name
        self.model_identifier = model_identifier
        self.compiler = TrainingInstructionCompiler(config.prompt_compiler)
        if strategy == AnnotationStrategy.JOINT_PAIR:
            self.dependencies = ("annotate_joint_pair",)
        else:
            self.dependencies = ("annotate_product_profile", "annotate_image", "annotate_pair")

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        return list(self._tasks)

    def execute(self, task_input: StageTaskInput, context: StageContext) -> StageResult:
        fp = self.compute_fingerprint(task_input, context.stage_config, context.upstream_artifacts)
        pair_id = task_input.entity_id
        routing = self.routing_by_pair[pair_id]
        upstream_fps: dict[str, str] = {}
        supporting_ann_ids: list[str] = []

        if self.strategy == AnnotationStrategy.JOINT_PAIR:
            joint_arts = context.upstream_artifacts.get("annotate_joint_pair", ())
            if not joint_arts:
                raise StageError("MISSING_UPSTREAM_JOINT_ANNOTATION", f"Missing joint annotation for {pair_id}")
            joint_doc = json.loads(
                context.cache.resolve_artifact_path(joint_arts[0].artifact_path).read_text(encoding="utf-8")
            )
            joint_payload = JointPairAnnotationPayload.model_validate(joint_doc["payload"])
            prod_payload = joint_payload.product_profile
            ref_anns = list(joint_payload.reference_annotations)
            tgt_ann = joint_payload.target_annotation
            pair_ann = joint_payload.pair_annotation
            upstream_fps["annotate_joint_pair"] = str(joint_doc["input_fingerprint"])
            supporting_ann_ids.extend(joint_doc.get("annotation_ids", []))
        else:
            prod_arts = context.upstream_artifacts.get("annotate_product_profile", ())
            img_arts = context.upstream_artifacts.get("annotate_image", ())
            pair_arts = context.upstream_artifacts.get("annotate_pair", ())
            if not prod_arts or not img_arts or not pair_arts:
                raise StageError(
                    "MISSING_UPSTREAM_HIERARCHICAL_ANNOTATION",
                    f"Missing upstream hierarchical annotations for {pair_id}",
                )

            prod_doc = json.loads(
                context.cache.resolve_artifact_path(prod_arts[0].artifact_path).read_text(encoding="utf-8")
            )
            prod_payload = ProductProfileAnnotationPayload.model_validate(prod_doc["payload"])
            upstream_fps["annotate_product_profile"] = str(prod_doc["input_fingerprint"])
            supporting_ann_ids.append(str(prod_doc["annotation_id"]))

            img_by_asset: dict[str, ImageAnnotationPayload] = {}
            for art in img_arts:
                idoc = json.loads(
                    context.cache.resolve_artifact_path(art.artifact_path).read_text(encoding="utf-8")
                )
                ip = ImageAnnotationPayload.model_validate(idoc["payload"])
                img_by_asset[ip.asset_id] = ip
                upstream_fps[f"annotate_image:{ip.asset_id}"] = str(idoc["input_fingerprint"])
                supporting_ann_ids.append(str(idoc["annotation_id"]))

            pair_doc = json.loads(
                context.cache.resolve_artifact_path(pair_arts[0].artifact_path).read_text(encoding="utf-8")
            )
            pair_ann = PairAnnotationPayload.model_validate(pair_doc["payload"])
            upstream_fps["annotate_pair"] = str(pair_doc["input_fingerprint"])
            supporting_ann_ids.append(str(pair_doc["annotation_id"]))

            ref_anns = [img_by_asset[rid] for rid in routing.reference_asset_ids if rid in img_by_asset]
            if routing.target_asset_id not in img_by_asset:
                raise StageError(
                    "MISSING_TARGET_IMAGE_ANNOTATION",
                    f"Missing target image annotation {routing.target_asset_id} for {pair_id}",
                )
            tgt_ann = img_by_asset[routing.target_asset_id]

        compiled = self.compiler.compile(
            product_profile=prod_payload,
            target_annotation=tgt_ann,
            pair_annotation=pair_ann,
            upstream_fingerprints=upstream_fps,
        )

        # Look up actual training rights status from registry (never assume confirmed)
        tgt_row = context.registry.connect().execute(
            "SELECT training_rights_status FROM assets WHERE asset_id = ?",
            (routing.target_asset_id,),
        ).fetchone()
        rights_status = str(tgt_row["training_rights_status"]) if tgt_row else "unverified"

        decision = evaluate_pair_semantic_decision(
            decision_id=f"sem_pair_{fp[:16]}",
            batch_id=self.batch_id,
            routing=routing,
            target_annotation=tgt_ann,
            reference_annotations=ref_anns,
            pair_annotation=pair_ann,
            supporting_annotation_ids=supporting_ann_ids,
            provider=self.provider_name,
            model_identifier=self.model_identifier,
            input_fingerprint=fp,
            training_rights_status=rights_status,
        )
        context.registry.upsert_semantic_decision(
            decision_id=decision.decision_id,
            batch_id=decision.batch_id,
            entity_type=decision.entity_type,
            entity_id=decision.entity_id,
            decision=decision.decision.value,
            risk_category=decision.risk_category.value,
            reason_codes=decision.reason_codes,
            unresolved_checks=decision.unresolved_checks,
            supporting_annotation_ids=decision.supporting_annotation_ids,
            training_approved=decision.training_approved,
            provider=decision.provider,
            model_identifier=decision.model_identifier,
            input_fingerprint=decision.input_fingerprint,
        )

        out_doc = {
            "compiled_instruction": compiled.model_dump(mode="json"),
            "semantic_decision": decision.model_dump(mode="json"),
            "training_approved": False,
        }
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="compiled_instruction_and_decision_json",
                    data=json.dumps(out_doc, indent=2, sort_keys=True).encode("utf-8"),
                    extension="json",
                ),
            ),
            metrics={"vlm_calls": 0, "semantic_decision": decision.decision.value},
        )
