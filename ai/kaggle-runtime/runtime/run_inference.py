"""Real Kaggle-only Wan I2V entry point. No model or ML library loads at import time."""
import argparse
import hashlib
import importlib.metadata
import io
import json
import math
import os
import struct
import sys
import time
import zlib
from datetime import datetime, timezone
from pathlib import Path

# The verified bundle is immutable input; local imports must not add __pycache__ files.
sys.dont_write_bytecode = True
from model_resolver import RuntimeBlocked, load_runtime_config, regular_path, resolve_model
from verify_bundle import verify_bundle


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, code):
    if not condition:
        raise RuntimeBlocked(code)


def png_info(data, channels, width, height):
    """Bounded stdlib PNG validation before optional Pillow/ML imports."""
    require(isinstance(data, bytes) and data.startswith(b"\x89PNG\r\n\x1a\n"), "P0F_IMAGE_INVALID")
    position, compressed, seen_header, ended = 8, [], False, False
    while position + 12 <= len(data):
        length = struct.unpack(">I", data[position:position + 4])[0]
        kind = data[position + 4:position + 8]
        require(length <= 64 * 1024 * 1024 and position + length + 12 <= len(data), "P0F_IMAGE_INVALID")
        body = data[position + 8:position + 8 + length]
        crc = struct.unpack(">I", data[position + 8 + length:position + 12 + length])[0]
        require(zlib.crc32(kind + body) & 0xffffffff == crc, "P0F_IMAGE_INVALID")
        if not seen_header:
            require(kind == b"IHDR" and length == 13, "P0F_IMAGE_INVALID")
            w, h, depth, color, compression, filtering, interlace = struct.unpack(">IIBBBBB", body)
            require((w, h, depth, color, compression, filtering, interlace)
                    == (width, height, 8, 2 if channels == 3 else 0, 0, 0, 0), "P0F_IMAGE_INVALID")
            seen_header = True
        elif kind == b"IHDR":
            raise RuntimeBlocked("P0F_IMAGE_INVALID")
        if kind == b"IDAT":
            compressed.append(body)
        if kind == b"IEND":
            require(length == 0 and position + 12 == len(data), "P0F_IMAGE_INVALID")
            ended = True
            break
        position += length + 12
    require(seen_header and ended and compressed, "P0F_IMAGE_INVALID")
    try:
        decoder = zlib.decompressobj()
        stride = 1 + width * channels
        expected = stride * height
        pixels = decoder.decompress(b"".join(compressed), expected + 1)
        require(decoder.eof and not decoder.unused_data and len(pixels) == expected
                and all(pixels[row * stride] <= 4 for row in range(height)), "P0F_IMAGE_INVALID")
    except zlib.error as error:
        raise RuntimeBlocked("P0F_IMAGE_INVALID") from error
    return {"width": width, "height": height, "channels": channels, "sha256": sha(data)}


