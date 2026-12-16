"""Unit tests for the pure read-only ingestion validator."""

from __future__ import annotations

from dataclasses import replace
from pathlib import Path

from recut_dataset.core.schemas import TrainingRightsStatus
from recut_dataset.ingestion.adapters import ColabBundleAdapter
from recut_dataset.ingestion.contracts import StagedPairInput
from recut_dataset.ingestion.testing_fixtures import build_colab_bundle
from recut_dataset.ingestion.validator import IngestionValidator


def test_validator_catches_missing_corrupt_checksum_and_dimension_errors(tmp_path: Path) -> None:
    validator = IngestionValidator()

    # 1. Missing image file
    b_missing = build_colab_bundle(tmp_path / "missing_img")
    (b_missing / "images" / "ref_01.png").unlink()
    rep_missing = validator.validate(ColabBundleAdapter(b_missing).load())
    assert rep_missing.valid is False
    assert any(e.code == "MISSING_IMAGE_FILE" for e in rep_missing.errors)

    # 2. Invalid/corrupt non-image bytes
    b_corrupt = build_colab_bundle(
        tmp_path / "corrupt_img",
        assets_spec=[
            {"asset_id": "bad1", "filename": "not_an_image.png", "copy_bytes": b"NOT_A_PNG_FILE", "width": 64, "height": 64}
        ],
        products=[],
        pairs=[],
    )
    rep_corrupt = validator.validate(ColabBundleAdapter(b_corrupt).load())
    assert rep_corrupt.valid is False
    assert any(e.code == "INVALID_IMAGE_DECODE" for e in rep_corrupt.errors)

    # 3. SHA-256 mismatch
    b_sha = build_colab_bundle(
        tmp_path / "bad_sha",
        assets_spec=[
            {"asset_id": "s1", "filename": "img.png", "seed": 51, "override_sha256": "f" * 64}
        ],
        products=[],
        pairs=[],
    )
    rep_sha = validator.validate(ColabBundleAdapter(b_sha).load())
    assert rep_sha.valid is False
    assert any(e.code == "SHA256_MISMATCH" for e in rep_sha.errors)

    # 4. Dimension mismatch
    b_dim = build_colab_bundle(
        tmp_path / "bad_dim",
        assets_spec=[
            {"asset_id": "d1", "filename": "img.png", "seed": 52, "width": 64, "height": 64, "override_width": 999}
        ],
        products=[],
        pairs=[],
    )
    rep_dim = validator.validate(ColabBundleAdapter(b_dim).load())
    assert rep_dim.valid is False
    assert any(e.code == "WIDTH_MISMATCH" for e in rep_dim.errors)


def test_validator_catches_path_traversal_broken_pairs_and_unconfirmed_training_approval(tmp_path: Path) -> None:
    validator = IngestionValidator()
    b_dir = build_colab_bundle(tmp_path / "valid_base")
    batch = ColabBundleAdapter(b_dir).load()

    # Path traversal injected into StagedAssetInput
    bad_path_asset = replace(batch.assets[0], source_relative_path="../escape.png")
    rep_path = validator.validate(replace(batch, assets=(bad_path_asset, batch.assets[1])))
    assert rep_path.valid is False
    assert any(e.code == "INVALID_RELATIVE_PATH" for e in rep_path.errors)

    # Unconfirmed training_approved=True rejected
    bad_rights_asset = replace(
        batch.assets[0],
        training_rights_status=TrainingRightsStatus.UNVERIFIED,
        training_approved=True,
    )
    rep_rights = validator.validate(replace(batch, assets=(bad_rights_asset, batch.assets[1])))
    assert rep_rights.valid is False
    assert any(e.code == "UNCONFIRMED_TRAINING_APPROVAL" for e in rep_rights.errors)

    # Broken pair: target inside reference list + missing reference asset + duplicate references
    p0 = batch.pairs[0]
    bad_pair = StagedPairInput(
        pair_local_id="bad_pair_1",
        sku_local_id=p0.sku_local_id,
        reference_local_ids=(p0.target_local_id, p0.target_local_id, "nonexistent_ref"),
        target_local_id=p0.target_local_id,
        pair_type=p0.pair_type,
        identity_status=p0.identity_status,
        review_status=p0.review_status,
        training_eligibility=p0.training_eligibility,
    )
    rep_pair = validator.validate(replace(batch, pairs=(bad_pair,)))
    assert rep_pair.valid is False
    codes = {e.code for e in rep_pair.errors}
    assert "PAIR_DUPLICATE_REFERENCES" in codes
    assert "PAIR_TARGET_IN_REFERENCES" in codes
    assert "PAIR_MISSING_REFERENCE_ASSET" in codes

