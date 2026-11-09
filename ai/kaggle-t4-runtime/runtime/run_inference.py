"""Real single-T4 ComfyUI/GGUF inference. No CUDA/model imports until actual preflight."""
import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.dont_write_bytecode = True
from model_resolver import Blocked, require, regular, sha_file, read_config, resolve_models, COMFY_REVISION, GGUF_REVISION
from verify_bundle import verify_bundle
from workflow import build_graph, validate_graph


def write_json(path, value):
    with Path(path).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False)
        stream.write("\n")


def reserve_output(path, bundle, work):
    target, bundle, work = Path(path).absolute(), Path(bundle).resolve(), Path(work).resolve()
    require(not any(p.is_symlink() or getattr(p, "is_junction", lambda: False)() or p.name.lower() == ".recut-data"
                    for p in [target, *target.parents]), "UNSAFE_OUTPUT")
    require(not target.is_relative_to(bundle) and not bundle.is_relative_to(target)
            and not target.is_relative_to(work) and not work.is_relative_to(target), "UNSAFE_OUTPUT")
    require(not target.exists(), "OUTPUT_EXISTS")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.mkdir()
    return target


def verify_baseline(path, inputs, config_hash, reviewed):
    require(reviewed and path is not None, "STAGE_A_REVIEW_REQUIRED")
    root = regular(path, directory=True)
    checksums = json.loads(regular(root / "output-checksums.json").read_text(encoding="utf-8"))
    require(set(checksums) == {"research-hero-01.mp4", "execution-manifest.json", "inference.log", "gpu-metrics.json"}, "BASELINE_INVENTORY_INVALID")
    for name, expected in checksums.items():
        file = regular(root / name)
        require(file.stat().st_size == expected["bytes"] and sha_file(file) == expected["sha256"], "BASELINE_HASH_INVALID")
    execution = json.loads((root / "execution-manifest.json").read_text(encoding="utf-8"))
    require(execution["stage"] == "A" and execution["gpuInferenceTested"] is True and execution["videoGenerated"] is True
            and execution["status"] == "GENERATED_REVIEW_REQUIRED"
            and execution["runtimeConfigSha256"] == config_hash
            and execution["inputSha256"] == inputs["inputSha256"] and execution["promptSha256"] == inputs["promptSha256"]
            and execution["experimentId"] == inputs["experimentId"]
            and execution["quality"]["motionSignal"] != "LIKELY_STATIC", "STAGE_A_BASELINE_INVALID")
    return {"executionSha256": sha_file(root / "execution-manifest.json"), "humanReviewConfirmed": True}


