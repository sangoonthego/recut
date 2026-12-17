"""Frozen-pilot task export and offline agent observation import."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from PIL import Image, ImageDraw, ImageFont, ImageOps

from ..core.cache import ArtifactCache, atomic_write_bytes, atomic_write_json
from ..core.hashing import canonical_hash, hash_file_sha256
from ..core.schemas import AnnotationEntityType, AnnotationLevel, PipelineRunStatus, StageRunStatus, utc_now
from .contracts import JointPairAnnotationPayload, PilotSampleRecord, SemanticDecision
from .prompt_compiler import TrainingInstructionCompiler
from .service import AnnotationService
from .validator import build_validated_annotation_record, evaluate_pair_semantic_decision, parse_and_validate_response

SNAPSHOT = "m2_extended_560_exact"
PROFILE = "agent_assisted_visual"
AGENT = "sol"
VERSION = "1.0.0"
STAGE = "agent_visual_observation"


class AgentObservation(BaseModel):
    """Submission envelope. Visual fields belong to the existing joint contract."""

    model_config = ConfigDict(extra="forbid")

    pair_id: str
    task_fingerprint: str
    inspected_images: list[str] = Field(min_length=2)
    observation: JointPairAnnotationPayload
    supersedes_observation_fingerprint: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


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


class AgentAnnotation:
    def __init__(self, service: AnnotationService) -> None:
        self.service = service
        self.store = service.storage_root
        self.reports = self.store / service.config.storage.reports_dir
        self.root = self.store / service.config.storage.annotations_dir / "agent_assisted" / "pilot_v001"
        self.prompt = service.prompts_dir / "agent_annotation_v1.md"
        self.schema_version = service.config.schema_version

    @contextmanager
    def open(self, *, write: bool):
        registry = self.service._open_registry()
        try:
            if write:
                with registry.execution_lock(operation="agent_annotation"):
                    yield registry
            else:
                yield registry
        finally:
            registry.close()

    def tasks(self, registry) -> tuple[str, list[dict[str, Any]], dict[str, Any]]:
        batch_ids = self.service._resolve_batch_ids(registry, snapshot_id=SNAPSHOT)
        population = self.service._load_population(registry, batch_ids)
        routes = {route.pair_id: route for route in population["routing_records"]}
        pilot_path = self.reports / "phase_04_pilot_manifest.jsonl"
        pilot = [PilotSampleRecord.model_validate(row) for row in read_jsonl(pilot_path)]
        pilot_hash = hash_file_sha256(pilot_path)
        phase3 = {row["pair_id"]: row for row in read_jsonl(self.reports / "phase_03_annotation_input_manifest.jsonl")}
        prompt_hash = hash_file_sha256(self.prompt)
        if [p.pilot_rank for p in pilot] != list(range(1, len(pilot) + 1)) or len({p.pair_id for p in pilot}) != len(pilot):
            raise ValueError("Invalid frozen pilot ordering or duplicate pair")
        if not pilot or len(pilot) > 30 or self.service.config.pilot_sampling.seed != 42:
            raise ValueError("Expected the frozen seed-42 pilot")
        if self.store == self.service.default_production_store and (
            len(pilot), len({row.sku_id for row in pilot}),
            len({asset for row in pilot for asset in [*row.reference_asset_ids, row.target_asset_id]})
        ) != (30, 29, 71):
            raise ValueError("Production pilot membership differs from the frozen population")

        tasks = []
        for sample in pilot:
            route = routes[sample.pair_id]
            upstream = phase3[sample.pair_id]
            ref_ids, target_id = sample.reference_asset_ids, sample.target_asset_id
            if (route.sku_id, route.reference_asset_ids, route.target_asset_id, route.pilot_stratum,
                route.risk_category) != (sample.sku_id, ref_ids, target_id, sample.pilot_stratum, sample.risk_category):
                raise ValueError(f"Frozen pilot disagrees with registry: {sample.pair_id}")
            manifest_images = [*upstream["references"], upstream["target"]]
            if [item["asset_id"] for item in manifest_images] != [*ref_ids, target_id]:
                raise ValueError(f"Phase 3 ordered image IDs disagree: {sample.pair_id}")

            sheet = f"silver/annotation_manifests/blind_gold_review_sheets/blind_gold_page_{(sample.pilot_rank - 1) // 6 + 1:02d}.jpg"
            sheet_meta = None
            if (self.store / sheet).is_file():
                sheet_meta = {"path": sheet, "sha256": hash_file_sha256(existing_file(self.store, sheet)),
                              "row": (sample.pilot_rank - 1) % 6 + 1}

            images = []
            blocked = route.risk_category.value == "BLOCKED"
            for item in manifest_images:
                asset_id = item["asset_id"]
                asset = population["asset_info"][asset_id]
                if item["content_sha256"] != asset["content_sha256"]:
                    raise ValueError(f"Phase 3 content hash disagrees: {asset_id}")
                rights = asset["training_rights_status"]
                blocked |= item.get("annotation_processing_status") in {"denied", "restricted", "blocked"}
                path = existing_file(self.store, item["image_path"])
                image_hash = hash_file_sha256(path)
                if item["image_path"].startswith("bronze/") and image_hash != item["content_sha256"]:
                    raise ValueError(f"Bronze original failed integrity check: {asset_id}")
                representations = {"manifest_image": {"path": item["image_path"], "sha256": image_hash}}
                if sheet_meta:
                    representations["blind_sheet"] = sheet_meta
                images.append({"asset_id": asset_id, "content_sha256": asset["content_sha256"],
                               "training_rights_status": rights, "representations": representations})
            blocked |= upstream.get("annotation_processing_status") in {"denied", "restricted", "blocked"}
            task = {
                "snapshot_id": SNAPSHOT, "ingestion_batch_id": batch_ids[0], "pilot_seed": 42,
                "pilot_sha256": pilot_hash, "pilot_rank": sample.pilot_rank, "pair_id": sample.pair_id,
                "sku_id": sample.sku_id, "reference_asset_ids": ref_ids, "target_asset_id": target_id,
                "pilot_stratum": sample.pilot_stratum, "risk_category": sample.risk_category.value,
                "targeted_semantic_checks": sample.targeted_semantic_checks, "inputs": images,
                "relevant_product_metadata_sha256": canonical_hash(population["product_meta_by_sku"][sample.sku_id]),
                "annotation_method": PROFILE, "annotation_agent": AGENT, "agent_model_identifier": "unknown",
                "agent_model_revision": "unknown", "prompt_sha256": prompt_hash, "prompt_version": VERSION,
                "schema_version": self.schema_version, "blocked": blocked,
            }
            task["task_fingerprint"] = canonical_hash(task)
            tasks.append(task)
        return batch_ids[0], tasks, routes

    def validate(self, doc: dict[str, Any], task: dict[str, Any]) -> tuple[AgentObservation, dict[str, Any]]:
        submission = AgentObservation.model_validate(doc)
        if task["blocked"] or submission.pair_id != task["pair_id"] or submission.task_fingerprint != task["task_fingerprint"]:
            raise ValueError("Blocked or stale observation, or pair outside the frozen task")
        joint = parse_and_validate_response(
            submission.observation.model_dump_json(), JointPairAnnotationPayload,
            expected_entity_ids=task,
        )
        if len(submission.inspected_images) != len(task["inputs"]):
            raise ValueError("Each ordered reference and target needs an inspected representation")
        inspected = []
        for item, name in zip(task["inputs"], submission.inspected_images, strict=True):
            if name not in item["representations"]:
                raise ValueError(f"Unsupported inspected representation {name!r}")
            inspected.append({"asset_id": item["asset_id"], "content_sha256": item["content_sha256"],
                              "representation": name, **item["representations"][name]})
        profile = joint.product_profile
        pair = joint.pair_annotation
        images = [*joint.reference_annotations, joint.target_annotation]
        if any(payload.schema_version != self.schema_version for payload in [joint, profile, pair, *images]):
            raise ValueError("Observation schema version disagrees with the frozen task")
        if not profile.evidence_asset_ids or not set(profile.evidence_asset_ids) <= {x["asset_id"] for x in inspected}:
            raise ValueError("Product evidence asset IDs must identify inspected inputs")
        evidence = [profile.identity_evidence, [pair.target_caption], [*pair.supporting_identity_evidence,
                    *pair.contradictory_evidence, *pair.unresolved_uncertainties],
                    *(image.evidence_notes for image in images)]
        if any(not group or any(not item.strip() for item in group) for group in evidence):
            raise ValueError("Missing product, image, caption, or relationship evidence")
        for image in images:
            for label in ("overlay", "watermark"):
                if getattr(image, f"{label}_presence").value == "present" and not getattr(image, f"{label}_evidence"):
                    raise ValueError(f"Missing evidence for observed {label}: {image.asset_id}")
        provenance = {
            "annotation_method": PROFILE, "annotation_agent": AGENT, "agent_model_identifier": "unknown",
            "agent_model_revision": "unknown", "annotation_prompt_version": VERSION,
            "annotation_schema_version": self.schema_version, "task_fingerprint": task["task_fingerprint"],
            "pair_id": task["pair_id"], "asset_ids": [x["asset_id"] for x in inspected],
            "ordered_input_image_hashes": [x["content_sha256"] for x in inspected],
            "inspected_image_representations": inspected, "verification_status": "provisional",
        }
        provenance["input_fingerprint"] = canonical_hash(provenance)
        observation_key = {
            "input_fingerprint": provenance["input_fingerprint"], "payload": joint.model_dump(mode="json"),
        }
        if submission.supersedes_observation_fingerprint is not None:
            previous = submission.supersedes_observation_fingerprint
            provenance["supersedes_observation_fingerprint"] = previous
            observation_key["supersedes_observation_fingerprint"] = previous
        provenance["observation_fingerprint"] = canonical_hash(observation_key)
        return submission, provenance

    def records(self, submission, provenance):
        joint = submission.observation
        product = joint.product_profile
        specs = [
            (AnnotationEntityType.PRODUCT, product.sku_id, AnnotationLevel.LEVEL_1_PRODUCT,
             product.to_taxonomy_payload(), product.identity_evidence, product.unknown_attributes),
            *((AnnotationEntityType.ASSET, image.asset_id, AnnotationLevel.LEVEL_2_IMAGE,
               image.to_taxonomy_payload(), image.evidence_notes, image.quality_concerns)
              for image in [*joint.reference_annotations, joint.target_annotation]),
            (AnnotationEntityType.PAIR, joint.pair_annotation.pair_id, AnnotationLevel.LEVEL_3_PAIR,
             joint.pair_annotation.to_taxonomy_payload(),
             [*joint.pair_annotation.supporting_identity_evidence, *joint.pair_annotation.contradictory_evidence],
             joint.pair_annotation.unresolved_uncertainties),
        ]
        for entity_type, entity_id, level, payload, evidence, uncertainties in specs:
            fingerprint = canonical_hash([provenance["observation_fingerprint"], entity_type.value, entity_id])
            yield build_validated_annotation_record(
                annotation_id=f"ann_{fingerprint}", entity_type=entity_type, entity_id=entity_id,
                annotation_level=level, taxonomy_payload=payload, provider=PROFILE, model_identifier="unknown",
                model_revision="unknown", prompt_version=VERSION, evidence=[
                    *evidence, json.dumps({"agent_provenance": provenance, "uncertainties": uncertainties}, sort_keys=True)
                ], input_fingerprint=fingerprint, taxonomy=self.service.taxonomy,
            )

    def persist(self, registry, cache, task, route, doc):
        submission, provenance = self.validate(doc, task)
        fingerprint = provenance["observation_fingerprint"]
        result_dir = self.root / "results"
        path = result_dir / f"{task['pilot_rank']:02d}_{fingerprint}.json"
        previous = submission.supersedes_observation_fingerprint
        if previous:
            source = result_dir / f"{task['pilot_rank']:02d}_{previous}.json"
            predecessor = self.cached_receipt(cache, source) if source.exists() else None
            if not predecessor or predecessor["provenance"]["task_fingerprint"] != task["task_fingerprint"]:
                raise ValueError("A revision must refer to a validated observation of the same frozen pair")
        stored = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
        timestamp = stored["provenance"]["annotation_timestamp"] if stored else utc_now().isoformat()
        provenance["annotation_timestamp"] = timestamp
        records = list(self.records(submission, provenance))
        joint = submission.observation
        decision = evaluate_pair_semantic_decision(
            decision_id=f"sem_{fingerprint}", batch_id=task["ingestion_batch_id"], routing=route,
            target_annotation=joint.target_annotation, reference_annotations=joint.reference_annotations,
            pair_annotation=joint.pair_annotation, supporting_annotation_ids=[r.annotation_id for r in records],
            provider=PROFILE, model_identifier="unknown", input_fingerprint=fingerprint,
        )
        payload = submission.model_dump(mode="json")
        if previous is None:
            payload.pop("supersedes_observation_fingerprint")
        decision_doc = decision.model_dump(mode="json")
        if stored:
            decision_doc["created_at"] = stored["decision"]["created_at"]
        receipt = {"submission": payload, "provenance": provenance,
                   "annotation_ids": [r.annotation_id for r in records], "decision": decision_doc}
        if stored and stored != receipt:
            raise ValueError(f"Stored observation receipt failed integrity comparison: {path.name}")
        if stored is None:
            atomic_write_json(path, receipt)
        hit = cache.lookup(stage_name=STAGE, stage_version=VERSION, input_fingerprint=fingerprint)
        if hit.hit:
            return "cache_hit"

        # Cache success is written last. A partially persisted result can be replayed safely.
        run_id = f"agent_{uuid4().hex}"
        registry.create_pipeline_run(run_id=run_id, pipeline_version=VERSION,
                                     config_fingerprint=task["task_fingerprint"], execution_mode=PROFILE)
        registry.create_stage_run(stage_run_id=run_id, run_id=run_id, stage_name=STAGE, stage_version=VERSION,
                                  scope="per_pair", scope_entity_id=task["pair_id"],
                                  input_fingerprint=fingerprint, status=StageRunStatus.RUNNING)
        try:
            for record in records:
                registry.register_annotation(record)
            registry.upsert_semantic_decision(
                **decision.model_dump(exclude={"created_at", "training_rights_status"}, mode="json"))
            cache.publish_artifact(stage_name=STAGE, stage_version=VERSION, stage_run_id=run_id,
                                   input_fingerprint=fingerprint, artifact_type="agent_observation",
                                   data=path.read_bytes(), metadata={"pair_id": task["pair_id"]})
        except Exception as exc:
            registry.update_stage_run(stage_run_id=run_id, status=StageRunStatus.FAILED, error_message=str(exc))
            registry.complete_pipeline_run(run_id=run_id, status=PipelineRunStatus.FAILED, metrics={})
            raise
        registry.update_stage_run(stage_run_id=run_id, status=StageRunStatus.SUCCESS, completed_at=utc_now())
        registry.complete_pipeline_run(run_id=run_id, status=PipelineRunStatus.SUCCESS,
                                       metrics={"additional_metered_requests": 0})
        return "imported"

    @staticmethod
    def cached_receipt(cache, path):
        raw = path.read_bytes()
        receipt = json.loads(raw)
        fingerprint = receipt["provenance"]["observation_fingerprint"]
        result = cache.lookup(stage_name=STAGE, stage_version=VERSION,
                              input_fingerprint=fingerprint, record_invalidation=False)
        if result.hit and any(cache.resolve_artifact_path(a.artifact_path).read_bytes() == raw
                              for a in result.artifacts):
            return receipt
        return None

    def current(self, cache, tasks):
        task_hashes = {task["pair_id"]: task["task_fingerprint"] for task in tasks}
        groups = defaultdict(list)
        for path in sorted((self.root / "results").glob("*.json")):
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

    def run(self, action: str, *, path: Path | None = None, pilot_count: int = 30) -> dict[str, Any]:
        with self.open(write=action != "status") as registry:
            _, tasks, routes = self.tasks(registry)
            cache = ArtifactCache(self.service.cache_root, registry)
            task_by_pair = {task["pair_id"]: task for task in tasks}
            activity = Counter()
            errors = []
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
                            raise ValueError("Unknown frozen pilot pair")
                        task = task_by_pair[pair_id]
                        activity[self.persist(registry, cache, task, routes[pair_id], doc)] += 1
                        self.publish(registry, cache, tasks, last_import=pair_id, errors=errors, activity=activity)
                    except (ValueError, OSError) as exc:
                        errors.append({"file": source.name, "pair_id": pair_id, "error": str(exc)})
            groups = self.current(cache, tasks)
            if action in {"export", "resume"}:
                write_jsonl(self.root / "tasks" / "pilot_task_manifest.jsonl", tasks)
                pending = [t for t in tasks[:pilot_count] if not t["blocked"] and t["pair_id"] not in groups]
                write_jsonl(self.root / "tasks" / "pending.jsonl", pending)
            if action != "status":
                self.publish(registry, cache, tasks, errors=errors, activity=activity)
            summary = self.summary(tasks, groups)
            return {**summary, "operation": action, "import_activity": dict(activity),
                    "errors": errors, "pilot_root": str(self.root)}

    @staticmethod
    def summary(tasks, groups):
        completed = [t["pair_id"] for t in tasks if t["pair_id"] in groups]
        blocked = [t["pair_id"] for t in tasks if t["blocked"]]
        pending = [t["pair_id"] for t in tasks if not t["blocked"] and t["pair_id"] not in groups]
        return {"total": len(tasks), "completed": len(completed), "pending": len(pending),
                "completed_pair_ids": completed, "pending_pair_ids": pending, "blocked_pair_ids": blocked,
                "conflicting_pair_ids": [key for key, items in groups.items() if len(items) > 1],
                "additional_metered_api_calls": 0, "additional_api_spending_usd": 0}

    def publish(self, registry, cache, tasks, *, errors, activity, last_import=None):
        groups = self.current(cache, tasks)
        decisions, instructions = [], []
        compiler = TrainingInstructionCompiler(self.service.config.prompt_compiler)
        for task in tasks:
            items = groups.get(task["pair_id"], [])
            if not items:
                continue
            if len(items) > 1:
                decisions.append({"entity_id": task["pair_id"], "decision": "REVIEW",
                                  "reason_codes": ["CONFLICTING_AGENT_OBSERVATIONS"],
                                  "observation_fingerprints": [r["provenance"]["observation_fingerprint"] for r in items],
                                  "training_approved": False})
                continue
            receipt = items[0]
            decision = receipt["decision"]
            decisions.append(decision)
            joint = AgentObservation.model_validate(receipt["submission"]).observation
            if decision["decision"] == SemanticDecision.PASS.value:
                instruction = compiler.compile(
                    product_profile=joint.product_profile, target_annotation=joint.target_annotation,
                    pair_annotation=joint.pair_annotation,
                    upstream_fingerprints={"agent_observation": receipt["provenance"]["observation_fingerprint"]},
                )
                instructions.append(instruction.model_dump(mode="json"))

        valid_ids = {i for items in groups.values() for receipt in items for i in receipt["annotation_ids"]}
        for name, level in (("products", "level_1_product"), ("images", "level_2_image"), ("pairs", "level_3_pair")):
            rows = [row for row in registry.list_annotations(provider=PROFILE, annotation_level=level)
                    if row["annotation_id"] in valid_ids]
            write_jsonl(self.root / name / "annotations.jsonl", rows)
        write_jsonl(self.root / "instructions" / "instructions.jsonl", instructions)
        write_jsonl(self.reports / "phase_04b_agent_semantic_decisions.jsonl", decisions)
        write_jsonl(self.reports / "phase_04b_agent_training_instructions.jsonl", instructions)
        state = self.summary(tasks, groups)
        cp = self.root / "checkpoints" / "progress.json"
        previous = json.loads(cp.read_text(encoding="utf-8")) if cp.exists() else {}
        retained_errors = list(previous.get("errors", []))
        retained_errors.extend(e for e in errors if e not in retained_errors)
        atomic_write_json(cp, {
            **state, "batch_identifier": "pilot_v001", "last_successful_import": last_import or previous.get("last_successful_import"),
            "failed_pair_ids": sorted({str(e["pair_id"]) for e in retained_errors
                                       if e.get("pair_id") in state["pending_pair_ids"]}),
            "observation_fingerprints": {pid: [r["provenance"]["observation_fingerprint"] for r in rows]
                                         for pid, rows in groups.items()},
            "errors": retained_errors, "uncertainty_records": {
                pid: sorted({v for row in rows for v in row["submission"]["observation"]["pair_annotation"]["unresolved_uncertainties"]})
                for pid, rows in groups.items()},
        })
        atomic_write_json(self.reports / "phase_04b_agent_pilot_report.json", {
            **state, "last_import_activity": dict(activity), "compiled_instructions": len(instructions),
            "semantic_decisions": dict(Counter(d["decision"] for d in decisions)),
            "status": "PASS" if len(groups) == len(tasks) and not state["conflicting_pair_ids"] else "PARTIAL",
            "measurement": {key: "NOT_MEASURED" for key in ("accuracy", "precision", "recall", "f1", "macro_f1", "mAP")},
        })

    def review_sheets(self) -> int:
        """Render review sheets from the validated completed observations."""
        import io
        import textwrap

        with self.open(write=False) as registry:
            _, tasks, _ = self.tasks(registry)
            groups = self.current(ArtifactCache(self.service.cache_root, registry), tasks)
        instructions = {i["pair_id"]: i for i in read_jsonl(self.root / "instructions" / "instructions.jsonl")}
        count = 0
        for task in tasks:
            rows = groups.get(task["pair_id"], [])
            if len(rows) != 1:
                continue
            width, edge = max(900, 260 * len(task["inputs"])), 240
            canvas = Image.new("RGB", (width, 480), "#f5f3ef")
            draw = ImageDraw.Draw(canvas)
            font = ImageFont.load_default(size=16)
            row = rows[0]
            draw.text((14, 10), f"Pilot {task['pilot_rank']:02d}  {row['decision']['decision']}  {task['pair_id']}", fill="#222222", font=font)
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
            atomic_write_bytes(self.root / "reviews" / f"pilot_{task['pilot_rank']:02d}.jpg", buffer.getvalue())
            count += 1
        return count
