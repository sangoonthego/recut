"""GPU-free unit and integration tests for RECUT-DESIGN-WORKER-S4 switchable Baseline/LoRA V3 runtime."""

import hashlib
import json
import math
import tempfile
import unittest
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from comfy import Comfy
from historical import EVIDENCE_FILE, EVIDENCE_SHA, PROFILE_ID as BASELINE_PROFILE_ID, pinned_json
from jobs import Worker
from profiles import (
    DEFAULT_LORA_STRENGTH,
    V3_MODELS,
    V3_PROFILE_ID,
    V3_PROFILE_PATH,
    V3_SETTINGS,
    apply_lora_strength,
    build_v3_profile_document,
    describe_profile,
    load_variant_profile,
)
from protocol import PROTOCOL, digest, iso, parse_json, sha
from runtime import resolve_cli_profile, verify_cuda_runtime, verify_models
from workflow import LORA_LAYOUT, FluxProfile, validate_graph, validate_lora_strength


def png(width=32, height=32):
    with BytesIO() as stream:
        Image.new("RGB", (width, height), "teal").save(stream, "PNG")
        return stream.getvalue()


def v3_node_definitions():
    """Extend captured S2.3 ComfyUI d01a9478 schemas with pinned LoraLoaderModelOnly & V3 model enums."""
    report = pinned_json(EVIDENCE_FILE, EVIDENCE_SHA)
    defs = deepcopy(report["required_node_schemas"])
    defs.pop("ConditioningZeroOut", None)
    defs["UNETLoader"]["input"]["required"]["unet_name"] = [[
        "flux3-image-klein-int8-convrot.safetensors",
        "flux3-image-klein-base-bf16.safetensors",
    ]]
    defs["LoraLoaderModelOnly"] = {
        "input": {
            "required": {
                "model": ["MODEL"],
                "lora_name": [["recut_serum_lora_v3_bf16.safetensors"]],
                "strength_model": ["FLOAT", {"default": 1.0, "min": -100.0, "max": 100.0, "step": 0.01}],
            }
        },
        "output": ["MODEL"],
    }
    return defs


class S4VariantAndStrengthCases(unittest.TestCase):
    def test_variant_selector_loads_baseline_and_v3_with_distinct_digests(self):
        baseline = load_variant_profile("baseline")
        v3 = load_variant_profile("v3")
        self.assertEqual(baseline.capabilities["id"], BASELINE_PROFILE_ID)
        self.assertEqual(baseline.capabilities["modelDigest"],
                         "00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c")
        self.assertEqual(baseline.capabilities["workflowDigest"],
                         "b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42")
        self.assertIsNone(baseline.lora_info)

        self.assertEqual(v3.capabilities["id"], V3_PROFILE_ID)
        self.assertEqual(v3.document["graphLayout"], LORA_LAYOUT)
        self.assertEqual(v3.settings, V3_SETTINGS)
        self.assertEqual(v3.models, V3_MODELS)
        self.assertNotEqual(v3.capabilities["modelDigest"], baseline.capabilities["modelDigest"])
        self.assertNotEqual(v3.capabilities["workflowDigest"], baseline.capabilities["workflowDigest"])
        self.assertEqual(v3.lora_info["filename"], "recut_serum_lora_v3_bf16.safetensors")
        self.assertEqual(v3.lora_info["sha256"],
                         "214049f44569cca80c50a722f09f8998571b1129409d544bf2f242d7c9be82d8")
        self.assertEqual(v3.lora_info["strengthModel"], DEFAULT_LORA_STRENGTH)

    def test_pinned_v3_manifest_matches_deterministic_builder(self):
        on_disk = parse_json(V3_PROFILE_PATH.read_bytes())
        built = build_v3_profile_document(DEFAULT_LORA_STRENGTH)
        self.assertEqual(digest(on_disk), digest(built))

    def test_invalid_variants_fail_explicitly(self):
        for bad in ("", "v2", "V3", "lora", None, 42):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "WORKFLOW_VARIANT_INVALID"):
                load_variant_profile(bad)

    def test_lora_strength_boundaries_and_unique_workflow_digests(self):
        digests = {}
        for valid in (0.0, 0.25, 0.75, 1.0, 1.5, 2.0):
            with self.subTest(strength=valid):
                profile = load_variant_profile("v3", lora_strength=valid)
                self.assertEqual(profile.lora_info["strengthModel"], valid)
                for tpl in profile.templates.values():
                    self.assertEqual(tpl["graph"]["14"]["inputs"]["strength_model"], valid)
                digests[valid] = profile.capabilities["workflowDigest"]
        self.assertEqual(len(set(digests.values())), len(digests))

        for invalid in (-0.01, -1.0, 2.01, 10.0, math.nan, math.inf, -math.inf, True, False, "1.0", None):
            with self.subTest(invalid=invalid), self.assertRaisesRegex(ValueError, "WORKFLOW_LORA_STRENGTH_INVALID"):
                validate_lora_strength(invalid)
        with self.assertRaisesRegex(ValueError, "WORKFLOW_LORA_STRENGTH_INVALID"):
            load_variant_profile("v3", lora_strength=2.5)
        with self.assertRaisesRegex(ValueError, "WORKFLOW_LORA_STRENGTH_INVALID"):
            load_variant_profile("baseline", lora_strength=-0.1)


