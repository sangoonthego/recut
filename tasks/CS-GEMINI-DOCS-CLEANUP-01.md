---
task_id: CS-GEMINI-DOCS-CLEANUP-01
task_type: INTEGRATION
owner: SHARED
feature: Condense recent Gemini documentation without changing runtime or test coverage
status: PARTIAL
allowed_paths:
  - tasks/CS-GEMINI-DOCS-CLEANUP-01.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-AI-GEMINI-PROMPT-01.md
  - tasks/CS-BE-GEMINI-CONFIG-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
  - tasks/CS-BE-GEMINI-VERIFY-01.md
  - ai/README.md
  - docs/report/current-state.md
protected_paths:
  - server/**
  - src/**
  - tests/**
  - ai/providers/**
  - ai/prompts/**
  - ai/capabilities/**
  - ai/evaluation/**
  - contracts/**
  - database/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/testing/SKILL.md
  - ai/README.md
  - docs/report/current-state.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
generated_paths: []
---

## Objective

Human request: "Hãy tóm gọn các file tài liệu, test, chỉ giữ lại những gì cần thiết";
scope selected: "Nhóm Gemini gần đây (khuyến nghị)". Condense recent Gemini docs only.

## Context

HEAD6e2bb8b, feat/control-script-be, existing A/B/runtime/test/docs changes uncommitted.
Before cleanup: six Gemini records100740 bytes/1676 lines; repo62 effective Markdown.
Keep open/PARTIAL authority per tasks/README.md; do not pursue the screenshot's old30-file target.

## Audit Before Change

Capture original files/hashes in OS TEMP before editing. The21 AI Gemini and9 backend
configuration tests own different boundaries; no redundant file/case was established.

## Scope

Six records retain original YAML, authority quotes, scope, required headings/links, unique
decisions and results. Keep the old tracked CS-AI-GEMINI-01 prefix; condense its recent addendum.
README owns usage; current-state owns current facts and links; records own historical evidence.

## Out of Scope

Runtime/test/fixture/prompt/contract/schema/policy changes, test deletion, task retirement,
fake DONE, global cleanup, dependencies, DB/live calls, secrets, worktree, Git mutation.

## Allowed Paths

Exactly the nine documentation paths above; INTEGRATION permits AI-owned README documentation only.

## Protected Paths

All code/tests/env/checkers and unrelated dirty CLAUDE.md remain byte-identical.

## Implementation Requirements

Preserve six original frontmatters, headings, quotes and Rulings; summarize repeated prose,
logs and validation commands without hiding failures. Original text backups are recovery
evidence, not a replacement for essential retained facts. No new design/report document family.

## Stop Conditions

Stop if a required authority, unique result, link or meaningful test must be lost; do not
change checkers or the two known docs-layout failures to make cleanup pass.

## Validation Commands

Pre/post docs:check; metadata for all seven tasks; immutable scope snapshot/baseline;
frontmatter/heading/quote/Ruling/prefix/out-of-scope hashes; AI+BE focused tests30/30;
docs-layout (known23/25), boundaries/contracts check and git diff --check. No live/DB run.

## Acceptance Criteria

Recent Gemini docs materially shorter, navigable, accurate about the latest malformed live
JSON; original test bytes/cases retained. No deleted authority or product behavior change.

## Final Report Format

Standard fields, exact before/after size, validation exits and inherited limits; PARTIAL
pending separate lifecycle recognition. One report here; no commit/push/merge.

## Active teamwork summary

Completed documentation cleanup; original scopes,29 Rulings, all headings and30 tests retained.
Six records100740 ->77908 bytes (-22.7%); eight existing docs155081 ->126494 (-18.4%).
No code/test deletion or new live call. docs-layout retains only its two pre-existing failures.

## Decisions

Ruling: Retain all30 meaningful tests — AI transport and BE composition are distinct —
file-count reduction must not remove protection against the observed malformed output.
Ruling: Retain six open task files and their metadata — lifecycle policy protects authority —
reduce content duplication, not invent task closure or erase uncommitted evidence.

## Final report — 2026-10-26

TASK: CS-GEMINI-DOCS-CLEANUP-01 / TYPE: INTEGRATION (documentation only) / STATUS: PARTIAL
(cleanup complete; separate GOV lifecycle recognition, two known docs-layout failures retained).
SUMMARY: Removed repeated logs/prose, centralized Gemini usage/evidence in ai/README.md,
and condensed Gemini current-state rows to current status plus evidence links. Preserved the
latest malformed live JSON finding; no new generation/stability claim.
FILES CHANGED: exactly nine allowed_paths above. Six original task YAMLs, headings,29 Rulings
and the tracked historical CS-AI-GEMINI-01 prefix remain unchanged; old scopes are not reopened.
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS /
OUT-OF-SCOPE CHANGES: NONE.589 outside-scope file hashes, including both test files, unchanged.
VALIDATION: docs:check before/after exit0 (final63 Markdown,budget32,authorized excess31);
all seven task metadata checks exit0; preservation audit exit0 (6 original YAMLs/29 Rulings/
headings/old prefix/589 hashes); focused AI21+BE9 tests30/30 exit0,no skip/cancel,4248.9902ms;
boundaries/contracts check exit0; docs-layout exit1,23/25 (128517.3841ms), only the old
"LF/CRLF: only exact reviewed FE/GOV DONE records retain closure" failures; diff exit0.
The first byte-preservation audit found LF/CRLF normalization in task YAML; exact original
bytes were restored, then audit passed. No assertion/checker was edited or failure hidden.
TEST CONTRACT / BASELINE / CASE COVERAGE: docs-only; pre-edit immutable inventory,
63 effective Markdown with this required audit task; all30 existing relevant cases retained.
SIZE: six records100740 ->77908 bytes,1676 ->1377 lines; eight existing docs155081 ->126494
bytes (28587 fewer). These comparisons exclude this new required cleanup authority/report.
No open task file was retired to force a count; preserving authority outweighs the old screenshot.
BLOCKERS: none for cleanup; pre-existing GOV failures and live Gemini reliability remain.
FOLLOW-UP TASKS: separately authorized AI reliability evaluation/GOV repair; no automatic retry.
CURRENT-STATE UPDATED: YES, Gemini snapshot simplified without changing validation history.
Evidence/original recovery text and immutable snapshot: OS TEMP
recut-gemini-docs-cleanup-20261026, original-documents.json/outside-scope-hashes.json and
CS-GEMINI-DOCS-CLEANUP-01-initial-20261026.json; no .recut-data, DB, secret or Git mutation.
No runtime/full-DB/frontend suite rerun is claimed for this documentation-only change.

## Follow-up — remove standalone key diagnostic

Human authorization: "hãy xóa phần test riêng api gemini key". This overrides the earlier
test-deletion exclusion only for the external hello diagnostic directory
C:\Users\ACER\AppData\Local\Temp\recut-gemini-hello-20261025 (three hello.mjs copies,
three stored reports, README.txt and RESULT.md). These files test plain-text API access,
not Script behavior. Resolve/check the exact directory and reject reparse points before
native PowerShell deletion. Keep a file-hash/result manifest in the existing OS-temp cleanup
evidence; no copied runner remains. Repository code/tests/key/env and project evidence stay protected.
No repo reference points to that directory; historical plain-hello observations remain facts.
Use the fresh CS-GEMINI-KEY-PROBE-REMOVAL-initial-20261026.json inventory for this follow-up.

Result: removed the exact directory and8 files, verified absent; zero API requests.
TASK/TYPE/STATUS: same cleanup task, INTEGRATION, PARTIAL (follow-up complete).
FILES CHANGED: this record only in repo; external hello directory deleted. ALLOWED PATH
VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE.
VALIDATION: deletion exit0;589 outside-scope hashes and six task YAMLs unchanged;
docs/metadata/new-original-baseline scope exit0 (one repo path); diff check exit0.
Deletion inventory/hashes: existing OS-temp evidence hello-probe-removal.json; no runner copy.
BLOCKERS/FOLLOW-UP TASKS: NONE for deletion; earlier live reliability/GOV limits unchanged.
CURRENT-STATE UPDATED: NO — temporary probe removal changes no product behavior or readiness.
