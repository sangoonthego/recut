---
task_id: FE-REGRESSION-PATHS-01
task_type: INTEGRATION
owner: GOV
feature: approved-frontend-source-inspection-test-relocation
status: PARTIAL
allowed_paths:
  - tests/error-handling.test.ts
  - tasks/FE-REGRESSION-PATHS-01.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - tests/fixtures/**
  - tests/database/**
  - package.json
  - package-lock.json
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/FE-REMEDIATION-ARCH-01.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts: []
---

# FE-REGRESSION-PATHS-01

## Objective

Human reply2026-10-13 explicitly approves narrow test-path repair and INTEGRATION task creation. The one BE-owned static inspection test in tests/error-handling.test.ts:139 reads two moved FE paths. Inspect actual Product pages and extracted controllers instead, retaining every shared-mapper and raw technical-message rejection assertion. No Backend/runtime/API/checker changes or other test cases.

## Audit Before Change

Read the complete existing test and affected current pages/controllers. Preserve all neighboring Backend/contract cases byte-for-byte. Original full Node regression69/70 failed before this task; this is source-location inspection, not a business behavior change.

## Context

Mapper use moved from presentation into the actual Product submission/review controllers. Inspect each actual page/controller pair together: preserve the original mapper assertion and reject raw-message patterns across both files, not a dummy compatibility page.

## Scope

Existing FE worktree source belongs to FE-REMEDIATION-ARCH-01 and remains uncommitted; original24 baseline and GOV storage were committed separately. Pre-change full npm test69 PASS/1 FAIL solely ENOENT old UploadPage path. Source/FE250 PASS/8 TODO/browser80/static/build independently verified. Capture immutable external scope/FE-REGRESSION-PATHS-01/baseline.json before this test edit; preserve original FE manifest and reviewed canonical52a6cc74. Exact current dirty FE paths/content are inherited, not authorized by this task. Only the test source-path array and this task record may change.

## Allowed Paths

Exactly tests/error-handling.test.ts source-path array and this task specification.

## Out of Scope

No Backend/source/API/checker/schema/dependency changes, assertion weakening, other test repair, feature closure or cleanup under this authority.

## Implementation Requirements

Change only the obsolete static source list/reading to the two current page/controller pairs. Existing match/rejection assertions and all neighboring tests remain exact. Review the source diff and isolated immutable baseline before local staging.

## Protected Paths

Frontmatter protection wins. All implementation, schema, API, governance and other tests remain unchanged.

## Stop Conditions

Any required change beyond the exact approved test locations/metadata is outside this task.

## Acceptance Criteria

Original assertions applied to all current Product input/review presentation and submission/review controller files. Focused error-handling and full Node regressions PASS; exact immutable-baseline delta limited to the two approved files. Local commit authorized by existing human integration instruction, no push. STOP for any need to edit implementation, contract, checker, other test semantics or Backend behavior; do not restore dummy legacy pages to satisfy static proof.

## Validation Commands

External immutable snapshot/baseline task check; focused tsx --test tests/error-handling.test.ts; npm test; docs/check and git diff --check. Full FE/canonical runtime-independent validation and final safe cleanup remain owned by their existing tasks, never inferred from this test-only repair.

## Final Report Format

Exact paths, unchanged assertions, baseline/focused/full exits, immutable scope and local commit identities; no feature/cleanup readiness claim from this task alone.

## Active teamwork summary

Orchestrator owns this exact repair; independent read-only reviewer. Human narrow approval received before edit; immutable external scope captured before changing the source list. Baseline69/70 FAIL on moved-source ENOENT; repaired inspection reads each actual Product page/controller pair, preserving both original assertions and every neighboring Backend case. Focused12/12 and full Node70/70 PASS, exit0; no implementation or expectation changes. Existing frontend250 PASS/8 TODO/browser80/static/build evidence unchanged. Test-only acceptance passed; new DONE lifecycle recognition remains separately governed, so task stays PARTIAL without weakening the checker.
