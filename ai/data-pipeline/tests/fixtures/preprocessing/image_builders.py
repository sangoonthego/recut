"""Controlled synthetic image fixtures for Phase 3 preprocessing tests."""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw


def create_textured_image(
    path: Path,
    *,
    width: int = 800,
    height: int = 800,
    seed: int = 1,
    fmt: str = "PNG",
    mode: str = "RGB",
    quality: int = 92,
) -> Path:
    """Create a rich high-contrast deterministic synthetic image with distinct gradients & shapes."""
    path.parent.mkdir(parents=True, exist_ok=True)
    base = Image.new("RGB", (width, height), (210, 215, 220))
    draw = ImageDraw.Draw(base)

    # Distinct spatial pattern so dHash/pHash distinguish different seeds reliably
    r0 = (seed * 53 + 29) % 200 + 20
    g0 = (seed * 97 + 41) % 200 + 20
    b0 = (seed * 131 + 67) % 200 + 20

    # Vertical or horizontal bands dependent on seed parity
    for i in range(6):
        c = ((r0 + i * 31) % 255, (g0 + i * 19) % 255, (b0 + i * 43) % 255)
        if seed % 2 == 0:
            x0 = int(width * i / 6)
            x1 = int(width * (i + 1) / 6)
            draw.rectangle([x0, 0, x1, height], fill=c)
        else:
            y0 = int(height * i / 6)
            y1 = int(height * (i + 1) / 6)
            draw.rectangle([0, y0, width, y1], fill=c)

    # Product-like bottle silhouette + sharp geometric label
    bx0 = width // 3 + (seed % 3 - 1) * (width // 12)
    bx1 = bx0 + width // 3
    by0 = height // 5
    by1 = int(height * 0.85)
    draw.rectangle([bx0, by0, bx1, by1], fill=(245, 240, 235), outline=(25, 25, 25), width=4)
    draw.rectangle([bx0 + 20, by0 + 60, bx1 - 20, by0 + 180], fill=(30, 35, 45))
    draw.ellipse([bx0 + 30, by0 + 220, bx1 - 30, by1 - 40], fill=(r0, g0, b0), outline=(10, 10, 10), width=3)

    if mode == "L":
        out = base.convert("L")
    elif mode == "RGBA":
        out = base.convert("RGBA")
        # Make top-left corner truly transparent
        px = out.load()
        for y in range(min(40, height)):
            for x in range(min(40, width)):
                px[x, y] = (255, 255, 255, 0)
    elif mode == "P":
        out = base.convert("P", palette=Image.Palette.ADAPTIVE, colors=64)
    else:
        out = base

    if fmt.upper() == "JPEG":
        out.convert("RGB").save(path, format="JPEG", quality=quality)
    else:
        out.save(path, format=fmt.upper())
    return path


def create_exif_rotated_jpeg(path: Path, *, width: int = 800, height: int = 600, orientation: int = 6) -> Path:
    """Create a JPEG whose stored dimensions are width x height with EXIF orientation tag set."""
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", (width, height), (200, 180, 160))
    draw = ImageDraw.Draw(img)
    draw.rectangle([20, 20, width // 2, height // 2], fill=(40, 90, 180))
    exif = img.getexif()
    exif[274] = orientation
    img.save(path, format="JPEG", exif=exif.tobytes(), quality=90)
    return path

