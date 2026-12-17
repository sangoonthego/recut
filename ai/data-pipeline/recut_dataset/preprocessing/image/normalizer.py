"""Non-destructive deterministic CPU image normalization preserving aspect ratio and geometry."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from PIL import Image, ImageCms, ImageOps

from ..contracts import NormalizationConfig


def needs_normalization(inspection_metadata: dict[str, Any], config: NormalizationConfig) -> tuple[bool, list[str]]:
    """Determine whether an image requires pixel/profile normalization or can reuse Bronze unchanged."""
    reasons: list[str] = []
    if int(inspection_metadata.get("exif_orientation", 1)) != 1:
        reasons.append("exif_transpose")
    has_icc = bool(inspection_metadata.get("has_icc_profile", False))
    icc_is_srgb = bool(inspection_metadata.get("icc_is_srgb", True))
    if has_icc and not icc_is_srgb:
        reasons.append("icc_to_srgb")

    mode = str(inspection_metadata.get("color_mode", "RGB"))
    has_alpha = bool(inspection_metadata.get("has_alpha", False))
    has_non_opaque = bool(inspection_metadata.get("has_non_opaque_alpha", False))

    if mode != "RGB":
        if has_alpha and has_non_opaque and config.alpha_strategy == "preserve_rgba_png":
            if mode != "RGBA" or str(inspection_metadata.get("actual_format", "")).upper() != "PNG":
                reasons.append("convert_to_lossless_rgba_png")
            # Already RGBA PNG with orient=1 & sRGB can reuse original!
        elif has_alpha and config.alpha_strategy == "flatten_white":
            reasons.append("flatten_alpha_white_rgb")
        else:
            reasons.append(f"convert_mode_{mode}_to_rgb")

    if not config.reuse_compatible_original and not reasons:
        reasons.append("force_profile_reencode")

    return (len(reasons) > 0), reasons


def normalize_image_bytes(
    src_path: Path,
    inspection_metadata: dict[str, Any],
    config: NormalizationConfig,
) -> tuple[bytes | None, list[str], dict[str, Any]]:
    """Apply lossless non-destructive normalization when required.

    Never stretches, upscales, crops, removes backgrounds, or enhances aesthetics.
    Returns `(normalized_bytes_or_None_if_reused, transformations_applied, output_metadata)`.
    """
    should_transform, planned_reasons = needs_normalization(inspection_metadata, config)
    if not should_transform:
        return (
            None,
            [],
            {
                "width": inspection_metadata["display_width"],
                "height": inspection_metadata["display_height"],
                "color_mode": inspection_metadata["color_mode"],
                "format": inspection_metadata["actual_format"],
                "color_space": config.target_color_space,
                "reused_original": True,
            },
        )

    applied: list[str] = []
    with Image.open(src_path) as raw_im:
        raw_im.load()
        icc_bytes = raw_im.info.get("icc_profile")
        exif_orient = int(inspection_metadata.get("exif_orientation", 1))
        img = raw_im.copy()

    # 1. EXIF orientation transpose
    if exif_orient != 1:
        img = ImageOps.exif_transpose(img)
        applied.append(f"exif_transpose:{exif_orient}")

    # 2. Separate alpha if present so ICC conversion runs safely on RGB channels
    has_alpha = bool(inspection_metadata.get("has_alpha", False))
    has_non_opaque = bool(inspection_metadata.get("has_non_opaque_alpha", False))
    alpha_channel: Image.Image | None = None

    if has_alpha:
        rgba_img = img.convert("RGBA")
        if has_non_opaque and config.alpha_strategy == "preserve_rgba_png":
            alpha_channel = rgba_img.getchannel("A")
            rgb_img = rgba_img.convert("RGB")
            applied.append("preserve_alpha_channel")
        elif config.alpha_strategy == "flatten_white":
            bg = Image.new("RGB", rgba_img.size, (255, 255, 255))
            bg.paste(rgba_img, mask=rgba_img.getchannel("A"))
            rgb_img = bg
            applied.append("flatten_alpha_over_white")
        else:
            rgb_img = rgba_img.convert("RGB")
            applied.append("drop_opaque_alpha_to_rgb")
    else:
        if img.mode != "RGB":
            applied.append(f"convert_mode:{img.mode}->RGB")
        rgb_img = img.convert("RGB")

    # 3. ICC profile conversion to sRGB when non-sRGB ICC is embedded
    if icc_bytes and not bool(inspection_metadata.get("icc_is_srgb", True)):
        try:
            src_profile = ImageCms.ImageCmsProfile(io.BytesIO(icc_bytes))
            srgb_profile = ImageCms.createProfile("sRGB")
            converted = ImageCms.profileToProfile(
                rgb_img,
                src_profile,
                srgb_profile,
                renderingIntent=ImageCms.Intent.PERCEPTUAL,
                outputMode="RGB",
            )
            if converted is not None:
                rgb_img = converted
                applied.append(f"icc_to_srgb:{inspection_metadata.get('icc_profile_description')}")
        except Exception:
            applied.append("icc_conversion_fallback_unparseable")

    # Re-attach preserved alpha channel if configured
    if alpha_channel is not None:
        final_img = Image.merge("RGBA", (*rgb_img.split(), alpha_channel))
    else:
        final_img = rgb_img

    # Encode lossless PNG with deterministic parameters (no volatile timestamps)
    buf = io.BytesIO()
    final_img.save(buf, format="PNG", optimize=False, compress_level=6)
    out_bytes = buf.getvalue()
    if not applied:
        applied.extend(planned_reasons)

    out_meta = {
        "width": final_img.width,
        "height": final_img.height,
        "color_mode": final_img.mode,
        "format": "PNG",
        "color_space": config.target_color_space,
        "reused_original": False,
        "byte_size": len(out_bytes),
    }
    return out_bytes, applied, out_meta

