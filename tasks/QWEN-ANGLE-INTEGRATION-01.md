---
task_id: QWEN-ANGLE-INTEGRATION-01
task_type: INTEGRATION
owner: SHARED
feature: Safe Qwen selection from fixed Creative Angle templates
status: PARTIAL
allowed_paths:
  - tasks/QWEN-ANGLE-INTEGRATION-01.md
  - ai/capabilities/creative-angle-generation.ts
  - ai/providers/creative-angle-qwen.ts
  - ai/evaluation/qwen-adapters.test.ts
  - server/src/integrations/ai/creative-angle.ts
  - server/src/app/composition/backend.ts
  - tests/creative-angle.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - ai/README.md
  - server/README.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - contracts/README.md
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - database/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

## Objective

Integrate xKiro Qwen as an explicit Creative Angle provider without accepting free-form model prose. Human revision authority: the 2026-10-23 request to connect suitable AI before video, followed by the explicit choice "Giữ mẫu cố định, Qwen chỉ hỗ trợ chọn mẫu". Qwen selects exactly three distinct eligible fixed template types; Backend materializes and validates the same approved templates; the user still confirms exactly ONE Angle.

## Context

The current Fake provider and backend exact-template validator preserve a controlled offline policy. QWEN-AI-01 introduced an unmerged Qwen adapter that emits free-form candidates; its live sample was rejected. This integration consumes its original dirty files, whose hashes were captured before changes, under an explicitly cross-owner task. The existing Product/Profile, Setup, jobs, public/internal contracts, database design, demo, and Script remain unchanged.

## Audit Before Change

Inspect AI generator/template eligibility, Qwen transport, backend validation, composition and caller/tests. Record the original dirty inventory and hashes, then take a pre-code baseline. Preserve all unrelated user work.

## Scope

Expose deterministic eligible template construction without changing Fake output. Ask Qwen for exactly three distinct template types among those eligible for the approved Profile/Setup. Materialize fixed text/evidence from trusted input; model prose never becomes a candidate field. Backend accepts only exact eligible templates, matching trusted provenance and existing claim/grounding constraints. Add an opt-in server-side Angle provider selection using XKIRO_API_KEY; default remains Fake. Test offline and with one bounded synthetic live sample; never run mutating workers/tests on shared-dev.

## Out of Scope

No Product Link crawler, Setup AI helper, Qwen Product activation or editing its task, Script Backend/Frontend lifecycle, video generation, public/internal contract or database changes, FE modification, dependency install, local .env change, production deployment, or real-project data transfer.

## Allowed Paths

Only frontmatter allowed paths may change.

## Protected Paths

All protected paths are HARD_PROTECTED. QWEN-AI-01's pre-existing uncommitted AI files must be preserved by an exact initial hash inventory and reviewed deltas; do not rewrite its original report as if this integration were part of that task.

## Implementation Requirements

Maintain exactly three closed candidates and explicit human ONE confirmation. Eligible templates depend on supplied safe benefits/ingredients. Qwen may select identities only; it cannot supply marketing copy, grounding, claims, scores or approval. Reject missing, repeated, unsupported or truncated selections. Verify provider descriptor and input digest; no fake fallback on a Qwen failure. Retain fake output bytes/semantics and existing error envelopes, Job lifecycle and retry rules. Keep key server-only, timeout/attempt bounded, no raw provider payloads in public errors.

## Test Contract

Pre-implementation revision. Sources: pipeline ONE selection, current deterministic generator, internal CreativeAngleGenerationInput/Result, Backend exact-template/claim checks, QWEN-AI-01 transport. No wire change.

