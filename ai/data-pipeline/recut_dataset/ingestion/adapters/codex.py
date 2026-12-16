"""Codex/Sol immutable snapshot ingestion adapter and read-only live-vs-snapshot delta reporter."""

from __future__ import annotations

import collections
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from ..contracts import (
    BUNDLE_SCHEMA_VERSION,
    DiscoveredBatch,
    ProvisionalAnnotationInput,
    StagedAssetInput,
    StagedPairInput,
    StagedProductInput,
    ValidationIssue,
)
from ...core.hashing import canonical_hash, hash_file_sha256
from ...core.schemas import (
    AnnotationEntityType,
    AnnotationLevel,
    AssetType,
    BatchSourceType,
    IdentityStatus,
    PairType,
    ProductCategory,
    QualityStatus,
    ReviewStatus,
    SourceProvenance,
    TrainingEligibility,
    TrainingRightsStatus,
    VerificationStatus,
)
from .base import (
    AdapterError,
    SourceAdapter,
    normalize_media_type,
    parse_utc_timestamp,
    read_jsonl_file,
    resolve_safe_relative_file,
)


def _map_asset_type(raw: str | None) -> AssetType:
    if not raw:
        return AssetType.UNKNOWN
    mapping = {
        "reference": AssetType.REFERENCE,
        "target": AssetType.TARGET,
        "quarantine": AssetType.QUARANTINE,
        "unpaired_target": AssetType.UNPAIRED_TARGET,
    }
    return mapping.get(raw.lower(), AssetType.UNKNOWN)


def _map_quality_status(raw: str | None) -> QualityStatus:
    if not raw:
        return QualityStatus.UNKNOWN
    mapping = {
        "visually_eligible": QualityStatus.VISUALLY_ELIGIBLE,
        "eligible": QualityStatus.ELIGIBLE,
        "quarantined": QualityStatus.QUARANTINED,
        "rejected": QualityStatus.REJECTED,
        "pending": QualityStatus.PENDING,
    }
    return mapping.get(raw.lower(), QualityStatus.UNKNOWN)


def _map_rights_status(raw: str | None) -> TrainingRightsStatus:
    if not raw:
        return TrainingRightsStatus.UNVERIFIED
    mapping = {
        "confirmed": TrainingRightsStatus.CONFIRMED,
        "unverified": TrainingRightsStatus.UNVERIFIED,
        "restricted": TrainingRightsStatus.RESTRICTED,
        "denied": TrainingRightsStatus.DENIED,
        "unknown": TrainingRightsStatus.UNKNOWN,
    }
    return mapping.get(raw.lower(), TrainingRightsStatus.UNVERIFIED)


def _map_category(raw: str | None) -> ProductCategory:
    if not raw:
        return ProductCategory.UNKNOWN
    try:
        return ProductCategory(raw.lower())
    except ValueError:
        return ProductCategory.OTHER


