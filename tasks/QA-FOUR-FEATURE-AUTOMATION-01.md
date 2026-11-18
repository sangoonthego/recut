---
task_id: QA-FOUR-FEATURE-AUTOMATION-01
task_type: INTEGRATION
owner: SHARED
feature: four-feature-test-automation
status: ACTIVE
supporting_changes:
  - path: tests/e2e/cs13-compose-server.ts
    necessity: Interrupted-execution audit found ownership metadata was published only after readiness. The required startup cleanup needs an atomic ownership locator before any Docker allocation.
    intent_preserved: Publish only run ID, Compose project, process ID and time into external run evidence before compose up. No public API, provider, database behavior, CS workload or existing output change.
    validation: Exercise interrupted startup/ready cleanup and fail-closed journal/proof checks, verify exact Docker labels and rerun original CS eighteen checks through the unified runner.
  - path: tests/e2e/product-flow.ts
    necessity: Temporary PI workbook changed category to the frozen supported Cosmetics value. The real data-driven UI test was RED because the reused helper hardcoded Skincare despite the existing native category selector.
    intent_preserved: Add only an optional test-fixture category and select it through the existing UI when provided. Preserve all original callers and default Skincare behavior. No application or contract change.
    validation: Retain genuine temporary-workbook RED, rerun the corrected workbook through real UI/API, original Product E2E and CS regression, typecheck and baseline-bound scope.
allowed_paths:
  - package.json
  - scripts/testing/features/model.ts
  - scripts/testing/features/catalog.ts
  - scripts/testing/features/run.mts
  - scripts/testing/features/report.ts
  - scripts/testing/features/export-data.py
  - scripts/performance/feature-api.js
  - tests/e2e/feature-automation.config.ts
  - tests/e2e/feature-automation.spec.ts
  - tests/frontend/feature-automation.test.ts
  - tests/frontend/feature_data_test.py
  - tests/fixtures/features/Product_Information_Test_Data.xlsx
  - tests/fixtures/features/Creative_Angle_Test_Data.xlsx
  - tests/fixtures/features/Controlled_Variants_Test_Data.xlsx
  - tasks/QA-FOUR-FEATURE-AUTOMATION-01.md
  - docs/report/current-state.md
