"""Corpus-level incremental duplicate candidate discovery DAG stage."""

from __future__ import annotations

import collections
import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ...core.hashing import canonical_serialize
from ...core.registry import ProcessingRegistry
from ...core.schemas import ExecutionScope
from ...core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageResult,
    StageTaskInput,
)
from ..contracts import DeduplicationConfig, PerceptualHashConfig
from ..deduplication.candidates import classify_duplicate_candidates
from ..deduplication.index import IncrementalDuplicateIndex
from .inspect import load_batch_content_rows


def _load_assets_by_content_with_sku(
    registry: ProcessingRegistry, batch_ids: Sequence[str]
) -> dict[str, list[dict[str, Any]]]:
    placeholders = ",".join("?" * len(batch_ids))
    conn = registry.connect()
    asset_rows = conn.execute(
        f"""
        SELECT asset_id, content_sha256, asset_type, storage_root_id, source_batch_id
        FROM assets
        WHERE source_batch_id IN ({placeholders})
        ORDER BY asset_id
        """,
        list(batch_ids),
    ).fetchall()

    # Map asset_id -> sku_id via pairs + pair_references (authoritative structural SKU links)
    sku_by_asset: dict[str, str] = {}
    for r in conn.execute("SELECT target_asset_id, sku_id FROM pairs"):
        sku_by_asset[str(r["target_asset_id"])] = str(r["sku_id"])
    for r in conn.execute(
        "SELECT pr.asset_id, p.sku_id FROM pair_references pr JOIN pairs p ON pr.pair_id = p.pair_id"
    ):
        sku_by_asset.setdefault(str(r["asset_id"]), str(r["sku_id"]))

    grouped: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)
    for r in asset_rows:
        aid = str(r["asset_id"])
        grouped[str(r["content_sha256"])].append(
            {
                "asset_id": aid,
                "asset_type": str(r["asset_type"]),
                "storage_root_id": str(r["storage_root_id"]),
                "source_batch_id": str(r["source_batch_id"]),
                "sku_id": sku_by_asset.get(aid),
            }
        )
    return dict(grouped)


