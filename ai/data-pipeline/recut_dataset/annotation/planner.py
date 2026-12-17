"""Read-only cost-aware annotation planner comparing Joint Pair vs. Hierarchical strategies."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

from ..core.cache import ArtifactCache
from ..core.hashing import AnnotationFingerprintContext, compute_stage_fingerprint, hash_file_sha256
from ..core.registry import ProcessingRegistry
from .contracts import (
    ANNOTATION_ENGINE_SCHEMA_VERSION,
    AnnotationConfig,
    AnnotationStrategy,
    BudgetEstimate,
    RiskRoutingRecord,
)
from .request_ledger import build_budget_estimate


@dataclass(frozen=True)
class AnnotationPlanSummary:
    strategy: AnnotationStrategy
    provider: str
    model_identifier: str
    total_pairs: int
    total_skus: int
    total_unique_assets: int
    budget_estimate: BudgetEstimate
    alternative_strategy_estimate: BudgetEstimate
    stage_task_counts: dict[str, dict[str, int]]
    strategy_comparison_notes: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "strategy": self.strategy.value,
            "provider": self.provider,
            "model_identifier": self.model_identifier,
            "total_pairs": self.total_pairs,
            "total_skus": self.total_skus,
            "total_unique_assets": self.total_unique_assets,
            "selected_budget_estimate": self.budget_estimate.model_dump(mode="json"),
            "alternative_strategy_estimate": self.alternative_strategy_estimate.model_dump(mode="json"),
            "stage_task_counts": self.stage_task_counts,
            "strategy_comparison_notes": self.strategy_comparison_notes,
        }


def load_prompt_template(prompts_dir: Path, filename: str) -> tuple[str, str]:
    """Read a versioned prompt template markdown file and return (text, sha256)."""
    path = prompts_dir / filename
    if not path.is_file():
        raise FileNotFoundError(f"Annotation prompt template not found: {path}")
    text = path.read_text(encoding="utf-8")
    return text, hash_file_sha256(path)


class AnnotationPlanner:
    """Computes deterministic, strictly read-only annotation plans and cost comparisons.

    Never executes external API calls or mutates registry/cache state.
    """

    def __init__(
        self,
        *,
        registry: ProcessingRegistry,
        cache: ArtifactCache,
        config: AnnotationConfig,
        prompts_dir: Path,
    ) -> None:
        self.registry = registry
        self.cache = cache
        self.config = config
        self.prompts_dir = prompts_dir

    def plan(
        self,
        *,
        routing_records: Sequence[RiskRoutingRecord],
        content_hash_by_asset: dict[str, str],
        provider_name: str,
        strategy: AnnotationStrategy | None = None,
        model_override: str | None = None,
    ) -> AnnotationPlanSummary:
        selected_strategy = strategy or self.config.execution.default_strategy
        pcfg = self.config.providers[provider_name]
        if model_override and model_override != pcfg.model_identifier:
            pcfg = pcfg.model_copy(update={"model_identifier": model_override})

        _, prod_prompt_sha = load_prompt_template(self.prompts_dir, self.config.prompts.product_template)
        _, img_prompt_sha = load_prompt_template(self.prompts_dir, self.config.prompts.image_template)
        _, pair_prompt_sha = load_prompt_template(self.prompts_dir, self.config.prompts.pair_template)

        # Unique SKUs and unique assets touched by selected pairs
        sku_refs: dict[str, list[str]] = {}
        unique_assets: dict[str, str] = {}
        for rec in routing_records:
            refs = sku_refs.setdefault(rec.sku_id, [])
            for rid in rec.reference_asset_ids:
                if rid not in refs:
                    refs.append(rid)
                if rid in content_hash_by_asset:
                    unique_assets[rid] = content_hash_by_asset[rid]
            if rec.target_asset_id in content_hash_by_asset:
                unique_assets[rec.target_asset_id] = content_hash_by_asset[rec.target_asset_id]

        # Build Strategy B (Hierarchical) request specs & check cache hits
        hier_specs: list[dict[str, Any]] = []
        hier_stage_counts: dict[str, dict[str, int]] = {
            "annotate_product_profile": {"EXECUTE": 0, "SKIP_CACHED": 0},
            "annotate_image": {"EXECUTE": 0, "SKIP_CACHED": 0},
            "annotate_pair": {"EXECUTE": 0, "SKIP_CACHED": 0},
            "compile_training_instruction": {"EXECUTE": 0, "SKIP_CACHED": 0},
        }
        hier_cached = 0

        base_gen_cfg = {
            **pcfg.generation_config,
            "cache_version": pcfg.cache_version,
            "api_image_profile": f"{self.config.image_input_policy.profile_name}@{self.config.image_input_policy.profile_version}",
        }

        for sku_id in sorted(sku_refs.keys()):
            ref_ids = sorted(sku_refs[sku_id])
            ref_hashes = [content_hash_by_asset[r] for r in ref_ids if r in content_hash_by_asset]
            ctx = AnnotationFingerprintContext(
                ordered_reference_hashes=ref_hashes,
                target_image_hash=None,
                provider=provider_name,
                model_identifier=pcfg.model_identifier,
                model_revision=pcfg.model_revision,
                prompt_template_hash=prod_prompt_sha,
                response_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                generation_config=base_gen_cfg,
            )
            fp = compute_stage_fingerprint(
                stage_name="annotate_product_profile",
                stage_version=self.config.annotation_version,
                output_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                input_content_hashes=ref_hashes,
                metadata={"sku_id": sku_id},
                annotation_context=ctx,
            )
            hit = self.cache.lookup(
                stage_name="annotate_product_profile",
                input_fingerprint=fp,
                record_invalidation=False,
            ).hit
            if hit:
                hier_cached += 1
                hier_stage_counts["annotate_product_profile"]["SKIP_CACHED"] += 1
            else:
                hier_stage_counts["annotate_product_profile"]["EXECUTE"] += 1
            hier_specs.append({"stage": "annotate_product_profile", "entity_id": sku_id, "image_count": len(ref_hashes), "cached": hit})

        for aid in sorted(unique_assets.keys()):
            ch = unique_assets[aid]
            ctx = AnnotationFingerprintContext(
                ordered_reference_hashes=[],
                target_image_hash=ch,
                provider=provider_name,
                model_identifier=pcfg.model_identifier,
                model_revision=pcfg.model_revision,
                prompt_template_hash=img_prompt_sha,
                response_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                generation_config=base_gen_cfg,
            )
            fp = compute_stage_fingerprint(
                stage_name="annotate_image",
                stage_version=self.config.annotation_version,
                output_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                input_content_hashes=[ch],
                metadata={"asset_id": aid},
                annotation_context=ctx,
            )
            hit = self.cache.lookup(
                stage_name="annotate_image",
                input_fingerprint=fp,
                record_invalidation=False,
            ).hit
            if hit:
                hier_cached += 1
                hier_stage_counts["annotate_image"]["SKIP_CACHED"] += 1
            else:
                hier_stage_counts["annotate_image"]["EXECUTE"] += 1
            hier_specs.append({"stage": "annotate_image", "entity_id": aid, "image_count": 1, "cached": hit})

        for rec in routing_records:
            ref_hashes = [content_hash_by_asset[r] for r in rec.reference_asset_ids if r in content_hash_by_asset]
            tgt_hash = content_hash_by_asset.get(rec.target_asset_id)
            ctx = AnnotationFingerprintContext(
                ordered_reference_hashes=ref_hashes,
                target_image_hash=tgt_hash,
                provider=provider_name,
                model_identifier=pcfg.model_identifier,
                model_revision=pcfg.model_revision,
                prompt_template_hash=pair_prompt_sha,
                response_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                generation_config={**base_gen_cfg, "strategy": AnnotationStrategy.HIERARCHICAL.value},
            )
            fp = compute_stage_fingerprint(
                stage_name="annotate_pair",
                stage_version=self.config.annotation_version,
                output_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                input_content_hashes=[*ref_hashes, *([tgt_hash] if tgt_hash else [])],
                metadata={"pair_id": rec.pair_id, "risk_category": rec.risk_category.value},
                annotation_context=ctx,
            )
            hit = self.cache.lookup(
                stage_name="annotate_pair",
                input_fingerprint=fp,
                record_invalidation=False,
            ).hit
            if hit:
                hier_cached += 1
                hier_stage_counts["annotate_pair"]["SKIP_CACHED"] += 1
            else:
                hier_stage_counts["annotate_pair"]["EXECUTE"] += 1
            hier_specs.append({
                "stage": "annotate_pair",
                "entity_id": rec.pair_id,
                "image_count": len(ref_hashes) + (1 if tgt_hash else 0),
                "cached": hit,
            })
            # Deterministic instruction compilation is local CPU (0 API calls)
            hier_stage_counts["compile_training_instruction"]["EXECUTE"] += 1

        hier_estimate = build_budget_estimate(
            strategy=AnnotationStrategy.HIERARCHICAL,
            provider_name=provider_name,
            provider_cfg=pcfg,
            total_pairs=len(routing_records),
            total_skus=len(sku_refs),
            total_unique_assets=len(unique_assets),
            planned_request_specs=hier_specs,
            cached_request_count=hier_cached,
            reserve_safety_multiplier=self.config.budget.reserve_safety_multiplier,
        )

        # Build Strategy A (Joint Pair) request specs (1 request per pair!)
        joint_specs: list[dict[str, Any]] = []
        joint_stage_counts: dict[str, dict[str, int]] = {
            "annotate_joint_pair": {"EXECUTE": 0, "SKIP_CACHED": 0},
            "compile_training_instruction": {"EXECUTE": len(routing_records), "SKIP_CACHED": 0},
        }
        joint_cached = 0
        for rec in routing_records:
            ref_hashes = [content_hash_by_asset[r] for r in rec.reference_asset_ids if r in content_hash_by_asset]
            tgt_hash = content_hash_by_asset.get(rec.target_asset_id)
            ctx = AnnotationFingerprintContext(
                ordered_reference_hashes=ref_hashes,
                target_image_hash=tgt_hash,
                provider=provider_name,
                model_identifier=pcfg.model_identifier,
                model_revision=pcfg.model_revision,
                prompt_template_hash=pair_prompt_sha,
                response_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                generation_config={**base_gen_cfg, "strategy": AnnotationStrategy.JOINT_PAIR.value},
            )
            fp = compute_stage_fingerprint(
                stage_name="annotate_joint_pair",
                stage_version=self.config.annotation_version,
                output_schema_version=ANNOTATION_ENGINE_SCHEMA_VERSION,
                input_content_hashes=[*ref_hashes, *([tgt_hash] if tgt_hash else [])],
                metadata={"pair_id": rec.pair_id, "risk_category": rec.risk_category.value},
                annotation_context=ctx,
            )
            hit = self.cache.lookup(
                stage_name="annotate_joint_pair",
                input_fingerprint=fp,
                record_invalidation=False,
            ).hit
            if hit:
                joint_cached += 1
                joint_stage_counts["annotate_joint_pair"]["SKIP_CACHED"] += 1
            else:
                joint_stage_counts["annotate_joint_pair"]["EXECUTE"] += 1
            joint_specs.append({
                "stage": "annotate_joint_pair",
                "entity_id": rec.pair_id,
                "image_count": len(ref_hashes) + (1 if tgt_hash else 0),
                "cached": hit,
            })

        joint_estimate = build_budget_estimate(
            strategy=AnnotationStrategy.JOINT_PAIR,
            provider_name=provider_name,
            provider_cfg=pcfg,
            total_pairs=len(routing_records),
            total_skus=len(sku_refs),
            total_unique_assets=len(unique_assets),
            planned_request_specs=joint_specs,
            cached_request_count=joint_cached,
            reserve_safety_multiplier=self.config.budget.reserve_safety_multiplier,
        )

        notes = (
            f"Joint Pair uses {joint_estimate.planned_requests} cold requests "
            f"(${joint_estimate.estimated_cost_usd:.4f} est., {joint_estimate.estimated_input_images} input images) "
            f"vs. Hierarchical using {hier_estimate.planned_requests} cold requests "
            f"(${hier_estimate.estimated_cost_usd:.4f} est., {hier_estimate.estimated_input_images} input images). "
            "Joint Pair minimizes cold-run request count on initial corpus import; Hierarchical maximizes "
            "product-profile and reference-image reuse when future batches add new targets to existing SKUs."
        )

        if selected_strategy == AnnotationStrategy.JOINT_PAIR:
            return AnnotationPlanSummary(
                strategy=selected_strategy,
                provider=provider_name,
                model_identifier=pcfg.model_identifier,
                total_pairs=len(routing_records),
                total_skus=len(sku_refs),
                total_unique_assets=len(unique_assets),
                budget_estimate=joint_estimate,
                alternative_strategy_estimate=hier_estimate,
                stage_task_counts=joint_stage_counts,
                strategy_comparison_notes=notes,
            )
        return AnnotationPlanSummary(
            strategy=selected_strategy,
            provider=provider_name,
            model_identifier=pcfg.model_identifier,
            total_pairs=len(routing_records),
            total_skus=len(sku_refs),
            total_unique_assets=len(unique_assets),
            budget_estimate=hier_estimate,
            alternative_strategy_estimate=joint_estimate,
            stage_task_counts=hier_stage_counts,
            strategy_comparison_notes=notes,
        )
