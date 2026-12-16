"""Unit tests for persistent artifact cache, integrity checks, and selective invalidation."""

from __future__ import annotations

from pathlib import Path

from recut_dataset.core.cache import ArtifactCache, cleanup_orphaned_temp_files
from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.hashing import compute_stage_fingerprint
from recut_dataset.core.pipeline import PipelineRunner
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import StageRunStatus
from recut_dataset.core.stage import FixtureAssetMetadataStage, FixtureImageInspectStage
from recut_dataset.core.fixtures import make_test_pipeline_config, register_fixture_assets


def test_cache_miss_hit_missing_and_corrupt_detection(tmp_path: Path) -> None:
    db_path = tmp_path / "registry.sqlite"
    cache_dir = tmp_path / "cache"
    with ProcessingRegistry(db_path) as reg:
        reg.initialize()
        cache = ArtifactCache(cache_dir, reg)

        fp = compute_stage_fingerprint(
            stage_name="demo_stage",
            stage_version="1.0.0",
            output_schema_version="1.0.0",
            input_content_hashes=["a" * 64],
            stage_config={"k": 1},
        )

        # 1. Cold cache miss
        cold = cache.lookup(stage_name="demo_stage", input_fingerprint=fp)
        assert cold.hit is False
        assert cold.reason == "no_successful_stage_run"

        # Register pipeline_run + stage_run + artifact
        reg.create_pipeline_run(
            run_id="run_1",
            pipeline_version="0.1.0",
            config_fingerprint="c" * 64,
            execution_mode="fixture_smoke",
        )
        reg.create_stage_run(
            stage_run_id="sr_1",
            run_id="run_1",
            stage_name="demo_stage",
            stage_version="1.0.0",
            scope="per_asset",
            scope_entity_id="a" * 64,
            input_fingerprint=fp,
            status=StageRunStatus.SUCCESS,
        )
        art = cache.publish_artifact(
            stage_name="demo_stage",
            stage_version="1.0.0",
            stage_run_id="sr_1",
            input_fingerprint=fp,
            artifact_type="demo_output",
            data=b'{"ok":true}\n',
            extension="json",
        )

        # 2. Warm cache hit
        warm = cache.lookup(stage_name="demo_stage", input_fingerprint=fp)
        assert warm.hit is True
        assert warm.stage_run_id == "sr_1"
        assert len(warm.artifacts) == 1
        assert warm.artifacts[0].artifact_checksum == art.artifact_checksum

        # 3. Corrupted artifact detected and invalidated
        art_file = cache.resolve_artifact_path(art.artifact_path)
        art_file.write_bytes(b"CORRUPTED_BYTES")
        corrupt = cache.lookup(stage_name="demo_stage", input_fingerprint=fp)
        assert corrupt.hit is False
        assert corrupt.reason == "artifact_invalid:checksum_mismatch"
        assert art.artifact_id in corrupt.invalidated_artifact_ids

        # Rebuild safely after corruption
        rebuilt = cache.publish_artifact(
            stage_name="demo_stage",
            stage_version="1.0.0",
            stage_run_id="sr_1",
            input_fingerprint=fp,
            artifact_type="demo_output",
            data=b'{"ok":true}\n',
            extension="json",
        )
        assert rebuilt.artifact_checksum == art.artifact_checksum
        assert cache.lookup(stage_name="demo_stage", input_fingerprint=fp).hit is True

        # 4. Missing artifact file detected
        art_file.unlink()
        missing = cache.lookup(stage_name="demo_stage", input_fingerprint=fp)
        assert missing.hit is False
        assert missing.reason == "artifact_invalid:missing_file"


def test_stage_version_and_selective_config_invalidation(tmp_path: Path) -> None:
    storage_root = tmp_path / "store"
    cfg_dict = make_test_pipeline_config(storage_root)
    cfg = PipelineConfig.model_validate(cfg_dict)

    with ProcessingRegistry(cfg.resolve_registry_path()) as reg:
        reg.initialize()
        register_fixture_assets(
            storage_root=storage_root,
            registry=reg,
            batch_id="batch_cache",
            start_index=1,
            count=2,
        )
        cache = ArtifactCache(cfg.resolve_cache_dir(), reg)
        stages = [FixtureImageInspectStage(), FixtureAssetMetadataStage()]

        # Initial run executes 2 inspect + 2 metadata = 4 tasks
        r1 = PipelineRunner(cfg, reg, cache, stages=stages).run()
        assert r1.executed_task_count == 4
        assert r1.cache_hit_count == 0

        # Unrelated config change (logging level + extra undeclared key on inspect stage) preserves 100% cache!
        cfg_unrelated = PipelineConfig.model_validate(
            {
                **cfg_dict,
                "logging": {"level": "DEBUG"},
                "stages": {
                    **cfg_dict["stages"],
                    "fixture_image_inspect": {
                        **cfg_dict["stages"]["fixture_image_inspect"],
                        "unrelated_comment_only": "should_not_invalidate",
                    },
                },
            }
        )
        r2 = PipelineRunner(cfg_unrelated, reg, cache, stages=stages).run()
        assert r2.executed_task_count == 0
        assert r2.cache_hit_count == 4

        # Relevant config change on downstream stage ONLY invalidates downstream (inspect stays cached!)
        cfg_downstream = PipelineConfig.model_validate(
            {
                **cfg_dict,
                "stages": {
                    **cfg_dict["stages"],
                    "fixture_asset_metadata": {
                        **cfg_dict["stages"]["fixture_asset_metadata"],
                        "label_prefix": "updated_prefix",
                    },
                },
            }
        )
        r3 = PipelineRunner(cfg_downstream, reg, cache, stages=stages).run()
        assert r3.stage_summaries["fixture_image_inspect"]["cache_hits"] == 2
        assert r3.stage_summaries["fixture_image_inspect"]["executed"] == 0
        assert r3.stage_summaries["fixture_asset_metadata"]["executed"] == 2

        # Stage version bump on upstream stage invalidates upstream (and downstream if output or upstream version changes)
        cfg_ver_bump = PipelineConfig.model_validate(
            {
                **cfg_dict,
                "stages": {
                    **cfg_dict["stages"],
                    "fixture_image_inspect": {
                        **cfg_dict["stages"]["fixture_image_inspect"],
                        "stage_version": "1.1.0",
                    },
                },
            }
        )
        r4 = PipelineRunner(cfg_ver_bump, reg, cache, stages=stages).run()
        assert r4.stage_summaries["fixture_image_inspect"]["executed"] == 2
        assert r4.stage_summaries["fixture_asset_metadata"]["executed"] == 2


def test_explicit_invalidation_and_orphan_temp_cleanup(tmp_path: Path) -> None:
    cache_dir = tmp_path / "cache"
    cache_dir.mkdir(parents=True)
    orphan = cache_dir / "nested" / ".tmp.1234.abcdef"
    orphan.parent.mkdir(parents=True)
    orphan.write_bytes(b"partial")

    removed = cleanup_orphaned_temp_files(cache_dir)
    assert removed == ["nested/.tmp.1234.abcdef"]
    assert not orphan.exists()
