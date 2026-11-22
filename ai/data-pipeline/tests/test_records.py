import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from dataclasses import replace

from recut_dataset.records import (
    InventoryError, ProcessingManifest, canonical_json, load_inventory,
    resolve_source_path, validate_manifest,
)


def source(source_id: str = "sample", relative_path: str = "sample.mp4", **changes) -> dict:
    return {
        "source_id": source_id, "relative_path": relative_path, "source_type": "local_file",
        "source_ref": "local synthetic fixture", "rights_status": "unknown",
        "reference_analysis_allowed": True, "training_allowed": False, **changes,
    }


def write_inventory(path: Path, *sources: dict) -> Path:
    path.write_bytes(canonical_json({"schema_version": 1, "sources": sources}))
    return path


class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-records-"))).resolve()
        self.path = self.root / "inventory.json"

    def test_valid_inventory_sorts_and_preserves_distinct_permissions(self):
        write_inventory(self.path, source("z", rights_status="confirmed", training_allowed=True,
                                         rights_evidence_ref="fixture licence"),
                        source("a", source_type="tiktok_recording", reference_analysis_allowed=False))
        first, second = load_inventory(self.path)
        self.assertEqual((first.source_id, second.source_id), ("a", "z"))
        self.assertFalse(first.training_allowed)
        self.assertTrue(second.training_allowed)
        self.assertFalse(first.reference_analysis_allowed)

    def test_duplicate_ids_are_rejected(self):
        write_inventory(self.path, source(), source(relative_path="other.mp4"))
        with self.assertRaisesRegex(InventoryError, "duplicate source_id"):
            load_inventory(self.path)

    def test_invalid_fields_and_unknown_training_permission_are_rejected(self):
        for changes in (
            {"rights_status": "maybe"}, {"source_type": "unknown"}, {"source_ref": None},
            {"reference_analysis_allowed": 1}, {"training_allowed": True},
            {"training_allowed": True, "rights_status": "confirmed"}, {"rights_status": "denied"},
            {"extra": True},
        ):
            with self.subTest(changes=changes):
                write_inventory(self.path, source(**changes))
                with self.assertRaises(InventoryError):
                    load_inventory(self.path)

    def test_invalid_inventory_shape_and_duplicate_keys(self):
        for payload in (b"[]", b'{"schema_version":true,"sources":[]}',
                        b'{"schema_version":1,"schema_version":1,"sources":[]}'):
            self.path.write_bytes(payload)
            with self.assertRaises(InventoryError):
                load_inventory(self.path)
        row = source()
        del row["training_allowed"]
        write_inventory(self.path, row)
        with self.assertRaisesRegex(InventoryError, "training_allowed"):
            load_inventory(self.path)

    def test_traversal_and_windows_aliases_are_rejected(self):
        for relative_path in (
            "../clip.mp4", "/clip.mp4", r"C:\clip.mp4", r"raw\clip.mp4",
            "raw//clip.mp4", "raw/./clip.mp4", "clip.mp4:stream", "AUX.mp4",
        ):
            with self.subTest(relative_path=relative_path):
                write_inventory(self.path, source(relative_path=relative_path))
                with self.assertRaises(InventoryError):
                    load_inventory(self.path)

    def test_link_escape_is_rejected(self):
        inputs = self.root / "raw"
        outside = self.root / "outside"
        inputs.mkdir()
        outside.mkdir()
        link = inputs / "escape"
        try:
            link.symlink_to(outside, target_is_directory=True)
        except OSError:
            if sys.platform != "win32":
                raise
            subprocess.run(["cmd.exe", "/d", "/c", "mklink", "/J", str(link), str(outside)],
                           check=True, capture_output=True)
        with self.assertRaisesRegex(InventoryError, "symbolic link or junction"):
            resolve_source_path(inputs, "escape/clip.mp4")
        self.assertTrue(outside.is_dir())

    def test_manifest_header_validation(self):
        toolchain = {name: {"sha256": "0" * 64, "version": "synthetic"} for name in ("ffmpeg", "ffprobe")}
        empty = ProcessingManifest(toolchain, "0" * 64, (), (), (), (), "passed")
        validate_manifest(empty)
        for invalid in (replace(empty, configuration_fingerprint="wrong"),
                        replace(empty, validation_status="partial"),
                        replace(empty, schema_version=2)):
            with self.assertRaises(ValueError):
                validate_manifest(invalid)
        self.assertEqual(json.loads(canonical_json({"b": 2, "a": 1})), {"a": 1, "b": 2})


