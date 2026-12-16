"""GPU-free tests for the pinned release, durable Worker and standalone HTTP client."""

import json
import re
import tempfile
import time
import unittest
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from threading import Event, Thread
from types import SimpleNamespace
from unittest.mock import patch

from PIL import Image

from client import Client
from comfy import Comfy
from historical import EVIDENCE_FILE, EVIDENCE_SHA, HERO_FILE, HERO_SHA, PROFILE_ID, load_profile, pinned_json
from http_api import Listener
from jobs import Worker
from protocol import PROTOCOL, Fault, HttpTransport, decoded_size, digest, iso, parse_json, sha, unsigned, validate
from runtime import MockEngine, model_location, verify_historical_runtime
from workflow import FluxProfile, validate_graph

ROOT = Path(__file__).resolve().parents[2]
TOKEN = "fake-design-worker-test-token"


def png(width=32, height=32):
    with BytesIO() as stream:
        Image.new("RGB", (width, height), "green").save(stream, "PNG")
        return stream.getvalue()


def config():
    document = parse_json(Path(__file__).with_name("mock-profile.json").read_bytes())
    document["capabilities"]["sizes"] = [{"width": 32, "height": 32}]
    return document


class FakeComfyTransport:
    def __init__(self):
        self.calls = []
        self.graph = None
        self.lost_ack = False
        self.corrupt_image = False

    def send(self, method, path, **options):
        self.calls.append((method, path))
        if path == "/upload/image":
            filename = re.search(rb'filename="([^"]+)"', options["data"]).group(1).decode("ascii")
            result = {"name": filename, "subfolder": "", "type": "input"}
        elif path == "/prompt":
            request = parse_json(options["data"])
            self.graph = request["prompt"]
            self.remote_id = request["prompt_id"]
            if self.lost_ack:
                raise TimeoutError("test lost acknowledgement")
            result = {"prompt_id": self.remote_id}
        elif path.startswith("/history/"):
            prefix = self.graph["21"]["inputs"]["filename_prefix"]
            result = {self.remote_id: {"status": {"completed": True, "status_str": "success"},
                       "outputs": {"21": {"images": [{"filename": prefix + "_00001_.png",
                                                       "type": "output", "subfolder": ""}]}}}}
        elif path.startswith("/view?"):
            return 200, {"Content-Type": "image/png"}, png(17) if self.corrupt_image else png()
        else:
            raise AssertionError(path)
        return 200, {"Content-Type": "application/json"}, json.dumps(result).encode()


