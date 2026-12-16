"""Google Colab immutable acquisition bundle adapter (local downloaded bundle only)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..contracts import (
    BUNDLE_SCHEMA_VERSION,
    BundleManifest,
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


def _parse_checksums_file(path: Path) -> tuple[dict[str, str], list[ValidationIssue]]:
    mapping: dict[str, str] = {}
    issues: list[ValidationIssue] = []
    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw_line in enumerate(handle, start=1):
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split(None, 1)
            if len(parts) != 2:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MALFORMED_CHECKSUMS_LINE",
                        entity_type="batch",
                        source_local_id=f"checksums.sha256:{line_no}",
                        message=f"Malformed checksums.sha256 entry at line {line_no}",
                    )
                )
                continue
            digest, rel = parts[0].strip().lower(), parts[1].strip().lstrip("*").replace("\\", "/")
            mapping[rel] = digest
    return mapping, issues


class ColabBundleAdapter(SourceAdapter):
    """Read-only adapter for completed immutable acquisition bundles exported from Colab.

    Never connects to Google Drive or executes Colab; operates strictly on a local bundle path.
    """

    source_type = BatchSourceType.COLAB_ACQUISITION
    adapter_name = "colab_bundle_adapter"

    def __init__(
        self,
        bundle_root: Path | str,
        *,
        source_namespace: str | None = None,
    ) -> None:
        self.bundle_root = Path(bundle_root).resolve()
        self._namespace_override = source_namespace

    def discover(self) -> dict[str, Any]:
        return {
            "bundle_root": str(self.bundle_root),
            "exists": self.bundle_root.is_dir(),
            "has_success_marker": (self.bundle_root / "_SUCCESS").is_file(),
            "has_batch_manifest": (self.bundle_root / "batch_manifest.json").is_file(),
            "has_assets_manifest": (self.bundle_root / "assets.jsonl").is_file(),
            "has_checksums": (self.bundle_root / "checksums.sha256").is_file(),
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
        manifest_path = self.bundle_root / "batch_manifest.json"
        success_path = self.bundle_root / "_SUCCESS"
        checksums_path = self.bundle_root / "checksums.sha256"
        assets_path = self.bundle_root / "assets.jsonl"
        products_path = self.bundle_root / "products.jsonl"
        pairs_path = self.bundle_root / "candidate_pairs.jsonl"

        if not self.bundle_root.is_dir():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="BUNDLE_NOT_FOUND",
                    entity_type="batch",
                    source_local_id=str(self.bundle_root),
                    message=f"Colab bundle directory not found: {self.bundle_root}",
                )
            )
            return self._empty_failed_batch("unknown_colab_batch", issues)

        if not success_path.is_file():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="MISSING_SUCCESS_MARKER",
                    entity_type="batch",
                    source_local_id="_SUCCESS",
                    message="Colab bundle is missing required _SUCCESS completion marker",
                )
            )

        if not manifest_path.is_file():
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="MISSING_BATCH_MANIFEST",
                    entity_type="batch",
                    source_local_id="batch_manifest.json",
                    message="Colab bundle is missing batch_manifest.json",
                )
            )
            return self._empty_failed_batch(self.bundle_root.name, issues)

        try:
            manifest_raw = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest = BundleManifest.model_validate(manifest_raw)
        except Exception as exc:
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="INVALID_BATCH_MANIFEST",
                    entity_type="batch",
                    source_local_id="batch_manifest.json",
                    message=f"Invalid batch_manifest.json: {exc}",
                )
            )
            return self._empty_failed_batch(self.bundle_root.name, issues)

        if manifest.completion_status.lower() != "completed":
            issues.append(
                ValidationIssue(
                    severity="ERROR",
                    code="INCOMPLETE_BUNDLE_STATUS",
                    entity_type="batch",
                    source_local_id=manifest.batch_id,
                    message=f"Colab bundle completion_status must be 'completed', got {manifest.completion_status!r}",
                )
            )

        # Verify required files and manifest_checksums
        for required_name in ("assets.jsonl", "checksums.sha256"):
            if not (self.bundle_root / required_name).is_file():
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_REQUIRED_MANIFEST",
                        entity_type="batch",
                        source_local_id=required_name,
                        message=f"Colab bundle is missing required file: {required_name}",
                    )
                )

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
            if not fpath.is_file():
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MANIFEST_FILE_MISSING",
                        entity_type="batch",
                        source_local_id=rel_name,
                        message=f"Manifest file listed in manifest_checksums is missing: {rel_name}",
                    )
                )
                continue
            actual_sha = hash_file_sha256(fpath)
            if actual_sha != expected_sha:
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MANIFEST_CHECKSUM_MISMATCH",
                        entity_type="batch",
                        source_local_id=rel_name,
                        message=f"Manifest checksum mismatch for {rel_name}: expected {expected_sha}, got {actual_sha}",
                    )
                )

        checksums_map: dict[str, str] = {}
        if checksums_path.is_file():
            checksums_map, cs_issues = _parse_checksums_file(checksums_path)
            issues.extend(cs_issues)

        raw_assets = read_jsonl_file(assets_path) if assets_path.is_file() else []
        raw_products = read_jsonl_file(products_path) if products_path.is_file() else []
        raw_pairs = read_jsonl_file(pairs_path) if pairs_path.is_file() else []

        namespace = self._namespace_override or manifest.source_namespace
        staged_assets: list[StagedAssetInput] = []
        provisional_annotations: list[ProvisionalAnnotationInput] = []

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

            declared_sha = row.get("content_sha256") or row.get("sha256")
            norm_rel = rel_path.replace("\\", "/")
            if norm_rel in checksums_map:
                if declared_sha and checksums_map[norm_rel] != declared_sha:
                    issues.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="CHECKSUMS_FILE_DISAGREEMENT",
                            entity_type="asset",
                            source_local_id=aid,
                            message=f"checksums.sha256 disagrees with assets.jsonl for {aid}",
                        )
                    )
                elif not declared_sha:
                    declared_sha = checksums_map[norm_rel]
            elif checksums_path.is_file():
                issues.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="ASSET_MISSING_FROM_CHECKSUMS",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Asset path {norm_rel!r} is missing from checksums.sha256",
                    )
                )

            raw_atype = str(row.get("asset_type") or "unknown").lower()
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
                source_type=BatchSourceType.COLAB_ACQUISITION,
                provider=prov_raw.get("provider") or row.get("provider"),
                source_page_url=prov_raw.get("source_page_url") or row.get("source_page_url"),
                original_asset_url=prov_raw.get("original_asset_url") or row.get("original_asset_url"),
                creator=prov_raw.get("creator") or row.get("creator"),
                declared_license=prov_raw.get("declared_license") or row.get("declared_license"),
                acquisition_agent=prov_raw.get("acquisition_agent") or manifest.provenance.get("notebook") or "colab_bundle",
                source_record_ref=f"{manifest.batch_id}:{aid}",
            )

            staged_assets.append(
                StagedAssetInput(
                    source_local_id=aid,
                    source_relative_path=rel_path,
                    resolved_source_path=resolved,
                    declared_sha256=declared_sha,
                    declared_file_size_bytes=row.get("file_size_bytes"),
                    declared_width=row.get("width"),
                    declared_height=row.get("height"),
                    declared_media_type=normalize_media_type(row.get("media_type") or row.get("image_format"), rel_path),
                    asset_type=asset_type,
                    sku_local_id=str(row["sku_id"]) if row.get("sku_id") else None,
                    quality_status=quality_status,
                    training_rights_status=rights_status,
                    training_approved=training_approved,
                    acquired_at=parse_utc_timestamp(row.get("acquired_at") or row.get("retrieved_at")),
                    provenance=prov,
                    raw_metadata=dict(row),
                )
            )

            if row.get("semantic_role") or row.get("primary_theme"):
                cond: dict[str, Any] = {}
                if row.get("semantic_role"):
                    cond["group_05_semantic_role"] = {"primary_role": row["semantic_role"]}
                if row.get("primary_theme"):
                    cond["group_06_creative_theme"] = {"primary_theme": row["primary_theme"]}
                provisional_annotations.append(
                    ProvisionalAnnotationInput(
                        entity_type=AnnotationEntityType.ASSET,
                        entity_local_id=aid,
                        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
                        annotation_payload={"conditioning_fields": cond},
                        provider="colab_producer",
                        model_identifier=str(manifest.provenance.get("notebook") or "colab_bundle"),
                        model_revision=manifest.batch_id,
                        prompt_version="colab_metadata_v1",
                        evidence=(f"bundle:{manifest.batch_id}",),
                        verification_status=VerificationStatus.PROVISIONAL,
                    )
                )

        staged_products: list[StagedProductInput] = []
        for p in raw_products:
            cat_raw = str(p.get("category") or "unknown").lower()
            category = ProductCategory(cat_raw) if cat_raw in {e.value for e in ProductCategory} else ProductCategory.OTHER
            staged_products.append(
                StagedProductInput(
                    sku_local_id=str(p.get("sku_id") or ""),
                    product_family_id=str(p.get("product_family_id") or p.get("sku_id") or ""),
                    category=category,
                    product_subtype=p.get("product_subtype"),
                    brand=str(p.get("brand") or "").strip(),
                    product_name=str(p.get("product_name") or "").strip(),
                    formulation=p.get("formulation"),
                    volume=p.get("volume"),
                    packaging_version=p.get("packaging_version"),
                    identity_evidence=tuple(str(e) for e in (p.get("identity_evidence") or [])),
                    verification_status=VerificationStatus.PROVISIONAL,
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
                    identity_status=IdentityStatus.PROVISIONAL,
                    review_status=ReviewStatus.PENDING,
                    training_eligibility=TrainingEligibility.PENDING_REVIEW,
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
            provisional_annotations=tuple(provisional_annotations),
            source_issues=tuple(issues),
            source_metadata={
                "bundle_manifest": manifest.model_dump(mode="json"),
            },
        )

    def _empty_failed_batch(self, batch_id: str, issues: list[ValidationIssue]) -> DiscoveredBatch:
        return DiscoveredBatch(
            batch_id=batch_id,
            source_type=self.source_type,
            source_namespace=self._namespace_override or f"colab_{batch_id}",
            source_identifier=f"colab_bundle:{self.bundle_root.name}",
            source_root=self.bundle_root,
            manifest_checksum=canonical_hash({"failed_bundle": str(self.bundle_root.name)}),
            schema_version=BUNDLE_SCHEMA_VERSION,
            expected_counts={},
            assets=(),
            products=(),
            pairs=(),
            source_issues=tuple(issues),
        )