| Case ID | Given / When | Then and DB effects | Test mapping / baseline |
|---|---|---|---|
| QAI-TC-001 | Fake provider with existing fixtures | Exact prior three candidates and simulated provenance; no behavior change | `tests/creative-angle.test.ts`; baseline GREEN |
| QAI-TC-002 | Qwen receives confirmed Profile/Setup with 3+ eligible template types | One bounded Chat request returns three distinct eligible type IDs; adapter constructs exact fixed candidates, canonical result and simulated=false provenance; no DB effect in unit | `ai/evaluation/qwen-adapters.test.ts`; baseline RED after new expectation |
| QAI-TC-003 | Qwen selects duplicate/ineligible/extra types, malformed or truncated output | Fail final, no candidate result or deterministic fallback; no DB effect in unit | AI tests; baseline RED |
| QAI-TC-004 | Backend receives Qwen constructed candidates | Accept exact templates only; reject mutated copy, unsupported grounding/claim or mismatched provenance; no commit for invalid output | `tests/creative-angle.test.ts`; baseline RED |
| QAI-TC-005 | Missing Qwen config / fake default / explicit qwen selection | Fail before worker/listen for missing key; fake default unchanged; no DB effect | Backend tests; baseline RED |
| QAI-TC-006 | One explicit live synthetic case | Report provider/contract/safety result; no project or DB writes | Bounded command; baseline NOT_RUN |

Existing isolated Creative Angle database/HTTP cases cover owner, Job persistence, retry and confirmation for Fake. Qwen-specific persisted Job E2E remains NOT VERIFIED if owned container runtime is unavailable; shared-dev is never a substitute.

## Stop Conditions

HARD_STOP if the exact fixed-template representation cannot satisfy the frozen three-candidate/ONE-confirm contract, if a shared contract/security/claim policy change or protected-path mutation is necessary, or if a real output needs to bypass safety checks. Routine provider output failure is reported/diagnosed up to three cycles; no validator weakening.

## Validation Commands

Focused AI and Backend tests, full Node regression, typecheck, contracts validate/check, ai:check, boundaries, lint, task metadata/original-baseline scope and diff check; isolated DB tests only when a container runtime exists. Live synthetic test only after offline gates.

## Acceptance Criteria

Fake output unchanged; Qwen opt-in chooses only eligible fixed templates; Backend rejects tampering and keeps human confirmation. Offline cases pass and the live synthetic result is reported honestly. No changes to FE, contracts, DB, package, .env or unrelated dirty work. If scope/docs/container gates remain unavailable for reasons outside this task, status stays PARTIAL.

## Final Report Format

Report TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, TEST CONTRACT, BASELINE, CASE COVERAGE, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED.

## Active teamwork summary

Owner: QWEN-ANGLE-INTEGRATION-01 orchestrator. Status: PARTIAL. Before product edits, original dirty hashes included ai/providers/creative-angle-qwen.ts=5ed4dc34406742edc8ace10f9b8bd6fd91784736d6ba91a66681c0158202e34d and ai/evaluation/qwen-adapters.test.ts=8bc4826ccdf803e99995b73f411dbe218b6a9f14156b2305bcf5eb8fccf72e66; other unrelated dirty paths were inventoried and retained. An OS-temp scope snapshot was captured before product edits, but later sandbox sessions could not resolve its path; it was not recreated. Pre-code baseline: six existing Angle Backend cases GREEN; new QAI-TC-002 and QAI-TC-004/005 RED on missing template selection/provider factory. QAI-TC-003's old free-form negative behavior existed but its new selection checks were not all pre-code RED. Final focused AI 3/3 and Backend 9/9 PASS, including vi/en and sparse evidence; full Node 93/93 PASS outside sandbox after the initial sandbox run failed on loopback/Temp restrictions. Both TypeScript projects, contracts validate/check, boundaries, AI smoke, lint (10 existing Fast Refresh warnings), task metadata and task-local tracked diff check exit 0. One bounded live synthetic Qwen request returned demo/routine/benefit, passed Backend validation and had simulated=false; no DB or real-project data. Docker info exit 1 because no daemon, so Qwen Job/PostgreSQL/browser acceptance remains NOT VERIFIED; no shared-dev mutation was used. docs:check exit 1 on pre-existing landing-language/TOOL task documentation and retired paths. Original scope baseline comparison exit 1 because the OS-temp path was unavailable across sandbox sessions, so no scope PASS claim. No contract, database, frontend, package or .env edits were made by this task; QWEN-AI-01's existing scope/report remains separate. Current-state was updated with qualified partial Angle facts. Next owner task: frozen CS-BE-01 Script lifecycle and FE public client/editor integration; separately prove Angle Job/approval on an owned PostgreSQL fixture and activate the provider deliberately.
