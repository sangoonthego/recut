from copy import deepcopy
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from recut_dataset import curation
from recut_dataset.curation import (apply_selection, build_candidates, category_coverage,
                                    curate_corpus, acquisition_targets)
from recut_dataset.records import canonical_json, fingerprint
from recut_dataset.training import validate_caption, validate_snapshot
from recut_dataset.workflow import Config, run_audit
from test_media import make_clip


def technical_source():
    return {"content_sha256": "a" * 64, "metadata": {"first_pts": 100, "duration_ticks": 3000,
        "time_base": "1/1000", "width": 720, "height": 1280},
        "timestamps": [100 + n * 100 for n in range(30)],
        "shot_origin": "technical proposal; pending", "shot_candidates": [{"start_frame": 0, "end_frame_exclusive": 30}]}


def quality():
    return {"black_intervals_seconds": [], "frozen_intervals_seconds": []}


def pending_selection(**updates):
    return {"category": "PRODUCT_HERO", "semantic_status": "NEEDS_REVIEW", "selection_status": "CANDIDATE",
        "selection_reason": "Explicit synthetic technical selection; semantic label remains pending",
        "semantic_evidence": {"kind": "agent_visual_inspection", "reviewer": "synthetic agent",
                              "evidence_refs": ["synthetic frame evidence"]}, **updates}


class CurationContractTests(unittest.TestCase):
    def candidate(self):
        return build_candidates(technical_source(), quality(), [])[0]

    def test_actual_source_relative_timing_and_stable_identity(self):
        c = self.candidate()
        self.assertEqual((c["start_tick"], c["end_tick_exclusive"]), (0, 3000))
        self.assertEqual(c["duration_seconds"], "3")
        self.assertEqual(c, self.candidate())

    def test_vfr_frames_use_pts_instead_of_fixed_fps(self):
        s = technical_source(); s["timestamps"] = [100, 250, 400, 900, 1300, 2100]
        s["shot_candidates"][0]["end_frame_exclusive"] = 6
        c = build_candidates(s, quality(), [])[0]
        self.assertEqual(c["end_frame_exclusive"], 6)
        self.assertEqual(c["end_seconds_exclusive"], "3")

    def test_short_fragment_is_rejected_without_frame_padding(self):
        s = technical_source();s["shot_candidates"] = [{"start_frame": 0, "end_frame_exclusive": 3}]
        self.assertIn("TOO_SHORT_WITHOUT_FREEZE_PADDING", build_candidates(s, quality(), [])[0]["technical_rejections"])

    def test_long_proposals_are_bounded_without_overlapping_windows(self):
        c = build_candidates(technical_source(), quality(), [], maximum=Fraction(3, 2))
        self.assertEqual([(r["start_frame"], r["end_frame_exclusive"]) for r in c], [(0, 15), (15, 30)])

    def test_black_evidence_rejects_but_static_product_evidence_does_not(self):
        q = quality();q["frozen_intervals_seconds"] = [["0", "3"]]
        self.assertEqual(build_candidates(technical_source(), q, [])[0]["technical_rejections"], [])
        q["black_intervals_seconds"] = [["0", "2"]]
        self.assertIn("EXCESSIVE_DETECTED_BLACK_INTERVAL", build_candidates(technical_source(), q, [])[0]["technical_rejections"])

    def test_source_resolution_policy_is_explicit(self):
        s = technical_source();s["metadata"]["width"] = 240
        self.assertIn("BELOW_CONFIGURED_SOURCE_RESOLUTION", build_candidates(s, quality(), [])[0]["technical_rejections"])

    def test_agent_hypothesis_cannot_be_marked_verified(self):
        with self.assertRaisesRegex(ValueError, "human review"):
            apply_selection(self.candidate(), pending_selection(semantic_status="VERIFIED"))

    def test_semantic_label_requires_attributed_evidence(self):
        with self.assertRaises(ValueError):
            apply_selection(self.candidate(), pending_selection(semantic_evidence={}))

    def test_unknown_category_is_rejected(self):
        with self.assertRaises(ValueError):
            apply_selection(self.candidate(), pending_selection(category="HIGH_CONVERTING"))

    def test_accepted_status_requires_human_approved_caption(self):
        with self.assertRaises(ValueError):
            apply_selection(self.candidate(), pending_selection(selection_status="REVIEWED_ACCEPTED"))

    def test_end_card_cannot_be_normalized_into_beauty_set(self):
        with self.assertRaises(ValueError):
            apply_selection(self.candidate(), pending_selection(category="END_CARD_OR_CTA", normalize=True))

    def test_technical_rejection_cannot_be_silently_upgraded(self):
        c = self.candidate(); c["technical_rejections"] = ["TOO_SHORT_WITHOUT_FREEZE_PADDING"]
        with self.assertRaises(ValueError):apply_selection(c, pending_selection())

    def test_unreviewed_caption_is_explicitly_empty_and_strict_validation_rejects_it(self):
        row = apply_selection(self.candidate(), pending_selection())
        self.assertIsNone(row["caption"]["text"])
        validate_caption(row["caption"], allow_pending=True)
        with self.assertRaises(ValueError):validate_caption(row["caption"])

    def test_coverage_keeps_hypotheses_separate_from_reviewed_ground_truth(self):
        row = apply_selection(self.candidate(), pending_selection())
        r = next(r for r in category_coverage([row])["categories"] if r["category"] == "PRODUCT_HERO")
        self.assertEqual((r["candidate_clips"], r["pending_semantic_review"], r["semantically_verified_clips"]), (1, 1, 0))
        self.assertEqual((r["candidate_seconds"], r["accepted_seconds"]), ("3", "0"))

    def test_gap_targets_are_conditional_proposals_and_have_no_fabricated_urls(self):
        targets = acquisition_targets(category_coverage([self.candidate()]))
        self.assertEqual(len(targets["priorities"]), 5)
        self.assertTrue(all(r["verified_existing_clips"] == 0 and "TODO VERIFY" in r["can_current_sources_fill_gap"]
                            for r in targets["priorities"]))


class CurationExecutionTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-curation-"))).resolve()
        self.raw = self.root / "raw";self.raw.mkdir()
        self.media = make_clip(self.raw / "one.mp4", repeat=3)
        (self.raw / "alias.mp4").write_bytes(self.media.read_bytes())
        inventory = {"schema_version": 1, "sources": [{"source_id": name, "relative_path": filename,
            "source_type": "local_file", "source_ref": "synthetic known pixels", "rights_status": "unknown",
            "reference_analysis_allowed": True, "training_allowed": False}
            for name, filename in (("one", "one.mp4"), ("alias", "alias.mp4"))]}
        self.inventory = self.root / "inventory.json"; self.inventory.write_bytes(canonical_json(inventory))
        self.audit = run_audit(Config(self.raw, self.inventory, self.root / "audit"))
        self.digest = sha256(self.media.read_bytes()).hexdigest()
        self.config = {"schema_version": 1, "minimum_short_edge": 32,
            "inputs": [{"input_root": str(self.raw), "manifest": str(self.audit.manifest_path)}]}
        self.config_file = self.root / "config.json";self.config_file.write_bytes(canonical_json(self.config))
        self.output = self.root / "curation"
        attestation = {"schema_version": 1, "kind": "user_attestation", "attestation_id": "test-curation-authority",
            "training_allowed": True, "source_sha256": [self.digest], "statement": "Synthetic fixture authorization",
            "authority_ref": "test fixture"}
        (self.root / "attestation.json").write_bytes(canonical_json(attestation))
        self.selection = {"schema_version": 1, "dataset_version": "curation-v1", "attestation_file": "attestation.json",
            "normalization": {"width": 64, "height": 96, "frames": 25, "fps": "24/1", "fit": "contain_pad",
                "audio": "drop", "temporal_policy": "head_window_no_retime", "short_policy": "exclude"},
            "shot_policy": "reviewed_multi_shot", "clips": [{**pending_selection(normalize=True),
                "source_sha256": self.digest, "start_frame": 2, "end_frame_exclusive": 16,
                "manual_interval": True, "review_state": "reviewed"}]}
        self.selection_file = self.root / "selection.json"

    def run_curation(self, selected=False):
        self.selection_file.write_bytes(canonical_json(self.selection))
        return curate_corpus(self.config_file, self.output, selection_file=self.selection_file if selected else None)

    def test_inventory_deduplicates_aliases_and_preserves_raw_source_identity(self):
        before = (self.media.read_bytes(), self.media.stat().st_mtime_ns)
        result = self.run_curation()
        inventory = json.loads((self.output / "corpus-inventory.json").read_bytes())
        self.assertEqual((inventory["unique_priority_sources"], inventory["priority_source_aliases"], inventory["exact_duplicate_groups"]), (1, 2, 1))
        self.assertEqual(result["priority_sources_screened"], 1)
        self.assertEqual(before, (self.media.read_bytes(), self.media.stat().st_mtime_ns))

    def test_candidate_normalization_snapshot_and_all_caches_reuse(self):
        first = self.run_curation(True)
        snapshot = Path(first["preparation"]["snapshot"])
        document = validate_snapshot(snapshot, allow_candidates=True)
        with self.assertRaisesRegex(ValueError, "not a training dataset"):validate_snapshot(snapshot)
        self.assertEqual(document["samples"][0]["media_metadata"]["frame_count"], 25)
        self.assertEqual(document["samples"][0]["source_sha256"], self.digest)
        self.assertFalse(document["samples"][0]["training_ready"])
        self.assertEqual(document["samples"][0]["caption"]["human_review_status"], "pending")
        before = snapshot.read_bytes()
        with patch.object(curation, "_run", side_effect=AssertionError("screen cache must be reused")):
            second = self.run_curation(True)
        self.assertEqual((second["source_cache_hits"], second["quality_cache_hits"], second["preparation"]["reused_clips"]), (1, 1, 1))
        self.assertEqual(before, snapshot.read_bytes())

    def test_corrupted_normalization_is_rebuilt_without_mutating_previous_snapshot(self):
        first = self.run_curation(True);snapshot = Path(first["preparation"]["snapshot"])
        before = snapshot.read_bytes()
        next((self.output / "media-cache/normalized").glob("*.mp4")).write_bytes(b"corrupt")
        second = self.run_curation(True)
        self.assertEqual(second["preparation"]["reused_clips"], 0)
        self.assertEqual(before, snapshot.read_bytes())
        validate_snapshot(snapshot, allow_candidates=True)

    def test_snapshot_changes_require_a_new_version(self):
        self.run_curation(True)
        self.selection["clips"][0]["category"] = "OTHER_BEAUTY"
        with self.assertRaisesRegex(ValueError, "immutable"):self.run_curation(True)
        self.selection["dataset_version"] = "curation-v2"
        result = self.run_curation(True)
        self.assertEqual(result["preparation"]["reused_clips"], 1)

    def test_missing_media_is_isolated_and_never_counted_as_success(self):
        (self.raw / "alias.mp4").unlink()
        result = self.run_curation()
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["priority_sources_screened"], 1)
        self.assertEqual(len(result["failures"]), 1)

    def test_invalid_manual_boundaries_are_not_published(self):
        self.selection["clips"][0]["end_frame_exclusive"] = 1000
        with self.assertRaisesRegex(ValueError, "real source frame"):self.run_curation(True)
        self.assertFalse((self.output / "curation-v1").exists())

    def test_landscape_candidate_can_use_a_safe_separate_profile(self):
        self.selection["clips"][0]["normalization"] = {**self.selection["normalization"], "width": 96, "height": 64}
        result = self.run_curation(True)
        s = validate_snapshot(Path(result["preparation"]["snapshot"]), allow_candidates=True)["samples"][0]
        self.assertEqual((s["media_metadata"]["width"], s["media_metadata"]["height"]), (96, 64))

    def test_supporting_archival_source_never_enters_priority_candidates(self):
        self.config["inputs"][0]["role"] = "supporting_historical"
        self.config_file.write_bytes(canonical_json(self.config))
        result = self.run_curation()
        inventory = json.loads((self.output / "corpus-inventory.json").read_bytes())
        self.assertEqual((inventory["unique_priority_sources"], inventory["supporting_historical_sources"]), (0, 1))
        self.assertEqual((result["priority_sources_screened"], result["clip_candidates"]), (0, 0))
        self.assertIsNone(result["preparation"])

    def test_corrupted_quality_certificate_is_recomputed(self):
        self.run_curation()
        next((self.output / "media-cache/quality").glob("*.json")).write_bytes(b"invalid")
        with patch.object(curation, "_run", wraps=curation._run) as run:
            result = self.run_curation()
        self.assertEqual(run.call_count, 1)
        self.assertEqual((result["source_cache_hits"], result["quality_cache_hits"]), (1, 0))

    def test_read_only_previous_normalization_cache_reuses_without_encoder(self):
        self.run_curation(True)
        previous = self.output / "media-cache"
        before = {str(p): (sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns)
                  for p in previous.rglob("*") if p.is_file()}
        self.config["read_media_caches"] = [str(previous)]
        self.config_file.write_bytes(canonical_json(self.config))
        self.output = self.root / "second-curation"
        from recut_dataset import training
        with patch.object(training, "normalize_clip", side_effect=AssertionError("must reuse compatible media")):
            result = self.run_curation(True)
        self.assertEqual(result["preparation"]["reused_clips"], 1)
        self.assertTrue(all((sha256(Path(p).read_bytes()).hexdigest(), Path(p).stat().st_mtime_ns) == values
                            for p, values in before.items()))

    def test_changed_candidate_profile_invalidates_only_normalization(self):
        first = self.run_curation(True)
        before = Path(first["preparation"]["snapshot"]).read_bytes()
        self.selection["dataset_version"] = "curation-v2"
        self.selection["normalization"]["width"] = 96
        second = self.run_curation(True)
        self.assertEqual((second["source_cache_hits"], second["quality_cache_hits"], second["preparation"]["reused_clips"]), (1, 1, 0))
        self.assertEqual(before, Path(first["preparation"]["snapshot"]).read_bytes())


if __name__ == "__main__":
    unittest.main()
