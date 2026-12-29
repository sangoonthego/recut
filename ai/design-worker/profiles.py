"""Switchable S4 profile selection and deterministic LoRA V3 manifest builder."""

import json
from copy import deepcopy
from pathlib import Path

from historical import PROFILE_ID as BASELINE_PROFILE_ID, load_profile
from protocol import digest, parse_json
from workflow import LORA_LAYOUT, LORA_NODES, FluxProfile, require, validate_lora_strength

ROOT = Path(__file__).resolve().parent
VARIANTS = ("baseline", "v3")
DEFAULT_LORA_STRENGTH = 1.0
COMFY_REVISION = "d01a94788a03b30ee1772a764e438686dcdc0408"

BASELINE_PROFILE_PATH = ROOT / "flux3-int8-convrot-profile.json"
V3_PROFILE_PATH = ROOT / "flux3-lora-v3-profile.json"
V3_PROFILE_ID = "flux3-klein-base-bf16-lora-v3-s4"
V3_WORKFLOW_VERSION = "flux3-base-bf16-lora-v3-s4.v1"

V3_MODELS = {
    "diffusion": {
        "path": "diffusion_models/flux3-image-klein-base-bf16.safetensors",
        "sizeBytes": 11076957072,
        "sha256": "5c921759dc03663dbb67df11d8e3d317d2d5b893b31b969c95dc77ebf861b19c",
        "revision": "617a460237d514f6affc64684ca4e7fb2edecd5c",
        "quantization": "BF16",
    },
    "text_encoder": {
        "path": "text_encoders/qwen3vl_4b_int8_convrot.safetensors",
        "sizeBytes": 4858559240,
        "sha256": "32de113cbf8282b02cbff0794b637b9d6676da09314a1db5a30bcea9bf4ee01c",
        "revision": "09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51",
        "quantization": "INT8 ConvRot",
    },
    "vae": {
        "path": "vae/flux2-vae.safetensors",
        "sizeBytes": 336211292,
        "sha256": "868fe7b343cc8f3a19dbcfcafbc3d5f888802be3f89bd81b65b3621a066ce8f3",
        "revision": "09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51",
        "quantization": "FP32/BF16 (byte-identical to ae.safetensors)",
    },
    "lora": {
        "path": "loras/recut_serum_lora_v3_bf16.safetensors",
        "sizeBytes": 80381272,
        "sha256": "214049f44569cca80c50a722f09f8998571b1129409d544bf2f242d7c9be82d8",
        "revision": "serum-lora-v3-l4-bf16-v2-step760",
        "quantization": "FP16 LoRA rank=16 alpha=16",
    },
}

V3_SETTINGS = {
    "steps": 28,
    "guidance": 4.0,
    "sampler": "euler",
    "scheduler": "simple",
}


