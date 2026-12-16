"""Build the S2.4 profile from byte-pinned S2.3 evidence. No model IO or execution."""

import json
from copy import deepcopy
from pathlib import Path

from protocol import digest, parse_json, sha
from workflow import HISTORICAL_LAYOUT, HISTORICAL_NODES, FluxProfile, require, validate_graph

ROOT = Path(__file__).resolve().parent
PROFILE_ID = "flux3-klein-int8-convrot-s2-4"
EVIDENCE_FILE = "evidence/flux3_worker_evidence_20261216_082312.json"
HERO_FILE = "workflows/historical/01_hero.workflow.json"
EVIDENCE_SHA = "876c7f3182adee2994518fb7f5927ef697fdd0f88e4757cfdea63d4b630d0dcd"
HERO_SHA = "80214b5624fd2a3043e92fac633e7763e21fcc7445c8c6799c5b8cee1062f3a8"
MODEL_PATHS = {
    "diffusion": ("diffusion_models/flux3-image-klein-int8-convrot.safetensors", "INT8 ConvRot"),
    "text_encoder": ("text_encoders/qwen3vl_4b_int8_convrot.safetensors", "INT8 ConvRot"),
    "vae": ("vae/flux2-vae.safetensors", "not specified in S2.3"),
}


def pinned_json(path, identity):
    data = (ROOT / path).read_bytes()
    require(sha(data) == identity, "HISTORICAL_ARTIFACT_DIGEST_MISMATCH")
    return parse_json(data)


def normalized_templates(graph):
    graph = deepcopy(graph)
    graph["4"]["inputs"]["text"] = ""
    graph["5"]["inputs"]["image"] = "staged_reference_1.png"
    graph["13"]["inputs"]["image"] = "staged_reference_2.png"
    graph["12"]["inputs"]["filename_prefix"] = "recut_output"
    template = {
        "graph": graph, "output": "12",
        "bindings": {"prompt": [["4", "text"]], "reference1": [["5", "image"]], "reference2": [["13", "image"]],
                     "width": [["8", "width"]], "height": [["8", "height"]], "seed": [["9", "seed"]],
                     "steps": [["9", "steps"]], "guidance": [["9", "cfg"]], "sampler": [["9", "sampler_name"]],
                     "scheduler": [["9", "scheduler"]], "output": [["12", "filename_prefix"]]},
    }
    single = deepcopy(template)
    del single["graph"]["7"]["inputs"]["images.image1"]
    del single["graph"]["13"]
    del single["bindings"]["reference2"]
    return {"1": single, "2": template}


def validate_reference_schema(definitions):
    reference = definitions.get("ReferenceMultiLatent", {}).get("input", {})
    resolution = reference.get("required", {}).get("resolution")
    images = reference.get("optional", {}).get("images")
    require(resolution and resolution[0] == "COMFY_DYNAMICCOMBO_V3"
            and images and images[0] == "COMFY_AUTOGROW_V3", "HISTORICAL_REFERENCE_SCHEMA")


