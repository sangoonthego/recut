"""Offline agent import tests against an isolated persistent IDEP store."""

from copy import deepcopy
import json

import pytest

from recut_dataset.annotation.agent_assisted import AgentAnnotation, PROFILE, SNAPSHOT, read_jsonl, write_jsonl
from recut_dataset.annotation.contracts import load_annotation_config
from recut_dataset.annotation.evaluation.sampling import select_stratified_pilot
from recut_dataset.annotation.service import AnnotationService
from recut_dataset.core.cache import ArtifactCache, atomic_write_json
from recut_dataset.core.config import load_pipeline_config

from test_annotation_pipeline import PACKAGE_ROOT, _seed_isolated_dataset


@pytest.fixture
def pilot(tmp_path, monkeypatch):
    store = tmp_path / "agent_store"
    batch_id = f"codex_snapshot_{SNAPSHOT}"
    _seed_isolated_dataset(store, batch_id=batch_id)
    service = AnnotationService(
        pipeline_config=load_pipeline_config(),
        annotation_config=load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml"),
        package_root=PACKAGE_ROOT, storage_root_override=store,
    )
    agent = AgentAnnotation(service)
    with agent.open(write=False) as registry:
        population = service._load_population(registry, [batch_id])
    routes = population["routing_records"]
    samples, _ = select_stratified_pilot(routes, config=service.config.pilot_sampling)
    write_jsonl(agent.reports / "phase_04_pilot_manifest.jsonl", [p.model_dump(mode="json") for p in samples])
    write_jsonl(agent.reports / "phase_03_annotation_input_manifest.jsonl", [
        {
            "pair_id": route.pair_id,
            "references": [population["asset_info"][aid] for aid in route.reference_asset_ids],
            "target": population["asset_info"][route.target_asset_id],
        }
        for route in routes
    ])
    gold = agent.reports / "phase_04b_gold_review_template.jsonl"
    gold.write_bytes(b'{"identity":null}\n')

    def disallow_provider(*args, **kwargs):
        pytest.fail("Agent annotation entered a provider execution path")

    monkeypatch.setattr(AnnotationService, "run", disallow_provider)
    agent.run("export")
    tasks = read_jsonl(agent.root / "tasks" / "pilot_task_manifest.jsonl")
    return agent, tasks, gold


def submission(task):
    refs = task["reference_asset_ids"]
    target = task["target_asset_id"]
    pair_id = task["pair_id"]
    sku_id = task["sku_id"]
    image = {
        "overlay_presence": "absent", "watermark_presence": "absent", "domain_validity": "valid",
        "evidence_notes": ["Fixture review note for the colored PNG."],
    }
    return {
        "pair_id": pair_id, "task_fingerprint": task["task_fingerprint"],
        "inspected_images": ["manifest_image"] * (len(refs) + 1),
        "observation": {
            "product_profile": {"sku_id": sku_id, "category": "serum", "evidence_asset_ids": refs,
                                "identity_evidence": ["Fixture product evidence."]},
            "reference_annotations": [dict(image, asset_id=r) for r in refs],
            "target_annotation": dict(image, asset_id=target, visual_attributes={"background": ["seamless_white"]}),
            "pair_annotation": {"pair_id": pair_id, "target_asset_id": target, "sku_id": sku_id,
                                "reference_asset_ids": refs, "identity_consistency": "exact_sku_match",
                                "semantic_decision": "PASS", "target_caption": "Fixture caption.",
                                "supporting_identity_evidence": ["Fixture relationship evidence."]},
        },
    }