def api(port, route, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request("http://127.0.0.1:" + str(port) + route, data=data,
                                     headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        require(response.status == 200, "COMFY_HTTP_FAILED")
        raw = response.read(16 * 1024 * 1024 + 1)
        require(len(raw) <= 16 * 1024 * 1024, "COMFY_RESPONSE_LIMIT")
        return json.loads(raw)


def start_server(work, job, models, log):
    from bootstrap import check_checkout
    comfy = check_checkout(Path(work) / "ComfyUI", COMFY_REVISION)
    check_checkout(comfy / "custom_nodes/ComfyUI-GGUF", GGUF_REVISION)
    for name in ("input", "output", "temp"):
        (job / name).mkdir()
    # JSON is a YAML subset; external verified model directories remain read-only.
    paths = {"recut": {"diffusion_models": str(Path(models["diffusion"]["path"]).parent),
                       "text_encoders": str(Path(models["text_encoder"]["path"]).parent),
                       "vae": str(Path(models["vae"]["path"]).parent)}}
    write_json(job / "model-paths.json", paths)
    with socket.socket() as address:
        address.bind(("127.0.0.1", 0))
        port = address.getsockname()[1]
    command = [sys.executable, "-B", str(comfy / "main.py"), "--listen", "127.0.0.1", "--port", str(port),
               "--lowvram", "--reserve-vram", "1.5", "--fp16-unet", "--cpu-vae", "--preview-method", "none", "--cache-none",
               "--use-pytorch-cross-attention", "--disable-auto-launch", "--disable-api-nodes",
               "--disable-all-custom-nodes", "--whitelist-custom-nodes", "ComfyUI-GGUF",
               "--input-directory", str(job / "input"), "--output-directory", str(job / "output"),
               "--temp-directory", str(job / "temp"), "--extra-model-paths-config", str(job / "model-paths.json")]
    env = os.environ.copy()
    env.pop("PYTHONPATH", None)
    env.update(CUDA_VISIBLE_DEVICES="0", CUDA_DEVICE_ORDER="PCI_BUS_ID", PYTHONNOUSERSITE="1", PYTHONDONTWRITEBYTECODE="1")
    process = subprocess.Popen(command, cwd=comfy, env=env, stdout=log, stderr=subprocess.STDOUT)
    return process, port


def await_server(process, port, timeout=240):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        require(process.poll() is None, "COMFY_STARTUP_FAILED")
        try:
            return api(port, "/object_info")
        except (OSError, ValueError):
            time.sleep(1)
    raise Blocked("COMFY_STARTUP_TIMEOUT")


def collect_metrics(process, samples, warnings, stopped):
    from preflight import query_gpus
    import psutil
    while not stopped.is_set():
        try:
            selected = next(row for row in query_gpus() if row["index"] == 0)
            samples.append({"time": datetime.now(timezone.utc).isoformat(), "deviceUsedBytes": selected["usedBytes"],
                            "deviceFreeBytes": selected["freeBytes"], "utilizationPercent": selected["utilizationPercent"],
                            "comfyRssBytes": psutil.Process(process.pid).memory_info().rss})
        except Exception as error:
            warnings.append(type(error).__name__)
        stopped.wait(2)


def wait_for_video(process, port, prompt_id, output, timeout=7200):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        require(process.poll() is None, "COMFY_EXECUTION_PROCESS_FAILED")
        history = api(port, "/history/" + prompt_id)
        if prompt_id in history:
            result = history[prompt_id]
            require(result.get("status", {}).get("status_str") != "error", "COMFY_EXECUTION_FAILED")
            if result.get("status", {}).get("completed"):
                records = []
                def walk(value):
                    if isinstance(value, dict):
                        if isinstance(value.get("filename"), str) and value["filename"].endswith(".mp4"):
                            records.append(value)
                        else:
                            for child in value.values():
                                walk(child)
                    elif isinstance(value, list):
                        for child in value:
                            walk(child)
                walk(result.get("outputs", {}).get("58", {}))
                require(len(records) == 1, "COMFY_VIDEO_MISSING")
                entry = records[0]
                require(entry.get("type") == "output" and entry.get("subfolder") == "recut"
                        and Path(entry["filename"]).name == entry["filename"]
                        and "\\" not in entry["filename"] and "/" not in entry["filename"], "COMFY_OUTPUT_PATH_INVALID")
                path = regular(Path(output) / "recut" / entry["filename"])
                require(path.is_relative_to(regular(output, directory=True)), "COMFY_OUTPUT_PATH_INVALID")
                return path
        time.sleep(2)
    raise Blocked("COMFY_EXECUTION_TIMEOUT")


def validate_video(path, settings):
    import av
    import numpy as np
    count, previous, differences = 0, None, []
    with av.open(str(regular(path)), mode="r") as container:
        require(len(container.streams.video) == 1 and len(container.streams.audio) == 0, "VIDEO_STREAMS_INVALID")
        stream = container.streams.video[0]
        require(stream.width == settings["width"] and stream.height == settings["height"]
                and abs(float(stream.average_rate) - settings["fps"]) < 0.001, "VIDEO_CONFIG_INVALID")
        for frame in container.decode(stream):
            image = frame.to_ndarray(format="rgb24")
            require(image.shape == (settings["height"], settings["width"], 3), "VIDEO_FRAME_INVALID")
            if previous is not None:
                differences.append(float(np.mean(np.abs(image.astype(np.float32) - previous))))
            previous = image.astype(np.float32)
            count += 1
            require(count <= settings["frames"], "VIDEO_FRAME_COUNT_INVALID")
        require(count == settings["frames"] and differences, "VIDEO_FRAME_COUNT_INVALID")
        duration = count / float(stream.average_rate)
        require(stream.duration is not None and abs(float(stream.duration * stream.time_base) - duration) < 1 / settings["fps"] + 0.001,
                "VIDEO_DURATION_INVALID")
    motion = float(np.median(differences))
    return {"width": settings["width"], "height": settings["height"], "fps": settings["fps"], "frames": count,
            "durationSeconds": duration, "medianConsecutiveRgbDifference255": motion,
            "motionSignal": "LIKELY_STATIC" if motion < 0.2 else "PIXEL_CHANGE_REQUIRES_VISUAL_REVIEW",
            "motionLimitation": "Pixel differences can reflect flicker/compression; they do not prove intended generative camera motion."}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--work-root", type=Path, default=Path("/kaggle/working/recut-t4-runtime-v1"))
    parser.add_argument("--model-root", type=Path, default=Path("/kaggle/input"))
    parser.add_argument("--allow-download", action="store_true")
    parser.add_argument("--stage", choices=["A", "B"], default="A")
    parser.add_argument("--probe", default="research-hero-01")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--baseline-output", type=Path)
    parser.add_argument("--stage-a-reviewed", action="store_true")
    parser.add_argument("--preflight", action="store_true")
    args = parser.parse_args(argv)
    output, process, server_log, metrics_thread = None, None, None, None
    stopped, samples, metric_warnings = threading.Event(), [], []
    try:
        bundle = regular(args.bundle, directory=True)
        verify_bundle(bundle)
        config = read_config(bundle / "runtime/runtime-config.json")
        config_hash = sha_file(bundle / "runtime/runtime-config.json")
        graph, inputs = build_graph(bundle, config, args.stage, args.probe)
        contract = json.loads((bundle / "workflow/node-contracts.json").read_text(encoding="utf-8"))
        validate_graph(graph, contract["nodes"])
        baseline = verify_baseline(args.baseline_output, inputs, config_hash, args.stage_a_reviewed) if args.stage == "B" else None
        target = args.output or Path("/kaggle/working/recut-output" + ("-stage-b" if args.stage == "B" else ""))
        # Refuse unsafe output before any diagnostics can mutate immutable bundle/source state.
        if not args.preflight:
            output = reserve_output(target, bundle, args.work_root)
        require(os.environ.get("CUDA_VISIBLE_DEVICES") == "0", "SINGLE_GPU_VISIBILITY_REQUIRED")
        from preflight import actual_preflight
        environment = actual_preflight(config)
        models = resolve_models(config, args.model_root, args.allow_download)
        from bootstrap import install
        isolated = install(bundle, args.work_root, allow_install=False)
        require(Path(sys.executable).resolve() == Path(isolated).resolve(), "ISOLATED_PYTHON_REQUIRED")
        require(Path(sys.prefix).resolve() == (Path(args.work_root) / "venv").resolve(), "ISOLATED_VENV_REQUIRED")
        work = regular(args.work_root, directory=True)
        require(not work.is_relative_to(bundle) and not bundle.is_relative_to(work), "UNSAFE_WORK_ROOT")
        job = work / "jobs" / str(uuid.uuid4())
        job.mkdir(parents=True)
        server_log = (job / "comfy.log").open("xb")
        process, port = start_server(work, job, models, server_log)
        # LoadImage enum is evaluated dynamically; put exact verified RGB bytes in place before querying it.
        with (job / "input/recut-model-input.png").open("xb") as image:
            image.write(inputs["image"])
        definitions = await_server(process, port)
        live_validation = validate_graph(graph, definitions)
        report = {"status": "PREFLIGHT_PASSED", "stage": args.stage, "configuration": config["stages"][args.stage],
                  "environment": environment, "models": models, "nodeCompatibility": live_validation,
                  "gpuLoadingTested": False, "gpuInferenceTested": False, "videoGenerated": False}
        if args.preflight:
            print(json.dumps(report, sort_keys=True))
            return 0
        metrics_thread = threading.Thread(target=collect_metrics, args=(process, samples, metric_warnings, stopped), daemon=True)
        metrics_thread.start()
        started = time.monotonic()
        submitted = api(port, "/prompt", {"prompt": graph, "client_id": str(uuid.uuid4())})
        require(isinstance(submitted.get("prompt_id"), str) and not submitted.get("node_errors"), "COMFY_GRAPH_REJECTED")
        generated = wait_for_video(process, port, submitted["prompt_id"], job / "output")
        video = validate_video(generated, config["stages"][args.stage])
        stopped.set()
        metrics_thread.join(timeout=30)
        require(not metrics_thread.is_alive() and samples, "GPU_METRICS_MISSING")
        temporary = output / "research-hero-01.partial.mp4"
        with generated.open("rb") as source, temporary.open("xb") as target_stream:
            shutil.copyfileobj(source, target_stream, 8 * 1024 * 1024)
        require(sha_file(temporary) == sha_file(generated), "VIDEO_COPY_INVALID")
        os.link(temporary, output / "research-hero-01.mp4")
        temporary.unlink()
        metrics = {"method": "nvidia-smi device0 matched to CUDA by UUID, sampled every2s; whole-device usage includes other processes, not torch allocator peak",
                   "gpuUuid": environment["selectedGpu"]["uuid"],
                   "peakDeviceUsedBytes": max(s["deviceUsedBytes"] for s in samples),
                   "peakComfyRssBytes": max(s["comfyRssBytes"] for s in samples), "samples": samples,
                   "samplingWarnings": sorted(set(metric_warnings)), "gpuCountUsed": 1}
        execution = {"format": "recut-t4-execution-v1", "status": "GENERATED_REVIEW_REQUIRED", "stage": args.stage,
                     "executedAt": datetime.now(timezone.utc).isoformat(), "experimentId": inputs["experimentId"],
                     "probeId": args.probe, "parentSceneId": "scene_4", "originalSceneDurationSeconds": 2.5,
                     "runtimeConfigSha256": config_hash, "inputSha256": inputs["inputSha256"], "promptSha256": inputs["promptSha256"],
                     "sources": config["sources"], "models": models, "environment": environment,
                     "configuration": config["stages"][args.stage], "executedGraph": graph, "nodeCompatibility": live_validation,
                     "seconds": time.monotonic() - started, "video": video, "stageABaseline": baseline,
                     "gpuLoadingTested": True, "gpuInferenceTested": True, "videoGenerated": True,
                     "quality": {"motionSignal": video["motionSignal"], "productIdentity": "MANUAL_REVIEW_REQUIRED",
                                 "cameraMotion": "MANUAL_REVIEW_REQUIRED", "temporalStability": "MANUAL_REVIEW_REQUIRED",
                                 "rubric": "experiment/evaluation/quality-rubric.json", "maskUsage": "evaluation-only",
                                 "qualityPassed": False, "productionReady": False}}
        write_json(output / "gpu-metrics.json", metrics)
        write_json(output / "execution-manifest.json", execution)
        server_log.flush()
        with (output / "inference.log").open("xb") as log:
            log.write((job / "comfy.log").read_bytes())
        names = ["research-hero-01.mp4", "execution-manifest.json", "inference.log", "gpu-metrics.json"]
        write_json(output / "output-checksums.json", {name: {"sha256": sha_file(output / name), "bytes": (output / name).stat().st_size} for name in names})
        print(json.dumps({"status": execution["status"], "output": str(output), "video": video,
                          "gpuLoadingTested": True, "gpuInferenceTested": True, "videoGenerated": True}, sort_keys=True))
        return 0
    except Exception as error:
        report = {"status": "BLOCKED" if isinstance(error, (Blocked, ValueError)) else "FAILED",
                  "code": str(error) if isinstance(error, (Blocked, ValueError)) else type(error).__name__,
                  "gpuLoadingTested": False, "gpuInferenceTested": False, "videoGenerated": False,
                  "promptSubmitted": "submitted" in locals(), "modelLoadingOutcome": "NOT_CONFIRMED"}
        if output is not None:
            write_json(output / "failure-manifest.json", report)
            if server_log is not None:
                server_log.flush()
            data = ("Execution failed: " + report["code"] + "\n").encode()
            if "job" in locals() and (job / "comfy.log").is_file():
                data += (job / "comfy.log").read_bytes()
            with (output / "failure.log").open("xb") as log:
                log.write(data)
        print(json.dumps(report, sort_keys=True))
        return 1
    finally:
        stopped.set()
        if metrics_thread is not None:
            metrics_thread.join(timeout=25)
        if process is not None:
            process.terminate()
            try:
                process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=10)
        if server_log is not None:
            server_log.close()


if __name__ == "__main__":
    raise SystemExit(main())
