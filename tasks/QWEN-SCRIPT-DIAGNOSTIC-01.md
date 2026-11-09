---
task_id: QWEN-SCRIPT-DIAGNOSTIC-01
task_type: INTEGRATION
owner: SHARED
feature: Persist safe Script failure diagnostics per AI Run and Job
status: PARTIAL
allowed_paths:
  - tasks/QWEN-SCRIPT-DIAGNOSTIC-01.md
  - ai/providers/qwen-chat.ts
  - ai/providers/control-script-qwen.ts
  - ai/providers/qwen-script-diagnostic.ts
  - server/src/modules/control-script/application/ports/provider.ts
  - server/src/modules/control-script/application/ports/repository.ts
  - server/src/modules/control-script/application/use-cases/control-script-service.ts
  - server/src/modules/control-script/adapters/outbound/ai/provider.ts
  - server/src/modules/control-script/adapters/outbound/ai/result-boundary.ts
  - server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts
  - server/src/modules/control-script/domain/errors.ts
  - server/src/modules/control-script/domain/failure-diagnostic.ts
  - tests/backend-qwen-script-provider.test.ts
  - tests/database/control-script.test.ts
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
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - ai/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
---

## Objective

Implement the user's P0.1 request: persist sufficient, bounded and filtered diagnostics for Qwen Control Script failures, correlated to the existing Job and each AI Run. Record HTTP status, allowlisted provider code and request ID, parsed Retry-After, finish reason, allowlisted missing/wrong-type field paths, and safe semantic reason categories when available. Preserve the current Job/public API semantics and request limits.

## Context

The existing Qwen adapter discards HTTP and schema details; the Script service passes only a generic code to `repository.fail`. `ai_runs` already has `id`, `job_id`, `attempt` in private `config`, `latency_ms`, status and error_code. Use an additive private `config.diagnostic` object on failed AI Runs; no migration or public wire change. The run row joins its Job through `job_id`; the diagnostic includes the current attempt and elapsed time. Historical failed responses have no output snapshot and cannot be reconstructed. The frozen Script SOT keeps raw diagnostics private; only allowlisted metadata is stored. All earlier Qwen budgets are consumed.

## Audit Before Change

Trace SDK error/response metadata, Qwen provider, Backend wrapper/boundary/service and PostgreSQL run failure path. Record original dirty hashes and preserve unrelated edits. Capture scope baseline before behavior source.

## Scope

Add private failure diagnostic types/sanitizers, propagate metadata from the single Qwen request through the existing Backend error boundary, and atomically persist it with the failed AI Run under current Job/attempt guards. Keep Job error details empty and messages generic. Existing JSONB `config` retains its run setup fields. No diagnostic is stored from unknown raw messages, body text, model output values, secret headers or arbitrary paths.

## Out of Scope

No retry scheduling, cooldown/concurrency changes (P0.2), prompt/adapter output repair (P0.3), live Qwen call (P0.4), public API/UI field, Auth policy, schema/migration or historical-data rewrite. No shared-dev/Neon mutation test.

## Allowed Paths

Only exact frontmatter paths. The task is INTEGRATION because AI provider, Backend lifecycle and persistence must carry one private diagnostic across owner boundaries. Neutral test and current-state updates are included.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. No frozen wire, accepted migration, secret, or unrelated dirty file is mutable.

## Implementation Requirements

Use the existing `ai_runs.config` JSONB and row lineage. Sanitization must be an explicit allowlist, applied before persistence even for forged provider errors. Validate status as 400–599, provider code from known xKiro error codes, request ID with a bounded identifier grammar, Retry-After only as a bounded duration, finish reason from known completion reasons, field paths only from frozen Content shape with generalized scene/evidence indexes, and semantic reasons only from known Script validation messages. Missing metadata stays absent, never invented. Persist failure diagnostics only for the current run and attempt; timeout/recovery remain safe. Keep SDK `maxRetries:0`, Job max attempts and all response DTOs unchanged.

## Test Contract — revision 1 before behavior source

Source: user's P0.1 fields; frozen Script error and privacy semantics; existing Run/Job lifecycle; official xKiro rate-limit/error documentation. DB effects are only the current failed Run's `config.diagnostic` plus existing terminal fields; no Script/scene artifact or public Error.details change.

