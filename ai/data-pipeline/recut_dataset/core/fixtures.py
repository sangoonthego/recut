"""Deterministic synthetic fixture helpers for IDEP Phase 1 smoke runs, tests, and benchmarks."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from .hashing import hash_file_sha256
from .registry import ProcessingRegistry
from .schemas import (
    AcquisitionBatchRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    IngestionStatus,
    QualityStatus,
    SourceProvenance,
    TrainingRightsStatus,
)


def create_fixture_png(
    path: Path,
    *,
    width: int = 64,
    height: int = 64,
    seed_index: int = 1,
) -> Path:
    """Create a deterministic, visually distinct PNG fixture using Pillow."""
    path.parent.mkdir(parents=True, exist_ok=True)
    r = (seed_index * 41 + 17) % 256
    g = (seed_index * 83 + 53) % 256
    b = (seed_index * 127 + 97) % 256
    img = Image.new("RGB", (width, height), color=(r, g, b))
    draw = ImageDraw.Draw(img)
    accent = ((r + 90) % 256, (g + 60) % 256, (b + 120) % 256)
    box_x = min(width - 4, 4 + (seed_index * 5) % max(1, width // 2))
    box_y = min(height - 4, 4 + (seed_index * 7) % max(1, height // 2))
    draw.rectangle([box_x, box_y, min(width - 2, box_x + 12), min(height - 2, box_y + 12)], fill=accent)
    img.save(path, format="PNG")
    return path


def register_fixture_assets(
    *,
    storage_root: Path,
    registry: ProcessingRegistry,
    batch_id: str,
    start_index: int,
    count: int,
    subdir: str = "bronze/fixtures",
) -> list[AssetRecord]:
    """Generate and register `count` unique fixture PNG assets into `registry`."""
    batch = AcquisitionBatchRecord(
        batch_id=batch_id,
        source_type=BatchSourceType.FIXTURE_TEST,
        source_identifier=f"fixture_factory:{batch_id}",
        expected_asset_count=count,
        ingestion_status=IngestionStatus.COMPLETED,
        completed_at=datetime.now(timezone.utc),
    )
    registry.register_batch(batch)

    dimensions = [(64, 64), (80, 64), (64, 80), (96, 64)]
    created: list[AssetRecord] = []
    for offset in range(count):
        idx = start_index + offset
        w, h = dimensions[(idx - 1) % len(dimensions)]
        rel_path = f"{subdir}/{batch_id}/img_{idx:03d}.png"
        full_path = storage_root / rel_path
        create_fixture_png(full_path, width=w, height=h, seed_index=idx)
        sha = hash_file_sha256(full_path)
        rec = AssetRecord(
            asset_id=f"asset_{idx:03d}",
            content_sha256=sha,
            storage_root_id="test_store",
            storage_path=rel_path,
            source_batch_id=batch_id,
            asset_type=AssetType.REFERENCE if idx % 2 == 1 else AssetType.TARGET,
            media_type="image/png",
            width=w,
            height=h,
            file_size_bytes=full_path.stat().st_size,
            source_provenance=SourceProvenance(
                source_type=BatchSourceType.FIXTURE_TEST,
                provider="fixture_factory",
                source_record_ref=f"{batch_id}:{idx:03d}",
            ),
            quality_status=QualityStatus.PENDING,
            training_rights_status=TrainingRightsStatus.UNVERIFIED,
            training_approved=False,
        )
        registry.register_asset(rec)
        created.append(rec)
    return created


def make_test_pipeline_config(storage_root: Path, extra_stages: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build a minimal validated pipeline config dictionary pointing at an isolated storage root."""
    return {
        "pipeline_version": "0.1.0",
        "schema_version": "1.0.0",
        "execution_mode": "fixture_smoke",
        "storage": {
            "root": str(storage_root),
            "storage_root_id": "test_store",
        },
        "stages": extra_stages or {
            "fixture_image_inspect": {
                "enabled": True,
                "stage_version": "1.0.0",
                "include_color_stats": True,
                "color_precision": 2,
                "min_dimension_px": 16,
            },
            "fixture_asset_metadata": {
                "enabled": True,
                "stage_version": "1.0.0",
                "include_aspect_bucket": True,
                "label_prefix": "recut_fixture",
            },
            "fixture_corpus_summary": {
                "enabled": True,
                "stage_version": "1.0.0",
                "summary_format": "v1",
            },
        },
    }
