from copy import deepcopy
from dataclasses import asdict
from fractions import Fraction
import csv
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from recut_dataset.quality_review import (rank_candidates, select_shortlist, temporal_plan,
    import_decisions, decision_schema, _immutable, _frames, audit_candidates, run_review)
from recut_dataset.records import canonical_json, fingerprint, VideoMetadata
from recut_dataset.media import Limits, Probe, discover_tools, probe_video
from recut_dataset.training import _normalized, validate_snapshot
from test_media import make_clip
import test_curation


def candidate(identity="clip-one", source="a" * 64):
    return {"clip_id": identity, "source_sha256": source, "status": "PASSED",
            "existing_category": "PRODUCT_HERO", "preview_frames": [{"path": "one.png"}],
            "source_frames": [], "preview_sheet": "sheet.png", "source_sheet": "source.png"}


def observation(**changes):
    return {"actor_kind": "agent", "reviewer": "Test agent; no human approval", "evidence_refs": ["one.png"],
            "category": "PRODUCT_HERO", "recommendation": "SHORTLIST", "notes": "Synthetic evidence",
            "rubric": {"beauty_relevance": "STRONG", "technical_quality": "USABLE"},
            "caption": "A synthetic bottle stands against a plain background.", **changes}


def source(intervals=None, timestamps=None):
    pts = timestamps or list(range(0, 3000, 10))
    return {"metadata": {"first_pts": 0, "duration_ticks": 3000, "time_base": "1/1000"},
            "timestamps": pts, "shot_candidates": intervals or [{"start_frame": 0, "end_frame_exclusive": len(pts)}]}


def sample(end=300):
    return {"clip_id": "clip-one", "start_frame": 0, "end_frame_exclusive": end,
            "media_metadata": {"frame_count": 25}, "normalization_configuration": {"width": 448, "height": 800, "frames": 25}}


class RankingTests(unittest.TestCase):
    def test_ranking_is_order_independent_with_stable_ties(self):
        rows = [candidate("clip-b"), candidate("clip-a")]
        obs = {r["clip_id"]: observation() for r in rows}
        self.assertEqual(rank_candidates(rows, obs), rank_candidates(list(reversed(rows)), obs))
        self.assertEqual(rank_candidates(rows, obs)[0]["clip_id"], "clip-a")

    def test_missing_evidence_is_unknown_and_gives_no_positive_score(self):
        row = rank_candidates([candidate()], {})[0]
        self.assertEqual(row["heuristic_score"], 0)
        self.assertTrue(all(v == "UNKNOWN" for v in row["rubric"].values()))
        self.assertEqual(select_shortlist([row]), [])

    def test_source_diversity_cap_never_fills_with_weak_candidates(self):
        rows = [candidate(f"clip-{n}") for n in range(6)] + [candidate("clip-other", "b" * 64)]
        obs = {r["clip_id"]: observation() for r in rows}
        selected = select_shortlist(rank_candidates(rows, obs), maximum=30, per_source=2)
        self.assertEqual(len(selected), 3)

    def test_agent_proposals_never_become_human_semantics(self):
        row = rank_candidates([candidate()], {"clip-one": observation()})[0]
        self.assertEqual(row["semantic_status"], "AGENT_REVIEWED")
        self.assertNotIn("HUMAN_APPROVED", str(row))

    def test_invalid_or_unbound_evidence_and_weights_are_rejected(self):
        for obs in (observation(evidence_refs=["other.png"]), observation(actor_kind="human"), observation(category="WINNER")):
            with self.assertRaises(ValueError):rank_candidates([candidate()], {"clip-one": obs})
        with self.assertRaises(ValueError):rank_candidates([candidate()], {}, {"score": 1})

    def test_rejection_and_failed_decode_cannot_enter_shortlist(self):
        rows = [candidate("bad"), {**candidate("failed"), "status": "FAILED"}]
        obs = {"bad": observation(recommendation="REJECT"), "failed": observation()}
        self.assertEqual(select_shortlist(rank_candidates(rows, obs)), [])


