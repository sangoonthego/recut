"""Versioned, agent-agnostic offline task export and validated observation import."""

from __future__ import annotations

import io
import json
import textwrap
from collections import Counter, defaultdict
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from uuid import uuid4

from PIL import Image, ImageDraw, ImageFont, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from ..core.cache import ArtifactCache, atomic_write_bytes, atomic_write_json
from ..core.hashing import canonical_hash, hash_bytes_sha256, hash_file_sha256
from ..core.registry import ProcessingRegistry
from ..core.schemas import AnnotationEntityType, AnnotationLevel, PipelineRunStatus, StageRunStatus, utc_now
from .contracts import (
    JointPairAnnotationPayload,
    PilotSampleRecord,
    PromptCompilerConfig,
    RiskCategory,
    RiskRoutingRecord,
    SemanticDecision,
)
from .profiles import (
    DEFAULT_PRODUCTION_PLAN_FILENAME,
    DEFAULT_SNAPSHOT_ID,
    LEGACY_PILOT_AGENT,
    AnnotationProfile,
    ExecutionProvenance,
    PromptFingerprint,
    ReleaseGateError,
    compute_canonical_prompt_fingerprint,
    compute_compiler_fingerprint,
    merge_execution_provenance,
    resolve_annotation_profile,
    resolve_legacy_pilot_prompt_fingerprint,
)
from .prompt_compiler import TrainingInstructionCompiler
from .service import AnnotationService
from .validator import build_validated_annotation_record, evaluate_pair_semantic_decision, parse_and_validate_response

SNAPSHOT = DEFAULT_SNAPSHOT_ID
PROFILE = "agent_assisted_visual"
AGENT = LEGACY_PILOT_AGENT  # Retained solely as a legacy compatibility constant for pilot_v001.
VERSION = "1.0.0"
STAGE = "agent_visual_observation"
DENIED_PROCESSING_STATUSES = frozenset({"denied", "restricted", "blocked"})
PRODUCTION_PLAN_SHA256 = "8b2df1732d7925c6ea949b88db91ba7760f265fbebb9cbaa1972db388975a329"