def build_v3_templates(lora_strength=DEFAULT_LORA_STRENGTH):
    strength = validate_lora_strength(lora_strength)
    dual_graph = {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {
                "unet_name": Path(V3_MODELS["diffusion"]["path"]).name,
                "weight_dtype": "default",
            },
        },
        "14": {
            "class_type": "LoraLoaderModelOnly",
            "inputs": {
                "model": ["1", 0],
                "lora_name": Path(V3_MODELS["lora"]["path"]).name,
                "strength_model": strength,
            },
        },
        "2": {
            "class_type": "CLIPLoader",
            "inputs": {
                "clip_name": Path(V3_MODELS["text_encoder"]["path"]).name,
                "type": "flux3",
                "device": "default",
            },
        },
        "3": {
            "class_type": "VAELoader",
            "inputs": {
                "vae_name": Path(V3_MODELS["vae"]["path"]).name,
            },
        },
        "4": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "clip": ["2", 0],
                "text": "",
            },
        },
        "5": {
            "class_type": "LoadImage",
            "inputs": {
                "image": "staged_reference_1.png",
            },
        },
        "6": {
            "class_type": "CLIPTextEncode",
            "inputs": {
                "clip": ["2", 0],
                "text": "",
            },
        },
        "7": {
            "class_type": "ReferenceMultiLatent",
            "inputs": {
                "positive": ["4", 0],
                "negative": ["6", 0],
                "vae": ["3", 0],
                "resolution": "resize",
                "resolution.megapixels": 0.5,
                "images.image0": ["5", 0],
                "images.image1": ["13", 0],
            },
        },
        "8": {
            "class_type": "EmptyFlux2LatentImage",
            "inputs": {
                "width": 1024,
                "height": 1024,
                "batch_size": 1,
            },
        },
        "9": {
            "class_type": "KSampler",
            "inputs": {
                "model": ["14", 0],
                "positive": ["7", 0],
                "negative": ["7", 1],
                "latent_image": ["8", 0],
                "seed": 42,
                "steps": V3_SETTINGS["steps"],
                "cfg": V3_SETTINGS["guidance"],
                "sampler_name": V3_SETTINGS["sampler"],
                "scheduler": V3_SETTINGS["scheduler"],
                "denoise": 1.0,
            },
        },
        "10": {
            "class_type": "VAEDecode",
            "inputs": {
                "samples": ["9", 0],
                "vae": ["3", 0],
            },
        },
        "12": {
            "class_type": "SaveImage",
            "inputs": {
                "images": ["10", 0],
                "filename_prefix": "recut_output",
            },
        },
        "13": {
            "class_type": "LoadImage",
            "inputs": {
                "image": "staged_reference_2.png",
            },
        },
    }
    dual = {
        "graph": dual_graph,
        "output": "12",
        "bindings": {
            "prompt": [["4", "text"]],
            "reference1": [["5", "image"]],
            "reference2": [["13", "image"]],
            "width": [["8", "width"]],
            "height": [["8", "height"]],
            "seed": [["9", "seed"]],
            "steps": [["9", "steps"]],
            "guidance": [["9", "cfg"]],
            "sampler": [["9", "sampler_name"]],
            "scheduler": [["9", "scheduler"]],
            "output": [["12", "filename_prefix"]],
        },
    }
    single = deepcopy(dual)
    del single["graph"]["7"]["inputs"]["images.image1"]
    del single["graph"]["13"]
    del single["bindings"]["reference2"]
    return {"1": single, "2": dual}


def build_v3_profile_document(lora_strength=DEFAULT_LORA_STRENGTH):
    strength = validate_lora_strength(lora_strength)
    models = deepcopy(V3_MODELS)
    templates = build_v3_templates(strength)
    document = {
        "evidence": "OPERATOR_PINNED",
        "graphLayout": LORA_LAYOUT,
        "comfyRevision": COMFY_REVISION,
        "workflowVersion": V3_WORKFLOW_VERSION,
        "variant": "v3",
        "source": {
            "foundationRepository": "black-forest-labs/flux-3-image-klein-base",
            "foundationRevision": "617a460237d514f6affc64684ca4e7fb2edecd5c",
            "comfyAssetRepository": "black-forest-labs/flux-3-image-klein-comfy",
            "comfyAssetRevision": "09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51",
            "loraArtifact": "MyDrive/Recut/creative_generation/experiments/serum_lora_v3/l4_bf16_v2/artifacts/recut_serum_lora_v3_bf16.safetensors",
            "loraSha256": V3_MODELS["lora"]["sha256"],
            "loraConversion": "NONE_REQUIRED (516/516 tensors, 258/258 modules match ComfyUI Flux3 natively)",
            "gpuInference": "PENDING_GPU_VALIDATION",
            "workerProtocolLive": "PENDING_GPU_VALIDATION",
        },
        "lora": {
            "adapterFilename": Path(V3_MODELS["lora"]["path"]).name,
            "sha256": V3_MODELS["lora"]["sha256"],
            "rank": 16,
            "alpha": 16,
            "tensorCount": 516,
            "moduleCount": 258,
            "strengthModel": strength,
            "minStrength": 0.0,
            "maxStrength": 2.0,
            "defaultStrength": DEFAULT_LORA_STRENGTH,
            "textEncoderFineTuned": False,
        },
        "requiredNodes": sorted(LORA_NODES),
        "runtime": {
            "recommendedGpu": "NVIDIA L4",
            "supportedGpus": ["NVIDIA L4", "Tesla T4 (lowvram offload / slower; no native BF16)"],
            "notes": "FLUX.3 Klein Base BF16 (10.32 GiB) + LoRA V3 (76.66 MiB); L4 fits resident in VRAM.",
        },
        "minFreeMiB": 1,
        "baselineHeroSeed": 42,
        "capabilities": {
            "id": V3_PROFILE_ID,
            "runtimeRevision": f"comfy-{COMFY_REVISION}",
            "maxReferences": 2,
            "maxConcurrency": 1,
            "maxPromptBytes": 2800,
            "maxReferenceBytes": 2097152,
            "maxTotalReferenceBytes": 4194304,
            "maxOutputBytes": 16777216,
            "sizes": [{"width": 1024, "height": 1024}],
            "cancellation": "QUEUED",
            "modelDigest": digest(models),
            "workflowDigest": digest(templates),
        },
        "settings": deepcopy(V3_SETTINGS),
        "models": models,
        "templates": templates,
    }
    FluxProfile(document, simulation=False)
    return document


