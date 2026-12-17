"""Deterministic Level 2 decoded-pixel SHA-256 hashing."""

from __future__ import annotations

import hashlib
from pathlib import Path

from PIL import Image, ImageOps

from ..contracts import PixelHashConfig


def compute_decoded_pixel_hash(
    image_path: Path,
    config: PixelHashConfig | None = None,
) -> tuple[str, str, tuple[int, int]]:
    """Compute a canonical SHA-256 over EXIF-oriented decoded pixels.

    Representation: `pixel_hash_v1|<mode>|<width>x<height>|` + raw pixel bytes.
    Preserves true alpha transparency (`RGBA`) while normalizing opaque images to `RGB`,
    so two images with identical rendered pixels but different EXIF/metadata or encoding
    containers produce the exact same decoded pixel hash.
    """
    cfg = config or PixelHashConfig()
    with Image.open(image_path) as raw_im:
        raw_im.load()
        im = ImageOps.exif_transpose(raw_im) if cfg.apply_exif_orientation else raw_im.copy()
        has_alpha = "A" in im.getbands() or (im.mode == "P" and "transparency" in im.info)
        if has_alpha:
            rgba = im.convert("RGBA")
            min_alpha, _ = rgba.getchannel("A").getextrema()
            if min_alpha < 255:
                canonical = rgba
                mode = cfg.canonical_mode_alpha
            else:
                canonical = rgba.convert(cfg.canonical_mode_opaque)
                mode = cfg.canonical_mode_opaque
        else:
            canonical = im.convert(cfg.canonical_mode_opaque)
            mode = cfg.canonical_mode_opaque

        w, h = canonical.size
        digest = hashlib.sha256()
        digest.update(f"pixel_hash:{cfg.version}|{mode}|{w}x{h}|".encode("ascii"))
        digest.update(canonical.tobytes())
        return digest.hexdigest(), mode, (w, h)

