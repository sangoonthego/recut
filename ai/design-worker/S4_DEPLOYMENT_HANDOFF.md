# RECUT-DESIGN-WORKER-S4 — Switchable Baseline & Serum LoRA V3 Deployment Handoff

## 1. Overview

S4 upgrades the ReCut Design Generation worker (`ai/design-worker/`) to support runtime switching between:

| Variant | Profile ID | Foundation Checkpoint | LoRA Adapter | Sampling Defaults | Target GPU |
|---|---|---|---|---|---|
| `baseline` | `flux3-klein-int8-convrot-s2-4` | `flux3-image-klein-int8-convrot.safetensors` (5.43 GiB, Distilled flow-map INT8 ConvRot) | None | `steps=16, cfg=1.0, euler, simple` | T4 / L4 |
| `v3` | `flux3-klein-base-bf16-lora-v3-s4` | `flux3-image-klein-base-bf16.safetensors` (10.32 GiB, Non-distilled Base BF16) | `recut_serum_lora_v3_bf16.safetensors` (76.66 MiB, rank=16, alpha=16) | `steps=28, cfg=4.0, euler, simple` | L4 recommended (T4 lowvram/slower) |

Switching `MODEL_VARIANT` (`"baseline" | "v3"`) and `LORA_STRENGTH` (`0.0–2.0`, default `1.0`) is done directly in Cell 1 of `ReCut_FLUX_Worker_Runtime_S4.ipynb` with **no bundle rebuild or re-upload**.

## 2. Verified Compatibility Summary

- **Pinned ComfyUI revision:** `d01a94788a03b30ee1772a764e438686dcdc0408` (**VERIFIED**).
- **LoRA V3 format & key coverage:** `recut_serum_lora_v3_bf16.safetensors` (SHA-256 `214049f44569cca80c50a722f09f8998571b1129409d544bf2f242d7c9be82d8`, `80,381,272` B, `516` tensors / `258` modules, `FP16`, `rank=16`, no `.alpha` tensors -> ComfyUI effective scale `1.0 = alpha/rank`). All **516/516 tensors (258/258 modules)** map natively to `comfy.ldm.flux3.model.Flux3` via `comfy/lora.py` + `comfy/weight_adapter/lora.py` (`LoRAAdapter.load` `.lora_B.weight`/`.lora_A.weight`) with **0 missing keys, 0 shape mismatches, and zero conversion required** (**VERIFIED**).
- **Why V3 uses FLUX Klein Base BF16 instead of INT8 ConvRot Baseline:**
  - `flux3-image-klein-int8-convrot.safetensors` (`5,827,874,779` B) is the **step-distilled flow-map** model (`flow_map=True`, `ref_time_in` present, `steps=16, cfg=1.0`).
  - LoRA V3 was trained on **non-distilled FLUX Klein Base BF16** (`black-forest-labs/flux-3-image-klein-base`, rev `617a460237d514f6affc64684ca4e7fb2edecd5c`, `flow_map=False`, CFG-guided).
  - The exact Base BF16 checkpoint (`11,076,957,072` B, SHA-256 `5c921759dc03663dbb67df11d8e3d317d2d5b893b31b969c95dc77ebf861b19c`) is **already cached and SHA-256 verified on Google Drive** at `MyDrive/Recut/creative_generation/model_cache/flux_base/617a460237d514f6affc64684ca4e7fb2edecd5c/model.safetensors`, avoiding any new Hugging Face download.
  - Both profiles share `qwen3vl_4b_int8_convrot.safetensors` (`32de113c...`, text encoder was not fine-tuned) and `flux2-vae.safetensors` (`868fe7b3...`, byte-identical to `ae.safetensors`) from the existing baseline cache.
- **ComfyUI node path:**
  - Baseline: `UNETLoader -> KSampler -> VAEDecode -> SaveImage` (unchanged S3 graph).
  - V3: `UNETLoader -> LoraLoaderModelOnly(lora_name, strength_model) -> KSampler -> VAEDecode -> SaveImage`, with empty-string `CLIPTextEncode(text="")` negative conditioning for `cfg=4.0` matching V3 training evaluation.
- **Backend compatibility:** Only `PROFILE_INFERENCE_DEFAULTS` in `server/src/modules/design-generation/application/use-cases/design-job-orchestrator.ts` required adding `flux3-klein-base-bf16-lora-v3-s4` (`{ steps: 28, sampler: 'euler', scheduler: 'simple', guidance: 4 }`). Public API contracts and frontend remain unchanged.

