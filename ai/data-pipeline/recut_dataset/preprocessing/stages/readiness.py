"""Asset-level and pair-level readiness evaluation DAG stages."""

from __future__ import annotations

import collections
import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ...core.hashing import canonical_hash, canonical_serialize
from ...core.registry import ProcessingRegistry
from ...core.schemas import ExecutionScope
from ...core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageResult,
    StageTaskInput,
)
from ..contracts import QualitySignalsConfig, ReadinessDecision, ResolutionPoliciesConfig
from ..quality.pair_gate import evaluate_pair_readiness
from ..quality.rules import evaluate_asset_readiness


class AssetReadinessStage(Stage):
    """Evaluate per-asset technical readiness & review flags from inspection, signals, dedup, and normalization."""

    stage_name = "preprocess_asset_readiness"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = (
        "preprocess_inspect",
        "preprocess_quality_signals",
        "preprocess_deduplicate",
        "preprocess_normalize",
    )
    relevant_config_keys = (
        "resolution_policies",
        "quality_thresholds",
        "deduplication_threshold_version",
        "near_duplicate_max_distance",
    )

    def __init__(self, batch_ids: Sequence[str], *, dedup_scope_id: str | None = None) -> None:
        self.batch_ids = tuple(sorted(batch_ids))
        self.dedup_scope_id = dedup_scope_id or ("corpus:" + "+".join(self.batch_ids))
        self._dedup_cache_key: str | None = None
        self._dedup_by_content: dict[str, list[dict[str, Any]]] = {}

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        if not self.batch_ids:
            return []
        placeholders = ",".join("?" * len(self.batch_ids))
        rows = registry.connect().execute(
            f"""
            SELECT asset_id, content_sha256, asset_type, source_batch_id, quality_status, training_rights_status
            FROM assets
            WHERE source_batch_id IN ({placeholders})
            ORDER BY asset_id
            """,
            list(self.batch_ids),
        ).fetchall()

        tasks: list[StageTaskInput] = []
        for r in rows:
            aid = str(r["asset_id"])
            sha = str(r["content_sha256"])
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=aid,
                    input_content_hashes=(sha,),
                    dependency_keys={
                        "preprocess_inspect": (sha,),
                        "preprocess_quality_signals": (sha,),
                        "preprocess_normalize": (sha,),
                        "preprocess_deduplicate": (self.dedup_scope_id,),
                    },
                    metadata={"asset_id": aid, "asset_type": str(r["asset_type"])},
                    payload={
                        "asset_id": aid,
                        "content_sha256": sha,
                        "asset_type": str(r["asset_type"]),
                        "source_batch_id": str(r["source_batch_id"]),
                    },
                )
            )
        return tasks

    def _get_dedup_index(self, ctx: StageContext) -> dict[str, list[dict[str, Any]]]:
        dedup_art = ctx.upstream_artifacts["preprocess_deduplicate"][0]
        if self._dedup_cache_key != dedup_art.artifact_checksum:
            doc = json.loads(ctx.cache.resolve_artifact_path(dedup_art.artifact_path).read_text(encoding="utf-8"))
            by_sha: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
            for cand in doc.get("candidates", []):
                by_sha[cand["content_hash_a"]].append(cand)
                if cand["content_hash_b"] != cand["content_hash_a"]:
                    by_sha[cand["content_hash_b"]].append(cand)
            self._dedup_by_content = dict(by_sha)
            self._dedup_cache_key = dedup_art.artifact_checksum
        return self._dedup_by_content

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        aid = str(task_input.payload["asset_id"])
        sha = str(task_input.payload["content_sha256"])
        atype = str(task_input.payload["asset_type"])
        batch_id = str(task_input.payload["source_batch_id"])

        insp_art = ctx.upstream_artifacts["preprocess_inspect"][0]
        sig_art = ctx.upstream_artifacts["preprocess_quality_signals"][0]
        norm_arts = ctx.upstream_artifacts["preprocess_normalize"]
        norm_manifest_art = next(a for a in norm_arts if a.artifact_type == "normalization_manifest")

        insp_doc = json.loads(ctx.cache.resolve_artifact_path(insp_art.artifact_path).read_text(encoding="utf-8"))
        sig_doc = json.loads(ctx.cache.resolve_artifact_path(sig_art.artifact_path).read_text(encoding="utf-8"))
        norm_doc = json.loads(ctx.cache.resolve_artifact_path(norm_manifest_art.artifact_path).read_text(encoding="utf-8"))

        dup_flags = self._get_dedup_index(ctx).get(sha, [])
        res_cfg = ResolutionPoliciesConfig.model_validate(ctx.stage_config.get("resolution_policies") or {})
        q_cfg = QualitySignalsConfig.model_validate(ctx.stage_config.get("quality_thresholds") or {})

        eval_doc = evaluate_asset_readiness(
            asset_id=aid,
            asset_type=atype,
            inspection=insp_doc,
            quality_signals=sig_doc.get("signals"),
            duplicate_flags=dup_flags,
            resolution_cfg=res_cfg,
            quality_cfg=q_cfg,
        )
        supporting = {
            "content_sha256": sha,
            "inspection_artifact": insp_art.artifact_path,
            "quality_signals_artifact": sig_art.artifact_path,
            "normalization_manifest": norm_manifest_art.artifact_path,
            "normalized_image_path": norm_doc.get("artifact_path"),
            "reused_original": norm_doc.get("reused_original"),
        }
        eval_doc["supporting_artifacts"] = supporting
        eval_doc["relevant_configuration"] = self.relevant_config(ctx.stage_config)

        cfg_hash = canonical_hash(eval_doc["relevant_configuration"])
        dec_id = f"dec_{canonical_hash({'b': batch_id, 't': 'asset', 'id': aid, 'c': cfg_hash})[:20]}"
        ctx.registry.upsert_readiness_decision(
            decision_id=dec_id,
            batch_id=batch_id,
            entity_type="asset",
            entity_id=aid,
            decision=eval_doc["decision"],
            reason_codes=eval_doc["reason_codes"],
            supporting_artifacts=supporting,
            relevant_config_hash=cfg_hash,
            unresolved_checks=eval_doc["unresolved_checks"],
        )

        data = (canonical_serialize(eval_doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="asset_readiness",
                    data=data,
                    extension="json",
                    metadata={"decision": eval_doc["decision"]},
                ),
            ),
            metrics={"decision": eval_doc["decision"]},
        )


