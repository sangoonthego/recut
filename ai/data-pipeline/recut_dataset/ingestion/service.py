"""Transactional, resumable unified ingestion service coordinating the 7-stage lifecycle."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import time
from typing import Any, Callable
import uuid

from ..core.cache import atomic_write_json
from ..core.config import PipelineConfig
from ..core.hashing import canonical_hash
from ..core.registry import ProcessingRegistry
from ..core.schemas import (
    ANNOTATION_SCHEMA_VERSION,
    CANONICAL_SCHEMA_VERSION,
    AcquisitionBatchRecord,
    IngestionStatus,
)
from ..storage.object_store import BronzeObjectStore, StagedObjectResult
from .adapters.base import SourceAdapter
from .contracts import (
    DiscoveredBatch,
    IngestionAction,
    IngestionPlan,
    IngestionResult,
    IngestionState,
)
from .planner import IngestionPlanner
from .reconciler import IdentityReconciler, make_canonical_id
from .validator import IngestionValidator


class IngestionService:
    """Coordinate DISCOVER -> PLAN -> VALIDATE -> STAGE_OBJECTS -> COMMIT_REGISTRY -> VERIFY -> COMPLETE.

    Zero source-specific branching lives here: all source formats are normalized behind `SourceAdapter`.
    """

    def __init__(
        self,
        config: PipelineConfig,
        registry: ProcessingRegistry,
        object_store: BronzeObjectStore,
        *,
        min_free_disk_bytes: int = 512 * 1024 * 1024,
        verify_image_decode: bool = True,
        verify_image_dimensions: bool = True,
    ) -> None:
        self.config = config
        self.registry = registry
        self.object_store = object_store
        self.min_free_disk_bytes = min_free_disk_bytes
        self.validator = IngestionValidator(
            verify_image_decode=verify_image_decode,
            verify_image_dimensions=verify_image_dimensions,
        )
        self.reconciler = IdentityReconciler(registry, object_store)
        self.planner = IngestionPlanner(registry, object_store, self.validator, self.reconciler)

    def plan(self, adapter: SourceAdapter) -> tuple[DiscoveredBatch, IngestionPlan]:
        """Strictly read-only DISCOVER -> VALIDATE -> PLAN."""
        batch = adapter.load()
        plan = self.planner.build_plan(batch)
        return batch, plan

    def ingest(
        self,
        adapter: SourceAdapter,
        *,
        dry_run: bool = False,
        post_stage_hook: Callable[[DiscoveredBatch, dict[str, StagedObjectResult]], None] | None = None,
    ) -> IngestionResult:
        """Execute dry-run planning or full transactional ingestion under ExecutionLock."""
        t_start = time.perf_counter()

        if dry_run:
            t_plan0 = time.perf_counter()
            batch, plan = self.plan(adapter)
            plan_elapsed = time.perf_counter() - t_plan0
            state = IngestionState.PLAN if plan.can_proceed else IngestionState.BLOCKED
            return IngestionResult(
                receipt_id=None,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=state,
                dry_run=True,
                idempotent_replay=plan.is_idempotent_replay,
                duration_seconds=time.perf_counter() - t_start,
                plan_duration_seconds=plan_elapsed,
                stage_objects_duration_seconds=0.0,
                commit_duration_seconds=0.0,
                counts={
                    "discovered_assets": len(batch.assets),
                    "discovered_products": len(batch.products),
                    "discovered_pairs": len(batch.pairs),
                    "discovered_provisional_annotations": len(batch.provisional_annotations),
                    "bytes_to_stage": plan.bytes_to_stage,
                },
                action_counts=plan.action_counts,
                conflicts=plan.conflicts,
                validation=plan.validation,
                error_message=None if plan.can_proceed else "Dry-run plan blocked by validation errors or conflicts",
            )

        # Mutating ingestion requires exclusive process-level ExecutionLock
        with self.registry.execution_lock(operation=f"ingest:{adapter.adapter_name}"):
            return self._ingest_locked(
                adapter,
                t_start=t_start,
                post_stage_hook=post_stage_hook,
            )

    def _ingest_locked(
        self,
        adapter: SourceAdapter,
        *,
        t_start: float,
        post_stage_hook: Callable[[DiscoveredBatch, dict[str, StagedObjectResult]], None] | None,
    ) -> IngestionResult:
        storage_root = self.config.resolve_storage_root()
        for path in self.config.resolve_data_dirs().values():
            path.mkdir(parents=True, exist_ok=True)
        self.object_store.ensure_initialized()

        receipts_dir = storage_root / "bronze" / "receipts"
        manifests_dir = storage_root / "bronze" / "ingestion_manifests"
        receipts_dir.mkdir(parents=True, exist_ok=True)
        manifests_dir.mkdir(parents=True, exist_ok=True)

        # Ensure schema migrated (auto-backs up DB on upgrade) and recover crashed prior receipts safely under lock
        migrations_applied = self.registry.initialize()
        recovered_receipts = self.registry.recover_interrupted_ingestion_receipts()
        cleaned_temps = self.object_store.cleanup_orphaned_temps()
        recovery_info: dict[str, Any] = {
            "migrations_applied": migrations_applied,
            "recovered_interrupted_receipt_ids": recovered_receipts,
            "cleaned_orphaned_object_temps": cleaned_temps,
        }

        # DISCOVER -> VALIDATE -> PLAN
        t_plan0 = time.perf_counter()
        batch, plan = self.plan(adapter)
        plan_elapsed = time.perf_counter() - t_plan0

        receipt_id = f"ing_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}_{uuid.uuid4().hex[:8]}"

        # Handle idempotent replay of an already-completed identical batch
        if plan.is_idempotent_replay:
            integrity = self.registry.verify_integrity()
            reused_objects = len({m.actual_sha256 for m in plan.validation.asset_metrics.values()})
            counts = {
                "discovered_assets": len(batch.assets),
                "discovered_products": len(batch.products),
                "discovered_pairs": len(batch.pairs),
                "new_content_objects": 0,
                "reused_content_objects": reused_objects,
                "repaired_content_objects": 0,
                "new_assets": 0,
                "new_products": 0,
                "new_pairs": 0,
                "new_provisional_annotations": 0,
                "bytes_copied": 0,
            }
            self.registry.create_ingestion_receipt(
                receipt_id=receipt_id,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=IngestionState.COMPLETED.value,
                dry_run=False,
                summary={"idempotent_replay": True, "counts": counts},
            )
            receipt_rel = f"bronze/receipts/{receipt_id}.json"
            result = IngestionResult(
                receipt_id=receipt_id,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=IngestionState.COMPLETED,
                dry_run=False,
                idempotent_replay=True,
                duration_seconds=time.perf_counter() - t_start,
                plan_duration_seconds=plan_elapsed,
                stage_objects_duration_seconds=0.0,
                commit_duration_seconds=0.0,
                counts=counts,
                action_counts=plan.action_counts,
                conflicts=plan.conflicts,
                validation=plan.validation,
                integrity=integrity,
                recovery_info=recovery_info,
                receipt_path=receipt_rel,
            )
            atomic_write_json(storage_root / receipt_rel, result.to_dict(), pretty=True)
            self.registry.update_ingestion_receipt(
                receipt_id=receipt_id,
                state=IngestionState.COMPLETED.value,
                summary=result.to_dict(),
                receipt_path=receipt_rel,
                completed=True,
            )
            return result

        # Block before modifying any production data when validation or conflicts fail
        if not plan.can_proceed:
            # Record conflicts explicitly into ingestion_conflicts (non-destructive; no canonical entity modified)
            for idx, conflict in enumerate(plan.conflicts):
                cid = f"conf_{canonical_hash({'b': batch.batch_id, 'r': receipt_id, 'i': idx, 'c': conflict.to_dict()})[:20]}"
                self.registry.record_ingestion_conflict(
                    conflict_id=cid,
                    batch_id=batch.batch_id,
                    receipt_id=receipt_id,
                    entity_type=conflict.entity_type,
                    source_namespace=conflict.source_namespace,
                    source_local_id=conflict.source_local_id,
                    canonical_id=conflict.canonical_id,
                    conflict_type=conflict.conflict_type,
                    detail=conflict.detail,
                    existing_snapshot=conflict.existing_snapshot,
                    incoming_snapshot=conflict.incoming_snapshot,
                )

            receipt_rel = f"bronze/receipts/{receipt_id}_blocked.json"
            err_msg = (
                plan.batch_conflict.detail
                if plan.batch_conflict is not None
                else (
                    plan.validation.errors[0].message
                    if plan.validation.errors
                    else next((c.detail for c in plan.conflicts if c.blocking), "Ingestion blocked")
                )
            )
            result = IngestionResult(
                receipt_id=receipt_id,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=IngestionState.BLOCKED,
                dry_run=False,
                idempotent_replay=False,
                duration_seconds=time.perf_counter() - t_start,
                plan_duration_seconds=plan_elapsed,
                stage_objects_duration_seconds=0.0,
                commit_duration_seconds=0.0,
                counts={
                    "discovered_assets": len(batch.assets),
                    "discovered_products": len(batch.products),
                    "discovered_pairs": len(batch.pairs),
                    "new_content_objects": 0,
                    "reused_content_objects": 0,
                    "new_assets": 0,
                    "new_products": 0,
                    "new_pairs": 0,
                    "bytes_copied": 0,
                },
                action_counts=plan.action_counts,
                conflicts=plan.conflicts,
                validation=plan.validation,
                recovery_info=recovery_info,
                receipt_path=receipt_rel,
                error_message=err_msg,
            )
            atomic_write_json(storage_root / receipt_rel, result.to_dict(), pretty=True)
            return result

        # Disk-space preflight before staging any physical objects
        disk_preflight = self.object_store.preflight_disk_space(
            plan.bytes_to_stage,
            safety_margin_bytes=self.min_free_disk_bytes,
        )

        # Register batch IN_PROGRESS and open persistent receipt
        self.registry.register_batch(
            AcquisitionBatchRecord(
                batch_id=batch.batch_id,
                source_type=batch.source_type,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                expected_asset_count=len(batch.assets),
                ingestion_status=IngestionStatus.IN_PROGRESS,
            )
        )
        self.registry.create_ingestion_receipt(
            receipt_id=receipt_id,
            batch_id=batch.batch_id,
            source_type=batch.source_type.value,
            source_namespace=batch.source_namespace,
            source_identifier=batch.source_identifier,
            manifest_checksum=batch.manifest_checksum,
            state=IngestionState.STAGE_OBJECTS.value,
            dry_run=False,
            summary={"disk_preflight": disk_preflight},
        )

        # STAGE_OBJECTS: publish unique verified objects atomically to Bronze store
        t_stage0 = time.perf_counter()
        staged_objects: dict[str, StagedObjectResult] = {}
        new_objects_count = 0
        reused_objects_count = 0
        repaired_objects_count = 0
        bytes_copied = 0

        try:
            for asset in batch.assets:
                metrics = plan.validation.asset_metrics[asset.source_local_id]
                sha = metrics.actual_sha256
                if sha in staged_objects:
                    continue
                assert asset.resolved_source_path is not None
                staged = self.object_store.stage_file(
                    asset.resolved_source_path,
                    expected_sha256=sha,
                )
                staged_objects[sha] = staged
                if staged.reused:
                    reused_objects_count += 1
                else:
                    new_objects_count += 1
                    bytes_copied += staged.byte_size
                    if staged.repaired_corrupt:
                        repaired_objects_count += 1

            stage_elapsed = time.perf_counter() - t_stage0

            if post_stage_hook is not None:
                post_stage_hook(batch, staged_objects)

            # COMMIT_REGISTRY: single atomic SQLite transaction
            self.registry.update_ingestion_receipt(
                receipt_id=receipt_id,
                state=IngestionState.COMMIT_REGISTRY.value,
            )
            t_commit0 = time.perf_counter()
            commit_counts = self._commit_batch_transaction(
                batch=batch,
                plan=plan,
                staged_objects=staged_objects,
                receipt_id=receipt_id,
            )
            commit_elapsed = time.perf_counter() - t_commit0

            # VERIFY: check SQLite FKs/integrity and verify all staged Bronze objects exist on disk
            self.registry.update_ingestion_receipt(
                receipt_id=receipt_id,
                state=IngestionState.VERIFY.value,
            )
            integrity = self.registry.verify_integrity()
            if not integrity["ok"]:
                raise RuntimeError(f"Post-commit SQLite integrity verification failed: {integrity}")
            for sha in staged_objects:
                ok, reason = self.object_store.verify_object(sha)
                if not ok:
                    raise RuntimeError(f"Post-commit Bronze object verification failed for {sha}: {reason}")

            # Persist immutable manifest snapshot copy & durable receipt
            manifest_copy_rel = f"bronze/ingestion_manifests/{batch.batch_id}.json"
            atomic_write_json(
                storage_root / manifest_copy_rel,
                {
                    "batch_id": batch.batch_id,
                    "source_type": batch.source_type.value,
                    "source_namespace": batch.source_namespace,
                    "source_identifier": batch.source_identifier,
                    "manifest_checksum": batch.manifest_checksum,
                    "schema_version": batch.schema_version,
                    "expected_counts": batch.expected_counts,
                    "source_metadata": batch.source_metadata,
                },
                pretty=True,
            )

            counts = {
                "discovered_assets": len(batch.assets),
                "discovered_products": len(batch.products),
                "discovered_pairs": len(batch.pairs),
                "new_content_objects": new_objects_count,
                "reused_content_objects": reused_objects_count,
                "repaired_content_objects": repaired_objects_count,
                "bytes_copied": bytes_copied,
                **commit_counts,
            }
            receipt_rel = f"bronze/receipts/{receipt_id}.json"
            result = IngestionResult(
                receipt_id=receipt_id,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=IngestionState.COMPLETED,
                dry_run=False,
                idempotent_replay=False,
                duration_seconds=time.perf_counter() - t_start,
                plan_duration_seconds=plan_elapsed,
                stage_objects_duration_seconds=stage_elapsed,
                commit_duration_seconds=commit_elapsed,
                counts=counts,
                action_counts=plan.action_counts,
                conflicts=plan.conflicts,
                validation=plan.validation,
                integrity=integrity,
                disk_preflight=disk_preflight,
                recovery_info=recovery_info,
                receipt_path=receipt_rel,
            )
            atomic_write_json(storage_root / receipt_rel, result.to_dict(), pretty=True)
            self.registry.update_ingestion_receipt(
                receipt_id=receipt_id,
                state=IngestionState.COMPLETED.value,
                summary=result.to_dict(),
                receipt_path=receipt_rel,
                completed=True,
            )
            return result
        except Exception as exc:
            err_msg = str(exc)
            # Mark receipt FAILED and batch failed (DB transaction already rolled back cleanly)
            self.registry.update_ingestion_receipt(
                receipt_id=receipt_id,
                state=IngestionState.FAILED.value,
                error_message=err_msg,
                completed=True,
            )
            with self.registry.transaction() as conn:
                conn.execute(
                    """
                    UPDATE ingestion_batches
                    SET ingestion_status = 'failed'
                    WHERE batch_id = ? AND ingestion_status != 'completed'
                    """,
                    (batch.batch_id,),
                )
            receipt_rel = f"bronze/receipts/{receipt_id}_failed.json"
            result = IngestionResult(
                receipt_id=receipt_id,
                batch_id=batch.batch_id,
                source_type=batch.source_type.value,
                source_namespace=batch.source_namespace,
                source_identifier=batch.source_identifier,
                manifest_checksum=batch.manifest_checksum,
                state=IngestionState.FAILED,
                dry_run=False,
                idempotent_replay=False,
                duration_seconds=time.perf_counter() - t_start,
                plan_duration_seconds=plan_elapsed,
                stage_objects_duration_seconds=time.perf_counter() - t_stage0,
                commit_duration_seconds=0.0,
                counts={
                    "discovered_assets": len(batch.assets),
                    "discovered_products": len(batch.products),
                    "discovered_pairs": len(batch.pairs),
                    "new_content_objects": new_objects_count,
                    "reused_content_objects": reused_objects_count,
                    "repaired_content_objects": repaired_objects_count,
                    "bytes_copied": bytes_copied,
                    "new_assets": 0,
                    "new_products": 0,
                    "new_pairs": 0,
                    "new_provisional_annotations": 0,
                },
                action_counts=plan.action_counts,
                conflicts=plan.conflicts,
                validation=plan.validation,
                disk_preflight=disk_preflight,
                recovery_info=recovery_info,
                receipt_path=receipt_rel,
                error_message=err_msg,
            )
            atomic_write_json(storage_root / receipt_rel, result.to_dict(), pretty=True)
            return result

    def _commit_batch_transaction(
        self,
        *,
        batch: DiscoveredBatch,
        plan: IngestionPlan,
        staged_objects: dict[str, StagedObjectResult],
        receipt_id: str,
    ) -> dict[str, int]:
        now = datetime.now(timezone.utc).isoformat()
        namespace = batch.source_namespace
        cmap = plan.canonical_id_map
        new_products = 0
        new_assets = 0
        new_pairs = 0
        new_annotations = 0

        with self.registry.transaction() as conn:
            # 1. Upsert physical content objects pointing to immutable Bronze store paths
            for asset in batch.assets:
                m = plan.validation.asset_metrics[asset.source_local_id]
                staged = staged_objects[m.actual_sha256]
                conn.execute(
                    """
                    INSERT INTO content_objects (
                        content_sha256, media_type, width, height, file_size_bytes,
                        canonical_storage_path, first_seen_at, schema_version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(content_sha256) DO UPDATE SET
                        canonical_storage_path = excluded.canonical_storage_path
                    """,
                    (
                        m.actual_sha256,
                        asset.declared_media_type,
                        m.actual_width,
                        m.actual_height,
                        m.actual_file_size_bytes,
                        staged.relative_object_path,
                        asset.acquired_at.isoformat(),
                        CANONICAL_SCHEMA_VERSION,
                    ),
                )
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, 'content_object', ?, ?, ?, ?)
                    """,
                    (
                        batch.batch_id,
                        m.actual_sha256,
                        asset.source_local_id,
                        IngestionAction.EXISTING_CONTENT.value if staged.reused else IngestionAction.NEW_CONTENT.value,
                        now,
                    ),
                )

            # 2. Insert products + source_mappings + batch_memberships (never overwrite conflicts)
            for prod in batch.products:
                canonical_sku = cmap.get(("product", prod.sku_local_id)) or make_canonical_id(
                    namespace, prod.sku_local_id
                )
                existing_p = conn.execute(
                    "SELECT sku_id FROM products WHERE sku_id = ?", (canonical_sku,)
                ).fetchone()
                if existing_p is None:
                    conn.execute(
                        """
                        INSERT INTO products (
                            sku_id, product_family_id, category, product_subtype,
                            brand, product_name, formulation, volume, packaging_version,
                            identity_evidence_json, verification_status, schema_version,
                            created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            canonical_sku,
                            prod.product_family_id,
                            prod.category.value,
                            prod.product_subtype,
                            prod.brand,
                            prod.product_name,
                            prod.formulation,
                            prod.volume,
                            prod.packaging_version,
                            json.dumps(list(prod.identity_evidence), sort_keys=True),
                            prod.verification_status.value,
                            CANONICAL_SCHEMA_VERSION,
                            now,
                            now,
                        ),
                    )
                    new_products += 1
                    p_action = IngestionAction.NEW_SOURCE_RECORD.value
                else:
                    p_action = IngestionAction.EXISTING_SOURCE_RECORD.value

                conn.execute(
                    """
                    INSERT OR IGNORE INTO source_mappings (
                        source_namespace, entity_type, source_local_id, canonical_id, first_batch_id, created_at
                    ) VALUES (?, 'product', ?, ?, ?, ?)
                    """,
                    (namespace, prod.sku_local_id, canonical_sku, batch.batch_id, now),
                )
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, 'product', ?, ?, ?, ?)
                    """,
                    (batch.batch_id, canonical_sku, prod.sku_local_id, p_action, now),
                )

            # 3. Insert logical assets preserving source-relative storage_path and full provenance
            for asset in batch.assets:
                m = plan.validation.asset_metrics[asset.source_local_id]
                canonical_aid = cmap.get(("asset", asset.source_local_id)) or make_canonical_id(
                    namespace, asset.source_local_id
                )
                existing_a = conn.execute(
                    "SELECT asset_id FROM assets WHERE asset_id = ?", (canonical_aid,)
                ).fetchone()
                if existing_a is None:
                    conn.execute(
                        """
                        INSERT INTO assets (
                            asset_id, content_sha256, storage_root_id, storage_path,
                            source_batch_id, asset_type, media_type, width, height,
                            file_size_bytes, source_provenance_json, acquired_at,
                            quality_status, training_rights_status, training_approved,
                            schema_version, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            canonical_aid,
                            m.actual_sha256,
                            namespace,
                            asset.source_relative_path.replace("\\", "/"),
                            batch.batch_id,
                            asset.asset_type.value,
                            asset.declared_media_type,
                            m.actual_width,
                            m.actual_height,
                            m.actual_file_size_bytes,
                            json.dumps(asset.provenance.model_dump(mode="json"), sort_keys=True),
                            asset.acquired_at.isoformat(),
                            asset.quality_status.value,
                            asset.training_rights_status.value,
                            1 if asset.training_approved else 0,
                            CANONICAL_SCHEMA_VERSION,
                            now,
                            now,
                        ),
                    )
                    new_assets += 1
                    a_action = IngestionAction.NEW_SOURCE_RECORD.value
                else:
                    a_action = IngestionAction.EXISTING_SOURCE_RECORD.value

                conn.execute(
                    """
                    INSERT OR IGNORE INTO source_mappings (
                        source_namespace, entity_type, source_local_id, canonical_id, first_batch_id, created_at
                    ) VALUES (?, 'asset', ?, ?, ?, ?)
                    """,
                    (namespace, asset.source_local_id, canonical_aid, batch.batch_id, now),
                )
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, 'asset', ?, ?, ?, ?)
                    """,
                    (batch.batch_id, canonical_aid, asset.source_local_id, a_action, now),
                )

            # 4. Insert reference-target pairs + ordered pair_references
            for pair in batch.pairs:
                canonical_pid = cmap.get(("pair", pair.pair_local_id)) or make_canonical_id(
                    namespace, pair.pair_local_id
                )
                resolved_sku = (
                    cmap.get(("product", pair.sku_local_id))
                    or self.registry.resolve_source_mapping(namespace, "product", pair.sku_local_id)
                    or make_canonical_id(namespace, pair.sku_local_id)
                )
                resolved_refs = [
                    cmap.get(("asset", r))
                    or self.registry.resolve_source_mapping(namespace, "asset", r)
                    or make_canonical_id(namespace, r)
                    for r in pair.reference_local_ids
                ]
                resolved_target = (
                    cmap.get(("asset", pair.target_local_id))
                    or self.registry.resolve_source_mapping(namespace, "asset", pair.target_local_id)
                    or make_canonical_id(namespace, pair.target_local_id)
                )

                existing_pr = conn.execute(
                    "SELECT pair_id FROM pairs WHERE pair_id = ?", (canonical_pid,)
                ).fetchone()
                if existing_pr is None:
                    conn.execute(
                        """
                        INSERT INTO pairs (
                            pair_id, sku_id, reference_asset_ids_json, target_asset_id,
                            pair_type, identity_status, review_status, training_eligibility,
                            schema_version, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            canonical_pid,
                            resolved_sku,
                            json.dumps(resolved_refs),
                            resolved_target,
                            pair.pair_type.value,
                            pair.identity_status.value,
                            pair.review_status.value,
                            pair.training_eligibility.value,
                            CANONICAL_SCHEMA_VERSION,
                            now,
                            now,
                        ),
                    )
                    for ordinal, ref_cid in enumerate(resolved_refs):
                        conn.execute(
                            """
                            INSERT INTO pair_references (pair_id, ref_ordinal, asset_id)
                            VALUES (?, ?, ?)
                            """,
                            (canonical_pid, ordinal, ref_cid),
                        )
                    new_pairs += 1
                    pr_action = IngestionAction.NEW_SOURCE_RECORD.value
                else:
                    pr_action = IngestionAction.EXISTING_SOURCE_RECORD.value

                conn.execute(
                    """
                    INSERT OR IGNORE INTO source_mappings (
                        source_namespace, entity_type, source_local_id, canonical_id, first_batch_id, created_at
                    ) VALUES (?, 'pair', ?, ?, ?, ?)
                    """,
                    (namespace, pair.pair_local_id, canonical_pid, batch.batch_id, now),
                )
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, 'pair', ?, ?, ?, ?)
                    """,
                    (batch.batch_id, canonical_pid, pair.pair_local_id, pr_action, now),
                )

            # 5. Insert provisional producer annotations (idempotent by fingerprint)
            for ann in batch.provisional_annotations:
                etype = ann.entity_type.value
                entity_cid = (
                    cmap.get((etype, ann.entity_local_id))
                    or self.registry.resolve_source_mapping(namespace, etype, ann.entity_local_id)
                    or make_canonical_id(namespace, ann.entity_local_id)
                )
                fp = canonical_hash(
                    {
                        "entity_type": etype,
                        "entity_id": entity_cid,
                        "annotation_level": ann.annotation_level.value,
                        "provider": ann.provider,
                        "model_identifier": ann.model_identifier,
                        "model_revision": ann.model_revision,
                        "prompt_version": ann.prompt_version,
                        "payload": ann.annotation_payload,
                    }
                )
                ann_id = f"ann_{fp[:20]}"
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO annotations (
                        annotation_id, entity_type, entity_id, annotation_level,
                        annotation_payload_json, annotation_schema_version, provider,
                        model_identifier, model_revision, prompt_version, evidence_json,
                        verification_status, input_fingerprint, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ann_id,
                        etype,
                        entity_cid,
                        ann.annotation_level.value,
                        json.dumps(ann.annotation_payload, sort_keys=True),
                        ANNOTATION_SCHEMA_VERSION,
                        ann.provider,
                        ann.model_identifier,
                        ann.model_revision,
                        ann.prompt_version,
                        json.dumps(list(ann.evidence)),
                        ann.verification_status.value,
                        fp,
                        now,
                    ),
                )
                if cur.rowcount > 0:
                    new_annotations += 1

            # 6. Persist non-blocking conflicts (e.g., RECONCILIATION_CANDIDATE, CORRUPTED_OBJECT repair logs)
            for idx, conflict in enumerate(plan.conflicts):
                cid = f"conf_{canonical_hash({'b': batch.batch_id, 'r': receipt_id, 'i': idx, 'c': conflict.to_dict()})[:20]}"
                self.registry.record_ingestion_conflict(
                    conflict_id=cid,
                    batch_id=batch.batch_id,
                    receipt_id=receipt_id,
                    entity_type=conflict.entity_type,
                    source_namespace=conflict.source_namespace,
                    source_local_id=conflict.source_local_id,
                    canonical_id=conflict.canonical_id,
                    conflict_type=conflict.conflict_type,
                    detail=conflict.detail,
                    existing_snapshot=conflict.existing_snapshot,
                    incoming_snapshot=conflict.incoming_snapshot,
                    conn=conn,
                )

            # 7. Seal batch COMPLETED atomically with all data rows
            conn.execute(
                """
                UPDATE ingestion_batches
                SET ingestion_status = 'completed', completed_at = ?, manifest_checksum = ?
                WHERE batch_id = ?
                """,
                (now, batch.manifest_checksum, batch.batch_id),
            )

        return {
            "new_products": new_products,
            "new_assets": new_assets,
            "new_pairs": new_pairs,
            "new_provisional_annotations": new_annotations,
        }
