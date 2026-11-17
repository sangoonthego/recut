---
task_id: QA-ACCEPTANCE-HARDENING-02
task_type: INTEGRATION
owner: SHARED
feature: acceptance-performance-hardening
status: PARTIAL
supporting_changes:
  - path: tests/e2e/generation-guards.spec.ts
    necessity: CA13 directly clicks regeneration after stale-context invalidation. The approved CA12 dialog adds a required explicit confirmation before its existing awaited request.
    intent_preserved: Add only the actual dialog confirmation to this existing caller. Preserve all stale-context, new-batch and no-invalid-confirmation assertions.
    validation: Run CA13 and full CA suite plus original-baseline path scope and independent QA review.
allowed_paths:
  - src/features/creative-angle/pages/CreativeAnglePage.tsx
  - src/features/creative-angle/queries/use-angle-workspace.ts
  - scripts/testing/features/model.ts
  - scripts/testing/features/catalog.ts
  - scripts/testing/features/run.mts
  - scripts/testing/features/report.ts
  - scripts/testing/features/export-data.py
  - scripts/testing/features/acceptance.ts
  - scripts/testing/features/benchmark.ts
  - scripts/testing/features/profiles.py
  - tests/e2e/feature-automation.config.ts
  - tests/e2e/acceptance-hardening.spec.ts
  - tests/e2e/product-flow.ts
  - tests/frontend/angle-regeneration.test.tsx
  - tests/frontend/angle-integration.test.tsx
  - tests/frontend/creative-angle.test.tsx
  - tests/frontend/feature-automation.test.ts
  - tests/frontend/feature-benchmark.test.ts
  - tests/frontend/feature_data_test.py
  - tasks/QA-ACCEPTANCE-HARDENING-02.md
  - docs/report/current-state.md
