"""Typed quality signal records with explicit method, version, and limitations."""

from __future__ import annotations

from typing import Any

from ..contracts import QualitySignalRecord

_SIGNAL_DESCRIPTIONS: dict[str, tuple[str, str]] = {
    "resolution_short_edge": ("exif_display_min_dimension", "Technical pixel count only; does not measure perceptual detail."),
    "aspect_ratio": ("exif_display_width_over_height", "Geometric ratio only; framing suitability requires semantic review."),
    "brightness_mean": ("bt601_luminance_mean_512px", "Dark or high-key editorial lighting can legitimately deviate."),
    "brightness_std": ("bt601_luminance_std_512px", "Low contrast may be an intentional minimalist creative style."),
    "sharpness_laplacian_var": ("discrete_4n_laplacian_variance_512px", "Shallow depth-of-field bokeh lowers global Laplacian variance even when product is sharp."),
    "overexposure_fraction": ("luminance_ge_250_fraction", "Seamless white packshot backgrounds naturally have high bright-pixel fractions."),
    "underexposure_fraction": ("luminance_le_10_fraction", "Dark sculptural luxury backgrounds naturally have high dark-pixel fractions."),
    "saturation_mean": ("hsv_saturation_mean_normalized", "Monochrome or clinical styles legitimately exhibit low saturation."),
    "transparent_pixel_fraction": ("alpha_lt_255_fraction", "Cutout product references frequently use transparent backgrounds intentionally."),
    "uniform_border_fraction": ("outer_strip_low_std_fraction", "Seamless studio backdrops can resemble uniform borders without being invalid padding."),
}


def build_quality_signal_records(
    *,
    entity_id: str,
    raw_signals: dict[str, Any],
    input_fingerprint: str,
) -> list[QualitySignalRecord]:
    """Convert raw statistics dictionary into versioned QualitySignalRecord objects."""
    version = str(raw_signals.get("calculation_version", "1.0.0"))
    records: list[QualitySignalRecord] = []
    for name, (method, limitation) in _SIGNAL_DESCRIPTIONS.items():
        if name in raw_signals:
            records.append(
                QualitySignalRecord(
                    entity_id=entity_id,
                    signal_name=name,
                    signal_value=raw_signals[name],
                    calculation_method=method,
                    implementation_version=version,
                    input_fingerprint=input_fingerprint,
                    limitations=limitation,
                )
            )
    return records

