"""High-level coordinator for Phase 4 cost-aware multimodal annotation, pilot prep, and evaluation."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Sequence

from ..core.cache import ArtifactCache, atomic_write_json
from ..core.config import PipelineConfig
from ..core.pipeline import PipelineRunner
from ..core.registry import ProcessingRegistry
from ..core.schemas import AnnotationTaxonomy, ExecutionScope, load_annotation_taxonomy
from ..core.stage import Stage, StageTaskInput
from .contracts import (
    AnnotationConfig,
    AnnotationStrategy,
    BudgetConfig,
    PilotSamplingConfig,
    RiskRoutingRecord,
)
from .evaluation.gold_labels import export_gold_label_template, import_gold_labels_jsonl
from .evaluation.metrics import compute_producer_vlm_agreement, evaluate_predictions_against_gold
from .evaluation.sampling import render_pilot_contact_sheets, select_stratified_pilot
from .planner import AnnotationPlanner, load_prompt_template
from .providers.base import VLMProvider, VLMProviderError
from .providers.configured_provider import build_provider
from .request_ledger import (
    BudgetEnforcer,
    RequestLedger,
    validate_live_execution_prerequisites,
)
from .risk_router import classify_pair_risk, summarize_risk_distribution
from .stages.image import ImageAnnotationStage
from .stages.instruction import InstructionCompilationStage
from .stages.pair import JointPairAnnotationStage, PairAnnotationStage
from .stages.product import ProductProfileAnnotationStage


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _write_jsonl(path: Path, rows: Sequence[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = "".join(json.dumps(r, sort_keys=True) + "\n" for r in rows)
    path.write_text(text, encoding="utf-8")


class AnnotationService:
    """Orchestrates Phase 4 planning, pilot sampling, cached DAG execution, and evaluation."""

    def __init__(
        self,
        *,
        pipeline_config: PipelineConfig,
        annotation_config: AnnotationConfig,
        package_root: Path,
        storage_root_override: Path | None = None,
    ) -> None:
        self.pipeline_config = pipeline_config
        self.config = annotation_config
        self.package_root = package_root.resolve()
        self.default_production_store = (
            self.package_root / "outputs" / "design-generation-d2" / "dataset_store"
        ).resolve()
        self.storage_root = (
            storage_root_override.resolve()
            if storage_root_override is not None
            else pipeline_config.resolve_storage_root().resolve()
        )
        self.registry_path = (
            self.storage_root / "registry" / "dataset_registry.sqlite"
            if storage_root_override is not None
            else pipeline_config.resolve_registry_path().resolve()
        )
        self.cache_root = (
            self.storage_root / "cache"
            if storage_root_override is not None
            else pipeline_config.resolve_cache_dir().resolve()
        )
        self.prompts_dir = (self.package_root / annotation_config.prompts.prompts_dir).resolve()
        self.taxonomy: AnnotationTaxonomy = load_annotation_taxonomy(
            pipeline_config.resolve_taxonomy_path()
        )

    def _open_registry(self) -> ProcessingRegistry:
        return ProcessingRegistry(
            self.registry_path,
            busy_timeout_ms=self.pipeline_config.reliability.sqlite_busy_timeout_ms,
            enable_wal=self.pipeline_config.reliability.enable_wal,
        )

    def _resolve_batch_ids(
        self,
        registry: ProcessingRegistry,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
    ) -> list[str]:
        if batch_ids:
            return list(batch_ids)
        if snapshot_id:
            candidate = f"codex_snapshot_{snapshot_id}"
            row = registry.connect().execute(
                "SELECT batch_id FROM ingestion_batches WHERE batch_id = ? AND ingestion_status = 'completed'",
                (candidate,),
            ).fetchone()
            if row:
                return [str(row["batch_id"])]
            raise ValueError(f"Completed batch for snapshot {snapshot_id!r} ({candidate}) not found in registry")
        rows = registry.connect().execute(
            "SELECT batch_id FROM ingestion_batches WHERE ingestion_status = 'completed' ORDER BY created_at ASC"
        ).fetchall()
        if not rows:
            raise ValueError("No completed ingestion batches found in registry")
        return [str(r["batch_id"]) for r in rows]

    def _load_population(
        self,
        registry: ProcessingRegistry,
        batch_ids: Sequence[str],
    ) -> dict[str, Any]:
        """Load Phase 3 readiness, duplicate edges, Bronze/Silver image paths, and provisional metadata."""
        conn = registry.connect()
        placeholders = ",".join("?" * len(batch_ids))

        # 1. Load pairs belonging to the selected completed batch(es)
        pair_rows = conn.execute(
            f"""
            SELECT p.pair_id, p.sku_id, p.target_asset_id, p.training_eligibility,
                   pr.category AS sku_category, pr.brand, pr.product_name, pr.product_family_id,
                   pr.volume, pr.packaging_version
            FROM pairs p
            JOIN batch_memberships bm ON bm.entity_type = 'pair' AND bm.entity_id = p.pair_id
            LEFT JOIN products pr ON pr.sku_id = p.sku_id
            WHERE bm.batch_id IN ({placeholders})
            GROUP BY p.pair_id
            ORDER BY p.pair_id ASC
            """,
            list(batch_ids),
        ).fetchall()

        ref_rows = conn.execute(
            """
            SELECT pair_id, asset_id, ref_ordinal
            FROM pair_references
            ORDER BY pair_id ASC, ref_ordinal ASC
            """
        ).fetchall()
        refs_by_pair: dict[str, list[str]] = {}
        for r in ref_rows:
            refs_by_pair.setdefault(str(r["pair_id"]), []).append(str(r["asset_id"]))

        # 2. Load assets and canonical Bronze paths
        asset_rows = conn.execute(
            """
            SELECT a.asset_id, a.content_sha256, a.asset_type, a.training_rights_status,
                   co.canonical_storage_path
            FROM assets a
            JOIN content_objects co ON co.content_sha256 = a.content_sha256
            """
        ).fetchall()
        asset_info: dict[str, dict[str, Any]] = {}
        content_hash_by_asset: dict[str, str] = {}
        image_rel_by_asset: dict[str, str] = {}
        for a in asset_rows:
            aid = str(a["asset_id"])
            ch = str(a["content_sha256"])
            rel = str(a["canonical_storage_path"])
            asset_info[aid] = {
                "asset_id": aid,
                "content_sha256": ch,
                "asset_type": str(a["asset_type"]),
                "training_rights_status": str(a["training_rights_status"]),
                "image_path": rel,
            }
            content_hash_by_asset[aid] = ch
            image_rel_by_asset[aid] = rel

        # 3. Prefer Phase 3 readiness decisions from SQLite (and supplement with phase_03_annotation_input_manifest.jsonl if present)
        asset_readiness_by_id: dict[str, dict[str, Any]] = {}
        pair_readiness_by_id: dict[str, dict[str, Any]] = {}
        if "readiness_decisions" in set(registry.list_tables()):
            rd_rows = conn.execute(
                f"""
                SELECT entity_type, entity_id, decision, reason_codes_json, supporting_artifacts_json, unresolved_checks_json
                FROM readiness_decisions
                WHERE batch_id IN ({placeholders})
                ORDER BY created_at ASC
                """,
                list(batch_ids),
            ).fetchall()
            for r in rd_rows:
                rec = {
                    "entity_id": str(r["entity_id"]),
                    "decision": str(r["decision"]),
                    "reason_codes": json.loads(str(r["reason_codes_json"])),
                    "supporting_artifacts": json.loads(str(r["supporting_artifacts_json"])),
                    "unresolved_checks": json.loads(str(r["unresolved_checks_json"])),
                }
                if r["entity_type"] == "asset":
                    asset_readiness_by_id[rec["entity_id"]] = rec
                elif r["entity_type"] == "pair":
                    pair_readiness_by_id[rec["entity_id"]] = rec

        # Override image paths from Phase 3 annotation input manifest when present (preserves Silver normalized PNGs!)
        ann_manifest = self.storage_root / "reports" / "phase_03_annotation_input_manifest.jsonl"
        manifest_pair_ids: set[str] = set()
        if ann_manifest.is_file():
            for line in ann_manifest.read_text(encoding="utf-8").splitlines():
                if not line.strip():
                    continue
                row = json.loads(line)
                manifest_pair_ids.add(str(row["pair_id"]))
                tgt = row.get("target") or {}
                if tgt.get("asset_id") and tgt.get("image_path"):
                    if (self.storage_root / str(tgt["image_path"])).is_file():
                        image_rel_by_asset[str(tgt["asset_id"])] = str(tgt["image_path"])
                for rf in row.get("references", []):
                    if rf.get("asset_id") and rf.get("image_path"):
                        if (self.storage_root / str(rf["image_path"])).is_file():
                            image_rel_by_asset[str(rf["asset_id"])] = str(rf["image_path"])

        # 4. Load active duplicate candidates
        dup_edges_by_hash: dict[str, list[dict[str, Any]]] = {}
        if "duplicate_candidates" in set(registry.list_tables()):
            for edge in registry.list_active_duplicate_candidates():
                dup_edges_by_hash.setdefault(str(edge["content_hash_a"]), []).append(edge)
                dup_edges_by_hash.setdefault(str(edge["content_hash_b"]), []).append(edge)

        # 5. Load provisional producer annotations (for pilot stratification & separate agreement reporting)
        producer_meta_by_asset: dict[str, dict[str, str]] = {}
        for row in conn.execute(
            "SELECT entity_id, annotation_payload_json FROM annotations WHERE entity_type = 'asset' AND provider = 'codex_producer'"
        ).fetchall():
            payload = json.loads(str(row["annotation_payload_json"]))
            cond = payload.get("conditioning_fields", payload)
            role = cond.get("group_05_semantic_role", {}).get("primary_role", "unknown")
            theme = cond.get("group_06_creative_theme", {}).get("primary_theme", "unknown")
            producer_meta_by_asset[str(row["entity_id"])] = {
                "semantic_role": str(role),
                "creative_theme": str(theme),
            }

        # 6. Build RiskRoutingRecord for every pair
        routing_records: list[RiskRoutingRecord] = []
        product_meta_by_sku: dict[str, dict[str, Any]] = {}
        for pr in pair_rows:
            pid = str(pr["pair_id"])
            sku_id = str(pr["sku_id"])
            tgt_id = str(pr["target_asset_id"])
            ref_ids = refs_by_pair.get(pid, [])
            product_meta_by_sku[sku_id] = {
                "sku_id": sku_id,
                "category": str(pr["sku_category"] or "unknown"),
                "brand": pr["brand"],
                "product_name": pr["product_name"],
                "product_family_id": pr["product_family_id"],
                "volume": pr["volume"],
                "packaging_version": pr["packaging_version"],
            }
            p_ready = pair_readiness_by_id.get(
                pid,
                {
                    "entity_id": pid,
                    "sku_id": sku_id,
                    "reference_asset_ids": ref_ids,
                    "target_asset_id": tgt_id,
                    "decision": "READY_FOR_ANNOTATION",
                    "reason_codes": [],
                },
            )
            p_ready = {
                **p_ready,
                "entity_id": pid,
                "sku_id": sku_id,
                "reference_asset_ids": ref_ids,
                "target_asset_id": tgt_id,
            }
            pmeta = producer_meta_by_asset.get(tgt_id, {})
            routing_records.append(
                classify_pair_risk(
                    pair_readiness=p_ready,
                    asset_readiness_by_id=asset_readiness_by_id,
                    duplicate_edges_by_hash=dup_edges_by_hash,
                    content_hash_by_asset=content_hash_by_asset,
                    producer_category=str(pr["sku_category"] or "unknown"),
                    producer_target_role=str(pmeta.get("semantic_role", "unknown")),
                    producer_target_theme=str(pmeta.get("creative_theme", "unknown")),
                )
            )

        return {
            "batch_ids": list(batch_ids),
            "routing_records": routing_records,
            "asset_info": asset_info,
            "content_hash_by_asset": content_hash_by_asset,
            "image_rel_by_asset": image_rel_by_asset,
            "product_meta_by_sku": product_meta_by_sku,
            "producer_meta_by_asset": producer_meta_by_asset,
            "phase3_manifest_pair_count": len(manifest_pair_ids),
        }

    def plan(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
        provider_name: str | None = None,
        model_override: str | None = None,
        strategy: AnnotationStrategy | None = None,
        pilot_count: int | None = None,
        publish_reports: bool = False,
        render_pilot_sheets: bool = False,
    ) -> dict[str, Any]:
        """Strictly read-only annotation planning, risk routing, budget estimation, and optional pilot prep.

        NEVER executes VLM API calls and NEVER mutates SQLite registry or cache state.
        """
        eff_provider = provider_name or self.config.execution.default_live_provider
        eff_strategy = strategy or self.config.execution.default_strategy

        with self._open_registry() as registry:
            resolved_batches = self._resolve_batch_ids(
                registry, snapshot_id=snapshot_id, batch_ids=batch_ids
            )
            pop = self._load_population(registry, resolved_batches)
            cache = ArtifactCache(self.cache_root, registry)
            planner = AnnotationPlanner(
                registry=registry,
                cache=cache,
                config=self.config,
                prompts_dir=self.prompts_dir,
            )

            all_routing: list[RiskRoutingRecord] = pop["routing_records"]
            risk_summary = summarize_risk_distribution(all_routing)

            full_plan = planner.plan(
                routing_records=all_routing,
                content_hash_by_asset=pop["content_hash_by_asset"],
                provider_name=eff_provider,
                strategy=eff_strategy,
                model_override=model_override,
            )

            pilot_info: dict[str, Any] | None = None
            pilot_records = []
            pilot_plan = None
            pilot_sheets: list[str] = []

            if pilot_count is not None:
                pcfg = self.config.pilot_sampling.model_copy(update={"pilot_count": int(pilot_count)})
                pilot_records, pilot_summary = select_stratified_pilot(all_routing, config=pcfg)
                selected_ids = {r.pair_id for r in pilot_records}
                pilot_routing = [r for r in all_routing if r.pair_id in selected_ids]
                pilot_plan = planner.plan(
                    routing_records=pilot_routing,
                    content_hash_by_asset=pop["content_hash_by_asset"],
                    provider_name=eff_provider,
                    strategy=eff_strategy,
                    model_override=model_override,
                )
                if publish_reports and render_pilot_sheets:
                    abs_map = {
                        aid: self.storage_root / rel
                        for aid, rel in pop["image_rel_by_asset"].items()
                    }
                    pilot_sheets = render_pilot_contact_sheets(
                        pilot_records=pilot_records,
                        image_path_by_asset=abs_map,
                        output_dir=self.storage_root / self.config.storage.annotation_manifests_dir / "pilot_contact_sheets",
                        storage_root=self.storage_root,
                    )
                pilot_info = {
                    **pilot_summary,
                    "pilot_plan": pilot_plan.to_dict(),
                    "pilot_contact_sheets": pilot_sheets,
                }

            provider_obj = build_provider(eff_provider, self.config, model_override=model_override)
            cfg_ok, cfg_reason = provider_obj.is_configured()
            live_ready, live_blockers = validate_live_execution_prerequisites(
                config=self.config,
                provider_name=eff_provider,
                model_identifier=provider_obj.capabilities.model_identifier,
                live_flag=False,
                max_cost_usd=self.config.budget.max_cost_usd,
                provider_configured=(cfg_ok, cfg_reason),
            )

            result = {
                "command": "annotate",
                "mode": "dry_run",
                "generated_at_utc": _utc_iso(),
                "snapshot_id": snapshot_id,
                "batch_ids": resolved_batches,
                "annotation_version": self.config.annotation_version,
                "provider_capabilities": {
                    "provider": provider_obj.capabilities.provider_name,
                    "model_identifier": provider_obj.capabilities.model_identifier,
                    "model_revision": provider_obj.capabilities.model_revision,
                    "cache_version": provider_obj.capabilities.cache_version,
                    "supports_multi_image": provider_obj.capabilities.supports_multi_image,
                    "supports_structured_output": provider_obj.capabilities.supports_structured_output,
                    "supports_batch": provider_obj.capabilities.supports_batch,
                    "supports_idempotency_key": provider_obj.capabilities.supports_idempotency_key,
                    "configured": cfg_ok,
                    "configuration_note": cfg_reason,
                },
                "live_execution_authorized": live_ready,
                "live_execution_blockers": live_blockers,
                "risk_distribution": risk_summary,
                "full_corpus_plan": full_plan.to_dict(),
                "pilot": pilot_info,
                "api_calls_executed": 0,
                "training_approved_count": 0,
            }

            if publish_reports:
                reports_dir = self.storage_root / self.config.storage.reports_dir
                manifests_dir = self.storage_root / self.config.storage.annotation_manifests_dir
                reports_dir.mkdir(parents=True, exist_ok=True)
                manifests_dir.mkdir(parents=True, exist_ok=True)
                atomic_write_json(reports_dir / "phase_04_annotation_plan.json", result)
                atomic_write_json(reports_dir / "phase_04_risk_distribution.json", risk_summary)
                budget_doc = {
                    "generated_at_utc": _utc_iso(),
                    "snapshot_id": snapshot_id,
                    "provider": eff_provider,
                    "model_identifier": provider_obj.capabilities.model_identifier,
                    "full_corpus_hierarchical": (
                        full_plan.budget_estimate.model_dump(mode="json")
                        if eff_strategy == AnnotationStrategy.HIERARCHICAL
                        else full_plan.alternative_strategy_estimate.model_dump(mode="json")
                    ),
                    "full_corpus_joint_pair": (
                        full_plan.budget_estimate.model_dump(mode="json")
                        if eff_strategy == AnnotationStrategy.JOINT_PAIR
                        else full_plan.alternative_strategy_estimate.model_dump(mode="json")
                    ),
                    "pilot_30_hierarchical": (
                        pilot_plan.budget_estimate.model_dump(mode="json")
                        if pilot_plan and eff_strategy == AnnotationStrategy.HIERARCHICAL
                        else (pilot_plan.alternative_strategy_estimate.model_dump(mode="json") if pilot_plan else None)
                    ),
                    "pilot_30_joint_pair": (
                        pilot_plan.budget_estimate.model_dump(mode="json")
                        if pilot_plan and eff_strategy == AnnotationStrategy.JOINT_PAIR
                        else (pilot_plan.alternative_strategy_estimate.model_dump(mode="json") if pilot_plan else None)
                    ),
                    "note": "All USD figures are preflight estimates based on annotation.yaml reference pricing; verify live provider rates before authorizing paid spend.",
                }
                atomic_write_json(reports_dir / "phase_04_budget_estimate.json", budget_doc)
                if pilot_records:
                    pilot_rows = [r.model_dump(mode="json") for r in pilot_records]
                    _write_jsonl(reports_dir / "phase_04_pilot_manifest.jsonl", pilot_rows)
                    _write_jsonl(manifests_dir / "pilot_manifest.jsonl", pilot_rows)

            return result

    def run(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
        provider_name: str = "mock",
        provider_override: VLMProvider | None = None,
        model_override: str | None = None,
        strategy: AnnotationStrategy | None = None,
        pilot_count: int | None = None,
        pilot_manifest_path: Path | None = None,
        pair_limit: int | None = None,
        live_authorized: bool = False,
        max_cost_usd: float | None = None,
        max_requests: int | None = None,
        allow_retry_unknown: bool = False,
        allow_mock_in_production: bool = False,
        mock_hints_by_entity: dict[str, dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Execute incremental multimodal annotation through the Phase 1 DAG runner."""
        eff_strategy = strategy or self.config.execution.default_strategy

        # Strict guard: mock execution MUST NEVER contaminate production annotation store
        if (
            provider_name == "mock"
            and not allow_mock_in_production
            and self.storage_root == self.default_production_store
        ):
            raise VLMProviderError(
                "Mock provider execution against the production dataset store is forbidden. "
                "Specify an isolated --storage-root directory for mock runs.",
                kind=VLMProviderError(
                    "", kind=self._not_auth_kind()
                ).kind,
            )

        provider = provider_override or build_provider(
            provider_name, self.config, model_override=model_override
        )
        caps = provider.capabilities
        pcfg = self.config.providers[caps.provider_name]
        if model_override and model_override != pcfg.model_identifier:
            pcfg = pcfg.model_copy(update={"model_identifier": model_override})

        eff_max_cost = (
            float(max_cost_usd) if max_cost_usd is not None else float(self.config.budget.max_cost_usd)
        )
        eff_max_requests = (
            int(max_requests) if max_requests is not None else int(self.config.budget.max_requests)
        )
        budget_cfg = BudgetConfig(
            max_cost_usd=eff_max_cost,
            max_pairs=self.config.budget.max_pairs,
            max_requests=eff_max_requests,
            max_input_tokens=self.config.budget.max_input_tokens,
            max_output_tokens=self.config.budget.max_output_tokens,
            reserve_safety_multiplier=self.config.budget.reserve_safety_multiplier,
        )

        # Validate live execution authorization BEFORE acquiring lock or making any call
        live_ok, blockers = validate_live_execution_prerequisites(
            config=self.config,
            provider_name=caps.provider_name,
            model_identifier=caps.model_identifier,
            live_flag=live_authorized,
            max_cost_usd=eff_max_cost,
            provider_configured=provider.is_configured(),
        )
        if not live_ok:
            return {
                "command": "annotate",
                "mode": "live_blocked",
                "status": "BLOCKED",
                "provider": caps.provider_name,
                "model_identifier": caps.model_identifier,
                "blockers": blockers,
                "api_calls_executed": 0,
            }

        with self._open_registry() as registry:
            registry.initialize(backup_on_upgrade=True)
            ledger = RequestLedger(registry)
            with registry.execution_lock(operation="annotate_preflight"):
                recovered_req_ids = ledger.recover_interrupted()
            cache = ArtifactCache(self.cache_root, registry)
            enforcer = BudgetEnforcer(
                budget=budget_cfg,
                provider_cfg=pcfg,
                provider_name=caps.provider_name,
                live_authorized=live_authorized,
                allow_mock=True,
            )

            resolved_batches = self._resolve_batch_ids(
                registry, snapshot_id=snapshot_id, batch_ids=batch_ids
            )
            primary_batch = resolved_batches[0]
            pop = self._load_population(registry, resolved_batches)
            routing_records: list[RiskRoutingRecord] = pop["routing_records"]

            if pilot_manifest_path is not None:
                if not pilot_manifest_path.is_file():
                    raise FileNotFoundError(f"Frozen pilot manifest not found: {pilot_manifest_path}")
                ordered_ids: list[str] = []
                for line in pilot_manifest_path.read_text(encoding="utf-8").splitlines():
                    if line.strip():
                        ordered_ids.append(str(json.loads(line)["pair_id"]))
                by_id = {r.pair_id: r for r in routing_records}
                missing_ids = [pid for pid in ordered_ids if pid not in by_id]
                if missing_ids:
                    raise ValueError(
                        f"Pilot manifest references {len(missing_ids)} pair_ids missing from selected batch: {missing_ids[:5]}"
                    )
                routing_records = [by_id[pid] for pid in ordered_ids]
            elif pilot_count is not None:
                pilot_cfg = PilotSamplingConfig(
                    seed=self.config.pilot_sampling.seed,
                    pilot_count=int(pilot_count),
                    strata_targets=self.config.pilot_sampling.strata_targets,
                )
                pilot_recs, _ = select_stratified_pilot(routing_records, config=pilot_cfg)
                selected_ids = {r.pair_id for r in pilot_recs}
                routing_records = [r for r in routing_records if r.pair_id in selected_ids]

            if pair_limit is not None:
                if int(pair_limit) < 1:
                    raise ValueError("pair_limit must be >= 1")
                routing_records = routing_records[: int(pair_limit)]

            routing_by_pair = {r.pair_id: r for r in routing_records}
            hints = mock_hints_by_entity or {}

            prod_prompt_text, prod_prompt_sha = load_prompt_template(
                self.prompts_dir, self.config.prompts.product_template
            )
            img_prompt_text, img_prompt_sha = load_prompt_template(
                self.prompts_dir, self.config.prompts.image_template
            )
            pair_prompt_text, pair_prompt_sha = load_prompt_template(
                self.prompts_dir, self.config.prompts.pair_template
            )

            # Build DAG tasks
            stages, stage_configs = self._build_stages(
                strategy=eff_strategy,
                provider=provider,
                ledger=ledger,
                enforcer=enforcer,
                routing_records=routing_records,
                routing_by_pair=routing_by_pair,
                pop=pop,
                primary_batch=primary_batch,
                prod_prompt=(prod_prompt_text, prod_prompt_sha),
                img_prompt=(img_prompt_text, img_prompt_sha),
                pair_prompt=(pair_prompt_text, pair_prompt_sha),
                allow_retry_unknown=allow_retry_unknown,
                hints=hints,
            )

            run_cfg = self.pipeline_config.model_copy(
                update={
                    "storage": self.pipeline_config.storage.model_copy(
                        update={"root": str(self.storage_root)}
                    ),
                    "stages": {**self.pipeline_config.stages, **stage_configs},
                }
            )
            runner = PipelineRunner(
                run_cfg,
                registry,
                cache,
                stages=stages,
            )

            exec_report = runner.run(persist_report=True)
            silver_outputs = self._publish_silver_annotation_outputs(
                registry=registry,
                cache=cache,
                exec_report=exec_report,
                provider_name=caps.provider_name,
                primary_batch=primary_batch,
            )
            integrity = registry.verify_integrity()

            return {
                "command": "annotate",
                "mode": "mock_isolated" if caps.is_mock else "live_authorized",
                "strategy": eff_strategy.value,
                "status": exec_report.status,
                "run_id": exec_report.run_id,
                "provider": caps.provider_name,
                "model_identifier": caps.model_identifier,
                "model_revision": caps.model_revision,
                "is_mock": caps.is_mock,
                "batch_ids": resolved_batches,
                "pair_count_in_scope": len(routing_records),
                "recovered_submitted_requests": recovered_req_ids,
                "execution_summary": {
                    "total_tasks": exec_report.executed_task_count
                    + exec_report.cache_hit_count
                    + exec_report.failed_task_count
                    + exec_report.blocked_task_count,
                    "executed_task_count": exec_report.executed_task_count,
                    "cache_hit_count": exec_report.cache_hit_count,
                    "cache_miss_count": exec_report.cache_miss_count,
                    "failed_task_count": exec_report.failed_task_count,
                    "blocked_task_count": exec_report.blocked_task_count,
                    "duration_seconds": exec_report.duration_seconds,
                    "stage_summaries": exec_report.stage_summaries,
                    "recovery_info": exec_report.recovery_info,
                },
                "budget_summary": enforcer.summary(),
                "ledger_summary": ledger.summarize(provider=caps.provider_name),
                "silver_outputs": silver_outputs,
                "integrity": integrity,
                "training_approved_count": 0,
            }

    @staticmethod
    def _not_auth_kind():
        from .contracts import ProviderErrorKind

        return ProviderErrorKind.NOT_AUTHORIZED

    def _build_stages(
        self,
        *,
        strategy: AnnotationStrategy,
        provider: VLMProvider,
        ledger: RequestLedger,
        enforcer: BudgetEnforcer,
        routing_records: Sequence[RiskRoutingRecord],
        routing_by_pair: dict[str, RiskRoutingRecord],
        pop: dict[str, Any],
        primary_batch: str,
        prod_prompt: tuple[str, str],
        img_prompt: tuple[str, str],
        pair_prompt: tuple[str, str],
        allow_retry_unknown: bool,
        hints: dict[str, dict[str, Any]],
    ) -> tuple[list[Stage], dict[str, dict[str, Any]]]:
        caps = provider.capabilities
        pcfg = self.config.providers[caps.provider_name]
        api_img_profile = (
            f"{self.config.image_input_policy.profile_name}@{self.config.image_input_policy.profile_version}"
        )
        asset_info = pop["asset_info"]
        image_rel_by_asset = pop["image_rel_by_asset"]
        product_meta_by_sku = pop["product_meta_by_sku"]
        producer_meta_by_asset = pop["producer_meta_by_asset"]

        base_vlm_cfg = {
            "provider": caps.provider_name,
            "model_identifier": caps.model_identifier,
            "model_revision": caps.model_revision,
            "cache_version": caps.cache_version,
            "api_image_profile": api_img_profile,
            "generation_config": dict(pcfg.generation_config),
            "risk_routing": self.config.risk_routing.model_dump(mode="json"),
        }
        compiler_cfg = {
            "compiler_template_version": self.config.prompt_compiler.template_version,
            "include_secondary_themes": self.config.prompt_compiler.include_secondary_themes,
            "max_visual_attributes_per_group": self.config.prompt_compiler.max_visual_attributes_per_group,
        }

        if strategy == AnnotationStrategy.JOINT_PAIR:
            joint_tasks: list[StageTaskInput] = []
            instr_tasks: list[StageTaskInput] = []
            for rec in routing_records:
                refs = [
                    {
                        "asset_id": rid,
                        "content_sha256": asset_info[rid]["content_sha256"],
                        "image_path": image_rel_by_asset[rid],
                    }
                    for rid in rec.reference_asset_ids
                ]
                tgt = {
                    "asset_id": rec.target_asset_id,
                    "content_sha256": asset_info[rec.target_asset_id]["content_sha256"],
                    "image_path": image_rel_by_asset[rec.target_asset_id],
                }
                ref_hashes = [r["content_sha256"] for r in refs]
                all_hashes = tuple([*ref_hashes, tgt["content_sha256"]])
                joint_tasks.append(
                    StageTaskInput(
                        scope=ExecutionScope.PER_PAIR,
                        entity_id=rec.pair_id,
                        input_content_hashes=all_hashes,
                        metadata={"risk_category": rec.risk_category.value},
                        payload={
                            "sku_id": rec.sku_id,
                            "references": refs,
                            "target": tgt,
                            "ordered_reference_hashes": ref_hashes,
                            "target_content_hash": tgt["content_sha256"],
                            "targeted_semantic_checks": rec.targeted_semantic_checks,
                            "category": rec.producer_category,
                            "producer_primary_role": rec.producer_target_role,
                            "producer_primary_theme": rec.producer_target_theme,
                            **hints.get(rec.pair_id, {}),
                        },
                    )
                )
                instr_tasks.append(
                    StageTaskInput(
                        scope=ExecutionScope.PER_PAIR,
                        entity_id=rec.pair_id,
                        input_content_hashes=all_hashes,
                        dependency_keys={"annotate_joint_pair": (rec.pair_id,)},
                    )
                )

            stages: list[Stage] = [
                JointPairAnnotationStage(
                    provider=provider,
                    config=self.config,
                    taxonomy=self.taxonomy,
                    ledger=ledger,
                    enforcer=enforcer,
                    prompt_text=pair_prompt[0],
                    prompt_hash=pair_prompt[1],
                    tasks=joint_tasks,
                    batch_id=primary_batch,
                    allow_retry_unknown=allow_retry_unknown,
                ),
                InstructionCompilationStage(
                    strategy=strategy,
                    config=self.config,
                    tasks=instr_tasks,
                    routing_by_pair=routing_by_pair,
                    batch_id=primary_batch,
                    provider_name=caps.provider_name,
                    model_identifier=caps.model_identifier,
                ),
            ]
            stage_configs = {
                "annotate_joint_pair": {**base_vlm_cfg, "prompt_template_hash": pair_prompt[1]},
                "compile_training_instruction": compiler_cfg,
            }
            return stages, stage_configs

        # Strategy B — Hierarchical reusable product -> image -> pair -> zero-VLM instruction
        sku_refs: dict[str, list[str]] = {}
        unique_assets: dict[str, str] = {}
        for rec in routing_records:
            refs_list = sku_refs.setdefault(rec.sku_id, [])
            for rid in rec.reference_asset_ids:
                if rid not in refs_list:
                    refs_list.append(rid)
                unique_assets[rid] = "reference"
            unique_assets[rec.target_asset_id] = "target"

        prod_tasks: list[StageTaskInput] = []
        for sku_id in sorted(sku_refs.keys()):
            ref_ids = sorted(sku_refs[sku_id])
            ref_specs = [
                {
                    "asset_id": rid,
                    "content_sha256": asset_info[rid]["content_sha256"],
                    "image_path": image_rel_by_asset[rid],
                }
                for rid in ref_ids
            ]
            prod_tasks.append(
                StageTaskInput(
                    scope=ExecutionScope.PER_PRODUCT,
                    entity_id=sku_id,
                    input_content_hashes=tuple(r["content_sha256"] for r in ref_specs),
                    payload={
                        "reference_images": ref_specs,
                        "product_metadata": product_meta_by_sku.get(sku_id, {"sku_id": sku_id}),
                    },
                )
            )

        img_tasks: list[StageTaskInput] = []
        for aid in sorted(unique_assets.keys()):
            info = asset_info[aid]
            pmeta = producer_meta_by_asset.get(aid, {})
            img_tasks.append(
                StageTaskInput(
                    scope=ExecutionScope.PER_ASSET,
                    entity_id=aid,
                    input_content_hashes=(info["content_sha256"],),
                    payload={
                        "asset_type": unique_assets[aid],
                        "image_path": image_rel_by_asset[aid],
                        "context_metadata": {
                            "producer_primary_role": pmeta.get("semantic_role"),
                            "producer_primary_theme": pmeta.get("creative_theme"),
                            **hints.get(aid, {}),
                        },
                    },
                )
            )

        pair_tasks: list[StageTaskInput] = []
        instr_tasks = []
        for rec in routing_records:
            refs = [
                {
                    "asset_id": rid,
                    "content_sha256": asset_info[rid]["content_sha256"],
                    "image_path": image_rel_by_asset[rid],
                }
                for rid in rec.reference_asset_ids
            ]
            tgt = {
                "asset_id": rec.target_asset_id,
                "content_sha256": asset_info[rec.target_asset_id]["content_sha256"],
                "image_path": image_rel_by_asset[rec.target_asset_id],
            }
            ref_hashes = [r["content_sha256"] for r in refs]
            all_hashes = tuple([*ref_hashes, tgt["content_sha256"]])
            img_dep_keys = tuple([*rec.reference_asset_ids, rec.target_asset_id])
            pair_tasks.append(
                StageTaskInput(
                    scope=ExecutionScope.PER_PAIR,
                    entity_id=rec.pair_id,
                    input_content_hashes=all_hashes,
                    dependency_keys={
                        "annotate_product_profile": (rec.sku_id,),
                        "annotate_image": img_dep_keys,
                    },
                    metadata={"risk_category": rec.risk_category.value},
                    payload={
                        "sku_id": rec.sku_id,
                        "references": refs,
                        "target": tgt,
                        "ordered_reference_hashes": ref_hashes,
                        "target_content_hash": tgt["content_sha256"],
                        "targeted_semantic_checks": rec.targeted_semantic_checks,
                        "category": rec.producer_category,
                        **hints.get(rec.pair_id, {}),
                    },
                )
            )
            instr_tasks.append(
                StageTaskInput(
                    scope=ExecutionScope.PER_PAIR,
                    entity_id=rec.pair_id,
                    input_content_hashes=all_hashes,
                    dependency_keys={
                        "annotate_product_profile": (rec.sku_id,),
                        "annotate_image": img_dep_keys,
                        "annotate_pair": (rec.pair_id,),
                    },
                )
            )

        stages = [
            ProductProfileAnnotationStage(
                provider=provider,
                config=self.config,
                taxonomy=self.taxonomy,
                ledger=ledger,
                enforcer=enforcer,
                prompt_text=prod_prompt[0],
                prompt_hash=prod_prompt[1],
                tasks=prod_tasks,
                batch_id=primary_batch,
                allow_retry_unknown=allow_retry_unknown,
            ),
            ImageAnnotationStage(
                provider=provider,
                config=self.config,
                taxonomy=self.taxonomy,
                ledger=ledger,
                enforcer=enforcer,
                prompt_text=img_prompt[0],
                prompt_hash=img_prompt[1],
                tasks=img_tasks,
                batch_id=primary_batch,
                allow_retry_unknown=allow_retry_unknown,
            ),
            PairAnnotationStage(
                provider=provider,
                config=self.config,
                taxonomy=self.taxonomy,
                ledger=ledger,
                enforcer=enforcer,
                prompt_text=pair_prompt[0],
                prompt_hash=pair_prompt[1],
                tasks=pair_tasks,
                batch_id=primary_batch,
                allow_retry_unknown=allow_retry_unknown,
            ),
            InstructionCompilationStage(
                strategy=strategy,
                config=self.config,
                tasks=instr_tasks,
                routing_by_pair=routing_by_pair,
                batch_id=primary_batch,
                provider_name=caps.provider_name,
                model_identifier=caps.model_identifier,
            ),
        ]
        stage_configs = {
            "annotate_product_profile": {**base_vlm_cfg, "prompt_template_hash": prod_prompt[1]},
            "annotate_image": {**base_vlm_cfg, "prompt_template_hash": img_prompt[1]},
            "annotate_pair": {**base_vlm_cfg, "prompt_template_hash": pair_prompt[1]},
            "compile_training_instruction": compiler_cfg,
        }
        return stages, stage_configs

    def _publish_silver_annotation_outputs(
        self,
        *,
        registry: ProcessingRegistry,
        cache: ArtifactCache,
        exec_report: Any,
        provider_name: str,
        primary_batch: str,
    ) -> dict[str, Any]:
        ann_base = self.storage_root / self.config.storage.annotations_dir
        sem_dir = self.storage_root / self.config.storage.semantic_decisions_dir
        for sub in ("products", "images", "pairs", "instructions"):
            (ann_base / sub).mkdir(parents=True, exist_ok=True)
        sem_dir.mkdir(parents=True, exist_ok=True)

        prod_rows = registry.list_annotations(provider=provider_name, annotation_level="level_1_product")
        img_rows = registry.list_annotations(provider=provider_name, annotation_level="level_2_image")
        pair_rows = registry.list_annotations(provider=provider_name, annotation_level="level_3_pair")
        sem_rows = registry.list_semantic_decisions(batch_id=primary_batch, provider=provider_name)

        _write_jsonl(ann_base / "products" / f"{provider_name}_products.jsonl", prod_rows)
        _write_jsonl(ann_base / "images" / f"{provider_name}_images.jsonl", img_rows)
        _write_jsonl(ann_base / "pairs" / f"{provider_name}_pairs.jsonl", pair_rows)
        _write_jsonl(sem_dir / f"{provider_name}_semantic_decisions.jsonl", sem_rows)

        # Collect compiled instructions emitted in this run from cache
        instructions: list[dict[str, Any]] = []
        for art in exec_report.output_artifacts:
            if art.get("artifact_type") == "compiled_instruction_and_decision_json":
                p = cache.resolve_artifact_path(str(art["artifact_path"]))
                if p.is_file():
                    doc = json.loads(p.read_text(encoding="utf-8"))
                    instructions.append(doc["compiled_instruction"])
        _write_jsonl(ann_base / "instructions" / f"{provider_name}_instructions.jsonl", instructions)

        decision_counts = Counter(str(r["decision"]) for r in sem_rows)
        return {
            "product_annotations_count": len(prod_rows),
            "image_annotations_count": len(img_rows),
            "pair_annotations_count": len(pair_rows),
            "compiled_instructions_count": len(instructions),
            "semantic_decision_counts": dict(sorted(decision_counts.items())),
        }

    def status(self, *, provider_filter: str | None = None) -> dict[str, Any]:
        """Return persistent annotation, request ledger, semantic decision, and gold-label state."""
        with self._open_registry() as registry:
            conn = registry.connect()
            tables = set(registry.list_tables())
            ann_by_provider_level = [
                dict(r)
                for r in conn.execute(
                    """
                    SELECT provider, annotation_level, verification_status, COUNT(*) AS count
                    FROM annotations
                    GROUP BY provider, annotation_level, verification_status
                    ORDER BY provider, annotation_level
                    """
                ).fetchall()
            ]
            ledger_summary = registry.summarize_annotation_ledger(provider=provider_filter)
            sem_counts: dict[str, int] = {}
            sem_approved = 0
            if "semantic_decisions" in tables:
                for r in conn.execute(
                    "SELECT decision, COUNT(*) AS c FROM semantic_decisions GROUP BY decision"
                ).fetchall():
                    sem_counts[str(r["decision"])] = int(r["c"])
                row = conn.execute(
                    "SELECT COUNT(*) AS c FROM semantic_decisions WHERE training_approved = 1"
                ).fetchone()
                sem_approved = int(row["c"]) if row else 0
            gold_count = len(registry.list_gold_labels()) if "gold_labels" in tables else 0

            return {
                "command": "annotation-status",
                "storage_root": str(self.storage_root),
                "schema_version": registry.get_schema_version(),
                "annotations_by_provider_level": ann_by_provider_level,
                "request_ledger": ledger_summary,
                "semantic_decision_counts": sem_counts,
                "semantic_training_approved_count": sem_approved,
                "gold_label_count": gold_count,
                "gold_evaluation_status": "READY" if gold_count > 0 else "NOT_MEASURED",
            }

    def evaluate(
        self,
        *,
        gold_labels_path: Path | None = None,
        provider_name: str = "gemini",
        export_template_path: Path | None = None,
    ) -> dict[str, Any]:
        """Import optional human-verified Gold labels and evaluate predictions against them."""
        with self._open_registry() as registry:
            registry.initialize(backup_on_upgrade=True)
            import_summary = None
            if gold_labels_path is not None:
                import_summary = import_gold_labels_jsonl(
                    path=gold_labels_path, registry=registry
                )

            template_summary = None
            if export_template_path is not None:
                batches = self._resolve_batch_ids(registry)
                pop = self._load_population(registry, batches)
                template_summary = export_gold_label_template(
                    routing_records=pop["routing_records"],
                    output_path=export_template_path,
                )

            raw_gold = registry.list_gold_labels()
            gold_rows = [
                {
                    "entity_type": str(r["entity_type"]),
                    "entity_id": str(r["entity_id"]),
                    "label_source": str(r["label_source"]),
                    "annotator_id": str(r["annotator_id"]),
                    "labels": json.loads(str(r["labels_json"])),
                }
                for r in raw_gold
            ]

            # Project stored VLM annotations for `provider_name` into flat comparable fields
            preds: dict[tuple[str, str], dict[str, Any]] = {}
            vlm_by_asset: dict[str, dict[str, Any]] = {}
            for row in registry.list_annotations(provider=provider_name):
                etype = str(row["entity_type"])
                eid = str(row["entity_id"])
                p = json.loads(str(row["annotation_payload_json"]))
                cond = p.get("conditioning_fields", p)
                mgmt = p.get("management_fields", p)
                flat: dict[str, Any] = {}
                if etype == "product":
                    flat["category"] = cond.get("group_01_product_classification", {}).get("category")
                elif etype == "asset":
                    flat["semantic_role"] = cond.get("group_05_semantic_role", {}).get("primary_role")
                    flat["creative_theme"] = cond.get("group_06_creative_theme", {}).get("primary_theme")
                    g8 = cond.get("group_08_object_and_human_attributes", {})
                    flat["product_state"] = g8.get("product_state")
                    flat["product_count"] = g8.get("product_count")
                    g9 = mgmt.get("group_09_quality_annotations", {})
                    ov = g9.get("promotional_overlay")
                    flat["overlay_presence"] = (
                        "absent" if ov == "none" else ("present" if ov in {"minor_badge", "heavy_text_overlay"} else "uncertain")
                    )
                    wm = g9.get("external_watermark")
                    flat["watermark_presence"] = (
                        "absent" if wm == "none" else ("present" if wm == "present" else "uncertain")
                    )
                    vlm_by_asset[eid] = flat
                elif etype == "pair":
                    g10 = p.get("group_10_reference_target_relationship", {})
                    ic = g10.get("identity_consistency")
                    flat["identity_consistency"] = ic
                    flat["same_sku_verified"] = (
                        True if ic == "exact_sku_match" else (False if ic == "mismatch" else None)
                    )
                preds[(etype, eid)] = flat

            gold_eval = evaluate_predictions_against_gold(
                gold_rows=gold_rows,
                predictions_by_entity=preds,
                provider=provider_name,
            )

            # Separate producer-vs-VLM agreement (never reported as ground truth)
            producer_by_asset: dict[str, dict[str, Any]] = {}
            for row in registry.list_annotations(provider="codex_producer", entity_type="asset"):
                p = json.loads(str(row["annotation_payload_json"]))
                cond = p.get("conditioning_fields", p)
                producer_by_asset[str(row["entity_id"])] = {
                    "semantic_role": cond.get("group_05_semantic_role", {}).get("primary_role"),
                    "creative_theme": cond.get("group_06_creative_theme", {}).get("primary_theme"),
                }
            producer_agreement = compute_producer_vlm_agreement(
                producer_by_asset=producer_by_asset, vlm_by_asset=vlm_by_asset
            )

            return {
                "command": "annotation-evaluate",
                "provider": provider_name,
                "import_summary": import_summary,
                "template_exported": str(export_template_path) if template_summary else None,
                "gold_evaluation": gold_eval,
                "producer_vlm_agreement": producer_agreement,
            }
