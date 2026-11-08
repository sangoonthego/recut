export const bundleReadme = `# ReCut P0-F executable handoff

This ZIP contains the original immutable experiment and a separate Kaggle-only GPU runtime.
Upload this one ZIP as a PRIVATE Kaggle Dataset; do not upload the ReCut repository.
Import kaggle/recut_p0f_inference.ipynb into a Kaggle Notebook and attach that Dataset.
If the Dataset interface exposes the archive already extracted, the notebook discovers
exactly one recut-p0f-bundle/bundle-manifest.json instead. Multiple candidates fail closed.
The included runtime model is the official WAN2.2 TI2V5B Diffusers distribution, not a
replacement model. Its immutable revision, source evidence and runtime requirements are
in runtime/runtime-config.json. No large model weights are included.

Read kaggle/KAGGLE_SETUP.md first. GPU execution is NOT locally validated. T4 has insufficient
memory for this unquantized official baseline: the runtime blocks devices below its declared
23GiB total/22GiB free preflight guards for nominal24GB hardware. These are safety guards,
not measured fit evidence. Dual T4 devices are not pooled. A later separately validated quantized
configuration is required for a smaller device; do not silently change the experiment.
CPU offload also needs substantial host RAM; RAM/latency are unmeasured. The transformer uses
FP16, CPU UMT5 BF16 and VAE FP32; no quantization is applied.

Research usage of the supplied IMAGE MD asset is confirmed by the human for this scenario
only. This is not a formal licence, training permission or general redistribution grant.
The original P0-E rights flags remain byte-identical; bundle provenance records the later
scenario confirmation. Do not promote seller ingredients/benefits into approved claims.

Integrity checks validate bytes, structure and lineage, not authorship or product fidelity.
Compare the archive SHA-256 from the local packaging report before use. Do not run unknown
archives. The quality rubric still needs manual review of actual generated video.
`;

export const kaggleSetup = `# Kaggle setup

1. Create a PRIVATE Dataset containing the delivered ZIP and attach it to a new Notebook.
2. Extract the included notebook file from your ZIP locally and use Kaggle Import Notebook.
   The notebook discovers the attached ZIP or exactly one already-expanded bundle automatically.
3. Select one GPU with at least the runtime-config minimum VRAM. A 16GB T4 is blocked for
   this unquantized baseline; selecting two T4s does not create a 32GB single device.
4. Attach the complete approved Hugging Face snapshot from the exact pinned repository/revision
   in runtime-config.json as a separate private Dataset/Model, including encoder/tokenizer/VAE
   and transformer files. The resolver verifies the required files and published hashes.
   It discovers snapshot roots under /kaggle/input; ambiguous snapshots must fail clearly.
5. Alternatively enable Notebook Internet and explicitly set ALLOW_DOWNLOAD=True in the
   launch settings cell, only after accepting applicable model terms. No model download
   happens by default. Internet is also needed if the declared Python packages are absent.
6. Run cells in order. Inspect dependency preflight; use the explicit INSTALL_DEPENDENCIES
   option only if installation is needed. Do not install a generic floating requirements set.
7. The notebook invokes the real runtime after bundle verification and GPU/model preflight.
   On an unsupported device or missing model it reports BLOCKED/FAILED with diagnostics.
8. Successful actual inference writes /kaggle/working/recut-output/research-hero-01.mp4,
   execution-manifest.json, inference.log and output-checksums.json. A failure writes only
   honest diagnostics/status; no placeholder video is produced. Download outputs from Working.

Copy-ready bootstrap from a verified extracted bundle:

    python /kaggle/working/recut-p0f-bundle/runtime/verify_bundle.py --bundle /kaggle/working/recut-p0f-bundle
    python /kaggle/working/recut-p0f-bundle/runtime/run_inference.py --bundle /kaggle/working/recut-p0f-bundle --output /kaggle/working/recut-output

These commands require the declared Kaggle GPU/runtime and a separately attached pinned
snapshot; add --allow-download only for an explicitly authorized network model resolution.
Original scene timing is2.5s; the research sampling span is5s. Trim/composition is later work.
Validate product/label identity, intended motion, temporal stability, halo/artifacts, claim
compliance and audio/caption policy against experiment/evaluation/quality-rubric.json.
Video existence and successful decode do not establish product-fidelity PASS.
`;