protected_paths:
  - AGENTS.md
  - CLAUDE.md
  - .env*
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - package-lock.json
  - tests/fixtures/creative-setup/**
  - scripts/testing/creative-setup/**
  - scripts/performance/creative-setup-save.js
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
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
  - server/README.md
  - database/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
---

# Four-feature test automation

## Objective

Provide independent PI, CS, CA and CV one-command suites and one sequential unified command, with Excel-driven inputs, real browser/API execution, authentic native k6 output, truthful case-level reports and owned cleanup.

## Context

Explicit human authorization dated2026-11-15, attachment7560f3f5-f64c-4d94-ad7c-5a23499a3322, supplies scope, non-goals and acceptance. HEAD bcc43a7bf1ca584f46248405d9fbcc5519cf0fcc on develop pins consumed contracts. The user requires completion of H1 first. Its final18/18 browser+k6,305Node,395frontend/8TODO, paired benchmark, preservation and cleanup passed. CS10/13 remainPending. Existing coverage task protects package/current-state and the H1 task covers only CS remediation, so neither authorizes this infrastructure. This new governance-required record grants only the new request.

## Audit Before Change

Capture current dirty paths/content hashes and immutable task baseline outside the repository. Preserve every H1 and pre-existing edit. Read canonical academic workbook read-only, including PI formula IDs and exact source rows. Reuse the CS four-sheet companion data format, guarded runner exports, native capture/replay, Compose configuration/server/teardown, original Product/Angle E2Es and controlled-plan domain functions. Original CS task, runner, workbook, workload and business behavior are preserved. The declared supporting changes cover reused category fixture mapping and harness ownership metadata.

## Scope

Tests/tooling belong to neutral scripts and FE-owned test surfaces under this INTEGRATION task. PI uses real owned Product PUT and Profile lifecycle. CA uses real owned candidate GET and explicit selection, with deterministic AI labeled. CV domain locks/lineage have implementations and tests, while public durable experiments/video workflow are absent. CV performance must be NOT_AVAILABLE and business claims remain Pending/NotImplemented. Existing CS is invoked unchanged. Add only the exact expected paths above. Shared orchestration is thin and sequential. New fixture workbooks derive Cases from original academic text and source rows, while editable Data/Workloads follow the current companion format. Existing workbooks and historical rounds are immutable.

## Out of Scope

Product/UI/Backend/AI behavior changes, missing feature implementation, frozen contracts, migrations, shared/production databases, provider/GPU calls, framework/dependency installation, Git publication/history, unrelated business remediation and existing CS workload/metric/status changes.

## Allowed Paths

Frontmatter lists complete expected files. The new task and affected current-state are required governance support. Runtime/diagnostic artifacts and immutable baselines use external temporary storage. Original H1 evidence remains untouched. No additional Markdown family is needed.

## Protected Paths

Frontmatter protections, original academic files, historical evidence, unrelated dirty/untracked work and .recut-data are hard boundaries. Never recreate the banned directory or nested repositories/worktrees. Source/workbooks protected above cannot be changed under supporting changes.

## Implementation Requirements

Five exact npm commands, separate automation/business/performance statuses,15canonical IDs per feature, sequential aggregation, accurate exits, safe bounded profiles, discovery explicit--k6 then RECUT_K6_BIN then PATH, native streams replayed once without duplicate workloads, secret redaction, unique evidence and exact-owned cleanup. Reuse existing utilities without cosmetic relocation. Preserve CS three-phase output,18checks,1VU/3second smoke, metric names and business9PASS/5PENDING/1NOT_IMPLEMENTED. Data changes in temporary workbook copies must reach real tested actions. Missing features yield explicit unavailability, never fake metrics or businessPASS. CV pure-domain evidence does not prove durable/media behavior. Configured API operational thresholds are not approved business SLAs. Extended loads are explicit bounded opt-ins.

## Stop Conditions

Stop unauthorized product/contract/schema/security mutation, shared data access, live costs, irreversible effects or cleanup without exact ownership. Recover routine environment failures and continue safe independent validation. No meaningful assertion or failure status may be weakened. Preserve failed/interrupted evidence.

## Validation Commands

Run focused TS/Python tooling regressions, typecheck, lint/build as applicable, boundaries/contracts, metadata and original-baseline scope, diff check. Execute each feature command separately and the unified command with real Docker/Chrome/k6, inspect native-versus-JSON/raw/report consistency, dashboard on/off, missing executable/failure propagation and cleanup. Replay CS smoke after infrastructure changes. Report unavailable/failed gates accurately.

## Acceptance Criteria

All five commands actually run. Supported PI/CS/CA browser and API workloads produce current HTML/JSON/CSV/native/dashboard evidence with exact endpoints and simulation labels. CV exposes actual domain/guard coverage and explicit missing public/media performance. Unified report maps60canonical IDs and propagates failures/unavailability with nonzero exits. Academic expectations/rounds, H1 files and unrelated work remain hash-identical. Owned resources are removed after success/failure/interruption. Data-driven changes are demonstrated using temporary copies. No fabricated aggregate percentile or accepted business status.

## Final Report Format

Use the user's12sections and standard task fields with exact changed paths, actual exits/counts/warnings, case/performance availability, evidence and current-state update status.

## Active teamwork summary

The orchestrator completed audit, implementation, sequential runtime verification and this summary. Existing H1 independent review was completed before this task. New-task work used sequential self-review. Original805-file hash snapshot and immutable scope baseline are retained externally. Four independent default commands return PI0/6checks, CS0/18, CA0/8 and CV2/2. Final unified2026-11-15T06-42-42.862Z-5abfcfae returns2 with34passed/0failed/0skipped,60canonical cases and21PASS/27PENDING/12NOT_IMPLEMENTED business outcomes. Three real native k6 workloads pass. CV performance is NOT_AVAILABLE. Native/raw/JSON/CSV/HTML consistency, exact academic text, changed temporary workbook inputs, dashboard modes, missing-k6 precedence, actual threshold exit99 and two synthetic SIGINT cleanup phases pass. Initial fixture/collection failures and the incorrectly edited first threshold copy remain diagnostic evidence. The corrected named-column threshold fixture proves failure propagation. Rendered inspection found squeezed headers after overflow-only checks passed. Final CSS preserves readable minimum column widths and rounded HTML display while exact JSON/CSV remain available. Stronger rendered checks pass four viewports/135links. All32exact owned projects are removed. Focused39TS/26Python, full frontend410PASS/8TODO, typecheck, lint11existingwarnings, build, contracts, boundaries and original-baseline scope pass. Existing unrelated docs/lifecycle failures remain. Overall result is PARTIAL because canonical business gaps and required CV public performance remain unresolved. Current-state records verified facts and the smallest separately scoped follow-up. Source behavior, contracts, original workbooks, secrets, H1, Git and unrelated work are preserved.
