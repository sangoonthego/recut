from copy import deepcopy
import json
from pathlib import Path
import struct
import tempfile
import unittest

from recut_dataset import ltx
from recut_dataset.media import decode_and_extract, probe_video
from recut_dataset.records import canonical_json, fingerprint
from recut_dataset.training import validate_snapshot
import test_training
from test_media import tools


class LtxTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = test_training.TrainingTests("runTest")
        cls.fixture.setUp()
        cls.fixture.run_prepare()
        cls.snapshot = cls.fixture.output / "snapshot.json"
        cls.lock = Path(__file__).resolve().parents[1] / "configs/ltx23-upstream.json"
        stage = cls.fixture.root / "image";stage.mkdir()
        probe = probe_video(cls.fixture.raw / "one.mp4", tools())
        cls.image = decode_and_extract(cls.fixture.raw / "one.mp4", probe, (0,), stage, tools())[0].path
        cls.base_export = cls.fixture.root / "preflight"
        cls.result = ltx.prepare_ltx(cls.snapshot, cls.base_export, cls.fixture.root / "upstream",
            cls.fixture.root / "models", cls.image, lock_file=cls.lock)
        cls.config = json.loads((cls.base_export / "i2v-lora.json").read_bytes())

    @classmethod
    def tearDownClass(cls): cls.fixture.doCleanups()

    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory(prefix="recut-ltx-")))

    def adapters(self):
        return {name: {"checkpoint": str(self.root / (name+".safetensors")),
            "base_model":ltx.BASE_MODEL,"base_revision":ltx.BASE_REVISION} for name in ("solricks","recut")}

    def test_actual_export_uses_only_official_video_caption_columns(self):
        train = json.loads((self.base_export / "train.json").read_bytes())
        validation = json.loads((self.base_export / "validation.json").read_bytes())
        self.assertEqual(len(train), 1); self.assertEqual(len(validation), 1)
        self.assertTrue(all(set(row)=={"video","caption"} and Path(row["video"]).is_file() for row in train+validation))
        self.assertNotEqual(train[0]["video"], validation[0]["video"])

    def test_supported_portrait_buckets_and_temporal_constraint(self):
        for bucket in ((448,800,49),(544,960,49),(448,800,25)):
            ltx.validate_bucket(*bucket)
        for bucket in ((448,800,48),(450,800,49),(448,799,49),(448,800,1)):
            with self.subTest(bucket=bucket), self.assertRaises(ValueError): ltx.validate_bucket(*bucket)

    def test_four_profiles_independent_strengths_and_order(self):
        for name,count in (("BASE",0),("COMMERCIAL",1),("RECUT",1),("COMBINED",2)):
            row=ltx.profile(name,self.adapters(),solricks_strength=.4,recut_strength=.7,require_files=False)
            self.assertEqual(len(row["adapters"]),count)
        row=ltx.profile("COMBINED",self.adapters(),solricks_strength=.4,recut_strength=.7,require_files=False)
        self.assertEqual([a["adapter_id"] for a in row["adapters"]],["solricks","recut"])
        self.assertEqual([a["strength"] for a in row["adapters"]],[.4,.7])
        self.assertEqual([a["trigger"] for a in row["adapters"]],[ltx.SOLRICKS_TRIGGER,ltx.RECUT_TRIGGER])

    def test_missing_checkpoint_is_not_a_runtime_pass(self):
        with self.assertRaisesRegex(ValueError,"missing"): ltx.profile("COMBINED",self.adapters())
        self.assertEqual(self.result["multi_lora_runtime"],"PENDING_GPU_OR_WEIGHTS")
        self.assertEqual(self.result["gpu_precompute"],"PENDING")

    def test_incompatible_model_identity_rejected(self):
        adapters=self.adapters();adapters["solricks"]["base_model"]="LTX-Video"
        with self.assertRaises(ValueError):ltx.profile("COMMERCIAL",adapters,require_files=False)
        adapters=self.adapters();adapters["recut"]["base_revision"]="moving-main"
        with self.assertRaises(ValueError):ltx.profile("RECUT",adapters,require_files=False)

    def test_bad_strengths_and_adapter_overwrite_are_rejected(self):
        for strength in (float('nan'),float('inf'),-1,3,"0.8",True):
            with self.subTest(strength=strength),self.assertRaises(ValueError):
                ltx.profile("COMMERCIAL",self.adapters(),solricks_strength=strength,require_files=False)
        adapters=self.adapters();adapters["recut"]["checkpoint"]=adapters["solricks"]["checkpoint"]
        with self.assertRaises(ValueError):ltx.profile("COMBINED",adapters,require_files=False)

    def test_all_adapter_tensors_must_match_base(self):
        base={"model.diffusion_model.transformer_blocks.0.attn1.to_q.weight":{"shape":[8,4]}}
        adapter={"diffusion_model.transformer_blocks.0.attn1.to_q.lora_A.weight":{"shape":[2,4],"dtype":"BF16"},
            "diffusion_model.transformer_blocks.0.attn1.to_q.lora_B.weight":{"shape":[8,2],"dtype":"BF16"}}
        self.assertEqual(ltx.validate_adapter_metadata(adapter,base)["ranks"],[2])
        broken=deepcopy(adapter);next(iter(broken.values()))["shape"]=[3,4]
        with self.assertRaises(ValueError):ltx.validate_adapter_metadata(broken,base)
        broken=deepcopy(adapter);broken["unmatched.weight"]={"shape":[1]}
        with self.assertRaises(ValueError):ltx.validate_adapter_metadata(broken,base)
        with self.assertRaises(ValueError):ltx.validate_adapter_metadata(adapter,{})

    def test_safetensors_header_integrity_and_bounded_read(self):
        header={"diffusion_model.transformer_blocks.0.attn1.to_q.lora_A.weight":
                {"dtype":"BF16","shape":[2,4],"data_offsets":[0,16]}}
        raw=canonical_json(header);path=self.root/'adapter.safetensors';path.write_bytes(struct.pack('<Q',len(raw))+raw+b'0'*16)
        self.assertEqual(ltx.safetensors_header(path),header)
        path.write_bytes(struct.pack('<Q',3*1024**2))
        with self.assertRaises(ValueError):ltx.safetensors_header(path)

    def test_no_silent_latent_reuse_without_certificate(self):
        with self.assertRaises(OSError): ltx.validate_gpu_cache(self.root,'expected')
        (self.root/'recut-cache-certificate.json').write_bytes(canonical_json({"cache_identity":"different","official_check_exit_code":0,"files":{}}))
        with self.assertRaises(ValueError):ltx.validate_gpu_cache(self.root,'expected')

    def test_latent_certificate_checks_hashes_and_cache_identity(self):
        artifact=self.root/'latents.pt';artifact.write_bytes(b'synthetic cache bytes')
        manifest=self.root/'preprocess_manifest.json';manifest.write_bytes(canonical_json({'format_version':1,'fingerprint':{'synthetic':'fixture'}}))
        certificate={"cache_identity":"expected","official_check_exit_code":0,
            "official_preprocessing_manifest_sha256":ltx._hashed(manifest,1000),
            "files":{"latents.pt":ltx._hashed(artifact,1000),'preprocess_manifest.json':ltx._hashed(manifest,1000)}}
        (self.root/'recut-cache-certificate.json').write_bytes(canonical_json(certificate))
        self.assertEqual(ltx.validate_gpu_cache(self.root,'expected'),certificate)
        (self.root/'stale.pt').write_bytes(b'old latent')
        with self.assertRaisesRegex(ValueError,'stale'):ltx.validate_gpu_cache(self.root,'expected')
        (self.root/'stale.pt').unlink()
        artifact.write_bytes(b'corrupted')
        with self.assertRaises(ValueError):ltx.validate_gpu_cache(self.root,'expected')

    def test_gpu_cache_identity_changes_with_caption_model_and_conditioning(self):
        snapshot=validate_snapshot(self.snapshot);config=deepcopy(self.config)
        key=ltx.gpu_cache_identity(snapshot,config,model_fingerprints={"text":"v1"})
        other=deepcopy(snapshot);other['samples'][0]['caption']['text']='Changed caption'
        self.assertNotEqual(key,ltx.gpu_cache_identity(other,config,model_fingerprints={"text":"v1"}))
        self.assertNotEqual(key,ltx.gpu_cache_identity(snapshot,config,model_fingerprints={"text":"v2"}))
        other=deepcopy(config);other['training_strategy']['data']['preprocessed_data_root']='different-location'
        self.assertEqual(key,ltx.gpu_cache_identity(snapshot,other,model_fingerprints={"text":"v1"}))

    def test_training_config_does_not_initialize_from_solricks(self):
        ltx.validate_training_config(self.config)
        self.assertIsNone(self.config['checkpoints']['load_checkpoint'])
        self.assertEqual(self.config['training_strategy']['data']['lora_trigger'],ltx.RECUT_TRIGGER)
        self.assertIsNone(self.config['training_strategy']['audio'])
        self.assertFalse(self.config['allow_stale_preprocessed'])

    def test_training_config_rejects_unsupported_or_stale_modes(self):
        for changes in ('trigger','stale','conditioning','rank'):
            config=deepcopy(self.config)
            if changes=='trigger':config['training_strategy']['data']['lora_trigger']=ltx.SOLRICKS_TRIGGER
            if changes=='stale':config['allow_stale_preprocessed']=True
            if changes=='conditioning':config['training_strategy']['video']['conditions']=[]
            if changes=='rank':config['training_strategy']['lora']['rank']=0
            with self.subTest(changes=changes),self.assertRaises(ValueError):ltx.validate_training_config(config)

    def test_benchmark_is_controlled_and_has_no_invented_results(self):
        benchmark=json.loads((self.base_export/'benchmark.json').read_bytes())
        commands=json.loads((self.base_export/'commands.json').read_bytes())
        self.assertEqual(len(benchmark['profiles']),4)
        self.assertEqual(len(benchmark['metrics']),10)
        self.assertIsNone(benchmark['results'])
        self.assertFalse(commands['executed'])
        self.assertEqual(commands['COMBINED']['argv'].count('--lora'),2)
        self.assertIn('scripts/preprocess.py',commands['precompute']['argv'])
        self.assertIn('--overwrite',commands['rebuild']['argv'])
        self.assertIn('--check',commands['check_cache']['argv'])

    def test_export_rejects_pinned_source_drift_and_missing_media(self):
        upstream=self.root/'source';upstream.mkdir();(upstream/'bad.py').write_text('wrong')
        lock=json.loads(self.lock.read_bytes());lock['upstream_sources']={'bad.py':'a'*64}
        path=self.root/'lock.json';path.write_bytes(canonical_json(lock))
        with self.assertRaisesRegex(ValueError,'revision/hash mismatch'):
            ltx.prepare_ltx(self.snapshot,self.root/'bad-export',upstream,self.root/'models',self.image,lock_file=path)
        with self.assertRaises(OSError):
            ltx.prepare_ltx(self.root/'missing-snapshot.json',self.root/'output',upstream,self.root/'models',self.image,lock_file=self.lock)


if __name__ == '__main__':unittest.main()