def test_resumable_cached_import_and_compiler_refresh(pilot, tmp_path, monkeypatch):
    agent, tasks, gold = pilot
    task = tasks[0]
    with agent.open(write=False) as registry:
        assert agent.tasks(registry)[1] == tasks
    path = tmp_path / "result.json"
    atomic_write_json(path, submission(task))
    publish = ArtifactCache.publish_artifact

    def break_before_cache(*args, **kwargs):
        raise OSError("simulated interruption after registry insertion")

    monkeypatch.setattr(ArtifactCache, "publish_artifact", break_before_cache)
    rejected = agent.run("import", path=path)
    assert rejected["completed"] == 0 and rejected["errors"]
    saved = json.loads((agent.root / "checkpoints" / "progress.json").read_text(encoding="utf-8"))
    assert saved["failed_pair_ids"] == [task["pair_id"]]

    monkeypatch.setattr(ArtifactCache, "publish_artifact", publish)
    assert agent.run("resume")["pending"] == 2
    report = agent.run("import", path=path)
    assert report["import_activity"] == {"imported": 1} and report["completed"] == 1
    assert agent.run("resume")["pending_pair_ids"] == [tasks[1]["pair_id"]]
    assert agent.run("import", path=path)["import_activity"] == {"cache_hit": 1}
    with agent.open(write=False) as registry:
        assert len(registry.list_annotations(provider=PROFILE)) == 4
        assert not registry.list_annotation_requests(provider=PROFILE)
        assert all(r["verification_status"] == "provisional" for r in registry.list_annotations(provider=PROFILE))
        assert not registry.list_gold_labels()
    assert gold.read_bytes() == b'{"identity":null}\n'

    compiler = agent.service.config.prompt_compiler
    compiler.template_version = "2.0.0"
    agent.run("resume")
    row, = read_jsonl(agent.root / "instructions" / "instructions.jsonl")
    assert row["template_version"] == "2.0.0" and row["training_approved"] is False
    assert "Generate" in row["instruction_text"]
    assert row["target_caption"] == "Fixture caption."


def test_import_rejects_invalid_json_ids_evidence_and_approval(pilot, tmp_path):
    agent, tasks, _ = pilot
    path = tmp_path / "broken.json"
    path.write_text("{", encoding="utf-8")
    assert agent.run("import", path=path)["errors"]
    for target, key, value in (
        ("root", "pair_id", "unknown"),
        ("root", "task_fingerprint", "wrong_fingerprint"),
        ("root", "training_approved", True),
        ("pair_annotation", "reference_asset_ids", ["wrong_reference"]),
        ("target_annotation", "asset_id", "wrong_target"),
        ("target_annotation", "evidence_notes", []),
        ("product_profile", "evidence_asset_ids", ["wrong_evidence"]),
        ("pair_annotation", "target_caption", ""),
    ):
        doc = submission(tasks[0])
        node = doc if target == "root" else doc["observation"][target]
        node[key] = value
        atomic_write_json(path, doc)
        result = agent.run("import", path=path)
        assert result["errors"] and result["completed"] == 0


def test_conflicting_observations_and_explicit_revision_remain_traceable(pilot, tmp_path):
    agent, tasks, _ = pilot
    t = tasks[0]
    initial, adjusted = submission(t), deepcopy(submission(t))
    adjusted["observation"]["pair_annotation"]["target_caption"] = "Refined fixture caption."
    p = tmp_path / "first.json"
    atomic_write_json(p, initial)
    first = agent.run("import", path=p)
    assert first["import_activity"] == {"imported": 1}
    checkpoint = agent.root / "checkpoints" / "progress.json"
    original_id, = json.loads(checkpoint.read_text())["observation_fingerprints"][t["pair_id"]]

    revised = deepcopy(adjusted)
    revised["supersedes_observation_fingerprint"] = original_id
    atomic_write_json(p, revised)
    assert not agent.run("import", path=p)["conflicting_pair_ids"]
    assert len(list((agent.root / "results").glob("*.json"))) == 2
    atomic_write_json(p, adjusted)
    result = agent.run("import", path=p)
    assert result["conflicting_pair_ids"] == [t["pair_id"]]
    assert read_jsonl(agent.root / "instructions" / "instructions.jsonl") == []
    row, = read_jsonl(agent.reports / "phase_04b_agent_semantic_decisions.jsonl")
    assert row["decision"] == "REVIEW" and row["training_approved"] is False

