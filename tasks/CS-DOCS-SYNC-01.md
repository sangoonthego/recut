---
task_id: CS-DOCS-SYNC-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Align three documents with the delivered Control Script MVP backend
status: PARTIAL
allowed_paths:
  - tasks/CS-DOCS-SYNC-01.md
  - docs/product/control-script-contract.md
  - contracts/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - database/**
  - scripts/**
  - tests/**
  - contracts/frozen/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - contracts/fixtures/**
  - contracts/runtime.ts
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/product/control-script-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

# CS-DOCS-SYNC-01 — Control Script documentation sync

## Objective

Human request 2026-10-26: "Hãy lập task cập nhật ba tài liệu lỗi thời: docs/product/control-script-contract.md
(Public Endpoints), contracts/README.md và docs/architecture/app-architecture.md." Make these three documents
state the delivered reality: the five Control Script operations are implemented and registered by the backend MVP
(CS-BE-01, reviewed 2026-10-25), under the frozen MVP wire v1.2. Documentation only; no behavior, wire or
ownership change.

## Context

- Delivered: `server/src/modules/control-script/` (five routes through `registerControlScriptRoutes`, worker
  `CONTROL_SCRIPT`, shared Job routes recognize it), fake provider by default, Gemini opt-in via
  `RECUT_SCRIPT_PROVIDER=gemini`. Current public head: `contracts/frozen/control-script-mvp-v1.2.json`.
- The frozen manifests and `x-recut-delivery.status=contract-only` metadata stay as they are: that tag is
  historical freeze-time metadata, verified by tests, not runtime status.
- `docs/product/control-script-contract.md` anchors are referenced by frozen manifests and tasks
  (e.g. `#mvp-wire-v12`, `#consented-cancellation-amendment`, `#consent-wire-packet-v1`,
  `#ai-run-interview-approved`); they must not be renamed or removed.
- Known stale passages (line numbers drift; match by text):
  - Semantic SOT: "Public Endpoints" says "Every new public operation is marked contract-only, not registered";
    "Request Schemas" and "Async Job Semantics" still require an Idempotency-Key and a persisted result snapshot
    for PUT save and say worker behavior is "later"; "Semantic rules for future BE/AI" and "Application invariant
    validation is a future BE/AI responsibility" ignore the implemented domain validation.
  - `contracts/README.md`: registry row for `control-script-v1.json` ("delivery is contract-only"), the overview
    sentence "Five Control Script operations … remain contract-only/unimplemented", section 17 counts
    ("21 implemented + five digest-bound contract-only"), the `x-recut-delivery` explanation, and the closing
    status sentences ("runtime and later stages are not …").
  - `docs/architecture/app-architecture.md`: the backend module catalog has no Control Script row, and the
    "HTTP registration" row says five Script operations remain contract-only.

## Audit Before Change

Capture the dirty baseline first: several paths are already modified/untracked (Gemini Phase A/B work,
CLAUDE.md). Record original content hashes of every non-task path in OS temp (never in the repository), and
re-read each stale passage before editing. Prefer starting after those changes are committed; if they are not,
preserve them byte for byte. Check `npm.cmd run task:check -- --task CS-DOCS-SYNC-01 --snapshot <OS-temp path>`
works before the first edit.

## Scope

1. Semantic SOT: rewrite "Public Endpoints" to list the five routes with their current status (registered,
   MVP wire v1.2) and say contract-only is historical freeze metadata; correct the Request Schemas, Error Codes and
   Async Job Semantics statements that the MVP wire changed (PUT has no Idempotency-Key and no saved-command
   replay; generation key kept; upstream `SCRIPT_GENERATION_ACTIVE` gate; confirmation bodies `{}` only); update the
   two "future BE/AI" statements to point at the implemented module. Keep the consent/replay/recovery decision
   sections and all anchors; only add or adjust a one-line status banner where a section conflicts with v1.2.
2. `contracts/README.md`: update the listed passages so operation counts distinguish "frozen metadata:
   contract-only" from "runtime: registered"; point to v1.2 as the public head; keep digests, registry rows and
   lifecycle policy unchanged.
3. `docs/architecture/app-architecture.md`: add one Control Script row to the backend module catalog
   (placement `modules/control-script/{domain,application/{use-cases,ports},adapters/{inbound/http,outbound/{persistence,ai}},index.ts}`,
   disposition IMPLEMENTED target layout, evidence = Script API/DB/domain suites and the 21-route static count) and
   fix the "HTTP registration" row (21 route bodies stay in `fastify-app.ts`; Script routes are registered by the
   module adapter). Do not touch the ownership matrix, mutation rules or boundary rules.
4. `docs/report/current-state.md`: only update the Next-work item for this documentation sync and record the
   outcome; no other fact changes.

## Out of Scope

Any code, test, checker, manifest, generated file, OpenAPI/schema/fixture edit; changing the `contract-only` tag
(separate CONTRACT task); rewriting or deleting approved decision history in the semantic SOT; FE documentation;
README.md at the root; the CLAUDE.md edit and Gemini task files; Git mutations.

## Allowed Paths

The five paths listed in frontmatter. Everything else, including the dirty files noted above, is untouched.

## Protected Paths

As listed in frontmatter; machine contracts, runtime and tests are HARD_PROTECTED.

## Implementation Requirements

- Edits are surgical: replace stale sentences, do not reflow or re-wrap untouched text, keep existing line
  endings, headings, anchors and table structure.
- Every new factual statement must be traceable to evidence already recorded (current-state, CS-BE-01 final
  review, the v1.2 manifest, `server/src/modules/control-script/`). No invented behavior or numbers.
- Do not describe Gemini as generally available; it is an explicit opt-in with one recorded live smoke.
- Behavior-changing BE Test Contract: N/A, documentation only.

## Stop Conditions

- Needed edit touches the ownership matrix, a frozen manifest, a machine contract or a test.
- `docs:check`, docs-layout or task-scope results worsen (new failures beyond the two known
  "LF/CRLF: only exact reviewed FE/GOV DONE records retain closure" cases).
- A stale passage cannot be corrected without changing approved semantics; report the exact decision needed.

## Validation Commands

```text
npm.cmd run task:check -- --task CS-DOCS-SYNC-01 --validate
npm.cmd run docs:check
node --test tests/governance/docs-layout.test.mjs
node --test tests/governance/control-script-contract.test.mjs
node scripts/contracts.mjs check
node scripts/check-boundaries.mjs
git diff --check
```

Compare scope against the OS-temp baseline of the dirty tree; record that no path outside the five allowed
paths changed during this task.

## Acceptance Criteria

- No remaining statement in the three documents says the five Script operations are unregistered or
  unimplemented, except inside clearly labelled historical/frozen-metadata text.
- Semantic SOT, contracts README and architecture catalog agree with each other and with current-state.
- All anchors referenced by frozen manifests and tasks still resolve; `docs:check` PASS; docs-layout 23/25 with only
  the two known failures; contract guard tests and `contracts:check` PASS; only allowed paths changed.

## Final Report Format

Standard fields from `tasks/README.md#final-report`, plus the list of replaced passages (before → after, one line
each) and the evidence used for each new statement.

## Active teamwork summary

Documentation sync completed for the three documents plus one current-state Next-work item. Stale delivery statements
now describe the implemented backend; frozen metadata, anchors and approved decision history are preserved.
Status stays PARTIAL: DONE needs a separate GOV lifecycle review.

## Decisions

Ruling: Hash inventory instead of --snapshot — the snapshot CLI only accepts repository-relative paths and the repository
may not hold evidence (CLAUDE.md ban) — SHA-256 of the five documents plus CLAUDE.md saved in OS temp, compared at the end.
Ruling: Verify scope manually — the pre-existing, unrelated CLAUDE.md edit is a protected path, so default task:check
reports it as a violation by design — git status shows exactly four modified documents plus this task; CLAUDE.md hash unchanged.
Ruling: Start after committing the Gemini phases (5c44933, ee7f34a, e7e3d8d) — avoids mixing dirty work with this task.
Ruling: Headings of two sections renamed (MVP wire v1.2 and consented cancellation amendment) — both carry explicit
anchors that frozen manifests reference; all ten explicit ids and every other heading are identical to HEAD.

## Final report — 2026-10-26

TASK: CS-DOCS-SYNC-01 / TYPE: GOVERNANCE_POLICY / STATUS: PARTIAL (documentation synced; DONE needs separate GOV lifecycle review).
SUMMARY: Replaced stale statements in docs/product/control-script-contract.md, contracts/README.md and
docs/architecture/app-architecture.md; added a Control Script row to the backend module catalog; updated one Next-work item.
FILES CHANGED: the three documents, docs/report/current-state.md (one list item) and this task. CLAUDE.md was already
modified before the task and is untouched (hash equal to baseline).
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE by this task.
Default task:check still reports the pre-existing CLAUDE.md edit.
REPLACED PASSAGES (before -> after):
- SOT header: backend runtime pending / Contract only -> backend implemented under MVP wire v1.2; FE editor pending.
- SOT Public Endpoints: all operations contract-only, not registered -> registered by registerControlScriptRoutes; tag is historical.
- SOT Request Schemas/Error Codes/Async Job: PUT needs key and replays snapshot; worker later -> PUT has no key/replay, generation key kept,
  422 for non-empty confirmation body, SCRIPT_GENERATION_ACTIVE gate, worker/timeout/restart behavior implemented.
- SOT future-tense validation statements and BE_READY/delivery-metadata notes -> implemented by the backend module; BE_READY delivered.
- SOT two section headings -> status words updated (ids and anchors unchanged).
- contracts README registry rows, section 1 and 17, validation note, x-recut-delivery note, overview and closing sentences ->
  freeze-time tag vs runtime registration distinguished; v1.1 row superseded; v1.2 row implemented.
- app-architecture: recovery sentence, no-Script-runtime sentence, Job row, HTTP registration row, future-modules sentence ->
  Script included; new Control Script catalog row (IMPLEMENTED, evidence listed).
EVIDENCE: CS-BE-01 reviews (M1-M4, final), current-state validation rows, server/src/modules/control-script/, backend.ts composition,
contracts/frozen/control-script-mvp-v1.2.json, Gemini phases A-C records.
VALIDATION: docs:check PASS (64 Markdown, budget 32, authorized excess 32); docs-layout 23/25 (only the two known LF/CRLF closure
failures); control-script contract guard 40/40; contracts check, boundaries, task metadata PASS; git diff --check clean;
all referenced anchors resolve; heading/id diff limited to two intended headings.
BLOCKERS: none. FOLLOW-UP: CONTRACT task to retire the contract-only metadata; docs/product/pipeline-contract.md still says
Control Script BE/FE E2E remain separate gates (outside this task's paths).
CURRENT-STATE UPDATED: YES (Next-work item 3 only).
