"""Derive preview and export eligibility from current IDEP evidence."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass
from typing import Any

from pydantic import ValidationError

from ..annotation.agent_assisted import SNAPSHOT, AgentAnnotation, AgentObservation, read_jsonl
from ..annotation.contracts import CompiledTrainingInstruction, IdentityConsistency, PresenceStatus, SemanticDecision
from ..annotation.profiles import DEFAULT_PRODUCTION_PLAN_FILENAME
from ..annotation.validator import UNRESOLVED_RIGHTS_CHECKS
from ..core.cache import ArtifactCache
from ..core.hashing import canonical_hash, hash_bytes_sha256
from ..core.schemas import ProductCategory, QualityStatus, TrainingEligibility, TrainingRightsStatus
from .contracts import ImageBinding, Sample
from .splitting import GroupLink
from .versioning import resolve_image


@dataclass(frozen=True)
class AssetEvidence:
    asset_id: str
    binding: ImageBinding | None
    technically_valid: bool
    rights: TrainingRightsStatus
    approved: bool
    synthetic_status: str


@dataclass(frozen=True)
class Candidate:
    pair_id: str
    sku_id: str
    family_id: str
    category: ProductCategory
    references: tuple[str, ...]
    target: str
    approval: TrainingEligibility
    blocked: bool


@dataclass(frozen=True)
class Eligibility:
    pair_id: str
    technically_valid: bool
    annotated: bool
    semantic_decision: str
    rights_verified: bool
    explicit_training_approval: bool
    export_eligible: bool
    preview_eligible: bool
    exclusions: tuple[str, ...]


def assess(candidate: Candidate, assets: list[AssetEvidence], receipts: list[dict],
           instruction: CompiledTrainingInstruction | None) -> tuple[Eligibility, Sample | None]:
    technical = (not candidate.blocked and len(assets) == len(candidate.references) + 1
                 and tuple(a.asset_id for a in assets) == (*candidate.references, candidate.target)
                 and all(a.technically_valid and a.binding for a in assets))
    rights = bool(assets) and all(a.rights == TrainingRightsStatus.CONFIRMED for a in assets)
    approved = (candidate.approval == TrainingEligibility.APPROVED
                and bool(assets) and all(a.approved for a in assets))
    exclusions = []
    if not technical:
        exclusions.append("ASSET_OR_PAIR_TECHNICALLY_BLOCKED")
    if not rights:
        exclusions.append("TRAINING_RIGHTS_UNCONFIRMED")
    if not approved:
        exclusions.append("EXPLICIT_TRAINING_APPROVAL_REQUIRED")
    for asset in assets:
        if asset.synthetic_status != "real_photo":
            exclusions.append(f"REAL_PHOTO_NOT_VERIFIED:{asset.asset_id}")
    semantic = "UNKNOWN"
    preview = False
    sample = None
    if len(receipts) != 1:
        exclusions.append("CONFLICTING_CURRENT_OBSERVATIONS" if receipts else "CURRENT_ANNOTATION_MISSING")
    else:
        receipt = receipts[0]
        joint = AgentObservation.model_validate(receipt["submission"]).observation
        provenance, decision = receipt["provenance"], receipt["decision"]
        semantic = decision["decision"]
        pair = joint.pair_annotation
        target = joint.target_annotation
        refs = joint.reference_annotations
        image_rows = [*refs, target]
        prompt = provenance["annotation_prompt_version"]
        observation_fp = provenance["observation_fingerprint"]
        critical = []
        if ((pair.pair_id, pair.sku_id, tuple(pair.reference_asset_ids), pair.target_asset_id)
                != (candidate.pair_id, candidate.sku_id, candidate.references, candidate.target)
                or tuple(image.asset_id for image in image_rows) != (*candidate.references, candidate.target)
                or tuple(a.binding.sha256 if a.binding else None for a in assets)
                != tuple(provenance["ordered_input_image_hashes"])):
            critical.append("ANNOTATION_INPUTS_CHANGED")
        if semantic != SemanticDecision.PASS.value:
            critical.append(f"SEMANTIC_{semantic}")
        if pair.identity_consistency != IdentityConsistency.EXACT_SKU_MATCH:
            critical.append("EXACT_IDENTITY_UNVERIFIED")
        if target.product_count == 0 and target.box_count in {None, 0}:
            critical.append("TARGET_PRODUCT_NOT_VISIBLE")
        if target.product_visibility == "texture_only" or all(r.product_visibility == "texture_only" for r in refs):
            critical.append("TEXTURE_WITHOUT_VISIBLE_IDENTITY")
        if any(item.overlay_presence != PresenceStatus.ABSENT or item.watermark_presence != PresenceStatus.ABSENT
               for item in image_rows):
            critical.append("OVERLAY_OR_WATERMARK_UNRESOLVED")
        if pair.unresolved_uncertainties or pair.contradictory_evidence or (
            set(decision["unresolved_checks"]) - set(UNRESOLVED_RIGHTS_CHECKS)
        ):
            critical.append("UNRESOLVED_CRITICAL_EVIDENCE")
        if prompt not in {"1.0.0", "2.0.0"} or joint.schema_version != "1.0.0":
            critical.append("INCOMPATIBLE_ANNOTATION_VERSION")
        if provenance.get("release_mode") == "provisional_unverified_gold":
            exclusions.append("INDEPENDENT_ANNOTATION_RELEASE_PENDING")
        if (instruction is None or instruction.template_version != "3.0.0"
                or instruction.pair_id != candidate.pair_id or instruction.sku_id != candidate.sku_id
                or instruction.upstream_annotation_fingerprints.get("agent_observation") != observation_fp
                or instruction.target_caption != pair.target_caption or not instruction.excluded_overlay_claims
                or hash_bytes_sha256(instruction.instruction_text.encode()) != instruction.instruction_sha256
                or instruction.included_theme != target.primary_theme.value
                or instruction.included_role != target.primary_role.value):
            critical.append("NO_COMPATIBLE_BOUND_INSTRUCTION")
        exclusions.extend(critical)
        if technical and not critical and instruction is not None:
            refs_bindings = tuple(a.binding for a in assets[:-1])
            target_binding = assets[-1].binding
            compiler_fp = canonical_hash(instruction.model_dump(mode="json"))
            try:
                sample = Sample(
                    sample_id=Sample.identity_digest(
                        candidate.pair_id, refs_bindings, target_binding, observation_fp, compiler_fp,
                    ),
                    pair_id=candidate.pair_id, dataset_version="working", sku_id=candidate.sku_id,
                    product_family_id=candidate.family_id, category=candidate.category,
                    ordered_reference_images=refs_bindings, target_image=target_binding,
                    training_instruction=instruction.instruction_text, target_caption=instruction.target_caption,
                    semantic_role=target.primary_role, primary_theme=target.primary_theme,
                    secondary_themes=tuple(target.secondary_themes), annotation_fingerprint=observation_fp,
                    compiler_fingerprint=compiler_fp, compiler_version=instruction.template_version,
                    annotation_schema_version=joint.schema_version, annotation_prompt_version=prompt,
                    split="train", rights_status=TrainingRightsStatus.CONFIRMED if rights else TrainingRightsStatus.UNVERIFIED,
                    training_approved=not exclusions,
                )
            except ValidationError:
                exclusions.append("CANONICAL_SAMPLE_CONTRACT_INVALID")
            preview = sample is not None
    eligible = preview and not exclusions
    return Eligibility(candidate.pair_id, bool(technical), bool(receipts), semantic, rights, approved,
                       eligible, preview, tuple(sorted(set(exclusions)))), sample


def inventory(service, registry, *, verify_images: bool = False) -> dict[str, Any]:
    """Build one candidate view from an open read-only registry transaction."""
    conn = registry.connect()
    batch_ids = service._resolve_batch_ids(registry, snapshot_id=SNAPSHOT)
    population = service._load_population(registry, batch_ids)
    routes = population["routing_records"]
    assets = _assets(service, conn, {aid for route in routes for aid in [*route.reference_asset_ids, route.target_asset_id]},
                     verify_images=verify_images)
    approvals = dict(conn.execute("SELECT pair_id,training_eligibility FROM pairs"))
    observations, instructions = _current_evidence(service, registry)
    samples = []
    stats = []
    for route in routes:
        pid = route.pair_id
        product = population["product_meta_by_sku"][route.sku_id]
        candidate = Candidate(
            pid, route.sku_id, product["product_family_id"], ProductCategory(route.producer_category),
            tuple(route.reference_asset_ids), route.target_asset_id, TrainingEligibility(approvals[pid]),
            route.risk_category.value == "BLOCKED",
        )
        decision, sample = assess(
            candidate, [assets[aid] for aid in [*route.reference_asset_ids, route.target_asset_id]],
            observations.get(pid, []), instructions.get(pid),
        )
        stats.append(decision)
        if sample is not None:
            samples.append(sample)
    links = duplicate_evidence(conn, {asset.binding.sha256 for asset in assets.values() if asset.binding})
    rows = [asdict(item) for item in stats]
    return {
        "source_snapshot_id": SNAPSHOT, "eligibility_policy_version": "1.0.0",
        "registry_snapshot_id": canonical_hash({
            "batch_ids": batch_ids, "eligibility": rows,
            "assets": {aid: asdict(item) for aid, item in assets.items()},
            "observation_inputs": {pid: [row["provenance"]["observation_fingerprint"] for row in receipts]
                                   for pid, receipts in observations.items()},
            "compiler_inputs": {pid: canonical_hash(row) for pid, row in instructions.items()},
            "links": links,
        }),
        "pairs": rows, "candidate_count": len(rows), "annotated_count": sum(row.annotated for row in stats),
        "semantic_distribution": dict(Counter(row.semantic_decision for row in stats)),
        "approved_export_count": sum(item.export_eligible for item in stats),
        "preview_count": len(samples), "samples": samples, "grouping_links": links,
    }


def _current_evidence(service, registry):
    observations = defaultdict(list)
    instructions = {}
    configurations = [
        (AgentAnnotation(service), service.storage_root / service.config.storage.reports_dir
         / "phase_04c_calibrated_instructions.jsonl"),
    ]
    seen_batches: set[str] = set()
    plan_path = service.storage_root / service.config.storage.reports_dir / DEFAULT_PRODUCTION_PLAN_FILENAME
    if plan_path.is_file():
        plan = json.loads(plan_path.read_bytes())
        for batch in plan["batches"]:
            seen_batches.add(batch["batch_id"])
            configurations.append(
                (AgentAnnotation.for_profile(service, "production_v2", batch_id=batch["batch_id"]), None)
            )
    prod_root = service.storage_root / service.config.storage.annotations_dir / "agent_assisted" / "production"
    if prod_root.is_dir():
        for bundle_path in sorted(prod_root.glob("*/tasks/execution_bundle.json")):
            bundle = json.loads(bundle_path.read_bytes())
            prof = bundle.get("profile") or {}
            bid = prof.get("batch_id")
            pfile = prof.get("plan_filename")
            if bid and pfile and bid not in seen_batches:
                seen_batches.add(bid)
                configurations.append(
                    (
                        AgentAnnotation.for_profile(
                            service,
                            "production_v2",
                            batch_id=bid,
                            plan_filename=pfile,
                        ),
                        None,
                    )
                )
    for agent, instruction_path in configurations:
        if not (agent.root / "results").is_dir():
            continue
        _, tasks, _ = agent.tasks(registry)
        for pid, receipts in agent.current(ArtifactCache(service.cache_root, registry), tasks).items():
            observations[pid].extend(receipts)
        if instruction_path is None:
            instruction_path = agent.root / "instructions" / "instructions.jsonl"
        if instruction_path.is_file():
            for row in read_jsonl(instruction_path):
                instruction = CompiledTrainingInstruction.model_validate(row)
                if instruction.pair_id in instructions:
                    observations[instruction.pair_id].clear()
                instructions[instruction.pair_id] = instruction
    return observations, instructions


def _assets(service, conn, asset_ids, *, verify_images: bool):
    verification = defaultdict(set)
    for asset_id, payload in conn.execute(
        "SELECT entity_id,annotation_payload_json FROM annotations "
        "WHERE entity_type='asset' AND verification_status='verified'"
    ):
        quality = json.loads(payload).get("management_fields", {}).get("group_09_quality_annotations", {})
        if "synthetic_status" in quality:
            verification[asset_id].add(quality["synthetic_status"])
    assets = {}
    for row in conn.execute(
        """SELECT a.*, c.canonical_storage_path FROM assets a
           JOIN content_objects c ON a.content_sha256 = c.content_sha256 ORDER BY a.asset_id"""
    ):
        aid = row["asset_id"]
        if aid not in asset_ids:
            continue
        binding = None
        try:
            candidate = ImageBinding(
                asset_id=aid, sha256=row["content_sha256"], path=row["canonical_storage_path"],
                width=row["width"], height=row["height"], byte_size=row["file_size_bytes"],
                media_type=row["media_type"],
            )
            resolve_image(service.storage_root, candidate, verify=verify_images or bool(row["training_approved"]))
            binding = candidate
        except (OSError, ValueError):
            pass
        states = verification[aid]
        assets[aid] = AssetEvidence(
            aid, binding, binding is not None and row["quality_status"] in {
                QualityStatus.ELIGIBLE.value, QualityStatus.VISUALLY_ELIGIBLE.value,
            }, TrainingRightsStatus(row["training_rights_status"]), bool(row["training_approved"]),
            next(iter(states)) if len(states) == 1 else "unverified",
        )
    return assets


def duplicate_evidence(conn, hashes: set[str]) -> list[GroupLink]:
    links = []
    for row in conn.execute(
        """SELECT candidate_id,content_hash_a,content_hash_b,candidate_type,review_status
           FROM duplicate_candidates WHERE is_active=1 ORDER BY candidate_id"""
    ):
        left, right = row["content_hash_a"], row["content_hash_b"]
        if left not in hashes or right not in hashes or left == right or row["review_status"] == "rejected":
            continue
        links.append(GroupLink(
            f"sha256:{left}", f"sha256:{right}", row["candidate_type"], row["candidate_id"],
            row["review_status"] == "confirmed",
        ))
    return links