| Case ID | Given / When | Then / DB effects | Test mapping |
|---|---|---|---|
| QSD-001 | Injected Qwen HTTP 429 with known error code, request ID and Retry-After | One request, `AI_PROVIDER_ERROR`, safe typed metadata survives through Backend; no body/message/key leak | `tests/backend-qwen-script-provider.test.ts` |
| QSD-002 | Injected HTTP 503 with forged/secret headers or unknown code | Status retained; unknown/private metadata discarded; generic public error unchanged | Backend test and DB test |
| QSD-003 | Parsed JSON Content missing required field and wrong-typed scene field | `AI_SCHEMA_INVALID`, allowlisted generalized paths and finish_reason only; no values or arbitrary properties | Backend test |
| QSD-004 | Schema-valid but semantic scene order/timing/CTA/evidence failure | `AI_SCRIPT_OUTPUT_INVALID` with allowlisted reason codes; no raw issue path/value | Backend boundary test |
| QSD-005 | One failed Script attempt on isolated PostgreSQL | Same Job/Run/attempt and latency linked to persisted safe diagnostic; no Script/scene row; subsequent attempt retains prior Run diagnostic | `tests/database/control-script.test.ts` |
| QSD-006 | Forged diagnostic/error on a stale or non-Qwen provider | Sanitizer removes unknown/private fields; no cross-attempt write; error status/Job semantics unchanged | Backend and DB tests |

Test order: add Case-ID assertions and run behavioral RED before product changes. Setup failure is UNAVAILABLE, never RED. No live request or child-branch write.

## Stop Conditions

HARD_STOP if this requires a new public field, accepted DB schema change, weakening Script validation, retaining raw response/body/headers, altering Auth, or a paid/live request. Keep safe independent work and request the precise decision.

## Validation Commands

Focused red/green Backend and isolated PostgreSQL tests, relevant Script/AI regressions, typecheck, ai:check, contracts validate/check, boundaries, focused lint, task metadata/baseline scope and diff. Classify unrelated docs failures separately.

## Acceptance Criteria

An injected 429/503/schema/semantic failure has a durable per-attempt AI Run diagnostic linked to its Job, with exactly the safe available fields; secrets and arbitrary data cannot persist. Public Job DTO remains unchanged. Required tests pass; no live Qwen request is consumed. P0.2–P0.4 remain separate.

## Final Report Format

Use every standard field in tasks/README.md plus Test Contract revision, pre-code RED and final Case-ID coverage, DB target/row effects, unavailable cases and smallest next task.

## Active teamwork summary

Owner: QWEN-SCRIPT-DIAGNOSTIC-01 orchestrator. User approved P0.1 on 2026-11-04. Existing QWEN-SCRIPT-SCHEMA-MAP-01 covers only error classification; QWEN-CHILD-P1-01 covers test-only live evidence. Test Contract revision 1 was recorded before product code, and OS-temp `scope/QWEN-SCRIPT-DIAGNOSTIC-01/baseline.json` reopened with zero changes before edits. Original source/test SHA-256 values were captured in the session before implementation. QSD-001–004 were behavioral RED (0/4, all missing diagnostic metadata) before source. QSD-005 first exited1 with UNAVAILABLE_SETUP while Docker Linux engine was stopped, not behavioral RED; after Docker restarted it passed. P0.1 now propagates only allowlisted provider/response/schema/semantic metadata through the Qwen AI and Script Backend boundaries and re-sanitizes before updating the current failed AI Run's existing `config` JSONB. The Run already links its Job ID and stores attempt and latency; diagnostic duplicates those two fields for one-row inspection. QSD-005 proved 429→schema failures on one Job and 503→semantic failures on another, each with separate AI Runs and retained earlier diagnostics; no Script row was published and public Job error details stayed empty. QSD-006 rejected forged paths, codes, identifiers, waits and raw values. Final focused Qwen/Backend14/14, affected Qwen/Gemini37/37, isolated PostgreSQL Script29/29, typecheck, AI smoke, contracts validate/check, boundaries, focused lint, task metadata, baseline-bound scope and task-local diff PASS. `docs:check` exits1 on pre-existing landing-language/TOOL-UI-INSPECT links/lifecycle outside this task. No live Qwen request, Neon/shared-dev mutation, migration, public wire, retry timing, concurrency, prompt or validator change. Historical failed Run output snapshots are absent and were not modified. Status PARTIAL because the repository-wide docs gate remains red and P0.2–P0.4 are separate tasks; P0.1 behavior is isolated-DB verified.