class S4GraphAndValidationCases(unittest.TestCase):
    def setUp(self):
        self.definitions = v3_node_definitions()
        self.profile = load_variant_profile("v3", lora_strength=0.85)

    def _request(self, count=2):
        caps = self.profile.capabilities
        return {
            "profileId": caps["id"],
            "modelDigest": caps["modelDigest"],
            "workflowDigest": caps["workflowDigest"],
            "prompt": "Minimalist glass serum dropper bottle on warm travertine stone.",
            "references": [{"slot": i} for i in range(1, count + 1)],
            "inference": {"width": 1024, "height": 1024, "seed": 101, **self.profile.settings},
        }

    def test_v3_compiles_one_and_two_reference_graphs_with_lora_loader(self):
        for count in (1, 2):
            with self.subTest(count=count):
                req = self._request(count)
                names = ["ref_front.png", "ref_angle.png"][:count]
                graph, output = self.profile.compile(req, names, f"recut_s4_{count}", self.definitions)
                self.assertEqual(output, "12")
                self.assertEqual(graph["1"]["inputs"]["unet_name"], "flux3-image-klein-base-bf16.safetensors")
                self.assertEqual(graph["14"]["class_type"], "LoraLoaderModelOnly")
                self.assertEqual(graph["14"]["inputs"], {
                    "model": ["1", 0],
                    "lora_name": "recut_serum_lora_v3_bf16.safetensors",
                    "strength_model": 0.85,
                })
                self.assertEqual(graph["9"]["inputs"]["model"], ["14", 0])
                self.assertEqual(graph["9"]["inputs"]["steps"], 28)
                self.assertEqual(graph["9"]["inputs"]["cfg"], 4.0)
                self.assertEqual(graph["9"]["inputs"]["sampler_name"], "euler")
                self.assertEqual(graph["9"]["inputs"]["scheduler"], "simple")
                self.assertEqual(graph["4"]["inputs"]["text"], req["prompt"])
                self.assertEqual(graph["6"]["class_type"], "CLIPTextEncode")
                self.assertEqual(graph["6"]["inputs"]["text"], "")
                self.assertEqual(graph["7"]["inputs"]["positive"], ["4", 0])
                self.assertEqual(graph["7"]["inputs"]["negative"], ["6", 0])
                self.assertEqual(graph["7"]["inputs"]["images.image0"], ["5", 0])
                if count == 2:
                    self.assertEqual(graph["7"]["inputs"]["images.image1"], ["13", 0])
                else:
                    self.assertNotIn("13", graph)
                    self.assertNotIn("images.image1", graph["7"]["inputs"])

    def test_rejects_broken_lora_wiring_and_missing_adapter_pin(self):
        doc = build_v3_profile_document(1.0)
        # Bypassing LoraLoaderModelOnly into KSampler must fail
        bypassed = deepcopy(doc)
        bypassed["templates"]["1"]["graph"]["9"]["inputs"]["model"] = ["1", 0]
        bypassed["capabilities"]["workflowDigest"] = digest(bypassed["templates"])
        with self.assertRaisesRegex(ValueError, "WORKFLOW_OUTPUT_INVALID|WORKFLOW_LORA_PATH_INVALID"):
            FluxProfile(bypassed, simulation=False)

        # Wrong adapter filename in LoraLoaderModelOnly must fail
        wrong_lora = deepcopy(doc)
        wrong_lora["templates"]["1"]["graph"]["14"]["inputs"]["lora_name"] = "other.safetensors"
        wrong_lora["capabilities"]["workflowDigest"] = digest(wrong_lora["templates"])
        with self.assertRaisesRegex(ValueError, "WORKFLOW_LORA_PATH_INVALID"):
            FluxProfile(wrong_lora, simulation=False)

        # Mismatched strengths between 1-ref and 2-ref templates must fail
        mismatch = deepcopy(doc)
        mismatch["templates"]["2"]["graph"]["14"]["inputs"]["strength_model"] = 0.5
        mismatch["capabilities"]["workflowDigest"] = digest(mismatch["templates"])
        with self.assertRaisesRegex(ValueError, "WORKFLOW_LORA_STRENGTH_INVALID"):
            FluxProfile(mismatch, simulation=False)

        # Missing lora model pin must fail
        missing_pin = deepcopy(doc)
        del missing_pin["models"]["lora"]
        missing_pin["capabilities"]["modelDigest"] = digest(missing_pin["models"])
        with self.assertRaisesRegex(ValueError, "WORKFLOW_MODEL_PINS"):
            FluxProfile(missing_pin, simulation=False)

        # Wrong inference defaults (e.g. baseline steps=16 on V3) must fail
        bad_req = self._request(1)
        bad_req["inference"]["steps"] = 16
        with self.assertRaisesRegex(ValueError, "WORKFLOW_INFERENCE_UNSUPPORTED"):
            self.profile.verify_request(bad_req)

    def test_verify_models_checks_all_four_v3_files_and_rejects_corruption(self):
        doc = build_v3_profile_document(1.0)
        with tempfile.TemporaryDirectory(prefix="recut-s4-models-") as tmp:
            models_root = Path(tmp) / "models"
            cache_root = Path(tmp) / "cache"
            for role, pin in doc["models"].items():
                payload = f"synthetic-{role}-payload".encode("utf-8")
                pin["sizeBytes"] = len(payload)
                pin["sha256"] = hashlib.sha256(payload).hexdigest()
                cache_file = cache_root / pin["path"]
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_bytes(payload)
            doc["capabilities"]["modelDigest"] = digest(doc["models"])
            profile = FluxProfile(doc, simulation=False)

            verify_models(profile, models_root, cache=cache_root)
            for pin in doc["models"].values():
                self.assertTrue((models_root / pin["path"]).is_file())

            # Corrupt the LoRA file bytes while keeping size identical -> must fail hash check
            lora_dst = models_root / doc["models"]["lora"]["path"]
            corrupted = bytearray(lora_dst.read_bytes())
            corrupted[0] ^= 0xFF
            lora_dst.write_bytes(bytes(corrupted))
            with self.assertRaisesRegex(ValueError, "DESIGN_MODEL_HASH"):
                verify_models(profile, models_root)

            # Truncate LoRA file -> must fail size check
            lora_dst.write_bytes(b"short")
            with self.assertRaisesRegex(ValueError, "DESIGN_MODEL_SIZE"):
                verify_models(profile, models_root)


