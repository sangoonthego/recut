"""Persistent incremental duplicate index over SQLite content_fingerprints."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from ..contracts import DeduplicationConfig, PerceptualHashConfig
from ...core.registry import ProcessingRegistry
from .perceptual_hash import hamming_distance


@dataclass(frozen=True)
class IndexedFingerprint:
    content_sha256: str
    pixel_hash_sha256: str
    pixel_hash_mode: str
    perceptual_hash_hex: str
    perceptual_int: int


@dataclass(frozen=True)
class PairwiseMatch:
    content_hash_a: str
    content_hash_b: str
    distance: int
    exact_pixel_match: bool


class IncrementalDuplicateIndex:
    """CPU-exact pairwise Hamming-distance & decoded-pixel index backed by SQLite.

    Complexity:
      - Full cold build: O(N^2) integer XOR + native bit_count (~0.6M ops for N=1,120, <0.15s in Python 3.13).
      - Incremental batch of K new objects against N existing: O(K * N + K^2) comparisons,
        never re-comparing unchanged (existing x existing) pairs!
      - Future scale (>50k images): VP-tree / BK-tree / multi-index hashing (MIH) can replace
        the inner scan without changing the persisted fingerprint or candidate contracts.
    """

    def __init__(
        self,
        registry: ProcessingRegistry,
        phash_config: PerceptualHashConfig,
        dedup_config: DeduplicationConfig,
    ) -> None:
        self.registry = registry
        self.phash_config = phash_config
        self.dedup_config = dedup_config

    def load_entries(self, content_hashes: Sequence[str] | None = None) -> list[IndexedFingerprint]:
        rows = self.registry.list_content_fingerprints(
            algorithm=self.phash_config.algorithm,
            hash_size=self.phash_config.hash_size,
            implementation_version=self.phash_config.implementation_version,
            content_hashes=content_hashes,
        )
        return [
            IndexedFingerprint(
                content_sha256=str(r["content_sha256"]),
                pixel_hash_sha256=str(r["pixel_hash_sha256"]),
                pixel_hash_mode=str(r["pixel_hash_mode"]),
                perceptual_hash_hex=str(r["perceptual_hash_hex"]),
                perceptual_int=int(str(r["perceptual_hash_hex"]), 16),
            )
            for r in rows
        ]

    def find_matches(
        self,
        entries: Sequence[IndexedFingerprint],
        *,
        new_content_hashes: set[str] | None = None,
    ) -> tuple[list[PairwiseMatch], int]:
        """Find all exact decoded-pixel and perceptual near-duplicate pairs within threshold.

        If `new_content_hashes` is supplied (incremental mode), compares only
        `(new x existing)` and `(new x new)` pairs; otherwise scans all `N*(N-1)/2` pairs.
        """
        ordered = sorted(entries, key=lambda e: e.content_sha256)
        max_dist = self.dedup_config.near_duplicate_max_distance
        matches: list[PairwiseMatch] = []
        comparisons = 0

        if new_content_hashes is None:
            n = len(ordered)
            for i in range(n):
                ei = ordered[i]
                pi = ei.perceptual_int
                px_i = ei.pixel_hash_sha256
                sha_i = ei.content_sha256
                for j in range(i + 1, n):
                    ej = ordered[j]
                    comparisons += 1
                    exact_px = px_i == ej.pixel_hash_sha256
                    dist = (pi ^ ej.perceptual_int).bit_count()
                    if exact_px or dist <= max_dist:
                        matches.append(
                            PairwiseMatch(
                                content_hash_a=sha_i,
                                content_hash_b=ej.content_sha256,
                                distance=0 if exact_px else dist,
                                exact_pixel_match=exact_px,
                            )
                        )
        else:
            new_entries = [e for e in ordered if e.content_sha256 in new_content_hashes]
            old_entries = [e for e in ordered if e.content_sha256 not in new_content_hashes]
            # new x existing
            for en in new_entries:
                for eo in old_entries:
                    comparisons += 1
                    exact_px = en.pixel_hash_sha256 == eo.pixel_hash_sha256
                    dist = hamming_distance(en.perceptual_hash_hex, eo.perceptual_hash_hex)
                    if exact_px or dist <= max_dist:
                        a, b = sorted((en.content_sha256, eo.content_sha256))
                        matches.append(
                            PairwiseMatch(
                                content_hash_a=a,
                                content_hash_b=b,
                                distance=0 if exact_px else dist,
                                exact_pixel_match=exact_px,
                            )
                        )
            # new x new
            for i in range(len(new_entries)):
                ei = new_entries[i]
                for j in range(i + 1, len(new_entries)):
                    ej = new_entries[j]
                    comparisons += 1
                    exact_px = ei.pixel_hash_sha256 == ej.pixel_hash_sha256
                    dist = hamming_distance(ei.perceptual_hash_hex, ej.perceptual_hash_hex)
                    if exact_px or dist <= max_dist:
                        matches.append(
                            PairwiseMatch(
                                content_hash_a=ei.content_sha256,
                                content_hash_b=ej.content_sha256,
                                distance=0 if exact_px else dist,
                                exact_pixel_match=exact_px,
                            )
                        )

        matches.sort(key=lambda m: (m.distance, m.content_hash_a, m.content_hash_b))
        return matches, comparisons
