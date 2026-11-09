"""Pinned, fail-closed checkpoint resolution; importing this module uses only stdlib."""
import hashlib
import json
import math
import os
import re
from pathlib import Path, PurePosixPath

MODEL_REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
MODEL_REVISION = "b8fff7315c768468a5333511427288870b2e9635"
FILE_MANIFEST_SHA256 = "7357bc8e50f11b68dd328119848f2a9f97dd8af3547ac035fb1cc0b26d921e0a"


class RuntimeBlocked(ValueError):
    def __init__(self, code, detail=""):
        self.code = code
        super().__init__(code + (": " + detail if detail else ""))


def canonical_sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def regular_path(path, directory=False):
    """Reject links in every existing ancestor before resolving a supplied path."""
    path = Path(path).absolute()
    for part in [*reversed(path.parents), path]:
        if part.is_symlink() or getattr(part, "is_junction", lambda: False)():
            raise RuntimeBlocked("P0F_UNSAFE_PATH")
    if directory and not path.is_dir() or not directory and not path.is_file():
        raise RuntimeBlocked("P0F_MODEL_MISSING", "Required regular file/directory is absent")
    return path.resolve(strict=True)


def load_runtime_config(path):
    try:
        config = json.loads(regular_path(path).read_text(encoding="utf-8"))
        model, runtime, inference = config["model"], config["runtime"], config["inference"]
        thresholds = [runtime["minTotalVramGiB"], runtime["minFreeVramGiB"]]
        if any(type(value) not in (int, float) or not math.isfinite(value) or value <= 0 for value in thresholds):
            raise RuntimeBlocked("P0F_CONFIG_INVALID")
        if (config["format"] != "recut-kaggle-runtime-v1" or config["probeId"] != "research-hero-01"
                or model["repoId"] != MODEL_REPO or model["revision"] != MODEL_REVISION
                or model["architecture"] != "Wan2.2-TI2V-5B" or model["format"] != "diffusers-safetensors"
                or model["pipeline"] != "WanImageToVideoPipeline" or model["quantization"] != "none"
                or model["precision"] != "float16" or model["textEncoderPrecision"] != "bfloat16" or model["vaePrecision"] != "float32"
                or canonical_sha(model["fileManifest"]) != FILE_MANIFEST_SHA256
                or runtime["cpuOffload"] is not True or runtime["textEncoderOnCpu"] is not True
                or runtime["vaeTiling"] is not True or runtime["maxSequenceLength"] != 512
                or runtime["minTotalVramGiB"] < 23 or runtime["minFreeVramGiB"] < 22
                or runtime["minFreeVramGiB"] > runtime["minTotalVramGiB"]
                or inference != {"width": 704, "height": 1280, "fps": 24, "frameCount": 121,
                                 "seed": 42, "steps": 50, "sampler": "unipc", "scheduler": "flow-matching",
                                 "shift": 5, "guidanceScale": 5}):
            raise RuntimeBlocked("P0F_CONFIG_INVALID")
        if any(type(inference[key]) is not int for key in ("width", "height", "fps", "frameCount", "seed", "steps")):
            raise RuntimeBlocked("P0F_CONFIG_INVALID")
        return config
    except RuntimeBlocked as error:
        if error.code == "P0F_CONFIG_INVALID":
            raise
        raise RuntimeBlocked("P0F_CONFIG_INVALID") from error
    except (OSError, ValueError, TypeError, KeyError) as error:
        raise RuntimeBlocked("P0F_CONFIG_INVALID") from error


