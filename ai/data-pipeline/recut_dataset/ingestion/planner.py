"""Read-only deterministic ingestion planner classifying actions and batch conflicts."""

from __future__ import annotations

import collections

from ..core.registry import ProcessingRegistry
from ..storage.object_store import BronzeObjectStore
from .contracts import (
    ConflictDetail,
    DiscoveredBatch,
    IngestionAction,
    IngestionPlan,
    ValidationReport,
)
from .reconciler import IdentityReconciler
from .validator import IngestionValidator


class IngestionPlanner:
    """Produce a deterministic, strictly read-only IngestionPlan prior to batch execution."""

    def __init__(
        self,
        registry: ProcessingRegistry,
        object_store: BronzeObjectStore,
        validator: IngestionValidator | None = None,
        reconciler: IdentityReconciler | None = None,
    ) -> None:
        self.registry = registry
        self.object_store = object_store
        self.validator = validator or IngestionValidator()
        self.reconciler = reconciler or IdentityReconciler(registry, object_store)

    def _existing_local_ids(self, source_namespace: str, entity_type: str) -> set[str]:
        if not self.registry.db_path.is_file():
            return set()
        try:
            rows = self.registry.connect().execute(
                """
                SELECT source_local_id FROM source_mappings
                WHERE source_namespace = ? AND entity_type = ?
                """,
                (source_namespace, entity_type),
            ).fetchall()
            return {str(r["source_local_id"]) for r in rows}
        except Exception:
            return set()

    def build_plan(self, batch: DiscoveredBatch) -> IngestionPlan:
        """Validate, reconcile, and classify all incoming records without mutating state."""
        known_skus = self._existing_local_ids(batch.source_namespace, "product")
        known_assets = self._existing_local_ids(batch.source_namespace, "asset")
        validation = self.validator.validate(
            batch,
            known_sku_local_ids=known_skus,
            known_asset_local_ids=known_assets,
        )

        # Check batch-level replay vs conflict state
        existing_batch = self.registry.get_batch(batch.batch_id) if self.registry.db_path.is_file() else None
        is_idempotent_replay = False
        batch_conflict: ConflictDetail | None = None

        if existing_batch is not None and str(existing_batch["ingestion_status"]) == "completed":
            existing_csum = existing_batch.get("manifest_checksum")
            if existing_csum == batch.manifest_checksum:
                is_idempotent_replay = True
            else:
                batch_conflict = ConflictDetail(
                    conflict_type="BATCH_CHECKSUM_MISMATCH",
                    entity_type="batch",
                    source_namespace=batch.source_namespace,
                    source_local_id=batch.batch_id,
                    canonical_id=batch.batch_id,
                    detail=(
                        f"Completed batch {batch.batch_id!r} already exists with manifest_checksum="
                        f"{existing_csum}, refusing conflicting manifest_checksum={batch.manifest_checksum}"
                    ),
                    blocking=True,
                    existing_snapshot={"manifest_checksum": existing_csum},
                    incoming_snapshot={"manifest_checksum": batch.manifest_checksum},
                )

        if self.registry.db_path.is_file():
            planned_records, conflicts, canonical_map, bytes_to_stage = self.reconciler.reconcile(
                batch, validation
            )
        else:
            # Uninitialized DB read-only dry-run fallback: classify without touching DB
            planned_records, conflicts, canonical_map, bytes_to_stage = self._plan_uninitialized(
                batch, validation
            )

        if batch_conflict is not None:
            conflicts = [batch_conflict, *conflicts]

        action_counter: collections.Counter[str] = collections.Counter()
        for rec in planned_records:
            for act in rec.actions:
                action_counter[act.value] += 1

        has_blocking_conflict = any(c.blocking for c in conflicts)
        # On idempotent replay, if all objects are valid and no blocking conflict, bytes_to_stage is 0
        if is_idempotent_replay and bytes_to_stage > 0:
            # A previously completed batch had a corrupted/missing Bronze object -> allow repair!
            is_idempotent_replay = False

        can_proceed = validation.valid and (batch_conflict is None) and (not has_blocking_conflict)
        return IngestionPlan(
            batch_id=batch.batch_id,
            source_type=batch.source_type.value,
            source_namespace=batch.source_namespace,
            source_identifier=batch.source_identifier,
            manifest_checksum=batch.manifest_checksum,
            is_idempotent_replay=is_idempotent_replay,
            batch_conflict=batch_conflict,
            can_proceed=can_proceed,
            bytes_to_stage=bytes_to_stage,
            action_counts=dict(sorted(action_counter.items())),
            planned_records=tuple(planned_records),
            conflicts=tuple(conflicts),
            validation=validation,
            canonical_id_map=canonical_map,
        )

    def _plan_uninitialized(
        self, batch: DiscoveredBatch, validation: ValidationReport
    ) -> tuple[list, list, dict, int]:
        from .reconciler import make_canonical_id
        from .contracts import PlannedRecord

        planned = []
        cmap: dict[tuple[str, str], str] = {}
        seen_shas: set[str] = set()
        bytes_to_stage = 0
        for prod in batch.products:
            cid = make_canonical_id(batch.source_namespace, prod.sku_local_id)
            cmap[("product", prod.sku_local_id)] = cid
            planned.append(
                PlannedRecord("product", prod.sku_local_id, cid, (IngestionAction.NEW_SOURCE_RECORD,))
            )
        for asset in batch.assets:
            m = validation.asset_metrics.get(asset.source_local_id)
            if m is None:
                planned.append(
                    PlannedRecord("asset", asset.source_local_id, None, (IngestionAction.INVALID_RECORD,))
                )
                continue
            cid = make_canonical_id(batch.source_namespace, asset.source_local_id)
            cmap[("asset", asset.source_local_id)] = cid
            acts = []
            ok, _ = self.object_store.verify_object(m.actual_sha256)
            if ok or m.actual_sha256 in seen_shas:
                acts.append(IngestionAction.EXISTING_CONTENT)
            else:
                acts.append(IngestionAction.NEW_CONTENT)
                seen_shas.add(m.actual_sha256)
                bytes_to_stage += m.actual_file_size_bytes
            acts.append(IngestionAction.NEW_SOURCE_RECORD)
            planned.append(
                PlannedRecord("asset", asset.source_local_id, cid, tuple(acts), content_sha256=m.actual_sha256)
            )
        for pair in batch.pairs:
            cid = make_canonical_id(batch.source_namespace, pair.pair_local_id)
            cmap[("pair", pair.pair_local_id)] = cid
            planned.append(
                PlannedRecord("pair", pair.pair_local_id, cid, (IngestionAction.NEW_SOURCE_RECORD,))
            )
        return planned, [], cmap, bytes_to_stage
