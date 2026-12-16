"""Unit tests for Phase 2 unified ingestion contracts and canonical ID namespacing."""

from __future__ import annotations

from pydantic import ValidationError
import pytest

from recut_dataset.core.schemas import BatchSourceType
from recut_dataset.ingestion.contracts import (
    BUNDLE_SCHEMA_VERSION,
    BundleManifest,
    IngestionAction,
    IngestionState,
)
from recut_dataset.ingestion.reconciler import make_canonical_id


def test_bundle_manifest_valid_and_rejects_unsupported_major() -> None:
    manifest = BundleManifest(
        batch_id="colab_batch_01",
        source_type=BatchSourceType.COLAB_ACQUISITION,
        source_namespace="colab_r1",
        source_identifier="colab:batch_01",
        schema_version=BUNDLE_SCHEMA_VERSION,
        expected_counts={"assets": 2, "products": 1, "pairs": 1},
        manifest_checksums={"assets.jsonl": "a" * 64},
    )
    assert manifest.completion_status == "completed"
    assert manifest.schema_version == "1.0.0"

    # Major version 2 rejected
    with pytest.raises(ValidationError):
        BundleManifest(
            batch_id="b2",
            source_type=BatchSourceType.COLAB_ACQUISITION,
            source_namespace="colab_r1",
            source_identifier="colab:b2",
            schema_version="2.0.0",
        )

    # Invalid manifest checksum rejected
    with pytest.raises(ValidationError):
        BundleManifest(
            batch_id="b3",
            source_type=BatchSourceType.COLAB_ACQUISITION,
            source_namespace="colab_r1",
            source_identifier="colab:b3",
            manifest_checksums={"assets.jsonl": "not-sha256"},
        )


def test_canonical_id_namespacing_prevents_cross_source_collisions() -> None:
    codex_sku = make_canonical_id("codex_acquisition_v1", "sku_0001")
    colab_sku = make_canonical_id("colab_round_01", "sku_0001")
    manual_sku = make_canonical_id("manual_batch_01", "sku_0001")

    assert codex_sku == "codex_acquisition_v1:sku_0001"
    assert len({codex_sku, colab_sku, manual_sku}) == 3

    # Very long identifiers stay bounded and deterministic
    long_id_1 = make_canonical_id("very_long_namespace_" * 5, "very_long_local_id_" * 6)
    long_id_2 = make_canonical_id("very_long_namespace_" * 5, "very_long_local_id_" * 6)
    assert long_id_1 == long_id_2
    assert len(long_id_1) <= 128


def test_all_required_ingestion_actions_and_states_present() -> None:
    expected_actions = {
        "NEW_CONTENT",
        "EXISTING_CONTENT",
        "NEW_SOURCE_RECORD",
        "EXISTING_SOURCE_RECORD",
        "METADATA_CHANGED",
        "PRODUCT_CONFLICT",
        "PAIR_CONFLICT",
        "INVALID_RECORD",
        "QUARANTINED",
        "UNPAIRED",
    }
    assert expected_actions == {a.value for a in IngestionAction}

    expected_states = {
        "DISCOVER",
        "PLAN",
        "VALIDATE",
        "STAGE_OBJECTS",
        "COMMIT_REGISTRY",
        "VERIFY",
        "COMPLETED",
        "FAILED",
        "BLOCKED",
    }
    assert expected_states == {s.value for s in IngestionState}

