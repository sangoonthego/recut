from dataclasses import replace
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from recut_dataset import workflow
from recut_dataset.records import InventoryError, validate_manifest, canonical_json
from recut_dataset.workflow import Config, run_audit

from test_media import make_clip, tools
from test_records import source, write_inventory


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-workflow-")))
        self.raw = self.root / "raw"
        self.raw.mkdir()
        self.inventory = self.root / "inventory.json"
        self.output = self.root / "out"
        self.clip = make_clip(self.raw / "clip.mp4")
        write_inventory(self.inventory, source("clip", "clip.mp4"))
        self.config = Config(self.raw, self.inventory, self.output, max_frames_per_video=3)
        self.enterContext(patch.object(workflow, "discover_tools", return_value=tools()))

    def test_dedup_lineage_permission_and_raw_immutability(self):
        denied = self.raw / "copy.mp4"
        shutil.copyfile(self.clip, denied)
        distinct = make_clip(self.raw / "other.mp4", variable=True)
        before = {p: (sha256(p.read_bytes()).digest(), p.stat().st_mtime_ns) for p in (self.clip, denied, distinct)}
        write_inventory(self.inventory, source("a", "copy.mp4", rights_status="denied", reference_analysis_allowed=False),
                        source("b", "clip.mp4", source_type="tiktok_download"),
                        source("c", "other.mp4", reference_analysis_allowed=False))
        result = run_audit(self.config)
        manifest = result.manifest
        self.assertEqual(len(manifest.video_records), 2)
        self.assertEqual(len(manifest.duplicate_groups), 1)
        self.assertEqual(manifest.duplicate_groups[0].source_ids, ("a", "b"))
        self.assertEqual(len(manifest.frame_references), 3)
        by_status = {row.status: row for row in manifest.video_records}
        self.assertEqual(by_status["validated"].processed_from_source_id, "b")
        self.assertIsNone(by_status["excluded"].processed_from_source_id)
        self.assertEqual([row.source.training_allowed for row in manifest.source_records], [False] * 3)
        self.assertEqual([row.source.rights_status for row in manifest.source_records], ["denied", "unknown", "unknown"])
        self.assertEqual(before, {p: (sha256(p.read_bytes()).digest(), p.stat().st_mtime_ns) for p in before})
        with self.assertRaises(ValueError):
            validate_manifest(replace(manifest, duplicate_groups=()))

    def test_resume_and_order_independent_manifest(self):
        copy = self.raw / "copy.mp4"
        shutil.copyfile(self.clip, copy)
        write_inventory(self.inventory, source("a", "copy.mp4"), source("b", "clip.mp4"))
        first = run_audit(self.config)
        payload = first.manifest_path.read_bytes()
        mtime = first.manifest_path.stat().st_mtime_ns
        write_inventory(self.inventory, source("b", "clip.mp4"), source("a", "copy.mp4"))
        with patch.object(workflow, "probe_video", side_effect=AssertionError("valid cache must bypass probing")):
            second = run_audit(self.config)
        self.assertEqual(second.reused_videos, 1)
        self.assertEqual(second.manifest_path.read_bytes(), payload)
        self.assertEqual(second.manifest_path.stat().st_mtime_ns, mtime)

    def test_changed_content_and_config_invalidate_checkpoints(self):
        first = run_audit(self.config).manifest
        self.clip.unlink()
        make_clip(self.clip, variable=True)
        second = run_audit(self.config)
        self.assertEqual(second.reused_videos, 0)
        self.assertNotEqual(first.video_records[0].video_id, second.manifest.video_records[0].video_id)
        third = run_audit(replace(self.config, max_frames_per_video=1))
        self.assertEqual(third.reused_videos, 0)
        self.assertEqual(len(third.manifest.frame_references), 1)
        self.assertNotEqual(third.manifest.configuration_fingerprint, second.manifest.configuration_fingerprint)

    def test_resume_rejects_corrupted_checkpoint_and_png(self):
        first = run_audit(self.config)
        payload = first.manifest_path.read_bytes()
        path = self.output / first.manifest.frame_references[0].artifact_path
        path.write_bytes(b"broken png")
        second = run_audit(self.config)
        self.assertEqual(second.reused_videos, 0)
        self.assertEqual(second.manifest_path.read_bytes(), payload)
        checkpoint = next((self.output / "checkpoints").glob("*.json"))
        document = json.loads(checkpoint.read_bytes())
        document["result"]["frames"][0]["pts"] = float("nan")
        checkpoint.write_text(json.dumps(document), encoding="utf-8")
        third = run_audit(self.config)
        self.assertEqual(third.reused_videos, 0)
        self.assertEqual(third.manifest_path.read_bytes(), payload)
        self.assertEqual(run_audit(self.config).reused_videos, 1)

    def test_interrupted_publish_preserves_previous_manifest_and_reuses_checkpoint(self):
        first = run_audit(self.config)
        prior = first.manifest_path.read_bytes()
        changed = replace(self.config, max_frames_per_video=1)
        atomic_write = workflow._atomic_write

        def interrupt_before_manifest(path, data):
            if path.name == "manifest.json":
                raise KeyboardInterrupt
            atomic_write(path, data)

        with patch.object(workflow, "_atomic_write", side_effect=interrupt_before_manifest):
            with self.assertRaises(KeyboardInterrupt):
                run_audit(changed)
        self.assertEqual(first.manifest_path.read_bytes(), prior)
        second = run_audit(changed)
        self.assertEqual(second.reused_videos, 1)
        self.assertEqual(len(second.manifest.frame_references), 1)
        self.assertFalse(any(self.output.glob(".stage-*")))

    def test_incomplete_checkpoint_restarts_and_last_manifest_survives(self):
        first = run_audit(self.config)
        prior = first.manifest_path.read_bytes()
        changed = replace(self.config, max_frames_per_video=2)
        with patch.object(workflow, "_atomic_write", side_effect=OSError("checkpoint publication failed")):
            with self.assertRaises(OSError):
                run_audit(changed)
        self.assertEqual(first.manifest_path.read_bytes(), prior)
        restarted = run_audit(changed)
        self.assertEqual(restarted.reused_videos, 0)
        self.assertEqual(len(restarted.manifest.frame_references), 2)
        self.assertFalse(any(self.output.glob(".stage-*")))

    def test_partial_batch_retains_successes_and_diagnostics(self):
        baseline = run_audit(self.config)
        previous = baseline.manifest_path.read_bytes()
        (self.raw / "broken.mp4").write_bytes(b"not video")
        write_inventory(self.inventory, source("valid", "clip.mp4"), source("broken", "broken.mp4"),
                        source("missing", "missing.mp4"))
        result = run_audit(self.config)
        self.assertEqual(result.manifest.validation_status, "partial")
        self.assertEqual(result.manifest_path.name, "manifest.partial.json")
        self.assertEqual(baseline.manifest_path.read_bytes(), previous)
        self.assertEqual(result.reused_videos, 0)  # The acquisition ID changed.
        self.assertEqual({row.status for row in result.manifest.video_records}, {"failed", "validated"})
        self.assertEqual(len(result.manifest.frame_references), 3)
        missing = next(row for row in result.manifest.source_records if row.source.source_id == "missing")
        self.assertEqual(missing.diagnostics[0].code, "SOURCE_MISSING")

    def test_overlapping_output_and_concurrent_publication_are_rejected(self):
        with self.assertRaises(InventoryError):
            run_audit(replace(self.config, output_root=self.raw / "out"))
        self.assertFalse((self.raw / "out").exists())
        self.output.mkdir()
        with workflow._output_lock(self.output), self.assertRaises(OSError):
            run_audit(self.config)

    def test_import_creates_no_output(self):
        project = str(Path(__file__).resolve().parents[1])
        before = set(self.root.iterdir())
        subprocess.run([sys.executable, "-B", "-c",
                        "import sys; sys.path.insert(0, sys.argv[1]); import recut_dataset.__main__", project],
                       cwd=self.root, capture_output=True, check=True, timeout=10)
        self.assertEqual(set(self.root.iterdir()), before)

    def test_module_cli_exit_codes(self):
        command = [sys.executable, "-B", "-m", "recut_dataset", "audit",
                   "--input-root", str(self.raw), "--inventory", str(self.inventory),
                   "--output-root", str(self.output), "--max-frames-per-video", "1"]
        cwd = Path(__file__).resolve().parents[1]

        def invoke(*args):
            return subprocess.run([*command, *args], cwd=cwd, capture_output=True, text=True, timeout=20)

        success = invoke()
        self.assertEqual(success.returncode, 0, success.stderr)
        self.assertIn("frames: 1", success.stdout)
        self.assertEqual(invoke("--max-frames-per-video", "65").returncode, 2)
        write_inventory(self.inventory, source("missing", "missing.mp4"))
        self.assertEqual(invoke().returncode, 1)
        with workflow._output_lock(self.output):
            self.assertEqual(invoke().returncode, 3)


