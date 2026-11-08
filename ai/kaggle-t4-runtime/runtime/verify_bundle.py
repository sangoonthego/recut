"""Read-only stdlib verification of the portable ReCut Kaggle handoff."""
import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath


def safe_path(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*", value):
        raise ValueError("UNSAFE_PATH")
    for part in PurePosixPath(value).parts:
        if part in (".", "..") or part.endswith(".") or re.match(r"^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)", part, re.I):
            raise ValueError("UNSAFE_PATH")
    return value


def sha(data):
    return hashlib.sha256(data).hexdigest()


def verify_bundle(bundle):
    root = Path(bundle).absolute()
    if any(path.is_symlink() or getattr(path, "is_junction", lambda: False)()
           for path in [*root.parents, root]):
        raise ValueError("BUNDLE_LINK_ESCAPE")
    if root.is_symlink() or getattr(root, "is_junction", lambda: False)() or not root.is_dir():
        raise ValueError("BUNDLE_ROOT_INVALID")
    root = root.resolve(strict=True)
    files = {}
    total = 0
    for entry in root.rglob("*"):
        if entry.is_symlink() or getattr(entry, "is_junction", lambda: False)() or not entry.resolve().is_relative_to(root):
            raise ValueError("BUNDLE_LINK_ESCAPE")
        if entry.is_dir():
            continue
        if not entry.is_file() or entry.stat().st_size > 64 * 1024 * 1024:
            raise ValueError("BUNDLE_FILE_INVALID")
        key = safe_path(entry.relative_to(root).as_posix())
        files[key] = entry.read_bytes()
        total += len(files[key])
        if len(files) > 128 or total > 128 * 1024 * 1024:
            raise ValueError("BUNDLE_LIMIT_EXCEEDED")
    def document(key):
        if key not in files:
            raise ValueError("MISSING_FILE: " + key)
        return json.loads(files[key])
    manifest = document("bundle-manifest.json")
    if manifest.get("format") != "recut-kaggle-bundle-v1":
        raise ValueError("BUNDLE_FORMAT_INVALID")
    if manifest.get("runtimeProfile") != "wan22-gguf-t4-v1":
        raise ValueError("RUNTIME_PROFILE_INVALID")
    if manifest.get("bundleRevision") != "t4-v1-r2":
        raise ValueError("BUNDLE_REVISION_INVALID")
    rights = manifest.get("rights", {})
    if rights.get("researchScenarioUseConfirmed") is not True or rights.get("scope") != "user-confirmed IMAGE MD research scenario only; no general redistribution licence":
        raise ValueError("RESEARCH_RIGHTS_PROVENANCE_MISSING")
    inventory = manifest.get("files")
    if not isinstance(inventory, dict) or set(files) != set(inventory) | {"bundle-manifest.json"}:
        raise ValueError("BUNDLE_FILE_SET_INVALID")
    for path, expected in inventory.items():
        safe_path(path)
        if len(files[path]) != expected.get("bytes") or sha(files[path]) != expected.get("sha256"):
            raise ValueError("BUNDLE_HASH_MISMATCH: " + path)
    required = {"runtime/run_inference.py", "runtime/model_resolver.py", "runtime/verify_bundle.py",
                "runtime/runtime-config.json", "runtime/requirements.txt", "kaggle/recut_p0f_t4_inference.ipynb",
                "kaggle/KAGGLE_SETUP.md", "README.md", "experiment/package-manifest.json",
                "workflow/wan22-ti2v-api.json", "workflow/node-contracts.json",
                "runtime/workflow.py", "runtime/bootstrap.py", "runtime/preflight.py", "runtime/requirements.lock"}
    if not required.issubset(files):
        raise ValueError("RUNTIME_FILES_MISSING")
    if {path for path in files if not path.startswith("experiment/")} != (required - {"experiment/package-manifest.json"} | {"bundle-manifest.json"}):
        raise ValueError("RUNTIME_FILE_SET_INVALID")
    if (manifest.get("runtimeConfigHash") != sha(files["runtime/runtime-config.json"])
            or manifest.get("readiness", {}).get("localIntegrity") != "VERIFIED"
            or manifest.get("readiness", {}).get("gpuRuntimeValidated") is not False
            or manifest.get("readiness", {}).get("videoGenerated") is not False):
        raise ValueError("BUNDLE_METADATA_INVALID")
    experiment = document("experiment/package-manifest.json")
    if experiment.get("format") != "recut-experiment-package-v1" or experiment.get("experimentId") != manifest.get("experimentId"):
        raise ValueError("EXPERIMENT_ID_MISMATCH")
    source_hash = "7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc"
    if (experiment.get("inputHashes", {}).get("source") != source_hash
            or experiment.get("context", {}).get("productId") != "golden-serum-product-v1"
            or rights.get("productId") != "golden-serum-product-v1"
            or rights.get("sourceImageSha256") != source_hash
            or sha(files.get("experiment/assets/product-source.png", b"")) != source_hash):
        raise ValueError("RESEARCH_RIGHTS_SCENARIO_MISMATCH")
    expected_paths = {"experiment/" + safe_path(path) for path in experiment["files"]}
    actual_paths = {path for path in files if path.startswith("experiment/")} - {"experiment/package-manifest.json"}
    if expected_paths != actual_paths:
        raise ValueError("EXPERIMENT_FILE_SET_INVALID")
    for path, entry in experiment["files"].items():
        data = files["experiment/" + path]
        if sha(data) != entry["sha256"] or len(data) != entry["bytes"]:
            raise ValueError("EXPERIMENT_HASH_MISMATCH: " + path)
    # All package JSON must remain portable; checksums are integrity, not cryptographic authorship.
    for path, data in files.items():
        if path.endswith(".json"):
            value = json.loads(data)
            encoded = json.dumps(value, ensure_ascii=False)
            if re.search(r'(?:^|["\s])(?:[A-Za-z]:[\\/]|file://|/(?:Users|home|tmp)/)', encoded):
                raise ValueError("ABSOLUTE_PATH_LEAK")
            if re.search(r'"(?:apiKey|api_key|access_token|password|secret)"\s*:', encoded, re.I):
                raise ValueError("CREDENTIAL_FIELD")
    config = document("experiment/workflow/inference-config.json")
    shots = document("experiment/planning/shot-manifest.json")
    prompts = document("experiment/planning/prompt-manifest.json")
    probe = next((p for p in shots["researchProbes"] if p["id"] == config["probeId"]), None)
    prompt = next((p for p in prompts["prompts"] if p["id"] == config["promptId"]), None)
    if not probe or not prompt or prompt.get("probeId") != probe["id"] or prompt["parentSceneId"] != probe["parentSceneId"]:
        raise ValueError("PROBE_PROMPT_MISMATCH")
    safe_path(config["modelInput"])
    if "experiment/" + config["modelInput"] not in files:
        raise ValueError("MODEL_IMAGE_MISSING")
    notebook = document("kaggle/recut_p0f_t4_inference.ipynb")
    if notebook.get("nbformat") != 4 or not isinstance(notebook.get("cells"), list):
        raise ValueError("NOTEBOOK_INVALID")
    return {"valid": True, "experimentId": manifest["experimentId"], "files": len(files),
            "probeId": probe["id"], "gpuRuntimeValidated": False}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--bundle", required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(verify_bundle(Path(args.bundle)), sort_keys=True))
    except (ValueError, OSError, KeyError, TypeError) as error:
        print(json.dumps({"valid": False, "error": str(error)}))
        raise SystemExit(1)
