from dataclasses import asdict
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from recut_dataset.expansion import (add_overlaps, balance_report, expansion_clip_id, features_for,
                                     fit_bucket, source_interval, tier_for, validate_expansion)
from recut_dataset.media import _run, discover_tools, normalize_clip, probe_video
from recut_dataset.records import fingerprint


class TemporalExpansionTests(unittest.TestCase):
    def test_bridge_and_policy_boundaries(self):
        expected = {25: "A", 41: "A", 49: "A", 65: "A", 73: "B", 137: "B", 145: "C", 241: "C"}
        self.assertEqual({n: tier_for(n) for n in expected}, expected)
        with self.assertRaises(ValueError):
            tier_for(120)

    def test_vfr_proof_uses_output_ticks_and_rejects_gaps(self):
        pts = [2000 + i * 30 + i % 3 for i in range(120)]
        source = {"timestamps": pts, "metadata": {"first_pts": 2000, "duration_ticks": 3600, "time_base": "1/1000"}}
        stop = fit_bucket(source, 0, 115, 73)
        self.assertIsNotNone(stop)
        self.assertEqual(source_interval(source, 0, 115), (Fraction(0), Fraction(3451, 1000)))
        sparse = {**source, "timestamps": [p for p in pts if not 2650 < p < 2800]}
        self.assertIsNone(fit_bucket(sparse, 0, 110, 73))

    def test_bucket_cannot_run_past_supplied_shot_boundary(self):
        source = {"timestamps": list(range(100)), "metadata": {"first_pts": 0, "duration_ticks": 100, "time_base": "1/30"}}
        self.assertIsNone(fit_bucket(source, 0, 90, 73))
        self.assertEqual(fit_bucket(source, 0, 100, 73), 92)

    def test_real_extended_export_on_original_cadence(self):
        tools = discover_tools()
        with TemporaryDirectory(prefix="r15-") as temporary:
            root = Path(temporary)
            raw = root / "source.mp4"
            _run([str(tools.ffmpeg), "-nostdin", "-v", "error", "-f", "lavfi",
                  "-i", "testsrc2=size=64x96:rate=30:duration=7", "-c:v", "libx264",
                  "-threads", "1", str(raw)], "fixture", 20)
            original = raw.read_bytes()
            probe = probe_video(raw, tools)
            source = {"timestamps": probe.timestamps, "metadata": asdict(probe.metadata)}
            stop = fit_bucket(source, 3, len(probe.timestamps), 145)
            self.assertIsNotNone(stop)
            exported, transform = normalize_clip(raw, probe, 3, stop, root / "clip.mp4",
                width=64, height=96, frames=145, fps=Fraction(24), tools=tools)
            self.assertEqual(exported.metadata.frame_count, 145)
            self.assertEqual(transform["source_start_frame"], 3)
            self.assertFalse(transform["retime"])
            self.assertEqual(raw.read_bytes(), original)

    def test_significant_extension_has_distinct_export_identity(self):
        sample = {"clip_id": "clip-x", "processing_key": "new", "media_metadata": {"frame_count": 121}}
        previous = {"media_metadata": {"frame_count": 65}}
        self.assertEqual(expansion_clip_id(sample, None), "clip-x")
        self.assertNotEqual(expansion_clip_id(sample, previous), "clip-x")
        with self.assertRaises(ValueError):
            expansion_clip_id({**sample, "media_metadata": {"frame_count": 73}}, previous)

    def test_feature_labels_are_provisional_or_unknown(self):
        features = features_for({"liquid_motion": ["DRIPPING", "FLOWING"]}, [{"pts": 42}], reviewer="fixture")
        self.assertEqual(features["liquid_motion"]["status"], "AGENT_PROPOSED")
        self.assertEqual(features["camera_motion"]["labels"], ["UNKNOWN"])
        with self.assertRaises(ValueError):
            features_for({"camera_motion": ["UNKNOWN", "ORBIT"]}, [{"pts": 42}], reviewer="fixture")
        with self.assertRaises(ValueError):
            features_for({"camera_motion": ["ORBIT"]}, [], reviewer="fixture")

    def test_overlap_uses_retained_half_open_ranges(self):
        rows = [{"clip_id": str(i), "source_sha256": source, "retained_start_seconds": start,
                 "retained_end_seconds": stop}
                for i, (source, start, stop) in enumerate([("x", "0", "2"), ("x", "1", "3"),
                                                           ("x", "3", "4"), ("y", "0", "2")])]
        groups = add_overlaps(rows)
        self.assertEqual(len(groups), 1)
        self.assertEqual(groups[0]["pairs"][0]["shared_seconds"], "1")
        self.assertIsNone(rows[2]["overlap_group"])

    def test_balance_uses_actual_inventory_and_proposed_targets(self):
        sample = {"temporal_tier": "A", "visual_quality": "HUMAN_ACCEPTED", "actual_duration": "25/24",
                  "semantic_role": "PRODUCT_HERO", "features": features_for({}, [], reviewer="fixture"),
                  "source_sha256": "abc"}
        report = balance_report([sample], [{"proposed_frames": 121}], {"A": .2, "B": .65, "C": .15})
        self.assertEqual(report["tiers"]["A"]["actual_share"], 1)
        self.assertEqual(report["tiers"]["B"]["candidate"], 1)
        self.assertEqual(report["training_selection_count"], 0)

    def test_publication_rejects_pending_media_promoted_to_training(self):
        acceptance = {"revision_id": "acceptance", "snapshot_sha256": "prior", "clips": []}
        row = {"clip_id": "x", "normalized_sha256": "hash", "training_ready": True, "split": "train"}
        doc = {"visual_acceptance_revision": "acceptance", "parent_snapshot_sha256": "prior",
               "publication_mode": "temporal_review_candidates", "samples": [row]}
        with self.assertRaisesRegex(ValueError, "training lock"):
            validate_expansion({**doc, "snapshot_digest": fingerprint(doc)}, acceptance)
