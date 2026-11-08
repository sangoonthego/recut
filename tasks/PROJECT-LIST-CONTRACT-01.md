---
task_id: PROJECT-LIST-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Owner-scoped public project listing and saved-stage resume wire
status: PARTIAL
allowed_paths:
  - tasks/PROJECT-LIST-CONTRACT-01.md
  - contracts/openapi/public.json
  - contracts/frozen/project-list-v1.json
  - contracts/generated/public.ts
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/api-contracts.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - docs/report/current-state.md
protected_paths:
  - contracts/schemas/foundation.json
  - server/**
  - src/**
  - ai/**
  - database/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: true
cross_layer_mutation: true
generated_paths:
  - contracts/generated/public.ts
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/api-contract/SKILL.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

Freeze a precise additive public API for listing saved real projects and resuming the correct Generation stage. The user requested P1 real-project management and selected owner-scoped `GET /api/v1/projects`, name search, 20 items per page with cursor, and “Đúng giai đoạn đã lưu”. The exact wire and guard transition below were subsequently approved by the user on 2026-11-01; no adjacent Backend/Frontend product implementation belongs to this CONTRACT task.

## Context

The current public API has POST `/api/v1/projects` and GET `/api/v1/projects/{projectId}` but no list operation. The routed project library uses local fixtures, while the real Product form now opens from the Generation create action. `Project` currently exposes only id/name/createdAt. The 23-table DB already stores project owner/title/createdAt/updatedAt and approved Profile, Setup, Angle and Script artifacts. `projects.status/currentStage` are insufficient for resume: Script confirmation updates `scripts.status` but not the project row. Current frozen Script/Authentications sources must remain unchanged. Baseline SHA-256: public OpenAPI BB87867FB3DFB20CA7959E0634A739F729FDF9909D55191B1AAE2007AA97CDFC; foundation E103D8043517763B74D9A3E58EAB04BA36BD8B028710C3311206D54624D23ED5; generated public A0BCB1A7DB9A2C320EA17935A14A0EC53403F23C22DF04FEA58E0431F879FC47; contract guard 1C03704D48D00644BEB2E01D477D4747260F019606C991FB5D867A452895CBAB. Preserve unrelated dirty work.

## Audit Before Change

Map existing Project creation/read, authenticated owner binding, FE library fixture and resume routes, authoritative artifact tables, public DTO mapping and contract guard inventory. No behavioral source or frozen contract change in REVIEW.

## Candidate public wire for review

- Add only `GET /api/v1/projects` beside the existing POST, inheriting Bearer authentication. Existing operations, errors and DTO bytes stay unchanged.
- Optional query `q`: trimmed project-title substring, 1–100 characters if supplied, case-insensitive; accents are matched as stored. Optional `cursor`: opaque server token, maximum 512 characters, bound to the same normalized `q`. Malformed/mismatched cursor or invalid `q` returns the existing safe Error envelope with HTTP 422. No client-specified page size; each page contains at most 20 items.
- HTTP 200 JSON `ProjectListPage`: required `items: ProjectListItem[]` and `nextCursor: string | null`. Empty result is `items: [], nextCursor: null`; no total count, raw DB row, owner ID or provider field.
- `ProjectListItem`: required `id`, `name`, `createdAt`, `updatedAt`, `resumeStep`. `resumeStep` enum: `product`, `creative-setup`, `creative-angle`, `control-script`. FE maps the enum to the existing real project route; the response never contains a URL.
- Sort by `updatedAt DESC, id DESC`; cursor advances by this pair, owner-scoped on every page. Search and cursor are applied inside the owner filter. Concurrent updates may move rows between pages; refetch starts a fresh listing. No data write occurs on GET.
- Derive `resumeStep` from current approved artifacts, not navigation or `projects.status/currentStage`: selected Angle or any draft/approved Script → `control-script`; otherwise approved Setup → `creative-angle`; otherwise approved Profile → `creative-setup`; otherwise `product`. Confirmed Script remains on the Script page for review because real Variants is unavailable. A failed Script Job after selected Angle also resumes at Script, where the existing page displays its terminal state. Preserve historical versions; use current owned/approved artifacts only.
- Include all owned projects, including archived ones, until a separately approved archive filter exists. The list does not expose another owner's rows; unauthorized access is 401. A missing/disabled identity follows frozen Auth v2 behavior.

## Compatibility and freeze plan

This is additive: no existing path method, request body, response schema, security or Auth/Script frozen digest changes. The eventual approved CONTRACT task must add the one GET operation and two public schemas, produce a pinned successor manifest/review record, update the exact inventory guard without weakening old pins, regenerate public types by tooling and pass validate/check/negative guard tests. Backend then implements owner-filtered keyset pagination and artifact-derived resume under a separate BE Test Contract; FE then consumes only generated public DTOs and keeps the demo distinct. No schema/migration is proposed. The current contract guard explicitly rejects unregistered operations/definitions, so implementing the wire now would violate a frozen boundary.

## Scope

Add only the approved GET operation and inline `ProjectListPage`/`ProjectListItem` public components, with an immutable successor manifest and exact guard/negative tests. Regenerate only public types by the approved tool. Update contract registry and affected current-state facts after validation. Existing operations/definitions/security remain pinned and unchanged.

## Out of Scope

No Project-list endpoint implementation, shared-dev/child-branch mutation, Auth or Script semantic change, project status repair, image/price storage, media, new provider request or deployment.

## Allowed Paths

Only exact frontmatter paths. The user-approved revision below expands the prior REVIEW-only expected paths and invalidates its metadata baseline; original source hashes in Context remain immutable evidence.

## Protected Paths

All remaining frontmatter protected_paths are HARD_PROTECTED. Backend/Frontend/AI/DB/environment files are excluded.

## Implementation Requirements

Preserve existing frozen operation/definition digests and generated-file authority. The eventual Backend implementation must filter owner before search/page selection, derive resume from authoritative current artifacts and never use a local fixture as server state. Do not let a cursor expand tenant visibility.

## Stop Conditions

HARD_STOP on any required change to pre-existing frozen operation/definition/security digests, Auth/Script semantics, schema/migrations, adjacent Backend/Frontend behavior, or a different resume/archive/page policy. Do not alter validation to conceal drift.

## Validation Commands

Pre-edit contract/guard baseline, Case-ID guard RED→GREEN, `contracts:validate`, authorized `contracts:generate`, `contracts:check`, focused/full governance as applicable, typecheck, boundaries, task scope and diff. Report any unrelated documentation failures separately. No DB/provider call.

## Acceptance Criteria

The additive wire is pinned by an immutable successor manifest and guard; all pre-existing frozen digests remain unchanged; generated public types match sources; affected contract/governance/type/boundary checks pass. FROZEN means only contract readiness, not runtime API/FE completion.

## Final Report Format

Use all standard report fields in tasks/README.md, distinguishing proposed wire from verified current behavior and naming the exact approval needed next.

## Active teamwork summary

Owner: PROJECT-LIST-CONTRACT-01 orchestrator. The initial candidate was REVIEW only; the task metadata checker does not accept REVIEW as a task status, so it was PARTIAL while awaiting human review. Baseline contracts validate/check passed before source mutation. The user then approved the exact candidate and scoped successor on 2026-11-01. The additive OpenAPI operation, two inline components, pinned FROZEN successor manifest, guard, generated public types and registry are complete. PL-CG-001/002 were RED before the guard and GREEN afterward. Fresh contracts:validate/check, typecheck, boundaries, task metadata, task-local diff check and API guard 13/13 passed; the separate Script guard previously passed 40/40 after its fixture update. Two later reruns stalled during isolated CLI execution and were interrupted, so they add no PASS evidence. Whole-worktree task:check exits 1 because it includes more than 100 pre-existing unrelated dirty paths; docs:check exits 1 on pre-existing landing-language/TOOL-UI-INSPECT links/lifecycle errors. No unrelated work was edited to quiet these gates. Task closure remains PARTIAL pending a reviewable scope comparison in a clean or baseline-bound checkout and a fresh full guard run. The frozen wire is contract readiness only; no product-layer runtime implementation or DB/provider call belongs to this task. `projects.status` does not advance on Script confirmation, so the approved resume field derives from current approved artifacts.

## Explicit human revision — exact project-list wire approval, 2026-11-01

The user selected “Duyệt đúng đề xuất (khuyến nghị)” for the exact candidate recorded above: owner-scoped GET, `q`/cursor, fixed 20-item pages, `ProjectListItem` fields and artifact-derived resume semantics, including confirmed Script reopening the Script page. This authorizes the precise CONTRACT source/manifest/guard/generated/registry paths now listed in frontmatter; it does not authorize Backend/Frontend business implementation or any DB/provider call. The original REVIEW-only path protection and metadata baseline are superseded by this recorded human decision; all predecessor frozen digests remain immutable.

During implementation, the frozen cancellation manifest rejected any byte change to `contracts/schemas/foundation.json`. The candidate keeps that source exactly at its pre-edit SHA-256 E103D8043517763B74D9A3E58EAB04BA36BD8B028710C3311206D54624D23ED5 and narrows the new schemas to inline public OpenAPI components with references to the unchanged shared Id definition. This is a placement adjustment within the approved wire; no old freeze boundary is relaxed. The expected-path list was narrowed and foundation was explicitly HARD_PROTECTED before proceeding; the earlier metadata baseline is invalidated, original hashes remain evidence.
