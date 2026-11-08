"""Stdlib, pinned three-component WAN resolver. No implicit downloads or ML imports."""
import hashlib
import json
import math
import os
import re
import shutil
import urllib.request
from pathlib import Path

PROFILE = "wan22-gguf-t4-v1"
COMFY_REVISION = "72212fef660bcd7d9702fa52011d089c027a64d8"
GGUF_REVISION = "be2a08330d7ec232d684e50ab938870d7529471e"
MODEL_PINS = {
    "diffusion": ("QuantStack/Wan2.2-TI2V-5B-GGUF", "57437632ddd08bdcbd1508c866aa22e126ed51d2", "Wan2.2-TI2V-5B-Q4_K_M.gguf", 3433116000, "95b19697b7f98e65b0a543640e9ca7b4dfec32e2a6e3731e8e10708be52655e2"),
    "text_encoder": ("Comfy-Org/Wan-2.2", "ee6f4a40737a995bf5818954cfce6d59443b0f04", "split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors", 6735906897, "c3355d30191f1f066b26d93fba017ae9809dce6c627dda5f6a66eaa651204f68"),
    "vae": ("Comfy-Org/Wan-2.2", "ee6f4a40737a995bf5818954cfce6d59443b0f04", "split_files/vae/wan2.2_vae.safetensors", 1409400960, "e40321bd36b9709991dae2530eb4ac303dd168276980d3e9bc4b6e2b75fed156"),
}


class Blocked(ValueError):
    pass


def require(value, code):
    if not value:
        raise Blocked(code)


def regular(path, directory=False):
    path = Path(path).absolute()
    require(not any(p.name.lower() == ".recut-data" or p.is_symlink()
                    or getattr(p, "is_junction", lambda: False)() for p in [path, *path.parents]), "UNSAFE_PATH")
    require(path.is_dir() if directory else path.is_file(), "PATH_MISSING")
    return path.resolve(strict=True)


def sha_file(path):
    digest = hashlib.sha256()
    with regular(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_config(path):
    config = json.loads(regular(path).read_text(encoding="utf-8"))
    require(config["profile"] == PROFILE and config["probeId"] == "research-hero-01", "CONFIG_INVALID")
    require(config["sources"]["comfyui"]["revision"] == COMFY_REVISION
            and config["sources"]["gguf"]["revision"] == GGUF_REVISION
            and config["sources"]["comfyui"]["url"] == "https://github.com/comfyanonymous/ComfyUI.git"
            and config["sources"]["gguf"]["url"] == "https://github.com/city96/ComfyUI-GGUF.git", "SOURCE_PIN_INVALID")
    require(set(config["models"]) == set(MODEL_PINS), "MODEL_PIN_INVALID")
    for role, expected in MODEL_PINS.items():
        row = config["models"][role]
        require(tuple(row[key] for key in ("repoId", "revision", "path", "bytes", "sha256")) == expected, "MODEL_PIN_INVALID")
    require(config["stages"] == {
        "A": {"width": 448, "height": 768, "frames": 49, "fps": 24, "steps": 20, "cfg": 5, "shift": 8, "seed": 42, "sampler": "uni_pc", "scheduler": "simple"},
        "B": {"width": 448, "height": 768, "frames": 81, "fps": 24, "steps": 20, "cfg": 5, "shift": 8, "seed": 42, "sampler": "uni_pc", "scheduler": "simple"}}, "STAGE_CONFIG_INVALID")
    for key, floor in (("minGpuTotalGiB", 14), ("minGpuFreeGiB", 12), ("minRamAvailableGiB", 12)):
        value = config["resources"][key]
        require(type(value) in (int, float) and math.isfinite(value) and value >= floor, "RESOURCE_CONFIG_INVALID")
    require(config["environment"]["python"] == "3.12.11" and config["environment"]["uv"] == "0.8.22"
            and config["environment"]["cuda"] == "12.6", "ENVIRONMENT_CONFIG_INVALID")
    require(config["environment"]["requirementsLockSha256"] == sha_file(Path(path).parent / "requirements.lock"), "ENVIRONMENT_LOCK_INVALID")
    return config


def verify_model(path, row):
    path = regular(path)
    require(path.stat().st_size == row["bytes"] and sha_file(path) == row["sha256"], "CHECKPOINT_HASH_INVALID")
    with path.open("rb") as stream:
        header = stream.read(16)
    if row["path"].endswith(".gguf"):
        require(header[:4] == b"GGUF" and int.from_bytes(header[4:8], "little") in (2, 3), "GGUF_HEADER_INVALID")
    else:
        require(0 < int.from_bytes(header[:8], "little") < 64 * 1024 * 1024, "SAFETENSORS_HEADER_INVALID")
    return str(path)


def download_model(row, cache):
    cache = Path(cache).absolute()
    require(not any(p.is_symlink() or getattr(p, "is_junction", lambda: False)() or p.name.lower() == ".recut-data"
                    for p in [cache, *cache.parents]), "UNSAFE_PATH")
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / Path(row["path"]).name
    if target.exists():
        verify_model(target, row)
        return target
    require(shutil.disk_usage(cache).free >= row["bytes"] + 512 * 1024 ** 2, "CHECKPOINT_DISK_SPACE_INSUFFICIENT")
    temporary = target.with_suffix(target.suffix + ".part")
    # Exclusive staging and no-clobber hardlink: an interrupted download never becomes a checkpoint.
    try:
        with temporary.open("xb") as output:
            url = "https://huggingface.co/" + row["repoId"] + "/resolve/" + row["revision"] + "/" + row["path"]
            with urllib.request.urlopen(url, timeout=60) as response:
                size = 0
                while chunk := response.read(8 * 1024 * 1024):
                    size += len(chunk)
                    require(size <= row["bytes"], "CHECKPOINT_SIZE_EXCEEDED")
                    output.write(chunk)
        verify_model(temporary, row)
        try:
            os.link(temporary, target)
        except FileExistsError:
            verify_model(target, row)
        return target
    finally:
        # Never remove someone else's occupied .part file if exclusive creation failed.
        if "output" in locals():
            temporary.unlink(missing_ok=True)


def resolve_models(config, search_root=Path("/kaggle/input"), allow_download=False,
                   cache=Path("/kaggle/working/recut-t4-models")):
    search_root = Path(search_root)
    found = {role: [] for role in config["models"]}
    if search_root.exists():
        root = regular(search_root, directory=True)
        count = 0
        for base, dirs, files in os.walk(root, followlinks=False):
            dirs[:] = sorted(name for name in dirs if not (Path(base) / name).is_symlink()
                             and not getattr(Path(base) / name, "is_junction", lambda: False)())
            count += 1
            require(count <= 20000, "MODEL_DISCOVERY_LIMIT")
            for role, row in config["models"].items():
                name = Path(row["path"]).name
                if name in files:
                    found[role].append(Path(base) / name)
    resolved = {}
    for role, row in config["models"].items():
        require(len(found[role]) <= 1, "CHECKPOINT_AMBIGUOUS:" + role)
        if found[role]:
            path, source = found[role][0], "attached-pinned-input"
        else:
            cached = Path(cache) / Path(row["path"]).name
            if cached.exists():
                path, source = cached, "cached-pinned-download"
            else:
                require(allow_download, "CHECKPOINT_MISSING:" + role + ":" + Path(row["path"]).name)
                path, source = download_model(row, cache), "explicit-pinned-download"
        resolved[role] = {"path": verify_model(path, row), "source": source, **row}
    return resolved