class DuplicateDiscoveryStage(Stage):
    """Dataset-scope stage comparing indexed fingerprints to discover duplicate candidates."""

    stage_name = "preprocess_deduplicate"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_DATASET
    dependencies = ("preprocess_fingerprint",)
    relevant_config_keys = (
        "algorithm",
        "hash_size",
        "implementation_version",
        "threshold_version",
        "near_duplicate_max_distance",
        "strict_duplicate_max_distance",
        "max_cluster_size_report",
    )

    def __init__(self, batch_ids: Sequence[str], *, scope_id: str | None = None) -> None:
        self.batch_ids = tuple(sorted(batch_ids))
        self.scope_id = scope_id or ("corpus:" + "+".join(self.batch_ids))

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        rows = load_batch_content_rows(registry, self.batch_ids)
        if not rows:
            return []
        hashes = tuple(str(r["content_sha256"]) for r in rows)
        # Include logical asset membership count so adding an exact-file duplicate asset triggers candidate update
        assets_by_c = _load_assets_by_content_with_sku(registry, self.batch_ids)
        asset_sig = [
            (sha, [(a["asset_id"], a["sku_id"], a["asset_type"]) for a in assets_by_c.get(sha, [])])
            for sha in hashes
        ]
        return [
            StageTaskInput(
                scope=self.scope,
                entity_id=self.scope_id,
                input_content_hashes=hashes,
                dependency_keys={"preprocess_fingerprint": hashes},
                metadata={"batch_ids": list(self.batch_ids), "asset_membership": asset_sig},
                payload={"content_hashes": list(hashes)},
            )
        ]

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        ph_cfg = PerceptualHashConfig(
            algorithm=str(ctx.stage_config.get("algorithm", "dhash")),
            hash_size=int(ctx.stage_config.get("hash_size", 8)),
            implementation_version=str(ctx.stage_config.get("implementation_version", "1.0.0")),
        )
        dedup_cfg = DeduplicationConfig(
            threshold_version=str(ctx.stage_config.get("threshold_version", "1.0.0")),
            near_duplicate_max_distance=int(ctx.stage_config.get("near_duplicate_max_distance", 5)),
            strict_duplicate_max_distance=int(ctx.stage_config.get("strict_duplicate_max_distance", 2)),
            max_cluster_size_report=int(ctx.stage_config.get("max_cluster_size_report", 50)),
        )

        content_hashes = list(task_input.payload["content_hashes"])
        # Ensure all upstream cached fingerprints are present in SQLite content_fingerprints
        # (handles cache-hit reruns after DB table reset or cross-batch index sync)
        existing_rows = {
            r["content_sha256"]
            for r in ctx.registry.list_content_fingerprints(
                algorithm=ph_cfg.algorithm,
                hash_size=ph_cfg.hash_size,
                implementation_version=ph_cfg.implementation_version,
                content_hashes=content_hashes,
            )
        }
        for art in ctx.upstream_artifacts.get("preprocess_fingerprint", ()):
            doc = json.loads(ctx.cache.resolve_artifact_path(art.artifact_path).read_text(encoding="utf-8"))
            sha = doc.get("content_sha256")
            if sha and sha not in existing_rows and doc.get("status") == "OK":
                ctx.registry.upsert_content_fingerprint(
                    content_sha256=sha,
                    algorithm=str(doc["perceptual_algorithm"]),
                    hash_size=int(doc["perceptual_hash_size"]),
                    implementation_version=str(doc["perceptual_version"]),
                    pixel_hash_sha256=str(doc["pixel_hash_sha256"]),
                    pixel_hash_mode=str(doc["pixel_hash_mode"]),
                    pixel_hash_version=str(doc["pixel_hash_version"]),
                    perceptual_hash_hex=str(doc["perceptual_hash_hex"]),
                    input_fingerprint=art.input_fingerprint,
                )

        index = IncrementalDuplicateIndex(ctx.registry, ph_cfg, dedup_cfg)
        entries = index.load_entries(content_hashes=content_hashes)
        matches, comparisons = index.find_matches(entries)
        assets_by_content = _load_assets_by_content_with_sku(ctx.registry, self.batch_ids)

        candidates, clusters = classify_duplicate_candidates(
            matches=matches,
            assets_by_content=assets_by_content,
            phash_config=ph_cfg,
            dedup_config=dedup_cfg,
        )

        # Persist active candidate edges in SQLite (preserving historical versions with is_active=0)
        ctx.registry.sync_duplicate_candidates(
            algorithm=ph_cfg.algorithm,
            hash_size=ph_cfg.hash_size,
            threshold_version=dedup_cfg.threshold_version,
            candidates=candidates,
        )

        type_counts = dict(collections.Counter(c["candidate_type"] for c in candidates))
        scope_counts: collections.Counter[str] = collections.Counter()
        for c in candidates:
            for sc in c["relationship_scopes"]:
                scope_counts[sc] += 1

        payload_doc = {
            "schema_version": self.output_schema_version,
            "scope_id": self.scope_id,
            "indexed_content_count": len(entries),
            "comparisons_performed": comparisons,
            "algorithm": ph_cfg.algorithm,
            "hash_size": ph_cfg.hash_size,
            "threshold_version": dedup_cfg.threshold_version,
            "near_duplicate_max_distance": dedup_cfg.near_duplicate_max_distance,
            "candidate_count": len(candidates),
            "candidate_type_counts": type_counts,
            "relationship_scope_counts": dict(sorted(scope_counts.items())),
            "cluster_count": len(clusters),
            "candidates": candidates,
            "clusters": clusters,
        }
        data = (canonical_serialize(payload_doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="duplicate_candidates",
                    data=data,
                    extension="json",
                    metadata={
                        "candidate_count": len(candidates),
                        "comparisons_performed": comparisons,
                    },
                ),
            ),
            metrics={"candidate_count": len(candidates), "comparisons_performed": comparisons},
        )