def load_inputs(bundle, probe_id="research-hero-01"):
    try:
        root = regular_path(bundle, directory=True)
        manifest_bytes = regular_path(root / "bundle-manifest.json").read_bytes()
        verified = verify_bundle(root)
        require((root / "bundle-manifest.json").read_bytes() == manifest_bytes, "P0F_INPUT_INVALID")
        inventory = json.loads(manifest_bytes)["files"]

        def read(path):
            data = regular_path(root / path).read_bytes()
            expected = inventory[path]
            require(len(data) == expected["bytes"] and sha(data) == expected["sha256"], "P0F_INPUT_HASH_MISMATCH")
            return data

        config_bytes = read("runtime/runtime-config.json")
        config = load_runtime_config(root / "runtime/runtime-config.json")
        require((root / "runtime/runtime-config.json").read_bytes() == config_bytes, "P0F_INPUT_INVALID")
        proposal_bytes = read("experiment/workflow/inference-config.json")
        proposal = json.loads(proposal_bytes)
        shots = json.loads(read("experiment/planning/shot-manifest.json"))
        prompt_manifest_bytes = read("experiment/planning/prompt-manifest.json")
        prompt_manifest = json.loads(prompt_manifest_bytes)
        require(probe_id == config["probeId"] == proposal["probeId"], "P0F_PROBE_INVALID")
        probes = [row for row in shots["researchProbes"] if row["id"] == probe_id]
        prompts = [row for row in prompt_manifest["prompts"] if row.get("probeId") == probe_id]
        require(len(probes) == 1 and len(prompts) == 1, "P0F_PROBE_INVALID")
        probe, prompt = probes[0], prompts[0]
        parents = [row for row in shots["canonicalShots"] if row["id"] == probe["parentShotId"]]
        require(len(parents) == 1 and parents[0]["role"] == "PRODUCT_REVEAL"
                and prompt["shotId"] == probe["parentShotId"] and prompt["id"] == proposal["promptId"]
                and probe["parentSceneId"] == prompt["parentSceneId"] == "scene_4"
                and probe["productOnly"] is True and probe["approvedScriptRevision"] is False
                and probe["originalDurationSeconds"] == 2.5 and probe["generationDurationSeconds"] == 5
                and prompt["narration"] == prompt["captions"] == ""
                and prompt["narrativeHandling"] == "later-composition-only", "P0F_PROBE_INVALID")
        inference = config["inference"]
        require(all(proposal["configuration"][key] == value for key, value in inference.items()), "P0F_CONFIG_INVALID")
        require(proposal["modelInput"] == "assets/model-input.png"
                and proposal["configuration"]["maskPath"] == "assets/model-mask.png"
                and proposal["configuration"]["maskConditioning"] is False
                and proposal["maskUsage"] == "evaluation-only", "P0F_INPUT_INVALID")
        blocks = prompt["blocks"]
        block_keys = ["subject", "visualIdentity", "scene", "composition", "motion", "lighting"]
        require(all(isinstance(blocks[key], str) and blocks[key].strip() for key in block_keys), "P0F_INPUT_INVALID")
        locks = list(dict.fromkeys([*blocks["constraints"], *prompt["negativeConstraints"]]))
        require(locks and all(isinstance(value, str) and value.strip() for value in locks), "P0F_INPUT_INVALID")
        # A recorded model-facing projection of existing blocks, never new product copy.
        positive = "\n".join(key + ": " + blocks[key] for key in block_keys)
        negative = "\n".join(locks)
        require(isinstance(prompt["positiveText"], str) and prompt["positiveText"].strip(), "P0F_INPUT_INVALID")
        image_bytes = read("experiment/assets/model-input.png")
        mask_bytes = read("experiment/assets/model-mask.png")
        image_info = png_info(image_bytes, 3, inference["width"], inference["height"])
        png_info(mask_bytes, 1, inference["width"], inference["height"])
        return {"bundle": root, "experimentId": verified["experimentId"], "config": config,
                "probe": probe, "prompt": prompt, "positive": positive, "negative": negative,
                "constraints": locks, "imageBytes": image_bytes, "image": image_info,
                "hashes": {"promptSha256": sha(prompt_manifest_bytes), "sourcePositiveSha256": sha(prompt["positiveText"].encode()),
                           "projectedPositiveSha256": sha(positive.encode()), "projectedNegativeSha256": sha(negative.encode()),
                           "referenceSha256": sha(image_bytes), "maskSha256": sha(mask_bytes),
                           "proposalSha256": sha(proposal_bytes), "runtimeConfigSha256": sha(config_bytes)}}
    except RuntimeBlocked:
        raise
    except (ValueError, OSError, KeyError, TypeError, struct.error) as error:
        raise RuntimeBlocked("P0F_INPUT_INVALID") from error


def dependency_preflight(config):
    versions = {}
    for package, expected in config["runtime"]["dependencies"].items():
        try:
            actual = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError as error:
            raise RuntimeBlocked("P0F_DEPENDENCY_MISSING", package) from error
        require(actual.split("+")[0] == expected, "P0F_DEPENDENCY_VERSION_MISMATCH")
        versions[package] = actual
    require((3, 10) <= sys.version_info[:2] < (3, 13), "P0F_PYTHON_VERSION_UNSUPPORTED")
    return versions