class CodexSnapshotAdapter(SourceAdapter):
    """Read-only adapter for frozen Codex/Sol acquisition snapshots (`reports/snapshots/<id>/`)."""

    source_type = BatchSourceType.SOL_LOCAL
    adapter_name = "codex_snapshot_adapter"

    def __init__(
        self,
        codex_root: Path | str,
        snapshot_id: str,
        *,
        source_namespace: str = "codex_acquisition_v1",
        batch_id: str | None = None,
    ) -> None:
        self.codex_root = Path(codex_root).resolve()
        self.snapshot_id = snapshot_id.strip()
        if not self.snapshot_id:
            raise AdapterError("snapshot_id must be explicitly provided for Codex ingestion")
        self.snapshot_dir = (self.codex_root / "reports" / "snapshots" / self.snapshot_id).resolve()
        if not self.snapshot_dir.is_relative_to(self.codex_root):
            raise AdapterError(f"Unsafe snapshot_id escapes codex_root: {snapshot_id!r}")
        self.source_namespace = source_namespace
        self.batch_id = batch_id or f"codex_snapshot_{self.snapshot_id}"

    def discover(self) -> dict[str, Any]:
        meta_path = self.snapshot_dir / "snapshot_metadata.json"
        return {
            "codex_root": str(self.codex_root),
            "snapshot_id": self.snapshot_id,
            "snapshot_dir": str(self.snapshot_dir),
            "exists": self.snapshot_dir.is_dir(),
            "has_snapshot_metadata": meta_path.is_file(),
            "has_assets_manifest": (self.snapshot_dir / "assets.jsonl").is_file(),
            "has_pairs_manifest": (self.snapshot_dir / "candidate_pairs.jsonl").is_file(),
        }

    def describe(self) -> dict[str, Any]:
        return {
            "adapter_name": self.adapter_name,
            "source_type": self.source_type.value,
            "source_namespace": self.source_namespace,
            "batch_id": self.batch_id,
            "codex_root": str(self.codex_root),
            "snapshot_id": self.snapshot_id,
        }

    def load(self) -> DiscoveredBatch:
        issues: list[ValidationIssue] = []
        meta_path = self.snapshot_dir / "snapshot_metadata.json"
        if not self.snapshot_dir.is_dir() or not meta_path.is_file():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="SNAPSHOT_NOT_FOUND",
                    entity_type="batch",
                    source_local_id=self.snapshot_id,
                    message=f"Snapshot directory or snapshot_metadata.json missing at {self.snapshot_dir}",
                )
            )
            return DiscoveredBatch(
                batch_id=self.batch_id,
                source_type=self.source_type,
                source_namespace=self.source_namespace,
                source_identifier=f"codex_snapshot:{self.snapshot_id}",
                source_root=self.codex_root,
                manifest_checksum=canonical_hash({"missing_snapshot": self.snapshot_id}),
                schema_version=BUNDLE_SCHEMA_VERSION,
                expected_counts={},
                assets=(),
                products=(),
                pairs=(),
                source_issues=tuple(issues),
            )

        snapshot_meta = json.loads(meta_path.read_text(encoding="utf-8"))
        artifact_sha256: dict[str, str] = snapshot_meta.get("artifact_sha256") or {}

        # Verify every snapshot manifest checksum declared in snapshot_metadata.json
        for fname, expected_sha in sorted(artifact_sha256.items()):
            fpath = self.snapshot_dir / fname
            if not fpath.is_file():
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="SNAPSHOT_ARTIFACT_MISSING",
                        entity_type="batch",
                        source_local_id=fname,
                        message=f"Snapshot manifest artifact missing: {fname}",
                    )
                )
                continue
            actual_sha = hash_file_sha256(fpath)
            if actual_sha != expected_sha:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="SNAPSHOT_ARTIFACT_CHECKSUM_MISMATCH",
                        entity_type="batch",
                        source_local_id=fname,
                        message=f"Snapshot artifact {fname} checksum mismatch: expected {expected_sha}, got {actual_sha}",
                    )
                )

        assets_path = self.snapshot_dir / "assets.jsonl"
        pairs_path = self.snapshot_dir / "candidate_pairs.jsonl"
        checksums_path = self.snapshot_dir / "file_checksums.jsonl"

        raw_assets = read_jsonl_file(assets_path) if assets_path.is_file() else []
        raw_pairs = read_jsonl_file(pairs_path) if pairs_path.is_file() else []
        raw_checksums = read_jsonl_file(checksums_path) if checksums_path.is_file() else []

        checksum_by_asset = {str(r["asset_id"]): str(r["sha256"]) for r in raw_checksums if r.get("asset_id") and r.get("sha256")}
        for row in raw_assets:
            aid = str(row.get("asset_id") or "")
            if aid in checksum_by_asset and row.get("sha256") and checksum_by_asset[aid] != row["sha256"]:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="FILE_CHECKSUMS_MISMATCH",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"file_checksums.jsonl disagrees with assets.jsonl sha256 for {aid}",
                    )
                )

        staged_assets: list[StagedAssetInput] = []
        provisional_annotations: list[ProvisionalAnnotationInput] = []
        snapshot_sku_ids: set[str] = set()

        for row in raw_assets:
            asset_local_id = str(row.get("asset_id") or "")
            rel_path = str(row.get("local_path") or row.get("storage_path") or "")
            resolved_path: Path | None = None
            if rel_path:
                try:
                    resolved_path = resolve_safe_relative_file(self.codex_root, rel_path)
                except (ValueError, AdapterError) as exc:
                    issues.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="UNSAFE_SOURCE_PATH",
                            entity_type="asset",
                            source_local_id=asset_local_id,
                            message=str(exc),
                        )
                    )

            sku_local_id = str(row["sku_id"]) if row.get("sku_id") else None
            if sku_local_id:
                snapshot_sku_ids.add(sku_local_id)

            rights_status = _map_rights_status(row.get("training_rights_status"))
            # Conservative rule: never elevate unverified training rights to approved
            training_approved = bool(row.get("training_approved")) and rights_status == TrainingRightsStatus.CONFIRMED

            prov = SourceProvenance(
                source_type=BatchSourceType.SOL_LOCAL,
                provider=row.get("provider"),
                source_page_url=row.get("source_page_url"),
                original_asset_url=row.get("original_asset_url"),
                creator=row.get("creator"),
                declared_license=row.get("declared_license"),
                acquisition_agent=row.get("acquisition_agent") or "codex",
                source_record_ref=f"{self.snapshot_id}:{asset_local_id}",
                source_sub_batch_id=row.get("acquisition_batch_id"),
                gallery_code=row.get("gallery_code"),
                producer_review_status=row.get("producer_review_status"),
            )

            staged_assets.append(
                StagedAssetInput(
                    source_local_id=asset_local_id,
                    source_relative_path=rel_path,
                    resolved_source_path=resolved_path,
                    declared_sha256=row.get("sha256") or row.get("content_sha256"),
                    declared_file_size_bytes=row.get("file_size_bytes"),
                    declared_width=row.get("width"),
                    declared_height=row.get("height"),
                    declared_media_type=normalize_media_type(row.get("image_format") or row.get("media_type"), rel_path),
                    asset_type=_map_asset_type(row.get("asset_type")),
                    sku_local_id=sku_local_id,
                    quality_status=_map_quality_status(row.get("quality_status")),
                    training_rights_status=rights_status,
                    training_approved=training_approved,
                    acquired_at=parse_utc_timestamp(row.get("retrieved_at") or row.get("acquired_at")),
                    provenance=prov,
                    raw_metadata={
                        "dataset_snapshot_id": self.snapshot_id,
                        "acquisition_batch_id": row.get("acquisition_batch_id"),
                        "perceptual_hash": row.get("perceptual_hash"),
                        "reference_view": row.get("reference_view") or row.get("reference_type"),
                        "semantic_role": row.get("semantic_role"),
                        "primary_theme": row.get("primary_theme") or row.get("creative_theme"),
                        "secondary_themes": row.get("secondary_themes") or [],
                        "review_status": row.get("review_status") or "pending",
                        "producer_review_status": row.get("producer_review_status"),
                    },
                )
            )

            # Retain producer-assigned image metadata strictly as provisional Level 2 annotation
            img_cond: dict[str, Any] = {}
            ref_view = row.get("reference_view") or row.get("reference_type")
            if ref_view:
                img_cond["group_04_reference_view_and_product_state"] = {"reference_view": ref_view}
            if row.get("semantic_role"):
                img_cond["group_05_semantic_role"] = {"primary_role": row["semantic_role"]}
            primary_theme = row.get("primary_theme") or row.get("creative_theme")
            if primary_theme:
                sec = [t for t in (row.get("secondary_themes") or []) if t != primary_theme]
                theme_obj: dict[str, Any] = {"primary_theme": primary_theme}
                if sec:
                    theme_obj["secondary_themes"] = sec
                img_cond["group_06_creative_theme"] = theme_obj

            if img_cond:
                provisional_annotations.append(
                    ProvisionalAnnotationInput(
                        entity_type=AnnotationEntityType.ASSET,
                        entity_local_id=asset_local_id,
                        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
                        annotation_payload={
                            "conditioning_fields": img_cond,
                            "management_fields": {
                                "group_09_quality_annotations": {
                                    "synthetic_status": row.get("synthetic_status") or "unverified",
                                    "quality_decision": "review_required",
                                }
                            },
                        },
                        provider="codex_producer",
                        model_identifier="codex_acquisition_v1",
                        model_revision=self.snapshot_id,
                        prompt_version="producer_metadata_v1",
                        evidence=(f"snapshot:{self.snapshot_id}",),
                        verification_status=VerificationStatus.PROVISIONAL,
                    )
                )

        # Parse pairs strictly from snapshot manifest
        staged_pairs: list[StagedPairInput] = []
        for p in raw_pairs:
            pair_local_id = str(p.get("candidate_id") or p.get("pair_id") or "")
            sku_local_id = str(p.get("sku_id") or "")
            if sku_local_id:
                snapshot_sku_ids.add(sku_local_id)
            ref_ids = tuple(str(r) for r in (p.get("reference_asset_ids") or []))
            target_id = str(p.get("target_asset_id") or "")
            pair_type = (
                PairType.MULTI_REFERENCE_TARGET if len(ref_ids) > 1 else PairType.INDEPENDENT_REFERENCE_TARGET
            )
            # Conservative: producer screening maps to PROVISIONAL identity & PENDING review
            review_raw = str(p.get("review_status") or "pending").lower()
            review_status = ReviewStatus(review_raw) if review_raw in {r.value for r in ReviewStatus} else ReviewStatus.PENDING
            staged_pairs.append(
                StagedPairInput(
                    pair_local_id=pair_local_id,
                    sku_local_id=sku_local_id,
                    reference_local_ids=ref_ids,
                    target_local_id=target_id,
                    pair_type=pair_type,
                    identity_status=IdentityStatus.PROVISIONAL,
                    review_status=review_status,
                    training_eligibility=TrainingEligibility.PENDING_REVIEW,
                    raw_metadata={
                        "semantic_role": p.get("semantic_role"),
                        "primary_theme": p.get("primary_theme") or p.get("creative_theme"),
                        "producer_identity_status": p.get("identity_verification_status"),
                        "producer_review_status": p.get("producer_review_status"),
                        "quality": p.get("quality") or {},
                    },
                )
            )

        # Load ONLY product_metadata.json files belonging to snapshot SKUs (expected 345, never 353 live SKUs!)
        staged_products: list[StagedProductInput] = []
        for sku_id in sorted(snapshot_sku_ids):
            meta_file = self.codex_root / "products" / sku_id / "product_metadata.json"
            if not meta_file.is_file():
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PRODUCT_METADATA_MISSING",
                        entity_type="product",
                        source_local_id=sku_id,
                        message=f"Snapshot SKU {sku_id!r} missing product_metadata.json at {meta_file}",
                    )
                )
                continue
            m = json.loads(meta_file.read_text(encoding="utf-8"))
            staged_products.append(
                StagedProductInput(
                    sku_local_id=str(m.get("sku_id") or sku_id),
                    product_family_id=str(m.get("product_family_id") or sku_id),
                    category=_map_category(m.get("category")),
                    product_subtype=m.get("product_subtype"),
                    brand=str(m.get("brand") or "").strip(),
                    product_name=str(m.get("product_name") or "").strip(),
                    formulation=m.get("formulation"),
                    volume=m.get("volume"),
                    packaging_version=m.get("packaging_version"),
                    identity_evidence=tuple(str(e) for e in (m.get("identity_evidence") or [])),
                    # Conservative downgrade: producer-claimed "verified" -> PROVISIONAL
                    verification_status=VerificationStatus.PROVISIONAL,
                    raw_metadata={
                        "producer_verification_status": m.get("verification_status"),
                        "container_type": m.get("container_type"),
                        "container_material": m.get("container_material"),
                        "container_color": m.get("container_color"),
                        "applicator_type": m.get("applicator_type"),
                        "source_product_urls": m.get("source_product_urls") or [],
                    },
                )
            )

        manifest_checksum = hash_file_sha256(meta_path)
        return DiscoveredBatch(
            batch_id=self.batch_id,
            source_type=self.source_type,
            source_namespace=self.source_namespace,
            source_identifier=f"codex_snapshot:{self.snapshot_id}",
            source_root=self.codex_root,
            manifest_checksum=manifest_checksum,
            schema_version=BUNDLE_SCHEMA_VERSION,
            expected_counts={
                "assets": len(raw_assets),
                "products": len(snapshot_sku_ids),
                "pairs": len(raw_pairs),
            },
            assets=tuple(staged_assets),
            products=tuple(staged_products),
            pairs=tuple(staged_pairs),
            provisional_annotations=tuple(provisional_annotations),
            source_issues=tuple(issues),
            source_metadata={
                "snapshot_id": self.snapshot_id,
                "snapshot_exported_at": snapshot_meta.get("exported_at"),
                "snapshot_producer": snapshot_meta.get("producer"),
                "snapshot_artifact_sha256": artifact_sha256,
            },
        )


