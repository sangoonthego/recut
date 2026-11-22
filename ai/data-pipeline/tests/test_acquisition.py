from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch

from recut_dataset import acquisition as acq
from recut_dataset.media import Limits, MediaError
from recut_dataset.records import canonical_json
from test_media import make_clip, tools


SEEDS = Path(__file__).resolve().parents[1] / "configs/vimeo-beauty-seeds.json"
GOLD = "1107866698"


@contextmanager
def server(routes):
    requests = []
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            requests.append((self.path, self.headers.get("Authorization")))
            route = routes[self.path]
            if callable(route):
                route = route()
            status, content_type, body, length = route
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body) if length is None else length))
            self.end_headers()
            self.wfile.write(body)
            self.close_connection = True
    http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = Thread(target=http.serve_forever, daemon=True)
    thread.start()
    try:
        yield "http://127.0.0.1:" + str(http.server_port), requests
    finally:
        http.shutdown()
        http.server_close()
        thread.join()


def response(document, status=200):
    return status, "application/json", canonical_json(document), None


class LocalVimeo(acq.Vimeo):
    def __init__(self, base):
        super().__init__("synthetic-test-token", allow_local=True, sleep=lambda _: None)
        self.base = base

    def video(self, identity):
        return self.json(self.base + "/metadata/" + identity)

    def oembed(self, identity):
        document = self.video(identity)
        return {"video_id": identity, "title": document["name"],
                "author_name": document["user"]["name"], "description": document["description"]}


class AcquisitionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix="recut-acq-fixture-")
        cls.clip = make_clip(Path(cls.temporary.name) / "fixture.mp4").read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-acquisition-")))
        self.output = self.root / "output"
        self.seeds = self.root / "seeds.json"
        self.document = json.loads(SEEDS.read_bytes())
        self.document["sources"] = self.document["sources"][:1]
        self.save()

    def save(self):
        self.seeds.write_bytes(canonical_json(self.document))

    def authorize(self):
        self.document["sources"][0].update(rights_status="confirmed", rights_evidence_ref="synthetic fixture owned by test",
            download_authorization_status="authorized", reference_analysis_allowed=True)
        self.save()

    def routes(self, base=""):
        return {"/metadata/" + row["provider_video_id"]: response({
            "uri": "/videos/" + row["provider_video_id"], "name": "Premium serum product commercial",
            "user": {"name": "Synthetic fixture creator"}, "description": "Minimal cinematic macro serum texture product film",
            "download": [{"type": "video/mp4", "link": base + "/clip", "size": len(self.clip)}]})
            for row in self.document["sources"]} | {"/clip": (200, "video/mp4", self.clip, None)}

    def test_five_exact_seed_identities_and_default_rights(self):
        rows, duplicates = acq.load_sources(SEEDS)
        self.assertEqual({r["provider_video_id"] for r in rows}, {GOLD, "1107863313", "1107864148", "1107863066", "1185516012"})
        self.assertEqual(duplicates, 0)
        self.assertTrue(all(not acq._authorized(r) and not r["training_allowed"] for r in rows))

    def test_seed_id_url_disagreement_rejected(self):
        self.document["sources"][0]["provider_video_id"] = "123"
        self.save()
        with self.assertRaises(ValueError):
            acq.load_sources(self.seeds)

    def test_invalid_permissions_rejected(self):
        for updates in ({"reference_analysis_allowed": True}, {"training_allowed": "false"},
                        {"download_authorization_status": "authorized"}, {"rights_status": "public"}):
            with self.subTest(updates=updates), self.assertRaises(ValueError):
                acq._permissions(updates)

    def test_invalid_role_rejected(self):
        self.document["sources"][0]["source_role"] = "WINNER"
        self.save()
        with self.assertRaises(ValueError):
            acq.load_sources(self.seeds)

    def test_numeric_id_and_canonical_watch_url(self):
        for value in (GOLD, "https://www.vimeo.com/" + GOLD + "/", "https://vimeo.com/" + GOLD + "?p=1t"):
            self.assertEqual(acq.vimeo_id(value), GOLD)
            self.assertEqual(acq.watch_url(value), "https://vimeo.com/" + GOLD)

    def test_private_tokens_other_hosts_and_unsafe_urls_rejected(self):
        for value in ("https://vimeo.com.evil/123", "http://vimeo.com/123", "https://vimeo.com/123/private",
                      "https://vimeo.com/123?h=secret", "https://player.vimeo.com/video/123", "0", "../123"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                acq.vimeo_id(value)

    def test_duplicate_suppression_preserves_original_provenance(self):
        catalog = self.root / "urls.json"
        catalog.write_bytes(canonical_json({"schema_version": 1, "sources": [{"watch_url": "https://www.vimeo.com/" + GOLD,
            "discovery_keyword": "serum", "evidence_ref": "supported web search result"}]}))
        rows, duplicates = acq.load_sources(self.seeds, catalog)
        self.assertEqual(duplicates, 1)
        self.assertTrue(rows[0]["is_seed"])
        self.assertEqual(len(rows[0]["provenance"]), 2)
        self.assertEqual(rows[0]["provenance"][1]["original_url"], "https://www.vimeo.com/" + GOLD)

    def test_oembed_metadata_parsing_and_identity_binding(self):
        doc = {"video_id": int(GOLD), "title": "Face serum", "author_name": "Creator"}
        self.assertEqual(acq.parse_metadata(doc, GOLD)["creator"], "Creator")
        with self.assertRaises(acq.ProviderError):
            acq.parse_metadata(doc, "123")

    def test_api_metadata_parsing_missing_fields_not_fabricated(self):
        doc = {"uri": "/videos/" + GOLD, "name": "Face serum", "user": {"name": "Creator"}}
        result = acq.parse_metadata(doc, GOLD, api=True)
        self.assertIsNone(result["description"])
        self.assertIsNone(result["thumbnail_url"])

    def test_relevance_is_text_evidence_not_declared_seed_role(self):
        label, evidence = acq.classify({"title": "Premium serum product film", "description": "macro texture"})
        self.assertEqual(label, "STRONG_MATCH")
        self.assertEqual(evidence[0]["field"], "title")
        self.assertEqual(acq.classify({"title": "Serum commercial"})[0], "POSSIBLE_MATCH")
        self.assertEqual(acq.classify({"title": "Candle"})[0], "WEAK_MATCH")
        self.assertEqual(acq.classify({"source_role": "PRIMARY_STYLE_REFERENCE"})[0], "UNVERIFIED")

    def test_401_403_404_are_not_retried(self):
        routes = {"/" + str(status): response({}, status) for status in (401, 403, 404)}
        with server(routes) as (base, requests):
            for status in (401, 403, 404):
                client = acq.Vimeo(allow_local=True)
                with self.assertRaises(acq.ProviderError) as raised:
                    client.json(base + "/" + str(status))
                self.assertEqual(raised.exception.status, status)
        self.assertEqual(len(requests), 3)

    def test_429_stops_entire_run_without_immediate_retry(self):
        with server({"/limited": response({}, 429), "/other": response({})}) as (base, requests):
            client = acq.Vimeo(allow_local=True)
            for endpoint in ("/limited", "/other"):
                with self.assertRaises(acq.ProviderError):
                    client.json(base + endpoint)
            self.assertEqual(len(requests), 1)

    def test_5xx_retries_are_bounded(self):
        delays = []
        with server({"/failed": response({}, 503)}) as (base, requests):
            client = acq.Vimeo(allow_local=True, sleep=delays.append)
            with self.assertRaises(acq.ProviderError):
                client.json(base + "/failed")
        self.assertEqual(len(requests), 3)
        self.assertEqual(delays, [1, 2])

    def test_5xx_can_recover_within_budget(self):
        replies = iter([response({}, 500), response({"ok": True})])
        with server({"/recover": lambda: next(replies)}) as (base, _):
            self.assertTrue(acq.Vimeo(allow_local=True, sleep=lambda _: None).json(base + "/recover")["ok"])

    def test_unconfigured_search_has_no_network(self):
        client = acq.Vimeo()
        with self.assertRaises(acq.ProviderError) as error:
            client.search("serum")
        self.assertEqual(error.exception.code, "TOKEN_NOT_CONFIGURED")
        self.assertEqual(client.events, [])

    def test_forbidden_search_falls_back_to_explicit_metadata(self):
        with server(self.routes()) as (base, _):
            client = LocalVimeo(base)
            client.search = lambda _: (_ for _ in ()).throw(acq.ProviderError("FORBIDDEN", 403))
            report = acq.run_discovery(self.seeds, self.output, client=client)
        self.assertEqual(report["search_status"], "BLOCKED")
        self.assertEqual(report["metadata_available"], 1)

    def test_successful_api_search_uses_stable_identity_and_dedup(self):
        with server(self.routes()) as (base, _):
            client = LocalVimeo(base)
            client.search = lambda _: [{"link": "https://vimeo.com/" + GOLD}]
            report = acq.run_discovery(self.seeds, self.output, client=client)
        self.assertEqual(report["unique_candidates"], 1)
        self.assertEqual(report["duplicates_suppressed"], len(acq.SEARCH_TERMS))
        self.assertEqual(json.loads((self.output / "candidates.json").read_bytes())["candidates"][0]["candidate_id"], "vimeo-" + GOLD)

    def test_metadata_resume_is_deterministic_and_does_not_request_again(self):
        with server(self.routes()) as (base, requests):
            first = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
            before = (self.output / "candidates.json").read_bytes()
            second = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
        self.assertEqual(first["metadata_reused"], 0)
        self.assertEqual(second["metadata_reused"], 1)
        self.assertEqual(len(requests), 1)
        self.assertEqual(before, (self.output / "candidates.json").read_bytes())

    def test_corrupt_metadata_checkpoint_is_refetched(self):
        with server(self.routes()) as (base, requests):
            acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
            checkpoint = self.output / "checkpoints" / (GOLD + ".metadata.json")
            checkpoint.write_text("{broken")
            acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
        self.assertEqual(len(requests), 2)

    def test_no_rights_means_zero_media_requests_and_no_fake_paths(self):
        with server(self.routes()) as (base, requests):
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        row = json.loads((self.output / "candidates.json").read_bytes())["candidates"][0]
        self.assertIsNone(row["local_media_path"])
        self.assertEqual(row["download_status"], "BLOCKED_NOT_AUTHORIZED")
        self.assertEqual(result["validated_media_records"], 0)
        self.assertFalse(any(path == "/clip" for path, _ in requests))

    def test_authorized_local_http_download_decode_canonical_audit_and_resume(self):
        self.authorize()
        routes = self.routes()
        with server(routes) as (base, requests):
            routes.update(self.routes(base))
            first = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
            before = (self.output / "candidates.json").read_bytes()
            second = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(first["validated_media_records"], 1)
        self.assertEqual(second["media_reused"], 1)
        self.assertEqual(sum(path == "/clip" for path, _ in requests), 1)
        self.assertTrue(all(auth is None for _, auth in requests))
        self.assertEqual(before, (self.output / "candidates.json").read_bytes())
        manifest = json.loads((self.output / "reference-corpus" / "manifest.json").read_bytes())
        self.assertEqual(manifest["validation_status"], "passed")
        self.assertEqual(manifest["video_records"][0]["decode_validation"], "passed")
        self.assertEqual(manifest["video_records"][0]["metadata"]["frame_count"], 6)
        self.assertEqual(len(manifest["frame_references"]), 5)

    def test_playback_files_are_never_used_as_download_authorization(self):
        self.authorize()
        routes = self.routes()
        doc = json.loads(routes["/metadata/" + GOLD][2])
        doc["files"] = doc.pop("download")
        doc["play"] = {"progressive": doc["files"]}
        routes["/metadata/" + GOLD] = response(doc)
        with server(routes) as (base, requests):
            acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        row = json.loads((self.output / "candidates.json").read_bytes())["candidates"][0]
        self.assertEqual(row["download_status"], "BLOCKED_NO_OFFICIAL_DOWNLOAD")
        self.assertFalse(any(path == "/clip" for path, _ in requests))

    def test_truncated_download_is_removed_and_next_run_recovers(self):
        self.authorize()
        routes = self.routes()
        with server(routes) as (base, requests):
            routes.update(self.routes(base))
            routes["/clip"] = (200, "video/mp4", self.clip[:40], len(self.clip))
            first = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
            self.assertEqual(first["download_failures"], 1)
            self.assertFalse(list((self.output / "staging").glob("*")))
            routes["/clip"] = (200, "video/mp4", self.clip, None)
            second = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(second["validated_media_records"], 1)
        self.assertEqual(sum(path == "/clip" for path, _ in requests), 2)

    def test_corrupt_media_is_never_published(self):
        self.authorize()
        routes = self.routes()
        with server(routes) as (base, _):
            routes.update(self.routes(base))
            routes["/clip"] = (200, "video/mp4", b"not an MP4", None)
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["download_failures"], 1)
        self.assertEqual(list((self.output / "authorized-media").iterdir()), [])

    def test_wrong_media_mime_and_oversize_rejected(self):
        self.authorize()
        routes = self.routes()
        with server(routes) as (base, _):
            routes.update(self.routes(base))
            routes["/clip"] = (200, "text/html", self.clip, None)
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
            self.assertEqual(result["download_failures"], 1)
            routes["/clip"] = (200, "video/mp4", self.clip, len(self.clip) + 1)
            result = acq.run_discovery(self.seeds, self.root / "limited", client=LocalVimeo(base), search=False,
                acquire_media=True, limits=Limits(max_file_bytes=10))
            self.assertEqual(result["download_failures"], 1)

    def test_sha_dedup_preserves_distinct_source_lineage(self):
        self.authorize()
        other = dict(self.document["sources"][0], provider_video_id="1107863313", watch_url="https://vimeo.com/1107863313")
        self.document["sources"].append(other)
        self.save()
        routes = self.routes()
        with server(routes) as (base, _):
            routes.update(self.routes(base))
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["validated_media_records"], 2)
        self.assertEqual(result["unique_media_files"], 1)
        manifest = json.loads((self.output / "reference-corpus" / "manifest.json").read_bytes())
        self.assertEqual(len(manifest["source_records"]), 2)
        self.assertEqual(len(manifest["video_records"]), 1)

    def test_interrupted_publication_can_resume_without_redownload(self):
        self.authorize()
        routes = self.routes()
        original = acq._atomic_write
        def fail_catalog(path, data):
            if path.name == "candidates.json":
                raise OSError("synthetic interruption")
            original(path, data)
        with server(routes) as (base, requests):
            routes.update(self.routes(base))
            with patch.object(acq, "_atomic_write", side_effect=fail_catalog), self.assertRaises(OSError):
                acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["media_reused"], 1)
        self.assertEqual(sum(path == "/clip" for path, _ in requests), 1)

    def test_stale_partial_is_replaced_not_trusted(self):
        self.authorize()
        self.output.mkdir()
        (self.output / "staging").mkdir()
        (self.output / "staging" / (GOLD + ".part")).write_bytes(b"incomplete")
        routes = self.routes()
        with server(routes) as (base, _):
            routes.update(self.routes(base))
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["validated_media_records"], 1)
        self.assertEqual(list((self.output / "staging").iterdir()), [])

    def test_no_write_to_seed_inputs_and_managed_input_overlap_rejected(self):
        before = self.seeds.read_bytes()
        with server(self.routes()) as (base, _):
            acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
        self.assertEqual(before, self.seeds.read_bytes())
        with self.assertRaises(ValueError):
            acq._prepare_root(self.output, [self.output / "candidates.json"])
        with self.assertRaises(ValueError):
            acq._prepare_root(self.root / ".recut-data", [])

    def test_provider_url_safety_and_auth_redirect(self):
        for url in ("file:///etc/passwd", "http://vimeo.com/123", "https://evil.test/metadata"):
            with self.assertRaises(acq.ProviderError):
                acq._url_allowed(url, False, False)
        from urllib.request import Request
        request = Request("https://api.vimeo.com/videos/123", headers={"Authorization": "Bearer synthetic"})
        with self.assertRaises(acq.ProviderError):
            acq._Redirects(False, False).redirect_request(request, None, 302, "redirect", {}, "https://vimeo.com/api/oembed.json")

    def test_unauthenticated_api_falls_back_without_granting_account_access(self):
        with server(self.routes()) as (base, _):
            client = LocalVimeo(base)
            client.video = lambda _: (_ for _ in ()).throw(acq.ProviderError("UNAUTHENTICATED", 401))
            client.oembed = lambda identity: {"video_id": identity, "title": "Serum commercial", "author_name": "Fixture creator"}
            result = acq.run_discovery(self.seeds, self.output, client=client, search=False)
            before = (self.output / "candidates.json").read_bytes()
            acq.run_discovery(self.seeds, self.output, client=client, search=False)
            self.assertEqual(before, (self.output / "candidates.json").read_bytes())
        row = json.loads((self.output / "candidates.json").read_bytes())["candidates"][0]
        self.assertEqual(row["metadata_status"], "AVAILABLE")
        self.assertEqual(row["account_access"], "DENIED")
        self.assertEqual(result["official_api_access"], "BLOCKED")
        self.assertIn({"stage": "api_metadata", "code": "UNAUTHENTICATED"}, row["diagnostics"])

    def test_one_metadata_failure_does_not_discard_other_sources(self):
        self.document["sources"].append(dict(self.document["sources"][0], provider_video_id="123", watch_url="https://vimeo.com/123"))
        self.save()
        routes = self.routes()
        routes["/metadata/123"] = response({}, 404)
        with server(routes) as (base, _):
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False)
        self.assertEqual(result["unique_candidates"], 2)
        self.assertEqual(result["metadata_available"], 1)
        records = json.loads((self.output / "candidates.json").read_bytes())["candidates"]
        self.assertEqual(next(r for r in records if r["provider_video_id"] == "123")["relevance_class"], "UNVERIFIED")

    def test_corrupt_media_checkpoint_requires_download_and_validation_again(self):
        self.authorize()
        routes = self.routes()
        with server(routes) as (base, requests):
            routes.update(self.routes(base))
            acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
            checkpoint = self.output / "checkpoints" / (GOLD + ".media.json")
            row = json.loads(checkpoint.read_bytes())
            row["media_metadata"]["width"] = 9999
            checkpoint.write_bytes(canonical_json(row))
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["media_reused"], 0)
        self.assertEqual(result["validated_media_records"], 1)
        self.assertEqual(sum(path == "/clip" for path, _ in requests), 2)

    def test_production_media_rejects_loopback_and_never_sends_bearer_to_media(self):
        with self.assertRaises(acq.ProviderError):
            acq._url_allowed("http://127.0.0.1/clip.mp4", True, False)
        with self.assertRaises(acq.ProviderError):
            acq._url_allowed("https://127.0.0.1/clip.mp4", True, False)

    def test_irrelevant_authorized_source_does_not_pass_style_filter(self):
        self.authorize()
        routes = self.routes()
        doc = json.loads(routes["/metadata/" + GOLD][2])
        doc.update(name="Unrelated candle", description="A candle")
        routes["/metadata/" + GOLD] = response(doc)
        with server(routes) as (base, requests):
            result = acq.run_discovery(self.seeds, self.output, client=LocalVimeo(base), search=False, acquire_media=True)
        self.assertEqual(result["validated_media_records"], 0)
        self.assertEqual(result["download_status_counts"], {"BLOCKED_RELEVANCE_UNVERIFIED": 1})
        self.assertFalse(any(path == "/clip" for path, _ in requests))

    def test_cli_help_and_invalid_config_are_executable_without_network(self):
        import subprocess
        import sys
        cwd = Path(__file__).resolve().parents[1]
        helped = subprocess.run([sys.executable, "-B", "-m", "recut_dataset", "discover", "--help"],
                                cwd=cwd, capture_output=True, text=True, timeout=10)
        self.assertEqual(helped.returncode, 0)
        self.assertIn("--acquire", helped.stdout)
        self.document["schema_version"] = 99
        self.save()
        failed = subprocess.run([sys.executable, "-B", "-m", "recut_dataset", "discover", "--seeds", str(self.seeds),
            "--output-root", str(self.output)], cwd=cwd, capture_output=True, text=True, timeout=10)
        self.assertEqual(failed.returncode, 2)
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
