"""Pinned official LTX dataset/config export and strict multi-LoRA preflight.

This module does not import torch, encode latents, download weights, or launch a GPU.
The generated commands target the pinned official checkout in its own environment.
"""

from dataclasses import asdict
from fractions import Fraction
import json
import math
import os
from pathlib import Path
import struct

from .acquisition import _read_json
from .media import Limits, discover_tools, probe_video, png_dimensions, _run
from .records import canonical_json, fingerprint, is_digest, is_link
from .training import _hashed, validate_snapshot
from .workflow import _atomic_write, _output_dir, _output_lock

REVISION = "daa6b16fc7f0f1628f2c9e36a303e3312b333cc6"
BASE_MODEL = "Lightricks/LTX-2.3"
BASE_REVISION = "c1521179de480464f366a98a9d9b2acc4cc097b9"
SOLRICKS_REVISION = "c219f5cf81ff8886743ebad2f5ce0840b3a9475d"
RECUT_TRIGGER = "recut_beauty_v1"
SOLRICKS_TRIGGER = "srx_commercial"
METRICS = ["product_geometry", "label_logo_consistency", "motion_naturalness", "liquid_texture_realism",
           "temporal_consistency", "cinematic_quality", "prompt_adherence", "latency_seconds",
           "peak_gpu_memory_bytes", "repeated_generation_consistency"]


def validate_bucket(width: int, height: int, frames: int) -> None:
    if (any(type(n) is not int or n < 1 for n in (width, height, frames))
            or width % 32 or height % 32 or frames < 9 or (frames - 1) % 8):
        raise ValueError("LTX-2.3 video requires width/height multiples of 32 and frames=8k+1, k>=1")


def safetensors_header(path: Path) -> dict:
    """Read metadata only; never deserialize tensor payloads or pickle."""
    if is_link(path) or not path.is_file():
        raise ValueError("checkpoint missing or linked")
    with path.open("rb") as handle:
        prefix = handle.read(8)
        if len(prefix) != 8:
            raise ValueError("truncated safetensors prefix")
        count = struct.unpack("<Q", prefix)[0]
        if not 2 <= count <= 2 * 1024**2:
            raise ValueError("checkpoint metadata header exceeds bound")
        raw = handle.read(count)
        if len(raw) != count:
            raise ValueError("truncated checkpoint header")
    header = json.loads(raw)
    if not isinstance(header, dict):
        raise ValueError("invalid checkpoint metadata")
    size = path.stat().st_size - count - 8
    ranges = []
    dtypes = {"BF16": 2, "F16": 2, "F32": 4, "F64": 8, "I64": 8, "I32": 4,
              "I16": 2, "I8": 1, "U8": 1, "BOOL": 1, "F8_E4M3": 1, "F8_E5M2": 1}
    for name, row in header.items():
        if name == "__metadata__":
            continue
        shape, offsets = row["shape"], row["data_offsets"]
        if (row["dtype"] not in dtypes or any(type(n) is not int or n < 1 for n in shape)
                or len(offsets) != 2 or not 0 <= offsets[0] <= offsets[1] <= size
                or offsets[1] - offsets[0] != math.prod(shape) * dtypes[row["dtype"]]):
            raise ValueError("invalid tensor shape, dtype or payload extent")
        ranges.append(tuple(offsets))
    if any(a[1] > b[0] for a, b in zip(sorted(ranges), sorted(ranges)[1:])):
        raise ValueError("overlapping checkpoint tensor extents")
    return header


