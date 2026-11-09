---
task_id: QWEN-SCRIPT-RETRY-01
task_type: INTEGRATION
owner: SHARED
feature: Qwen Script cooldown and single request admission
status: PARTIAL
allowed_paths:
  - tasks/QWEN-SCRIPT-RETRY-01.md
  - ai/providers/qwen-chat.ts
  - ai/providers/qwen-script-diagnostic.ts
  - server/src/modules/control-script/domain/failure-diagnostic.ts
  - server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts
  - src/features/control-script/pages/ControlScriptPage.tsx
  - tests/backend-qwen-script-provider.test.ts
  - tests/database/control-script.test.ts
  - tests/frontend/control-script.test.tsx
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - .env
  - .env.*
  - AGENTS.md
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - database/README.md
  - docs/product/control-script-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

User approved P0.2 on 2026-11-04. Enforce a retry deadline for Qwen Script failures, one in-flight Qwen request per backend process, and show the wait on the Script page. Retry remains explicit on the same Job.

## Context

P0.1 records safe HTTP status and Retry-After. The public Error.details map already accepts additional properties. Only a server-computed retryAt timestamp is added there for a retryable Script Job with a deadline. Provider diagnostics stay private.

## Audit Before Change

Inspect Job retry ownership, project locks, attempt guards, frozen Job DTO, Qwen callers and frontend state. Capture the dirty worktree baseline.

## Scope

Backend computes and persists the deadline as private Job payload metadata alongside the unchanged input and digest. An early retry returns the same failed Job without requeueing or consuming another attempt. One process-wide Qwen admission slot covers Product, Angle and Script. Busy calls fail locally without sending a provider request.

## Out of Scope

Automatic retries, distributed locks, public schema changes, migrations, live Qwen calls, Neon writes, and speculative output repair. P0.3 needs evidence of the specific failing field or rule.

## Allowed Paths

Exact frontmatter paths.

## Protected Paths

Frontmatter protections are hard. Preserve pre-existing work.

## Implementation Requirements

429 honors valid Retry-After, default 30 seconds when absent. 503 uses exponential delay from 5 seconds plus up to 1 second jitter and respects a longer Retry-After. Busy Script attempts get a 2-second wait. Retry reads the deadline under the existing Job lock. The existing limit of three Job attempts and SDK zero retries apply. Show a countdown, keep cancel available, and use the existing Job retry endpoint.

## Test Contract

QR-001 overlapping Qwen callers send at most one outbound request and the slot is released after completion. QR-002 injected 429 persists deadline and early retry returns the same Job with zero extra calls or attempt increments. After deadline, concurrent retry commands lead to one next attempt on the same Job. QR-003 injected 503 enforces bounded increasing wait and longer vendor hints. QR-004 frontend shows the wait and disables Retry until the deadline. Reuse owned PostgreSQL fixtures and mock transport. Run tests before changing behavior.

## Stop Conditions

Stop on required frozen schema changes, live request, or migration. Do not use shared Neon as a test fixture.

## Validation Commands

Focused Node, PostgreSQL and FE tests, typecheck, boundaries, contracts check, scope, diff.

## Acceptance Criteria

Cooldown persists through reads and restart, early retries send no provider request, concurrent retries preserve Job identity and dispatch once, and the Script page reflects the wait.

## Final Report Format

Standard task report with RED and final case coverage.

## Active teamwork summary

P0.2 scope authorized by the user's request to implement priorities 1 and 2. Pre-code OS-temp scope snapshot captured the inherited dirty tree. QR-001 was RED because a second client was admitted, and the owned PostgreSQL retry case was RED because an early retry returned QUEUED. The new persisted deadline and existing project/Job locks preserve attempt and Job identity. The public Job exposes only the deadline. The shared transport slot fails fast on contention, so the losing worker can consume a Job attempt without contacting Qwen. Final Node 23/23, PostgreSQL suite 29/29 plus the expanded deadline case 1/1, FE 22/22, typecheck, contracts check and boundaries PASS. The first sandbox FE launch exited 1 with no assertions reported. Whole-tree diff check reports existing whitespace in MagnificHero.tsx, MagnificNav.tsx and Sidebar.tsx, outside this task. No live Qwen request or Neon mutation. Separate browser rendering was not exercised for the countdown. P0.3 read-only Neon evidence check found four failed Script AI Runs, all without output snapshots or P0.1 diagnostics. The existing scene-order adapter regression passes and there is no new concrete output field or rule to fix. A separately authorized sample with the current diagnostics is needed to reproduce a new vendor output defect.
