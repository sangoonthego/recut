"""Multi-level deduplication: decoded pixel hashing, perceptual hashing, index, and candidates."""

from .candidates import classify_duplicate_candidates
from .index import IncrementalDuplicateIndex, IndexedFingerprint, PairwiseMatch
from .perceptual_hash import compute_dhash, compute_perceptual_hash, compute_phash, hamming_distance
from .pixel_hash import compute_decoded_pixel_hash

__all__ = [
    "IncrementalDuplicateIndex",
    "IndexedFingerprint",
    "PairwiseMatch",
    "classify_duplicate_candidates",
    "compute_decoded_pixel_hash",
    "compute_dhash",
    "compute_perceptual_hash",
    "compute_phash",
    "hamming_distance",
]

