from copy import deepcopy
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from recut_dataset.media import normalize_clip, probe_video
from recut_dataset.records import canonical_json, fingerprint, read_manifest
from recut_dataset.training import prepare_training, validate_caption, validate_snapshot, _assign_splits
from recut_dataset.workflow import Config, run_audit
from test_media import make_clip, tools


def caption(text="Solid colored frames change in a sequence."):
    return {"schema_version": 1, "text": text, "attributes": {"product_category": None, "motion_description": "color changes"},
        "review_state": "verified", "human_review_status": "pending",
        "provenance": {"kind": "manual_visual_review", "reviewer": "synthetic-test-review",
                       "evidence_refs": ["synthetic lossless RGB fixture"]}}


class TrainingTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-training-")))
        self.raw = self.root / "raw"; self.raw.mkdir()
        make_clip(self.raw / "one.mp4", repeat=10)
        make_clip(self.raw / "two.mp4", width=80, height=48, repeat=10)
        self.inventory = self.root / "inventory.json"
        self.inventory.write_bytes(canonical_json({"schema_version": 1, "sources": [
            {"source_id": name, "relative_path": name + ".mp4", "source_type": "local_file", "source_ref": "owned synthetic fixture",
             "rights_status": "unknown", "reference_analysis_allowed": True, "training_allowed": False} for name in ("one", "two")]}))
        self.audit = run_audit(Config(self.raw, self.inventory, self.root / "audit", max_frames_per_video=0))
        self.hashes = {r.source.source_id: r.content_sha256 for r in self.audit.manifest.source_records}
        self.attestation = {"schema_version": 1, "kind": "user_attestation", "attestation_id": "test-authorization-v1",
            "training_allowed": True, "statement": "Test-owned fixtures may be used for validation",
            "authority_ref": "synthetic test", "source_sha256": list(self.hashes.values())}
        (self.root / "attestation.json").write_bytes(canonical_json(self.attestation))
        self.selection = {"schema_version": 1, "dataset_version": "test-v1", "attestation_file": "attestation.json",
            "inputs": [{"manifest": str(self.audit.manifest_path), "input_root": str(self.raw)}],
            "normalization": {"width": 64, "height": 96, "frames": 17, "fps": "10/1", "fit": "contain_pad",
                "audio": "drop", "temporal_policy": "head_window_no_retime", "short_policy": "exclude"},
            "clip_policy": {"minimum_seconds": "17/10", "maximum_seconds": 6}, "shot_policy": "reviewed_multi_shot",
            "clips": [{"source_sha256": self.hashes[name], "start_frame": 0, "end_frame_exclusive": 20,
                "review_state": "reviewed", "selection_reason": "Owned technical color-sequence fixture", "caption": caption()}
                for name in ("one", "two")],
            "split_by_source": {self.hashes["one"]: "train", self.hashes["two"]: "validation"}}
        self.cache, self.output = self.root / "cache", self.root / "dataset"
        self.save()

    def save(self):
        self.path = self.root / "selection.json"
        self.path.write_bytes(canonical_json(self.selection))

    def run_prepare(self, output=None):
        self.save()
        return prepare_training(self.path, self.cache, output or self.output)

    def test_manifest_read_uses_existing_canonical_invariants(self):
        self.assertEqual(read_manifest(self.audit.manifest_path), self.audit.manifest)
        document = json.loads(self.audit.manifest_path.read_bytes()); document["video_records"][0]["source_ids"] = []
        bad = self.root / "bad.json"; bad.write_bytes(canonical_json(document))
        with self.assertRaises(ValueError): read_manifest(bad)

    def test_incremental_cache_and_immutable_deterministic_snapshot(self):
        first = self.run_prepare(); before = (self.output / "snapshot.json").read_bytes()
        second = self.run_prepare()
        self.assertEqual((first["source_groups"], first["samples"]), (2, 2))
        self.assertEqual((second["reused_sources"], second["reused_clips"]), (2, 2))
        self.assertEqual(before, (self.output / "snapshot.json").read_bytes())
        self.assertEqual(first["status"], "passed")
        self.assertEqual(json.loads(self.inventory.read_bytes())["sources"][0]["training_allowed"], False)

    def test_new_caption_reuses_media_but_requires_new_snapshot(self):
        self.run_prepare()
        self.selection["clips"][0]["caption"] = caption("A reviewed sequence of differently colored frames.")
        with self.assertRaisesRegex(ValueError, "immutable"):
            self.run_prepare()
        self.selection["dataset_version"] = "test-v2"
        result = self.run_prepare(self.root / "dataset-v2")
        self.assertEqual(result["reused_clips"], 2)

    def test_source_byte_change_cannot_reuse_old_certificate(self):
        self.run_prepare(); path = self.raw / "one.mp4"
        with path.open("ab") as f: f.write(b"changed")
        self.selection["clips"] = self.selection["clips"][:1]
        result = self.run_prepare(self.root / "changed")
        self.assertIsNone(result["snapshot"])
        self.assertTrue(any("SHA-256" in e["code"] for e in result["failures"]))

    def test_changed_transform_invalidates_only_normalization(self):
        self.run_prepare(); self.selection["normalization"]["width"] = 96
        self.selection["dataset_version"] = "transform-v2"
        result = self.run_prepare(self.root / "different-transform")
        self.assertEqual(result["reused_sources"], 2)
        self.assertEqual(result["reused_clips"], 0)

    def test_corrupt_normalized_artifact_is_rebuilt(self):
        self.run_prepare(); artifact = next((self.cache / "normalized").glob("*.mp4")); artifact.write_bytes(b"broken")
        result = self.run_prepare()
        self.assertEqual(result["reused_sources"], 2)
        self.assertEqual(result["reused_clips"], 1)
        validate_snapshot(self.output / "snapshot.json")

    def test_corrupt_source_checkpoint_is_recomputed(self):
        self.run_prepare(); checkpoint = next((self.cache / "sources").glob("*.json")); checkpoint.write_bytes(b"{bad")
        result = self.run_prepare()
        self.assertEqual(result["reused_sources"], 1)
        self.assertEqual(result["reused_clips"], 2)

    def test_corrupt_snapshot_media_is_rejected_without_mutation(self):
        self.run_prepare(); next((self.output / "media").glob("*.mp4")).write_bytes(b"corrupt")
        with self.assertRaisesRegex(ValueError, "hash mismatch"): self.run_prepare()

    def test_unsafe_snapshot_paths_rejected(self):
        self.run_prepare(); path = self.output / "snapshot.json"; document = json.loads(path.read_bytes())
        document["samples"][0]["normalized_video_path"] = "../outside.mp4"
        document["snapshot_digest"] = fingerprint({k:v for k,v in document.items() if k != "snapshot_digest"})
        path.write_bytes(canonical_json(document))
        with self.assertRaisesRegex(ValueError, "unsafe"): validate_snapshot(path)

    def test_training_authority_is_separate_and_hash_scoped(self):
        self.attestation["source_sha256"] = [self.hashes["one"]]
        (self.root / "attestation.json").write_bytes(canonical_json(self.attestation))
        result = self.run_prepare()
        self.assertEqual(result["samples"], 1)
        self.assertEqual(result["status"], "partial")
        self.assertFalse(any(r.source.training_allowed for r in read_manifest(self.audit.manifest_path).source_records))

    def test_missing_attestation_does_not_create_artifacts(self):
        self.attestation["training_allowed"] = False
        (self.root / "attestation.json").write_bytes(canonical_json(self.attestation))
        with self.assertRaises(ValueError): self.run_prepare()
        self.assertFalse(self.cache.exists())

    def test_partial_clip_failure_preserves_valid_sources(self):
        self.selection["clips"][0]["end_frame_exclusive"] = 2
        result = self.run_prepare()
        self.assertEqual((result["samples"], result["status"]), (1, "partial"))

    def test_pending_caption_is_not_exported(self):
        self.selection["clips"][0]["caption"]["review_state"] = "pending"
        self.assertEqual(self.run_prepare()["samples"], 1)

    def test_caption_schema_provenance_and_unknown_attributes(self):
        validate_caption(caption())
        for changes in ({"text": ""}, {"review_state": "automatic_pass"}, {"attributes": {"clinical_efficacy": "cures"}},
                        {"provenance": {"kind": "manual_visual_review", "evidence_refs": []}}):
            row = caption(); row.update(changes)
            with self.subTest(changes=changes), self.assertRaises(ValueError): validate_caption(row)
        row = caption();row["provenance"].update(kind="model")
        with self.assertRaises(ValueError): validate_caption(row)
        row["provenance"].update(model="local-model", revision="pinned-revision");validate_caption(row)

    def test_source_group_split_and_duplicate_conflict(self):
        one = {"source_sha256": "a", "normalized_sha256": "x"}
        two = {"source_sha256": "b", "normalized_sha256": "x"}
        with self.assertRaisesRegex(ValueError, "conflicting"): _assign_splits([dict(one), dict(two)], {"a":"train", "b":"validation"})
        rows = [dict(one), dict(two)]; _assign_splits(rows, {})
        self.assertEqual(rows[0]["source_group"], rows[1]["source_group"])
        self.assertEqual(rows[0]["split"], rows[1]["split"])

    def test_reviewed_near_duplicate_groups_are_kept_together(self):
        rows = [{"source_sha256": "a", "normalized_sha256": "x", "reviewed_source_group": "same-ad"},
                {"source_sha256": "b", "normalized_sha256": "y", "reviewed_source_group": "same-ad"}]
        _assign_splits(rows, {"a":"train"})
        self.assertTrue(all(r["split"] == "train" for r in rows))

    def test_raw_sources_and_acquisition_records_immutable(self):
        files = [*self.raw.iterdir(), self.audit.manifest_path, self.inventory]
        before = {str(p): (p.stat().st_mtime_ns, hashlib.sha256(p.read_bytes()).hexdigest()) for p in files}
        self.run_prepare()
        self.assertEqual(before, {str(p): (p.stat().st_mtime_ns, hashlib.sha256(p.read_bytes()).hexdigest()) for p in files})

    def test_cfr_source_boundaries_and_geometry_padding(self):
        source = self.raw / "one.mp4"; probed = probe_video(source, tools());stage = self.root / "normal"; stage.mkdir()
        output = stage / "clip.mp4"
        normalized, transform = normalize_clip(source, probed, 2, 22, output,
            width=64, height=96, frames=17, fps=Fraction(10), tools=tools())
        self.assertEqual(normalized.metadata.frame_count, 17)
        self.assertEqual(transform["source_start_pts"], probed.timestamps[2])
        self.assertEqual(transform["scaled_dimensions"], [64, 48])
        self.assertEqual(transform["padding_offset"], [0, 24])
        pixels = subprocess.run([str(tools().ffmpeg), "-v", "error", "-i", str(output), "-frames:v", "1",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],capture_output=True,check=True,timeout=10).stdout
        self.assertTrue(max(pixels[:64*20*3]) < 5)
        center = pixels[(48*64+32)*3:(48*64+32)*3+3]
        self.assertGreater(center[2], 150)

    def test_vfr_source_ordinals_are_preserved_without_30fps_assumption(self):
        source = make_clip(self.root / "vfr.mp4", variable=True, repeat=4)
        probe = probe_video(source, tools()); stage=self.root/'vfr-output';stage.mkdir()
        normalized, transform = normalize_clip(source, probe, 2, 8, stage/'clip.mp4',
            width=64,height=96,frames=17,fps=Fraction(10),tools=tools())
        self.assertEqual(transform["source_start_pts"], probe.timestamps[2])
        self.assertEqual(normalized.metadata.average_frame_rate, "10/1")
        self.assertEqual(normalized.metadata.frame_count, 17)

    def test_short_clip_and_unsafe_transform_policy_rejected(self):
        source=self.raw/'one.mp4';probe=probe_video(source,tools())
        with self.assertRaises(ValueError): normalize_clip(source,probe,0,2,self.root/'short.mp4',width=64,height=96,frames=17,fps=Fraction(10),tools=tools())
        self.selection["normalization"]["fit"]="stretch"
        with self.assertRaises(ValueError): self.run_prepare()

    def test_import_creates_no_artifacts(self):
        before=set(self.root.iterdir())
        subprocess.run([sys.executable,"-B","-c","import recut_dataset.training; import recut_dataset.ltx"],
            cwd=Path(__file__).resolve().parents[1],check=True,capture_output=True,timeout=10)
        self.assertEqual(before,set(self.root.iterdir()))

    def test_incremental_arrival_only_processes_new_source_and_clip(self):
        self.run_prepare()
        make_clip(self.raw/'three.mp4',width=96,height=48,repeat=10)
        inventory=json.loads(self.inventory.read_bytes());source=dict(inventory['sources'][0],source_id='three',relative_path='three.mp4')
        inventory['sources'].append(source);self.inventory.write_bytes(canonical_json(inventory))
        audit=run_audit(Config(self.raw,self.inventory,self.root/'audit',max_frames_per_video=0))
        digest=next(r.content_sha256 for r in audit.manifest.source_records if r.source.source_id=='three')
        self.attestation['source_sha256'].append(digest);(self.root/'attestation.json').write_bytes(canonical_json(self.attestation))
        self.selection['clips'].append(dict(self.selection['clips'][0],source_sha256=digest))
        self.selection['dataset_version']='arrival-v2'
        result=self.run_prepare(self.root/'arrival-v2')
        self.assertEqual((result['source_groups'],result['samples']),(3,3))
        self.assertEqual((result['reused_sources'],result['reused_clips']),(2,2))

    def test_identical_normalized_clip_is_excluded_once(self):
        self.selection['clips'].append(dict(self.selection['clips'][0],start_frame=6,end_frame_exclusive=26))
        result=self.run_prepare()
        document=validate_snapshot(self.output/'snapshot.json')
        self.assertEqual(result['samples'],2)
        self.assertEqual(len(document['excluded_exact_clip_duplicates']),1)


if __name__ == "__main__": unittest.main()
