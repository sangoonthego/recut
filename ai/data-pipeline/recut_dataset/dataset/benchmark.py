"""Measured incremental IDEP and trainer packaging scenarios for synthetic fixtures."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

from ..annotation.contracts import (
    ImageAnnotationPayload, PairAnnotationPayload, ProductProfileAnnotationPayload, PromptCompilerConfig,
)
from ..annotation.prompt_compiler import TrainingInstructionCompiler
from ..core.cache import ArtifactCache, atomic_write_json
from ..core.config import PipelineConfig
from ..core.fixtures import make_test_pipeline_config
from ..core.hashing import canonical_hash
from ..core.registry import ProcessingRegistry
from ..dataset.contracts import ImageBinding, Sample, SplitPolicy
from ..dataset.splitting import distribution
from ..dataset.versioning import build_release, publish_release
from ..export.flux import ResolutionPolicy, export_bundle, materialize, validate_bundle
from ..export.packaging import drive_plan
from ..ingestion.adapters import ColabBundleAdapter
from ..ingestion.service import IngestionService
from ..ingestion.testing_fixtures import build_colab_bundle
from ..preprocessing.contracts import PreprocessingConfig
from ..preprocessing.service import PreprocessingService
from ..storage.object_store import BronzeObjectStore

FIXTURE_TIME = datetime(2026, 12, 17, tzinfo=timezone.utc)


def _bundle(path: Path, batch: str, family_ids: range) -> ColabBundleAdapter:
    assets, products, pairs = [], [], []
    for family in family_ids:
        sku = f"sku_{family:03}"
        refs = [f"ref_{family:03}_01", f"ref_{family:03}_02"]
        target = f"target_{family:03}"
        role = ("hero", "artistic", "packaging")[family % 3]
        theme = ("other", "botanical_editorial", "modern_bold")[family % 3]
        for pos, asset in enumerate([*refs, target]):
            assets.append({
                "asset_id": asset, "filename": f"{asset}.png", "seed": family * 3 + pos,
                "width": 512, "height": 512, "asset_type": "target" if pos == 2 else "reference",
                "sku_id": sku, "semantic_role": role, "primary_theme": theme,
                "training_rights_status": "confirmed", "training_approved": True, "quality_status": "eligible",
            })
        products.append({"sku_id": sku, "product_family_id": f"fixture-family-{family:03}",
                         "brand": f"Fixture {family}", "product_name": "Synthetic bottle", "category": "serum"})
        pairs.append({"pair_id": f"pair_{family:03}", "sku_id": sku,
                      "reference_asset_ids": refs, "target_asset_id": target})
    return ColabBundleAdapter(build_colab_bundle(
        path, batch_id=batch, source_namespace="phase05_fixture",
        assets_spec=assets, pairs=pairs, products=products,
    ))


def _state(registry):
    conn = registry.connect()
    artifacts = conn.execute(
        "SELECT stage_name,input_fingerprint,artifact_checksum,byte_size FROM artifacts WHERE is_valid=1 "
        "ORDER BY stage_name,input_fingerprint,artifact_checksum"
    ).fetchall()
    bronze = {row["content_sha256"]: row["file_size_bytes"] for row in registry.list_content_objects()}
    logical = {table: conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
               for table in ("assets", "pairs", "products", "annotations")}
    return {
        "artifact_count": len(artifacts),
        "artifact_bytes": sum(row["byte_size"] for row in artifacts),
        "artifact_digest": canonical_hash([list(row) for row in artifacts]),
        "bronze_objects": len(bronze), "bronze_bytes": sum(bronze.values()), "logical_records": logical,
    }


def _timed_preprocess(ingestor, preprocessor, registry, adapter, batches):
    start = perf_counter()
    previous = _state(registry)
    result = ingestor.ingest(adapter)
    if result.state.value != "COMPLETED":
        raise ValueError(f"Benchmark fixture ingestion failed: {result.state} {result.error_message}")
    prep = preprocessor.run(batch_ids=batches, generate_contact_sheets=False)
    if prep["status"] != "SUCCESS":
        raise ValueError(f"Benchmark fixture preprocessing failed: {prep['status']}")
    state = _state(registry)
    summary = prep["execution_summary"]
    return {
        "seconds": round(perf_counter() - start, 5), "executed_stages": summary["executed_task_count"],
        "cache_hit_rate": summary["cache_hit_rate"], "stage_counts": summary["stage_summaries"],
        "new_artifacts": state["artifact_count"] - previous["artifact_count"],
        "new_bytes": state["artifact_bytes"] + state["bronze_bytes"] - previous["artifact_bytes"] - previous["bronze_bytes"],
        **state,
    }


def _compile_samples(registry, version: str):
    conn = registry.connect()
    assets = {}
    for row in conn.execute(
        """SELECT a.*, c.canonical_storage_path FROM assets a
           JOIN content_objects c ON a.content_sha256=c.content_sha256"""
    ):
        assets[row["asset_id"]] = ImageBinding(
            asset_id=row["asset_id"], sha256=row["content_sha256"], path=row["canonical_storage_path"],
            byte_size=row["file_size_bytes"], width=row["width"], height=row["height"], media_type=row["media_type"],
        )
    compiler = TrainingInstructionCompiler(PromptCompilerConfig(template_version=version))
    samples, instructions = [], []
    for row in conn.execute(
        """SELECT p.*, product.product_family_id FROM pairs p
           JOIN products product ON product.sku_id=p.sku_id ORDER BY p.pair_id"""
    ):
        pair_id = row["pair_id"]
        refs = [assets[item["asset_id"]] for item in conn.execute(
            "SELECT asset_id FROM pair_references WHERE pair_id=? ORDER BY ref_ordinal", (pair_id,)
        )]
        target = assets[row["target_asset_id"]]
        rank = int(pair_id.rsplit("_", 1)[1])
        role = ("hero", "artistic", "packaging")[rank % 3]
        theme = ("other", "botanical_editorial", "modern_bold")[rank % 3]
        profile = ProductProfileAnnotationPayload(sku_id=row["sku_id"], category="serum", container_type="bottle")
        target_ann = ImageAnnotationPayload(asset_id=target.asset_id, primary_role=role, primary_theme=theme,
                                            product_count=1, product_state="sealed_closed")
        pair = PairAnnotationPayload(pair_id=pair_id, sku_id=row["sku_id"], target_asset_id=target.asset_id,
                                     reference_asset_ids=[ref.asset_id for ref in refs], target_caption="A synthetic study.",
                                     object_relationships=["bottle_at_center"])
        observation = canonical_hash([ref.sha256 for ref in [*refs, target]] + ["synthetic-observation-v2"])
        instruction = compiler.compile(
            product_profile=profile, target_annotation=target_ann, pair_annotation=pair,
            upstream_fingerprints={"agent_observation": observation},
        )
        instructions.append(instruction.model_dump(mode="json"))
        if version == "3.0.0":
            fingerprint = canonical_hash(instructions[-1])
            samples.append(Sample(
                sample_id=Sample.identity_digest(pair_id, refs, target, observation, fingerprint),
                dataset_version="working", pair_id=pair_id, sku_id=row["sku_id"],
                product_family_id=row["product_family_id"], category="serum", ordered_reference_images=refs,
                target_image=target, training_instruction=instruction.instruction_text,
                target_caption=instruction.target_caption, semantic_role=role, primary_theme=theme,
                annotation_fingerprint=observation, compiler_fingerprint=fingerprint,
                annotation_prompt_version="2.0.0", annotation_schema_version="1.0.0", compiler_version="3.0.0",
                split="train", rights_status="confirmed", training_approved=True,
            ))
    return samples, instructions


def run_benchmark(work: Path) -> dict:
    """Create a new isolated fixture workspace and measure actual local work."""
    work = work.resolve()
    work.mkdir(parents=True, exist_ok=False)
    storage = work / "store"
    cfg = PipelineConfig.model_validate(make_test_pipeline_config(storage))
    registry = ProcessingRegistry(cfg.resolve_registry_path())
    bronze = BronzeObjectStore(storage)
    ingestion = IngestionService(cfg, registry, bronze, min_free_disk_bytes=1024)
    prep = PreprocessingService(
        cfg, registry, ArtifactCache(cfg.resolve_cache_dir(), registry),
        PreprocessingConfig(resolution_policies={"reference_min_short_edge": 64, "target_min_short_edge": 64}),
    )
    try:
        # The first scenario includes both ingestion and the real preprocessing DAG.
        initial = _bundle(work / "source_01", "fixture_01", range(1, 7))
        registry.initialize()
        first = _timed_preprocess(ingestion, prep, registry, initial, ["fixture_01"])
        warm = _timed_preprocess(ingestion, prep, registry, initial, ["fixture_01"])
        assert warm["artifact_digest"] == first["artifact_digest"] and warm["logical_records"] == first["logical_records"]
        assert warm["executed_stages"] == 0 and warm["new_bytes"] == 0

        new_assets = _bundle(work / "source_02", "fixture_02", range(7, 9))
        expanded = _timed_preprocess(ingestion, prep, registry, new_assets, ["fixture_01", "fixture_02"])
        assert expanded["bronze_objects"] - first["bronze_objects"] == 6
        assert expanded["stage_counts"]["preprocess_inspect"]["executed"] == 6

        started = perf_counter()
        before = _state(registry)
        _, old = _compile_samples(registry, "1.0.0")
        samples, new = _compile_samples(registry, "3.0.0")
        assert all(a["upstream_annotation_fingerprints"] == b["upstream_annotation_fingerprints"]
                   and a["instruction_sha256"] != b["instruction_sha256"] for a, b in zip(old, new, strict=True))
        assert _state(registry) == before
        compiler = {"seconds": round(perf_counter() - started, 5), "recompiled_records": len(new),
                    "reused_visual_inputs": len(new), "recomputed_ingestion_or_annotation_records": 0,
                    "instruction_bytes": sum(len(row["instruction_text"].encode()) for row in new)}
        release, unresolved = build_release(
            samples, version="fixture_v001", source_snapshot="fixture:phase05_08",
            registry_snapshot=canonical_hash(before), created_at=FIXTURE_TIME, kind="fixture",
            policy=SplitPolicy(),
        )
        release_path = work / "release.json"
        assert publish_release(release_path, release) and not publish_release(release_path, release)
        atomic_write_json(work / "sample.schema.json", Sample.model_json_schema())
        atomic_write_json(work / "release.schema.json", type(release).model_json_schema())
        atomic_write_json(work / "group_assignments.json", [g.model_dump(mode="json") for g in release.groups])
        for split in ("train", "validation", "test"):
            atomic_write_json(work / f"{split}.json", [s.model_dump(mode="json") for s in release.samples if s.split == split])

        pack = work / "trainer_package"
        started = perf_counter()
        manifest_v1, cold = export_bundle(release, storage, pack)
        seconds_cold = round(perf_counter() - started, 5)
        started = perf_counter()
        manifest_same, hot = export_bundle(release, storage, pack)
        seconds_warm = round(perf_counter() - started, 5)
        started = perf_counter()
        manifest_v2, changed = export_bundle(release, storage, pack, ResolutionPolicy(version="1.1.0"))
        seconds_changed = round(perf_counter() - started, 5)
        assert manifest_v1 == manifest_same and manifest_v1["manifest_digest"] != manifest_v2["manifest_digest"]
        old_path = pack / "manifests" / f"{manifest_v1['package_id']}.json"
        new_path = pack / "manifests" / f"{manifest_v2['package_id']}.json"
        validate_bundle(pack, new_path, release=release)
        views = materialize(pack, new_path, release=release)
        plan = drive_plan(pack, new_path, (old_path,), release_path=release_path)
        assert _state(registry) == before and changed["new_image_bytes"] == 0
        atomic_write_json(work / "drive_plan.json", plan)

        crash_batch = _bundle(work / "source_03", "fixture_03", range(9, 10))
        def interrupt(*_):
            raise RuntimeError("fixture interruption after Bronze staging")
        started = perf_counter()
        crash = ingestion.ingest(crash_batch, post_stage_hook=interrupt)
        crash_seconds = round(perf_counter() - started, 5)
        assert crash.state.value == "FAILED" and _state(registry)["logical_records"] == before["logical_records"]
        started = perf_counter()
        retry = ingestion.ingest(crash_batch)
        resume_seconds = round(perf_counter() - started, 5)
        assert retry.state.value == "COMPLETED"
        integrity = registry.verify_integrity()
        assert integrity["ok"]
        report = {
            "fixture_only": True, "A_initial": first, "B_replay": warm, "C_new_assets": expanded,
            "D_compiler": compiler,
            "E_export": {
                "cold": {**cold, "seconds": seconds_cold}, "warm": {**hot, "seconds": seconds_warm},
                "new_format": {**changed, "seconds": seconds_changed},
                "upload_delta_bytes": plan["estimated_upload_bytes"], "reused_bronze_and_annotation": True,
                "source_release_digest": release.release_digest, "trainer_manifest_digest": manifest_v2["manifest_digest"],
            },
            "F_interruption": {
                "state": crash.state.value, "seconds": crash_seconds, "resume_state": retry.state.value,
                "resume_seconds": resume_seconds, "resume_counts": retry.counts, "preexisting_rows_unchanged": True,
            },
            "integrity": integrity, "distribution": distribution(release.samples),
            "release": release_path.relative_to(work).as_posix(), "trainer_manifest": new_path.relative_to(work).as_posix(),
            "materialized": views, "unresolved_grouping_edges": len(unresolved),
            "production_annotation_calls": 0, "additional_paid_api_spending_usd": 0,
        }
        atomic_write_json(work / "benchmark.json", report)
        return report
    finally:
        registry.close()
