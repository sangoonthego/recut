export const t4Readme = `# ReCut single-T4 research handoff v1

Upload this new ZIP as a NEW VERSION of the existing PRIVATE recut-serum-p0f Dataset.
Keep the previous ZIP/version. Import kaggle/recut_p0f_t4_inference.ipynb and attach
the new Dataset version. The notebook discovers only the t4-v1 ZIP or expanded bundle.
The original18-file experiment is byte-identical; runtime/workflow are separate.

No model weights included. Pin registry is runtime/runtime-config.json: Q4_K_M diffusion,
compatible scaled-FP8 UMT5 and Wan2.2 VAE. All three components are mandatory,11.58GB total.
Resolve attached regular files, or explicitly authorize pinned downloads on Kaggle.
Scenario-only IMAGE MD usage confirmation is retained; original rights flags are unchanged.
No general redistribution/training licence or product claims are granted.

Kaggle Python3.13/CPU-only torch is NOT used for inference. Explicit bootstrap creates
isolated CPython3.12.11 + CUDA12.6 PyTorch2.8.0 under /kaggle/working. Source revisions
are pinned; all79 resolved Linux package versions/hashes are locked in requirements.lock. Bootstrap
requires these hashes, disables source builds/wheel caching, checks dependencies and
records actual installed versions. Internet is needed for first bootstrap, even with attached weights.
No local repository dependencies or models are installed by the packaging command.

One T4 only: CUDA_VISIBLE_DEVICES=0, CUDA_DEVICE_ORDER=PCI_BUS_ID and exact CUDA/SMI UUID matching. GPU memory is never summed across two devices.
GGUF dequantization/FP16 diffusion + lowvram/offload; regular CLIPLoader runs scaled-FP8
UMT5 on CPU using cast fallback, not native FP8 matmul; CPU VAE and tiled decode.
Resource guards are14GiB total/12GiB free GPU and12GiB available CPU RAM. These guards
are not measured fit guarantees. CPU RAM, runtime and output fidelity remain unmeasured.

StageA:448x768,49frames,24FPS,20steps,CFG5,UniPC/simple,shift8,seed42 from the official
Comfy5B template. Encoded duration49/24s; original scene2.5s and P0-E proposal remain
unchanged. StageB81frames is gated by checksummed real StageA output and explicit human
review. Technical resource changes are not controlled creative interventions.

GateA is local package/structural validity. GateB requires actual T4 model loading and
measured VRAM. GateC additionally requires real decoded video, reviewed nontrivial
motion and product identity. NONE of GateB/C is established by this ZIP or mock tests.
Pixel-change metrics do not prove camera motion; LIKELY_STATIC is a quality failure.
Read kaggle/KAGGLE_SETUP.md before running. Never execute untrusted ZIPs; compare SHA.
`;

export const t4Setup = `# Kaggle single-T4 setup

1. Update PRIVATE recut-serum-p0f with this new t4-v1 ZIP. Preserve the prior Dataset
   version/ZIP. Import the included recut_p0f_t4_inference.ipynb and attach the new version.
2. Enable the T4 accelerator. T4x2 is acceptable, but this runtime deliberately uses
   physical GPU0 only; the second card does not extend available memory.
3. Enable Notebook Internet for the first explicit environment bootstrap. Set
   INSTALL_ENVIRONMENT=True in settings. It installs uv0.8.22 into a private target,
   downloads CPython3.12.11 and creates /kaggle/working/recut-t4-runtime-v1/venv.
   It syncs the79-package hash lock without source builds/wheel caching and checks out
   the exact ComfyUI/GGUF commits. Attached model files minimize working-disk use.
   Notebook host Python/torch and the uploaded bundle remain unchanged. Bootstrap failure
   must be fixed before continuing; restarting the host kernel is not a CUDA substitute.
4. Attach the THREE pinned model files from runtime-config.json as Dataset/Model inputs,
   preserving their exact basenames. Alternatively set ALLOW_MODEL_DOWNLOAD=True after
   applicable terms review. No model fallback or default download occurs. Duplicate
   matching filenames fail clearly. All bytes are hashed before model loading.
5. Run the discovery/extraction and integrity cells, then bootstrap and preflight cells.
   Preflight reports isolated executable/version, driver, physical GPUs, selected single
   T4/VRAM, actual CUDA matmul, CPU RAM, checkpoint paths and live node compatibility.
   It does not load the diffusion checkpoint or establish GateB.
6. Run StageA. The private localhost ComfyUI process has only the pinned GGUF custom
   node whitelisted; API/provider nodes are disabled. The graph injects the actual
   research-hero-01 prompt and exact RGB source; the mask is evaluation-only.
7. On success, inspect /kaggle/working/recut-output: real MP4, execution-manifest.json,
   inference.log, output-checksums.json and gpu-metrics.json. GPU metrics sample whole
   device0 every2s and include other processes; they are not a torch allocator peak.
   Failure writes failure-manifest.json/failure.log instead of fake success artifacts.
8. Review product identity, bottle/cap/dropper/label, motion, conditioning, flicker and
   temporal stability against experiment/evaluation/quality-rubric.json. Decode alone is
   not quality PASS. If essentially static, record the quality failure.
9. Only after actual StageA passes and visual review, set RUN_STAGE_B=True and
   STAGE_A_REVIEWED=True. StageB verifies StageA checksums/bindings and writes separately
   to /kaggle/working/recut-output-stage-b. It uses81frames with the same image/prompt.
   Existing output directories are never overwritten; use a new explicit output path
   for a retry and preserve failed diagnostics. No LoRA/full-ad assembly is included.

Copy-ready commands after verified extraction (execute on Kaggle only):

    python /kaggle/working/recut-p0f-t4-bundle/runtime/bootstrap.py --bundle /kaggle/working/recut-p0f-t4-bundle --install
    CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=0 /kaggle/working/recut-t4-runtime-v1/venv/bin/python /kaggle/working/recut-p0f-t4-bundle/runtime/run_inference.py --bundle /kaggle/working/recut-p0f-t4-bundle --stage A --preflight
    CUDA_DEVICE_ORDER=PCI_BUS_ID CUDA_VISIBLE_DEVICES=0 /kaggle/working/recut-t4-runtime-v1/venv/bin/python /kaggle/working/recut-p0f-t4-bundle/runtime/run_inference.py --bundle /kaggle/working/recut-p0f-t4-bundle --stage A

Add --allow-download explicitly only if using the authorized pinned model download path.
The installed live /object_info must validate every graph socket before /prompt submit.
No GPU fit/inference success has been measured by the local packaging process.
`;