class PairReadinessStage(Stage):
    """Evaluate pair-level readiness preserving original reference order and membership."""

    stage_name = "preprocess_pair_readiness"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_PAIR
    dependencies = ("preprocess_asset_readiness", "preprocess_fingerprint")
    relevant_config_keys = ("resolution_policies", "deduplication_threshold_version")

    def __init__(self, batch_ids: Sequence[str]) -> None:
        self.batch_ids = tuple(sorted(batch_ids))

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        if not self.batch_ids:
            return []
        placeholders = ",".join("?" * len(self.batch_ids))
        conn = registry.connect()
        pair_rows = conn.execute(
            f"""
            SELECT DISTINCT p.pair_id, p.sku_id, p.reference_asset_ids_json, p.target_asset_id, bm.batch_id
            FROM pairs p
            JOIN batch_memberships bm
              ON bm.entity_type = 'pair' AND bm.entity_id = p.pair_id
            WHERE bm.batch_id IN ({placeholders})
            ORDER BY p.pair_id
            """,
            list(self.batch_ids),
        ).fetchall()
        if not pair_rows:
            return []

        asset_rows = conn.execute(
            f"""
            SELECT asset_id, content_sha256, asset_type
            FROM assets
            WHERE source_batch_id IN ({placeholders})
            """,
            list(self.batch_ids),
        ).fetchall()
        sha_by_asset = {str(r["asset_id"]): str(r["content_sha256"]) for r in asset_rows}

        # Map each SKU to its reference assets for non-destructive alternative suggestions
        sku_refs: dict[str, list[str]] = collections.defaultdict(list)
        asset_sku: dict[str, str] = {}
        for pr in pair_rows:
            sku = str(pr["sku_id"])
            refs = json.loads(str(pr["reference_asset_ids_json"]))
            tgt = str(pr["target_asset_id"])
            asset_sku[tgt] = sku
            for rid in refs:
                asset_sku[rid] = sku
                if rid not in sku_refs[sku]:
                    sku_refs[sku].append(rid)

        tasks: list[StageTaskInput] = []
        for pr in pair_rows:
            pid = str(pr["pair_id"])
            sku = str(pr["sku_id"])
            refs = list(json.loads(str(pr["reference_asset_ids_json"])))
            tgt = str(pr["target_asset_id"])
            all_aids = tuple(dict.fromkeys([*refs, tgt]))
            all_shas = tuple(dict.fromkeys([sha_by_asset[a] for a in all_aids if a in sha_by_asset]))
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=pid,
                    input_content_hashes=all_shas,
                    dependency_keys={
                        "preprocess_asset_readiness": all_aids,
                        "preprocess_fingerprint": all_shas,
                    },
                    metadata={"pair_id": pid, "sku_id": sku, "refs": refs, "target": tgt},
                    payload={
                        "pair_id": pid,
                        "batch_id": str(pr["batch_id"]),
                        "sku_id": sku,
                        "reference_asset_ids": refs,
                        "target_asset_id": tgt,
                        "asset_content_map": {a: sha_by_asset[a] for a in all_aids if a in sha_by_asset},
                        "asset_sku_map": {a: asset_sku.get(a) for a in all_aids},
                        "sku_reference_pool": sorted(sku_refs.get(sku, [])),
                    },
                )
            )
        return tasks

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        pid = str(task_input.payload["pair_id"])
        batch_id = str(task_input.payload["batch_id"])
        sku_id = str(task_input.payload["sku_id"])
        refs = list(task_input.payload["reference_asset_ids"])
        tgt = str(task_input.payload["target_asset_id"])

        asset_readiness: dict[str, dict[str, Any]] = {}
        supporting_asset_arts: dict[str, str] = {}
        for art in ctx.upstream_artifacts.get("preprocess_asset_readiness", ()):
            doc = json.loads(ctx.cache.resolve_artifact_path(art.artifact_path).read_text(encoding="utf-8"))
            aid = str(doc["entity_id"])
            asset_readiness[aid] = doc
            supporting_asset_arts[aid] = art.artifact_path

        pixel_by_content: dict[str, str] = {}
        for art in ctx.upstream_artifacts.get("preprocess_fingerprint", ()):
            doc = json.loads(ctx.cache.resolve_artifact_path(art.artifact_path).read_text(encoding="utf-8"))
            if doc.get("pixel_hash_sha256"):
                pixel_by_content[str(doc["content_sha256"])] = str(doc["pixel_hash_sha256"])

        sku_ready_refs = [
            r
            for r in task_input.payload["sku_reference_pool"]
            if asset_readiness.get(r, {}).get("decision") == ReadinessDecision.READY_FOR_ANNOTATION.value
        ]

        eval_doc = evaluate_pair_readiness(
            pair_id=pid,
            sku_id=sku_id,
            reference_asset_ids=refs,
            target_asset_id=tgt,
            asset_readiness_by_id=asset_readiness,
            asset_content_by_id=dict(task_input.payload["asset_content_map"]),
            pixel_hash_by_content=pixel_by_content,
            asset_sku_by_id=dict(task_input.payload["asset_sku_map"]),
            sku_ready_reference_ids=sku_ready_refs,
        )
        eval_doc["supporting_artifacts"] = {"asset_readiness": supporting_asset_arts}
        eval_doc["relevant_configuration"] = self.relevant_config(ctx.stage_config)

        cfg_hash = canonical_hash(eval_doc["relevant_configuration"])
        dec_id = f"dec_{canonical_hash({'b': batch_id, 't': 'pair', 'id': pid, 'c': cfg_hash})[:20]}"
        ctx.registry.upsert_readiness_decision(
            decision_id=dec_id,
            batch_id=batch_id,
            entity_type="pair",
            entity_id=pid,
            decision=eval_doc["decision"],
            reason_codes=eval_doc["reason_codes"],
            supporting_artifacts=eval_doc["supporting_artifacts"],
            relevant_config_hash=cfg_hash,
            unresolved_checks=eval_doc["unresolved_checks"],
        )

        data = (canonical_serialize(eval_doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="pair_readiness",
                    data=data,
                    extension="json",
                    metadata={"decision": eval_doc["decision"]},
                ),
            ),
            metrics={"decision": eval_doc["decision"]},
        )