def validate_adapter_metadata(adapter: dict, base: dict) -> dict:
    """Validate every factor pair against base shapes through the official prefix convention.

    LTXV_LORA_COMFY_RENAMING_MAP strips 'diffusion_model.'. The unified base
    stores the same transformer keys under 'model.diffusion_model.'. No custom
    weight arithmetic or guessed tensor-name conversion is performed.
    """
    pairs, ranks, used = 0, set(), set()
    for key, row in adapter.items():
        if key == "__metadata__" or not key.endswith(".lora_A.weight"):
            continue
        down = key.removesuffix(".lora_A.weight")
        if down.startswith("diffusion_model."):
            down = down.removeprefix("diffusion_model.")
        if not down.startswith("transformer_blocks."):
            raise ValueError("unsupported adapter target naming; explicit upstream conversion required")
        other = key.removesuffix(".lora_A.weight") + ".lora_B.weight"
        if other not in adapter:
            raise ValueError("missing LoRA B factor")
        a, b = row["shape"], adapter[other]["shape"]
        target = "model.diffusion_model." + down + ".weight"
        if target not in base:
            raise ValueError("unmatched adapter target: " + down)
        if len(a) != 2 or len(b) != 2 or a[0] != b[1] or [b[0], a[1]] != base[target]["shape"]:
            raise ValueError("incompatible LoRA/base tensor shape: " + down)
        if row["dtype"] not in {"BF16", "F16", "F32"} or adapter[other]["dtype"] not in {"BF16", "F16", "F32"}:
            raise ValueError("unsupported LoRA dtype")
        pairs += 1; ranks.add(a[0]); used.update((key, other))
    unknown = set(adapter) - used - {"__metadata__"}
    if not pairs or unknown:
        raise ValueError("empty adapter or unmatched adapter tensors; refusing silent partial loading")
    return {"factor_pairs": pairs, "ranks": sorted(ranks), "tensor_count": len(used),
            "shape_compatibility": "passed", "tensor_payload_integrity": "NOT_TESTED_BY_HEADER_AUDIT"}


def profile(name: str, adapters: dict, *, solricks_strength: float = 0.85,
            recut_strength: float = 0.65, require_files: bool = True) -> dict:
    if name not in {"BASE", "COMMERCIAL", "RECUT", "COMBINED"}:
        raise ValueError("unknown inference profile")
    choices = {"BASE": [], "COMMERCIAL": ["solricks"], "RECUT": ["recut"],
               "COMBINED": ["solricks", "recut"]}[name]
    strengths = {"solricks": solricks_strength, "recut": recut_strength}
    result, seen_paths = [], set()
    for identity in choices:
        item = adapters[identity]
        strength = strengths[identity]
        if type(strength) not in {int, float} or not math.isfinite(strength) or not 0 <= strength <= 2:
            raise ValueError("adapter strengths must be finite numbers in the configured 0–2 research range")
        if item["base_model"] != BASE_MODEL or item["base_revision"] != BASE_REVISION:
            raise ValueError("adapter model identity or base revision is incompatible")
        path = Path(item["checkpoint"]).absolute()
        if path in seen_paths:
            raise ValueError("adapter checkpoint paths must remain distinct")
        seen_paths.add(path)
        if require_files and (not path.is_file() or is_link(path)):
            raise ValueError("missing adapter checkpoint: " + identity)
        checksum = item.get("checkpoint_sha256")
        if require_files:
            actual_checksum = _hashed(path, 4 * 1024**3)
            if checksum and checksum != actual_checksum:
                raise ValueError("adapter checkpoint identity/hash mismatch")
            checksum = actual_checksum
        result.append({"adapter_id": identity, "checkpoint": str(path), "strength": float(strength),
                       "checkpoint_sha256": checksum,
                       "adapter_revision": item.get("adapter_revision", "NOT_TRAINED" if identity == "recut" else SOLRICKS_REVISION),
                       "trigger": SOLRICKS_TRIGGER if identity == "solricks" else RECUT_TRIGGER,
                       "base_model": BASE_MODEL, "base_revision": BASE_REVISION,
                       "sd_ops": "LTXV_LORA_COMFY_RENAMING_MAP"})
    return {"profile": name, "adapters": result, "profile_fingerprint": fingerprint([name, result])}