class ShotRecordTests(unittest.TestCase):
    def setUp(self):
        from recut_dataset.records import VideoMetadata, ShotRecord, MotionEvidence, shot_id_for, video_id_for

        self.content = "a" * 64
        self.metadata = VideoMetadata("mp4", 1000, "h264", 64, 48, "10/1", "10/1",
                                      "1/1000", 0, 10, 500, None, "1/1", False)
        self.proposal = ShotRecord(shot_id_for(self.content, 0, 0, 1000), video_id_for(self.content),
                                   self.content, 0, 1000, "1/1000", "automatic_proposal",
                                   "pending_review", None, MotionEvidence(0, None, None, None))

    def test_shot_identity_and_half_open_reference_membership(self):
        from recut_dataset.records import FrameReference, artifact_path_for, validate_shots

        validate_shots((self.proposal,), self.content, self.metadata)
        frame = FrameReference(self.proposal.video_id, 5, 1000, "1/1000",
                               artifact_path_for("b" * 64), 64, 48, "b" * 64)
        approved = replace(self.proposal, review_status="approved", boundary_origin="human_approved",
                           reference_frame=frame)
        validate_shots((approved,), self.content, self.metadata)
        with self.assertRaises(ValueError):
            validate_shots((replace(approved, reference_frame=replace(frame, pts=1500)),),
                           self.content, self.metadata)
        with self.assertRaises(ValueError):
            validate_shots((replace(self.proposal, end_tick=1001),), self.content, self.metadata)

    def test_review_identity_provenance_and_overlap(self):
        from recut_dataset.records import apply_shot_review, shot_id_for

        second = replace(self.proposal, shot_id=shot_id_for(self.content, 0, 500, 1000),
                         start_tick=500)
        first = replace(self.proposal, shot_id=shot_id_for(self.content, 0, 0, 500), end_tick=500)
        review = {"video_id": first.video_id, "source_content_sha256": self.content, "stream_index": 0,
                  "analysis_digest": "c" * 64, "reviewer_id": "fixture", "reviewed_at": "2026-11-18T00:00:00Z",
                  "evidence_ref": "known synthetic timeline", "decisions": [
                      {"proposal_id": first.shot_id, "decision": "approve", "start_tick": 0,
                       "end_tick": 500, "target_tick": None},
                      {"proposal_id": second.shot_id, "decision": "adjust", "start_tick": 400,
                       "end_tick": 1000, "target_tick": None}]}
        with self.assertRaisesRegex(ValueError, "overlap"):
            apply_shot_review((first, second), review, "c" * 64, self.metadata)
        review["decisions"][1]["start_tick"] = 500
        result, _ = apply_shot_review((first, second), review, "c" * 64, self.metadata)
        self.assertEqual([row.review_status for row in result], ["approved", "approved"])
        for changes in ({"source_content_sha256": "d" * 64}, {"stream_index": 1},
                        {"analysis_digest": "d" * 64}, {"reviewer_id": None}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                apply_shot_review((first, second), {**review, **changes}, "c" * 64, self.metadata)


class ManualBoundaryTests(unittest.TestCase):
    def setUp(self):
        from recut_dataset.records import VideoMetadata, ShotRecord, MotionEvidence, shot_id_for, video_id_for

        self.content = "a" * 64
        self.metadata = VideoMetadata("mp4", 1000, "h264", 64, 48, "10/1", "10/1",
                                      "1/1000", 0, 10, 500, None, "1/1", False)
        self.timestamps = tuple(range(500, 1500, 100))
        self.proposals = tuple(ShotRecord(
            shot_id_for(self.content, 0, start, end), video_id_for(self.content), self.content,
            start, end, "1/1000", "automatic_proposal", "pending_review", None,
            MotionEvidence(0, None, None, None),
        ) for start, end in ((0, 500), (500, 1000)))

    def review(self):
        from recut_dataset.records import boundary_review_template

        legacy = {
            "video_id": self.proposals[0].video_id, "source_content_sha256": self.content,
            "stream_index": 0, "analysis_digest": "c" * 64,
            "reviewer_id": None, "reviewed_at": None, "evidence_ref": None,
            "decisions": [{"proposal_id": s.shot_id, "decision": "pending_review",
                           "start_tick": s.start_tick, "end_tick": s.end_tick, "target_tick": None}
                          for s in self.proposals],
        }
        row = boundary_review_template(legacy, self.metadata)
        row.update(review_schema_version=2, review_status="completed", reviewer_id="synthetic reviewer",
                   reviewed_at="2026-11-18T10:00:00Z", evidence_ref="known synthetic frame sequence")
        for decision in row["boundary_decisions"]:
            decision["decision"] = "approve"
        return row

    def manual(self, tick, decision="approve"):
        return {"tick": tick, "decision": decision, "transition_type": "abrupt_cut",
                "reason": "synthetic missed cut"}

    def apply(self, row):
        from recut_dataset.records import apply_shot_review

        return apply_shot_review(self.proposals, row, "c" * 64, self.metadata, self.timestamps)

    def test_valid_missed_boundary_inserts_without_a_proposal_id(self):
        row = self.review()
        row["manual_boundaries"] = [self.manual(200)]
        shots, targets = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 200), (200, 500), (500, 1000)])
        self.assertTrue(all(s.review_status == "approved" for s in shots))
        self.assertEqual(len(targets), 3)
        self.assertEqual(shots[0].boundary_origin, "human_added")

    def test_two_manual_boundaries_have_order_independent_identities(self):
        from recut_dataset.records import canonical_json
        from dataclasses import asdict

        row = self.review()
        row["manual_boundaries"] = [self.manual(300), self.manual(100)]
        first, _ = self.apply(row)
        row["manual_boundaries"].reverse()
        second, _ = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in first],
                         [(0, 100), (100, 300), (300, 500), (500, 1000)])
        self.assertEqual(canonical_json([asdict(s) for s in first]),
                         canonical_json([asdict(s) for s in second]))

    def test_rejected_existing_boundary_merges_intervals(self):
        row = self.review()
        row["boundary_decisions"][0]["decision"] = "reject"
        shots, _ = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 1000)])
        row["manual_boundaries"] = [self.manual(200)]
        shots, _ = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 200), (200, 1000)])

    def test_adjustment_plus_manual_addition_and_reference_override(self):
        row = self.review()
        row["boundary_decisions"][0].update(decision="adjust", tick=600)
        row["manual_boundaries"] = [self.manual(200)]
        row["reference_targets"] = [{"start_tick": 200, "end_tick": 600, "target_tick": 400}]
        shots, targets = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 200), (200, 600), (600, 1000)])
        self.assertEqual(targets[shots[1].shot_id], 400)
        self.assertEqual(shots[-1].boundary_origin, "human_adjusted")

    def test_invalid_duplicate_conflicting_or_unaligned_boundaries(self):
        for tick in (0, 1000, -1, 1001, 250, True, 200.0, "200"):
            with self.subTest(tick=tick), self.assertRaises(ValueError):
                row = self.review()
                row["manual_boundaries"] = [self.manual(tick)]
                self.apply(row)
        for additions in ([self.manual(200), self.manual(200)],
                          [self.manual(200), self.manual(200, "reject")],
                          [self.manual(500)]):
            with self.subTest(additions=additions), self.assertRaises(ValueError):
                row = self.review()
                row["manual_boundaries"] = additions
                self.apply(row)
        row = self.review()
        row["boundary_decisions"][0].update(decision="adjust", tick=200)
        row["manual_boundaries"] = [self.manual(200)]
        with self.assertRaisesRegex(ValueError, "duplicate effective"):
            self.apply(row)
        row = self.review()
        row["boundary_decisions"] *= 2
        with self.assertRaises(ValueError):
            self.apply(row)

    def test_invalid_provenance_source_stream_timebase_and_analysis(self):
        for changes in (
            {"source_content_sha256": "invalid"}, {"source_content_sha256": "b" * 64},
            {"video_id": "sha256:" + "b" * 64}, {"stream_index": 1}, {"stream_index": False},
            {"analysis_digest": "d" * 64}, {"time_base": "1/90000"},
            {"reviewer_id": ""}, {"evidence_ref": None},
            {"reviewed_at": "not a date"}, {"reviewed_at": "2026-11-18T10:00:00"},
        ):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.apply({**self.review(), **changes})

    def test_pending_decisions_and_manual_rejections_never_autoapprove(self):
        row = self.review()
        row["review_status"] = "pending_review"
        row["boundary_decisions"][0]["decision"] = "pending_review"
        row["manual_boundaries"] = [self.manual(200), self.manual(300, "pending_review"),
                                    self.manual(400, "reject")]
        shots, targets = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 200), (200, 500), (500, 1000)])
        self.assertTrue(all(s.review_status == "pending_review" for s in shots))
        self.assertEqual(targets, {})
        row["review_status"] = "completed"
        with self.assertRaisesRegex(ValueError, "pending boundary"):
            self.apply(row)
        row = self.review()
        row.update(review_status="pending_review", reviewer_id=None, reviewed_at=None, evidence_ref=None)
        row["boundary_decisions"][0]["decision"] = "pending_review"
        row["manual_boundaries"] = [self.manual(200, "pending_review")]
        with self.assertRaisesRegex(ValueError, "reviewer identity"):
            self.apply(row)

    def test_vfr_alignment_uses_actual_source_pts(self):
        from recut_dataset.records import apply_shot_review,shot_id_for

        self.metadata = replace(self.metadata, first_pts=2250, duration_ticks=1400, frame_count=6)
        self.timestamps = (2250, 2350, 2550, 2850, 3250, 3550)
        self.proposals = tuple(replace(
            self.proposals[0], start_tick=start, end_tick=end,
            shot_id=shot_id_for(self.content, 0, start, end),
        ) for start,end in ((0, 600), (600, 1400)))
        row = self.review()
        row["manual_boundaries"] = [self.manual(300)]
        shots, _ = self.apply(row)
        self.assertEqual([(s.start_tick, s.end_tick) for s in shots], [(0, 300), (300, 600), (600, 1400)])
        row["manual_boundaries"] = [self.manual(200)]
        with self.assertRaisesRegex(ValueError, "source frame PTS"):
            self.apply(row)
        with self.assertRaisesRegex(ValueError, "verified source PTS"):
            apply_shot_review(self.proposals, self.review(), "c" * 64, self.metadata)

    def test_ambiguous_duplicate_source_pts_are_rejected(self):
        self.timestamps = (500, 600, 700, 700, 900, 1000, 1100, 1200, 1300, 1400)
        row = self.review()
        row["manual_boundaries"] = [self.manual(200)]
        with self.assertRaisesRegex(ValueError, "source frame PTS"):
            self.apply(row)
