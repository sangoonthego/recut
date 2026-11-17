---
task_id: QA-VU-BENCHMARK-01
task_type: INTEGRATION
owner: SHARED
feature: three-level-vu-benchmark
status: PARTIAL
supporting_changes:
  - path: tests/e2e/cs13-compose.config.ts
    necessity: Human section 6 requires every functional check to finish before the load phase. The existing in-suite performance check otherwise precedes later functional tests.
    intent_preserved: Partition existing tests into dependent functional and API benchmark projects within one Playwright invocation, one server and one teardown. Preserve smoke configuration and test counts.
    validation: Assert actual test listing and runtime timestamps, unchanged 9/18/11/3 counts, sequential native levels, smoke, typecheck, scope and owned cleanup.
allowed_paths:
  - scripts/testing/features/vu-benchmark.ts
  - scripts/testing/features/run.mts
  - scripts/testing/features/report.ts
  - scripts/testing/features/model.ts
  - scripts/testing/creative-setup/run.mts
  - scripts/testing/creative-setup/report.ts
  - scripts/testing/creative-setup/k6-output.ts
  - scripts/performance/feature-api.js
  - tests/e2e/feature-automation.spec.ts
  - tests/e2e/creative-setup-suite.spec.ts
  - tests/frontend/vu-benchmark.test.ts
  - tasks/QA-VU-BENCHMARK-01.md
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
  - src/**
  - tests/fixtures/**
  - tests/database/**
  - scripts/check-task-scope.mjs
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

# Three-level VU benchmark

## Objective

Human attachment 4fcc1ee5-bcaf-467e-b03c-0a9f4a0f5681 on 2026-11-16 explicitly approves optional 1/5/10 API VUs, default 60 seconds each, on all five existing commands. Preserve smoke and canonical acceptance. HEAD bcc43a7bf1ca584f46248405d9fbcc5519cf0fcc pins existing contracts. Older hardening authority does not cover this extension, so repository governance requires this task.

## Context

Existing PI/CA and CS performance checks execute native k6 inside one Playwright suite before owned Compose teardown. CS has a separate CLI. Existing capture timeout is 60 seconds, PI/CA bounds are 5 VUs/30 seconds and CS workbook bounds are 3/15. Retain those source validation bounds. An explicit benchmark plan derives bounded runtime configurations from validated Excel values, records every override and preserves source bytes. CV has pure plan rules but no public durable benchmark operation.

## Audit Before Change

Review callers, runners, exports, workload scripts, reports, isolation and frozen API routes. Capture original dirty/untracked hashes outside the repository and immutable task baseline before source edits. Run affected existing tooling tests before implementation. Docker and k6 availability are checked without displaying environment credentials.

## Scope

Neutral tooling plus declared E2E integration only. Add validated benchmark flags to the shared runner and forward the existing CS command into it only when benchmark flags are supplied. Run functional tests once, followed by the existing performance check through dependent Playwright projects within one invocation and one owned environment. In that check, execute independent constant-vus levels sequentially on distinct owned projects per VU. Retain source configuration and record effective CLI overrides, thresholds, pacing and data references. Extend existing native capture timeout only for explicit benchmark calls. Per-level raw/summary/streams/dashboard/CSV and automatic comparison feed feature and unified reports. Existing repeat mode stays separate, ambiguous combinations are rejected. Business classifications and contracts are unchanged.

## Out of Scope

No business code, production/shared Neon writes, paid inference, schemas/migrations, academic workbook changes, historical evidence edits, dependency installation or Git mutations. Preserve unrelated dirty work. Never create .recut-data, nested repositories/worktrees or source copies. No CV endpoint invention.

## Allowed Paths

Exact expected paths are declared above. Shared tooling owns execution/reporting, FE E2E owns existing performance checks. Current-state and task are governance-required records.

## Protected Paths

Frontmatter paths are hard protected. All unrelated tasks, historical evidence and existing .recut-data residue are preserved. Original smoke assertions and workbook checks retain their meaning.

## Implementation Requirements

Support --benchmark-vus 1,5,10 and --benchmark-duration 60s. Reject malformed/duplicate/zero/negative VUs and malformed durations before resources start. Run three levels in order with one suite, equivalent source data and original thresholds. Report HTTP and business metrics separately, genuine p95/p99, native runtime, completion/interruption, checks and source/effective settings. Record failures and continue safe levels, stop on interruption or unsafe environment. Export benchmark-comparison JSON/CSV/HTML and optional k6-1vu/5vu/10vu HTML. Keep existing raw and native replay mechanisms. CV stays NOT_AVAILABLE/exit2. No business status promotion.

## Stop Conditions

Stop only unauthorized contract/data/security/destructive operations or unavailable required environment. Preserve incomplete evidence and owned cleanup. A failed load threshold remains failed. Never retry silently or weaken an oracle. Complete independent safe work.

## Validation Commands

Focused runner/benchmark/native-output tests, existing CS smoke, all four benchmark commands and sequential ALL using 1/5/10 and 60s. Run typecheck, lint, build, boundaries, contracts, docs diagnostics, original-baseline task scope and git diff --check. Check comparison arithmetic against native/raw/JSON/CSV, dashboard output, rendered HTML and owned cleanup. Use process-local external TEMP/TMP with disposable Compose PostgreSQL only.

## Acceptance Criteria

All 20 acceptance requirements in the human attachment apply. Default commands retain behavior and functional counts. Exactly three independent API scenarios per supported feature, one functional suite per feature, default60s, faithful metrics/threshold/exit propagation. Preserve workbook/case/history/env/Git hashes. CV unavailable is explicit. At least one full real benchmark and the unified command execute or exact blockers are reported. Focused tests cover parsing, propagation, ordering, evidence, comparisons, failures, missing k6, interruption and cleanup. Update current-state only with actual verified results.

## Final Report Format

Use the user's 12 sections and standard task fields. Exact changed/pre-existing paths, actual commands/exits, evidence, safety and remaining CV limitations. Report in chat.

## Active teamwork summary

Root completed the scoped extension without subagents. The pre-code manifest retains 825 original files and the unchanged develop HEAD/index. Baseline 48 tests pass. Final focused 85 tests, frontend 470 tests with eight existing TODOs, typecheck, lint, build, contracts and boundaries pass. Fresh CS smoke remains 18/18. Individual CS/PI benchmarks exit 0, CA/CV exit 0/2 and ordered unified has 41 passed checks, nine passing 60-second load levels, unchanged business 28/20/12 and expected CV exit 2. Initial circular top-level await, minute-footer parsing and abrupt-exit classification defects are fixed with retained failure evidence and assertions. Native abort/SIGINT/interruption stops further load levels and propagates to unified metadata. The recorded config support partitions existing tests into dependent projects in one invocation. Actual timestamps verify 8/17/10 functional checks finish before one benchmark check for PI/CS/CA, with unchanged 9/18/11/3 totals. Raw/native/JSON/CSV arithmetic, ordering and deltas reconcile. Twenty-four ordered responsive reports and a native dashboard render pass. Live inspection verifies 20 owned Compose groups are empty, owned Chrome is zero and harness ports are closed. The original sandbox-local scope snapshot is unavailable and is never reconstructed. Retained original hashes plus unchanged checker functions validate scope and neutral support, protected originals and Git state. Current-state is updated in place. PARTIAL records truthful CV, original CLI snapshot replay and existing unrelated docs limitations.