def official_lora_requests(configuration: dict, *, base_checkpoint: Path,
                           upstream_root: Path, lock_file: Path):
    """Construct the real pinned upstream requests after its environment is installed."""
    lock = _read_json(lock_file)
    if lock["upstream_revision"] != REVISION:
        raise ValueError("unsupported runtime loader revision")
    for relative, digest in lock["upstream_sources"].items():
        if _hashed(upstream_root / relative, 2 * 1024**2) != digest:
            raise ValueError("runtime upstream source hash mismatch")
    base = safetensors_header(base_checkpoint)
    seen = set()
    for item in configuration["adapters"]:
        if item["base_model"] != BASE_MODEL or item["base_revision"] != BASE_REVISION:
            raise ValueError("incompatible runtime adapter model identity")
        if type(item["strength"]) not in {int, float} or not math.isfinite(item["strength"]) or not 0 <= item["strength"] <= 2:
            raise ValueError("invalid runtime adapter strength")
        path = Path(item["checkpoint"]).resolve(strict=True)
        if path in seen: raise ValueError("runtime adapter overwrite")
        seen.add(path)
        if not is_digest(item.get("checkpoint_sha256")) or _hashed(path, 4 * 1024**3) != item["checkpoint_sha256"]:
            raise ValueError("runtime adapter hash is unverified or changed")
        validate_adapter_metadata(safetensors_header(path), base)
    from ltx_core.loader import LoraPathStrengthAndSDOps, LTXV_LORA_COMFY_RENAMING_MAP
    import inspect
    if not Path(inspect.getfile(LoraPathStrengthAndSDOps)).resolve().is_relative_to(upstream_root.resolve()):
        raise ValueError("imported loader does not come from the verified pinned checkout")
    return [LoraPathStrengthAndSDOps(item["checkpoint"], item["strength"], LTXV_LORA_COMFY_RENAMING_MAP)
            for item in configuration["adapters"]]


def validate_training_config(config: dict) -> None:
    if set(config) != {"training_strategy", "optimization", "validation", "checkpoints", "wandb",
                       "allow_stale_preprocessed", "seed", "output_dir"}:
        raise ValueError("unsupported trainer configuration surface")
    strategy = config["training_strategy"]
    if strategy["name"] != "flexible" or strategy["training_mode"] != "lora" or strategy["audio"] is not None:
        raise ValueError("expected video-only flexible I2V LoRA strategy")
    conditions = strategy["video"]["conditions"]
    if conditions != [{"type": "first_frame", "probability": 1.0}]:
        raise ValueError("I2V first-frame conditioning must be explicit")
    lora = strategy["lora"]
    if type(lora["rank"]) is not int or not 1 <= lora["rank"] <= 128 or lora["alpha"] != lora["rank"] or not lora["target_modules"]:
        raise ValueError("invalid ReCut LoRA configuration")
    for bucket in strategy["data"]["resolution_buckets"]:
        validate_bucket(*bucket)
    if (strategy["data"]["lora_trigger"] != RECUT_TRIGGER or strategy["data"]["skip_audio"] is not True
            or config["allow_stale_preprocessed"] is not False or config["wandb"]["enabled"] is not False
            or config["checkpoints"]["load_checkpoint"] is not None):
        raise ValueError("stale caches, external logging, or adapter initialization are not authorized")
    if not 0 < strategy["optimizer"]["learning_rate"] <= 0.001 or config["optimization"]["batch_size"] != 1:
        raise ValueError("invalid pilot optimizer or batch configuration")


def gpu_cache_identity(snapshot: dict, config: dict, *, model_fingerprints: dict) -> str:
    validate_training_config(config)
    strategy = json.loads(json.dumps(config["training_strategy"]))
    strategy["data"].pop("preprocessed_data_root", None)
    strategy["data"].pop("dataset_file", None)
    # Content hashes cover edits that the upstream path-based preprocessing fingerprint does not.
    return fingerprint({"upstream_revision": REVISION, "base_model": BASE_MODEL, "base_revision": BASE_REVISION,
        "snapshot_digest": snapshot["snapshot_digest"], "samples": [{"clip": s["normalized_sha256"],
        "caption": s["caption"]["text"], "transform": s["transform"], "split": s["split"]} for s in snapshot["samples"]],
        "strategy": strategy, "model_fingerprints": model_fingerprints})


def validate_gpu_cache(root: Path, expected_key: str) -> dict:
    if any(is_link(p) for p in (root, *root.parents)):
        raise ValueError("linked GPU cache paths are not allowed")
    root = root.resolve(strict=True)
    certificate = _read_json(root / "recut-cache-certificate.json")
    if certificate.get("cache_identity") != expected_key or certificate.get("official_check_exit_code") != 0:
        raise ValueError("GPU cache provenance or official compatibility check is missing/incompatible")
    actual = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and p.name != "recut-cache-certificate.json"}
    if actual != set(certificate.get("files", {})):
        raise ValueError("GPU cache contains missing or stale unregistered artifacts")
    manifest_path = root / "preprocess_manifest.json"
    manifest = _read_json(manifest_path)
    if (manifest.get("format_version") != 1 or not isinstance(manifest.get("fingerprint"), dict)
            or _hashed(manifest_path, 4 * 1024**2) != certificate.get("official_preprocessing_manifest_sha256")):
        raise ValueError("official preprocessing manifest is missing or changed")
    for relative, digest in certificate.get("files", {}).items():
        from .records import safe_relative_path, resolve_source_path
        if not safe_relative_path(relative) or not is_digest(digest):
            raise ValueError("invalid GPU cache artifact record")
        if _hashed(resolve_source_path(root, relative), 8 * 1024**3) != digest:
            raise ValueError("GPU cache artifact hash mismatch")
    if not certificate.get("files") or not certificate.get("official_preprocessing_manifest_sha256"):
        raise ValueError("no encoded artifacts were certified")
    return certificate