class S4RuntimeAndWorkerIntegrationCases(unittest.TestCase):
    def test_cli_profile_resolution_and_active_config_summary(self):
        v3_args = SimpleNamespace(profile=None, variant="v3", lora_strength=1.25)
        profile = resolve_cli_profile(v3_args, simulation=False)
        summary = describe_profile(profile, variant="v3")
        self.assertEqual(summary["variant"], "v3")
        self.assertEqual(summary["profileId"], V3_PROFILE_ID)
        self.assertEqual(summary["loraFilename"], "recut_serum_lora_v3_bf16.safetensors")
        self.assertEqual(summary["loraSha256"], V3_MODELS["lora"]["sha256"])
        self.assertEqual(summary["loraStrength"], 1.25)

        base_args = SimpleNamespace(profile=None, variant="baseline", lora_strength=1.0)
        base_profile = resolve_cli_profile(base_args, simulation=False)
        base_summary = describe_profile(base_profile, variant="baseline")
        self.assertEqual(base_summary["variant"], "baseline")
        self.assertEqual(base_summary["profileId"], BASELINE_PROFILE_ID)
        self.assertIsNone(base_summary["loraFilename"])
        self.assertIsNone(base_summary["loraStrength"])

        # Both --profile and --variant specified -> must fail explicitly
        both = SimpleNamespace(profile=str(V3_PROFILE_PATH), variant="v3", lora_strength=1.0)
        with self.assertRaisesRegex(ValueError, "WORKFLOW_VARIANT_INVALID"):
            resolve_cli_profile(both, simulation=False)

        # --variant in mock mode -> must fail explicitly
        with self.assertRaisesRegex(ValueError, "WORKFLOW_PROFILE_EVIDENCE"):
            resolve_cli_profile(v3_args, simulation=True)

    def test_verify_cuda_runtime_accepts_l4_and_t4_and_rejects_no_gpu(self):
        with patch("runtime.subprocess.check_output",
                   return_value=b'{"python":"3.13.18","torch":"2.14.1+cu130","cuda":"13.0","gpu":"NVIDIA L4","bf16":true}'):
            info = verify_cuda_runtime({})
            self.assertEqual(info["gpu"], "NVIDIA L4")
            self.assertTrue(info["bf16"])
        with patch("runtime.subprocess.check_output",
                   return_value=b'{"python":"3.13.18","torch":"2.14.1+cu130","cuda":"13.0","gpu":null,"bf16":false}'):
            with self.assertRaisesRegex(ValueError, "DESIGN_TORCH_CUDA_UNAVAILABLE"):
                verify_cuda_runtime({})

    def test_worker_executes_v3_lora_job_and_publishes_verified_output(self):
        profile = load_variant_profile("v3", lora_strength=0.9)
        definitions = v3_node_definitions()

        class FakeV3Comfy:
            def __init__(self):
                self.submitted_graph = None
                self.remote_id = None

            def send(self, method, path, **options):
                if path == "/upload/image":
                    import re
                    name = re.search(rb'filename="([^"]+)"', options["data"]).group(1).decode("ascii")
                    return 200, {"Content-Type": "application/json"}, json.dumps(
                        {"name": name, "subfolder": "", "type": "input"}).encode()
                if path == "/prompt":
                    body = parse_json(options["data"])
                    self.submitted_graph = body["prompt"]
                    self.remote_id = body["prompt_id"]
                    return 200, {"Content-Type": "application/json"}, json.dumps({"prompt_id": self.remote_id}).encode()
                if path.startswith("/history/"):
                    prefix = self.submitted_graph["12"]["inputs"]["filename_prefix"]
                    return 200, {"Content-Type": "application/json"}, json.dumps({
                        self.remote_id: {
                            "status": {"completed": True, "status_str": "success"},
                            "outputs": {"12": {"images": [{"filename": prefix + "_00001_.png",
                                                           "type": "output", "subfolder": ""}]}},
                        }
                    }).encode()
                if path.startswith("/view?"):
                    return 200, {"Content-Type": "image/png"}, png(1024, 1024)
                raise AssertionError(path)

        transport = FakeV3Comfy()
        now = 1800000000
        with tempfile.TemporaryDirectory(prefix="recut-s4-worker-") as tmp:
            worker = Worker(Path(tmp) / "v3.sqlite", profile, Comfy(transport), definitions, clock=lambda: now)
            try:
                caps = worker.capabilities()
                self.assertEqual(caps["profiles"][0]["id"], V3_PROFILE_ID)
                self.assertEqual(caps["profiles"][0]["workflowDigest"], profile.capabilities["workflowDigest"])
                ref_bytes = png(64, 64)
                _, staged = worker.stage("attempt_v3_1", 1, sha(ref_bytes), "image/png", ref_bytes)
                p = profile.capabilities
                request = {
                    "protocol": PROTOCOL,
                    "attemptId": "attempt_v3_1",
                    "generationId": "gen_v3_test",
                    "slotId": "hero",
                    "effectiveRole": "hero",
                    "specDigest": "b" * 64,
                    "expectedWorkerEpoch": worker.epoch,
                    "profileId": p["id"],
                    "modelDigest": p["modelDigest"],
                    "workflowDigest": p["workflowDigest"],
                    "prompt": "Glass vitamin C serum bottle in sunlit studio composition.",
                    "references": [staged["staged"]],
                    "inference": {"width": 1024, "height": 1024, "seed": 42, **profile.settings},
                    "deadlineAt": iso(now + 60),
                }
                request["requestDigest"] = digest(request)
                worker.submit("attempt_v3_1", request)
                worker.work_once()
                worker.work_once()
                status = worker.status("attempt_v3_1")
                self.assertEqual(status["state"], "SUCCEEDED")
                self.assertIsNotNone(transport.submitted_graph)
                self.assertEqual(transport.submitted_graph["14"]["class_type"], "LoraLoaderModelOnly")
                self.assertEqual(transport.submitted_graph["14"]["inputs"]["strength_model"], 0.9)
                self.assertEqual(transport.submitted_graph["9"]["inputs"]["model"], ["14", 0])
                meta, image_bytes = worker.output("attempt_v3_1", status["output"]["id"])
                self.assertEqual(meta["width"], 1024)
                self.assertEqual(sha(image_bytes), meta["sha256"])
            finally:
                worker.close()


if __name__ == "__main__":
    unittest.main()