def compute_codex_live_vs_snapshot_delta(codex_root: Path | str, snapshot_id: str) -> dict[str, Any]:
    """Read-only comparison between a frozen Codex snapshot and current live acquisition manifests."""
    root = Path(codex_root).resolve()
    snap_dir = root / "reports" / "snapshots" / snapshot_id
    snap_assets = read_jsonl_file(snap_dir / "assets.jsonl")
    snap_pairs = read_jsonl_file(snap_dir / "candidate_pairs.jsonl")
    live_assets = read_jsonl_file(root / "manifests" / "assets.jsonl")
    live_pairs = read_jsonl_file(root / "manifests" / "candidate_pairs.jsonl")

    snap_by_id = {a["asset_id"]: a for a in snap_assets}
    live_by_id = {a["asset_id"]: a for a in live_assets}
    snap_shas = {a["sha256"]: a["asset_id"] for a in snap_assets}

    unchanged_ids: list[str] = []
    changed_metadata: list[dict[str, Any]] = []
    changed_product_assignments: list[dict[str, Any]] = []
    id_conflicts: list[dict[str, Any]] = []

    for aid, sa in sorted(snap_by_id.items()):
        la = live_by_id.get(aid)
        if la is None:
            continue
        if la.get("sha256") != sa.get("sha256"):
            id_conflicts.append(
                {
                    "entity_type": "asset",
                    "asset_id": aid,
                    "snapshot_sha256": sa.get("sha256"),
                    "live_sha256": la.get("sha256"),
                }
            )
        if la.get("sku_id") != sa.get("sku_id"):
            changed_product_assignments.append(
                {
                    "asset_id": aid,
                    "snapshot_sku_id": sa.get("sku_id"),
                    "live_sku_id": la.get("sku_id"),
                }
            )
        diffs = {
            k: {"snapshot": sa.get(k), "live": la.get(k)}
            for k in sorted(set(sa.keys()) | set(la.keys()))
            if sa.get(k) != la.get(k)
        }
        # Separate trivial dataset_snapshot_id tag difference from substantive metadata changes
        substantive_diffs = {k: v for k, v in diffs.items() if k != "dataset_snapshot_id"}
        if substantive_diffs:
            changed_metadata.append({"asset_id": aid, "changed_fields": substantive_diffs})
        else:
            unchanged_ids.append(aid)

    removed_or_missing_ids = sorted(set(snap_by_id.keys()) - set(live_by_id.keys()))

    new_content_non_quarantine: list[dict[str, Any]] = []
    new_source_records_for_existing_content: list[dict[str, Any]] = []
    quarantined_records: list[dict[str, Any]] = []
    unpaired_records: list[dict[str, Any]] = []

    for aid, la in sorted(live_by_id.items()):
        if aid in snap_by_id:
            continue
        atype = la.get("asset_type")
        if atype == "quarantine":
            quarantined_records.append({"asset_id": aid, "sha256": la.get("sha256"), "local_path": la.get("local_path")})
        elif atype == "unpaired_target":
            unpaired_records.append({"asset_id": aid, "sha256": la.get("sha256"), "local_path": la.get("local_path")})
        elif la.get("sha256") in snap_shas:
            new_source_records_for_existing_content.append(
                {
                    "live_asset_id": aid,
                    "snapshot_asset_id": snap_shas[la["sha256"]],
                    "sha256": la.get("sha256"),
                    "asset_type": atype,
                    "sku_id": la.get("sku_id"),
                }
            )
        else:
            new_content_non_quarantine.append(
                {
                    "asset_id": aid,
                    "sha256": la.get("sha256"),
                    "asset_type": atype,
                    "sku_id": la.get("sku_id"),
                    "local_path": la.get("local_path"),
                }
            )

    snap_skus = {a["sku_id"] for a in snap_assets if a.get("sku_id")}
    live_skus = {a["sku_id"] for a in live_assets if a.get("sku_id")}
    disk_skus = {p.name for p in (root / "products").iterdir() if p.is_dir()}
    new_sku_groups = sorted((live_skus | disk_skus) - snap_skus)

    # Pair delta analysis
    snap_pairs_by_id = {p["candidate_id"]: p for p in snap_pairs}
    live_pairs_by_id = {p["candidate_id"]: p for p in live_pairs}
    new_live_pairs = sorted(set(live_pairs_by_id.keys()) - set(snap_pairs_by_id.keys()))
    removed_pairs = sorted(set(snap_pairs_by_id.keys()) - set(live_pairs_by_id.keys()))
    modified_pairs: list[dict[str, Any]] = []
    for pid in sorted(set(snap_pairs_by_id.keys()) & set(live_pairs_by_id.keys())):
        sp = snap_pairs_by_id[pid]
        lp = live_pairs_by_id[pid]
        if (
            sp.get("reference_asset_ids") != lp.get("reference_asset_ids")
            or sp.get("target_asset_id") != lp.get("target_asset_id")
            or sp.get("sku_id") != lp.get("sku_id")
        ):
            modified_pairs.append(
                {
                    "candidate_id": pid,
                    "sku_id": sp.get("sku_id"),
                    "snapshot_reference_asset_ids": sp.get("reference_asset_ids"),
                    "live_reference_asset_ids": lp.get("reference_asset_ids"),
                    "snapshot_target_asset_id": sp.get("target_asset_id"),
                    "live_target_asset_id": lp.get("target_asset_id"),
                }
            )

    non_q_by_type = collections.Counter(item["asset_type"] for item in new_content_non_quarantine)
    return {
        "report_name": "RECUT-DATA-ENGINEERING-02 Read-Only Live vs Snapshot Delta Report",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "mode": "READ_ONLY_NO_IMPORT",
        "codex_root": str(root),
        "snapshot_id": snapshot_id,
        "summary_counts": {
            "snapshot_assets": len(snap_assets),
            "live_assets_total": len(live_assets),
            "unchanged_substantive_assets": len(unchanged_ids),
            "trivial_snapshot_tag_only_diffs": sum(
                1 for aid in unchanged_ids if snap_by_id[aid].get("dataset_snapshot_id") != live_by_id[aid].get("dataset_snapshot_id")
            ),
            "substantive_changed_metadata_assets": len(changed_metadata),
            "changed_product_assignments": len(changed_product_assignments),
            "removed_or_missing_snapshot_assets": len(removed_or_missing_ids),
            "new_non_quarantine_content_hashes": len(new_content_non_quarantine),
            "new_non_quarantine_by_type": dict(non_q_by_type),
            "new_source_records_for_existing_content": len(new_source_records_for_existing_content),
            "quarantined_live_records": len(quarantined_records),
            "unpaired_live_records": len(unpaired_records),
            "snapshot_skus": len(snap_skus),
            "live_skus": len(live_skus | disk_skus),
            "new_sku_groups": len(new_sku_groups),
            "snapshot_pairs": len(snap_pairs),
            "live_pairs": len(live_pairs),
            "new_live_pairs": len(new_live_pairs),
            "removed_snapshot_pairs": len(removed_pairs),
            "modified_shared_pairs_ref_or_target": len(modified_pairs),
            "asset_id_sha_conflicts": len(id_conflicts),
        },
        "new_sku_group_ids": new_sku_groups,
        "new_non_quarantine_assets": new_content_non_quarantine,
        "new_source_records_for_existing_content": new_source_records_for_existing_content,
        "removed_or_missing_asset_ids": removed_or_missing_ids,
        "changed_metadata_assets": changed_metadata,
        "changed_product_assignments": changed_product_assignments,
        "unpaired_records": unpaired_records,
        "quarantined_sample_first_20": quarantined_records[:20],
        "new_live_pair_ids": new_live_pairs,
        "removed_pair_ids": removed_pairs,
        "modified_shared_pairs_count": len(modified_pairs),
        "modified_shared_pairs_sample_first_25": modified_pairs[:25],
        "asset_id_conflicts": id_conflicts,
    }