def certify_gpu_cache(preflight_path: Path, *, lock_file: Path) -> dict:
    """Run the official no-encoding check, then seal the complete cache by hashes.

    This is an explicit post-GPU operation. Missing latents never become a success.
    The command cannot start preprocessing or training and forces offline model access.
    """
    plan = _read_json(preflight_path)
    output = preflight_path.resolve().parent
    config = _read_json(output / "i2v-lora.json")
    snapshot = validate_snapshot(Path(plan["snapshot_path"]))
    expected = gpu_cache_identity(snapshot, config, model_fingerprints=plan["model_fingerprints"])
    if expected != plan["gpu_cache_identity"]:
        raise ValueError("dataset/configuration changed after LTX preparation")
    root = Path(config["training_strategy"]["data"]["preprocessed_data_root"])
    if root.name != expected or not root.is_dir() or any(is_link(p) for p in (root, *root.parents)):
        raise ValueError("missing or incompatible content-addressed GPU cache")
    lock = _read_json(lock_file)
    upstream = Path(plan["upstream_root"])
    for path, digest in lock["upstream_sources"].items():
        if _hashed(upstream / path, 2 * 1024**2) != digest:
            raise ValueError("pinned upstream source mismatch")
    training_rows = json.loads((output / "train.json").read_bytes())
    for name in ("latents", "conditions"):
        folder = root / name
        if not folder.is_dir() or sum(p.is_file() for p in folder.rglob("*")) != len(training_rows):
            raise ValueError("missing or stale latent/embedding sample count")
    environment = {**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1"}
    _run(["uv", "run", "--frozen", "--no-sync", "python", "scripts/preprocess.py",
          str(output / "i2v-lora.json"), "--check"], "ltx_cache_check", 120,
         cwd=upstream / "packages/ltx-trainer", env=environment)
    files = {p.relative_to(root).as_posix(): _hashed(p, 8 * 1024**3)
             for p in sorted(root.rglob("*")) if p.is_file() and p.name != "recut-cache-certificate.json"}
    certificate = {"schema_version": 1, "cache_identity": expected, "upstream_revision": REVISION,
                   "official_check_exit_code": 0, "files": files,
                   "official_preprocessing_manifest_sha256": files["preprocess_manifest.json"]}
    _atomic_write(root / "recut-cache-certificate.json", canonical_json(certificate))
    return validate_gpu_cache(root, expected)


def prepare_ltx(snapshot_path: Path, output_root: Path, upstream_root: Path, model_root: Path,
                product_image: Path, *, lock_file: Path, gpu_cache_root: Path | None = None,
                solricks_strength: float = 0.45, recut_strength: float = 0.55) -> dict:
    snapshot_path = snapshot_path.resolve(strict=True)
    snapshot = validate_snapshot(snapshot_path)
    lock = _read_json(lock_file)
    if lock["upstream_revision"] != REVISION or lock["base_model_revision"] != BASE_REVISION:
        raise ValueError("unsupported upstream/model lock revision")
    normalization = snapshot["normalization"]
    width, height, frames = (normalization[k] for k in ("width", "height", "frames"))
    validate_bucket(width, height, frames)
    image_hash = _hashed(product_image.resolve(strict=True), 32 * 1024**2)
    image_width, image_height = png_dimensions(product_image)
    if max(image_width, image_height) > 4096:
        raise ValueError("benchmark conditioning PNG exceeds the configured dimension bound")
    root = output_root.absolute()
    if any(is_link(p) for p in (root, *root.parents)) or ".recut-data" in {p.casefold() for p in root.parts}:
        raise ValueError("unsafe LTX export output")
    root = root.resolve()
    if root.is_relative_to(snapshot_path.parent) or snapshot_path.parent.is_relative_to(root):
        raise ValueError("LTX export cannot modify an immutable CPU snapshot")
    root.mkdir(parents=True, exist_ok=True)
    upstream_root, model_root = upstream_root.absolute(), model_root.absolute()
    gpu_cache_root = (gpu_cache_root or root / "gpu-cache").absolute()
    if (any(is_link(p) for p in (gpu_cache_root, *gpu_cache_root.parents))
            or ".recut-data" in {p.casefold() for p in gpu_cache_root.parts}
            or gpu_cache_root.is_relative_to(model_root) or gpu_cache_root.is_relative_to(snapshot_path.parent)):
        raise ValueError("unsafe or overlapping GPU artifact location")
    base = model_root / "ltx-2.3-22b-dev.safetensors"
    text = model_root / "gemma-3-12b-it-qat-q4_0-unquantized"
    recut = model_root / "recut-beauty-v1.safetensors"
    solricks = model_root / "LTX23_Product_Commercial_LoRA.safetensors"
    tools = discover_tools()
    rows = {"train": [], "validation": []}
    for sample in snapshot["samples"]:
        media = snapshot_path.parent / sample["normalized_video_path"]
        actual = probe_video(media, tools)
        if (actual.metadata.width, actual.metadata.height, actual.metadata.frame_count) != (width, height, frames):
            raise ValueError("export dimensions/frame count mismatch")
        if Fraction(actual.metadata.average_frame_rate) != Fraction(normalization["fps"]):
            raise ValueError("export FPS mismatch")
        rows[sample["split"]].append({"video": str(media.resolve()), "caption": sample["caption"]["text"]})
    if not rows["train"]:
        raise ValueError("no training samples after source-group splitting")
    semantic_prompt = "A skincare serum bottle is presented in a clean product composition with gentle camera movement and soft studio lighting. Preserve the supplied product geometry and label."
    config = {"training_strategy": {"name": "flexible", "share_sigmas": True,
        "model": {"model_path": str(base), "text_encoder_path": str(text), "video_vae_path": None,
                  "audio_vae_path": None, "load_text_encoder_in_8bit": False},
        "training_mode": "lora", "lora": {"rank": 16, "alpha": 16, "dropout": 0.0,
            "target_modules": [f"{attention}.{projection}" for attention in ("attn1", "attn2")
                               for projection in ("to_q", "to_k", "to_v", "to_out.0")]},
        "quantization": None, "data": {"preprocessed_data_root": "PENDING_CONTENT_IDENTITY",
            "dataset_file": str(root / "train.json"), "num_dataloader_workers": 0,
            "resolution_buckets": [[width, height, frames]], "encode_batch_size": 1, "encode_num_workers": 0,
            "reshape_mode": "center", "vae_tiling": True, "skip_audio": True, "lora_trigger": RECUT_TRIGGER},
        "video": {"is_generated": True, "latents_dir": "latents",
                  "conditions": [{"type": "first_frame", "probability": 1.0}]}, "audio": None,
        "optimizer": {"learning_rate": 0.0001, "optimizer_type": "adamw", "scheduler_type": "constant",
                      "scheduler_params": {}, "gradient_checkpointing": True},
        "timestep_sampling": {"timestep_sampling_mode": "shifted_logit_normal", "timestep_sampling_params": {}},
        "validation": {"samples": [{"prompt": RECUT_TRIGGER + " " + semantic_prompt,
            "conditions": [{"type": "first_frame", "image_or_video": str(product_image.resolve())}]}],
            "video_dims": [width, height, frames], "frame_rate": float(Fraction(normalization["fps"])),
            "seed": 42, "inference_steps": 30, "generate_audio": False}},
        "optimization": {"steps": 500, "batch_size": 1, "gradient_accumulation_steps": 4,
                         "max_grad_norm": 1.0, "mixed_precision_mode": "bf16"},
        "validation": {"interval": 100, "skip_initial_validation": True},
        "checkpoints": {"load_checkpoint": None, "interval": 100, "keep_last_n": 3, "precision": "bfloat16"},
        "wandb": {"enabled": False}, "allow_stale_preprocessed": False, "seed": 42,
        "output_dir": str(root / "training-checkpoints")}
    model_fingerprints = {"base_revision": BASE_REVISION, "text_encoder_revision": lock["text_encoder_revision"],
                          "vae_revision": BASE_REVISION, "base_file_sha256": lock.get("base_file_sha256"),
                          "checkpoint_payloads_locally_verified": False}
    cache_key = gpu_cache_identity(snapshot, config, model_fingerprints=model_fingerprints)
    config["training_strategy"]["data"]["preprocessed_data_root"] = str(gpu_cache_root / cache_key)
    validate_training_config(config)
    adapters = {"solricks": {"checkpoint": str(solricks), "base_model": BASE_MODEL, "base_revision": BASE_REVISION,
                            "adapter_revision": SOLRICKS_REVISION, "checkpoint_sha256": lock.get("solricks_file_sha256")},
                "recut": {"checkpoint": str(recut), "base_model": BASE_MODEL, "base_revision": BASE_REVISION}}
    if recut.is_file():
        adapters["recut"]["checkpoint_sha256"] = _hashed(recut, 4 * 1024**3)
    profiles = [profile(name, adapters, require_files=False,
        **({"solricks_strength": solricks_strength, "recut_strength": recut_strength} if name == "COMBINED" else {}))
        for name in ("BASE", "COMMERCIAL", "RECUT", "COMBINED")]
    local_adapter_audit = {}
    if base.is_file():
        base_metadata = safetensors_header(base)
        for name, path in (("solricks", solricks), ("recut", recut)):
            if path.is_file():
                local_adapter_audit[name] = validate_adapter_metadata(safetensors_header(path), base_metadata)
    benchmark = {"schema_version": 1, "upstream_revision": REVISION, "base_model": BASE_MODEL,
        "base_revision": BASE_REVISION, "conditioning_image": str(product_image.resolve()), "image_sha256": image_hash,
        "semantic_prompt": semantic_prompt, "width": width, "height": height, "frames": frames,
        "fps": normalization["fps"], "seed": 42, "steps": 30, "video_cfg_scale": 3.0,
        "image_conditioning": {"frame_idx": 0, "strength": 1.0}, "profiles": profiles,
        "combined_strength_sweep": [[0.35, 0.5], [0.5, 0.5], [0.5, 0.7]],
        "repeat_seeds": [42, 43, 44], "metrics": METRICS, "results": None,
        "quality_claim": "NOT_EVALUATED", "strengths_optimal": False}
    common_identity = {k: benchmark[k] for k in ("upstream_revision", "base_revision", "image_sha256", "semantic_prompt",
                        "width", "height", "frames", "fps", "seed", "steps", "video_cfg_scale", "image_conditioning")}
    for item in profiles:
        item["output_identity"] = fingerprint([common_identity, item["profile_fingerprint"]])
    sweeps = []
    for sol_strength, rec_strength in benchmark["combined_strength_sweep"]:
        item = profile("COMBINED", adapters, solricks_strength=sol_strength, recut_strength=rec_strength, require_files=False)
        item["output_identity"] = fingerprint([common_identity, item["profile_fingerprint"]])
        item["command_name"] = f"COMBINED_S{sol_strength}_R{rec_strength}"
        sweeps.append(item)
    benchmark["sweep_profiles"] = sweeps
    benchmark["repeat_runs"] = []
    cwd = upstream_root / "packages/ltx-trainer"
    common = ["uv", "run", "--frozen", "--no-sync", "python"]
    commands = {"precompute": {"cwd": str(cwd), "argv": common + ["scripts/preprocess.py", str(root / "i2v-lora.json"), "--device", "cuda"]},
        "check_cache": {"cwd": str(cwd), "argv": common + ["scripts/preprocess.py", str(root / "i2v-lora.json"), "--check"]},
        "rebuild": {"cwd": str(cwd), "argv": common + ["scripts/preprocess.py", str(root / "i2v-lora.json"), "--overwrite", "--device", "cuda"]},
        "train": {"cwd": str(cwd), "argv": common + ["scripts/train.py", str(root / "i2v-lora.json")]},
        "environment": {"HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1"}, "executed": False}
    for item in [*profiles, *sweeps]:
        triggers = " ".join(a["trigger"] for a in item["adapters"])
        command = common + ["-m", "ltx_pipelines.ti2vid_one_stage", "--checkpoint-path", str(base),
            "--gemma-root", str(text), "--prompt", (triggers + " " + semantic_prompt).strip(),
            "--image", str(product_image.resolve()), "0", "1.0", "--width", str(width), "--height", str(height),
            "--num-frames", str(frames), "--frame-rate", str(float(Fraction(normalization["fps"]))),
            "--num-inference-steps", "30", "--seed", "42", "--video-cfg-guidance-scale", "3.0",
            "--output-path", str(root / "benchmark-renders" / (item["profile"] + "-" + item["output_identity"][:12] + ".mp4"))]
        for adapter in item["adapters"]:
            command += ["--lora", adapter["checkpoint"], str(adapter["strength"])]
        commands[item.get("command_name", item["profile"])] = {"cwd": str(upstream_root), "argv": command,
                                    "controlled_prompt_difference": triggers}
        if "command_name" not in item:
            for repeat_seed in (43, 44):
                repeat_identity = fingerprint([{**common_identity, "seed": repeat_seed}, item["profile_fingerprint"]])
                repeat_command = list(command)
                repeat_command[repeat_command.index("--seed") + 1] = str(repeat_seed)
                repeat_command[repeat_command.index("--output-path") + 1] = str(root / "benchmark-renders" /
                    (item["profile"] + "-" + repeat_identity[:12] + ".mp4"))
                name = item["profile"] + "_SEED_" + str(repeat_seed)
                commands[name] = {"cwd": str(upstream_root), "argv": repeat_command,
                                  "controlled_prompt_difference": triggers}
                benchmark["repeat_runs"].append({"command": name, "profile": item["profile"],
                    "seed": repeat_seed, "output_identity": repeat_identity, "executed": False})
    blockers = ["GPU preprocessing and inference have not run", "model/checkpoint payloads require local hash verification"]
    if not base.is_file(): blockers.append("base checkpoint missing")
    if not text.is_dir(): blockers.append("Gemma text encoder missing")
    if not solricks.is_file(): blockers.append("SOLRICKS checkpoint missing")
    if not recut.is_file(): blockers.append("ReCut adapter has not been trained")
    for path, expected in lock["upstream_sources"].items():
        source = upstream_root / path
        if not source.is_file():
            blockers.append("pinned upstream checkout unavailable")
            break
        if _hashed(source, 2 * 1024**2) != expected:
            raise ValueError("upstream source revision/hash mismatch: " + path)
    with _output_lock(root):
        # The official schema requires an existing output directory before preprocessing.
        # An empty directory is preparation, never evidence that GPU latents exist.
        (gpu_cache_root / cache_key).mkdir(parents=True, exist_ok=True)
        for name, document in (("train.json", rows["train"]), ("validation.json", rows["validation"]),
            ("i2v-lora.json", config), ("benchmark.json", benchmark), ("commands.json", commands)):
            _atomic_write(root / name, canonical_json(document))
        result = {"schema_version": 1, "upstream_revision": REVISION, "snapshot_digest": snapshot["snapshot_digest"],
            "snapshot_path": str(snapshot_path), "upstream_root": str(upstream_root),
            "model_fingerprints": model_fingerprints,
            "local_adapter_header_audit": local_adapter_audit,
            "training_samples": len(rows["train"]), "validation_samples": len(rows["validation"]),
            "gpu_cache_identity": cache_key, "gpu_cache_root": str(gpu_cache_root / cache_key),
            "cache_rebuild_policy": "New content identity uses an isolated directory; --overwrite rebuilds that identity only. Never copy old latent files.",
            "cache_invalidation_dimensions": ["source/normalized hashes", "transform", "bucket", "FPS", "frames",
                "caption", "trigger", "base/text/VAE revisions", "trainer revision", "conditioning", "model file fingerprints"],
            "base_checkpoint_bytes": lock["base_checkpoint_bytes"], "solricks_checkpoint_bytes": lock["solricks_checkpoint_bytes"],
            "hardware_requirement": "Unified base checkpoint is 46.15 GB on disk; this is not a measured VRAM requirement. GPU memory, activations, optimizer, text encoder and offload behavior require separate hardware validation.",
            "blockers": blockers, "gpu_precompute": "PENDING", "multi_lora_runtime": "PENDING_GPU_OR_WEIGHTS",
            "profiles": 4, "training_started": False, "results": None}
        _atomic_write(root / "preflight.json", canonical_json(result))
    return result