protected_paths:
  - AGENTS.md
  - CLAUDE.md
  - .env*
  - package.json
  - package-lock.json
  - contracts/**
  - database/**
  - server/**
  - ai/**
  - tests/database/**
  - tests/fixtures/**
  - scripts/testing/creative-setup/**
  - scripts/performance/**
  - src/features/product/**
  - src/features/creative-setup/**
  - tasks/QA-FOUR-FEATURE-AUTOMATION-01.md
  - tasks/QA-GENERATION-COVERAGE-01.md
  - tasks/QA-GENERATION-REMEDIATION-01.md
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/recut-domain/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/api-contract/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - contracts/README.md
  - database/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

# H2–H4 acceptance and performance hardening

## Objective

Explicit human request2026-11-15, attachment441e8d65-6c0e-4bc7-a37d-fde76ec2ca14, authorizes minimal existing-contract PI/CA hardening, a truthful CV capability gate and bounded repeated performance evidence. HEAD bcc43a7bf1ca584f46248405d9fbcc5519cf0fcc on develop pins consumed contracts. QA-FOUR-FEATURE-AUTOMATION-01 protects production source and cannot authorize this behavior fix. This governance-required new task grants only the exact paths above. No unrelated report Markdown is required.

## Context

Three independent read-only reviews cover contract, QA and performance. Read all15PI/15CA/15CV canonical cases. Preserve exact academic text, source rows and historical rounds. Capture original dirty/untracked paths and content hashes plus immutable task-scope baseline before edits. Preserve all pre-existing work, including the dirty Angle page. Baseline34browser checks/21businessPASS/27PENDING/12NOT_IMPLEMENTED is historical until fresh execution.

Confirmed CA12 defect is immediate regeneration without canonical Confirm/Cancel. Frozen generation already permits deliberate new keyed async generation. A client dialog and fresh context/batch/Job guard fit existing semantics. Missing PI URL/image ingestion, prose extraction policy and full uncertainty review are separate capability/contract gaps. CA05 expects Gemini/synchronous200 against current async202/provider scope. CA10 conflicts with immutable selection. Preserve unresolved acceptance. CV pure plan/owner/lock/lineage exists, while public durable operations and rendering lack approved active contracts. Existing tables do not grant route/schema authority.

## Audit Before Change

The Context records independent source/contract audit. Capture original content hashes and immutable task-bound baseline before implementation, then run fresh unified smoke and focused regressions before the CA12 fix. Runtime setup failures are recorded separately from behavioral RED.

## Scope

H2 FE owns only the existing Angle page/controller and necessary existing caller tests. Reuse shadcn AlertDialog and public DTO readiness helpers. Confirm one deliberate new generation, Cancel leaves persisted state and selection intact, initial generation retains existing behavior. Stale context/Job/batch must deny a delayed confirmation. Preserve idempotency, errors, history, Script-active gates and demo behavior. No BE/AI implementation change is authorized by this task. Existing isolated DB suites may execute unchanged to inspect current persistence/fault behavior.

Neutral tooling owns acceptance diagnostics, exact-case evidence mapping, extended profiles and opt-in repeat1|3. Reuse existing runners, data/export helpers, native k6 capture/replay and owned Compose teardown. New tests exercise real browser/public HTTP plus explicitly bounded pure rules. Promote a case only when its complete canonical oracle has fresh evidence. Keep mixed policy/capability cases PENDING or NOT_IMPLEMENTED. Fixed deterministic output alone proves only its stated orchestration/fixture scope.

H3 scope is audited capability classification and strengthened existing pure-domain/real UI boundary evidence. No public experiment/variant/render/export endpoint, DB persistence or GPU/model is implemented. Such work requires a separately approved CONTRACT/DB MVP design, including intervention-candidate prerequisites. Keep CV performance NOT_AVAILABLE and exit2 while no meaningful public operation exists. Continue independent H4 work.

H4 preserves original PI Product PUT, CS Setup PUT and CA candidate GET. Existing PI/CA workbook profiles define smoke1VU3s, normal2VU10s and higher-load3VU15s. CS extended defaults are explicitly proposed bounded values2VU10s/3VU15s matching these existing profiles and protected CS export bounds. Use an external workbook copy changing only the CS API row, recording original/copy hashes and transformation. Original CS scripts, workbook,18checks, smoke and business9/5/1 remain protected. No academic-round edits.

Record configured/observed/allocated VUs separately, native final runtime/completed/interrupted iterations and counter interval separately, exact thresholds/pacing/zero measured warmups and hardware/source provenance. Reject unsupported nonzero API warmups/samples and malformed/missing metrics. Repeat sequentially into unique immutable directories, retain per-run percentiles without pooling or averaging, propagate failures/unavailability and stop after unverified cleanup/interruption. Default remains one fast smoke execution.

## Out of Scope

No contract/schema/migration edits, auth/provider architecture redesign, paid/live inference, GPU/rendering, production/shared Neon writes, installation, unrelated docs/lifecycle repair, UI redesign, CS pending-case remediation or Git commit/push/merge/reset/clean. Do not alter academic Expected Results, original workbooks, historical evidence or unrelated dirty/untracked files. Never create .recut-data, nested repositories/worktrees or duplicated sources. All runtime artifacts and snapshots stay outside the repository.

## Allowed Paths

Frontmatter gives the complete path scope and layer owners. Existing shared callers are updated only for the approved regeneration gate.

## Protected Paths

Frontmatter protections are hard boundaries. Historical external evidence, academic originals and .recut-data residue are additionally protected.

## Validation Commands

Run the five feature npm scripts, focused Vitest/Python, npm typecheck/lint/build/contracts:check/boundaries:check/docs:check, original-baseline task:check and git diff --check. Existing database foundation tests run only on owned Testcontainers.

## Acceptance Criteria

1. Fresh pre-code unified smoke baseline and focused FE/tooling tests, preserve actual exits.
2. CA12 meaningful RED before the fix, then focused GREEN for Cancel/Confirm/initial generation/stale context/double action/accessibility. Keep all prior meaningful assertions in updated callers.
3. Complete45-case diagnosis joined to original canonical fields, classification A–F, actual behavior, root cause, contract status, proposed change, status and evidence with VERIFIED/INFERRED/ASSUMED/TODO VERIFY labels.
4. Execute PI, CA and preserved CS regression before H3 gate. Run existing isolated DB foundation tests when relevant. CV deepening retains honest durable/media limits.
5. Execute smoke and real bounded normal/higher workloads for supported endpoints. Exercise optional three-run benchmarking, compare raw/native/JSON/CSV/HTML and validate repeat exit/cleanup/evidence integrity.
6. Run all five npm commands, focused TS/Python, full affected frontend, typecheck, lint/build, boundaries/contracts, docs diagnostic, original-baseline scope and diff check. Meaningful UI is inspected light/dark at375/768/1440/1920. Reports receive rendered overflow/header/link checks.
7. Independently review compatibility, QA acceptance and performance. Reviewers cannot approve their own implementation. Record unresolved findings truthfully. Update current-state verified facts in place and report the user's15sections plus standard task fields. Never claim unrun/blocked gates DONE.

## Implementation Requirements

Preserve exact canonical expectations and all baseline checks. Apply only the diagnosed CA12 UI gate plus targeted acceptance/performance tooling above. Reuse current components/contracts and retain real evidence, meaningful negative tests, truthful partial statuses, native k6 and owned cleanup.

## Stop Conditions

HARD_STOP only the specific unauthorized contract/schema/security/provider/destructive operation. Preserve data and continue safe independent stages. Routine failures receive diagnosis/minimal repair/affected revalidation up to three cycles. Never weaken tests or rewrite oracle/status to obtain PASS. No deletion of historical evidence and no unowned Docker shutdown.

## Final Report Format

Use the user's exact15sections, standard task fields, original/final counts, paths, actual exits and warnings, independent review, current-state update and unresolved decisions. Report directly in chat.

## Active teamwork summary

Root completed scoped implementation and evidence orchestration. Separate implementation engineer owns the minimal CA12 page/controller change,14newunit tests and necessary caller Confirm clicks. Independent contract/QA/performance reviewers authored no implementation. Original819-file manifest and original task-authority scope snapshot are retained externally. First fresh ALL32/34fails on Windows worker/Chrome resource errors, then unchanged PI6/6CS18/18 recover; CA8/CV2 were completed. New CA12 behavioral RED11fail/1pass is distinct from initial Node26 storage setup failure. Final focused52Angle/24tooling,17featurePython plus retained13CS Python, full433FE/8TODO,305serialNode and82isolatedPostgreSQL pass. Current PI9/9CS18/18CA11/11CV3/3 give final41/41,60case mapping and28PASS/20PENDING/12NOT_IMPLEMENTED, aggregateexit2forCV. All45source-grounded diagnoses preserve academic expectations. Independent QA accepts seven bounded promotions and all8responsive light/dark dialog captures. H4executes10normal/higher workloads with all0exits,3-run PI normal and CA higher groups retain per-run percentiles and consistent source/configuration. CScopies alter onlyAPI VUs/duration with preserved original hashes/cells. A new unsupported-warmup guard initially rejected legacy blank CS API fields, then17Python checks verify blank/0compatibility and nonzero rejection. Incomplete native/metric health, effective CS exit, cleanup fail-stop and repeat setup exception/report retention have focused coverage. Actual1ms budget control returns k6exit99/suiteexit1, dashboardoff; final ALL dashboardon retains exit2. Native/raw/JSON/CSV/HTML/source hashes independently reconcile. Live cleanup verifies25owned Compose groups,0Testcontainers and closed ports. Report visual/link checks pass4viewports. Independent contract checks205protected files plus8explicit originals byte-identical. Root final preservation/scope/diff checks and current-state snapshot close task-local evidence. Existing unrelated docs/lifecycle failures remain. Overall PARTIAL retains PI07/14/15,CA03/04/05/10,CSunchanged pending cases and all durable/media CV gaps. No BE/AI/schema/contract/package/original-workbook/Git mutation is introduced by this task.