class VisualWorkflowTests(unittest.TestCase):
    def setUp(self):
        from test_media import make_cut_clip
        from recut_dataset.workflow import VisualConfig
        from fractions import Fraction

        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-visual-flow-")))
        self.raw = self.root / "raw"
        self.raw.mkdir()
        self.clip = make_cut_clip(self.raw / "cuts.mp4")
        self.inventory = write_inventory(self.root / "inventory.json", source("cuts", "cuts.mp4"))
        self.output = self.root / "visual"
        self.config = VisualConfig(
            Config(self.raw, self.inventory, self.output), Fraction("0.25"), 8, 10.0, Fraction("0.1"),
            font_file=Path("C:/Windows/Fonts/arial.ttf"),
        )
        self.enterContext(patch.object(workflow, "discover_tools", return_value=tools()))

    def snapshot(self):
        return {path.relative_to(self.output).as_posix(): (sha256(path.read_bytes()).hexdigest(),
                                                          path.stat().st_mtime_ns)
                for path in self.output.rglob("*") if path.is_file()}

    def test_visual_resume_manifest_and_raw_immutability(self):
        before = (sha256(self.clip.read_bytes()).hexdigest(), self.clip.stat().st_mtime_ns)
        first = workflow.run_visual_review(self.config)
        self.assertEqual(first["report"]["shots"], {"pending_review": 3, "approved": 0, "rejected": 0})
        self.assertEqual(first["report"]["approved_references"], 0)
        self.assertEqual(first["report"]["per_video"][0]["boundary_signals"], 2)
        manifest = json.loads(Path(first["manifest"]).read_bytes())
        self.assertEqual(manifest["schema_version"], 1)
        self.assertEqual(manifest["pipeline_version"], "visual-1.0.0")
        # Constant within-shot pixels, with transition frames excluded from motion.
        self.assertTrue(all(s["visual_evidence"]["median_difference"] == 0
                            for s in manifest["videos"][0]["shots"]))
        snapshot = self.snapshot()
        with patch.object(workflow, "probe_video", side_effect=AssertionError("cache must avoid decode")):
            second = workflow.run_visual_review(self.config)
        self.assertEqual(second["reused"], 1)
        self.assertEqual(self.snapshot(), snapshot)
        self.assertEqual(before, (sha256(self.clip.read_bytes()).hexdigest(), self.clip.stat().st_mtime_ns))
        self.assertEqual(Path(first["manifest"]).read_bytes(), canonical_json(manifest))

    def test_approve_reject_adjust_and_exact_reference_membership(self):
        first = workflow.run_visual_review(self.config)
        review = json.loads((self.output / "review-template.json").read_bytes())
        row = review["videos"][0]
        row.update(reviewer_id="synthetic-test-reviewer", reviewed_at="2026-11-18T10:00:00Z",
                   evidence_ref="synthetic known hard-cut fixture")
        decisions = row["decisions"]
        decisions[0].update(decision="approve", target_tick=100)
        decisions[1].update(decision="reject")
        decisions[2].update(decision="adjust", start_tick=900, target_tick=1000)
        review_path = self.root / "reviews.json"
        review_path.write_text(json.dumps(review), encoding="utf-8")
        config = replace(self.config, reviews=review_path)
        result = workflow.run_visual_review(config)
        self.assertEqual(result["report"]["shots"], {"pending_review": 0, "approved": 2, "rejected": 1})
        self.assertEqual(result["report"]["approved_references"], 2)
        shots = json.loads(Path(result["manifest"]).read_bytes())["videos"][0]["shots"]
        self.assertEqual(shots[0]["reference_frame"]["pts"], 100)
        self.assertEqual(shots[2]["reference_frame"]["pts"], 1000)
        self.assertEqual(shots[2]["boundary_origin"], "human_adjusted")
        self.assertIsNone(shots[1]["reference_frame"])
        self.assertEqual(workflow.run_visual_review(config)["reused"], 1)
        # Stale analysis must fail explicitly and preserve the previous complete manifest.
        valid = Path(result["manifest"]).read_bytes()
        row["analysis_digest"] = "0" * 64
        review_path.write_text(json.dumps(review), encoding="utf-8")
        failed = workflow.run_visual_review(config)
        self.assertEqual(failed["validation_status"], "partial")
        self.assertEqual(Path(result["manifest"]).read_bytes(), valid)

    def test_corrupted_artifact_and_changed_configuration_invalidate_visual_cache(self):
        first = workflow.run_visual_review(self.config)
        manifest = json.loads(Path(first["manifest"]).read_bytes())
        sheet = self.output / manifest["videos"][0]["contact_sheet"]["artifact_path"]
        original = sheet.read_bytes()
        sheet.write_bytes(b"corruption")
        second = workflow.run_visual_review(self.config)
        self.assertEqual(second["reused"], 0)
        self.assertEqual(sheet.read_bytes(), original)
        changed = workflow.run_visual_review(replace(self.config, scene_threshold=99.0))
        self.assertEqual(changed["reused"], 0)
        self.assertNotEqual(json.loads(Path(changed["manifest"]).read_bytes())["configuration_fingerprint"],
                            manifest["configuration_fingerprint"])

    def test_partial_failure_and_phase_one_output_protection(self):
        audit = run_audit(replace(self.config.audit, output_root=self.root / "phase-one"))
        previous = audit.manifest_path.read_bytes()
        with self.assertRaises(InventoryError):
            workflow.run_visual_review(replace(self.config, audit=replace(
                self.config.audit, output_root=self.root / "phase-one")))
        self.assertEqual(audit.manifest_path.read_bytes(), previous)
        (self.raw / "broken.mp4").write_bytes(b"corruption")
        write_inventory(self.inventory, source("cuts", "cuts.mp4"), source("bad", "broken.mp4"))
        result = workflow.run_visual_review(self.config)
        self.assertEqual(result["validation_status"], "partial")
        self.assertEqual(result["report"]["processed"], 1)
        self.assertEqual(len(result["report"]["unavailable_videos"]), 1)

    def test_visual_cli_on_synthetic_fixture(self):
        command = [sys.executable, "-B", "-m", "recut_dataset", "visual-review",
                   "--input-root", str(self.raw), "--inventory", str(self.inventory),
                   "--output-root", str(self.output), "--font-file", str(self.config.font_file),
                   "--sample-interval", "0.25", "--minimum-shot-seconds", "0.1"]
        result = subprocess.run(command, cwd=Path(__file__).resolve().parents[1],
                                capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Videos: 1/1", result.stdout)

    def test_v2_manual_cuts_merge_adjust_and_reference_extraction(self):
        baseline = workflow.run_visual_review(self.config)
        document = json.loads((self.output / "boundary-review-template.json").read_bytes())
        self.assertEqual(document["schema_version"], 2)
        row = document["videos"][0]
        row.update(review_status="completed", reviewer_id="synthetic fixture reviewer",
                   reviewed_at="2026-11-18T10:00:00Z", evidence_ref="known synthetic cuts and pixels")
        row["boundary_decisions"][0]["decision"] = "reject"
        row["boundary_decisions"][1].update(decision="adjust", tick=900)
        row["manual_boundaries"] = [
            {"tick": 200, "decision": "approve", "transition_type": "abrupt_cut",
             "reason": "synthetic missed boundary"},
        ]
        row["reference_targets"] = [{"start_tick": 200, "end_tick": 900, "target_tick": 600}]
        path = self.root / "boundary-review.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        result = workflow.run_visual_review(replace(self.config, reviews=path))
        self.assertEqual(result["validation_status"], "passed")
        self.assertEqual(result["report"]["shots"], {"pending_review": 0, "approved": 3, "rejected": 0})
        shots = json.loads(Path(result["manifest"]).read_bytes())["videos"][0]["shots"]
        self.assertEqual([(s["start_tick"], s["end_tick"]) for s in shots],
                         [(0, 200), (200, 900), (900, 1200)])
        self.assertEqual([s["reference_frame"]["pts"] for s in shots], [100, 600, 1000])
        expected_colors = (0, 255, 0)
        for shot, value in zip(shots, expected_colors, strict=True):
            pixels = subprocess.run([str(tools().ffmpeg), "-v", "error", "-i",
                                     str(self.output / shot["reference_frame"]["artifact_path"]),
                                     "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"],
                                    capture_output=True, check=True, timeout=10).stdout
            self.assertEqual(pixels, bytes([value]) * 64 * 48 * 3)
        snapshot = self.snapshot()
        self.assertEqual(workflow.run_visual_review(replace(self.config, reviews=path))["reused"], 1)
        self.assertEqual(self.snapshot(), snapshot)

    def test_v2_vfr_manual_boundary_and_old_template_conversion(self):
        from test_media import make_cut_clip
        from recut_dataset.records import boundary_review_template, VideoMetadata

        self.clip.unlink()
        make_cut_clip(self.clip, variable=True)
        initial = workflow.run_visual_review(self.config)
        original = json.loads((self.output / "review-template.json").read_bytes())
        body = json.loads(Path(initial["manifest"]).read_bytes())["videos"][0]
        converted = boundary_review_template(original["videos"][0], VideoMetadata(**body["metadata"]))
        document = json.loads((self.output / "boundary-review-template.json").read_bytes())
        self.assertEqual(document["videos"][0], converted)
        self.assertEqual(converted["review_status"], "pending_review")
        path = self.root / "boundary-review.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        pending = workflow.run_visual_review(replace(self.config, reviews=path))
        self.assertEqual(pending["report"]["approved_references"], 0)
        row = document["videos"][0]
        row.update(review_status="completed", reviewer_id="synthetic fixture reviewer",
                   reviewed_at="2026-11-18T10:00:00Z", evidence_ref="known synthetic VFR timestamps")
        for boundary in row["boundary_decisions"]:
            boundary["decision"] = "approve"
        row["manual_boundaries"] = [{"tick": 100, "decision": "approve",
                                    "transition_type": "abrupt_cut", "reason": "synthetic missed cut"}]
        row["reference_targets"] = [{"start_tick": 100, "end_tick": 1600, "target_tick": 400}]
        path.write_text(json.dumps(document), encoding="utf-8")
        result = workflow.run_visual_review(replace(self.config, reviews=path))
        self.assertEqual(result["validation_status"], "passed")
        shots = json.loads(Path(result["manifest"]).read_bytes())["videos"][0]["shots"]
        self.assertEqual([s["start_tick"] for s in shots], [0, 100, 1600, 6400])
        self.assertEqual(shots[1]["reference_frame"]["pts"], 2650)
        prior = Path(result["manifest"]).read_bytes()
        row["manual_boundaries"][0]["tick"] = 200
        path.write_text(json.dumps(document), encoding="utf-8")
        failed = workflow.run_visual_review(replace(self.config, reviews=path))
        self.assertEqual(failed["validation_status"], "partial")
        self.assertEqual(Path(result["manifest"]).read_bytes(), prior)

    def test_v2_review_cli_and_unknown_version_rejection(self):
        workflow.run_visual_review(self.config)
        document = json.loads((self.output / "boundary-review-template.json").read_bytes())
        path = self.root / "pending-boundary-review.json"
        path.write_text(json.dumps(document), encoding="utf-8")
        command = [sys.executable, "-B", "-m", "recut_dataset", "visual-review",
                   "--input-root", str(self.raw), "--inventory", str(self.inventory),
                   "--output-root", str(self.output), "--font-file", str(self.config.font_file),
                   "--sample-interval", "0.25", "--max-overview-frames", "8",
                   "--minimum-shot-seconds", "0.1", "--reviews", str(path)]
        result = subprocess.run(command, cwd=Path(__file__).resolve().parents[1],
                                capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("'approved': 0", result.stdout)
        document["schema_version"] = 99
        path.write_text(json.dumps(document), encoding="utf-8")
        with self.assertRaises(InventoryError):
            workflow.run_visual_review(replace(self.config, reviews=path))