def verify_snapshot(root, config):
    """Hash every pinned byte, including all shards, before any model deserialization."""
    root = regular_path(root, directory=True)
    manifest = config["model"]["fileManifest"]
    if canonical_sha(manifest) != FILE_MANIFEST_SHA256:
        raise RuntimeBlocked("P0F_CONFIG_INVALID")
    # Local HF loaders can prefer an unsharded/variant weight over the pinned index.
    # Verify the complete loader-visible inventory before reading any huge weight shard.
    allowed_files = {entry["path"] for entry in manifest}
    components = {"scheduler", "text_encoder", "tokenizer", "transformer", "vae"}
    root_documents = {"README.md", "LICENSE", "LICENSE.txt", ".gitattributes"}
    for base, directories, files in os.walk(root, followlinks=False):
        for name in directories + files:
            path = Path(base) / name
            if path.is_symlink() or getattr(path, "is_junction", lambda: False)():
                raise RuntimeBlocked("P0F_UNSAFE_PATH")
            relative = path.relative_to(root).as_posix()
            parts = PurePosixPath(relative).parts
            if parts[0] in components:
                if path.is_dir() and relative not in components or path.is_file() and relative not in allowed_files:
                    raise RuntimeBlocked("P0F_MODEL_INVENTORY_MISMATCH", relative)
            elif relative not in allowed_files and relative not in root_documents:
                harmless = parts[0] in {"assets", "examples"} or relative == ".cache" or parts[:2] == (".cache", "huggingface")
                if not harmless:
                    raise RuntimeBlocked("P0F_MODEL_INVENTORY_MISMATCH", relative)
            if not path.is_dir() and not path.is_file():
                raise RuntimeBlocked("P0F_UNSAFE_PATH")
    checked = []
    for entry in manifest:
        relative = entry["path"]
        if not re.fullmatch(r"[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*", relative) or ".." in PurePosixPath(relative).parts:
            raise RuntimeBlocked("P0F_UNSAFE_PATH")
        path = regular_path(root / relative)
        if not path.is_relative_to(root):
            raise RuntimeBlocked("P0F_UNSAFE_PATH")
        if path.stat().st_size != entry["bytes"]:
            raise RuntimeBlocked("P0F_MODEL_HASH_MISMATCH", relative)
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != entry["sha256"]:
            raise RuntimeBlocked("P0F_MODEL_HASH_MISMATCH", relative)
        checked.append(dict(entry))
    index = json.loads((root / "model_index.json").read_text(encoding="utf-8"))
    transformer = json.loads((root / "transformer/config.json").read_text(encoding="utf-8"))
    vae = json.loads((root / "vae/config.json").read_text(encoding="utf-8"))
    if (index.get("_class_name") != "WanPipeline" or index.get("expand_timesteps") is not True
            or index.get("boundary_ratio") is not None or transformer.get("in_channels") != 48
            or transformer.get("image_dim") is not None or transformer.get("num_layers") != 30
            or vae.get("z_dim") != 48 or vae.get("scale_factor_spatial") != 16):
        raise RuntimeBlocked("P0F_MODEL_IDENTITY_MISMATCH")
    return {"path": str(root), "repoId": MODEL_REPO, "revision": MODEL_REVISION,
            "files": checked, "snapshotManifestSha256": canonical_sha(checked), "source": "attached-pinned-snapshot"}


def discover_models(search_root):
    root = Path(search_root)
    if not root.exists():
        return []
    regular_path(root, directory=True)
    found, visited = [], 0
    for base, directories, files in os.walk(root, followlinks=False):
        directories[:] = sorted(name for name in directories
                                if not (Path(base) / name).is_symlink()
                                and not getattr(Path(base) / name, "is_junction", lambda: False)())
        visited += 1
        if visited > 20000:
            raise RuntimeBlocked("P0F_MODEL_DISCOVERY_LIMIT")
        if "model_index.json" not in files:
            continue
        candidate = Path(base)
        try:
            index = json.loads(regular_path(candidate / "model_index.json").read_text(encoding="utf-8"))
        except (ValueError, OSError):
            continue
        if index.get("_class_name") == "WanPipeline" and index.get("expand_timesteps") is True:
            found.append(candidate)
    return found


def resolve_model(config, model_path=None, allow_download=False, search_root=Path("/kaggle/input")):
    if model_path is not None:
        return verify_snapshot(Path(model_path), config)  # No fallback from an invalid supplied checkpoint.
    candidates = discover_models(search_root)
    if len(candidates) > 1:
        raise RuntimeBlocked("P0F_MODEL_AMBIGUOUS", "Pass --model-path to select one exact pinned snapshot")
    if candidates:
        return verify_snapshot(candidates[0], config)
    if not allow_download:
        raise RuntimeBlocked("P0F_MODEL_MISSING", "Attach the complete pinned Diffusers snapshot, or explicitly pass --allow-download on Kaggle")
    try:
        from huggingface_hub import snapshot_download
    except ImportError as error:
        raise RuntimeBlocked("P0F_DEPENDENCY_MISSING", "huggingface-hub") from error
    # local_dir gives regular files rather than cache snapshot symlinks. No token is requested or logged.
    destination = Path("/kaggle/working/recut-model-cache") / MODEL_REVISION
    for parent in [destination, *destination.parents]:
        if parent.is_symlink() or getattr(parent, "is_junction", lambda: False)():
            raise RuntimeBlocked("P0F_UNSAFE_PATH")
    snapshot = snapshot_download(repo_id=MODEL_REPO, revision=MODEL_REVISION, local_dir=str(destination),
                                 allow_patterns=[row["path"] for row in config["model"]["fileManifest"]],
                                 max_workers=2)
    resolved = verify_snapshot(Path(snapshot), config)
    resolved["source"] = "explicit-pinned-download"
    return resolved
