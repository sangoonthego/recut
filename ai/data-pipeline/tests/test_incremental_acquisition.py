"""HTTP fixtures exercise acquisition through real CPU publication and resume."""

from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from recut_dataset import acquisition as acq, workflow
from recut_dataset.media import MediaError
from recut_dataset.records import canonical_json, read_manifest
import test_acquisition as fixtures
from test_media import make_clip


class IncrementalAcquisitionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix="recut-incremental-fixtures-")
        cls.clip = make_clip(Path(cls.temporary.name) / "one.mp4").read_bytes()
        cls.other_clip = make_clip(Path(cls.temporary.name) / "two.mp4", width=96).read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-incremental-")))
        self.output = self.root / "output"
        self.seeds = self.root / "seeds.json"
        self.document = json.loads(fixtures.SEEDS.read_bytes())
        self.document["sources"] = self.document["sources"][:1]
        self.document["sources"][0].update(
            rights_status="confirmed", rights_evidence_ref="synthetic fixture owned by test",
            download_authorization_status="authorized", reference_analysis_allowed=True)
        self.save()
        self.font = Path("C:/Windows/Fonts/arial.ttf")

    def save(self):
        self.seeds.write_bytes(canonical_json(self.document))

    def add_alias(self):
        self.document["sources"].append(dict(self.document["sources"][0],
            provider_video_id="1107863313", watch_url="https://vimeo.com/1107863313"))
        self.save()

    def routes(self, base="", *, different=False):
        result = {}
        for index, row in enumerate(self.document["sources"]):
            identity = row["provider_video_id"]
            payload = self.other_clip if different and index else self.clip
            result["/metadata/" + identity] = fixtures.response({
                "uri": "/videos/" + identity, "name": "Premium skincare serum film",
                "user": {"name": "Synthetic creator"}, "description": "Cinematic macro product commercial",
                "download": [{"type": "video/mp4", "link": base + "/media/" + identity, "size": len(payload)}]})
            result["/media/" + identity] = (200, "video/mp4", payload, None)
        return result

    def run_batch(self, base, **kwargs):
        return acq.run_discovery(self.seeds, self.output, client=fixtures.LocalVimeo(base),
            search=False, acquire_media=True, cpu_preprocess=True, font_file=self.font, **kwargs)

    def test_acquisition_automatically_publishes_cpu_artifacts_and_reuses_without_decode(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, requests):
            routes.update(self.routes(base))
            first = self.run_batch(base)
            before = {str(p): (sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns)
                      for folder in ("authorized-media", "reference-corpus", "cpu-preprocessing")
                      for p in (self.output / folder).rglob("*") if p.is_file()}
            with patch.object(acq, "probe_video", side_effect=AssertionError("no acquisition decode")), \
                    patch.object(workflow, "probe_video", side_effect=AssertionError("no CPU decode")):
                second = self.run_batch(base)
            after = {str(p): (sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns)
                     for folder in ("authorized-media", "reference-corpus", "cpu-preprocessing")
                     for p in (self.output / folder).rglob("*") if p.is_file()}
        self.assertEqual(before, after)
        self.assertEqual(first["cpu_preprocessing"]["processed"], 1)
        self.assertEqual(second["cpu_preprocessing"]["reused"], 1)
        self.assertEqual(second["reference_corpus_reused"], 1)
        self.assertEqual(second["media_reused"], 1)
        self.assertEqual(sum(p.startswith("/media/") for p, _ in requests), 1)
        manifest = read_manifest(self.output / "reference-corpus/manifest.json")
        self.assertEqual(manifest.video_records[0].decode_validation, "passed")
        visual = json.loads(Path(first["cpu_preprocessing"]["manifest"]).read_bytes())
        self.assertTrue(all(s["review_status"] == "pending_review" for s in visual["videos"][0]["shots"]))
        self.assertTrue(all(not r.source.training_allowed for r in manifest.source_records))
        for frame in visual["videos"][0]["overview_frames"]:
            self.assertEqual(sha256((self.output / "cpu-preprocessing" / frame["artifact_path"]).read_bytes()).hexdigest(), frame["sha256"])

    def test_new_alias_reuses_content_cache_even_when_representative_source_changes(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, _):
            routes.update(self.routes(base))
            self.run_batch(base)
            self.add_alias()
            routes.update(self.routes(base))
            with patch.object(acq, "probe_video", side_effect=AssertionError("duplicate acquisition decode")), \
                    patch.object(workflow, "probe_video", side_effect=AssertionError("duplicate CPU decode")):
                second = self.run_batch(base)
        self.assertEqual(second["validated_media_records"], 2)
        self.assertEqual(second["unique_media_files"], 1)
        self.assertEqual(second["reference_corpus_reused"], 1)
        self.assertEqual(second["cpu_preprocessing"]["reused"], 1)
        self.assertEqual(len(list((self.output / "authorized-media").glob("*.mp4"))), 1)
        visual = json.loads(Path(second["cpu_preprocessing"]["manifest"]).read_bytes())
        self.assertEqual(set(visual["videos"][0]["source_ids"]), {"vimeo-1107863313", "vimeo-1107866698"})
        self.assertEqual(len(visual["source_records"]), 2)
        self.assertTrue(workflow._visual_result_valid(visual["videos"][0], self.output / "cpu-preprocessing", visual["videos"][0]["key"]))

    def test_next_batch_only_processes_new_unique_bytes(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, _):
            routes.update(self.routes(base))
            self.run_batch(base)
            self.add_alias()
            routes.update(self.routes(base, different=True))
            with patch.object(acq, "probe_video", wraps=acq.probe_video) as probe, \
                    patch.object(workflow, "_build_visual", wraps=workflow._build_visual) as build:
                second = self.run_batch(base)
        self.assertEqual(probe.call_count, 1)
        self.assertEqual(build.call_count, 1)
        self.assertEqual(second["unique_media_files"], 2)
        self.assertEqual(second["cpu_preprocessing"]["processed"], 2)
        self.assertEqual(second["cpu_preprocessing"]["reused"], 1)

    def test_corrupted_overview_is_rebuilt_without_redownloading(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, requests):
            routes.update(self.routes(base))
            first = self.run_batch(base)
            visual = json.loads(Path(first["cpu_preprocessing"]["manifest"]).read_bytes())
            frame = visual["videos"][0]["overview_frames"][0]
            target = self.output / "cpu-preprocessing" / frame["artifact_path"]
            target.write_bytes(b"damaged")
            second = self.run_batch(base)
        self.assertEqual(second["cpu_preprocessing"]["status"], "passed")
        self.assertEqual(second["cpu_preprocessing"]["reused"], 0)
        self.assertEqual(sha256(target.read_bytes()).hexdigest(), frame["sha256"])
        self.assertEqual(sum(p.startswith("/media/") for p, _ in requests), 1)

    def test_corrupted_decode_certificate_cannot_skip_validation_of_new_alias(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, _):
            routes.update(self.routes(base))
            self.run_batch(base)
            for path in (self.output / "checkpoints").glob("*.decode.json"):
                path.write_bytes(b"broken")
            self.add_alias()
            routes.update(self.routes(base))
            with patch.object(acq, "probe_video", wraps=acq.probe_video) as probe:
                self.run_batch(base)
        self.assertEqual(probe.call_count, 1)

    def test_bad_video_does_not_block_good_video_cpu_processing(self):
        self.add_alias()
        routes = self.routes()
        with fixtures.server(routes) as (base, _):
            routes.update(self.routes(base))
            routes["/media/1107863313"] = (200, "video/mp4", b"not a video", None)
            result = self.run_batch(base)
        self.assertEqual(result["download_failures"], 1)
        self.assertEqual(result["unique_media_files"], 1)
        self.assertEqual(result["cpu_preprocessing"]["processed"], 1)
        self.assertEqual(result["cpu_preprocessing"]["status"], "passed")

    def test_cpu_stage_failure_keeps_acquired_media_and_recovers_on_resume(self):
        routes = self.routes()
        with fixtures.server(routes) as (base, requests):
            routes.update(self.routes(base))
            with patch.object(acq, "run_visual_review", side_effect=MediaError("test", "CPU_TEST_FAILURE")):
                first = self.run_batch(base)
            second = self.run_batch(base)
        self.assertEqual(first["cpu_preprocessing"]["status"], "partial")
        self.assertEqual(first["cpu_preprocessing"]["diagnostics"][0]["code"], "CPU_TEST_FAILURE")
        self.assertEqual(second["cpu_preprocessing"]["status"], "passed")
        self.assertEqual(second["media_reused"], 1)
        self.assertEqual(sum(p.startswith("/media/") for p, _ in requests), 1)

    def test_unknown_permissions_do_not_download_or_create_cpu_artifacts(self):
        row = self.document["sources"][0]
        row.update(rights_status="unknown", rights_evidence_ref=None, download_authorization_status="unknown",
                   reference_analysis_allowed=False)
        self.save()
        routes = self.routes()
        with fixtures.server(routes) as (base, requests):
            routes.update(self.routes(base))
            result = self.run_batch(base)
        self.assertEqual(result["cpu_preprocessing"]["status"], "NOT_RUN")
        self.assertFalse((self.output / "cpu-preprocessing").exists())
        self.assertFalse(any(p.startswith("/media/") for p, _ in requests))

    def test_invalid_cpu_arguments_fail_before_publication(self):
        for kwargs in ({"acquire_media": False, "font_file": self.font},
                       {"acquire_media": True, "font_file": None},
                       {"acquire_media": True, "font_file": self.root / "missing.ttf"}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                acq.run_discovery(self.seeds, self.output, cpu_preprocess=True, **kwargs)
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