def apply_lora_strength(document, lora_strength):
    strength = validate_lora_strength(lora_strength)
    updated = deepcopy(document)
    require(updated.get("graphLayout") == LORA_LAYOUT, "WORKFLOW_LORA_PATH_INVALID")
    for template in updated["templates"].values():
        lora_nodes = [node for node in template["graph"].values() if node["class_type"] == "LoraLoaderModelOnly"]
        require(len(lora_nodes) == 1, "WORKFLOW_LORA_PATH_INVALID")
        lora_nodes[0]["inputs"]["strength_model"] = strength
    if isinstance(updated.get("lora"), dict):
        updated["lora"]["strengthModel"] = strength
    updated["capabilities"]["workflowDigest"] = digest(updated["templates"])
    return updated


def load_variant_profile(variant, *, lora_strength=None, simulation=False):
    if not isinstance(variant, str) or variant not in VARIANTS:
        raise ValueError("WORKFLOW_VARIANT_INVALID")
    if lora_strength is not None:
        validate_lora_strength(lora_strength)
    if variant == "baseline":
        return load_profile(BASELINE_PROFILE_PATH, simulation=simulation)
    strength = validate_lora_strength(DEFAULT_LORA_STRENGTH if lora_strength is None else lora_strength)
    document = parse_json(V3_PROFILE_PATH.read_bytes())
    require(document["capabilities"]["id"] == V3_PROFILE_ID and document.get("graphLayout") == LORA_LAYOUT,
            "WORKFLOW_PROFILE_MISMATCH")
    require(digest(document) == digest(build_v3_profile_document(DEFAULT_LORA_STRENGTH)),
            "WORKFLOW_PROFILE_DIGEST")
    if strength != DEFAULT_LORA_STRENGTH:
        document = apply_lora_strength(document, strength)
    return FluxProfile(document, simulation=simulation)


def describe_profile(profile, *, variant=None):
    resolved_variant = variant
    if resolved_variant is None:
        if profile.capabilities["id"] == BASELINE_PROFILE_ID:
            resolved_variant = "baseline"
        elif profile.capabilities["id"] == V3_PROFILE_ID:
            resolved_variant = "v3"
        else:
            resolved_variant = "custom"
    lora = profile.lora_info
    return {
        "variant": resolved_variant,
        "profileId": profile.capabilities["id"],
        "graphLayout": profile.document.get("graphLayout", "flux2-reference-latent"),
        "workflowVersion": profile.document["workflowVersion"],
        "modelDigest": profile.capabilities["modelDigest"],
        "workflowDigest": profile.capabilities["workflowDigest"],
        "diffusionModel": Path(profile.models["diffusion"]["path"]).name,
        "diffusionSha256": profile.models["diffusion"]["sha256"],
        "textEncoder": Path(profile.models["text_encoder"]["path"]).name,
        "vae": Path(profile.models["vae"]["path"]).name,
        "loraFilename": lora["filename"] if lora else None,
        "loraSha256": lora["sha256"] if lora else None,
        "loraStrength": lora["strengthModel"] if lora else None,
        "settings": dict(profile.settings),
    }


if __name__ == "__main__":
    print(json.dumps(build_v3_profile_document(), indent=2))
