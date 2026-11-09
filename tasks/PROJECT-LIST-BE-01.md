---
task_id: PROJECT-LIST-BE-01
task_type: BE
owner: BE
feature: Owner-scoped saved-project listing and resume
status: PARTIAL
allowed_paths:
  - tasks/PROJECT-LIST-BE-01.md
  - server/src/modules/foundation/application/ports/repository.ts
  - server/src/modules/foundation/application/use-cases/list-projects.ts
  - server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts
  - server/src/modules/foundation/adapters/inbound/http/project-list-routes.ts
  - server/src/modules/foundation/index.ts
  - server/src/app/composition/backend.ts
  - server/src/fastify-app.ts
  - tests/database/project-list.test.ts
  - tests/project-list-http.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - ai/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/backend/SKILL.md
  - server/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/frozen/project-list-v1.json
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/project-list-v1.json
---

## Objective

Implement the human-approved project-list-v1 GET API so the current authenticated owner can find saved projects and resume the artifact-derived stage. This is the Backend portion of the user's P1 real-project management request. The frozen wire is in PROJECT-LIST-CONTRACT-01; its task closure is PARTIAL because whole-worktree scope/docs gates include pre-existing unrelated changes, while the successor manifest and focused contract gates are pinned and passing.

## Context

Foundation owns projects and PostgreSQL persistence. The current route implements POST and GET by ID but not GET collection. `projects.status/currentStage` do not reflect Script confirmation. The already deployed child Neon branch is user data and not a test fixture. Use isolated PostgreSQL Testcontainers; do not invoke Qwen, migration, or shared-dev writes. Preserve all initially dirty unrelated files and their content.

## Audit Before Change

Trace Fastify Auth owner binding, Foundation port/repository and composition; inspect approved Profile, Setup, Angle and Script statuses and their current relationships. Capture pre-code Test Contract and task baseline. Keep DTO mapping out of SQL rows and application use case free of Fastify/Drizzle.

## Scope

Register the frozen GET route, parse/validate `q` and cursor, query only owner projects with literal case-insensitive substring search and fixed 20-item keyset pages, map exact public DTO, derive resume from current approved artifacts, and cover error/ownership/empty/page/reload cases. No DB writes on GET.

## Out of Scope

No FE, Auth policy, Script/provider, schema/migration, image/price, media, deployment, or modifications to the frozen wire. No Neon child-branch mutation for tests.

## Allowed Paths

Exact paths in frontmatter. The user request and frozen project-list-v1 wire authorize this BE task; no other product owner is opened.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. Existing dirty work outside these exact paths remains untouched.

## Implementation Requirements

Owner filter applies before search and cursor; no owner ID in response/cursor. A cursor is bound to normalized search and uses `(updatedAt,id)` strictly descending order. Input errors use 422 safe Error. Resume priority: current selected Angle or draft/confirmed Control Script → control-script; otherwise approved Setup → creative-angle; otherwise approved Profile → creative-setup; otherwise product. Confirmed Script stays on Script. Archived owned projects remain listed. Never substitute status/currentStage for artifacts.

## Test Contract — revision 1, before behavior code

Source: frozen `contracts/frozen/project-list-v1.json`, approved wire in `tasks/PROJECT-LIST-CONTRACT-01.md`, Foundation DB schema and QA backend testcase workflow. Every GET below must leave business row counts and contents unchanged.

| Case ID | Given / When | Then / DB effects | Test mapping |
|---|---|---|---|
| PL-BE-001 | Authenticated owner with no projects requests collection | 200 `items=[]`, `nextCursor=null`; no rows changed | `tests/project-list-http.test.ts`; isolated DB |
| PL-BE-002 | Two owners each have projects; owner A lists/searches/pages | Only A's rows, no owner ID; unauthenticated 401; no rows changed | `tests/database/project-list.test.ts` and HTTP |
| PL-BE-003 | Owner has >20 projects with equal/different updatedAt; request page and cursor | Desc `(updatedAt,id)`, exactly 20 then remainder, no duplicates; malformed/mismatched/oversize cursor 422; no writes | `tests/database/project-list.test.ts` and HTTP |
| PL-BE-004 | Titles with mixed case, `%`, `_`, accents; q with whitespace/invalid type/length | Trimmed case-insensitive literal substring, accents retained; empty/too-long/array q 422; no writes | `tests/database/project-list.test.ts` and HTTP |
| PL-BE-005 | Owned projects with approved Profile, Setup, current selected Angle, draft and confirmed Control Script, plus historical superseded artifacts | `resumeStep` progresses product → creative-setup → creative-angle → control-script; failed Script Job at selected Angle still Script; historical stale artifacts do not advance a project; no writes | `tests/database/project-list.test.ts` |
| PL-BE-006 | Valid list response after repeated request/reload | Generated public `ProjectListPage` validates and stage remains stable; no writes | HTTP and isolated DB |

N/A: idempotency, retry, job recovery and transaction writes; this is a read-only collection endpoint.

## Stop Conditions

Stop on any required frozen contract, DB design/migration, Auth security, FE/AI owner, or destructive Git/data change. Do not use live Neon as mutation-capable fixture.

## Validation Commands

Case-ID behavioral RED before product implementation, then focused HTTP/isolated DB tests, typecheck, contracts validate/check, boundaries, affected governance, task metadata/scope and diff. Run relevant larger gates where available; classify unrelated docs/scope failures rather than editing other tasks.

## Acceptance Criteria

All six cases pass with isolated PostgreSQL and HTTP; no data write on GET; published DTO/wire matches the frozen contract; existing Product/Script tests stay green. The FE project list remains a separate task.

## Final Report Format

Use every standard field from tasks/README.md plus Test Contract revision, actual pre-code baseline, case coverage and unavailable cases.

## Active teamwork summary

Owner: PROJECT-LIST-BE-01 orchestrator. User requested implementation of the next P1 project-list step after contract review. Test Contract revision 1 was recorded before behavior code in this file at SHA-256 `3394B93C5B83612C98F853EEA549D2BC40BA819F2716791CD8CD4059E7EFB492`. The original dirty-worktree snapshot was captured as `scope/PROJECT-LIST-BE-01/baseline.json` in OS temporary storage before product code. Behavioral baseline: `node --import tsx --test tests/project-list-http.test.ts` exited 1, PL-BE-001/006 RED because authenticated GET `/api/v1/projects` returned 404 instead of 200; anonymous 401 assertion passed. Final: HTTP/architecture 15/15 PASS, isolated PostgreSQL project-list 5/5 PASS (PL-BE-001–006), combined Foundation/Script/project-list 50/50 PASS, API guard 13/13 PASS, typecheck, focused lint, contracts validate/check, boundaries, metadata and task-local diff PASS. First isolated DB run found and fixed SQL timestamp text-to-Date mapping; no oracle was weakened. The OS-temp snapshot was not reachable across sandbox executions (`--baseline` ENOENT), so original-baseline scope comparison is UNAVAILABLE, not PASS. `docs:check` exits 1 on pre-existing landing-language/TOOL-UI-INSPECT link/lifecycle issues. Current task remains PARTIAL for those gates despite verified Backend behavior. No Neon child/shared-dev write or provider call; FE list remains a separate task.