class HistoricalProfileCases(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path = Path(__file__).with_name("flux3-int8-convrot-profile.json")
        cls.profile = load_profile(cls.path, simulation=False)
        cls.report = pinned_json(EVIDENCE_FILE, EVIDENCE_SHA)
        cls.definitions = cls.report["required_node_schemas"]

    def request(self, count=2):
        profile = self.profile.capabilities
        return {"profileId": profile["id"], "modelDigest": profile["modelDigest"],
                "workflowDigest": profile["workflowDigest"], "prompt": "A cobalt jar on polished stone.",
                "references": [{"slot": i} for i in range(1, count + 1)],
                "inference": {"width": 1024, "height": 1024, "seed": 728, **self.profile.settings}}

    def test_evidence_graph_and_exact_model_pins(self):
        graph = pinned_json(HERO_FILE, HERO_SHA)
        self.assertEqual(graph, self.report["historical_graph"])
        validate_graph(graph, "12", self.definitions)
        self.assertEqual(len(self.definitions), 11)
        self.assertEqual(self.profile.capabilities["id"], PROFILE_ID)
        self.assertEqual(self.profile.document["source"]["modelRevision"], "09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51")
        self.assertEqual(self.profile.document["comfyRevision"], "d01a94788a03b30ee1772a764e438686dcdc0408")
        self.assertEqual(self.profile.document["baselineHeroSeed"], 42)
        self.assertEqual(self.profile.document["source"]["gpuInference"], "NOT_RUN")
        self.assertEqual(self.profile.document["source"]["workerProtocolLive"], "NOT_RUN")
        self.assertEqual(self.profile.settings, {"steps": 16, "guidance": 1, "sampler": "euler", "scheduler": "simple"})
        self.assertEqual({role: (pin["path"], pin["sizeBytes"], pin["sha256"])
                          for role, pin in self.profile.models.items()}, {
            "diffusion": ("diffusion_models/flux3-image-klein-int8-convrot.safetensors", 5827874779,
                          "847d8933548afd93df4af2cac2498e70891bf28d9dae06d695f536992e168fe2"),
            "text_encoder": ("text_encoders/qwen3vl_4b_int8_convrot.safetensors", 4858559240,
                             "32de113cbf8282b02cbff0794b637b9d6676da09314a1db5a30bcea9bf4ee01c"),
            "vae": ("vae/flux2-vae.safetensors", 336211292,
                    "868fe7b343cc8f3a19dbcfcafbc3d5f888802be3f89bd81b65b3621a066ce8f3"),
        })
        self.assertEqual(self.profile.capabilities["modelDigest"], digest(self.profile.models))
        self.assertEqual(self.profile.capabilities["workflowDigest"], digest(self.profile.templates))
        self.assertNotEqual(self.profile.capabilities["workflowDigest"], HERO_SHA)

    def test_compiles_one_and_two_distinct_jobs_against_captured_schemas(self):
        for count in (1, 2):
            with self.subTest(count=count):
                template = self.profile.templates[str(count)]["graph"]
                self.assertEqual(template["4"]["inputs"]["text"], "")
                self.assertEqual(template["5"]["inputs"]["image"], "staged_reference_1.png")
                request = self.request(count)
                filenames = ["front_stage.jpg", "detail_stage.png"][:count]
                prefix = f"recut_attempt_{count}"
                graph, output = self.profile.compile(request, filenames, prefix, self.definitions)
                self.assertEqual(output, "12")
                self.assertEqual(graph[output]["inputs"]["filename_prefix"], prefix)
                self.assertEqual(graph["4"]["inputs"]["text"], request["prompt"])
                self.assertEqual(graph["5"]["inputs"]["image"], filenames[0])
                links = {"images.image0": ["5", 0]}
                if count == 2:
                    self.assertEqual(graph["13"]["inputs"]["image"], filenames[1])
                    links["images.image1"] = ["13", 0]
                else:
                    self.assertNotIn("13", graph)
                conditioning = graph["7"]["inputs"]
                self.assertEqual({key: value for key, value in conditioning.items() if key.startswith("images.")}, links)
                self.assertEqual((conditioning["resolution"], conditioning["resolution.megapixels"]), ("resize", 0.5))
                self.assertEqual(graph["8"]["inputs"], {"width": 1024, "height": 1024, "batch_size": 1})
                sampler = graph["9"]["inputs"]
                self.assertEqual((sampler["seed"], sampler["steps"], sampler["cfg"], sampler["sampler_name"],
                                  sampler["scheduler"], sampler["denoise"]), (728, 16, 1, "euler", "simple", 1))
                self.assertEqual(graph["10"]["inputs"]["vae"], conditioning["vae"])

    def test_rejects_wrong_profile_limits_and_reference_slots(self):
        for field in ("profileId", "modelDigest", "workflowDigest"):
            request = {**self.request(), field: "0" * 64}
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "WORKFLOW_PROFILE_MISMATCH"):
                self.profile.verify_request(request)
        for count in (0, 3):
            with self.subTest(count=count), self.assertRaisesRegex(ValueError, "WORKFLOW_PROFILE_LIMITS"):
                self.profile.verify_request(self.request(count))
        request = self.request()
        request["references"].reverse()
        with self.assertRaisesRegex(ValueError, "WORKFLOW_REFERENCE_ORDER"):
            self.profile.verify_request(request)
        request = self.request()
        request["inference"]["width"] = 768
        with self.assertRaisesRegex(ValueError, "WORKFLOW_INFERENCE_UNSUPPORTED"):
            self.profile.verify_request(request)
        for filenames in (["one.png"], ["one.png", "one.png"], ["one.png", "../two.png"]):
            with self.subTest(filenames=filenames), self.assertRaisesRegex(ValueError, "WORKFLOW_FILENAME_INVALID"):
                self.profile.compile(self.request(), filenames, "image_job", self.definitions)

    def test_rejects_invalid_v3_sockets_and_runtime_nodes(self):
        graph, output = self.profile.compile(self.request(), ["a.png", "b.png"], "image_job", self.definitions)
        for field, value, error in (
                ("resolution", "unknown", "WORKFLOW_DYNAMICCOMBO_OPTION"),
                ("resolution.megapixels", None, "WORKFLOW_SOCKET_INVALID"),
                ("resolution.megapixels", 28, "WORKFLOW_NODE_RANGE"),
                ("images.image1", None, "WORKFLOW_AUTOGROW_COUNT"),
                ("images.image1", ["5", 1], "WORKFLOW_LINK_TYPE"),
                ("vae", ["5", 0], "WORKFLOW_LINK_TYPE")):
            with self.subTest(field=field, value=value):
                changed = deepcopy(graph)
                inputs = changed["7"]["inputs"]
                if field == "images.image1" and value is None:
                    inputs["images.image2"] = inputs.pop(field)
                elif value is None:
                    del inputs[field]
                else:
                    inputs[field] = value
                with self.assertRaisesRegex(ValueError, error):
                    validate_graph(changed, output, self.definitions)
        definitions = deepcopy(self.definitions)
        definitions["ReferenceMultiLatent"]["input"]["optional"]["images"][1]["template"]["max"] = 1
        with self.assertRaisesRegex(ValueError, "WORKFLOW_AUTOGROW_COUNT"):
            validate_graph(graph, output, definitions)
        definitions.pop("ReferenceMultiLatent")
        with self.assertRaisesRegex(ValueError, "WORKFLOW_NODE_UNAVAILABLE"):
            validate_graph(graph, output, definitions)

    def test_manifest_cannot_repin_source_or_run_as_mock(self):
        with self.assertRaisesRegex(ValueError, "HISTORICAL_PROFILE_MISMATCH"):
            load_profile(self.path, simulation=True)
        document = deepcopy(self.profile.document)
        document["templates"]["2"]["graph"]["7"]["inputs"]["images.image0"] = ["13", 0]
        document["capabilities"]["workflowDigest"] = digest(document["templates"])
        with self.assertRaisesRegex(ValueError, "WORKFLOW_REFERENCE_ORDER"):
            FluxProfile(document, simulation=False)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "altered.json"
            path.write_text(json.dumps(document), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "HISTORICAL_PROFILE_MISMATCH"):
                load_profile(path, simulation=False)

    def test_configures_verified_model_root_and_rejects_runtime_mismatch_without_gpu(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            models, arguments = model_location(SimpleNamespace(model_root=root / "models"),
                                               self.profile, root, root / "scratch")
            self.assertEqual(arguments, ["--base-directory", str(root / "scratch"), "--models-directory", str(models)])
            (root / "extra_model_paths.yaml").touch()
            with self.assertRaisesRegex(ValueError, "DESIGN_COMFY_MODEL_PATH_CONFLICT"):
                model_location(SimpleNamespace(model_root=models), self.profile, root, root / "scratch")
        with patch("runtime.sys.version_info", (3, 13, 17)), patch("runtime.subprocess.check_output") as probe:
            with self.assertRaisesRegex(ValueError, "DESIGN_PYTHON_REVISION_MISMATCH"):
                verify_historical_runtime(self.profile, {})
            probe.assert_not_called()
        with patch("runtime.sys.version_info", (3, 13, 18)), patch("runtime.subprocess.check_output",
                return_value=b'["2.14.1+cu130","13.0","Tesla T4"]') as probe:
            verify_historical_runtime(self.profile, {"CUDA_VISIBLE_DEVICES": "0"})
            probe.assert_called_once()
            probe.return_value = b'["2.14.1+cu130","13.0",null]'
            with self.assertRaisesRegex(ValueError, "DESIGN_TORCH_CUDA_GPU_MISMATCH"):
                verify_historical_runtime(self.profile, {})


class WorkerCases(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="recut-design-worker-test-")
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "receipts.sqlite"
        self.profile = FluxProfile(config(), simulation=True)
        self.transport = FakeComfyTransport()
        self.now = 1800000000
        self.worker = self.open_worker()
        self.addCleanup(lambda: self.worker.close())

    def open_worker(self):
        return Worker(self.path, self.profile, Comfy(self.transport), clock=lambda: self.now)

    def request(self, attempt="attempt_test"):
        data = png()
        _, receipt = self.worker.stage(attempt, 1, sha(data), "image/png", data)
        p = self.profile.capabilities
        request = {"protocol": PROTOCOL, "attemptId": attempt, "generationId": "fixture", "slotId": "hero",
                   "effectiveRole": "hero", "specDigest": "a" * 64, "expectedWorkerEpoch": self.worker.epoch,
                   "profileId": p["id"], "modelDigest": p["modelDigest"], "workflowDigest": p["workflowDigest"],
                   "prompt": "A single bottle on stone.", "references": [receipt["staged"]],
                   "inference": {"width": 32, "height": 32, "seed": 23, **self.profile.settings},
                   "deadlineAt": iso(self.now + 60)}
        return {**request, "requestDigest": digest(request)}

    def test_pinned_contract_digest_and_fixture_reference_bytes(self):
        fixture = parse_json((ROOT / "contracts/fixtures/design-generation-v1.json").read_bytes())
        for row in fixture["valid"]:
            if row["scope"] == "worker":
                validate(row["schema"], row["value"])
            if row["caseId"] == "WORKER-SUBMIT":
                self.assertEqual(unsigned(row["value"], "requestDigest"), row["value"]["requestDigest"])
        products = parse_json((ROOT / "ai/src/design-generation/good-molecules-fixture.json").read_bytes())
        for reference in products["references"]:
            content = (ROOT / reference["path"]).read_bytes()
            self.assertEqual(len(content), reference["sizeBytes"])
            self.assertEqual(sha(content), reference["derivativeSha256"])
            self.assertTrue(all(decoded_size(content, reference["mime"])))

    def test_validates_graph_profile_and_binds_order_seed_and_sampling(self):
        request = self.request()
        graph, output = self.profile.compile(request, ["a.jpg"], "image_job")
        self.assertEqual(graph["10"]["inputs"]["image"], "a.jpg")
        self.assertEqual(graph["6"]["inputs"]["noise_seed"], 23)
        self.assertEqual(graph["8"]["inputs"], {"width": 32, "height": 32, "steps": 4})
        self.assertEqual(graph[output]["inputs"]["filename_prefix"], "image_job")
        _, second = self.worker.stage("attempt_test", 2, sha(png(31)), "image/png", png(31))
        request["references"].append(second["staged"])
        two, _ = self.profile.compile(request, ["a.jpg", "b.png"], "image_job")
        self.assertEqual(two["14"]["inputs"]["image"], "b.png")
        self.assertEqual(two["16"]["inputs"]["conditioning"], ["12", 0])
        output_types = {"UNETLoader": "MODEL", "CLIPLoader": "CLIP", "VAELoader": "VAE",
                        "CLIPTextEncode": "CONDITIONING", "ConditioningZeroOut": "CONDITIONING",
                        "RandomNoise": "NOISE", "KSamplerSelect": "SAMPLER", "Flux2Scheduler": "SIGMAS",
                        "EmptyFlux2LatentImage": "LATENT", "LoadImage": "IMAGE", "VAEEncode": "LATENT",
                        "ReferenceLatent": "CONDITIONING", "CFGGuider": "GUIDER", "SamplerCustomAdvanced": "LATENT",
                        "VAEDecode": "IMAGE"}
        definitions = {}
        for node in two.values():
            kind = node["class_type"]
            sockets = {}
            for key, value in node["inputs"].items():
                if kind == "LoadImage":
                    socket = ["stale-cached-filename.jpg"]
                elif isinstance(value, list):
                    socket = output_types[two[value[0]]["class_type"]]
                else:
                    socket = {int: "INT", float: "FLOAT", str: "STRING"}[type(value)]
                sockets[key] = [socket]
            definitions[kind] = {"input": {"required": sockets}, "output": [output_types.get(kind)]}
        validate_graph(two, output, definitions)
        definitions["ReferenceLatent"]["input"]["required"]["latent"] = ["IMAGE"]
        with self.assertRaisesRegex(ValueError, "WORKFLOW_LINK_TYPE"):
            validate_graph(two, output, definitions)
        with self.assertRaisesRegex(ValueError, "WORKFLOW_NODE_UNAVAILABLE"):
            self.profile.compile(request, ["a.jpg", "b.png"], "image_job", {})
        changed = config()
        changed["templates"]["1"]["graph"]["8"]["inputs"]["steps"] = 5
        with self.assertRaisesRegex(ValueError, "PROFILE_DIGEST"):
            FluxProfile(changed, simulation=True)
        with self.assertRaisesRegex(ValueError, "PROFILE_EVIDENCE"):
            FluxProfile(config(), simulation=False)

    def test_stage_digest_epoch_capacity_and_queued_cancellation(self):
        request = self.request()
        with self.assertRaisesRegex(Fault, "INTEGRITY_FAILED"):
            self.worker.stage("unowned", 1, "a" * 64, "image/png", png())
        with self.assertRaisesRegex(Fault, "EPOCH_MISMATCH"):
            self.worker.match_epoch("other")
        with self.assertRaisesRegex(Fault, "WORKER_LIMIT"):
            self.worker.stage("unowned", 1, sha(b"x"), "image/png", b"\0" * 2097153)
        created, stage = self.worker.stage("attempt_test", 1, sha(png()), "image/png", png())
        self.assertFalse(created)
        self.assertEqual(stage["staged"], request["references"][0])
        self.worker.submit("attempt_test", request)
        self.assertEqual(self.worker.cancel("attempt_test")["state"], "CANCELLED")
        self.assertEqual(self.worker.cancel("attempt_test")["state"], "CANCELLED")
        self.worker.work_once()
        self.assertFalse(self.transport.calls)

    def test_duplicate_receipts_conflicts_and_restart_after_lost_ack(self):
        self.transport.lost_ack = True
        request = self.request()
        receipt = self.worker.submit("attempt_test", request)
        self.assertEqual(self.worker.submit("attempt_test", request), receipt)
        self.assertEqual(timestamp_difference(receipt), 86400)
        changed = {**request, "prompt": "different"}
        changed["requestDigest"] = unsigned(changed, "requestDigest")
        with self.assertRaisesRegex(Fault, "WORKER_CONFLICT"):
            self.worker.submit("attempt_test", changed)
        with self.assertRaisesRegex(Fault, "INTEGRITY_FAILED"):
            self.worker.submit("attempt_test", {**request, "requestDigest": "a" * 64})
        self.worker.work_once()
        with self.assertRaisesRegex(Fault, "NOT_CANCELLABLE"):
            self.worker.cancel("attempt_test")
        self.worker.close()
        self.worker = self.open_worker()
        self.assertEqual(self.worker.epoch, receipt["workerEpoch"])
        self.worker.work_once()
        status = self.worker.status("attempt_test")
        self.assertEqual(status["state"], "SUCCEEDED")
        self.assertEqual(status["receipt"], receipt)
        self.assertEqual(self.transport.calls.count(("POST", "/prompt")), 1)
        meta, data = self.worker.output("attempt_test", status["output"]["id"])
        self.assertEqual(sha(data), meta["sha256"])
        self.now += 7201
        with self.assertRaisesRegex(Fault, "WORKER_NOT_FOUND"):
            self.worker.output("attempt_test", meta["id"])
        self.assertEqual(self.worker.status("attempt_test")["receipt"], receipt)

    def test_expired_ambiguous_attempt_never_resubmits(self):
        request = self.request()
        original = self.worker.submit("attempt_test", request)
        self.worker.work_once()
        self.now += 61
        self.worker.work_once()
        failed = self.worker.status("attempt_test")
        self.assertEqual(failed["error"], {"code": "WORKER_OUTCOME_UNKNOWN", "retryable": False})
        self.assertEqual(self.worker.submit("attempt_test", request), original)
        self.worker.work_once()
        self.assertEqual(self.transport.calls.count(("POST", "/prompt")), 1)

    def test_corrupted_output_is_not_published(self):
        self.transport.corrupt_image = True
        self.worker.submit("attempt_test", self.request())
        self.worker.work_once()
        self.worker.work_once()
        result = self.worker.status("attempt_test")
        self.assertEqual(result["error"]["code"], "WORKER_INTEGRITY_FAILED")
        self.assertNotIn("output", result)


def timestamp_difference(receipt):
    from protocol import timestamp
    return timestamp(receipt["receiptExpiresAt"]) - timestamp(receipt["acceptedAt"])


class HttpCases(unittest.TestCase):
    def test_http_worker_and_standalone_client_round_trip(self):
        profile = FluxProfile(config(), simulation=True)
        with tempfile.TemporaryDirectory(prefix="recut-design-http-test-") as directory:
            worker = Worker(Path(directory) / "transport.sqlite", profile, MockEngine())
            listener = Listener(0, worker, TOKEN)
            server = Thread(target=listener.serve_forever)
            server.start()
            address = f"http://127.0.0.1:{listener.server_port}"
            client = Client(HttpTransport(address), TOKEN)
            stopped = Event()

            def tick():
                while not stopped.wait(0.01):
                    worker.work_once()

            executor = Thread(target=tick)
            executor.start()
            try:
                with self.assertRaisesRegex(Fault, "AUTH_REQUIRED"):
                    Client(HttpTransport(address), TOKEN + "-wrong").capabilities()
                data = png()
                caps = client.capabilities()["profiles"][0]
                prompt = "One bottle in filtered daylight."
                spec = {"generationId": "fixture", "slotId": "hero", "requestedRole": "hero",
                        "effectiveRole": "hero", "modelProfileId": caps["id"], "workflowDigest": caps["workflowDigest"],
                        "modelDigest": caps["modelDigest"], "bindings": [{"slot": 1, "mediaId": "front",
                        "derivativeAssetId": "front_png", "sha256": sha(data), "role": "FRONT"}],
                        "inference": {"width": 32, "height": 32, "seed": 77, **profile.settings},
                        "prompt": {"text": prompt, "compilerVersion": "local", "templateVersion": "local",
                        "constraintsVersion": "local", "inputDigest": "a" * 64, "textDigest": sha(prompt.encode())}}
                spec["specDigest"] = digest(spec)
                class LoseFirstReceipt:
                    def __init__(self, transport):
                        self.transport = transport
                        self.submits = 0

                    def send(self, method, path, **kwargs):
                        response = self.transport.send(method, path, **kwargs)
                        if method == "PUT" and "/jobs/" in path:
                            self.submits += 1
                            raise TimeoutError("reply lost after admission")
                        return response

                transport = LoseFirstReceipt(HttpTransport(address))
                offline = Client(transport, TOKEN)
                result, output = offline.execute(spec, [("image/png", data)], "local_attempt", 5, 0.05)
                self.assertEqual(transport.submits, 1)
                self.assertEqual(result["output"]["sha256"], sha(output))
                self.assertEqual(result["output"]["width"], 32)
                self.assertEqual(client.status("local_attempt", worker.epoch)["state"], "SUCCEEDED")
                with self.assertRaisesRegex(Fault, "EPOCH_MISMATCH"):
                    client.status("local_attempt", "different_epoch")
                with self.assertRaisesRegex(Fault, "NOT_CANCELLABLE"):
                    client.cancel("local_attempt", worker.epoch)
                self.assertTrue(result["runtimeRevision"].startswith("mock-"))
            finally:
                stopped.set()
                executor.join()
                listener.shutdown()
                server.join()
                listener.server_close()
                worker.close()

if __name__ == "__main__":
    unittest.main()
