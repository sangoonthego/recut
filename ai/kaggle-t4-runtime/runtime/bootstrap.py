"""Explicit Kaggle-only isolated CPython/CUDA bootstrap. Never install on the local host."""
import argparse
import importlib.metadata
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.dont_write_bytecode = True
from model_resolver import require, regular, read_config, COMFY_REVISION, GGUF_REVISION
from verify_bundle import verify_bundle

UV_WHEEL = "https://files.pythonhosted.org/packages/3a/a9/a83cee9b8cf63e57ce64ba27c77777cc66410e144fd178368f55af1fa18d/uv-0.8.22-py3-none-manylinux_2_17_x86_64.manylinux2014_x86_64.whl#sha256=8efec4ef5acddc35f0867998c44e0b15fc4dace1e4c26d01443871a2fbb04bf6"


def checked(command, **kwargs):
    return subprocess.run([str(part) for part in command], check=True, timeout=1800, **kwargs)


def check_checkout(path, revision):
    path = regular(path, directory=True)
    result = subprocess.run(["git", "-C", str(path), "rev-parse", "HEAD"], check=True,
                            capture_output=True, text=True, timeout=30)
    require(result.stdout.strip() == revision, "SOURCE_REVISION_MISMATCH")
    checked(["git", "-C", path, "diff", "--quiet", "HEAD", "--"])
    tracked = set(subprocess.check_output(["git", "-C", str(path), "ls-files", "-z"], timeout=30).decode().split("\0"))
    for item in path.rglob("*.py"):
        relative = item.relative_to(path).as_posix()
        if relative.startswith("custom_nodes/ComfyUI-GGUF/"):
            continue  # Separately pinned and checked below.
        require(relative in tracked and not item.is_symlink(), "UNTRACKED_SOURCE_CODE")
    return path


def checkout(url, revision, path):
    path = Path(path)
    if path.exists():
        return check_checkout(path, revision)
    path.mkdir(parents=True)
    checked(["git", "-C", path, "init", "--quiet"])
    checked(["git", "-C", path, "remote", "add", "origin", url])
    checked(["git", "-C", path, "fetch", "--depth=1", "origin", revision])
    checked(["git", "-C", path, "checkout", "--detach", "FETCH_HEAD"])
    return check_checkout(path, revision)


def environment_report(config):
    require(sys.version_info[:3] == (3, 12, 11), "ISOLATED_PYTHON_REQUIRED")
    require(platform.system() == "Linux" and platform.machine() == "x86_64", "LINUX_X86_64_REQUIRED")
    libc, libc_version = platform.libc_ver()
    require(libc == "glibc" and tuple(map(int, libc_version.split("."))) >= (2, 28), "GLIBC_2_28_REQUIRED")
    lock = (Path(__file__).parent / "requirements.lock").read_text(encoding="utf-8")
    locked = dict(re.findall(r"^([A-Za-z0-9_.-]+)==([^\s;\\]+)", lock, re.M))
    require(len(locked) == config["environment"]["lockPackages"], "ENVIRONMENT_LOCK_INVALID")
    canonical = lambda name: re.sub(r"[-_.]+", "-", name).lower()
    normalized = {canonical(name): version for name, version in locked.items()}
    require(all(normalized[canonical(name)] == version for name, version in config["environment"]["packages"].items()), "ENVIRONMENT_LOCK_INVALID")
    packages = {}
    for name, wanted in locked.items():
        actual = importlib.metadata.version(name)
        require(actual == wanted, "DEPENDENCY_VERSION_MISMATCH:" + name)
        packages[name] = actual
    return {"pythonExecutable": sys.executable, "pythonVersion": platform.python_version(), "platform": platform.platform(),
            "glibc": libc_version, "packages": packages,
            "allInstalledPackages": dict(sorted((d.metadata["Name"], d.version) for d in importlib.metadata.distributions()))}


