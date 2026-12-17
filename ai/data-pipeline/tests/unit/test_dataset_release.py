"""Regression cases for release gates, split lineage, and the FLUX.3 package."""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from PIL import Image

from recut_dataset.annotation.contracts import CompiledTrainingInstruction
from recut_dataset.core.hashing import canonical_hash, hash_bytes_sha256, hash_file_sha256
from recut_dataset.core.schemas import ProductCategory, TrainingEligibility, TrainingRightsStatus
from recut_dataset.dataset.contracts import ImageBinding, Release, Sample, SplitPolicy
from recut_dataset.dataset.eligibility import AssetEvidence, Candidate, assess
from recut_dataset.dataset.splitting import GroupLink
from recut_dataset.dataset.versioning import build_release, publish_release
from recut_dataset.export.flux import export_bundle, materialize, validate_bundle
from recut_dataset.export.packaging import drive_plan

STAMP = datetime(2026, 12, 17, tzinfo=timezone.utc)


def make_binding(root, asset_id, value):
    path = root / f"{asset_id}.png"
    Image.new("RGB", (512, 512), (value, value // 2, 0)).save(path)
    return ImageBinding(asset_id=asset_id, sha256=hash_file_sha256(path), path=path.name,
                        media_type="image/png", width=512, height=512, byte_size=path.stat().st_size)


def sample(root, n, *, refs=None, family=None, sku=None):
    refs = refs or tuple(make_binding(root, f"ref{n}_{i}", n * 7 + i) for i in (1, 2))
    target = make_binding(root, f"target{n}", n * 7 + 3)
    pid = f"pair{n}"
    fp = canonical_hash(pid)
    return Sample(
        dataset_version="working", sample_id=Sample.identity_digest(pid, refs, target, fp, fp),
        pair_id=pid, sku_id=sku or f"sku{n}", product_family_id=family or f"family{n}", category="serum",
        ordered_reference_images=refs, target_image=target,
        training_instruction="Create a photo featuring the same white sample bottle.",
        target_caption="A fixture bottle is visible.", semantic_role="hero", primary_theme="other",
        annotation_fingerprint=fp, compiler_fingerprint=fp, annotation_prompt_version="2.0.0",
        annotation_schema_version="1.0.0", compiler_version="3.0.0", split="train", rights_status="confirmed",
        training_approved=True,
    )


def release(samples, version="fixture_v001", **kwargs):
    result, _ = build_release(
        samples, version=version, source_snapshot="fixture:contract-tests", registry_snapshot="0" * 64,
        created_at=STAMP, kind="fixture", **kwargs,
    )
    return result


def test_group_transitive_leakage_and_stable_seed(tmp_path):
    original = sample(tmp_path, 1)
    family = sample(tmp_path, 2, family=original.product_family_id)
    shared_ref = sample(tmp_path, 3, refs=family.ordered_reference_images)
    revised_sku = sample(tmp_path, 4, sku=shared_ref.sku_id)
    campaign = sample(tmp_path, 5)
    others = [sample(tmp_path, i) for i in range(6, 12)]
    link = GroupLink(f"id:{revised_sku.target_image.asset_id}", f"id:{campaign.target_image.asset_id}",
                     "verified_campaign", "ev_1", True)
    unresolved = GroupLink(f"id:{original.target_image.asset_id}", f"id:{others[0].target_image.asset_id}",
                           "candidate_near_duplicate", "ev_2")
    rows = [original, family, shared_ref, revised_sku, campaign, *others]
    bundled = release(rows, links=[link, unresolved])
    assert bundled == release(reversed_rows := list(reversed(rows)), links=[unresolved, link])
    assert len(reversed_rows) == len(rows)
    assert any(set(g.pair_ids) == {s.pair_id for s in rows[:5]} for g in bundled.groups)
    assert len(bundled.groups) == 7


def test_incremental_held_out_groups_and_conflicting_connection(tmp_path):
    originals = [sample(tmp_path, i) for i in range(1, 11)]
    initial = release(originals, policy=SplitPolicy(target_percent=(50, 30, 20)))
    prior = {item.pair_id: item.split for item in initial.samples}
    splits = {item.split: item for item in initial.samples}
    held_out = splits["test"]
    expanded_item = sample(tmp_path, 12, family=held_out.product_family_id)
    expanded = release([*originals, expanded_item], "fixture_v002", parent=initial)
    assert expanded.parent_digest == initial.release_digest
    assert expanded.parent_version == initial.dataset_version
    assert all(s.split == prior[s.pair_id] for s in expanded.samples if s.pair_id in prior)
    assert next(s for s in expanded.samples if s.pair_id == expanded_item.pair_id).split == "test"
    omitted = release([s for s in originals if s.pair_id != held_out.pair_id], "fixture_v003", parent=initial)
    restored = release(originals, "fixture_v004", parent=omitted)
    assert {item.pair_id: item.split for item in restored.samples} == prior
    conflict = GroupLink(f"family:{held_out.product_family_id}", f"family:{splits['train'].product_family_id}",
                         "verified_packaging_variant", "ev_ok", True)
    with pytest.raises(ValueError, match="Existing splits now linked"):
        release(originals, "fixture_conflict", parent=initial, links=[conflict])


def test_release_hash_and_immutable_publish(tmp_path):
    item = sample(tmp_path, 1)
    first = release([item])
    path = tmp_path / "release.json"
    assert publish_release(path, first)
    assert not publish_release(path, first)
    modified = release([item, sample(tmp_path, 2)])
    with pytest.raises(ValueError, match="different digest"):
        publish_release(path, modified)
    assert Release.model_validate_json(path.read_bytes()) == first
    wrong = json.loads(path.read_bytes())
    wrong["samples"][0]["training_instruction"] += " Changed."
    with pytest.raises(ValueError, match="manifest digest"):
        Release.model_validate(wrong)


def test_trainer_contract_preserves_order_and_validates_existing_paths(tmp_path):
    item = sample(tmp_path, 1)
    target_root = tmp_path / "export"
    rel = release([item])
    bundle, first = export_bundle(rel, tmp_path, target_root)
    manifest = target_root / "manifests" / f"{bundle['package_id']}.json"
    valid = validate_bundle(target_root, manifest, release=rel)
    assert first["new_objects"] == 3
    assert [a["asset_id"] for a in valid["rows"][0]["references"]] == [a.asset_id for a in item.ordered_reference_images]
    assert valid["rows"][0]["caption"] == item.training_instruction
    view = materialize(target_root, manifest, release=rel)
    assert view["views"]["train"]["control_path"] == ["train/reference_01", "train/reference_02"]
    assert export_bundle(rel, tmp_path, target_root)[1]["new_image_bytes"] == 0
    assert drive_plan(target_root, manifest, (manifest,))["estimated_upload_bytes"] == manifest.stat().st_size
    (target_root / valid["objects"][0]["path"]).unlink()
    with pytest.raises(ValueError, match="Missing or damaged"):
        validate_bundle(target_root, manifest, release=rel)
    (tmp_path / item.target_image.path).unlink()
    with pytest.raises(ValueError, match="Missing or out-of-root image"):
        export_bundle(rel, tmp_path, tmp_path / "fresh")


def test_unapproved_preview_cannot_enter_trainer(tmp_path):
    item = sample(tmp_path, 1)
    preview, _ = build_release(
        [item], version="preview_v001", source_snapshot="fixture:contract-tests", registry_snapshot="0" * 64,
        created_at=STAMP, kind="preview",
    )
    assert not preview.samples[0].training_approved
    with pytest.raises(ValueError, match="explicitly authorized"):
        export_bundle(preview, tmp_path, tmp_path / "export")


def test_export_checks_for_leakage_after_transform(tmp_path):
    target_root = tmp_path / "export"
    rel = release([sample(tmp_path, 1), sample(tmp_path, 2)], policy=SplitPolicy(target_percent=(50, 50, 0)))
    bundle, _ = export_bundle(rel, tmp_path, target_root)
    first, second = bundle["rows"]
    assert first["split"] != second["split"]
    # Simulate a collision between exported derivatives while keeping the original release distinct.
    second["target"] = first["target"]
    bundle["manifest_digest"] = canonical_hash({k: v for k, v in bundle.items() if k != "manifest_digest"})
    altered = tmp_path / "altered.json"
    altered.write_text(json.dumps(bundle), encoding="utf-8")
    with pytest.raises(ValueError, match="Identical exported image"):
        validate_bundle(target_root, altered)


def evidence(item):
    refs = [ref.asset_id for ref in item.ordered_reference_images]
    target = item.target_image.asset_id
    image = {"overlay_presence": "absent", "watermark_presence": "absent", "domain_validity": "valid"}
    receipt = {
        "provenance": {"annotation_prompt_version": "2.0.0", "observation_fingerprint": item.annotation_fingerprint,
                       "ordered_input_image_hashes": [im.sha256 for im in (*item.ordered_reference_images, item.target_image)]},
        "decision": {"decision": "PASS", "unresolved_checks": ["training_rights_verification"]},
        "submission": {
            "pair_id": item.pair_id, "task_fingerprint": "0" * 64, "inspected_images": ["manifest_image"] * 3,
            "observation": {
                "product_profile": {"sku_id": item.sku_id, "category": "serum"},
                "reference_annotations": [dict(image, asset_id=ref) for ref in refs],
                "target_annotation": dict(image, asset_id=target, product_count=1, primary_theme="other"),
                "pair_annotation": {"pair_id": item.pair_id, "sku_id": item.sku_id, "reference_asset_ids": refs,
                                    "target_asset_id": target, "target_caption": item.target_caption,
                                    "identity_consistency": "exact_sku_match", "semantic_decision": "PASS"},
            },
        },
    }
    instr = CompiledTrainingInstruction(
        pair_id=item.pair_id, sku_id=item.sku_id, instruction_text=item.training_instruction,
        target_caption=item.target_caption, template_version="3.0.0", included_role="hero", included_theme="other",
        preservation_constraints=["product identity"], excluded_overlay_claims=True,
        instruction_sha256=hash_bytes_sha256(item.training_instruction.encode()),
        upstream_annotation_fingerprints={"agent_observation": item.annotation_fingerprint},
    )
    return receipt, instr


@pytest.mark.parametrize(
    "approved,rights,synthetic,eligible,reason",
    [
        (False, True, "real_photo", False, "EXPLICIT_TRAINING_APPROVAL_REQUIRED"),
        (False, False, "real_photo", False, "TRAINING_RIGHTS_UNCONFIRMED"),
        (True, True, "unverified", False, "REAL_PHOTO_NOT_VERIFIED"),
        (True, True, "real_photo", True, None),
    ],
)
def test_semantic_pass_and_explicit_eligibility(tmp_path, approved, rights, synthetic, eligible, reason):
    item = sample(tmp_path, 1)
    refs = tuple(ref.asset_id for ref in item.ordered_reference_images)
    candidate = Candidate(item.pair_id, item.sku_id, item.product_family_id, ProductCategory.SERUM,
                          refs, item.target_image.asset_id,
                          TrainingEligibility.APPROVED if approved else TrainingEligibility.ELIGIBLE_UNAPPROVED, False)
    assets = [
        AssetEvidence(image.asset_id, image, True,
                      TrainingRightsStatus.CONFIRMED if rights else TrainingRightsStatus.UNVERIFIED, approved, synthetic)
        for image in (*item.ordered_reference_images, item.target_image)
    ]
    receipt, instr = evidence(item)
    decision, output = assess(candidate, assets, [receipt], instr)
    assert decision.preview_eligible and decision.export_eligible is eligible
    assert output.training_approved == eligible
    if reason:
        assert any(value.startswith(reason) for value in decision.exclusions)
    receipt["submission"]["observation"]["target_annotation"]["product_visibility"] = "texture_only"
    blocked, output = assess(candidate, assets, [receipt], instr)
    assert "TEXTURE_WITHOUT_VISIBLE_IDENTITY" in blocked.exclusions
    assert not blocked.preview_eligible and output is None
