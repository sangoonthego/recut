"""Explicit local mock or operator-authorized Colab/ComfyUI launcher."""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from io import BytesIO
from pathlib import Path
from threading import Event, Thread

from PIL import Image

from comfy import Comfy
from historical import load_profile, validate_reference_schema
from http_api import Listener
from jobs import Worker
from profiles import VARIANTS, apply_lora_strength, describe_profile, load_variant_profile
from protocol import Fault, HttpTransport, parse_json, private_path
from workflow import LORA_LAYOUT, FluxProfile, validate_graph, validate_lora_strength

MODEL_DIRECTORIES = {
    "diffusion": "diffusion_models",
    "text_encoder": "text_encoders",
    "vae": "vae",
    "lora": "loras",
}


def verify_file(path, pin):
    path = private_path(path)
    if not path.is_file() or path.stat().st_size != pin["sizeBytes"]:
        raise ValueError("DESIGN_MODEL_SIZE")
    with path.open("rb") as model:
        if hashlib.file_digest(model, "sha256").hexdigest() != pin["sha256"]:
            raise ValueError("DESIGN_MODEL_HASH")


def verify_models(profile, models_root, cache=None):
    for role, pin in profile.models.items():
        relative = Path(pin["path"])
        if (len(relative.parts) != 2 or relative.parts[0] != MODEL_DIRECTORIES[role]
                or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9._-]+\.safetensors", relative.name)):
            raise ValueError("DESIGN_MODEL_PATH")
        destination = private_path(models_root / relative)
        if cache is not None and not destination.exists():
            source = private_path(cache / relative)
            verify_file(source, pin)
            destination.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as staging:
                temporary = Path(staging.name)
            try:
                shutil.copyfile(source, temporary)
                verify_file(temporary, pin)
                os.link(temporary, destination)
            finally:
                temporary.unlink(missing_ok=True)
        verify_file(destination, pin)
    loaders = {"UNETLoader": ("unet_name", "diffusion"), "CLIPLoader": ("clip_name", "text_encoder"),
               "VAELoader": ("vae_name", "vae")}
    if "lora" in profile.models:
        loaders["LoraLoaderModelOnly"] = ("lora_name", "lora")
    for template in profile.templates.values():
        if "lora" not in profile.models and any(node["class_type"] == "LoraLoaderModelOnly"
                                                for node in template["graph"].values()):
            raise ValueError("DESIGN_MODEL_GRAPH_MISMATCH")
        for kind, (socket, role) in loaders.items():
            actual = [node["inputs"][socket] for node in template["graph"].values() if node["class_type"] == kind]
            if actual != [Path(profile.models[role]["path"]).name]:
                raise ValueError("DESIGN_MODEL_GRAPH_MISMATCH")


def gpu_preflight(index, minimum):
    if type(minimum) is not int or minimum < 1:
        raise ValueError("DESIGN_GPU_LIMIT")
    rows = subprocess.check_output(
        ["nvidia-smi", "--query-gpu=index,memory.free", "--format=csv,noheader,nounits"],
        text=True, timeout=10, stderr=subprocess.DEVNULL)
    devices = dict(tuple(map(int, line.split(","))) for line in rows.splitlines() if line.strip())
    if devices.get(index, 0) < minimum:
        raise ValueError("DESIGN_GPU_INSUFFICIENT_MEMORY")


def verify_historical_runtime(profile, env):
    runtime = profile.document["runtime"]
    if ".".join(map(str, sys.version_info[:3])) != runtime["python"]:
        raise ValueError("DESIGN_PYTHON_REVISION_MISMATCH")
    probe = (
        "import json, torch\n"
        "device = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None\n"
        "print(json.dumps([torch.__version__, torch.version.cuda, device]))\n"
    )
    try:
        observed = parse_json(subprocess.check_output(
            [sys.executable, "-c", probe], env=env, timeout=60, stderr=subprocess.DEVNULL))
    except (OSError, ValueError, subprocess.SubprocessError):
        raise ValueError("DESIGN_TORCH_CUDA_UNAVAILABLE") from None
    if observed != [runtime["torch"], runtime["cuda"], runtime["gpu"]]:
        raise ValueError("DESIGN_TORCH_CUDA_GPU_MISMATCH")


