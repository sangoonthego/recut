"""Conservative canonical identity reconciliation for products, assets, and pairs."""

from __future__ import annotations

import json
import re

from ..core.hashing import hash_bytes_sha256
from ..core.registry import ProcessingRegistry
from ..core.schemas import AssetType, QualityStatus
from ..storage.object_store import BronzeObjectStore
from .contracts import (
    ConflictDetail,
    DiscoveredBatch,
    IngestionAction,
    PlannedRecord,
    ValidationReport,
)

_SAFE_SEGMENT_RE = re.compile(r"[^A-Za-z0-9._-]+")


def make_canonical_id(source_namespace: str, source_local_id: str) -> str:
    """Create a deterministic, collision-free namespaced canonical identifier."""
    ns = _SAFE_SEGMENT_RE.sub("_", source_namespace.strip()).strip("_") or "src"
    local = _SAFE_SEGMENT_RE.sub("_", source_local_id.strip()).strip("_") or "item"
    candidate = f"{ns}:{local}"
    if len(candidate) <= 120:
        return candidate
    digest = hash_bytes_sha256(f"{source_namespace}:{source_local_id}".encode("utf-8"))[:16]
    return f"{ns[:32]}:{local[:64]}_{digest}"


def _norm_opt(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped.lower() if stripped else None


class IdentityReconciler:
    """Resolve source-local IDs against existing canonical registry records conservatively.

    Rules:
      - Never silently overwrite conflicting existing canonical records.
      - Never auto-merge products across namespaces solely because brand & product_name match;
        instead keep them separate and record explicit non-blocking RECONCILIATION_CANDIDATE entries.
      - Adding new references to an existing product never rewrites existing pairs.
    """

    def __init__(self, registry: ProcessingRegistry, object_store: BronzeObjectStore) -> None:
        self.registry = registry
        self.object_store = object_store

    def reconcile(
        self,
        batch: DiscoveredBatch,
        validation: ValidationReport,
    ) -> tuple[list[PlannedRecord], list[ConflictDetail], dict[tuple[str, str], str], int]:
        planned: list[PlannedRecord] = []
        conflicts: list[ConflictDetail] = []
        canonical_map: dict[tuple[str, str], str] = {}
        namespace = batch.source_namespace

        # Index which local assets are referenced by pairs in this batch
        paired_assets: set[str] = set()
        for pair in batch.pairs:
            paired_assets.update(pair.reference_local_ids)
            paired_assets.add(pair.target_local_id)

        # 1. Reconcile Products
        for prod in batch.products:
            mapped_id = self.registry.resolve_source_mapping(namespace, "product", prod.sku_local_id)
            canonical_sku = mapped_id or make_canonical_id(namespace, prod.sku_local_id)
            canonical_map[("product", prod.sku_local_id)] = canonical_sku

            existing = self.registry.get_product(canonical_sku)
            if existing is not None:
                # Compare conservative identity fields (packaging/formulation/volume/brand/name/category)
                existing_sig = {
                    "brand": _norm_opt(existing["brand"]),
                    "product_name": _norm_opt(existing["product_name"]),
                    "category": _norm_opt(existing["category"]),
                    "formulation": _norm_opt(existing["formulation"]),
                    "volume": _norm_opt(existing["volume"]),
                    "packaging_version": _norm_opt(existing["packaging_version"]),
                }
                incoming_sig = {
                    "brand": _norm_opt(prod.brand),
                    "product_name": _norm_opt(prod.product_name),
                    "category": _norm_opt(prod.category.value),
                    "formulation": _norm_opt(prod.formulation),
                    "volume": _norm_opt(prod.volume),
                    "packaging_version": _norm_opt(prod.packaging_version),
                }
                if existing_sig != incoming_sig:
                    conflicts.append(
                        ConflictDetail(
                            conflict_type="PRODUCT_CONFLICT",
                            entity_type="product",
                            source_namespace=namespace,
                            source_local_id=prod.sku_local_id,
                            canonical_id=canonical_sku,
                            detail=(
                                f"Incoming product {prod.sku_local_id!r} conflicts with existing "
                                f"canonical product {canonical_sku!r}"
                            ),
                            blocking=True,
                            existing_snapshot=existing_sig,
                            incoming_snapshot=incoming_sig,
                        )
                    )
                    planned.append(
                        PlannedRecord(
                            entity_type="product",
                            source_local_id=prod.sku_local_id,
                            canonical_id=canonical_sku,
                            actions=(IngestionAction.PRODUCT_CONFLICT,),
                            note="Preserving existing canonical product; conflict recorded",
                        )
                    )
                else:
                    planned.append(
                        PlannedRecord(
                            entity_type="product",
                            source_local_id=prod.sku_local_id,
                            canonical_id=canonical_sku,
                            actions=(IngestionAction.EXISTING_SOURCE_RECORD,),
                        )
                    )
            else:
                # Check brand+name matches across other canonical products without auto-merging
                if prod.brand.lower() != "unknown" and prod.product_name.lower() != "unknown":
                    similar = self.registry.find_products_by_brand_and_name(prod.brand, prod.product_name)
                    other_matches = [p for p in similar if str(p["sku_id"]) != canonical_sku]
                    if other_matches:
                        conflicts.append(
                            ConflictDetail(
                                conflict_type="RECONCILIATION_CANDIDATE",
                                entity_type="product",
                                source_namespace=namespace,
                                source_local_id=prod.sku_local_id,
                                canonical_id=canonical_sku,
                                detail=(
                                    f"New product {canonical_sku!r} shares brand+name with existing "
                                    f"{[m['sku_id'] for m in other_matches]}; kept separate pending explicit reconciliation"
                                ),
                                blocking=False,
                                existing_snapshot={
                                    "matching_canonical_skus": [m["sku_id"] for m in other_matches]
                                },
                                incoming_snapshot={
                                    "brand": prod.brand,
                                    "product_name": prod.product_name,
                                    "volume": prod.volume,
                                    "formulation": prod.formulation,
                                    "packaging_version": prod.packaging_version,
                                },
                            )
                        )
                planned.append(
                    PlannedRecord(
                        entity_type="product",
                        source_local_id=prod.sku_local_id,
                        canonical_id=canonical_sku,
                        actions=(IngestionAction.NEW_SOURCE_RECORD,),
                    )
                )

        # 2. Reconcile Assets & Physical Content Objects
        seen_new_hashes_in_batch: set[str] = set()
        bytes_to_stage = 0

        for asset in batch.assets:
            aid = asset.source_local_id
            metrics = validation.asset_metrics.get(aid)
            if metrics is None:
                planned.append(
                    PlannedRecord(
                        entity_type="asset",
                        source_local_id=aid,
                        canonical_id=None,
                        actions=(IngestionAction.INVALID_RECORD,),
                        note="Failed validation",
                    )
                )
                continue

            sha = metrics.actual_sha256
            mapped_asset_id = self.registry.resolve_source_mapping(namespace, "asset", aid)
            canonical_asset_id = mapped_asset_id or make_canonical_id(namespace, aid)
            canonical_map[("asset", aid)] = canonical_asset_id

            actions: list[IngestionAction] = []

            # Physical content classification (registry + Bronze object store)
            existing_obj = self.registry.get_content_object(sha)
            bronze_ok, bronze_reason = self.object_store.verify_object(sha)

            if existing_obj is not None and bronze_ok:
                actions.append(IngestionAction.EXISTING_CONTENT)
            elif existing_obj is not None and not bronze_ok:
                # Existing DB record whose Bronze object is missing or corrupted -> repair!
                conflicts.append(
                    ConflictDetail(
                        conflict_type="CORRUPTED_OBJECT",
                        entity_type="content_object",
                        source_namespace=namespace,
                        source_local_id=aid,
                        canonical_id=sha,
                        detail=f"Canonical Bronze object {sha} failed verification ({bronze_reason}); scheduled for repair",
                        blocking=False,
                    )
                )
                if sha not in seen_new_hashes_in_batch:
                    actions.append(IngestionAction.NEW_CONTENT)
                    seen_new_hashes_in_batch.add(sha)
                    bytes_to_stage += metrics.actual_file_size_bytes
                else:
                    actions.append(IngestionAction.EXISTING_CONTENT)
            elif sha in seen_new_hashes_in_batch:
                actions.append(IngestionAction.EXISTING_CONTENT)
            else:
                actions.append(IngestionAction.NEW_CONTENT)
                seen_new_hashes_in_batch.add(sha)
                bytes_to_stage += metrics.actual_file_size_bytes

            # Logical asset identity classification
            existing_asset = self.registry.get_asset(canonical_asset_id)
            if existing_asset is not None:
                if str(existing_asset["content_sha256"]) != sha:
                    conflicts.append(
                        ConflictDetail(
                            conflict_type="ASSET_CONTENT_CONFLICT",
                            entity_type="asset",
                            source_namespace=namespace,
                            source_local_id=aid,
                            canonical_id=canonical_asset_id,
                            detail=(
                                f"Asset {canonical_asset_id!r} already exists with content_sha256="
                                f"{existing_asset['content_sha256']}, incoming has {sha}"
                            ),
                            blocking=True,
                            existing_snapshot={"content_sha256": existing_asset["content_sha256"]},
                            incoming_snapshot={"content_sha256": sha},
                        )
                    )
                    actions.append(IngestionAction.INVALID_RECORD)
                else:
                    # Check non-content metadata differences
                    meta_changed = (
                        str(existing_asset["asset_type"]) != asset.asset_type.value
                        or str(existing_asset["quality_status"]) != asset.quality_status.value
                    )
                    if meta_changed:
                        actions.append(IngestionAction.METADATA_CHANGED)
                    else:
                        actions.append(IngestionAction.EXISTING_SOURCE_RECORD)
            else:
                actions.append(IngestionAction.NEW_SOURCE_RECORD)

            if asset.asset_type == AssetType.QUARANTINE or asset.quality_status == QualityStatus.QUARANTINED:
                actions.append(IngestionAction.QUARANTINED)
            elif asset.asset_type == AssetType.UNPAIRED_TARGET or (
                aid not in paired_assets and asset.sku_local_id is None
            ):
                actions.append(IngestionAction.UNPAIRED)

            planned.append(
                PlannedRecord(
                    entity_type="asset",
                    source_local_id=aid,
                    canonical_id=canonical_asset_id,
                    actions=tuple(actions),
                    content_sha256=sha,
                )
            )

        # 3. Reconcile Reference-Target Pairs
        for pair in batch.pairs:
            pid = pair.pair_local_id
            mapped_pair_id = self.registry.resolve_source_mapping(namespace, "pair", pid)
            canonical_pair_id = mapped_pair_id or make_canonical_id(namespace, pid)
            canonical_map[("pair", pid)] = canonical_pair_id

            resolved_sku = (
                canonical_map.get(("product", pair.sku_local_id))
                or self.registry.resolve_source_mapping(namespace, "product", pair.sku_local_id)
                or make_canonical_id(namespace, pair.sku_local_id)
            )
            resolved_refs = [
                canonical_map.get(("asset", r))
                or self.registry.resolve_source_mapping(namespace, "asset", r)
                or make_canonical_id(namespace, r)
                for r in pair.reference_local_ids
            ]
            resolved_target = (
                canonical_map.get(("asset", pair.target_local_id))
                or self.registry.resolve_source_mapping(namespace, "asset", pair.target_local_id)
                or make_canonical_id(namespace, pair.target_local_id)
            )

            existing_pair = self.registry.get_pair(canonical_pair_id)
            if existing_pair is not None:
                existing_refs = json.loads(str(existing_pair["reference_asset_ids_json"]))
                if (
                    str(existing_pair["sku_id"]) != resolved_sku
                    or existing_refs != resolved_refs
                    or str(existing_pair["target_asset_id"]) != resolved_target
                ):
                    conflicts.append(
                        ConflictDetail(
                            conflict_type="PAIR_CONFLICT",
                            entity_type="pair",
                            source_namespace=namespace,
                            source_local_id=pid,
                            canonical_id=canonical_pair_id,
                            detail=(
                                f"Pair {canonical_pair_id!r} conflicts with existing pair membership "
                                f"(refs/target/sku changed); existing pair preserved"
                            ),
                            blocking=True,
                            existing_snapshot={
                                "sku_id": existing_pair["sku_id"],
                                "reference_asset_ids": existing_refs,
                                "target_asset_id": existing_pair["target_asset_id"],
                            },
                            incoming_snapshot={
                                "sku_id": resolved_sku,
                                "reference_asset_ids": resolved_refs,
                                "target_asset_id": resolved_target,
                            },
                        )
                    )
                    planned.append(
                        PlannedRecord(
                            entity_type="pair",
                            source_local_id=pid,
                            canonical_id=canonical_pair_id,
                            actions=(IngestionAction.PAIR_CONFLICT,),
                            note="Preserving existing canonical pair; conflict recorded",
                        )
                    )
                else:
                    planned.append(
                        PlannedRecord(
                            entity_type="pair",
                            source_local_id=pid,
                            canonical_id=canonical_pair_id,
                            actions=(IngestionAction.EXISTING_SOURCE_RECORD,),
                        )
                    )
            else:
                planned.append(
                    PlannedRecord(
                        entity_type="pair",
                        source_local_id=pid,
                        canonical_id=canonical_pair_id,
                        actions=(IngestionAction.NEW_SOURCE_RECORD,),
                    )
                )

        return planned, conflicts, canonical_map, bytes_to_stage