## 3. Pinned S4 Artifact Checksums & Digests

- `recut-design-worker-s4.zip`: `75,627` bytes | SHA-256 `e5d7bbf293a9bf059ce26b032c13f538c6db85a300ca3e3eb6a361612593a69e`
- `recut-design-worker-s4.zip.sha256`: SHA-256 `c77af2ab146529c992ed9dfdfb21eca31064cf067cafe3f22298fa13e61293e1`
- `ReCut_FLUX_Worker_Runtime_S4.ipynb`: `37,551` bytes | SHA-256 `9640b143a0fa685aee01c4adae0a38c06d2e8ac721473735017f1b9de10675c5`
- Baseline `modelDigest`: `00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c`
- Baseline `workflowDigest`: `b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42`
- V3 `modelDigest`: `e2a91e1dfc12ae33591756af5d0bd804f6034430d505c1f9b4080b2e65809f2b`
- V3 `workflowDigest` (`LORA_STRENGTH = 1.0`): `cb2440f1519829ae80af3984a22d241c62eac4b5999c7629e6b86eb9ca68dd6f`
  *(Changes deterministically when `LORA_STRENGTH` changes.)*

## 4. Usage & Switching Instructions

1. Open `ReCut_FLUX_Worker_Runtime_S4.ipynb` in Google Colab with an **L4 GPU** (recommended for V3; T4 also supported for baseline).
2. In Cell 1, set:
   ```python
   MODEL_VARIANT = "v3"  # baseline | v3
   LORA_STRENGTH = 1.0   # 0.0 to 2.0
   ```
3. Run Cells 1 -> 2 -> 3 in order.
4. To switch between `baseline` and `v3` (or adjust `LORA_STRENGTH`): edit Cell 1 and re-run Cells 1 -> 2 -> 3. Cell 2 automatically detects the profile change, cleanly stops the session-owned worker, switches to the variant/strength-scoped SQLite journal, and verifies capabilities before Cell 3 re-verifies the static ngrok URL (`https://larraine-unlocal-mireille.ngrok-free.dev`).
5. On Windows, verify end-to-end capabilities:
   ```powershell
   python -B ai/design-worker/client.py capabilities
   ```

## 5. Required GPU Smoke Validation Checklist (`PENDING_GPU_VALIDATION`)

Live GPU execution is not performed in this local environment. Run these 7 smoke checks on Colab L4 before marking S4 production-live:

1. `MODEL_VARIANT = "baseline"` starts cleanly and passes `/worker/v1/health` + `/worker/v1/capabilities`.
2. `MODEL_VARIANT = "baseline"` completes 1 single-reference generation with valid 1024x1024 PNG output.
3. `MODEL_VARIANT = "v3"`, `LORA_STRENGTH = 1.0` starts cleanly, logs `recut_serum_lora_v3_bf16.safetensors` (`214049f4...`) and `flux3-image-klein-base-bf16.safetensors` (`5c921759...`), and exposes `flux3-klein-base-bf16-lora-v3-s4`.
4. `MODEL_VARIANT = "v3"`, `LORA_STRENGTH = 1.0` completes 1 single-reference serum generation (verify product identity + label preservation + latency + peak VRAM).
5. `MODEL_VARIANT = "v3"`, `LORA_STRENGTH = 1.0` completes 1 dual-reference generation.
6. `MODEL_VARIANT = "v3"`, `LORA_STRENGTH = 0.0` vs `1.0` (fixed seed) produces visibly distinct outputs confirming LoRA patching is active (not silently bypassed).
7. ReCut backend + frontend Generation page completes an end-to-end job against the active S4 worker over `https://larraine-unlocal-mireille.ngrok-free.dev`.

## 6. Rollback to S3

All S3 artifacts remain untouched:
- `MyDrive/Recut/creative_generation/deployment/recut-design-worker-s3.zip`
- `MyDrive/Recut/creative_generation/deployment/recut-design-worker-s3.zip.sha256`
- `ReCut_FLUX_Worker_Runtime.ipynb`

To roll back immediately: either set `MODEL_VARIANT = "baseline"` in `ReCut_FLUX_Worker_Runtime_S4.ipynb`, or open the untouched `ReCut_FLUX_Worker_Runtime.ipynb` (S3).
