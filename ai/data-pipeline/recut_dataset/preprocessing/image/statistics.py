"""Fast deterministic CPU visual quality signal extraction and local OCR availability probe."""

from __future__ import annotations

from pathlib import Path
import shutil
from typing import Any

import numpy as np
from PIL import Image, ImageOps

from ..contracts import QualitySignalsConfig


def probe_local_ocr() -> dict[str, Any]:
    """Audit whether an authorized local CPU OCR engine is installed (zero installs, zero APIs)."""
    for pkg in ("rapidocr_onnxruntime", "pytesseract", "easyocr", "paddleocr"):
        try:
            __import__(pkg)
            if pkg == "pytesseract" and shutil.which("tesseract") is None:
                continue
            return {"status": "AVAILABLE", "engine": pkg}
        except Exception:
            continue
    return {
        "status": "OCR_NOT_AVAILABLE",
        "engine": None,
        "promotional_overlay_status": "unknown",
        "note": "No local OCR engine installed; semantic overlay detection deferred to Phase 4.",
    }


def compute_image_quality_signals(
    image_path: Path,
    inspection_metadata: dict[str, Any],
    config: QualitySignalsConfig | None = None,
) -> dict[str, Any]:
    """Compute inexpensive deterministic visual signals using Pillow + numpy on CPU.

    These are technical image statistics, NOT semantic quality labels or aesthetic scores.
    """
    cfg = config or QualitySignalsConfig()
    with Image.open(image_path) as raw_im:
        raw_im.load()
        im = ImageOps.exif_transpose(raw_im)

        has_alpha = bool(inspection_metadata.get("has_alpha", False))
        transparent_fraction = 0.0
        if has_alpha:
            rgba = im.convert("RGBA")
            alpha_arr = np.asarray(rgba.getchannel("A"), dtype=np.uint8)
            transparent_fraction = float(np.mean(alpha_arr < 255))
            rgb = rgba.convert("RGB")
        else:
            rgb = im.convert("RGB")

    # Downscale analysis copy deterministically for fast CPU statistics (never modifies stored image!)
    max_edge = cfg.analysis_max_edge
    if max(rgb.width, rgb.height) > max_edge:
        scale = max_edge / float(max(rgb.width, rgb.height))
        new_w = max(1, int(round(rgb.width * scale)))
        new_h = max(1, int(round(rgb.height * scale)))
        rgb_small = rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
    else:
        rgb_small = rgb

    arr = np.asarray(rgb_small, dtype=np.float32)  # H x W x 3 in [0, 255]
    # ITU-R BT.601 luminance
    gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    brightness_mean = float(np.mean(gray))
    brightness_std = float(np.std(gray))
    overexposure_fraction = float(np.mean(gray >= 250.0))
    underexposure_fraction = float(np.mean(gray <= 10.0))

    # Discrete 4-neighbor Laplacian variance as deterministic blur/sharpness proxy
    if gray.shape[0] >= 3 and gray.shape[1] >= 3:
        lap = (
            -4.0 * gray[1:-1, 1:-1]
            + gray[:-2, 1:-1]
            + gray[2:, 1:-1]
            + gray[1:-1, :-2]
            + gray[1:-1, 2:]
        )
        sharpness_laplacian_var = float(np.var(lap))
    else:
        sharpness_laplacian_var = 0.0

    # HSV saturation mean
    hsv_arr = np.asarray(rgb_small.convert("HSV"), dtype=np.float32)
    saturation_mean = float(np.mean(hsv_arr[:, :, 1])) / 255.0

    # Dominant RGB (median channel values rounded cleanly)
    dominant_rgb = [int(round(float(np.median(arr[:, :, c])))) for c in range(3)]

    # Uniform border/padding indicator: measure fraction of outer rows/cols with std < 2.0
    row_stds = np.std(gray, axis=1)
    col_stds = np.std(gray, axis=0)
    top_pad = 0
    for s in row_stds:
        if s < 2.0:
            top_pad += 1
        else:
            break
    bot_pad = 0
    for s in row_stds[::-1]:
        if s < 2.0:
            bot_pad += 1
        else:
            break
    left_pad = 0
    for s in col_stds:
        if s < 2.0:
            left_pad += 1
        else:
            break
    right_pad = 0
    for s in col_stds[::-1]:
        if s < 2.0:
            right_pad += 1
        else:
            break

    h_s, w_s = gray.shape
    v_frac = min(1.0, (top_pad + bot_pad) / float(max(1, h_s)))
    h_frac = min(1.0, (left_pad + right_pad) / float(max(1, w_s)))
    uniform_border_fraction = float(max(v_frac, h_frac))

    return {
        "calculation_version": cfg.version,
        "resolution_short_edge": int(inspection_metadata["short_edge"]),
        "resolution_long_edge": int(inspection_metadata["long_edge"]),
        "aspect_ratio": float(inspection_metadata["aspect_ratio"]),
        "brightness_mean": round(brightness_mean, 4),
        "brightness_std": round(brightness_std, 4),
        "sharpness_laplacian_var": round(sharpness_laplacian_var, 4),
        "overexposure_fraction": round(overexposure_fraction, 6),
        "underexposure_fraction": round(underexposure_fraction, 6),
        "saturation_mean": round(saturation_mean, 6),
        "dominant_rgb": dominant_rgb,
        "has_transparency": bool(inspection_metadata.get("has_non_opaque_alpha", False)),
        "transparent_pixel_fraction": round(transparent_fraction, 6),
        "uniform_border_fraction": round(uniform_border_fraction, 6),
        "ocr": probe_local_ocr(),
    }

