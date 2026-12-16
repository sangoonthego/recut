"""Manual dataset directory adapter supporting explicit metadata and unpaired images."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..contracts import (
    BUNDLE_SCHEMA_VERSION,
    BundleManifest,
    DiscoveredBatch,
    StagedAssetInput,
    StagedPairInput,
    StagedProductInput,
    ValidationIssue,
)
from ...core.hashing import canonical_hash, hash_file_sha256
from ...core.schemas import (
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


class ManualDatasetAdapter(SourceAdapter):
    """Read-only adapter for manually curated image directories with explicit metadata.

    Design invariants:
      - Never infers SKU identity from filenames.
      - Allows incomplete product metadata to remain unknown/null.
      - Preserves unpaired images explicitly without fabricating pairs.
    """

    source_type = BatchSourceType.MANUAL_COLLECTION
    adapter_name = "manual_dataset_adapter"

    def __init__(
        self,
        bundle_root: Path | str,
        *,
        source_namespace: str | None = None,
    ) -> None:
        self.bundle_root = Path(bundle_root).resolve()
        self._namespace_override = source_namespace

    def _manifest_path(self) -> Path:
        for candidate in ("batch_manifest.json", "manual_manifest.json"):
            p = self.bundle_root / candidate
            if p.is_file():
                return p
        return self.bundle_root / "batch_manifest.json"

    def discover(self) -> dict[str, Any]:
        manifest_path = self._manifest_path()
        return {
            "bundle_root": str(self.bundle_root),
            "exists": self.bundle_root.is_dir(),
            "manifest_path": str(manifest_path),
            "has_manifest": manifest_path.is_file(),
            "has_assets_manifest": (self.bundle_root / "assets.jsonl").is_file(),
        }

    def describe(self) -> dict[str, Any]:
        return {
            "adapter_name": self.adapter_name,
            "source_type": self.source_type.value,
            "bundle_root": str(self.bundle_root),
            "source_namespace_override": self._namespace_override,
        }

    def load(self) -> DiscoveredBatch:
        issues: list[ValidationIssue] = []
        manifest_path = self._manifest_path()
        assets_path = self.bundle_root / "assets.jsonl"
        products_path = self.bundle_root / "products.jsonl"
        pairs_path = self.bundle_root / "candidate_pairs.jsonl"

        if not self.bundle_root.is_dir() or not manifest_path.is_file():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="MANUAL_MANIFEST_MISSING",
                    entity_type="batch",
                    source_local_id=self.bundle_root.name,
                    message=f"Manual dataset directory or manifest missing at {self.bundle_root}",
                )
            )
            return DiscoveredBatch(
                batch_id=f"manual_{self.bundle_root.name}",
                source_type=self.source_type,
                source_namespace=self._namespace_override or f"manual_{self.bundle_root.name}",
                source_identifier=f"manual:{self.bundle_root.name}",
                source_root=self.bundle_root,
                manifest_checksum=canonical_hash({"missing_manual": self.bundle_root.name}),
                schema_version=BUNDLE_SCHEMA_VERSION,
                expected_counts={},
                assets=(),
                products=(),
                pairs=(),
                source_issues=tuple(issues),
            )

        try:
            manifest_raw = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest = BundleManifest.model_validate(manifest_raw)
        except Exception as exc:
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="INVALID_MANUAL_MANIFEST",
                    entity_type="batch",
                    source_local_id=manifest_path.name,
                    message=f"Invalid manual manifest: {exc}",
                )
            )
            return DiscoveredBatch(
                batch_id=f"manual_{self.bundle_root.name}",
                source_type=self.source_type,
                source_namespace=self._namespace_override or f"manual_{self.bundle_root.name}",
                source_identifier=f"manual:{self.bundle_root.name}",
                source_root=self.bundle_root,
                manifest_checksum=hash_file_sha256(manifest_path),
                schema_version=BUNDLE_SCHEMA_VERSION,
                expected_counts={},
                assets=(),
                products=(),
                pairs=(),
                source_issues=tuple(issues),
            )

        if not assets_path.is_file():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="MISSING_ASSETS_MANIFEST",
                    entity_type="batch",
                    source_local_id="assets.jsonl",
                    message="Manual dataset requires explicit assets.jsonl metadata (filenames are never inferred)",
                )
            )
            raw_assets: list[dict[str, Any]] = []
        else:
            raw_assets = read_jsonl_file(assets_path)

        raw_products = read_jsonl_file(products_path) if products_path.is_file() else []
        raw_pairs = read_jsonl_file(pairs_path) if pairs_path.is_file() else []

        # Verify optional manifest_checksums when declared
        for rel_name, expected_sha in sorted(manifest.manifest_checksums.items()):
            try:
                fpath = resolve_safe_relative_file(self.bundle_root, rel_name)
            except (ValueError, AdapterError) as exc:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="UNSAFE_MANIFEST_PATH",
                        entity_type="batch",
                        source_local_id=rel_name,
                        message=str(exc),
                    )
                )
                continue
            if not fpath.is_file() or hash_file_sha256(fpath) != expected_sha:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MANIFEST_CHECKSUM_MISMATCH",
                        entity_type="batch",
                        source_local_id=rel_name,
                        message=f"Manifest checksum mismatch or missing file for {rel_name}",
                    )
                )

        namespace = self._namespace_override or manifest.source_namespace
        staged_assets: list[StagedAssetInput] = []
        for row in raw_assets:
            aid = str(row.get("asset_id") or "")
            rel_path = str(row.get("relative_path") or row.get("local_path") or row.get("storage_path") or "")
            resolved: Path | None = None
            if rel_path:
                try:
                    resolved = resolve_safe_relative_file(self.bundle_root, rel_path)
                except (ValueError, AdapterError) as exc:
                    issues.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="UNSAFE_SOURCE_PATH",
                            entity_type="asset",
                            source_local_id=aid,
                            message=str(exc),
                        )
                    )

            raw_atype = str(row.get("asset_type") or "unpaired_target").lower()
            asset_type = AssetType(raw_atype) if raw_atype in {e.value for e in AssetType} else AssetType.UNKNOWN
            raw_q = str(row.get("quality_status") or "unknown").lower()
            quality_status = QualityStatus(raw_q) if raw_q in {e.value for e in QualityStatus} else QualityStatus.UNKNOWN
            raw_rights = str(row.get("training_rights_status") or "unverified").lower()
            rights_status = (
                TrainingRightsStatus(raw_rights)
                if raw_rights in {e.value for e in TrainingRightsStatus}
                else TrainingRightsStatus.UNVERIFIED
            )
            training_approved = bool(row.get("training_approved")) and rights_status == TrainingRightsStatus.CONFIRMED

            prov_raw = row.get("source_provenance") if isinstance(row.get("source_provenance"), dict) else {}
            prov = SourceProvenance(
                source_type=BatchSourceType.MANUAL_COLLECTION,
                provider=prov_raw.get("provider") or row.get("provider") or "manual_contributor",
                source_page_url=prov_raw.get("source_page_url") or row.get("source_page_url"),
                original_asset_url=prov_raw.get("original_asset_url") or row.get("original_asset_url"),
                creator=prov_raw.get("creator") or row.get("creator"),
                declared_license=prov_raw.get("declared_license") or row.get("declared_license"),
                acquisition_agent=prov_raw.get("acquisition_agent") or "manual_collection",
                source_record_ref=f"{manifest.batch_id}:{aid}",
            )

            staged_assets.append(
                StagedAssetInput(
                    source_local_id=aid,
                    source_relative_path=rel_path,
                    resolved_source_path=resolved,
                    declared_sha256=row.get("content_sha256") or row.get("sha256"),
                    declared_file_size_bytes=row.get("file_size_bytes"),
                    declared_width=row.get("width"),
                    declared_height=row.get("height"),
                    declared_media_type=normalize_media_type(row.get("media_type") or row.get("image_format"), rel_path),
                    asset_type=asset_type,
                    # Explicitly never inferred from filename — None stays None!
                    sku_local_id=str(row["sku_id"]) if row.get("sku_id") else None,
                    quality_status=quality_status,
                    training_rights_status=rights_status,
                    training_approved=training_approved,
                    acquired_at=parse_utc_timestamp(row.get("acquired_at")),
                    provenance=prov,
                    raw_metadata=dict(row),
                )
            )

        staged_products: list[StagedProductInput] = []
        for p in raw_products:
            cat_raw = str(p.get("category") or "unknown").lower()
            category = ProductCategory(cat_raw) if cat_raw in {e.value for e in ProductCategory} else ProductCategory.UNKNOWN
            staged_products.append(
                StagedProductInput(
                    sku_local_id=str(p.get("sku_id") or ""),
                    product_family_id=str(p.get("product_family_id") or p.get("sku_id") or ""),
                    category=category,
                    product_subtype=p.get("product_subtype"),
                    brand=str(p.get("brand") or "unknown").strip() or "unknown",
                    product_name=str(p.get("product_name") or "unknown").strip() or "unknown",
                    formulation=p.get("formulation"),
                    volume=p.get("volume"),
                    packaging_version=p.get("packaging_version"),
                    identity_evidence=tuple(str(e) for e in (p.get("identity_evidence") or [])),
                    verification_status=VerificationStatus.UNVERIFIED,
                    raw_metadata=dict(p),
                )
            )

        staged_pairs: list[StagedPairInput] = []
        for pr in raw_pairs:
            pid = str(pr.get("pair_id") or pr.get("candidate_id") or "")
            refs = tuple(str(r) for r in (pr.get("reference_asset_ids") or []))
            pair_type = PairType.MULTI_REFERENCE_TARGET if len(refs) > 1 else PairType.INDEPENDENT_REFERENCE_TARGET
            staged_pairs.append(
                StagedPairInput(
                    pair_local_id=pid,
                    sku_local_id=str(pr.get("sku_id") or ""),
                    reference_local_ids=refs,
                    target_local_id=str(pr.get("target_asset_id") or ""),
                    pair_type=pair_type,
                    identity_status=IdentityStatus.UNVERIFIED,
                    review_status=ReviewStatus.PENDING,
                    training_eligibility=TrainingEligibility.INELIGIBLE,
                    raw_metadata=dict(pr),
                )
            )

        return DiscoveredBatch(
            batch_id=manifest.batch_id,
            source_type=self.source_type,
            source_namespace=namespace,
            source_identifier=manifest.source_identifier,
            source_root=self.bundle_root,
            manifest_checksum=hash_file_sha256(manifest_path),
            schema_version=manifest.schema_version,
            expected_counts=dict(manifest.expected_counts),
            assets=tuple(staged_assets),
            products=tuple(staged_products),
            pairs=tuple(staged_pairs),
            source_issues=tuple(issues),
            source_metadata={"manual_manifest": manifest.model_dump(mode="json")},
        )