class AgentObservation(BaseModel):
    """Submission envelope. Visual fields belong to the existing joint contract."""

    model_config = ConfigDict(extra="forbid")

    pair_id: str
    task_fingerprint: str
    inspected_images: list[str] = Field(min_length=2)
    observation: JointPairAnnotationPayload
    supersedes_observation_fingerprint: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    execution_provenance: ExecutionProvenance | None = None


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line.strip()]


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    atomic_write_bytes(path, "".join(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n" for row in rows).encode())


def existing_file(root: Path, relative: str) -> Path:
    candidate = root / relative
    resolved = candidate.resolve()
    if Path(relative).is_absolute() or not resolved.is_relative_to(root.resolve()) or not resolved.is_file():
        raise ValueError(f"Missing or unsafe dataset input: {relative}")
    return resolved


def plan_digest(value: Any) -> str:
    """Phase 04C plans hash sorted compact UTF-8 JSON."""
    return hash_bytes_sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _task_rank(task: dict[str, Any]) -> int:
    if "pilot_rank" in task:
        return int(task["pilot_rank"])
    if "batch_rank" in task:
        return int(task["batch_rank"])
    return 0


class AgentAnnotation:
    """Agent-agnostic task exporter, validated observation importer, and checkpoint manager."""

    def __init__(
        self,
        service: AnnotationService,
        *,
        profile: AnnotationProfile | None = None,
        execution_provenance: ExecutionProvenance | None = None,
        allow_provisional: bool = False,
        enforce_release_gate: bool | None = None,
    ) -> None:
        self.service = service
        self.profile = profile or resolve_annotation_profile("legacy_pilot_v1")
        self.execution_provenance = execution_provenance
        self.allow_provisional = allow_provisional
        self.enforce_release_gate = (
            self.profile.enforce_release_gate if enforce_release_gate is None else enforce_release_gate
        )
        self.store = service.storage_root
        self.reports = self.store / service.config.storage.reports_dir
        self.root = self.store / service.config.storage.annotations_dir / "agent_assisted" / self.profile.workspace_rel_dir
        self.prompt = service.prompts_dir / self.profile.prompt_filename
        self.schema_version = service.config.schema_version
        self.prompt_version = self.profile.prompt_version
        self.batch_identifier = self.profile.batch_id
        self.task_manifest_name = self.profile.task_manifest_name
        self.report_prefix = self.profile.report_prefix
        self.compiler_template_version = self.profile.compiler_template_version

    @classmethod
    def for_profile(
        cls,
        service: AnnotationService,
        profile_id: str = "legacy_pilot_v1",
        *,
        batch_id: str | None = None,
        execution_provenance: ExecutionProvenance | None = None,
        compiler_version: str | None = None,
        plan_filename: str = DEFAULT_PRODUCTION_PLAN_FILENAME,
        allow_provisional: bool = False,
        enforce_release_gate: bool | None = None,
    ) -> AgentAnnotation:
        profile = resolve_annotation_profile(
            profile_id,
            batch_id=batch_id,
            compiler_version=compiler_version,
            plan_filename=plan_filename,
        )
        return cls(
            service,
            profile=profile,
            execution_provenance=execution_provenance,
            allow_provisional=allow_provisional,
            enforce_release_gate=enforce_release_gate,
        )

    def effective_compiler_config(self) -> PromptCompilerConfig:
        config = self.service.config.prompt_compiler
        if self.profile.compiler_template_version is not None:
            return config.model_copy(update={"template_version": self.profile.compiler_template_version})
        return config

    def prompt_fingerprint(self) -> PromptFingerprint:
        if self.profile.mode == "pilot":
            manifest = self.root / "tasks" / self.task_manifest_name
            recorded: set[str] | None = None
            if manifest.is_file():
                recorded = {task["prompt_sha256"] for task in read_jsonl(manifest) if "prompt_sha256" in task}
            return resolve_legacy_pilot_prompt_fingerprint(self.prompt, recorded_prompt_hashes=recorded)
        return compute_canonical_prompt_fingerprint(self.prompt)

    def pilot_prompt_digest(self) -> str:
        return self.prompt_fingerprint().resolved_sha256

    @contextmanager
    def open(self, *, write: bool):
        if not write:
            with ProcessingRegistry.read_snapshot(self.service.registry_path) as registry:
                yield registry
            return
        registry = self.service._open_registry()
        try:
            with registry.execution_lock(operation="agent_annotation"):
                yield registry
        finally:
            registry.close()

    def _validate_profile_compatibility(self) -> None:
        if not self.prompt.is_file():
            raise ValueError(f"Configured annotation prompt is missing: {self.prompt}")
        if self.service.taxonomy.version != self.profile.taxonomy_version:
            raise ValueError(
                f"Taxonomy version mismatch: profile expects {self.profile.taxonomy_version!r}, "
                f"loaded {self.service.taxonomy.version!r}"
            )
        if self.schema_version != self.profile.schema_version:
            raise ValueError(
                f"Annotation schema version mismatch: profile expects {self.profile.schema_version!r}, "
                f"config has {self.schema_version!r}"
            )

    def tasks(self, registry) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        self._validate_profile_compatibility()
        if self.profile.mode == "production":
            return self._production_tasks(registry)
        return self._pilot_tasks(registry)

    def _pilot_tasks(self, registry) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        batch_ids = self.service._resolve_batch_ids(registry, snapshot_id=self.profile.snapshot_id)
        population = self.service._load_population(registry, batch_ids)
        routes = {route.pair_id: route for route in population["routing_records"]}
        pilot_path = self.reports / "phase_04_pilot_manifest.jsonl"
        pilot = [PilotSampleRecord.model_validate(row) for row in read_jsonl(pilot_path)]
        pilot_hash = hash_file_sha256(pilot_path)
        phase3 = {row["pair_id"]: row for row in read_jsonl(self.reports / "phase_03_annotation_input_manifest.jsonl")}
        prompt_hash = self.pilot_prompt_digest()
        if [p.pilot_rank for p in pilot] != list(range(1, len(pilot) + 1)) or len({p.pair_id for p in pilot}) != len(pilot):
            raise ValueError("Invalid frozen pilot ordering or duplicate pair")
        if not pilot or len(pilot) > 30 or self.service.config.pilot_sampling.seed != 42:
            raise ValueError("Expected the frozen seed-42 pilot")
        if self.store == self.service.default_production_store and (
            len(pilot),
            len({row.sku_id for row in pilot}),
            len({asset for row in pilot for asset in [*row.reference_asset_ids, row.target_asset_id]}),
        ) != (30, 29, 71):
            raise ValueError("Production pilot membership differs from the frozen population")

        tasks = []
        for sample in pilot:
            route = routes[sample.pair_id]
            upstream = phase3[sample.pair_id]
            ref_ids, target_id = sample.reference_asset_ids, sample.target_asset_id
            if (route.sku_id, route.reference_asset_ids, route.target_asset_id, route.pilot_stratum, route.risk_category) != (
                sample.sku_id,
                ref_ids,
                target_id,
                sample.pilot_stratum,
                sample.risk_category,
            ):
                raise ValueError(f"Frozen pilot disagrees with registry: {sample.pair_id}")
            manifest_images = [*upstream["references"], upstream["target"]]
            if [item["asset_id"] for item in manifest_images] != [*ref_ids, target_id]:
                raise ValueError(f"Phase 3 ordered image IDs disagree: {sample.pair_id}")

            sheet = f"silver/annotation_manifests/blind_gold_review_sheets/blind_gold_page_{(sample.pilot_rank - 1) // 6 + 1:02d}.jpg"
            sheet_meta = None
            if (self.store / sheet).is_file():
                sheet_meta = {
                    "path": sheet,
                    "sha256": hash_file_sha256(existing_file(self.store, sheet)),
                    "row": (sample.pilot_rank - 1) % 6 + 1,
                }

            images = []
            blocked = route.risk_category.value == "BLOCKED"
            for item in manifest_images:
                asset_id = item["asset_id"]
                asset = population["asset_info"][asset_id]
                if item["content_sha256"] != asset["content_sha256"]:
                    raise ValueError(f"Phase 3 content hash disagrees: {asset_id}")
                rights = asset["training_rights_status"]
                blocked |= item.get("annotation_processing_status") in DENIED_PROCESSING_STATUSES
                path = existing_file(self.store, item["image_path"])
                image_hash = hash_file_sha256(path)
                if item["image_path"].startswith("bronze/") and image_hash != item["content_sha256"]:
                    raise ValueError(f"Bronze original failed integrity check: {asset_id}")
                representations = {"manifest_image": {"path": item["image_path"], "sha256": image_hash}}
                if sheet_meta:
                    representations["blind_sheet"] = sheet_meta
                images.append(
                    {
                        "asset_id": asset_id,
                        "content_sha256": asset["content_sha256"],
                        "training_rights_status": rights,
                        "representations": representations,
                    }
                )
            blocked |= upstream.get("annotation_processing_status") in DENIED_PROCESSING_STATUSES
            task = {
                "snapshot_id": SNAPSHOT,
                "ingestion_batch_id": batch_ids[0],
                "pilot_seed": 42,
                "pilot_sha256": pilot_hash,
                "pilot_rank": sample.pilot_rank,
                "pair_id": sample.pair_id,
                "sku_id": sample.sku_id,
                "reference_asset_ids": ref_ids,
                "target_asset_id": target_id,
                "pilot_stratum": sample.pilot_stratum,
                "risk_category": sample.risk_category.value,
                "targeted_semantic_checks": sample.targeted_semantic_checks,
                "inputs": images,
                "relevant_product_metadata_sha256": canonical_hash(population["product_meta_by_sku"][sample.sku_id]),
                "annotation_method": PROFILE,
                "annotation_agent": AGENT,
                "agent_model_identifier": "unknown",
                "agent_model_revision": "unknown",
                "prompt_sha256": prompt_hash,
                "prompt_version": VERSION,
                "schema_version": self.schema_version,
                "blocked": blocked,
            }
            task["task_fingerprint"] = canonical_hash(task)
            tasks.append(task)
        return batch_ids[0], tasks, routes

    def _resolve_campaign_queue_batch(self) -> tuple[Path, dict[str, Any]] | None:
        """Resolve an M15000/S08 campaign queue_index.json batch when not served by legacy Phase 04C plans."""
        candidates: list[Path] = []
        if self.profile.plan_filename:
            raw_p = Path(self.profile.plan_filename)
            if raw_p.is_absolute():
                candidates.append(raw_p)
            else:
                candidates.append(self.store / self.profile.plan_filename)
                candidates.append(self.reports / self.profile.plan_filename)
        prod_root = self.store / self.service.config.storage.annotations_dir / "agent_assisted" / "production"
        candidates.extend(
            [
                prod_root / "m15000" / "s07_optimization" / "s08_queue" / "queue_index.json",
                prod_root / "m15000" / "queue_index.json",
            ]
        )
        seen: set[Path] = set()
        for qpath in candidates:
            try:
                resolved = qpath.resolve()
            except OSError:
                continue
            if resolved in seen or not resolved.is_file():
                continue
            seen.add(resolved)
            try:
                doc = json.loads(resolved.read_text(encoding="utf-8-sig"))
            except (ValueError, OSError):
                continue
            batches = doc.get("batches")
            if not isinstance(batches, list):
                continue
            matches = [
                b
                for b in batches
                if isinstance(b, dict) and b.get("batch_id") == self.profile.batch_id and b.get("manifest_path")
            ]
            if len(matches) == 1:
                return resolved, matches[0]
        return None

    def _campaign_batch_tasks(
        self,
        registry: ProcessingRegistry,
        queue_index_path: Path,
        batch_entry: dict[str, Any],
    ) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        """Load a non-legacy M15000/S08 production annotation batch manifest cleanly."""
        manifest_rel = str(batch_entry["manifest_path"])
        manifest_path = existing_file(self.store, manifest_rel)
        rows = read_jsonl(manifest_path)
        if not rows:
            raise ValueError(f"Campaign batch manifest is empty: {manifest_rel}")

        prompt_fp = self.prompt_fingerprint()
        compiler_cfg = self.effective_compiler_config()
        comp_fp = compute_compiler_fingerprint(compiler_cfg)
        plan_sha = hash_file_sha256(queue_index_path)

        conn = registry.connect()
        needed_aids = sorted(
            {
                aid
                for r in rows
                for aid in [*r["reference_asset_ids"], r["target_asset_id"]]
            }
        )
        db_assets: dict[str, dict[str, Any]] = {}
        for start in range(0, len(needed_aids), 500):
            chunk = needed_aids[start : start + 500]
            ph = ",".join("?" for _ in chunk)
            for db_row in conn.execute(
                f"SELECT asset_id, content_sha256, source_batch_id, training_rights_status FROM assets WHERE asset_id IN ({ph})",
                chunk,
            ):
                db_assets[str(db_row[0])] = {
                    "asset_id": str(db_row[0]),
                    "content_sha256": str(db_row[1]),
                    "source_batch_id": str(db_row[2]),
                    "training_rights_status": str(db_row[3]),
                }

        risk_map = {
            "STANDARD": RiskCategory.STANDARD,
            "IDENTITY_REVIEW": RiskCategory.IDENTITY_CONFLICT,
            "IDENTITY_CONFLICT": RiskCategory.IDENTITY_CONFLICT,
            "MULTI_RISK": RiskCategory.MULTI_RISK,
            "TARGET_REVIEW": RiskCategory.TARGET_REVIEW,
            "QUALITY_REVIEW": RiskCategory.REFERENCE_REVIEW,
            "QUALITY_OR_TARGET_REVIEW": RiskCategory.TARGET_REVIEW,
            "REFERENCE_REVIEW": RiskCategory.REFERENCE_REVIEW,
            "REVIEW_FLAGGED": RiskCategory.MULTI_RISK,
            "SCREENED_OUT": RiskCategory.MULTI_RISK,
        }

        batch_dir = manifest_path.parent.parent
        sheet_cache: dict[int, dict[str, Any] | None] = {}
        tasks: list[dict[str, Any]] = []
        routes: dict[str, RiskRoutingRecord] = {}
        first_ingestion_batch = "m15000_campaign"

        for rank, spec in enumerate(rows, 1):
            pair_id = str(spec["pair_id"])
            sku_id = str(spec.get("canonical_sku_id") or spec["sku_id"])
            ref_ids = [str(a) for a in spec["reference_asset_ids"]]
            target_id = str(spec["target_asset_id"])
            ref_shas = [str(s) for s in spec["reference_content_sha256s"]]
            tgt_sha = str(spec["target_content_sha256"])
            ref_paths = [str(p) for p in (spec.get("reference_silver_paths") or spec["reference_bronze_paths"])]
            tgt_path = str(spec.get("target_silver_path") or spec["target_bronze_path"])

            bound_inputs: list[dict[str, Any]] = []
            ingestion_batch = first_ingestion_batch
            for aid, csha, img_rel in zip([*ref_ids, target_id], [*ref_shas, tgt_sha], [*ref_paths, tgt_path], strict=True):
                if aid not in db_assets:
                    raise ValueError(f"Campaign batch asset missing from registry: {aid}")
                asset = db_assets[aid]
                if asset["content_sha256"] != csha:
                    raise ValueError(f"Campaign batch content hash mismatch for {aid}")
                ingestion_batch = asset["source_batch_id"]
                if first_ingestion_batch == "m15000_campaign":
                    first_ingestion_batch = ingestion_batch
                img_file = existing_file(self.store, img_rel)
                img_sha = hash_file_sha256(img_file)
                bound_inputs.append(
                    {
                        "asset_id": aid,
                        "content_sha256": csha,
                        "training_rights_status": asset["training_rights_status"],
                        "representations": {"manifest_image": {"path": img_rel, "sha256": img_sha}},
                    }
                )

            raw_risk = str(spec.get("risk_category", "STANDARD"))
            mapped_risk = risk_map.get(raw_risk, RiskCategory.MULTI_RISK)
            flags = [str(f) for f in (spec.get("review_flags") or [])]
            routes[pair_id] = RiskRoutingRecord(
                pair_id=pair_id,
                sku_id=sku_id,
                reference_asset_ids=ref_ids,
                target_asset_id=target_id,
                phase3_pair_decision=str(spec.get("technical_status", "VALID_READY")),
                pilot_stratum=raw_risk,
                risk_category=mapped_risk,
                phase3_pair_reason_codes=flags,
                phase3_reference_reason_codes=[],
                phase3_target_reason_codes=[],
                targeted_semantic_checks=[str(c) for c in (spec.get("targeted_semantic_checks") or [])],
                has_cross_sku_conflict=(raw_risk == "IDENTITY_REVIEW" or any("CROSS_SKU" in f for f in flags)),
                duplicate_candidate_edge_count=0,
                producer_category=str(spec.get("category", "serum")),
                producer_target_role=str(spec.get("provisional_role", "unknown")),
                producer_target_theme="unknown",
            )

            task_core = {
                "annotation_method": PROFILE,
                "annotation_profile_id": self.profile.profile_id,
                "snapshot_id": "m15000",
                "ingestion_batch_id": ingestion_batch,
                "plan_sha256": plan_sha,
                "batch_id": self.profile.batch_id,
                "batch_rank": rank,
                "pair_id": pair_id,
                "sku_id": sku_id,
                "reference_asset_ids": ref_ids,
                "target_asset_id": target_id,
                "pilot_stratum": raw_risk,
                "risk_category": mapped_risk.value,
                "targeted_semantic_checks": [str(c) for c in (spec.get("targeted_semantic_checks") or [])],
                "inputs": bound_inputs,
                "prompt_version": self.profile.prompt_version,
                "prompt_sha256": prompt_fp.canonical_sha256,
                "prompt_fingerprint_policy": prompt_fp.policy_version,
                "taxonomy_version": self.profile.taxonomy_version,
                "schema_version": self.schema_version,
                "blocked": False,
            }
            task_fp = str(spec.get("task_fingerprint") or canonical_hash(task_core))

            sheet_idx = (rank - 1) // 5 + 1
            if sheet_idx not in sheet_cache:
                cand_sheet = batch_dir / "tasks" / "contact_sheets" / f"{self.profile.batch_id}_sheet_{sheet_idx:02d}.jpg"
                if cand_sheet.is_file():
                    sheet_rel = cand_sheet.relative_to(self.store).as_posix()
                    sheet_cache[sheet_idx] = {
                        "path": sheet_rel,
                        "sha256": hash_file_sha256(cand_sheet),
                        "sheet_index": sheet_idx,
                    }
                else:
                    sheet_cache[sheet_idx] = None

            task = json.loads(json.dumps(task_core))
            if sheet_cache[sheet_idx] is not None:
                row_meta = {**sheet_cache[sheet_idx], "row": (rank - 1) % 5 + 1}
                for item in task["inputs"]:
                    item["representations"]["contact_sheet"] = dict(row_meta)
            task["task_fingerprint"] = task_fp
            task["category"] = str(spec.get("category", "serum"))
            task["phase3_decision"] = str(spec.get("technical_status", "VALID_READY"))
            task["target_role"] = str(spec.get("provisional_role", "unknown"))
            task["target_theme"] = "unknown"
            task["compiler_version"] = compiler_cfg.template_version
            task["compiler_fingerprint"] = comp_fp
            tasks.append(task)

        return first_ingestion_batch, tasks, routes

    def _production_tasks(self, registry) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        assert self.profile.plan_filename is not None
        plan_path = self.reports / self.profile.plan_filename
        if not plan_path.is_file():
            campaign_match = self._resolve_campaign_queue_batch()
            if campaign_match is not None:
                return self._campaign_batch_tasks(registry, campaign_match[0], campaign_match[1])
            raise ValueError(f"Frozen production annotation plan not found: {plan_path}")
        plan_sha = hash_file_sha256(plan_path)
        is_default_prod = self.store == self.service.default_production_store
        if (
            is_default_prod
            and self.profile.plan_filename == DEFAULT_PRODUCTION_PLAN_FILENAME
            and plan_sha != PRODUCTION_PLAN_SHA256
        ):
            raise ValueError("Phase 04C production plan SHA-256 differs from the verified frozen plan")

        plan = json.loads(plan_path.read_text(encoding="utf-8-sig"))
        matching_batches = [b for b in plan.get("batches", []) if b.get("batch_id") == self.profile.batch_id]
        if len(matching_batches) != 1:
            campaign_match = self._resolve_campaign_queue_batch()
            if campaign_match is not None:
                return self._campaign_batch_tasks(registry, campaign_match[0], campaign_match[1])
            raise ValueError(f"Requested batch {self.profile.batch_id!r} was not found uniquely in production plan")

        prompt_fp = self.prompt_fingerprint()
        phase3_path = self.reports / "phase_03_annotation_input_manifest.jsonl"
        phase3_sha = hash_file_sha256(phase3_path)
        pilot_path = self.reports / "phase_04_pilot_manifest.jsonl"
        pilot_sha = hash_file_sha256(pilot_path)
        pilot_ids = {row["pair_id"] for row in read_jsonl(pilot_path)}

        if (
            plan.get("snapshot_id") != self.profile.snapshot_id
            or plan.get("calibration_prompt", {}).get("sha256") != prompt_fp.canonical_sha256
            or plan.get("calibration_prompt", {}).get("version") != self.profile.prompt_version
            or plan.get("phase3_manifest_sha256") != phase3_sha
            or plan.get("pilot_manifest_sha256") != pilot_sha
            or set(plan.get("excluded_completed_pilot_pairs", [])) != pilot_ids
        ):
            raise ValueError("Frozen production plan lineage disagrees with configured prompt or manifests")
        batch = matching_batches[0]
        selected = batch.get("pairs", [])
        selected_ids = [spec["pair_id"] for spec in selected]
        if (
            not selected
            or batch.get("pair_count") != len(selected)
            or len(set(selected_ids)) != len(selected)
            or pilot_ids.intersection(selected_ids)
        ):
            raise ValueError(f"Invalid or pilot-overlapping batch membership for {self.profile.batch_id}")

        if is_default_prod and self.profile.batch_id == "04d-batch-01":
            unique_skus = {spec["sku_id"] for spec in selected}
            unique_assets = {
                aid
                for spec in selected
                for aid in [*spec["reference_asset_ids"], spec["target_asset_id"]]
            }
            if (len(selected), len(unique_skus), len(unique_assets)) != (20, 20, 47):
                raise ValueError(
                    f"Batch 01 population mismatch: got ({len(selected)}, {len(unique_skus)}, {len(unique_assets)}), "
                    "expected (20, 20, 47)"
                )

        batch_ids = self.service._resolve_batch_ids(registry, snapshot_id=self.profile.snapshot_id)
        population = self.service._load_population(registry, batch_ids)
        routes = {route.pair_id: route for route in population["routing_records"]}
        phase3 = {row["pair_id"]: row for row in read_jsonl(phase3_path)}
        compiler_cfg = self.effective_compiler_config()
        comp_fp = compute_compiler_fingerprint(compiler_cfg)

        sheet_cache: dict[int, dict[str, Any] | None] = {}
        tasks: list[dict[str, Any]] = []
        for rank, spec in enumerate(selected, 1):
            pair_id = spec["pair_id"]
            if pair_id not in routes or pair_id not in phase3:
                raise ValueError(f"Planned pair missing from registry or Phase 3 manifest: {pair_id}")
            route = routes[pair_id]
            upstream = phase3[pair_id]
            refs, target = route.reference_asset_ids, route.target_asset_id
            upstream_inputs = [*upstream["references"], upstream["target"]]
            metadata_digest = plan_digest(population["product_meta_by_sku"][route.sku_id])
            expected_input_digest = plan_digest(
                {
                    "snapshot": self.profile.snapshot_id,
                    "input": {key: val for key, val in spec.items() if key != "planned_input_digest"},
                    "prompt_sha256": prompt_fp.canonical_sha256,
                    "phase3_manifest_sha256": phase3_sha,
                }
            )
            if (
                spec["reference_asset_ids"] != refs
                or spec["target_asset_id"] != target
                or spec["sku_id"] != route.sku_id
                or spec["risk_category"] != route.risk_category.value
                or spec["producer_metadata_digest"] != metadata_digest
                or spec["planned_input_digest"] != expected_input_digest
                or [item["asset_id"] for item in upstream_inputs] != [*refs, target]
            ):
                raise ValueError(f"Planned pair identity or lineage changed: {pair_id}")

            bound_inputs = self._bind_production_inputs(upstream_inputs, spec["image_bindings"], population["asset_info"])
            blocked = (
                route.risk_category.value == "BLOCKED"
                or upstream.get("annotation_processing_status") in DENIED_PROCESSING_STATUSES
                or any(item.get("annotation_processing_status") in DENIED_PROCESSING_STATUSES for item in upstream_inputs)
            )
            # Immutable, agent-independent task identity core.
            # Excludes execution agent, model metadata, compiler version, and optional contact sheets.
            task_core = {
                "annotation_method": PROFILE,
                "annotation_profile_id": self.profile.profile_id,
                "snapshot_id": self.profile.snapshot_id,
                "ingestion_batch_id": batch_ids[0],
                "plan_sha256": plan_sha,
                "batch_id": self.profile.batch_id,
                "batch_rank": rank,
                "planned_input_digest": expected_input_digest,
                "pair_id": pair_id,
                "sku_id": route.sku_id,
                "reference_asset_ids": refs,
                "target_asset_id": target,
                "pilot_stratum": route.pilot_stratum,
                "risk_category": route.risk_category.value,
                "targeted_semantic_checks": route.targeted_semantic_checks,
                "inputs": bound_inputs,
                "relevant_product_metadata_sha256": metadata_digest,
                "prompt_version": self.profile.prompt_version,
                "prompt_sha256": prompt_fp.canonical_sha256,
                "prompt_fingerprint_policy": prompt_fp.policy_version,
                "taxonomy_version": self.profile.taxonomy_version,
                "schema_version": self.schema_version,
                "blocked": blocked,
            }
            task_fp = canonical_hash(task_core)

            # Attach optional contact sheet representation after task_fingerprint calculation
            # so contact-sheet regeneration never invalidates task identity, while still verifying
            # exact contact-sheet bytes into observation provenance whenever inspected.
            sheet_idx = (rank - 1) // 5 + 1
            if sheet_idx not in sheet_cache:
                sheet_rel = (
                    f"{self.service.config.storage.annotations_dir}/agent_assisted/"
                    f"{self.profile.workspace_rel_dir}/tasks/contact_sheets/"
                    f"{self.profile.batch_id}_sheet_{sheet_idx:02d}.jpg"
                )
                sheet_abs = self.store / sheet_rel
                if sheet_abs.is_file():
                    sheet_cache[sheet_idx] = {
                        "path": sheet_rel,
                        "sha256": hash_file_sha256(existing_file(self.store, sheet_rel)),
                        "sheet_index": sheet_idx,
                    }
                else:
                    sheet_cache[sheet_idx] = None

            task = json.loads(json.dumps(task_core))
            sheet_info = sheet_cache[sheet_idx]
            if sheet_info is not None:
                row_meta = {**sheet_info, "row": (rank - 1) % 5 + 1}
                for item in task["inputs"]:
                    item["representations"]["contact_sheet"] = dict(row_meta)

            task["task_fingerprint"] = task_fp
            task["category"] = spec.get("category", "unknown")
            task["phase3_decision"] = spec.get("phase3_decision", "unknown")
            task["target_role"] = spec.get("target_role", "unknown")
            task["target_theme"] = spec.get("target_theme", "unknown")
            task["compiler_version"] = compiler_cfg.template_version
            task["compiler_fingerprint"] = comp_fp
            tasks.append(task)

        return batch_ids[0], tasks, routes

    def _bind_production_inputs(
        self,
        upstream_inputs: list[dict[str, Any]],
        bindings: list[dict[str, Any]],
        assets: dict[str, dict[str, Any]],
    ) -> list[dict[str, Any]]:
        bound = []
        for item, planned in zip(upstream_inputs, bindings, strict=True):
            binding = {key: item[key] for key in ("asset_id", "content_sha256", "image_path")}
            aid = item["asset_id"]
            asset = assets[aid]
            if binding != planned or asset["content_sha256"] != item["content_sha256"]:
                raise ValueError(f"Planned image binding changed: {aid}")
            image_hash = hash_file_sha256(existing_file(self.store, item["image_path"]))
            if item["image_path"].startswith("bronze/") and image_hash != item["content_sha256"]:
                raise ValueError(f"Bronze original failed integrity check: {aid}")
            bound.append(
                {
                    "asset_id": aid,
                    "content_sha256": item["content_sha256"],
                    "training_rights_status": asset["training_rights_status"],
                    "representations": {"manifest_image": {"path": item["image_path"], "sha256": image_hash}},
                }
            )
        return bound

    def _gold_label_count(self, registry) -> int:
        row = registry.connect().execute("SELECT COUNT(*) FROM gold_labels").fetchone()
        return int(row[0]) if row else 0

    def _check_release_gate(self, registry, *, action: str) -> dict[str, Any]:
        gold_count = self._gold_label_count(registry)
        if not self.enforce_release_gate:
            return {
                "enforced": False,
                "status": "LEGACY_EXEMPT",
                "gold_label_count": gold_count,
                "release_mode": "legacy_pilot",
            }
        if gold_count > 0:
            return {
                "enforced": True,
                "status": "GOLD_PRESENT",
                "gold_label_count": gold_count,
                "release_mode": "gold_evaluated",
            }
        if action == "import":
            if self.allow_provisional:
                return {
                    "enforced": True,
                    "status": "PROVISIONAL_AUTHORIZED",
                    "gold_label_count": gold_count,
                    "release_mode": "provisional_unverified_gold",
                }
            raise ReleaseGateError(
                "PENDING_RELEASE_GATE: Independent Human Gold evaluation has not satisfied release requirements "
                f"(gold_labels={gold_count}). Production import is blocked by default; "
                "complete independent Gold review or pass explicit provisional authorization when authorized."
            )
        return {
            "enforced": True,
            "status": "PENDING_RELEASE_GATE",
            "gold_label_count": gold_count,
            "release_mode": "preparation_only",
        }

    def validate(
        self,
        doc: dict[str, Any],
        task: dict[str, Any],
        *,
        release_mode: str = "legacy_pilot",
    ) -> tuple[AgentObservation, dict[str, Any]]:
        submission = AgentObservation.model_validate(doc)
        if task["blocked"] or submission.pair_id != task["pair_id"] or submission.task_fingerprint != task["task_fingerprint"]:
            raise ValueError("Blocked or stale observation, or pair outside the frozen task")
        joint = parse_and_validate_response(
            submission.observation.model_dump_json(),
            JointPairAnnotationPayload,
            expected_entity_ids=task,
        )
        if len(submission.inspected_images) != len(task["inputs"]):
            raise ValueError("Each ordered reference and target needs an inspected representation")
        inspected = []
        for item, name in zip(task["inputs"], submission.inspected_images, strict=True):
            if name not in item["representations"]:
                raise ValueError(f"Unsupported inspected representation {name!r}")
            rep_meta = item["representations"][name]
            # Verify the inspected representation still matches disk bytes when imported.
            actual_sha = hash_file_sha256(existing_file(self.store, rep_meta["path"]))
            if actual_sha != rep_meta["sha256"]:
                raise ValueError(f"Inspected representation hash mismatch on disk: {rep_meta['path']}")
            inspected.append(
                {
                    "asset_id": item["asset_id"],
                    "content_sha256": item["content_sha256"],
                    "representation": name,
                    **rep_meta,
                }
            )
        profile = joint.product_profile
        pair = joint.pair_annotation
        images = [*joint.reference_annotations, joint.target_annotation]
        if any(payload.schema_version != self.schema_version for payload in [joint, profile, pair, *images]):
            raise ValueError("Observation schema version disagrees with the frozen task")
        if not profile.evidence_asset_ids or not set(profile.evidence_asset_ids) <= {x["asset_id"] for x in inspected}:
            raise ValueError("Product evidence asset IDs must identify inspected inputs")
        evidence = [
            profile.identity_evidence,
            [pair.target_caption],
            [*pair.supporting_identity_evidence, *pair.contradictory_evidence, *pair.unresolved_uncertainties],
            *(image.evidence_notes for image in images),
        ]
        if any(not group or any(not item.strip() for item in group) for group in evidence):
            raise ValueError("Missing product, image, caption, or relationship evidence")
        for image in images:
            for label in ("overlay", "watermark"):
                if getattr(image, f"{label}_presence").value == "present" and not getattr(image, f"{label}_evidence"):
                    raise ValueError(f"Missing evidence for observed {label}: {image.asset_id}")

        resolved_prov = merge_execution_provenance(
            self.execution_provenance,
            submission.execution_provenance,
            default_agent_id=self.profile.default_agent_id,
            require_explicit_agent=self.profile.require_explicit_agent,
        )

        if self.profile.mode == "pilot" and self.execution_provenance is None and submission.execution_provenance is None:
            # Preserve exact historical pilot provenance schema and fingerprint stability.
            provenance: dict[str, Any] = {
                "annotation_method": PROFILE,
                "annotation_agent": resolved_prov.execution_agent_id,
                "agent_model_identifier": resolved_prov.model_identifier,
                "agent_model_revision": resolved_prov.model_revision,
                "annotation_prompt_version": self.profile.prompt_version,
                "annotation_schema_version": self.schema_version,
                "task_fingerprint": task["task_fingerprint"],
                "pair_id": task["pair_id"],
                "asset_ids": [x["asset_id"] for x in inspected],
                "ordered_input_image_hashes": [x["content_sha256"] for x in inspected],
                "inspected_image_representations": inspected,
                "verification_status": "provisional",
            }
        else:
            provenance = {
                "annotation_method": PROFILE,
                "annotation_profile_id": self.profile.profile_id,
                "batch_id": self.profile.batch_id,
                "execution_agent_id": resolved_prov.execution_agent_id,
                "annotation_agent": resolved_prov.execution_agent_id,
                "execution_provider": resolved_prov.execution_provider,
                "model_identifier": resolved_prov.model_identifier,
                "agent_model_identifier": resolved_prov.model_identifier,
                "model_revision": resolved_prov.model_revision,
                "agent_model_revision": resolved_prov.model_revision,
                "prompt_version": self.profile.prompt_version,
                "annotation_prompt_version": self.profile.prompt_version,
                "prompt_fingerprint": task["prompt_sha256"],
                "prompt_fingerprint_policy": task.get("prompt_fingerprint_policy", self.profile.prompt_fingerprint_policy),
                "taxonomy_version": self.profile.taxonomy_version,
                "schema_version": self.schema_version,
                "annotation_schema_version": self.schema_version,
                "task_fingerprint": task["task_fingerprint"],
                "pair_id": task["pair_id"],
                "asset_ids": [x["asset_id"] for x in inspected],
                "ordered_input_image_hashes": [x["content_sha256"] for x in inspected],
                "inspected_image_representations": inspected,
                "release_mode": release_mode,
                "verification_status": "provisional",
            }

        provenance["input_fingerprint"] = canonical_hash(provenance)
        observation_key: dict[str, Any] = {
            "input_fingerprint": provenance["input_fingerprint"],
            "payload": joint.model_dump(mode="json"),
        }
        if submission.supersedes_observation_fingerprint is not None:
            previous = submission.supersedes_observation_fingerprint
            provenance["supersedes_observation_fingerprint"] = previous
            observation_key["supersedes_observation_fingerprint"] = previous
        provenance["observation_fingerprint"] = canonical_hash(observation_key)
        return submission, provenance

    def records(self, submission: AgentObservation, provenance: dict[str, Any]):
        joint = submission.observation
        product = joint.product_profile
        model_id = provenance.get("model_identifier", provenance.get("agent_model_identifier", "unknown"))
        model_rev = provenance.get("model_revision", provenance.get("agent_model_revision", "unknown"))
        specs = [
            (
                AnnotationEntityType.PRODUCT,
                product.sku_id,
                AnnotationLevel.LEVEL_1_PRODUCT,
                product.to_taxonomy_payload(),
                product.identity_evidence,
                product.unknown_attributes,
            ),
            *(
                (
                    AnnotationEntityType.ASSET,
                    image.asset_id,
                    AnnotationLevel.LEVEL_2_IMAGE,
                    image.to_taxonomy_payload(),
                    image.evidence_notes,
                    image.quality_concerns,
                )
                for image in [*joint.reference_annotations, joint.target_annotation]
            ),
            (
                AnnotationEntityType.PAIR,
                joint.pair_annotation.pair_id,
                AnnotationLevel.LEVEL_3_PAIR,
                joint.pair_annotation.to_taxonomy_payload(),
                [*joint.pair_annotation.supporting_identity_evidence, *joint.pair_annotation.contradictory_evidence],
                joint.pair_annotation.unresolved_uncertainties,
            ),
        ]
        for entity_type, entity_id, level, payload, evidence, uncertainties in specs:
            fingerprint = canonical_hash([provenance["observation_fingerprint"], entity_type.value, entity_id])
            yield build_validated_annotation_record(
                annotation_id=f"ann_{fingerprint}",
                entity_type=entity_type,
                entity_id=entity_id,
                annotation_level=level,
                taxonomy_payload=payload,
                provider=PROFILE,
                model_identifier=model_id,
                model_revision=model_rev,
                prompt_version=self.profile.prompt_version,
                evidence=[
                    *evidence,
                    json.dumps({"agent_provenance": provenance, "uncertainties": uncertainties}, sort_keys=True),
                ],
                input_fingerprint=fingerprint,
                taxonomy=self.service.taxonomy,
            )

    def persist(self, registry, cache, task, route, doc, *, release_mode: str = "legacy_pilot"):
        submission, provenance = self.validate(doc, task, release_mode=release_mode)
        fingerprint = provenance["observation_fingerprint"]
        rank = _task_rank(task)
        result_dir = self.root / "results"
        path = result_dir / f"{rank:02d}_{fingerprint}.json"
        previous = submission.supersedes_observation_fingerprint
        if previous:
            source = result_dir / f"{rank:02d}_{previous}.json"
            predecessor = self.cached_receipt(cache, source) if source.exists() else None
            if not predecessor or predecessor["provenance"]["task_fingerprint"] != task["task_fingerprint"]:
                raise ValueError("A revision must refer to a validated observation of the same frozen pair")
        stored = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        timestamp = stored["provenance"]["annotation_timestamp"] if stored else utc_now().isoformat()
        provenance["annotation_timestamp"] = timestamp
        if self.profile.mode != "pilot" or self.execution_provenance is not None or submission.execution_provenance is not None:
            provenance["execution_timestamp"] = timestamp
        records = list(self.records(submission, provenance))
        joint = submission.observation
        model_id = provenance.get("model_identifier", provenance.get("agent_model_identifier", "unknown"))
        decision = evaluate_pair_semantic_decision(
            decision_id=f"sem_{fingerprint}",
            batch_id=task["ingestion_batch_id"],
            routing=route,
            target_annotation=joint.target_annotation,
            reference_annotations=joint.reference_annotations,
            pair_annotation=joint.pair_annotation,
            supporting_annotation_ids=[r.annotation_id for r in records],
            provider=PROFILE,
            model_identifier=model_id,
            input_fingerprint=fingerprint,
        )
        payload = submission.model_dump(mode="json")
        if previous is None:
            payload.pop("supersedes_observation_fingerprint", None)
        if submission.execution_provenance is None:
            payload.pop("execution_provenance", None)
        decision_doc = decision.model_dump(mode="json")
        if stored:
            decision_doc["created_at"] = stored["decision"]["created_at"]
        receipt = {
            "submission": payload,
            "provenance": provenance,
            "annotation_ids": [r.annotation_id for r in records],
            "decision": decision_doc,
        }
        if stored and stored != receipt:
            raise ValueError(f"Stored observation receipt failed integrity comparison: {path.name}")
        if stored is None:
            atomic_write_json(path, receipt)
        stage_version = self.profile.cache_stage_version
        hit = cache.lookup(stage_name=STAGE, stage_version=stage_version, input_fingerprint=fingerprint)
        if hit.hit:
            return "cache_hit"

        # Cache success is written last. A partially persisted result can be replayed safely.
        run_id = f"agent_{uuid4().hex}"
        registry.create_pipeline_run(
            run_id=run_id,
            pipeline_version=self.profile.prompt_version,
            config_fingerprint=task["task_fingerprint"],
            execution_mode=PROFILE,
        )
        registry.create_stage_run(
            stage_run_id=run_id,
            run_id=run_id,
            stage_name=STAGE,
            stage_version=stage_version,
            scope="per_pair",
            scope_entity_id=task["pair_id"],
            input_fingerprint=fingerprint,
            status=StageRunStatus.RUNNING,
        )
        try:
            for record in records:
                registry.register_annotation(record)
            registry.upsert_semantic_decision(
                **decision.model_dump(exclude={"created_at", "training_rights_status"}, mode="json")
            )
            cache.publish_artifact(
                stage_name=STAGE,
                stage_version=stage_version,
                stage_run_id=run_id,
                input_fingerprint=fingerprint,
                artifact_type="agent_observation",
                data=path.read_bytes(),
                metadata={
                    "pair_id": task["pair_id"],
                    "annotation_profile_id": self.profile.profile_id,
                    "batch_id": self.profile.batch_id,
                    "execution_agent_id": provenance.get("execution_agent_id", provenance.get("annotation_agent")),
                },
            )
        except Exception as exc:
            registry.update_stage_run(stage_run_id=run_id, status=StageRunStatus.FAILED, error_message=str(exc))
            registry.complete_pipeline_run(run_id=run_id, status=PipelineRunStatus.FAILED, metrics={})
            raise
        registry.update_stage_run(stage_run_id=run_id, status=StageRunStatus.SUCCESS, completed_at=utc_now())
        registry.complete_pipeline_run(
            run_id=run_id,
            status=PipelineRunStatus.SUCCESS,
            metrics={"additional_metered_requests": 0},
        )
        return "imported"

    def cached_receipt(self, cache, path: Path) -> dict[str, Any] | None:
        raw = path.read_bytes()
        receipt = json.loads(raw)
        fingerprint = receipt["provenance"]["observation_fingerprint"]
        result = cache.lookup(
            stage_name=STAGE,
            stage_version=self.profile.cache_stage_version,
            input_fingerprint=fingerprint,
            record_invalidation=False,
        )
        if result.hit and any(cache.resolve_artifact_path(a.artifact_path).read_bytes() == raw for a in result.artifacts):
            return receipt
        return None

    def current(self, cache, tasks: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
        """Resolve active validated observations per pair, independent of which agent completed them."""
        task_hashes = {task["pair_id"]: task["task_fingerprint"] for task in tasks}
        groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        results_dir = self.root / "results"
        if not results_dir.is_dir():
            return groups
        for path in sorted(results_dir.glob("*.json")):
            receipt = self.cached_receipt(cache, path)
            if receipt:
                provenance = receipt["provenance"]
                pair_id = provenance["pair_id"]
                if provenance["task_fingerprint"] == task_hashes.get(pair_id):
                    groups[pair_id].append(receipt)
        for pair_id, receipts in groups.items():
            replaced = {r["provenance"].get("supersedes_observation_fingerprint") for r in receipts}
            groups[pair_id] = [r for r in receipts if r["provenance"]["observation_fingerprint"] not in replaced]
        return groups

    def render_contact_sheets(self, tasks: list[dict[str, Any]], *, pairs_per_sheet: int = 5) -> list[dict[str, Any]]:
        """Render readable multi-pair contact sheets for token-efficient production inspection."""
        if not tasks:
            return []
        sheets_dir = self.root / "tasks" / "contact_sheets"
        sheets_dir.mkdir(parents=True, exist_ok=True)
        sheets: list[dict[str, Any]] = []
        thumb_edge = 300
        font = ImageFont.load_default(size=16)
        small_font = ImageFont.load_default(size=14)

        for sheet_idx, start in enumerate(range(0, len(tasks), pairs_per_sheet), 1):
            chunk = tasks[start : start + pairs_per_sheet]
            max_inputs = max(len(t["inputs"]) for t in chunk)
            col_w = thumb_edge + 24
            width = max(1100, col_w * max_inputs + 32)
            row_h = thumb_edge + 78
            header_h = 44
            height = header_h + row_h * len(chunk) + 16
            canvas = Image.new("RGB", (width, height), "#f7f5f0")
            draw = ImageDraw.Draw(canvas)
            draw.text(
                (16, 12),
                f"{self.profile.batch_id} | Sheet {sheet_idx:02d} | Pairs #{_task_rank(chunk[0]):02d}-#{_task_rank(chunk[-1]):02d} | Prompt v{self.profile.prompt_version}",
                fill="#1f1f1f",
                font=font,
            )

            row_pairs: list[str] = []
            for row_offset, task in enumerate(chunk):
                y0 = header_h + row_offset * row_h
                draw.line([(12, y0), (width - 12, y0)], fill="#d6d1c7", width=1)
                rank = _task_rank(task)
                row_pairs.append(task["pair_id"])
                ref_count = len(task["reference_asset_ids"])
                meta_line = (
                    f"#{rank:02d} {task['pair_id']} | {task['sku_id']} | "
                    f"{task.get('category', 'unknown')} | {task['risk_category']} | "
                    f"{task.get('phase3_decision', 'unknown')} | refs={ref_count}"
                )
                draw.text((16, y0 + 8), meta_line, fill="#1f1f1f", font=small_font)
                for idx, item in enumerate(task["inputs"]):
                    rel_path = item["representations"]["manifest_image"]["path"]
                    with Image.open(existing_file(self.store, rel_path)) as img:
                        thumb = ImageOps.contain(ImageOps.exif_transpose(img).convert("RGB"), (thumb_edge, thumb_edge))
                    x0 = 16 + idx * col_w
                    label = "TARGET" if idx == len(task["inputs"]) - 1 else f"REF {idx + 1}"
                    draw.rectangle([(x0, y0 + 30), (x0 + 96, y0 + 50)], fill="#222222")
                    draw.text((x0 + 8, y0 + 32), label, fill="#ffffff", font=small_font)
                    canvas.paste(thumb, (x0, y0 + 54))

            buffer = io.BytesIO()
            canvas.save(buffer, "JPEG", quality=90, optimize=True)
            rel_path = (
                f"{self.service.config.storage.annotations_dir}/agent_assisted/"
                f"{self.profile.workspace_rel_dir}/tasks/contact_sheets/"
                f"{self.profile.batch_id}_sheet_{sheet_idx:02d}.jpg"
            )
            out_path = self.store / rel_path
            raw_bytes = buffer.getvalue()
            atomic_write_bytes(out_path, raw_bytes)
            sheets.append(
                {
                    "sheet_index": sheet_idx,
                    "path": rel_path,
                    "sha256": hash_bytes_sha256(raw_bytes),
                    "width": width,
                    "height": height,
                    "pair_count": len(chunk),
                    "pair_ids": row_pairs,
                }
            )
        return sheets

    def _write_production_bundle(
        self,
        tasks: list[dict[str, Any]],
        pending: list[dict[str, Any]],
        contact_sheets: list[dict[str, Any]],
        gate: dict[str, Any],
    ) -> Path:
        for subdir in ("tasks", "inbox", "results", "checkpoints", "reviews", "instructions"):
            (self.root / subdir).mkdir(parents=True, exist_ok=True)

        schema_path = self.root / "tasks" / "submission_schema.json"
        atomic_write_json(schema_path, AgentObservation.model_json_schema(), pretty=True)

        compiler_cfg = self.effective_compiler_config()
        prompt_fp = self.prompt_fingerprint()
        bundle = {
            "bundle_version": "1.0.0",
            "profile": self.profile.metadata_summary(effective_compiler_config=compiler_cfg),
            "prompt_fingerprint": prompt_fp.model_dump(mode="json"),
            "release_gate": gate,
            "checkpoints_recommended": [
                {"name": "Checkpoint A", "cumulative_pairs": min(5, len(tasks))},
                {"name": "Checkpoint B", "cumulative_pairs": min(10, len(tasks))},
                {"name": "Checkpoint C", "cumulative_pairs": len(tasks)},
            ],
            "counts": {
                "total_pairs": len(tasks),
                "pending_pairs": len(pending),
                "completed_pairs": len(tasks) - len(pending),
                "unique_skus": len({t["sku_id"] for t in tasks}),
                "unique_assets": len({inp["asset_id"] for t in tasks for inp in t["inputs"]}),
                "categories": dict(Counter(t.get("category", "unknown") for t in tasks)),
                "phase3_decisions": dict(Counter(t.get("phase3_decision", "unknown") for t in tasks)),
                "risk_categories": dict(Counter(t["risk_category"] for t in tasks)),
            },
            "paths": {
                "batch_root": self.root.relative_to(self.store).as_posix(),
                "task_manifest": (self.root / "tasks" / self.task_manifest_name).relative_to(self.store).as_posix(),
                "pending_manifest": (self.root / "tasks" / "pending.jsonl").relative_to(self.store).as_posix(),
                "submission_schema": schema_path.relative_to(self.store).as_posix(),
                "checkpoint": (self.root / "checkpoints" / "progress.json").relative_to(self.store).as_posix(),
                "inbox_dir": (self.root / "inbox").relative_to(self.store).as_posix(),
                "results_dir": (self.root / "results").relative_to(self.store).as_posix(),
                "prompt_file": f"prompts/annotation/{self.profile.prompt_filename}",
                "taxonomy_file": "configs/annotation_taxonomy.yaml",
            },
            "contact_sheets": contact_sheets,
            "commands": {
                "status": f"python -m recut_dataset agent-annotation --profile {self.profile.profile_id} --batch {self.profile.batch_id} status",
                "readiness": f"python -m recut_dataset agent-annotation --profile {self.profile.profile_id} --batch {self.profile.batch_id} readiness",
                "resume": f"python -m recut_dataset agent-annotation --profile {self.profile.profile_id} --batch {self.profile.batch_id} resume",
                "import": (
                    f"python -m recut_dataset agent-annotation --profile {self.profile.profile_id} "
                    f"--batch {self.profile.batch_id} --agent <agent_id> --provider <provider|unknown> "
                    f"--model <model_id|unknown> --model-revision <revision|unknown> import --path <json-or-dir>"
                ),
            },
            "known_unresolved_risks": [
                "Independent Human Gold evaluation remains NOT_MEASURED (0 gold_labels).",
                "All 47 Batch 01 assets have training_rights_status='unverified'; training_approved stays false.",
                "Batch 01 contains 16 Phase 3 REVIEW pairs including 4 IDENTITY_CONFLICT and 4 MULTI_RISK pairs.",
            ],
        }
        bundle_path = self.root / "tasks" / "execution_bundle.json"
        atomic_write_json(bundle_path, bundle, pretty=True)
        return bundle_path

    def readiness(self) -> dict[str, Any]:
        """Read-only verification of profile compatibility, task stability, and release gates."""
        with self.open(write=False) as registry:
            _, first, _ = self.tasks(registry)
            _, second, _ = self.tasks(registry)
            if first != second:
                raise ValueError("Task fingerprints are non-deterministic across consecutive computations")
            cache = ArtifactCache(self.service.cache_root, registry)
            groups = self.current(cache, first)
            gate = self._check_release_gate(registry, action="readiness")
        compiler_cfg = self.effective_compiler_config()
        prompt_fp = self.prompt_fingerprint()
        summary = self.summary(first, groups)
        return {
            "task_profile_status": "PASS",
            "production_release": "READY" if gate["status"] == "GOLD_PRESENT" else gate["status"],
            "profile": self.profile.metadata_summary(effective_compiler_config=compiler_cfg),
            "prompt_fingerprint": prompt_fp.model_dump(mode="json"),
            "release_gate": gate,
            "batch_id": self.profile.batch_id,
            "batch_pairs": len(first),
            "unique_skus": len({t["sku_id"] for t in first}),
            "unique_assets": len({inp["asset_id"] for t in first for inp in t["inputs"]}),
            "task_manifest_sha256": canonical_hash(first),
            "ordered_pair_ids": [t["pair_id"] for t in first],
            "risk_distribution": dict(Counter(t["risk_category"] for t in first)),
            "category_distribution": dict(Counter(t.get("category", "unknown") for t in first)),
            "phase3_decision_distribution": dict(Counter(t.get("phase3_decision", "unknown") for t in first)),
            "blocked_inputs": summary["blocked_pair_ids"],
            "completed_pairs": summary["completed"],
            "pending_pairs": summary["pending"],
            "conflicting_pair_ids": summary["conflicting_pair_ids"],
            "gold_registry_rows": gate["gold_label_count"],
            "additional_metered_api_calls": 0,
            "additional_api_spending_usd": 0,
        }

    def run(
        self,
        action: str,
        *,
        path: Path | None = None,
        pilot_count: int | None = None,
        render_contact_sheets: bool = True,
    ) -> dict[str, Any]:
        if action == "readiness":
            return self.readiness()
        with self.open(write=action != "status") as registry:
            gate = self._check_release_gate(registry, action=action)
            _, tasks, routes = self.tasks(registry)
            contact_sheets: list[dict[str, Any]] = []
            if action == "export" and self.profile.mode == "production" and render_contact_sheets:
                contact_sheets = self.render_contact_sheets(tasks)
                # Refresh tasks so exported manifest includes contact_sheet paths + hashes.
                _, tasks, routes = self.tasks(registry)

            cache = ArtifactCache(self.service.cache_root, registry)
            task_by_pair = {task["pair_id"]: task for task in tasks}
            activity: Counter[str] = Counter()
            errors: list[dict[str, Any]] = []
            if action == "import":
                if path is None or not path.exists():
                    raise ValueError("Import requires an existing JSON file or directory")
                paths = sorted(path.glob("*.json")) if path.is_dir() else [path]
                if not paths:
                    raise ValueError("No observation JSON files to import")
                for source in paths:
                    pair_id = None
                    try:
                        doc = json.loads(source.read_text(encoding="utf-8-sig"))
                        if not isinstance(doc, dict):
                            raise ValueError("Expected an observation JSON object")
                        pair_id = doc.get("pair_id")
                        if not isinstance(pair_id, str) or pair_id not in task_by_pair:
                            raise ValueError(f"Unknown pair for batch {self.profile.batch_id}")
                        task = task_by_pair[pair_id]
                        outcome = self.persist(
                            registry,
                            cache,
                            task,
                            routes[pair_id],
                            doc,
                            release_mode=gate["release_mode"],
                        )
                        activity[outcome] += 1
                        self.publish(registry, cache, tasks, last_import=pair_id, errors=errors, activity=activity, gate=gate)
                    except (ValueError, OSError) as exc:
                        errors.append({"file": source.name, "pair_id": pair_id, "error": str(exc)})

            groups = self.current(cache, tasks)
            limit = len(tasks) if pilot_count is None else pilot_count
            bundle_path: Path | None = None
            if action in {"export", "resume"}:
                write_jsonl(self.root / "tasks" / self.task_manifest_name, tasks)
                pending = [t for t in tasks[:limit] if not t["blocked"] and t["pair_id"] not in groups]
                write_jsonl(self.root / "tasks" / "pending.jsonl", pending)
                if self.profile.mode == "production":
                    if not contact_sheets:
                        contact_sheets = self._discover_existing_contact_sheets()
                    bundle_path = self._write_production_bundle(tasks, pending, contact_sheets, gate)
            if action != "status":
                self.publish(registry, cache, tasks, errors=errors, activity=activity, gate=gate)
            summary = self.summary(tasks, groups)
            compiler_cfg = self.effective_compiler_config()
            result = {
                **summary,
                "operation": action,
                "annotation_profile_id": self.profile.profile_id,
                "batch_identifier": self.profile.batch_id,
                "prompt_version": self.profile.prompt_version,
                "prompt_fingerprint": self.prompt_fingerprint().resolved_sha256,
                "prompt_fingerprint_policy": self.profile.prompt_fingerprint_policy,
                "compiler_version": compiler_cfg.template_version,
                "compiler_fingerprint": compute_compiler_fingerprint(compiler_cfg),
                "release_gate": gate,
                "import_activity": dict(activity),
                "errors": errors,
                "pilot_root": str(self.root),
                "workspace_root": str(self.root),
            }
            if contact_sheets:
                result["contact_sheets"] = contact_sheets
            if bundle_path is not None:
                result["execution_bundle"] = str(bundle_path)
            return result

    def _discover_existing_contact_sheets(self) -> list[dict[str, Any]]:
        sheets_dir = self.root / "tasks" / "contact_sheets"
        if not sheets_dir.is_dir():
            return []
        found = []
        for idx, file_path in enumerate(sorted(sheets_dir.glob(f"{self.profile.batch_id}_sheet_*.jpg")), 1):
            found.append(
                {
                    "sheet_index": idx,
                    "path": file_path.relative_to(self.store).as_posix(),
                    "sha256": hash_file_sha256(file_path),
                }
            )
        return found

    @staticmethod
    def summary(tasks: list[dict[str, Any]], groups: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
        completed = [t["pair_id"] for t in tasks if t["pair_id"] in groups]
        blocked = [t["pair_id"] for t in tasks if t["blocked"]]
        pending = [t["pair_id"] for t in tasks if not t["blocked"] and t["pair_id"] not in groups]
        return {
            "total": len(tasks),
            "completed": len(completed),
            "pending": len(pending),
            "completed_pair_ids": completed,
            "pending_pair_ids": pending,
            "blocked_pair_ids": blocked,
            "conflicting_pair_ids": [key for key, items in groups.items() if len(items) > 1],
            "additional_metered_api_calls": 0,
            "additional_api_spending_usd": 0,
        }

    def publish(
        self,
        registry,
        cache,
        tasks: list[dict[str, Any]],
        *,
        errors: list[dict[str, Any]],
        activity: Counter[str],
        last_import: str | None = None,
        gate: dict[str, Any] | None = None,
    ) -> None:
        groups = self.current(cache, tasks)
        decisions: list[dict[str, Any]] = []
        instructions: list[dict[str, Any]] = []
        compiler_cfg = self.effective_compiler_config()
        comp_fp = compute_compiler_fingerprint(compiler_cfg)
        compiler = TrainingInstructionCompiler(compiler_cfg)

        for task in tasks:
            items = groups.get(task["pair_id"], [])
            if not items:
                continue
            if len(items) > 1:
                decisions.append(
                    {
                        "entity_id": task["pair_id"],
                        "decision": "REVIEW",
                        "reason_codes": ["CONFLICTING_AGENT_OBSERVATIONS"],
                        "observation_fingerprints": [r["provenance"]["observation_fingerprint"] for r in items],
                        "execution_agents": [
                            r["provenance"].get("execution_agent_id", r["provenance"].get("annotation_agent"))
                            for r in items
                        ],
                        "training_approved": False,
                    }
                )
                continue
            receipt = items[0]
            decision = receipt["decision"]
            decisions.append(decision)
            joint = AgentObservation.model_validate(receipt["submission"]).observation
            if decision["decision"] == SemanticDecision.PASS.value:
                upstream_fps = {"agent_observation": receipt["provenance"]["observation_fingerprint"]}
                if self.profile.mode == "production":
                    upstream_fps["compiler_config"] = comp_fp
                instruction = compiler.compile(
                    product_profile=joint.product_profile,
                    target_annotation=joint.target_annotation,
                    pair_annotation=joint.pair_annotation,
                    upstream_fingerprints=upstream_fps,
                )
                instructions.append(instruction.model_dump(mode="json"))

        valid_ids = {i for items in groups.values() for receipt in items for i in receipt["annotation_ids"]}
        for name, level in (("products", "level_1_product"), ("images", "level_2_image"), ("pairs", "level_3_pair")):
            rows = [
                row
                for row in registry.list_annotations(provider=PROFILE, annotation_level=level)
                if row["annotation_id"] in valid_ids
            ]
            write_jsonl(self.root / name / "annotations.jsonl", rows)
        write_jsonl(self.root / "instructions" / "instructions.jsonl", instructions)

        if self.profile.mode == "pilot" or decisions:
            write_jsonl(self.reports / f"{self.report_prefix}_semantic_decisions.jsonl", decisions)
        if self.profile.mode == "pilot" or instructions:
            write_jsonl(self.reports / f"{self.report_prefix}_training_instructions.jsonl", instructions)

        state = self.summary(tasks, groups)
        cp = self.root / "checkpoints" / "progress.json"
        previous = json.loads(cp.read_text(encoding="utf-8")) if cp.exists() else {}
        retained_errors = list(previous.get("errors", []))
        retained_errors.extend(e for e in errors if e not in retained_errors)
        active_provenance = {
            pid: [
                {
                    "execution_agent_id": r["provenance"].get("execution_agent_id", r["provenance"].get("annotation_agent")),
                    "execution_provider": r["provenance"].get("execution_provider", "unknown"),
                    "model_identifier": r["provenance"].get("model_identifier", r["provenance"].get("agent_model_identifier", "unknown")),
                    "model_revision": r["provenance"].get("model_revision", r["provenance"].get("agent_model_revision", "unknown")),
                    "observation_fingerprint": r["provenance"]["observation_fingerprint"],
                }
                for r in rows
            ]
            for pid, rows in groups.items()
        }
        checkpoint_doc: dict[str, Any] = {
            **state,
            "annotation_profile_id": self.profile.profile_id,
            "batch_identifier": self.profile.batch_id,
            "prompt_version": self.profile.prompt_version,
            "prompt_fingerprint": self.prompt_fingerprint().resolved_sha256,
            "prompt_fingerprint_policy": self.profile.prompt_fingerprint_policy,
            "compiler_version": compiler_cfg.template_version,
            "compiler_fingerprint": comp_fp,
            "last_successful_import": last_import or previous.get("last_successful_import"),
            "failed_pair_ids": sorted(
                {str(e["pair_id"]) for e in retained_errors if e.get("pair_id") in state["pending_pair_ids"]}
            ),
            "observation_fingerprints": {
                pid: [r["provenance"]["observation_fingerprint"] for r in rows] for pid, rows in groups.items()
            },
            "active_provenance_by_pair": active_provenance,
            "errors": retained_errors,
            "uncertainty_records": {
                pid: sorted(
                    {
                        v
                        for row in rows
                        for v in row["submission"]["observation"]["pair_annotation"]["unresolved_uncertainties"]
                    }
                )
                for pid, rows in groups.items()
            },
        }
        if gate is not None:
            checkpoint_doc["release_gate"] = gate
        atomic_write_json(cp, checkpoint_doc)

        report_name = (
            f"{self.report_prefix}_pilot_report.json"
            if self.profile.mode == "pilot"
            else f"{self.report_prefix}_batch_report.json"
        )
        status_label = (
            "NOT_STARTED"
            if self.profile.mode == "production" and not groups
            else ("PASS" if len(groups) == len(tasks) and not state["conflicting_pair_ids"] else "PARTIAL")
        )
        atomic_write_json(
            self.reports / report_name,
            {
                **state,
                "annotation_profile_id": self.profile.profile_id,
                "batch_identifier": self.profile.batch_id,
                "prompt_version": self.profile.prompt_version,
                "compiler_version": compiler_cfg.template_version,
                "compiler_fingerprint": comp_fp,
                "last_import_activity": dict(activity),
                "compiled_instructions": len(instructions),
                "semantic_decisions": dict(Counter(d["decision"] for d in decisions)),
                "status": status_label,
                "release_gate": gate,
                "measurement": {key: "NOT_MEASURED" for key in ("accuracy", "precision", "recall", "f1", "macro_f1", "mAP")},
            },
        )

    def review_sheets(self) -> int:
        """Render review sheets from the validated completed observations."""
        with self.open(write=False) as registry:
            _, tasks, _ = self.tasks(registry)
            groups = self.current(ArtifactCache(self.service.cache_root, registry), tasks)
        instructions_path = self.root / "instructions" / "instructions.jsonl"
        instructions = {i["pair_id"]: i for i in read_jsonl(instructions_path)} if instructions_path.is_file() else {}
        count = 0
        prefix = "pilot" if self.profile.mode == "pilot" else self.profile.batch_id
        for task in tasks:
            rows = groups.get(task["pair_id"], [])
            if len(rows) != 1:
                continue
            rank = _task_rank(task)
            width, edge = max(900, 260 * len(task["inputs"])), 240
            canvas = Image.new("RGB", (width, 480), "#f5f3ef")
            draw = ImageDraw.Draw(canvas)
            font = ImageFont.load_default(size=16)
            row = rows[0]
            agent_label = row["provenance"].get("execution_agent_id", row["provenance"].get("annotation_agent", "unknown"))
            draw.text(
                (14, 10),
                f"{prefix} {rank:02d}  {row['decision']['decision']}  [{agent_label}]  {task['pair_id']}",
                fill="#222222",
                font=font,
            )
            for i, item in enumerate(task["inputs"]):
                path = item["representations"]["manifest_image"]["path"]
                with Image.open(existing_file(self.store, path)) as img:
                    thumb = ImageOps.contain(ImageOps.exif_transpose(img).convert("RGB"), (edge, edge))
                x = (width // len(task["inputs"])) * i + 12
                draw.text((x, 35), "Target" if i == len(task["inputs"]) - 1 else f"Reference {i + 1}", fill="#222222", font=font)
                canvas.paste(thumb, (x, 58))
            obs = row["submission"]["observation"]["pair_annotation"]
            instruction = instructions.get(task["pair_id"], {}).get("instruction_text")
            review = f"Target caption: {obs['target_caption']}\nInstruction: {instruction or 'Held for semantic review.'}"
            wrapped = "\n".join(textwrap.fill(line, width=max(82, width // 9)) for line in review.splitlines())
            draw.multiline_text((14, 310), wrapped, fill="#222222", font=font, spacing=5)
            buffer = io.BytesIO()
            canvas.save(buffer, "JPEG", quality=86)
            atomic_write_bytes(self.root / "reviews" / f"{prefix}_{rank:02d}.jpg", buffer.getvalue())
            count += 1
        return count