def profile_from_evidence():
    evidence = pinned_json(EVIDENCE_FILE, EVIDENCE_SHA)
    graph = pinned_json(HERO_FILE, HERO_SHA)
    require(evidence["workflow_sha256"] == HERO_SHA and evidence["historical_graph"] == graph
            and evidence["stage"] == "S2.3" and evidence["status"] == "STATIC_COMPATIBILITY_PASS"
            and evidence["gpu_inference_verified"] is False and evidence["worker_protocol_verified_live"] is False
            and evidence["remaining_unresolved_inputs"] == []
            and len(evidence["dynamic_input_checks"]) == 11
            and all(item["passed"] is True for item in evidence["dynamic_input_checks"]),
            "HISTORICAL_EVIDENCE_INVALID")
    definitions = evidence["required_node_schemas"]
    require(definitions.keys() == HISTORICAL_NODES, "HISTORICAL_NODE_INVENTORY")
    validate_reference_schema(definitions)
    validate_graph(graph, "12", definitions)
    ref = graph["7"]["inputs"]
    require([(row["index"], row["input"], row["source_node"], row["filename"])
             for row in evidence["reference_bindings"]] ==
            [(i, f"images.image{i}", node, graph[node]["inputs"]["image"])
             for i, node in enumerate(("5", "13")) if ref[f"images.image{i}"] == [node, 0]],
            "HISTORICAL_REFERENCE_BINDINGS")

    model_evidence = evidence["model_integrity"]
    revision = model_evidence["revision"]
    require(model_evidence["upstream_metadata_status"] == "AVAILABLE"
            and model_evidence["model_count"] == model_evidence["upstream_verified_count"] == 3
            and set(model_evidence["models"]) == {path for path, _ in MODEL_PATHS.values()},
            "HISTORICAL_MODEL_INVENTORY")
    models = {}
    for role, (path, quantization) in MODEL_PATHS.items():
        row = model_evidence["models"][path]
        require(row["status"] == "UPSTREAM_HASH_VERIFIED" and row["sha256"] == row["upstream_sha256"],
                "HISTORICAL_MODEL_HASH_EVIDENCE")
        models[role] = {"path": path, "sizeBytes": row["size_bytes"], "sha256": row["sha256"],
                        "revision": revision, "quantization": quantization}

    templates = normalized_templates(graph)
    sampler = graph["9"]["inputs"]
    latent = graph["8"]["inputs"]
    observed = evidence["torch"]
    profile = {
        "evidence": "HISTORICAL_STATIC", "graphLayout": HISTORICAL_LAYOUT,
        "comfyRevision": evidence["comfy_revision"], "workflowVersion": "flux3-int8-convrot-s2.4.v1",
        "source": {"report": EVIDENCE_FILE, "reportSha256": EVIDENCE_SHA, "rawWorkflow": HERO_FILE,
                   "rawWorkflowSha256": HERO_SHA,
                   # The captured schema includes uint64 limits outside RFC 8785's integer domain.
                   "nodeSchemasSha256": sha(json.dumps(definitions, sort_keys=True, separators=(",", ":")).encode()),
                   "repository": model_evidence["repo_id"], "modelRevision": revision,
                   "gpuInference": "NOT_RUN", "workerProtocolLive": "NOT_RUN"},
        "requiredNodes": sorted(definitions),
        "runtime": {"python": "3.13.18", "pythonEvidence": "reported in S2.4 task brief",
                    "torch": observed["torch"], "cuda": observed["cuda"], "gpu": observed["gpu"]},
        "minFreeMiB": 1, "baselineHeroSeed": sampler["seed"],
        "capabilities": {"id": PROFILE_ID, "runtimeRevision": f'comfy-{evidence["comfy_revision"]}',
                         "maxReferences": 2, "maxConcurrency": 1, "maxPromptBytes": 2800,
                         "maxReferenceBytes": 2097152, "maxTotalReferenceBytes": 4194304, "maxOutputBytes": 16777216,
                         "sizes": [{"width": latent["width"], "height": latent["height"]}], "cancellation": "QUEUED",
                         "modelDigest": digest(models), "workflowDigest": digest(templates)},
        "settings": {"steps": sampler["steps"], "guidance": sampler["cfg"],
                     "sampler": sampler["sampler_name"], "scheduler": sampler["scheduler"]},
        "models": models, "templates": templates,
    }
    FluxProfile(profile, simulation=False)
    for template in templates.values():
        validate_graph(template["graph"], template["output"], definitions)
    return profile


def load_profile(path, *, simulation):
    document = parse_json(Path(path).read_bytes())
    if (document["capabilities"]["id"] == PROFILE_ID or document.get("evidence") == "HISTORICAL_STATIC"
            or document.get("graphLayout") == HISTORICAL_LAYOUT):
        require(not simulation and digest(document) == digest(profile_from_evidence()),
                "HISTORICAL_PROFILE_MISMATCH")
    return FluxProfile(document, simulation=simulation)


if __name__ == "__main__":
    print(json.dumps(profile_from_evidence(), indent=2))