def install(bundle, work, allow_install=False):
    bundle = regular(bundle, directory=True)
    verify_bundle(bundle)
    config = read_config(bundle / "runtime/runtime-config.json")
    work = Path(work).absolute()
    require(platform.system() == "Linux" and platform.machine() == "x86_64" and work.is_relative_to(Path("/kaggle/working"))
            and work != Path("/kaggle/working"), "KAGGLE_WORKING_REQUIRED")
    require(not work.is_relative_to(bundle) and not bundle.is_relative_to(work), "UNSAFE_WORK_ROOT")
    require(not any(p.is_symlink() or p.name.lower() == ".recut-data" for p in [work, *work.parents]), "UNSAFE_WORK_ROOT")
    python = work / "venv/bin/python"
    if not allow_install:
        require(python.is_file(), "ENVIRONMENT_MISSING:explicit --install required")
        check_checkout(work / "ComfyUI", COMFY_REVISION)
        check_checkout(work / "ComfyUI/custom_nodes/ComfyUI-GGUF", GGUF_REVISION)
        return str(python)
    work.mkdir(parents=True, exist_ok=True)
    require(shutil.disk_usage(work).free >= 8 * 1024 ** 3, "BOOTSTRAP_DISK_SPACE_INSUFFICIENT")
    uv_target = work / "uv-bootstrap"
    env = os.environ.copy()
    env.pop("PYTHONPATH", None)
    env.update(UV_PYTHON_INSTALL_DIR=str(work / "managed-python"), UV_CACHE_DIR=str(work / "uv-cache"),
               UV_LINK_MODE="copy", UV_NO_CACHE="1", PYTHONNOUSERSITE="1", PYTHONDONTWRITEBYTECODE="1")
    uv_binary = uv_target / "bin/uv"
    if not uv_binary.is_file():
        require(not uv_target.exists(), "BOOTSTRAP_TARGET_OCCUPIED")
        checked([sys.executable, "-m", "pip", "install", "--no-deps", "--target", uv_target, UV_WHEEL], env=env)
    result = subprocess.check_output([str(uv_binary), "--version"], env=env, timeout=30).decode()
    require(result.split()[:2] == ["uv", config["environment"]["uv"]], "UV_VERSION_MISMATCH")
    if not python.exists():
        require(not python.parent.parent.exists(), "VENV_TARGET_OCCUPIED")
        checked([uv_binary, "python", "install", config["environment"]["python"]], env=env)
        checked([uv_binary, "venv", "--python", config["environment"]["python"], work / "venv"], env=env)
    checked([uv_binary, "pip", "sync", "--python", python, "--require-hashes", "--no-build",
             "--index-strategy", "unsafe-best-match", bundle / "runtime/requirements.lock"], env=env)
    checked([uv_binary, "pip", "check", "--python", python], env=env)
    checkout(config["sources"]["comfyui"]["url"], COMFY_REVISION, work / "ComfyUI")
    checkout(config["sources"]["gguf"]["url"], GGUF_REVISION, work / "ComfyUI/custom_nodes/ComfyUI-GGUF")
    checked([python, "-B", bundle / "runtime/bootstrap.py", "--bundle", bundle, "--report-environment"], env=env)
    return str(python)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--work-root", type=Path, default=Path("/kaggle/working/recut-t4-runtime-v1"))
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--report-environment", action="store_true")
    args = parser.parse_args()
    try:
        verify_bundle(args.bundle)
        config = read_config(args.bundle / "runtime/runtime-config.json")
        report = environment_report(config) if args.report_environment else {"isolatedPython": install(args.bundle, args.work_root, args.install),
                                                                           "gpuLoadingTested": False, "gpuInferenceTested": False}
        print(json.dumps(report, sort_keys=True))
        return 0
    except Exception as error:
        print(json.dumps({"status": "BLOCKED", "code": str(error) if isinstance(error, ValueError) else type(error).__name__,
                          "gpuLoadingTested": False, "gpuInferenceTested": False}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
