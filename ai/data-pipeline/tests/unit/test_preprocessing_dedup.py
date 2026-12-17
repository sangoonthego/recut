"""Unit tests for decoded pixel hashing, perceptual hashing, and incremental duplicate index."""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

from recut_dataset.core.hashing import hash_file_sha256
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import ContentObjectRecord
from recut_dataset.preprocessing.contracts import DeduplicationConfig, PerceptualHashConfig
from recut_dataset.preprocessing.deduplication import (
    IncrementalDuplicateIndex,
    classify_duplicate_candidates,
    compute_decoded_pixel_hash,
    compute_perceptual_hash,
    hamming_distance,
)


def _draw_scene(path: Path, variant: int, *, size: tuple[int, int] = (512, 512), fmt: str = "PNG", quality: int = 90) -> Path:
    im = Image.new("RGB", size, (235, 235, 240))
    draw = ImageDraw.Draw(im)
    w, h = size
    if variant == 1:
        # Bright left half, dark right half, horizontal stripes
        draw.rectangle([0, 0, w // 2, h], fill=(240, 210, 190))
        draw.rectangle([w // 2, 0, w, h], fill=(30, 50, 80))
        draw.ellipse([w // 4, h // 4, 3 * w // 4, 3 * h // 4], fill=(180, 80, 90))
    else:
        # Distinct viewpoint/composition: dark top, bright bottom, diagonal triangle
        draw.rectangle([0, 0, w, h // 2], fill=(25, 30, 35))
        draw.rectangle([0, h // 2, w, h], fill=(230, 240, 220))
        draw.polygon([(w // 6, h // 6), (5 * w // 6, h // 2), (w // 4, 5 * h // 6)], fill=(60, 170, 120))
    if fmt == "JPEG":
        im.save(path, format="JPEG", quality=quality)
    else:
        im.save(path, format="PNG")
    return path


def test_decoded_pixel_hash_matches_across_metadata_and_container_changes(tmp_path: Path) -> None:
    p1 = _draw_scene(tmp_path / "img1.png", variant=1, fmt="PNG")
    # Save exact same decoded pixels with different PNG compression level & metadata
    p2 = tmp_path / "img2_repacked.png"
    with Image.open(p1) as im:
        im.save(p2, format="PNG", compress_level=1)

    assert hash_file_sha256(p1) != hash_file_sha256(p2)  # Different encoded bytes
    px1, mode1, dims1 = compute_decoded_pixel_hash(p1)
    px2, mode2, dims2 = compute_decoded_pixel_hash(p2)
    assert px1 == px2
    assert mode1 == mode2 == "RGB"
    assert dims1 == dims2 == (512, 512)


def test_perceptual_hash_detects_resized_recompressed_and_distinguishes_different_viewpoints(tmp_path: Path) -> None:
    orig = _draw_scene(tmp_path / "orig.png", variant=1, size=(600, 600), fmt="PNG")
    recomp = _draw_scene(tmp_path / "recomp.jpg", variant=1, size=(420, 420), fmt="JPEG", quality=60)
    different = _draw_scene(tmp_path / "different.png", variant=2, size=(600, 600), fmt="PNG")

    for algo in ("dhash", "phash"):
        cfg = PerceptualHashConfig(algorithm=algo, hash_size=8)
        h_orig_1 = compute_perceptual_hash(orig, cfg)
        h_orig_2 = compute_perceptual_hash(orig, cfg)
        h_recomp = compute_perceptual_hash(recomp, cfg)
        h_diff = compute_perceptual_hash(different, cfg)

        assert h_orig_1 == h_orig_2  # Deterministic
        assert hamming_distance(h_orig_1, h_recomp) <= 4
        assert hamming_distance(h_orig_1, h_diff) > 10


def test_incremental_duplicate_index_cross_sku_conflict_and_threshold_history(tmp_path: Path) -> None:
    db_path = tmp_path / "reg.sqlite"
    orig = _draw_scene(tmp_path / "a.png", variant=1, size=(512, 512))
    near = _draw_scene(tmp_path / "b.jpg", variant=1, size=(384, 384), fmt="JPEG", quality=65)
    diff = _draw_scene(tmp_path / "c.png", variant=2, size=(512, 512))

    ph_cfg = PerceptualHashConfig(algorithm="dhash", hash_size=8)
    with ProcessingRegistry(db_path) as reg:
        reg.initialize()
        shas = []
        for p in (orig, near, diff):
            s = hash_file_sha256(p)
            shas.append(s)
            reg.register_content_object(
                ContentObjectRecord(content_sha256=s, media_type="image/png", width=512, height=512, file_size_bytes=p.stat().st_size)
            )
            px, mode, _ = compute_decoded_pixel_hash(p)
            ph = compute_perceptual_hash(p, ph_cfg)
            reg.upsert_content_fingerprint(
                content_sha256=s,
                algorithm=ph_cfg.algorithm,
                hash_size=ph_cfg.hash_size,
                implementation_version=ph_cfg.implementation_version,
                pixel_hash_sha256=px,
                pixel_hash_mode=mode,
                pixel_hash_version="1.0.0",
                perceptual_hash_hex=ph,
                input_fingerprint=s,
            )

        # Incremental comparison: compare new content `near` against existing `orig` and `diff`
        dedup_cfg = DeduplicationConfig(threshold_version="1.0.0", near_duplicate_max_distance=5)
        idx = IncrementalDuplicateIndex(reg, ph_cfg, dedup_cfg)
        entries = idx.load_entries()
        matches, comps = idx.find_matches(entries, new_content_hashes={shas[1]})
        assert comps == 2  # Only near x orig and near x diff (NOT orig x diff!)
        assert len(matches) == 1

        # Cross-SKU conflict classification
        assets_by_content = {
            shas[0]: [{"asset_id": "a1", "asset_type": "reference", "storage_root_id": "codex", "sku_id": "sku_001"}],
            shas[1]: [{"asset_id": "b1", "asset_type": "target", "storage_root_id": "colab", "sku_id": "sku_002"}],
            shas[2]: [{"asset_id": "c1", "asset_type": "target", "storage_root_id": "codex", "sku_id": "sku_003"}],
        }
        cands, clusters = classify_duplicate_candidates(
            matches=matches,
            assets_by_content=assets_by_content,
            phash_config=ph_cfg,
            dedup_config=dedup_cfg,
        )
        assert len(cands) == 1
        assert cands[0]["candidate_type"] == "CROSS_SKU_CONFLICT"
        assert "cross_sku" in cands[0]["relationship_scopes"]
        assert "cross_source" in cands[0]["relationship_scopes"]
        assert len(clusters) == 1

        # Sync v1.0.0 then sync stricter threshold v2.0.0 -> v1.0.0 history preserved with is_active=0!
        reg.sync_duplicate_candidates(algorithm="dhash", hash_size=8, threshold_version="1.0.0", candidates=cands)
        assert len(reg.list_active_duplicate_candidates(algorithm="dhash", hash_size=8)) == 1
        reg.sync_duplicate_candidates(algorithm="dhash", hash_size=8, threshold_version="2.0.0", candidates=[])
        assert len(reg.list_active_duplicate_candidates(algorithm="dhash", hash_size=8)) == 0
        total_history = reg.connect().execute("SELECT COUNT(*) FROM duplicate_candidates").fetchone()[0]
        assert total_history == 1  # Historical candidate preserved!