def verify_cuda_runtime(env):
    probe = (
        "import json, sys, torch\n"
        "available = torch.cuda.is_available()\n"
        "device = torch.cuda.get_device_name(0) if available else None\n"
        "bf16 = bool(torch.cuda.is_bf16_supported()) if available else False\n"
        "print(json.dumps({'python': '.'.join(map(str, sys.version_info[:3])), "
        "'torch': torch.__version__, 'cuda': torch.version.cuda, 'gpu': device, 'bf16': bf16}))\n"
    )
    try:
        observed = parse_json(subprocess.check_output(
            [sys.executable, "-c", probe], env=env, timeout=60, stderr=subprocess.DEVNULL))
    except (OSError, ValueError, subprocess.SubprocessError):
        raise ValueError("DESIGN_TORCH_CUDA_UNAVAILABLE") from None
    if not isinstance(observed, dict) or not observed.get("gpu") or not observed.get("cuda"):
        raise ValueError("DESIGN_TORCH_CUDA_UNAVAILABLE")
    return observed


def model_location(args, profile, root, scratch):
    models = private_path(args.model_root or root / "models")
    if not (profile.multilatent_layout or args.model_root):
        return models, []
    # The pinned ComfyUI loads adjacent extra paths and searches the legacy unet alias first.
    unet_alias = models / "unet" / Path(profile.models["diffusion"]["path"]).name
    if os.path.lexists(root / "extra_model_paths.yaml") or os.path.lexists(unet_alias):
        raise ValueError("DESIGN_COMFY_MODEL_PATH_CONFLICT")
    return models, ["--base-directory", str(scratch), "--models-directory", str(models)]


