# Phase 4 Annotation Contract (`RECUT-DATA-ENGINEERING-04`)

**Contract Schema Version:** `1.0.0`  
**Compatible Taxonomy:** ReCut Annotation Taxonomy V1 (`configs/annotation_taxonomy.yaml`, v`1.0.0`, 3 levels, 10 groups)  
**Source of Truth:** `recut_dataset/annotation/contracts.py`, `configs/annotation.yaml`, `prompts/annotation/*.md`

## 1. Strict Evidence & Separation Guarantees

1. **Four Distinct Provenance Layers:**
   - **Producer metadata:** `annotations.provider = 'codex_producer'`, `verification_status = 'provisional'`.
   - **Phase 3 technical signals:** `readiness_decisions` (`READY_FOR_ANNOTATION` / `REVIEW` / `REJECT` / `BLOCKED`).
   - **Phase 4 VLM predictions:** `annotations` (`verification_status = 'provisional'`), raw provider output archived separately from validated structured output, and `semantic_decisions` (`PASS` / `REVIEW` / `REJECT` / `UNKNOWN`).
   - **Human-verified ground truth:** `gold_labels` table (explicitly rejects `label_source` values from VLM providers such as `mock`, `gemini`, `openai`, `anthropic`, `vlm_*`).
2. **Training Rights Decoupling:**
   - `SemanticDecisionRecord` enforces at Pydantic validation time that `training_approved=True` is **forbidden** unless `training_rights_status == 'confirmed'`.
   - `SemanticDecision.PASS` means semantic/visual suitability only — NEVER legal training approval.
3. **Prompt Injection Defense:**
   - All prompt templates (`product_profile_v1.md`, `image_annotation_v1.md`, `pair_annotation_v1.md`) explicitly instruct the model to treat embedded text inside images and acquisition metadata strictly as untrusted data.

## 2. Three-Level Structured Output Schemas (`extra="forbid"`)

### Level 1 — `ProductProfileAnnotationPayload`
- Entity: `product` (`sku_id`).
- Fields: `category` (`ProductCategory`), `subtype`, `formulation`, `brand`, `product_name`, `product_family`, `volume`, `packaging_version`, `container_type`, `geometry`, `material`, `color`, `label_attributes`, `cap_and_applicator`, `identity_evidence`, `unknown_attributes`, `evidence_asset_ids`.
- Projects into Taxonomy V1 `management_fields.group_02_product_identity` + `conditioning_fields.{group_01_product_classification, group_03_physical_attributes}`.

### Level 2 — `ImageAnnotationPayload`
- Entity: `asset` (`asset_id`).
- Fields: `reference_view`, `camera_angle`, `shot_scale`, `product_visibility`, `primary_role`, `secondary_roles` (no duplicate primary), `primary_theme`, `secondary_themes` (no duplicate primary), `visual_attributes` (Group 07 normalized `snake_case` tags), `product_count`, `box_count`, `applicator_count`, `product_state`, `human_presence`, `face_visibility`, `hand_visibility`, `product_interaction`, `domain_validity`, `overlay_presence` (`present`/`absent`/`uncertain`) + `overlay_evidence`, `watermark_presence` (`present`/`absent`/`uncertain`) + `watermark_evidence`, `label_readability`, `sharpness`, `aesthetic_suitability`, `commercial_suitability`, `quality_concerns`, `evidence_notes`.
- Projects into Taxonomy V1 `management_fields.group_09_quality_annotations` + `conditioning_fields.{group_04..group_08}`.

### Level 3 — `PairAnnotationPayload` & `JointPairAnnotationPayload`
- Entity: `pair` (`pair_id`, `sku_id`, ordered unique `reference_asset_ids` excluding `target_asset_id`).
- Fields: `identity_consistency` (`exact_sku_match` | `same_family_minor_variant` | `uncertain` | `mismatch` | `unknown`), `supporting_identity_evidence`, `contradictory_evidence`, `preserved_attributes`, `changed_attributes`, `identity_constraints`, `object_relationships`, `product_state_transitions`, `target_caption` (kept strictly separate from compiled training instruction), `creative_intent`, `semantic_decision`, `unresolved_uncertainties`.
- Projects into Taxonomy V1 `group_10_reference_target_relationship`.

## 3. Compiled Training Instruction Contract (`CompiledTrainingInstruction`)

- Compiled deterministically with `0` VLM calls from validated Level 1 + 2 + 3 outputs.
- Fields: `pair_id`, `sku_id`, `template_version`, `instruction_text`, `target_caption`, `included_role`, `included_theme`, `preservation_constraints`, `excluded_overlay_claims=True`, `upstream_annotation_fingerprints`, `instruction_sha256`, `training_approved=False`.

## 4. Provider, Budget & Request Ledger Contract

- **SQLite Migration `0004` (`annotation_ledger_and_semantics`):**
  - `annotation_requests`: tracks `request_id`, `request_fingerprint`, `provider`, `model_identifier`, `model_revision`, `status` (`PLANNED`/`SUBMITTED`/`SUCCEEDED`/`FAILED`/`UNKNOWN_OUTCOME`/`BLOCKED`), `provider_request_id`, `attempt_count`, `input_image_count`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `reported_cost_usd`, `raw_response_artifact_id`, `parsed_artifact_id`, `error_kind`, `error_message`, timestamps.
  - `semantic_decisions`: tracks `decision` (`PASS`/`REVIEW`/`REJECT`/`UNKNOWN`), `risk_category`, `reason_codes_json`, `unresolved_checks_json`, `supporting_annotation_ids_json`, `training_approved` (`0`/`1`, always `0` unless rights confirmed).
  - `gold_labels`: stores independently human-verified labels only.
- **Budget & Live-Execution Safety:**
  - Paid live execution is **disabled by default** (`live_execution_enabled: false`, `max_cost_usd: 0.0`).
  - Live execution requires explicit `--live`, `--max-cost-usd > 0`, allowlisted provider & model, and process-environment credentials (never printed or logged).
  - `mock` provider execution against the production store is explicitly forbidden; `--storage-root <isolated_dir>` is mandatory.
  - Timed-out `TIMEOUT_UNKNOWN_OUTCOME` and crash-recovered `SUBMITTED -> UNKNOWN_OUTCOME` requests are NEVER blindly resubmitted without explicit `--allow-retry-unknown`.
