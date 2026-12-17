"""Deterministic CPU perceptual hashing (dHash and 2D-DCT pHash) using Pillow + numpy + scipy."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy.fft import dct

from ..contracts import PerceptualHashConfig


def _bits_to_hex(bits: np.ndarray) -> str:
    flat = bits.astype(np.uint8).ravel()
    value = 0
    for bit in flat:
        value = (value << 1) | int(bit)
    hex_len = (len(flat) + 3) // 4
    return f"{value:0{hex_len}x}"


def compute_dhash(image: Image.Image, *, hash_size: int = 8) -> str:
    """Compute standard horizontal difference hash (hash_size * hash_size bits)."""
    gray = image.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    return _bits_to_hex(diff)


def compute_phash(image: Image.Image, *, hash_size: int = 8) -> str:
    """Compute 2D-DCT perceptual hash (hash_size * hash_size bits) via scipy.fft.dct."""
    highfreq_factor = 4
    img_size = hash_size * highfreq_factor
    gray = image.convert("L").resize((img_size, img_size), Image.Resampling.LANCZOS)
    arr = np.asarray(gray, dtype=np.float64)
    dct_2d = dct(dct(arr, axis=0, norm="ortho"), axis=1, norm="ortho")
    low_freq = dct_2d[:hash_size, :hash_size]
    # Compute median excluding DC component [0, 0]
    flat_no_dc = low_freq.ravel()[1:]
    med = float(np.median(flat_no_dc))
    bits = low_freq > med
    return _bits_to_hex(bits)


def compute_perceptual_hash(
    image_path: Path,
    config: PerceptualHashConfig | None = None,
) -> str:
    """Compute configured deterministic perceptual hash on an EXIF-oriented image."""
    cfg = config or PerceptualHashConfig()
    with Image.open(image_path) as raw_im:
        raw_im.load()
        im = ImageOps.exif_transpose(raw_im) if cfg.apply_exif_orientation else raw_im.copy()
        if "A" in im.getbands() or (im.mode == "P" and "transparency" in im.info):
            # Composite transparent cutouts consistently on white for perceptual comparison
            rgba = im.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.getchannel("A"))
            work = bg
        else:
            work = im.convert("RGB")
    if cfg.algorithm == "phash":
        return compute_phash(work, hash_size=cfg.hash_size)
    return compute_dhash(work, hash_size=cfg.hash_size)


def hamming_distance(hex_a: str, hex_b: str) -> int:
    """Exact bit Hamming distance between two equal-length hex perceptual hashes."""
    if len(hex_a) != len(hex_b):
        raise ValueError(f"Cannot compare perceptual hashes of different lengths: {len(hex_a)} vs {len(hex_b)}")
    return (int(hex_a, 16) ^ int(hex_b, 16)).bit_count()

