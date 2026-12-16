"""Pure read-only ingestion validator enforcing structural, image, checksum, and rights checks."""

from __future__ import annotations

from pathlib import Path
from typing import Iterable

from PIL import Image

from ..core.hashing import hash_file_sha256
from ..core.schemas import (
    AnnotationTaxonomy,
    ProductRecord,
    ReviewStatus,
    TrainingEligibility,
    TrainingRightsStatus,
    IdentityStatus,
    parse_semver_major,
    validate_portable_relative_path,
    validate_semver,
    validate_sha256,
)
from .adapters.base import normalize_media_type
from .contracts import (
    SUPPORTED_BUNDLE_MAJOR_VERSIONS,
    DiscoveredBatch,
    ValidatedAssetMetrics,
    ValidationIssue,
    ValidationReport,
)


class IngestionValidator:
    """Validate a DiscoveredBatch without mutating the registry or Bronze object store."""

    def __init__(
        self,
        *,
        verify_image_decode: bool = True,
        verify_image_dimensions: bool = True,
        taxonomy: AnnotationTaxonomy | None = None,
    ) -> None:
        self.verify_image_decode = verify_image_decode
        self.verify_image_dimensions = verify_image_dimensions
        self.taxonomy = taxonomy

    def validate(
        self,
        batch: DiscoveredBatch,
        *,
        known_sku_local_ids: Iterable[str] = (),
        known_asset_local_ids: Iterable[str] = (),
    ) -> ValidationReport:
        errors: list[ValidationIssue] = []
        warnings: list[ValidationIssue] = []

        for issue in batch.source_issues:
            if issue.severity == "ERROR":
                errors.append(issue)
            else:
                warnings.append(issue)

        # 1. Schema version compatibility
        try:
            validate_semver(batch.schema_version, "schema_version")
            major = parse_semver_major(batch.schema_version)
            if major not in SUPPORTED_BUNDLE_MAJOR_VERSIONS:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="UNSUPPORTED_SCHEMA_VERSION",
                        entity_type="batch",
                        source_local_id=batch.batch_id,
                        message=f"Unsupported batch schema_version {batch.schema_version!r}",
                    )
                )
        except ValueError as exc:
            errors.append(
                ValidationIssue(
                    severity="ERROR",
                    code="INVALID_SCHEMA_VERSION",
                    entity_type="batch",
                    source_local_id=batch.batch_id,
                    message=str(exc),
                )
            )

        # 2. Expected count completeness checks
        for key, actual_count in (
            ("assets", len(batch.assets)),
            ("products", len(batch.products)),
            ("pairs", len(batch.pairs)),
        ):
            expected = batch.expected_counts.get(key)
            if expected is not None and actual_count != expected:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="EXPECTED_COUNT_MISMATCH",
                        entity_type="batch",
                        source_local_id=batch.batch_id,
                        message=f"Batch expected {expected} {key}, found {actual_count}",
                    )
                )

        # 3. Product validation
        batch_product_ids: set[str] = set()
        for prod in batch.products:
            if not prod.sku_local_id or not prod.sku_local_id.strip():
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_SKU_ID",
                        entity_type="product",
                        source_local_id=None,
                        message="Product record missing sku_id",
                    )
                )
                continue
            if prod.sku_local_id in batch_product_ids:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="DUPLICATE_SKU_IN_BATCH",
                        entity_type="product",
                        source_local_id=prod.sku_local_id,
                        message=f"Duplicate sku_id {prod.sku_local_id!r} inside batch",
                    )
                )
                continue
            batch_product_ids.add(prod.sku_local_id)
            try:
                ProductRecord(
                    sku_id=prod.sku_local_id,
                    product_family_id=prod.product_family_id,
                    category=prod.category,
                    product_subtype=prod.product_subtype,
                    brand=prod.brand,
                    product_name=prod.product_name,
                    formulation=prod.formulation,
                    volume=prod.volume,
                    packaging_version=prod.packaging_version,
                    identity_evidence=list(prod.identity_evidence),
                    verification_status=prod.verification_status,
                )
            except Exception as exc:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="INVALID_PRODUCT_RECORD",
                        entity_type="product",
                        source_local_id=prod.sku_local_id,
                        message=f"Invalid product schema: {exc}",
                    )
                )

        all_valid_skus = batch_product_ids | set(known_sku_local_ids)

        # 4. Asset validation (existence, SHA-256, byte size, Pillow decode, dimensions, provenance, rights)
        batch_asset_ids: set[str] = set()
        asset_metrics: dict[str, ValidatedAssetMetrics] = {}
        unique_bytes: dict[str, int] = {}

        for asset in batch.assets:
            aid = asset.source_local_id
            if not aid or not aid.strip():
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_ASSET_ID",
                        entity_type="asset",
                        source_local_id=None,
                        message="Asset record missing source_local_id / asset_id",
                    )
                )
                continue
            if aid in batch_asset_ids:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="DUPLICATE_ASSET_ID_IN_BATCH",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Duplicate asset_id {aid!r} within batch",
                    )
                )
                continue
            batch_asset_ids.add(aid)

            # Portable relative path validation
            try:
                validate_portable_relative_path(asset.source_relative_path)
            except ValueError as exc:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="INVALID_RELATIVE_PATH",
                        entity_type="asset",
                        source_local_id=aid,
                        message=str(exc),
                    )
                )
                continue

            # Rights safety check
            if asset.training_approved and asset.training_rights_status != TrainingRightsStatus.CONFIRMED:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="UNCONFIRMED_TRAINING_APPROVAL",
                        entity_type="asset",
                        source_local_id=aid,
                        message="training_approved=True is prohibited when training_rights_status is not 'confirmed'",
                    )
                )

            # Provenance presence check
            if not asset.provenance.source_record_ref and not asset.provenance.provider:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_PROVENANCE",
                        entity_type="asset",
                        source_local_id=aid,
                        message="Asset record lacks required source provenance reference or provider",
                    )
                )

            # SKU reference check when asset declares a SKU
            if asset.sku_local_id and asset.sku_local_id not in all_valid_skus:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="UNKNOWN_ASSET_SKU_REFERENCE",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Asset references unknown sku_id {asset.sku_local_id!r}",
                    )
                )

            # Physical file check
            src_path: Path | None = asset.resolved_source_path
            if src_path is None or not src_path.is_file():
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_IMAGE_FILE",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Image file missing on disk: {asset.source_relative_path!r}",
                    )
                )
                continue
            if src_path.is_symlink() or src_path.is_junction():
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="SYMLINK_SOURCE_FILE",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Refusing symlink/junction source file: {asset.source_relative_path!r}",
                    )
                )
                continue

            actual_size = src_path.stat().st_size
            if actual_size <= 0:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="EMPTY_IMAGE_FILE",
                        entity_type="asset",
                        source_local_id=aid,
                        message=f"Image file is empty (0 bytes): {asset.source_relative_path!r}",
                    )
                )
                continue
            if asset.declared_file_size_bytes is not None and actual_size != asset.declared_file_size_bytes:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="FILE_SIZE_MISMATCH",
                        entity_type="asset",
                        source_local_id=aid,
                        message=(
                            f"File size mismatch for {aid}: declared {asset.declared_file_size_bytes}, "
                            f"actual {actual_size}"
                        ),
                    )
                )

            actual_sha = hash_file_sha256(src_path)
            if asset.declared_sha256 is not None:
                try:
                    declared_norm = validate_sha256(asset.declared_sha256, "declared_sha256")
                    if actual_sha != declared_norm:
                        errors.append(
                            ValidationIssue(
                                severity="ERROR",
                                code="SHA256_MISMATCH",
                                entity_type="asset",
                                source_local_id=aid,
                                message=f"SHA-256 mismatch for {aid}: declared {declared_norm}, actual {actual_sha}",
                            )
                        )
                except ValueError as exc:
                    errors.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="INVALID_DECLARED_SHA256",
                            entity_type="asset",
                            source_local_id=aid,
                            message=str(exc),
                        )
                    )

            actual_w: int | None = asset.declared_width
            actual_h: int | None = asset.declared_height
            actual_fmt: str | None = None

            if self.verify_image_decode:
                try:
                    with Image.open(src_path) as img:
                        img.verify()
                    with Image.open(src_path) as img:
                        img.load()
                        actual_w, actual_h = img.size
                        actual_fmt = (img.format or "").upper() or None
                except Exception as exc:
                    errors.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="INVALID_IMAGE_DECODE",
                            entity_type="asset",
                            source_local_id=aid,
                            message=f"Image failed Pillow decode verification: {exc}",
                        )
                    )
                    continue

                if self.verify_image_dimensions:
                    if asset.declared_width is not None and actual_w != asset.declared_width:
                        errors.append(
                            ValidationIssue(
                                severity="ERROR",
                                code="WIDTH_MISMATCH",
                                entity_type="asset",
                                source_local_id=aid,
                                message=f"Width mismatch for {aid}: declared {asset.declared_width}, actual {actual_w}",
                            )
                        )
                    if asset.declared_height is not None and actual_h != asset.declared_height:
                        errors.append(
                            ValidationIssue(
                                severity="ERROR",
                                code="HEIGHT_MISMATCH",
                                entity_type="asset",
                                source_local_id=aid,
                                message=f"Height mismatch for {aid}: declared {asset.declared_height}, actual {actual_h}",
                            )
                        )
                if actual_fmt and asset.declared_media_type != "application/octet-stream":
                    actual_mime = normalize_media_type(actual_fmt)
                    if actual_mime != asset.declared_media_type:
                        errors.append(
                            ValidationIssue(
                                severity="ERROR",
                                code="FORMAT_MISMATCH",
                                entity_type="asset",
                                source_local_id=aid,
                                message=(
                                    f"Format mismatch for {aid}: declared {asset.declared_media_type}, "
                                    f"actual {actual_mime} ({actual_fmt})"
                                ),
                            )
                        )

            asset_metrics[aid] = ValidatedAssetMetrics(
                source_local_id=aid,
                actual_sha256=actual_sha,
                actual_file_size_bytes=actual_size,
                actual_width=actual_w,
                actual_height=actual_h,
                actual_format=actual_fmt,
            )
            unique_bytes.setdefault(actual_sha, actual_size)

        # 5. Pair referential & ordering validation
        all_valid_assets = batch_asset_ids | set(known_asset_local_ids)
        batch_pair_ids: set[str] = set()

        for pair in batch.pairs:
            pid = pair.pair_local_id
            if not pid or not pid.strip():
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="MISSING_PAIR_ID",
                        entity_type="pair",
                        source_local_id=None,
                        message="Pair record missing pair_id / candidate_id",
                    )
                )
                continue
            if pid in batch_pair_ids:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="DUPLICATE_PAIR_ID_IN_BATCH",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Duplicate pair_id {pid!r} inside batch",
                    )
                )
                continue
            batch_pair_ids.add(pid)

            if pair.sku_local_id not in all_valid_skus:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PAIR_UNKNOWN_SKU",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Pair {pid!r} references unknown sku_id {pair.sku_local_id!r}",
                    )
                )

            if not pair.reference_local_ids:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PAIR_EMPTY_REFERENCES",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Pair {pid!r} must contain at least one reference asset",
                    )
                )
            elif len(set(pair.reference_local_ids)) != len(pair.reference_local_ids):
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PAIR_DUPLICATE_REFERENCES",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Pair {pid!r} contains duplicate reference_asset_ids",
                    )
                )

            if pair.target_local_id in pair.reference_local_ids:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PAIR_TARGET_IN_REFERENCES",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Pair {pid!r} includes target_asset_id {pair.target_local_id!r} inside reference_asset_ids",
                    )
                )

            for ref_id in pair.reference_local_ids:
                if ref_id not in all_valid_assets:
                    errors.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="PAIR_MISSING_REFERENCE_ASSET",
                            entity_type="pair",
                            source_local_id=pid,
                            message=f"Pair {pid!r} references missing reference asset {ref_id!r}",
                        )
                    )

            if pair.target_local_id not in all_valid_assets:
                errors.append(
                    ValidationIssue(
                        severity="ERROR",
                        code="PAIR_MISSING_TARGET_ASSET",
                        entity_type="pair",
                        source_local_id=pid,
                        message=f"Pair {pid!r} references missing target asset {pair.target_local_id!r}",
                    )
                )

            if pair.training_eligibility == TrainingEligibility.APPROVED:
                if pair.review_status != ReviewStatus.APPROVED or pair.identity_status != IdentityStatus.VERIFIED:
                    errors.append(
                        ValidationIssue(
                            severity="ERROR",
                            code="PAIR_PREMATURE_TRAINING_APPROVAL",
                            entity_type="pair",
                            source_local_id=pid,
                            message="Pair training_eligibility='approved' requires review_status='approved' and identity_status='verified'",
                        )
                    )

        return ValidationReport(
            valid=len(errors) == 0,
            errors=tuple(errors),
            warnings=tuple(warnings),
            asset_metrics=asset_metrics,
            total_unique_bytes_on_disk=sum(unique_bytes.values()),
        )

