---
task_id: PRODUCT-SUBMISSION-RECOVERY-01
task_type: INTEGRATION
owner: SHARED
feature: Repair failed Product Profile submission and recovery
status: PARTIAL
allowed_paths:
  - tasks/PRODUCT-SUBMISSION-RECOVERY-01.md
  - server/src/integrations/ai/qwen-product-intelligence.ts
  - src/features/product/queries/use-product-submission.ts
  - src/features/product/pages/UploadPage.tsx
  - tests/qwen-product-profile.test.ts
  - tests/frontend/product-submission.test.tsx
  - tests/e2e/product-recovery.spec.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - ai/**
contract_mutation: false
cross_layer_mutation: true
supporting_changes:
  - path: tests/e2e/baseline.config.ts
    necessity: Discover the task-specific mocked Product recovery browser acceptance in the existing isolated frontend harness.
    intent_preserved: Test discovery only; no server proxy, environment, dependency or product change.
    validation: Run product-recovery at mobile dark and desktop light using only mocked public APIs.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - contracts/schemas/foundation.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/foundation.json
  - contracts/openapi/public.json
---

## Objective
Human authorization 2026-11-06: fix the Product submission that previously worked and now stops before Setup. A subsequent explicit answer allows at most two provider-only live requests on the saved input of job ea800b1d-501a-4afe-b058-1347316af4d8: reproduction and post-fix verification, no Job creation or DB write.

## Context
Read-only API and DB diagnosis: saved Product, no Profile, FAILED_FINAL/AI_OUTPUT_MALFORMED; xkiro-qwen Flash, 7868ms, no output or detailed diagnostic retained. Historical exact failure subtype cannot be recovered. Existing GROQ-DEMO-01 protects src and cannot cover FE recovery; this incident has separate approved integration scope. Frozen contracts remain unchanged.

## Audit Before Change
Review original dirty content and capture immutable OS-temp baseline before tests/source edits. Preserve all unrelated AI, BE, contracts, FE and package work. No banned storage/source copies.

## Scope
Reproduce bounded provider failure, repair only evidence-backed Product adapter behavior, and restore explicit same-project recovery from final failed generation. Keep errors/status beside submit and preserve approval prerequisites. A new generation uses a new idempotency key; never retry a final Job or create a duplicate Project. Waiting work resumes the same Job.

## Out of Scope
No validator weakening, fake fallback, automatic live retry, model-route change, historical Job rewrite, DB mutation/migration, auth, installation or deployment.

## Allowed Paths
Exact frontmatter paths; no other business owner changes.

## Protected Paths
Frontmatter protections remain hard. Secrets never printed or copied into evidence.

## Implementation Requirements
Use existing public APIs and generated DTOs. Preserve source-derived facts, claims and provenance. Provider request count is durably claimed before each authorized live dispatch; budget two total. Mock tests precede product changes. No new upstream call without explicit user action in UI recovery.

## Test Contract
Revision 1, sources: existing Product provider validator and public Product/Job/confirm operations; use-product-submission lifecycle. No schema or persistence changes.

| Case ID | Given / when | Required result / DB effects | Mapping |
|---|---|---|---|
| PSR-001 | Saved input provider replay, then observed failure mocked | Correct bounded adapter behavior; invalid content still rejected, no DB writes | qwen-product-profile.test.ts |
| PSR-002 | FAILED_FINAL then explicit regenerate | Same Project, new Job idempotency key, no final-Job retry; confirm and navigate only after valid success | product-submission.test.tsx |
| PSR-003 | Slow RUNNING job | Visible waiting/status beside submit; resume same Job without duplicate writes | existing submission tests plus product-recovery.spec.ts |
| PSR-004 | Pending/error at mobile dark and desktop light | Visible action/status, no overflow; no fabricated approval | product-recovery.spec.ts |

Record pre-code baseline and actual live/mock results below. Existing negative provider tests remain required controls. Adapter-only scope has no new DB effects; existing lifecycle persistence remains unchanged.

## Stop Conditions
Stop on protected/cross-owner change, unsafe output acceptance, extra live budget, DB write or new product semantics. Report historical output loss honestly.

## Validation Commands
Focused Node and Vitest; typecheck, focused lint, build, boundaries, contracts drift, docs, task metadata and original-baseline scope; isolated mocked browser responsive checks.

## Acceptance Criteria
Observed provider issue repaired if reproduced; final failure can explicitly generate a new Job in the same Project, waiting resumes existing work, UI exposes state near submit, and valid current approved Profile remains mandatory for Setup. Live acceptance is reported separately from offline proof.

## Final Report Format
Standard task fields and case coverage/baseline, exact scope, warnings, current-state update and remaining live/runtime limits.

## Active teamwork summary
Orchestrator-owned. STATUS PARTIAL: implementation and bounded live/provider/UI acceptance passed; runtime restart/new persisted generation and repository-wide evidence gates remain.

TEST CONTRACT revision1: pre-code PSR-001 RED, provider controls4/4 GREEN; FE baseline17 PASS/PSR-002 RED because status was outside the form. Live reproduction1/2: HTTP200/stop, valid JSON uspIndices=[0,1,2], but saved input has one benefit and four claims, so unsupported indices were rejected. This reproduces the failure category, without proving the discarded historical output had identical contents. The v2 adapter narrows context to explicitly indexed benefits and allowed indices, retaining all shape/range checks and source-derived facts. Post-fix live2/2 returned [0], canonical result accepted, one USP; no retries or DB writes. Budget exhausted; private safe metadata and counter are in OS-external visualization storage product-live-1.json, product-live-2.json and product-live-budget.json.

SUMMARY / CASE COVERAGE: PSR-001–004 PASS. Final/cancelled generation can explicitly create a fresh keyed Job in the same Project; waiting resumes the existing Job. Status and recovery controls are beside submit; no new approval shortcut. Initial regression revealed an unintended partial-creation request change, repaired to retain original idempotent replay semantics. Final Node provider/BE/Groq17/17, affected Product FE53/53 and final submission18/18 PASS. Existing DialogDescription warnings remain in unrelated edit dialogs. Browser first sandbox run was interrupted after server startup; retry found its owned port busy, and interruption cleaned it. First completed browser run1/2 exposed an omitted Creative Angle GET mock invoked by the shell after navigation; the harness now handles that declared read. Final isolated Chrome2/2 at375-dark/1440-light PASS; screenshots inspected, status/action visible, no overflow, successful current-Profile confirmation before Setup. No real Backend/DB/provider used by these browser tests. Owned server cleaned by teardown.

FILES CHANGED: this task, server/src/integrations/ai/qwen-product-intelligence.ts, src/features/product/queries/use-product-submission.ts, src/features/product/pages/UploadPage.tsx, tests/qwen-product-profile.test.ts, tests/frontend/product-submission.test.tsx, tests/e2e/product-recovery.spec.ts, docs/report/current-state.md; exact neutral support tests/e2e/baseline.config.ts. All except the new task/browser spec were pre-existing dirty/untracked paths or inherited clean source; unrelated changes were not edited. Original OS-temp baseline scope/PRODUCT-SUBMISSION-RECOVERY-01/baseline.json was captured before tests/source changes; later comparison exited1 ENOENT under another sandbox TEMP root. No reconstructed/post-code baseline or baseline-scope PASS claimed.

VALIDATION: Node17/17 exit0, FE53/53 exit0 (final submission18/18 exit0), final browser2/2 exit0; build exit0 with existing large-chunk warning; focused lint, boundaries, contracts drift, AI smoke, task metadata and task-local diff whitespace exit0. Foundation typecheck fails on the three pre-existing tests/e2e/qwen-live-server.ts object/key typing errors (individual typecheck gate exit2; shell later proceeded to passing boundaries/contracts). docs exit1 on inherited landing-language/TOOL metadata/links and GROQ invalid owner. Baseline scope exit1 unavailable as above. PostgreSQL mutation tests N/A: only stateless provider request and FE public orchestration changed; lifecycle persistence implementation unchanged. Live read-only query emitted the existing pg SSL compatibility warning; no configuration change.

ALLOWED PATH VIOLATIONS: none observed in intentional task edits; complete baseline-bound audit unavailable. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. BLOCKERS: existing repository verification issues and unavailable original TEMP evidence; exact historical upstream output unavailable. FOLLOW-UP: terminal owner restarts Backend, then explicitly generate/confirm a fresh Profile on the saved Product; no extra provider call is authorized by this task. CURRENT-STATE UPDATED: YES, affected Step1 facts replaced in place. No stability/full persisted live-journey claim from one accepted provider-only replay.