def gpu_preflight(config, torch_module=None):
    if torch_module is None:
        try:
            import torch as torch_module
        except ImportError as error:
            raise RuntimeBlocked("P0F_DEPENDENCY_MISSING", "torch") from error
    cuda = torch_module.cuda
    require(cuda.is_available() and cuda.device_count() >= 1, "P0F_CUDA_UNAVAILABLE")
    props = cuda.get_device_properties(0)
    free, total = cuda.mem_get_info(0)
    runtime = config["runtime"]
    require(all(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value > 0
                for value in [props.total_memory, free, total, runtime["minTotalVramGiB"], runtime["minFreeVramGiB"]]),
            "P0F_CONFIG_INVALID")
    require(props.total_memory >= runtime["minTotalVramGiB"] * 1024 ** 3
            and free >= runtime["minFreeVramGiB"] * 1024 ** 3, "P0F_GPU_MEMORY_BLOCKED")
    version = getattr(torch_module, "version", None)
    cuda_version = getattr(version, "cuda", None)
    require(cuda_version == "12.6", "P0F_CUDA_VERSION_MISMATCH")
    return {"device": props.name, "totalVramBytes": props.total_memory, "freeVramBytes": free,
            "cudaVersion": cuda_version, "torchVersion": torch_module.__version__,
            "compatibility": "CONDITIONAL_UNMEASURED", "gpuRuntimeValidated": False}


def reserve_output(path):
    path = Path(path).absolute()
    require(not any(part.lower() == ".recut-data" for part in path.parts), "P0F_UNSAFE_PATH")
    for parent in [*reversed(path.parents), path]:
        require(not parent.is_symlink() and not getattr(parent, "is_junction", lambda: False)(), "P0F_UNSAFE_PATH")
    if path.exists():
        raise RuntimeBlocked("P0F_OUTPUT_EXISTS")
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        path.mkdir()
    except FileExistsError as error:
        raise RuntimeBlocked("P0F_OUTPUT_EXISTS") from error
    return path


def write_json(path, value):
    with Path(path).open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(value, stream, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False)
        stream.write("\n")