def open_comfy(args, profile, scratch):
    root = private_path(args.comfy_root)
    code = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"],
                                   text=True, timeout=10, stderr=subprocess.DEVNULL).strip()
    if code != profile.document["comfyRevision"] or not re.fullmatch(r"[a-f0-9]{40}", code):
        raise ValueError("DESIGN_COMFY_REVISION_MISMATCH")
    dirty = subprocess.check_output(["git", "-C", str(root), "status", "--porcelain", "--untracked-files=no"],
                                    text=True, timeout=10, stderr=subprocess.DEVNULL)
    if dirty:
        raise ValueError("DESIGN_COMFY_WORKTREE_DIRTY")
    models, model_args = model_location(args, profile, root, scratch)
    env = {key: value for key, value in os.environ.items()
           if key not in ("RECUT_DESIGN_WORKER_TOKEN", "NGROK_AUTHTOKEN")}
    env["CUDA_VISIBLE_DEVICES"] = str(args.gpu)
    if profile.historical_layout and not getattr(args, "allow_compatible_gpu", False):
        verify_historical_runtime(profile, env)
    else:
        observed_runtime = verify_cuda_runtime(env)
        print(f"[RUNTIME_CUDA] {json.dumps(observed_runtime, sort_keys=True)}", flush=True)
        if profile.lora_layout and not observed_runtime.get("bf16"):
            print("[RUNTIME_WARN] Active GPU lacks native BF16 tensor cores; ComfyUI will use slower fallback/offload.",
                  flush=True)
    gpu_preflight(args.gpu, profile.document["minFreeMiB"])
    verify_models(profile, models, private_path(args.model_cache) if args.model_cache else None)
    engine = Comfy(HttpTransport(f"http://127.0.0.1:{args.comfy_port}", loopback_only=True))
    # Check an unused port before launching so readiness cannot attach to another Comfy instance.
    from socket import socket
    try:
        with socket() as probe:
            probe.bind(("127.0.0.1", args.comfy_port))
    except OSError:
        raise ValueError("DESIGN_COMFY_PORT_UNAVAILABLE") from None
    folders = [scratch / name for name in ("input", "output", "temp")]
    for folder in folders:
        folder.mkdir()
    process = subprocess.Popen(
        [sys.executable, str(root / "main.py"), "--listen", "127.0.0.1", "--port", str(args.comfy_port), *model_args,
         "--input-directory", str(folders[0]), "--output-directory", str(folders[1]),
         "--temp-directory", str(folders[2]), "--disable-all-custom-nodes"],
        cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        deadline = time.monotonic() + 180
        while process.poll() is None and time.monotonic() < deadline:
            try:
                definitions = engine.definitions(profile)
            except OSError:
                time.sleep(1)
                continue
            if profile.multilatent_layout:
                validate_reference_schema(definitions)
            for template in profile.templates.values():
                validate_graph(template["graph"], template["output"], definitions)
            return process, engine, definitions
        raise OSError("DESIGN_COMFY_STARTUP_FAILED")
    except BaseException:
        stop_process(process)
        raise


def stop_process(process):
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


class MockEngine:
    """A recognizable synthetic PNG. This path never imports Torch or calls ComfyUI."""
    def __init__(self):
        self.images = {}

    def stage(self, _data, filename, _mime):
        return filename

    def submit(self, remote_id, graph):
        latent = next(node["inputs"] for node in graph.values() if node["class_type"] == "EmptyFlux2LatentImage")
        with BytesIO() as buffer:
            Image.new("RGB", (latent["width"], latent["height"]), (87, 119, 103)).save(buffer, "PNG")
            self.images[remote_id] = buffer.getvalue()

    def observe(self, remote_id, _node, _prefix, _limit):
        image = self.images.pop(remote_id, None)
        return ("SUCCEEDED", image) if image else ("UNKNOWN", None)


def resolve_cli_profile(args, *, simulation):
    if args.profile and args.variant:
        raise ValueError("WORKFLOW_VARIANT_INVALID")
    if args.variant:
        if simulation:
            raise ValueError("WORKFLOW_PROFILE_EVIDENCE")
        return load_variant_profile(args.variant, lora_strength=args.lora_strength, simulation=False)
    if args.profile:
        if args.lora_strength is not None:
            validate_lora_strength(args.lora_strength)
        profile = load_profile(args.profile, simulation=simulation)
        if args.lora_strength is not None and profile.document.get("graphLayout") == LORA_LAYOUT:
            updated = apply_lora_strength(profile.document, args.lora_strength)
            profile = FluxProfile(updated, simulation=simulation)
        return profile
    if args.lora_strength is not None:
        validate_lora_strength(args.lora_strength)
    return load_profile(Path(__file__).with_name("mock-profile.json"), simulation=simulation)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("mock", "live"))
    parser.add_argument("--state", required=True, help="Dedicated SQLite file outside the repository")
    parser.add_argument("--port", type=int, default=8189)
    parser.add_argument("--profile", help="Explicit locally approved FLUX manifest, required for live mode unless --variant is set")
    parser.add_argument("--variant", choices=VARIANTS, help="Switchable S4 runtime variant (baseline | v3)")
    parser.add_argument("--lora-strength", type=float, default=None, help="LoRA model strength in [0.0, 2.0] for v3 variant (default 1.0)")
    parser.add_argument("--allow-compatible-gpu", action="store_true",
                        help="Verify live CUDA availability instead of enforcing the S2.4 Tesla T4 hardware pin")
    parser.add_argument("--comfy-root")
    parser.add_argument("--comfy-port", type=int, default=8188)
    model_source = parser.add_mutually_exclusive_group()
    model_source.add_argument("--model-root", help="Use an existing verified models directory in place")
    model_source.add_argument("--model-cache", help="Copy verified local/Drive pins into the ComfyUI models directory")
    parser.add_argument("--gpu", type=int, default=0)
    args = parser.parse_args()
    process, worker, scratch = None, None, None
    try:
        os.umask(0o077)
        state = private_path(args.state)
        if args.mode == "live" and not ((args.profile or args.variant) and args.comfy_root):
            raise ValueError("DESIGN_LIVE_CONFIGURATION_REQUIRED")
        token = os.environ.get("RECUT_DESIGN_WORKER_TOKEN")
        if not token or not re.fullmatch(r"[A-Za-z0-9._~-]{24,512}", token):
            raise ValueError("WORKER_TOKEN_INVALID")
        simulation = args.mode == "mock"
        profile = resolve_cli_profile(args, simulation=simulation)
        summary = describe_profile(profile, variant=args.variant)
        print(f"[ACTIVE_CONFIG] {json.dumps(summary, sort_keys=True)}", flush=True)
        if simulation:
            engine, definitions = MockEngine(), None
        else:
            scratch = tempfile.TemporaryDirectory(prefix="recut-design-comfy-", dir=state.parent)
            process, engine, definitions = open_comfy(args, profile, Path(scratch.name))
        worker = Worker(state, profile, engine, definitions)
        stopped = Event()

        def pump():
            try:
                while not stopped.wait(0.25):
                    worker.work_once()
            except Exception:
                worker.ready = False
                print("WORKER_EXECUTOR_UNAVAILABLE", file=sys.stderr, flush=True)

        with Listener(args.port, worker, token) as listener:
            executor = Thread(target=pump)
            executor.start()
            print(f"{'SIMULATED' if simulation else 'LIVE CONFIGURED'} worker on loopback port {listener.server_port} "
                  f"(variant={summary['variant']} profile={summary['profileId']} "
                  f"lora={summary['loraFilename'] or 'none'} strength={summary['loraStrength']})",
                  flush=True)
            try:
                listener.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                stopped.set()
                executor.join()
        return 0
    except (Fault, ValueError, OSError, KeyError, TypeError, subprocess.SubprocessError) as error:
        code = str(error)
        if not re.fullmatch(r"(?:COMFY|DESIGN|HISTORICAL|WORKFLOW|WORKER)_[A-Z0-9_]+", code):
            code = "DESIGN_WORKER_STARTUP_FAILED"
        print(code, file=sys.stderr)
        return 1
    finally:
        if worker:
            worker.close()
        stop_process(process)
        if scratch:
            scratch.cleanup()


if __name__ == "__main__":
    sys.exit(main())
