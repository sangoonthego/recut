"""Unit tests for Phase 3 image inspection and non-destructive normalization."""

from __future__ import annotations

import io
from pathlib import Path
from PIL import Image

from recut_dataset.core.hashing import hash_file_sha256
from recut_dataset.preprocessing.contracts import NormalizationConfig, TechnicalStatus
from recut_dataset.preprocessing.image.inspector import inspect_image_file
from recut_dataset.preprocessing.image.normalizer import normalize_image_bytes


def _make_rich_rgb(width: int = 800, height: int = 600) -> Image.Image:
    im = Image.new("RGB", (width, height), (220, 210, 200))
    for x in range(50, 300):
        for y in range(50, 300):
            im.putpixel((x, y), (40, 80, 150))
    return im


def test_exif_orientation_inspection_and_non_destructive_normalization(tmp_path: Path) -> None:
    p = tmp_path / "rotated.jpg"
    im = _make_rich_rgb(800, 600)
    exif = im.getexif()
    exif[274] = 6  # Rotate 90 CW -> display dimensions become 600 x 800
    im.save(p, format="JPEG", exif=exif.tobytes(), quality=92)

    sha = hash_file_sha256(p)
    insp = inspect_image_file(p, content_sha256=sha)
    assert insp["technical_status"] == TechnicalStatus.WARNING.value
    meta = insp["image_metadata"]
    assert (meta["encoded_width"], meta["encoded_height"]) == (800, 600)
    assert (meta["display_width"], meta["display_height"]) == (600, 800)
    assert meta["exif_orientation"] == 6

    out_bytes, applied, out_meta = normalize_image_bytes(p, meta, NormalizationConfig())
    assert out_bytes is not None
    assert any(a.startswith("exif_transpose") for a in applied)
    assert (out_meta["width"], out_meta["height"]) == (600, 800)
    with Image.open(io.BytesIO(out_bytes)) as norm_im:
        assert norm_im.size == (600, 800)
        assert norm_im.mode == "RGB"


def test_rgb_reuse_grayscale_and_alpha_normalization(tmp_path: Path) -> None:
    cfg_preserve = NormalizationConfig(alpha_strategy="preserve_rgba_png")
    cfg_flatten = NormalizationConfig(alpha_strategy="flatten_white")

    # 1. Compatible RGB JPEG with orient=1 reuses original directly (zero copy!)
    rgb_p = tmp_path / "clean_rgb.jpg"
    _make_rich_rgb(800, 600).save(rgb_p, format="JPEG", quality=92)
    insp_rgb = inspect_image_file(rgb_p, content_sha256=hash_file_sha256(rgb_p))
    assert insp_rgb["technical_status"] == TechnicalStatus.VALID.value
    out_rgb, applied_rgb, meta_rgb = normalize_image_bytes(rgb_p, insp_rgb["image_metadata"], cfg_preserve)
    assert out_rgb is None
    assert applied_rgb == []
    assert meta_rgb["reused_original"] is True

    # 2. Grayscale L PNG normalizes to RGB preserving exact aspect ratio (800x600)
    gray_p = tmp_path / "gray.png"
    _make_rich_rgb(800, 600).convert("L").save(gray_p, format="PNG")
    insp_gray = inspect_image_file(gray_p, content_sha256=hash_file_sha256(gray_p))
    out_gray, applied_gray, meta_gray = normalize_image_bytes(gray_p, insp_gray["image_metadata"], cfg_preserve)
    assert out_gray is not None
    assert (meta_gray["width"], meta_gray["height"]) == (800, 600)
    assert meta_gray["color_mode"] == "RGB"
    assert any("L->RGB" in a for a in applied_gray)

    # 3. Truly transparent RGBA PNG: preserved under preserve_rgba_png, flattened under flatten_white
    rgba_p = tmp_path / "alpha.png"
    rgba_im = _make_rich_rgb(600, 600).convert("RGBA")
    rgba_im.putpixel((0, 0), (0, 0, 0, 0))
    rgba_im.save(rgba_p, format="PNG")
    insp_rgba = inspect_image_file(rgba_p, content_sha256=hash_file_sha256(rgba_p))
    assert insp_rgba["image_metadata"]["has_non_opaque_alpha"] is True
    # Already RGBA PNG with orient=1 & sRGB reuses original under preserve_rgba_png!
    out_keep, _, meta_keep = normalize_image_bytes(rgba_p, insp_rgba["image_metadata"], cfg_preserve)
    assert out_keep is None
    assert meta_keep["reused_original"] is True
    # Flattening explicitly converts to opaque RGB PNG
    out_flat, applied_flat, meta_flat = normalize_image_bytes(rgba_p, insp_rgba["image_metadata"], cfg_flatten)
    assert out_flat is not None
    assert meta_flat["color_mode"] == "RGB"
    assert "flatten_alpha_over_white" in applied_flat


def test_corrupted_unsupported_and_animated_images_rejected(tmp_path: Path) -> None:
    # 1. Corrupted bytes
    bad_p = tmp_path / "corrupt.jpg"
    bad_p.write_bytes(b"NOT_A_VALID_JPEG")
    insp_bad = inspect_image_file(bad_p, content_sha256=hash_file_sha256(bad_p))
    assert insp_bad["technical_status"] == TechnicalStatus.INVALID.value
    assert any("IMAGE_DECODE_FAILURE" in e for e in insp_bad["errors"])

    # 2. Unsupported BMP format
    bmp_p = tmp_path / "unsupported.bmp"
    _make_rich_rgb(600, 600).save(bmp_p, format="BMP")
    insp_bmp = inspect_image_file(bmp_p, content_sha256=hash_file_sha256(bmp_p))
    assert insp_bmp["technical_status"] == TechnicalStatus.INVALID.value
    assert "UNSUPPORTED_FORMAT:BMP" in insp_bmp["errors"]

    # 3. Animated multi-frame WEBP rejected when reject_animated=True
    anim_p = tmp_path / "anim.webp"
    f1 = Image.new("RGB", (600, 600), (100, 100, 100))
    f2 = Image.new("RGB", (600, 600), (150, 150, 150))
    f1.save(anim_p, format="WEBP", save_all=True, append_images=[f2], duration=100)
    insp_anim = inspect_image_file(anim_p, content_sha256=hash_file_sha256(anim_p))
    assert insp_anim["technical_status"] == TechnicalStatus.INVALID.value
    assert "ANIMATED_OR_MULTIFRAME_UNSUPPORTED" in insp_anim["errors"]

