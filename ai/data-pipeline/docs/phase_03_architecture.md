# Phase 3 Architecture — CPU Image Preprocessing (`RECUT-DATA-ENGINEERING-03`)

**Package:** `ai/data-pipeline/recut_dataset/preprocessing/`
**Registry Schema Version:** `3` (`MIGRATION_0001` + `MIGRATION_0002` + `MIGRATION_0003`)
**Preprocessing Version:** `1.0.0`

---

## 1. Processing DAG & Stage Scopes

```mermaid
flowchart TD
    B["Bronze Batch Membership (`content_objects.canonical_storage_path`)"] --> INS["preprocess_inspect (PER_ASSET / content_sha256)"]
    INS --> FP["preprocess_fingerprint (PER_ASSET / content_sha256)"]
    INS --> QS["preprocess_quality_signals (PER_ASSET / content_sha256)"]
    INS --> NRM["preprocess_normalize (PER_ASSET / content_sha256)"]
    FP --> DED["preprocess_deduplicate (PER_DATASET / corpus)"]
    INS --> AR["preprocess_asset_readiness (PER_ASSET / asset_id)"]
    QS --> AR
    NRM --> AR
    DED --> AR
    AR --> PR["preprocess_pair_readiness (PER_PAIR / pair_id)"]
    FP --> PR
    PR --> SIL["Silver Manifests, Reports & Review Contact Sheets"]
```

- **Content-level stages (`preprocess_inspect`, `preprocess_fingerprint`, `preprocess_quality_signals`, `preprocess_normalize`):** Keyed strictly by unique physical `content_sha256` from Bronze objects (`content_objects.canonical_storage_path`). Exact duplicate logical assets never recompute content stages.
- **Dataset-level stage (`preprocess_deduplicate`):** Compares indexed fingerprints from SQLite `content_fingerprints` across the corpus, classifies pairwise candidate edges (`within_sku`, `cross_sku`, `cross_source`, `reference_to_reference`, `target_to_target`, `reference_to_target`), builds non-transitive review clusters, and preserves historical candidates (`is_active=0`).
- **Asset-level stage (`preprocess_asset_readiness`):** Evaluates role-aware hard resolution gates (`reference >= 512px`, `target >= 768px`) and soft review signals (blur/shallow-DOF proxy, exposure, contrast, uniform borders, duplicate/cross-SKU candidates) without ever auto-rejecting artistic photography.
- **Pair-level stage (`preprocess_pair_readiness`):** Propagates asset readiness onto candidate pairs while strictly preserving ordered `reference_asset_ids` and never silently mutating pair membership.

---

## 2. Selective Cache Invalidation Matrix

| Configuration Change | `inspect` | `fingerprint` | `deduplicate` | `quality_signals` | `normalize` | `asset_readiness` | `pair_readiness` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Unchanged rerun | HIT | HIT | HIT | HIT | HIT | HIT | HIT |
| Duplicate threshold (`near_duplicate_max_distance`) | HIT | HIT | **RECOMPUTE** | HIT | HIT | **RECOMPUTE** | **RECOMPUTE** |
| Perceptual algorithm / hash size | HIT | **RECOMPUTE** | **RECOMPUTE** | HIT | HIT | **RECOMPUTE** | **RECOMPUTE** |
| Quality review thresholds | HIT | HIT | HIT | HIT | HIT | **RECOMPUTE** | **RECOMPUTE** |
| Normalization profile (`alpha_strategy`) | HIT | HIT | HIT | HIT | **RECOMPUTE** | **RECOMPUTE** | **RECOMPUTE** |
| New batch with K new images | K new | K new | **RECOMPUTE** | K new | K new | New/affected | New/affected |

---

## 3. Incremental Duplicate Index Complexity

- **Cold corpus build:** `O(N^2)` bitwise integer XOR + native `int.bit_count()` (`N*(N-1)/2 = 626,640` comparisons for `N=1,120`, completing in `< 0.5s` on CPU).
- **Incremental batch of `K` new objects against `N` existing objects:** `O(K*N + K^2)` comparisons without rescanning unchanged existing pairs.
- **Future scaling (>50,000 objects):** Multi-Index Hashing (MIH) over 4x16-bit prefix bands or BK-tree partitioning can replace the inner scan without changing `content_fingerprints` or `duplicate_candidates` schemas.

---

## 4. Registry Evolution (`MIGRATION_0003`)

Automatic SQLite online backup runs prior to schema upgrade (`registry/backups/dataset_registry_pre_v2_*.sqlite`). Migration `0003_preprocessing_tables` adds:
1. `content_fingerprints` — persistent pixel + perceptual hash index.
2. `duplicate_candidates` — pairwise candidate edges with threshold version & non-destructive `is_active` history.
3. `readiness_decisions` — asset & pair readiness records with config hash and explicit unresolved semantic checks.

