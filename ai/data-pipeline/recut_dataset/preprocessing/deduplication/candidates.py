"""Duplicate candidate classification (within/cross SKU, ref/target scopes) and review clusters."""

from __future__ import annotations

import collections
from typing import Any, Sequence

from ..contracts import DeduplicationConfig, DuplicateCandidateType, PerceptualHashConfig
from ...core.hashing import canonical_hash
from .index import PairwiseMatch


def classify_duplicate_candidates(
    *,
    matches: Sequence[PairwiseMatch],
    assets_by_content: dict[str, list[dict[str, Any]]],
    phash_config: PerceptualHashConfig,
    dedup_config: DeduplicationConfig,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Classify pairwise matches into structured candidate edges and optional review clusters.

    Connected review clusters are strictly review aids and MUST NOT be interpreted as
    transitive equivalence between non-adjacent members.
    """
    candidates: list[dict[str, Any]] = []
    adj: dict[str, set[str]] = collections.defaultdict(set)

    for m in matches:
        assets_a = assets_by_content.get(m.content_hash_a, [])
        assets_b = assets_by_content.get(m.content_hash_b, [])

        skus_a = {a["sku_id"] for a in assets_a if a.get("sku_id")}
        skus_b = {a["sku_id"] for a in assets_b if a.get("sku_id")}
        types_a = {a["asset_type"] for a in assets_a if a.get("asset_type")}
        types_b = {a["asset_type"] for a in assets_b if a.get("asset_type")}
        sources_a = {a["storage_root_id"] for a in assets_a if a.get("storage_root_id")}
        sources_b = {a["storage_root_id"] for a in assets_b if a.get("storage_root_id")}

        scopes: list[str] = []
        if skus_a and skus_b:
            if skus_a & skus_b:
                scopes.append("within_sku")
            if (skus_a - skus_b) or (skus_b - skus_a):
                scopes.append("cross_sku")
        if sources_a and sources_b and ((sources_a - sources_b) or (sources_b - sources_a)):
            scopes.append("cross_source")
        if "reference" in types_a and "reference" in types_b:
            scopes.append("reference_to_reference")
        if "target" in types_a and "target" in types_b:
            scopes.append("target_to_target")
        if ("reference" in types_a and "target" in types_b) or ("target" in types_a and "reference" in types_b):
            scopes.append("reference_to_target")

        is_cross_sku = "cross_sku" in scopes and not (skus_a & skus_b)
        if m.exact_pixel_match:
            cand_type = (
                DuplicateCandidateType.CROSS_SKU_CONFLICT.value
                if is_cross_sku
                else DuplicateCandidateType.EXACT_DECODED_PIXEL.value
            )
        elif is_cross_sku and m.distance <= dedup_config.strict_duplicate_max_distance:
            cand_type = DuplicateCandidateType.CROSS_SKU_CONFLICT.value
        else:
            cand_type = DuplicateCandidateType.PERCEPTUAL_NEAR_DUPLICATE.value

        cand_id = f"dup_{canonical_hash({'a': m.content_hash_a, 'b': m.content_hash_b, 'algo': phash_config.algorithm, 'sz': phash_config.hash_size, 't': cand_type, 'tv': dedup_config.threshold_version})[:20]}"
        candidates.append(
            {
                "candidate_id": cand_id,
                "content_hash_a": m.content_hash_a,
                "content_hash_b": m.content_hash_b,
                "algorithm": phash_config.algorithm,
                "hash_size": phash_config.hash_size,
                "distance": m.distance,
                "candidate_type": cand_type,
                "threshold_version": dedup_config.threshold_version,
                "relationship_scopes": sorted(scopes),
                "evidence": {
                    "exact_pixel_match": m.exact_pixel_match,
                    "assets_a": [a["asset_id"] for a in assets_a],
                    "assets_b": [a["asset_id"] for a in assets_b],
                    "skus_a": sorted(skus_a),
                    "skus_b": sorted(skus_b),
                    "asset_types_a": sorted(types_a),
                    "asset_types_b": sorted(types_b),
                },
                "review_status": "pending",
            }
        )
        adj[m.content_hash_a].add(m.content_hash_b)
        adj[m.content_hash_b].add(m.content_hash_a)

    # Also detect Level 1 exact-file duplicates (multiple logical assets sharing the SAME content_sha256)
    for sha, a_list in sorted(assets_by_content.items()):
        if len(a_list) > 1:
            skus = {a["sku_id"] for a in a_list if a.get("sku_id")}
            sources = {a["storage_root_id"] for a in a_list if a.get("storage_root_id")}
            types = {a["asset_type"] for a in a_list if a.get("asset_type")}
            scopes = []
            if len(skus) > 1:
                scopes.append("cross_sku")
            elif len(skus) == 1:
                scopes.append("within_sku")
            if len(sources) > 1:
                scopes.append("cross_source")
            if "reference" in types and "target" in types:
                scopes.append("reference_to_target")
            cand_type = (
                DuplicateCandidateType.CROSS_SKU_CONFLICT.value
                if len(skus) > 1
                else DuplicateCandidateType.EXACT_FILE.value
            )
            cand_id = f"dup_{canonical_hash({'a': sha, 'b': sha, 'algo': 'sha256', 't': cand_type, 'tv': dedup_config.threshold_version})[:20]}"
            candidates.append(
                {
                    "candidate_id": cand_id,
                    "content_hash_a": sha,
                    "content_hash_b": sha,
                    "algorithm": phash_config.algorithm,
                    "hash_size": phash_config.hash_size,
                    "distance": 0,
                    "candidate_type": cand_type,
                    "threshold_version": dedup_config.threshold_version,
                    "relationship_scopes": sorted(scopes),
                    "evidence": {
                        "exact_file_duplicate": True,
                        "assets_a": [a["asset_id"] for a in a_list],
                        "assets_b": [a["asset_id"] for a in a_list],
                        "skus_a": sorted(skus),
                        "skus_b": sorted(skus),
                    },
                    "review_status": "pending",
                }
            )

    # Build connected review clusters (explicitly flagged non-transitive!)
    visited: set[str] = set()
    clusters: list[dict[str, Any]] = []
    for node in sorted(adj.keys()):
        if node in visited:
            continue
        comp: list[str] = []
        stack = [node]
        visited.add(node)
        while stack:
            curr = stack.pop()
            comp.append(curr)
            for nb in sorted(adj[curr]):
                if nb not in visited:
                    visited.add(nb)
                    stack.append(nb)
        comp.sort()
        clusters.append(
            {
                "cluster_id": f"clu_{canonical_hash({'members': comp})[:16]}",
                "member_count": len(comp),
                "members": comp[: dedup_config.max_cluster_size_report],
                "truncated": len(comp) > dedup_config.max_cluster_size_report,
                "note": "Review cluster only; membership does not imply transitive visual equivalence.",
            }
        )

    clusters.sort(key=lambda c: (-c["member_count"], c["cluster_id"]))
    return candidates, clusters