def infer(inputs, model, gpu, output, log):
    # Every import/load below occurs only after bundle, dependencies, CUDA and all checkpoint hashes PASS.
    import torch
    import numpy as np
    import imageio.v2 as imageio
    from PIL import Image
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline, UniPCMultistepScheduler
    from transformers import UMT5EncoderModel

    config, settings = inputs["config"], inputs["config"]["inference"]
    image = Image.open(io.BytesIO(inputs["imageBytes"]))
    image.load()
    require(image.mode == "RGB" and image.size == (settings["width"], settings["height"]), "P0F_IMAGE_INVALID")
    source = model["path"]
    vae = AutoencoderKLWan.from_pretrained(source, subfolder="vae", torch_dtype=torch.float32,
                                          local_files_only=True, use_safetensors=True)
    text_encoder = UMT5EncoderModel.from_pretrained(source, subfolder="text_encoder", torch_dtype=torch.bfloat16,
                                                    local_files_only=True, use_safetensors=True)
    pipe = WanImageToVideoPipeline.from_pretrained(source, vae=vae, text_encoder=text_encoder, torch_dtype=torch.float16,
                                                    image_encoder=None, image_processor=None, expand_timesteps=True,
                                                    local_files_only=True, use_safetensors=True)
    require(pipe.transformer.config.in_channels == 48 and pipe.transformer.config.image_dim is None
            and pipe.config.expand_timesteps is True, "P0F_MODEL_IDENTITY_MISMATCH")
    pipe.scheduler = UniPCMultistepScheduler.from_config(pipe.scheduler.config, flow_shift=settings["shift"])
    counts = {name: len(pipe.tokenizer(text, truncation=False, add_special_tokens=True)["input_ids"])
              for name, text in [("positive", inputs["positive"]), ("negative", inputs["negative"])]}
    require(all(count <= config["runtime"]["maxSequenceLength"] for count in counts.values()), "P0F_PROMPT_TOO_LONG")
    log("Pinned model loaded; prompt channels checked without truncation.")
    pipe.text_encoder.to("cpu")
    with torch.inference_mode():
        positive, negative = pipe.encode_prompt(prompt=inputs["positive"], negative_prompt=inputs["negative"],
                                               device=torch.device("cpu"), dtype=torch.float16,
                                               do_classifier_free_guidance=True, max_sequence_length=512)
    require(bool(torch.isfinite(positive).all()) and bool(torch.isfinite(negative).all()), "P0F_ENCODER_NONFINITE")
    pipe.enable_model_cpu_offload(gpu_id=0, device="cuda")
    pipe.vae.enable_tiling()
    generator = torch.Generator(device="cpu").manual_seed(settings["seed"])
    torch.cuda.reset_peak_memory_stats(0)
    started = time.monotonic()
    with torch.inference_mode():
        frames = pipe(image=image, prompt_embeds=positive, negative_prompt_embeds=negative,
                      height=settings["height"], width=settings["width"], num_frames=settings["frameCount"],
                      num_inference_steps=settings["steps"], guidance_scale=settings["guidanceScale"],
                      generator=generator, max_sequence_length=512, output_type="np").frames[0]
    torch.cuda.synchronize(0)
    require(len(frames) == settings["frameCount"], "P0F_VIDEO_INVALID")
    temporary = output / (inputs["probe"]["id"] + ".partial.mp4")
    require(not temporary.exists(), "P0F_OUTPUT_EXISTS")
    with imageio.get_writer(str(temporary), format="ffmpeg", fps=settings["fps"], codec="libx264",
                            macro_block_size=1, pixelformat="yuv420p") as writer:
        for frame in frames:
            array = np.asarray(frame)
            require(array.shape == (settings["height"], settings["width"], 3)
                    and bool(np.isfinite(array).all()), "P0F_VIDEO_INVALID")
            if array.dtype != np.uint8:
                require(array.min() >= 0 and array.max() <= 1, "P0F_VIDEO_INVALID")
                array = np.round(array * 255).astype(np.uint8)
            writer.append_data(array)
    with imageio.get_reader(str(temporary), format="ffmpeg") as reader:
        meta = reader.get_meta_data()
        fps = float(meta["fps"])
        count, first_hash, varied = 0, None, False
        for frame in reader:
            require(frame.shape[:2] == (settings["height"], settings["width"]), "P0F_VIDEO_INVALID")
            frame_hash = sha(frame.tobytes())
            if first_hash is None:
                first_hash = frame_hash
            varied = varied or frame_hash != first_hash
            count += 1
        require(count == settings["frameCount"] and abs(fps - settings["fps"]) < 0.001
                and varied, "P0F_VIDEO_INVALID")
        require(abs(float(meta["duration"]) - count / fps) <= 1 / fps + 0.001, "P0F_VIDEO_INVALID")
    video_path = output / (inputs["probe"]["id"] + ".mp4")
    os.link(temporary, video_path)  # Atomic no-clobber publication of the fully decoded file.
    temporary.unlink()
    video = {"path": video_path.name, "width": settings["width"], "height": settings["height"],
             "fps": fps, "frames": count, "durationSeconds": count / fps,
             "sha256": sha(video_path.read_bytes()), "bytes": video_path.stat().st_size}
    log("Actual model inference and complete MP4 decoding finished; visual quality is unreviewed.")
    return {"format": "recut-kaggle-execution-v1", "status": "SUCCEEDED", "gpuRuntimeValidated": True,
            "videoGenerated": True, "executedAt": datetime.now(timezone.utc).isoformat(),
            "experimentId": inputs["experimentId"], "probeId": inputs["probe"]["id"],
            "parentSceneId": inputs["probe"]["parentSceneId"],
            "originalSceneDurationSeconds": inputs["probe"]["originalDurationSeconds"],
            "researchSamplingSpanSeconds": inputs["probe"]["generationDurationSeconds"],
            "model": {key: config["model"][key] for key in ["repoId", "revision", "precision", "textEncoderPrecision", "vaePrecision", "quantization"]}
                     | {"source": model["source"], "snapshotManifestSha256": model["snapshotManifestSha256"]},
            "configuration": settings, "inputs": inputs["hashes"], "promptTokenCounts": counts,
            "promptProjection": {"policy": config["runtime"]["promptProjection"],
                                 "constraints": inputs["constraints"], "limitation": config["runtime"]["negativeChannelLimitation"]},
            "gpu": gpu | {"gpuRuntimeValidated": True, "peakMemoryAllocatedBytes": torch.cuda.max_memory_allocated(0)},
            "inferenceSeconds": time.monotonic() - started, "video": video,
            "evaluation": {"status": "MANUAL_REVIEW_REQUIRED", "maskUsage": "evaluation-only",
                           "rubric": "experiment/evaluation/quality-rubric.json", "productFidelity": "UNMEASURED",
                           "claimsApproved": False, "productionExportReady": False}}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=Path("/kaggle/working/recut-output"))
    parser.add_argument("--model-path", type=Path)
    parser.add_argument("--allow-download", action="store_true")
    parser.add_argument("--probe", default="research-hero-01")
    parser.add_argument("--preflight", action="store_true")
    args = parser.parse_args(argv)
    output, lines = None, []

    def log(message):
        lines.append(datetime.now(timezone.utc).isoformat() + " " + message)

    try:
        bundle_location = args.bundle.resolve()
        output_location = args.output.resolve()
        require(not output_location.is_relative_to(bundle_location)
                and not bundle_location.is_relative_to(output_location), "P0F_UNSAFE_PATH")
        if not args.preflight:
            output = reserve_output(args.output)
        inputs = load_inputs(args.bundle, args.probe)
        log("Bundle, selected source prompt/probe, original proposal and RGB/evaluation-mask hashes verified.")
        dependencies = dependency_preflight(inputs["config"])
        gpu = gpu_preflight(inputs["config"])
        model = resolve_model(inputs["config"], args.model_path, args.allow_download)
        report = {"status": "PREFLIGHT_PASSED", "experimentId": inputs["experimentId"],
                  "probeId": args.probe, "configuration": inputs["config"]["inference"],
                  "gpu": gpu, "dependencies": dependencies,
                  "model": {key: model[key] for key in ["repoId", "revision", "source", "snapshotManifestSha256"]},
                  "gpuRuntimeValidated": False, "videoGenerated": False,
                  "gpuVideoGenerationReady": "CONDITIONAL", "image": inputs["image"]}
        if args.preflight:
            print(json.dumps(report, sort_keys=True))
            return 0
        log("All pinned checkpoint bytes and available GPU resources verified; fit remains unmeasured until execution.")
        report = infer(inputs, model, gpu, output, log)
        report["dependencies"] = dependencies
        write_json(output / "execution-manifest.json", report)
        with (output / "inference.log").open("x", encoding="utf-8", newline="\n") as stream:
            stream.write("\n".join(lines) + "\n")
        checksums = {path.name: {"sha256": sha(path.read_bytes()), "bytes": path.stat().st_size}
                     for path in [output / report["video"]["path"], output / "execution-manifest.json", output / "inference.log"]}
        write_json(output / "output-checksums.json", checksums)
        print(json.dumps(report, sort_keys=True))
        return 0
    except Exception as error:
        code = error.code if isinstance(error, RuntimeBlocked) else "P0F_INFERENCE_FAILED"
        log("Execution blocked/failed: " + code + " (" + type(error).__name__ + ").")
        failure = {"format": "recut-kaggle-execution-v1", "status": "BLOCKED" if isinstance(error, RuntimeBlocked) else "FAILED",
                   "code": code, "gpuRuntimeValidated": False, "videoGenerated": False}
        if output is not None:
            try:
                write_json(output / "failure-manifest.json", failure)
                with (output / "failure.log").open("x", encoding="utf-8", newline="\n") as stream:
                    stream.write("\n".join(lines) + "\n")
            except OSError:
                failure["diagnosticsWriteFailed"] = True
        print(json.dumps(failure, sort_keys=True))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
