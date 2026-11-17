---
task_id: QA-GENERATION-COVERAGE-01
task_type: INTEGRATION
owner: SHARED
feature: generation-business-case-test-coverage
status: PARTIAL
allowed_paths:
  - tasks/QA-GENERATION-COVERAGE-01.md
  - tests/database/foundation.test.ts
  - tests/foundation.test.ts
  - tests/frontend/setup-fidelity.test.tsx
  - tests/e2e/control-script.config.ts
  - tests/e2e/control-script-server.ts
  - tests/e2e/product-flow.ts
  - tests/e2e/product-profile.spec.ts
  - tests/e2e/creative-setup.spec.ts
  - tests/e2e/creative-angle.spec.ts
  - tests/e2e/generation-guards.spec.ts
protected_paths:
  - AGENTS.md
  - CLAUDE.md
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - docs/report/current-state.md
  - .env*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
  - database/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

# Generation business case test coverage

## Objective

Implement and execute missing assertions for the 60 workbook cases across Product Information, Creative Setup, Creative Angle and Controlled Variants.

## Context

The human request of 2026-11-08, attachment `bb9fb27b-86b6-432f-b988-54bd282039c5`, explicitly authorizes test implementation and isolated execution. The initial clean canonical checkout is `bcc43a7bf1ca584f46248405d9fbcc5519cf0fcc` on develop. Contract sources are pinned to that HEAD. The workbook SHA-256 is `690c04aa7e32c699d8409920bcede0aa3fe4d7af838f2332ce2b416a5fb2e8d8`. The prior runs are historical controls.

## Audit Before Change

Read the original workbook and the referenced contracts, QA strategy, current state and ownership. Inspect the existing tests and safe browser harness. Preserve the clean Git baseline and prior evidence. Prior isolated execution exposed concurrent first Product PUT failures and stale Angle readiness. Keep independent reproducers and classify these as product results if they recur.

## Scope

The approved paths cover BE persistence and domain tests and FE component/browser tests. Extend existing fixtures for Product validation, ownership, boundary readback, retry and concurrent saves, Setup validation, versions, recovery, timeout and downstream invalidation, Angle generation, rejection, single selection, ownership, retry and Script handoff, and controlled-plan locks and lineage. Keep browser interception confined to the separate mocked harness.

## Out of Scope

Product behavior fixes, auth policy changes, frozen contract and schema changes, media implementation, dependency installation, shared database or production mutations, live providers, and edits to source documents or historical records.

## Allowed Paths

Only the exact test files, test configuration and this required scope record in frontmatter. Put raw run evidence outside the repository.

## Protected Paths

The frontmatter protections are hard boundaries. Existing provider, DB and runtime code is consumed read-only.

## Implementation Requirements

Use owned Testcontainers and deterministic test identities and providers. Browser E2E uses real loopback HTTP and no business API response interception. Keep behavioral assertions active, including reproductions of known defects. Test-only identity and failure fixtures must be confined to the isolated harness. Exclude workbook expectations that conflict with approved contracts from PASS classification.

## Stop Conditions

Stop unsafe environment setup, protected-path changes, or changes to product semantics. Continue independent allowed tests. Report unavailable fixtures, unsupported capabilities and reproduced defects separately.

## Validation Commands

Run the task metadata, snapshot and baseline scope checks, focused and broad applicable Node/Vitest/Playwright runs, serial owned PostgreSQL tests, contract validation and drift, boundaries, typecheck, AI smoke, docs and diff checks.

## Acceptance Criteria

Account for all 60 IDs with source and evidence, implement feasible missing assertions, exercise supported real browser scenarios, retain real failures and report exact commands and exits. Keep repository product code, historical documents, prior evidence and unrelated Docker resources intact.

## Final Report Format

Use the task guide fields and the requested chat matrix, with distinct business and runner denominators.

## Active teamwork summary

The orchestrator implemented and ran test-only coverage. Serial owned PostgreSQL reported 149 pass and one Product first-save race failure. Owned Chrome reported 18 pass and two reproductions of stale Angle readiness, one per viewport. Both new authorization and retry browser flows passed. The focused final Setup component run passed 9/9 and mocked Chrome passed 22/22. Keep the failing acceptance regressions active for separately scoped product fixes. Exact commands and the 60-case reconciliation are reported in chat.