class TemporalTests(unittest.TestCase):
    def test_long_single_shot_uses_65_real_frames_without_retime(self):
        plan = temporal_plan(sample(), source(), sampled_continuity=True)
        self.assertEqual(plan["new_frame_count"], 65)
        self.assertFalse(plan["retime"] or plan["frozen_frame_padding"])

    def test_short_clip_is_retained_instead_of_padded(self):
        self.assertEqual(temporal_plan(sample(110), source())["new_frame_count"], 25)

    def test_49_frame_choice_uses_actual_pts_duration(self):
        self.assertEqual(temporal_plan(sample(210), source(), sampled_continuity=True)["new_frame_count"], 49)

    def test_cross_shot_extension_is_declined(self):
        s = source(intervals=[{"start_frame": 0, "end_frame_exclusive": 100}, {"start_frame": 100, "end_frame_exclusive": 300}])
        self.assertEqual(temporal_plan(sample(), s, sampled_continuity=True)["new_frame_count"], 25)

    def test_vfr_gap_declines_artificial_repeated_frame_extension(self):
        s = source(timestamps=list(range(0, 1000, 10)) + list(range(1500, 3000, 10)))
        self.assertEqual(temporal_plan(sample(len(s["timestamps"])), s, sampled_continuity=True)["new_frame_count"], 25)

    def test_missing_visual_continuity_never_earns_extension(self):
        self.assertEqual(temporal_plan(sample(), source())["new_frame_count"], 25)

    def test_invalid_frame_boundaries_fail(self):
        for end in (0, 301, -1):
            with self.assertRaises(ValueError):temporal_plan(sample(end), source())


class DecisionTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="r14-")))
        self.row = {"clip_id": "clip-one", "caption": {"text": "Agent proposed text", "human_review_status": "pending"},
            "original_metadata": {"duration_ticks": 3000, "time_base": "1/1000"},
            "source_timing": {"start_seconds": "0", "end_seconds_exclusive": "2"}}
        body = {"source_snapshot_digest": "a" * 64, "clips": [self.row]}
        self.package = {**body, "review_digest": fingerprint(body)}
        self.path = self.root / "package.json";self.path.write_bytes(canonical_json(self.package))
        self.decisions = self.root / "decisions.json"
        self.d = {"clip_id": "clip-one", "source_snapshot_digest": "a" * 64,
            "review_package_digest": self.package["review_digest"], "reviewer": "Fixture human",
            "reviewer_kind": "human", "decided_at": "2026-11-22T12:00:00+07:00", "revision_id": "r1",
            "decision": "ACCEPT", "category": "PRODUCT_HERO", "caption": "Human verified synthetic bottle.",
            "caption_status": "HUMAN_APPROVED", "start_seconds": "0", "end_seconds": "2"}

    def execute(self, decisions):
        self.decisions.write_bytes(canonical_json({"schema_version": 1, "decisions": decisions}))
        return import_decisions(self.path, self.decisions, self.root / "out" / "results.json", human_reviewer="Fixture human")

    def test_explicit_acceptance_keeps_training_publication_gated(self):
        result = self.execute([self.d])
        self.assertEqual(result["human_approved_clips"], 1)
        self.assertEqual(result["training_ready_clips"], 0)
        self.assertEqual(result["clips"][0]["previous_caption"], self.row["caption"])

    def test_no_decisions_never_silently_approve(self):
        result = self.execute([])
        self.assertEqual(result["human_approved_clips"], 0)
        self.assertEqual(result["clips"][0]["review_status"], "NEEDS_REVIEW")

    def test_agent_proposal_cannot_be_imported_as_human(self):
        with self.assertRaises(ValueError):self.execute([{**self.d, "reviewer_kind": "agent"}])

    def test_unknown_ids_categories_references_and_missing_fields_rejected(self):
        for key, value in (("clip_id", "unknown"), ("category", "WINNER"), ("source_snapshot_digest", "b" * 64),
                           ("review_package_digest", "bad"), ("reviewer", ""), ("revision_id", "")):
            with self.subTest(key=key), self.assertRaises(ValueError):self.execute([{**self.d, key: value}])

    def test_invalid_intervals_and_naive_timestamps_rejected(self):
        for edits in ({"start_seconds": "2", "end_seconds": "1"}, {"end_seconds": "4"},
                      {"decided_at": "2026-11-22T12:00:00"}, {"end_seconds": "NaN"}):
            with self.assertRaises(ValueError):self.execute([{**self.d, **edits}])

    def test_caption_approval_required_for_acceptance(self):
        for edits in ({"caption": ""}, {"caption_status": "AGENT_PROPOSED"}):
            with self.assertRaises(ValueError):self.execute([{**self.d, **edits}])

    def test_interval_edits_require_new_validated_media(self):
        with self.assertRaises(ValueError):self.execute([{**self.d, "end_seconds": "5/2"}])
        result = self.execute([{**self.d, "end_seconds": "5/2", "decision": "NEEDS_ADJUSTMENT"}])
        self.assertEqual(result["human_approved_clips"], 0)

    def test_conflicting_duplicates_rejected_and_identical_ones_idempotent(self):
        with self.assertRaises(ValueError):self.execute([self.d, {**self.d, "decision": "REJECT"}])
        self.assertEqual(self.execute([self.d, self.d])["human_approved_clips"], 1)

    def test_json_csv_parity_and_pending_csv_rows(self):
        self.decisions = self.root / "decisions.csv"
        stream = io.StringIO(newline="");writer = csv.DictWriter(stream, fieldnames=list(decision_schema()["properties"]["decisions"]["items"]["properties"]))
        writer.writeheader();writer.writerow(self.d)
        self.decisions.write_text(stream.getvalue(), encoding="utf-8")
        result = import_decisions(self.path, self.decisions, self.root / "out" / "results.json", human_reviewer="Fixture human")
        self.assertEqual(result["human_approved_clips"], 1)

    def test_package_and_import_outputs_are_immutable(self):
        self.execute([self.d])
        with self.assertRaisesRegex(ValueError, "immutable"):self.execute([{**self.d, "decision": "REJECT"}])
        self.package["source_snapshot_digest"] = "b" * 64;self.path.write_bytes(canonical_json(self.package))
        with self.assertRaisesRegex(ValueError, "integrity"):self.execute([])

    def test_blank_template_is_pending_but_unknown_blank_identity_is_rejected(self):
        pending = {"clip_id": "clip-one", "source_snapshot_digest": "a" * 64,
                   "review_package_digest": self.package["review_digest"], "decision": ""}
        self.assertEqual(self.execute([pending])["human_approved_clips"], 0)
        with self.assertRaises(ValueError):self.execute([{**pending, "clip_id": "unknown"}])

    def test_csv_duplicate_headers_are_rejected(self):
        self.decisions = self.root / "decisions.csv"
        self.decisions.write_text("clip_id,clip_id\nclip-one,unknown\n", encoding="utf-8")
        with self.assertRaises(ValueError):
            import_decisions(self.path, self.decisions, self.root / "out" / "results.json", human_reviewer="Fixture human")

    def test_import_cannot_publish_into_raw_source_directory(self):
        raw = self.root / "raw";raw.mkdir();media = raw / "original.mp4";media.write_bytes(b"immutable source fixture")
        self.row["source_video_path"] = str(media)
        body = {"source_snapshot_digest": "a" * 64, "clips": [self.row]}
        self.package = {**body, "review_digest": fingerprint(body)}
        self.path.write_bytes(canonical_json(self.package))
        self.decisions.write_bytes(canonical_json({"schema_version": 1, "decisions": []}))
        with self.assertRaisesRegex(ValueError, "overlaps source"):
            import_decisions(self.path, self.decisions, raw / "decisions.json", human_reviewer="Fixture human")
        self.assertEqual(sorted(p.name for p in raw.iterdir()), ["original.mp4"])


class MediaExecutionTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="r14-")))
        self.media = make_clip(self.root / "source.mp4", repeat=3)
        self.tools = discover_tools();self.probe = probe_video(self.media, self.tools)
        self.source = {"content_sha256": "f" * 64, "metadata": asdict(self.probe.metadata), "timestamps": list(self.probe.timestamps)}
        self.cache = self.root / "cache"
        for name in ("normalized", "staging", "evidence", "frames"):(self.cache / name).mkdir(parents=True, exist_ok=True)
        self.clip = {"start_frame": 0, "end_frame_exclusive": len(self.probe.timestamps)}
        self.config = {"width": 64, "height": 96, "frames": 25, "fps": "24/1", "fit": "contain_pad", "audio": "drop",
                       "temporal_policy": "head_window_no_retime", "short_policy": "exclude"}

    def test_frame_evidence_cache_reuse_and_corruption_recovery(self):
        first, reused = _frames(self.media, self.probe, (0, 2), self.cache, self.tools, Limits())
        self.assertFalse(reused)
        with patch("recut_dataset.quality_review.decode_and_extract", side_effect=AssertionError("should reuse")):
            self.assertTrue(_frames(self.media, self.probe, (0, 2), self.cache, self.tools, Limits())[1])
        Path(first[0]["path"]).write_bytes(b"corrupt")
        self.assertFalse(_frames(self.media, self.probe, (0, 2), self.cache, self.tools, Limits())[1])

    def test_caption_changes_do_not_encode_and_boundaries_invalidate(self):
        before = (self.media.read_bytes(), self.media.stat().st_mtime_ns)
        first, _ = _normalized(self.media, self.source, self.clip, self.config, self.cache, self.tools, Limits())
        with patch("recut_dataset.training.normalize_clip", side_effect=AssertionError("caption must not encode")):
            self.assertTrue(_normalized(self.media, self.source, {**self.clip, "caption": "Changed text"}, self.config,
                self.cache, self.tools, Limits())[1])
        second, reused = _normalized(self.media, self.source, {**self.clip, "start_frame": 1}, self.config,
            self.cache, self.tools, Limits())
        self.assertFalse(reused);self.assertNotEqual(first["processing_key"], second["processing_key"])
        self.assertEqual(before, (self.media.read_bytes(), self.media.stat().st_mtime_ns))


class ReviewExecutionTests(unittest.TestCase):
    def setUp(self):
        self.fixture = test_curation.CurationExecutionTests()
        with patch("test_media.COLORS", ((120, 80, 40),) * 6):
            self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        result = self.fixture.run_curation(True)
        self.snapshot = Path(result["preparation"]["snapshot"])
        self.root = self.fixture.root / "review"
        self.font = Path("C:/Windows/Fonts/arial.ttf")
        if not self.font.exists():self.skipTest("Explicit installed test font unavailable")

    def test_real_package_snapshot_normalization_resume_and_input_preservation(self):
        original = self.snapshot.read_bytes()
        audit = audit_candidates(self.snapshot, self.fixture.output, self.root, self.font)
        row = audit["audit"]["clips"][0]
        obs = observation(evidence_refs=[row["source_sheet"]])
        obs_file = self.fixture.root / "observations.json"
        obs_file.write_bytes(canonical_json({"source_snapshot_digest": audit["audit"]["source_snapshot_digest"],
                                             "clips": {row["clip_id"]: obs}}))
        first = run_review(self.snapshot, self.fixture.output, self.root, self.font, observations_file=obs_file)
        self.assertEqual(first["shortlisted"], 1)
        self.assertEqual(first["failures"], [])
        with self.assertRaisesRegex(ValueError, "not a training dataset"):validate_snapshot(Path(first["snapshot"]))
        media = list((self.root / Path(first["snapshot"]).parent.name / "media").glob("*.mp4"))
        before = {p: (p.read_bytes(), p.stat().st_mtime_ns) for p in media}
        with patch("recut_dataset.training.normalize_clip", side_effect=AssertionError("must reuse")):
            second = run_review(self.snapshot, self.fixture.output, self.root, self.font, observations_file=obs_file)
        self.assertGreater(second["cache_hits"], 0)
        self.assertEqual(before, {p: (p.read_bytes(), p.stat().st_mtime_ns) for p in media})
        self.assertEqual(self.snapshot.read_bytes(), original)
        self.assertIn("does not save browser edits", (self.root / "review-guide.html").read_text())

    def test_per_clip_probe_failure_is_reported_without_success_count(self):
        with patch("recut_dataset.quality_review.probe_video", side_effect=ValueError("injected decode metadata failure")):
            result = audit_candidates(self.snapshot, self.fixture.output, self.root, self.font)
        self.assertEqual(len(result["failures"]), 1)
        self.assertEqual(result["audit"]["clips"][0]["status"], "FAILED")
        recovered = audit_candidates(self.snapshot, self.fixture.output, self.root, self.font)
        self.assertEqual(recovered["audit"]["clips"][0]["status"], "PASSED")
        self.assertEqual(len(list((self.root / "audits").glob("*.json"))), 2)

    def test_overlapping_raw_or_prior_output_rejected_before_creation(self):
        for target in (self.fixture.raw / "review-output", self.fixture.output / "review-output"):
            with self.assertRaises(ValueError):
                audit_candidates(self.snapshot, self.fixture.output, target, self.font)
            self.assertFalse(target.exists())
