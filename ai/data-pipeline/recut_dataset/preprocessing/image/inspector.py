"""Deterministic CPU image inspection with EXIF, ICC, alpha, and resource-limit checks."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image, ImageCms

from ..contracts import ResourceLimitsConfig, TechnicalStatus

INSPECTION_IMPLEMENTATION_VERSION = "1.0.0"

_SRGB_PROFILE_HINTS = ("srgb", "c2ci", "c2")


def describe_icc_profile(icc_bytes: bytes | None) -> tuple[bool, str | None, bool]:
    """Return (has_icc, description, is_standard_srgb)."""
    if not icc_bytes:
        return False, None, True
    try:
        profile = ImageCms.ImageCmsProfile(io.BytesIO(icc_bytes))
        desc = (ImageCms.getProfileDescription(profile) or "").strip()
    except Exception:
        return True, "UNPARSEABLE_ICC", False
    low = desc.lower()
    is_srgb = any(
        low == hint or low.startswith(hint + " ") or ("srgb" in low)
        for hint in _SRGB_PROFILE_HINTS
    )
    return True, desc or "UNNAMED_ICC", is_srgb


def inspect_image_file(
    image_path: Path,
    *,
    content_sha256: str,
    supported_formats: tuple[str, ...] = ("JPEG", "PNG", "WEBP"),
    limits: ResourceLimitsConfig | None = None,
) -> dict[str, Any]:
    """Inspect a Bronze image file deterministically without modifying it.

    Returns a dictionary containing `image_metadata`, `technical_status`, `warnings`, `errors`.
    """
    lim = limits or ResourceLimitsConfig()
    allowed_formats = {f.upper() for f in supported_formats}
    warnings: list[str] = []
    errors: list[str] = []

    if not image_path.is_file():
        return {
            "content_sha256": content_sha256,
            "inspection_version": INSPECTION_IMPLEMENTATION_VERSION,
            "technical_status": TechnicalStatus.INVALID.value,
            "image_metadata": {"decode_status": "missing_file"},
            "warnings": [],
            "errors": ["MISSING_SOURCE_FILE"],
        }

    file_size = image_path.stat().st_size
    if file_size <= 0:
        return {
            "content_sha256": content_sha256,
            "inspection_version": INSPECTION_IMPLEMENTATION_VERSION,
            "technical_status": TechnicalStatus.INVALID.value,
            "image_metadata": {"decode_status": "empty_file", "file_size_bytes": 0},
            "warnings": [],
            "errors": ["EMPTY_IMAGE_FILE"],
        }

    if file_size > lim.max_file_bytes:
        errors.append("FILE_SIZE_LIMIT_EXCEEDED")

    prev_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = lim.max_pixels
    try:
        with Image.open(image_path) as im:
            im.verify()
        with Image.open(image_path) as im:
            im.load()
            actual_format = (im.format or "UNKNOWN").upper()
            enc_w, enc_h = im.size
            color_mode = im.mode
            n_frames = int(getattr(im, "n_frames", 1))
            is_animated = bool(getattr(im, "is_animated", False)) or n_frames > 1
            exif = im.getexif()
            exif_orientation = int(exif.get(274, 1)) if exif else 1
            if exif_orientation not in {1, 2, 3, 4, 5, 6, 7, 8}:
                warnings.append(f"UNUSUAL_EXIF_ORIENTATION:{exif_orientation}")
                exif_orientation = 1

            # Display dimensions after EXIF orientation
            if exif_orientation in {5, 6, 7, 8}:
                disp_w, disp_h = enc_h, enc_w
            else:
                disp_w, disp_h = enc_w, enc_h

            icc_bytes = im.info.get("icc_profile")
            has_icc, icc_desc, icc_is_srgb = describe_icc_profile(icc_bytes)
            if has_icc and icc_desc == "UNPARSEABLE_ICC":
                warnings.append("UNPARSEABLE_ICC_PROFILE")
            elif has_icc and not icc_is_srgb:
                warnings.append(f"NON_SRGB_ICC_PROFILE:{icc_desc}")

            has_alpha_band = "A" in im.getbands() or (im.mode == "P" and "transparency" in im.info)
            has_non_opaque_alpha = False
            if has_alpha_band:
                rgba = im.convert("RGBA")
                min_alpha, _ = rgba.getchannel("A").getextrema()
                has_non_opaque_alpha = min_alpha < 255

            if actual_format not in allowed_formats:
                errors.append(f"UNSUPPORTED_FORMAT:{actual_format}")
            if enc_w <= 0 or enc_h <= 0:
                errors.append("INVALID_DIMENSIONS")
            if max(disp_w, disp_h) > lim.max_dimension:
                errors.append("MAX_DIMENSION_EXCEEDED")
            if disp_w * disp_h > lim.max_pixels:
                errors.append("MAX_PIXELS_EXCEEDED")
            if is_animated:
                if lim.reject_animated:
                    errors.append("ANIMATED_OR_MULTIFRAME_UNSUPPORTED")
                else:
                    warnings.append("ANIMATED_OR_MULTIFRAME_IMAGE")
            if exif_orientation != 1:
                warnings.append(f"EXIF_ORIENTATION_REQUIRES_TRANSPOSE:{exif_orientation}")
            if color_mode not in {"RGB", "RGBA"}:
                warnings.append(f"NON_RGB_COLOR_MODE:{color_mode}")

            short_edge = min(disp_w, disp_h)
            long_edge = max(disp_w, disp_h)
            aspect_ratio = round(disp_w / disp_h, 6) if disp_h > 0 else 0.0

            metadata: dict[str, Any] = {
                "content_sha256": content_sha256,
                "decode_status": "ok",
                "actual_format": actual_format,
                "encoded_width": enc_w,
                "encoded_height": enc_h,
                "display_width": disp_w,
                "display_height": disp_h,
                "short_edge": short_edge,
                "long_edge": long_edge,
                "megapixels": round((disp_w * disp_h) / 1_000_000.0, 4),
                "aspect_ratio": aspect_ratio,
                "file_size_bytes": file_size,
                "color_mode": color_mode,
                "has_alpha": has_alpha_band,
                "has_non_opaque_alpha": has_non_opaque_alpha,
                "has_icc_profile": has_icc,
                "icc_profile_description": icc_desc,
                "icc_is_srgb": icc_is_srgb,
                "exif_orientation": exif_orientation,
                "is_animated": is_animated,
                "frame_count": n_frames,
            }
    except Image.DecompressionBombError:
        errors.append("DECOMPRESSION_BOMB_LIMIT_EXCEEDED")
        metadata = {"content_sha256": content_sha256, "decode_status": "decompression_bomb", "file_size_bytes": file_size}
    except Exception as exc:
        errors.append(f"IMAGE_DECODE_FAILURE:{type(exc).__name__}")
        metadata = {"content_sha256": content_sha256, "decode_status": "failed", "file_size_bytes": file_size}
    finally:
        Image.MAX_IMAGE_PIXELS = prev_max

    if errors:
        status = TechnicalStatus.INVALID
    elif warnings:
        status = TechnicalStatus.WARNING
    else:
        status = TechnicalStatus.VALID

    return {
        "content_sha256": content_sha256,
        "inspection_version": INSPECTION_IMPLEMENTATION_VERSION,
        "technical_status": status.value,
        "image_metadata": metadata,
        "warnings": warnings,
        "errors": errors,
    }

