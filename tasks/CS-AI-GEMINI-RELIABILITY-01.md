---
task_id: CS-AI-GEMINI-RELIABILITY-01
task_type: AI
owner: AI
feature: Offline Gemini Control Script reliability diagnosis and bounded remediation
status: PARTIAL
allowed_paths:
  - tasks/CS-AI-GEMINI-RELIABILITY-01.md
  - ai/README.md
  - docs/report/current-state.md
protected_paths:
  - ai/providers/**
  - ai/prompts/**
  - ai/evaluation/**
  - server/**
  - src/**
  - tests/**
  - contracts/**
  - database/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - AGENTS.md
  - CLAUDE.md
  - tasks/CS-BE-GEMINI-VERIFY-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-AI-GEMINI-PROMPT-01.md
  - tasks/CS-BE-GEMINI-CONFIG-01.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
  - docs/report/current-state.md
  - docs/architecture/app-architecture.md
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - docs/product/control-script-contract.md
  - tasks/CS-BE-GEMINI-VERIFY-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

## Objective

Human authorization: explicit AI-owner task prompt, 2026-10-26. Objective verbatim:

> Tăng xác suất Gemini trả JSON hợp lệ mà KHÔNG nới validator/schema/chính sách output, và báo cáo bằng
> chứng trung thực. Không được tuyên bố "ổn định" từ 1-3 lần chạy; chỉ báo dạng "x/N quan sát".

## Context

Canonical repository, branch feat/control-script-be, initial HEAD a5626f158f5e6e3ba351975ed3a0dd7839c433f0.
The user supplies sufficient scope/acceptance and authorizes task creation before implementation.
Frozen contracts are read-only at that HEAD; record their hashes before product edits.
Reading map: task lifecycle/execution/final report; AI Gemini handoff/verification; current Gemini gates;
historical smoke evidence and Fresh runtime finding; architecture AI ownership/catalog; internal IO;
Control Script Error Codes; actual AI adapter/prompt/tests and read-only BE caller/version assertions.

### Live authorization (verbatim)

```text
6. ỦY QUYỀN LIVE (người dùng điền trước khi chạy)
LIVE_CALLS_AUTHORIZED: 0
(Ví dụ nếu cho phép: "tối đa 3 request, model gemini-3.5-flash-lite, mode prompt, dữ liệu synthetic,
 ngân sách chi phí do tôi tự chịu".)
- Bằng 0: tuyệt đối không chạy --live, không gọi mạng thật, không mở/đọc/in .env hay GEMINI_API_KEY.
- Lớn hơn 0: chỉ dùng dữ liệu synthetic, dừng ngay khi có lỗi (không retry), không vượt số call, ghi lại
  usage token nếu có; chi phí tiền là "unknown" nếu không có bằng chứng độc lập. Runner
  ai/evaluation/control-script-live.ts không có outputMode prompt (xem ai/README); nếu cần mở rộng thì làm
  trong AI paths, còn hành trình qua backend + Testcontainers là INTEGRATION, ngoài task này -> báo lại.
```

Official documentation browsing is required by Phase 1. Revision 1 authorized no provider inference/network
calls or credential reads (LIVE_CALLS_AUTHORIZED=0).

### Live authorization — revision 2 (human chat, 2026-10-26, verbatim)

```text
Cho phép gọi: ví dụ “tối đa 4 request, model gemini-3.5-flash-lite, dữ liệu giả, dừng ngay khi lỗi, không retry”
Cách 1
```

Applied reading: "Cách 1" = ONE schema-mode request (current adapter/schema, JSON MIME, responseJsonSchema,
max8192, zero SDK retries) with the isolated runner's synthetic serum fixture, model gemini-3.5-flash-lite.
The cap of 4 is a ceiling, not a target: the runner's own guard allows at most 3 per chain, stops on the first
error and never retries. No second request is sent unless the human asks again after seeing the result.
The key reaches only the runner child process via Node --env-file; it is never printed, copied or persisted.
Sanitized output goes to OS temp outside the repository. Cost stays "unknown" unless independently evidenced.
Difference from the historical 400: that request ran through the backend with a project context
(~4544 prompt tokens); the runner uses the same adapter, schema, model and mode but a different synthetic input.

## Audit Before Change

Initial dirty path only CLAUDE.md (user-owned), SHA256
FCC0D792A2C24CE2CCEF4C67C60586BBD7B870957C63AC68443BD7D0FD65F8A7. Preserve exact bytes.
Capture baseline tests before source edits. Check original OS TEMP response existence/hash; keep
immutable original evidence outside the repository. Never create .recut-data or worktrees/source copies.

## Scope

Historical revision-1 scope: Phase 0 baseline; Phase 1 exact malformed replay, projected vendor schema, official Gemini/SDK
research and ranked evidence-labelled hypotheses; Phase 2 option table; Phase 3 TDD only for
documented, version-preserving AI changes; Phase 4 was NOT AUTHORIZED then. Current revision-3
authority is the bounded bisect below, with all product code read-only. Report observed x/N only.

## Out of Scope

No validator/schema weakening, repair/sanitization/markdown extraction, retry policy/cost changes,
new outputMode, model change without bounded live comparison, backend retry remapping or cross-owner edits.
No dependency install, DB/shared Neon, new Markdown except this task, staging/commit/push, .env/key access.
All historical CS task files are protected, including those not individually enumerated above.

## Allowed Paths

Revisions 3 and 4 explicitly narrow current mutation authority to the three frontmatter documentation paths.
The earlier eight-path AI scope and its completed code changes are historical; preserve those bytes.

## Protected Paths

Frontmatter HARD_PROTECTED paths and every historical tasks/CS-* record; preserve initial dirty work.
AI21/BE9 provenance strings stay pinned; contracts/generated types remain read-only.

## Implementation Requirements

Keep strict JSON.parse, canonical/schema/semantic validation, SDK zero retries and maxOutputTokens8192.
Audit SDK2.28.0 responseJsonSchema versus responseSchema and official model capabilities.
Do not infer the cause of HTTP400 from generic INVALID_ARGUMENT. Diagnostics may expose only safe,
allowlisted field identifiers, never provider messages/headers/raw details; omit if unsafe.
Changes must fit allowed paths, preserve pinned versions and validation, and have VERIFIED official support.
Use mocked fetch against the real adapter; no network. Add Case IDs without changing old expectations.

## Test Contract

Revision 1, authorized prompt sections 2–9; frozen Control Script Error Codes at initial HEAD.

| Case ID | Given / when | Expected result | Mapping / baseline |
|---|---|---|---|
| GEM-REL-001 | Hash-verified original malformed HTTP200/STOP replay through real SDK/adapter with mock fetch | Reject malformed-output, no repair/retry, trusted diagnostic only | Gemini evaluation; pre-code NOT_RUN |
| GEM-REL-002 | Projected schema through real SDK with mocked transport | JSON Schema is sent unchanged in responseJsonSchema, never responseSchema; canonical validation remains | Gemini evaluation; characterization NOT_RUN |
| GEM-REL-003 | HTTP400 with structured BadRequest.fieldViolations through real adapter | Retain only six exact allowlisted request field identifiers; deduplicate; no retry/classification change | Gemini evaluation; expected RED before diagnostic implementation |
| GEM-REL-004 | Unknown/malformed/secret-bearing field paths, wrong detail type or non400 status | Retain no field identifiers, descriptions, messages, headers or raw details | Gemini evaluation; pre-code NOT_RUN |
| GEM-REL-005 | Same structured400 observed by offline runner | Preserve only allowlisted identifiers in observation/serialized report | Gemini evaluation; expected RED before observer implementation |

Revision 2 (human-informed before the authorized live call): GEM-REL-006 added — proto snake_case spellings of the
same six identifiers (system_instruction, generation_config.response_json_schema/response_mime_type/max_output_tokens)
normalize to the canonical camelCase names; unknown snake_case paths and schema property paths stay dropped.
Reason: Google RPC BadRequest.field is a request-message path (proto spelling is INFERRED, not verified for Gemini), and
a paid call must not discard the one datum it exists to capture. The GEM-REL-004 negative list entry
generation_config.response_json_schema was this task's own revision-1 assertion and is replaced by
generation_config.temperature plus the snake_case schema-property path; no pre-existing test was changed.
RED evidence: focused GEM-REL- run before the fix 5 pass/1 fail (006 missing identifiers); after the fix five-file 81/81.

No business DB effects: stateless adapter. Ownership/jobs/concurrency belong to protected BE scope.
Preserve all existing tests. Characterization may be existing-behavior GREEN; do not fabricate RED.

## Stop Conditions

Classify AUTO_RESOLVE / SELF_EXPAND_WITHIN_TASK / HARD_STOP under tasks/README.md#execution.
HARD_STOP for any pinned-version/cross-owner/frozen-contract/policy/paid-call change. Complete safe
independent work, then record the exact decision with the Blocked Report Format. No automatic retries.

## Validation Commands

```text
node --import tsx --test ai/evaluation/control-script-gemini.test.ts ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts ai/evaluation/creative-angle-real.test.ts tests/backend-control-script-provider.test.ts
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run docs:check
npm.cmd run task:check -- --task CS-AI-GEMINI-RELIABILITY-01 --validate
git diff --check
```

BE9 is verification-only. Governance, if run, has a reported165/167 baseline with two known
LF/CRLF docs-layout failures; never label failed/unrun gates DONE.

## Acceptance Criteria

Regression rejects the captured malformed response; ranked400 hypotheses distinguish VERIFIED,
INFERRED and TODO VERIFY. Preserve validation, versions, scope and CLAUDE bytes. Record options A–F.
No live means final status at most PARTIAL: "độ ổn định chưa được chứng minh".
After related gates pass, update only affected Gemini/current Next work facts in place.

## Final Report Format

Every tasks/README.md#final-report field plus TEST CONTRACT, BASELINE, CASE COVERAGE,
actual exit codes/warnings, unchanged pre-existing dirty path, CURRENT-STATE UPDATED and smallest follow-up.

## Phase 0 baseline and Phase 1 evidence

Five-file command: exit0,75/75 (AI66/66, BE9/9), no skips/TODO. Original response found at
C:/Users/ACER/AppData/Local/Temp/recut-gemini-precommit-20261026/provider-text.txt:
2451 UTF-8 bytes,2244 characters,76 LF, no CR/trailing newline; SHA256 matches
7D825E7AF9BAA40FCCCF832364896918F9FC9C3B68923DC369624169E8813FCD.
Original diagnostic SHA256:1E0D883552E00F3FE1D20DC06FF93A43A1660BC1C56D68CA219F81ED3903979A.
Sandbox TEMP differs from original Windows TEMP; initial sandbox lookup missed it (AUTO_RESOLVE).
No reconstructed response is used. Frozen V1 manifest SHA25644C39500DE49FAC7944F7888C1FE7C3595C726D0AFE7D40E6E36DD3E52E347B5;
MVPv1.2 SHA25659088FF05C2A0DEBE7BA5D9C35AD2313B6497A80DCF3024F6EB38C06DCC5E130.
Scope manifest captured before source changes: scope/CS-AI-GEMINI-RELIABILITY-01/initial.json
(OS-managed evidence). First capture exit1 due to incorrect internal-ai path in new task;
corrected to existing contracts/openapi/internal-ai.json, capture exit0 (AUTO_RESOLVE).

Projected vendor schema printed offline:1936 UTF-8 bytes, acyclic, closed objects, nested scenes/evidence,
optional cameraDirection, enum and numeric/array bounds. Existing keywords are documented subsets;
SDK2.28.0 uses tJsonSchema identity while responseSchema uses tSchema/processJsonSchema.
Current wire uses JSON MIME, responseJsonSchema only, max8192, user contents, no temperature/thinking
override or model-prefill turn. This proves wire construction, not server acceptance.

Official sources checked2026-10-26:
[structured output](https://ai.google.dev/gemini-api/docs/structured-output#limitations),
[generateContent/GenerationConfig](https://ai.google.dev/api/generate-content#v1beta.GenerationConfig),
[model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite),
[model API changes](https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6#api-changes-and-parameter-updates),
[SDK interface](https://googleapis.github.io/js-genai/release_docs/interfaces/types.GenerateContentConfig.html),
[BadRequest FieldViolation](https://docs.cloud.google.com/php/docs/reference/common-protos/latest/Rpc.BadRequest.FieldViolation).
Installed SDK types/converters are the version-specific source; online SDK reference may advance.

### Ranked hypotheses for the historical HTTP400

Rank reflects diagnostic priority, not measured likelihood. No hypothesis is a confirmed cause.

| Rank | Hypothesis | Evidence label / observation | Missing proof |
|---|---|---|---|
| 1 | Constraint compilation complexity from nested scenes/evidence and bounds | INFERRED: Google documents this400 class; actual1936-byte schema contains nested maxItems20/8 and numeric bounds | TODO VERIFY: historical message is generic, no compiler detail or field violations retained |
| 2 | Endpoint/model-specific schema implementation issue | INFERRED: documented support does not prove this account/request combination | TODO VERIFY: minimal constrained request and full schema acceptance on the same endpoint/model |
| 3 | Different schema parameter/wire required | TODO VERIFY: current REST reference has evolving/deprecated formatting fields; SDK2.28.0 explicitly accepts responseJsonSchema | VERIFIED counterevidence: current SDK preserves JSON Schema and sends no responseSchema; no proven mismatch |
| 4 | Unsupported projected keyword | TODO VERIFY for historical serving backend | VERIFIED counterevidence: all actual projected keywords fit the published JSON Schema subset; no unsupported keyword identified |
| 5 | Token cap, sampling or prefilled model turn | TODO VERIFY as historical cause | VERIFIED counterevidence:8192 below model output limit65536; current wire has no sampling override or model-prefill |

VERIFIED: generic400/INVALID_ARGUMENT, one schema observation; no successful schema output.
Prompt mode:1/2 successful historical observations; gemini-3.8-flash:0/2 successes, both503,
no output-quality evidence. Zero new inference requests; monetary cost unknown for historical runs.

## Phase 2 choices and bounded Phase 3 design

| Option | Decision / tradeoff |
|---|---|
| A constrained schema | Preferred investigation path; already configured. No verified root cause justifies changing schema or switching fields. Needs bounded live authority for acceptance proof |
| B prompt/config | Prompt edits require honest new provenance and separate BE9 task: HARD_STOP. Sampling changes have no documented benefit for this model; thinking changes remain an unmeasured experiment |
| C configured model | No code needed; access/quality/actual cost unknown. Requires separately authorized comparison, no change here |
| D adapter re-request | HARD_STOP: changes zero-retry policy and paid per-Job budget; not implemented |
| E retry AI_SCHEMA_INVALID | HARD_STOP: frozen semantics/CONTRACT and BE ownership; not implemented |
| F repair/sanitize | Rejected under current policy; no repair or extraction implemented |

Auto-proceed only with conditional field diagnostics, not generation changes: official BadRequest splits
field identifiers from descriptions; keep only exact matches for model, contents, systemInstruction,
generationConfig.responseJsonSchema, generationConfig.responseMimeType, generationConfig.maxOutputTokens.
Never retain arbitrary nested paths, snake-case aliases, messages/descriptions/raw details; omit absent/unknown
fields and non400 details. Preserve category/retry mapping and all trusted versions. Add observation
propagation for the existing runner without enabling prompt mode/live calls. Historical400 did not retain
fieldViolations; these tests use synthetic errors and cannot recover that discarded information.
This implements the prompt's optional diagnostic allowance, not a new provider-detail disclosure policy.

## Phase 3 TDD evidence

Before production edits, focused GEM-REL-001..005: exit1,3 GREEN/2 behavioral RED.
001 exact malformed replay,002 wire contract and004 privacy exclusions were existing-behavior GREEN;
003 and005 failed deep equality because invalidFields metadata was absent, not setup failure.
Minimal adapter allowlist + observer propagation then full five-file suite: exit0,80/80
(Gemini26 + other AI45 = AI71, BE9), no skips/TODO/cancellations. Old expectations unchanged.
All generation/prompts/schema/versions/retry settings remain unchanged; no claim of improved validity.

## Active teamwork summary

Single AI writer, revision4: prompt-mode measurements only, three documentation paths writable,
all source read-only. Historical schema budget4/4 remains closed; new prompt budget3/3 exhausted.
Serum/sunscreen/moisturizer each200/STOP and VALID; parse/Ajv/semantic/provenance3/3 PASS.
Fresh baseline82/82 and docs/metadata/diff gates PASS. Raw603-file audit permits only three doc
deltas, preserving prior AI/BE work and completed concurrent docs task. Mixed history4/5 is
descriptive only; reliability unproven and content quality PENDING HUMAN REVIEW. No repair/retry.

## Validation and preservation

| Command / check | Actual exit / outcome |
|---|---|
| Five-file node command in Validation Commands, before source edits |0;75/75, AI66+BE9 |
| Focused --test-name-pattern GEM-REL- before implementation |1;3 GREEN/2 meaningful RED (003/005 missing metadata) |
| Five-file node command after implementation |0;80/80, AI71+BE9; no skips/TODO/cancellations |
| npm.cmd run ai:check |0; simulation-only smoke |
| npm.cmd run typecheck |0 |
| npm.cmd run lint |0;0 errors/20 existing react-refresh warnings (canonical FE and ignored historical review copy) |
| npm.cmd run boundaries:check |0 |
| npm.cmd run contracts:validate |0; public/internal-ai |
| npm.cmd run contracts:check |0; no generated drift |
| npm.cmd run docs:check |Initial1 missing Active teamwork summary; corrected in this task, rerun0;66 effective Markdown/budget32, temporary authorized excess34 |
| npm.cmd run task:check -- --task CS-AI-GEMINI-RELIABILITY-01 --validate |0; metadata only |
| Original snapshot --baseline comparison |1/UNAVAILABLE; ENOENT in a different sandbox TEMP. Initial compound shell returned0 from its final hash command; dedicated repeat confirms CLI exit1 |
| Initial HEAD + recorded initial dirty CLAUDE hash path audit |0; six task-local paths, zero violations; unchanged HEAD/index/CLAUDE/frozen manifest hashes/original response hash |
| git diff --check |0; Git warns existing CLAUDE LF will become CRLF when touched; file preserved byte-for-byte |
| Live, root/DB/frontend/governance/build |NOT_RUN; not required for this bounded offline delta.165/167 governance remains historical, not a fresh PASS |

Snapshot search in sandbox package locations and stable Windows TEMP found no original manifest;
it was not regenerated/replaced after edits. Original HEAD and dirty baseline above remain authoritative.
Current-state support replaces only affected Gemini facts/gates/Next work, without promoting live readiness.

## Decision boundary for further generation work

```text
BLOCKER TYPE: HARD_STOP for additional inference requests; generation remedy unproven.
WHY IT IS HARD STOP: LIVE_CALLS_AUTHORIZED=0; no verified failing schema parameter. AI cannot revise pinned provenance or frozen retry policy alone.
EXACT DECISION REQUIRED: If continuing, authorize at most1 synthetic gemini-3.5-flash-lite/schema request, zero retries, stop on error, with explicit human cost acceptance; otherwise keep live disabled.
OPTION A: Separately authorized one-call schema diagnostic using current request/field-only metadata.
OPTION B: Retain this offline checkpoint without further inference or generation changes.
IMPACT OF EACH: A may identify a field or establish one observation, never reliability; B preserves zero inference calls and the unresolved400.
SAFE WORK COMPLETED BEFORE STOP: Original replay regression, documented hypotheses/options, diagnostic TDD, required offline gates and current-state update.
FILES UNCHANGED DUE TO BLOCKER: ai/prompts/control-script-gemini.ts, all generation config/version/validation code, server/**, tests/**, contracts/**.
```

Affected owners: AI for schema diagnostic; BE only if a later prompt/version change is approved;
CONTRACT only if retry semantics are explicitly reconsidered. No follow-up file/task was created.

## Authorized live run — 2026-10-26 (revision 2, Option 1)

One request only, via `node --env-file=.env --import tsx ai/evaluation/control-script-live.ts --live --provider gemini
--model gemini-3.5-flash-lite --cases serum`; shell GEMINI_API_KEY was unset, key never printed. Runner exit1.

| Item | Observed |
|---|---|
| Requests sent / authorized ceiling / SDK retries | 1 / 4 / 0 |
| HTTP outcome | 400 INVALID_ARGUMENT, 2144ms; failure category configuration, retryable=false |
| Allowlisted invalidFields | none retained (response model, usage and content also absent) |
| Validation / quality | NOT_RUN: no model content returned |
| Sanitized report | OS temp scratchpad gemini-live-20261026/report.json, SHA256 F59AA27529F5D6EDCD12E9568F09948D5A360699E79C4721866837B34164B57A |

Evidence labels: VERIFIED — the schema-mode 400 reproduces through the isolated runner with a different synthetic
input (shorter than the historical ~4544-token backend prompt; its exact size was not measured). INFERRED (weak, n=1
each) — the cause lies in static request elements (model, responseJsonSchema, systemInstruction, JSON MIME,
max8192) rather than in input content/length; this lowers the priority of the input-dependent explanations but
does not rank-change any hypothesis above. TODO VERIFY — whether Google returned BadRequest details at all: the raw
body is discarded, so absence of invalidFields cannot separate "no details" from "details outside the allowlist".
Reliability: schema mode 0/2, prompt mode 1/2 historical; no new prompt-mode request. Cost unknown (no usage).
Next bounded step (needs a new human go, 3 of 4 requests remain): a throwaway OS-temp script sending a trivial
schema through responseJsonSchema (separates "field unsupported for this model" from "schema content"), then a
reduced-schema bisect only if that succeeds. No repo edit is needed for that script.

## Final report — 2026-10-26

TASK: CS-AI-GEMINI-RELIABILITY-01
TYPE: AI
STATUS: PARTIAL
SUMMARY: Original captured output remains rejected; five new offline cases and field-name-only400
diagnostics verified. Ranked schema hypotheses and options A–F recorded; no generation change,
no new inference call. Historical prompt success1/2; độ ổn định chưa được chứng minh.
FILES CHANGED: tasks/CS-AI-GEMINI-RELIABILITY-01.md; ai/providers/control-script-gemini.ts;
ai/evaluation/control-script-gemini.test.ts; ai/evaluation/control-script-live.ts; ai/README.md;
docs/report/current-state.md (support). Pre-existing CLAUDE.md is not task-local and its hash is unchanged.
ALLOWED PATH VIOLATIONS: NONE (initial-HEAD/dirty-hash audit; snapshot replay unavailable).
PROTECTED PATH MODIFICATIONS: NONE task-local.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: This task, revision1, GEM-REL-001..005; frozen references/hashes above.
BASELINE:75/75 exit0 before source edits; diagnostic003/005 behavioral RED before code.
CASE COVERAGE:001..005 PASS;003/005 RED→GREEN;001/002/004 existing-behavior GREEN.
VALIDATION: Required node/static/docs/metadata/diff commands exit0 after task-heading repair;
80/80 final suite. Warnings and unavailable snapshot comparison are recorded above. Live NOT_RUN.
BLOCKERS: No live authority;400 cause and generation improvement unproven; ephemeral original scope snapshot unavailable.
FOLLOW-UP TASKS: Propose CS-AI-GEMINI-SCHEMA-DIAG-01, one synthetic schema request only after fresh explicit budget authorization; no inference from one sample to reliability.
CURRENT-STATE UPDATED: YES, Gemini facts/gates and Next work only.

### Final report addendum — revision 2 (live authorization)

STATUS: PARTIAL — reliability not proven. Supersedes the revision-1 "live 0" statements above.
SUMMARY: Snake_case allowlist fix (GEM-REL-006, RED→GREEN) then one human-authorized schema-mode request:
HTTP400 INVALID_ARGUMENT again, no allowlisted field, so the offending parameter is still unknown.
FILES CHANGED (task-local): ai/providers/control-script-gemini.ts, ai/evaluation/control-script-gemini.test.ts,
ai/README.md, docs/report/current-state.md, this task. CLAUDE.md remains the pre-existing dirty path.
VALIDATION: five-file command exit0, 81/81 (AI72+BE9), no skips/TODO; ai:check, typecheck, lint (0 errors/20
existing warnings), boundaries, contracts validate/check, docs (66/32, authorized excess34), task metadata and
git diff --check all exit0. Governance, DB, frontend and build NOT_RUN.
TEST CONTRACT / BASELINE / CASE COVERAGE: revision 2; GEM-REL-001..006 PASS; baseline for 006 was 5 pass/1 fail before the fix.
LIVE: 1 of 4 authorized requests used, zero retries, key never printed; sanitized report SHA256
F59AA27529F5D6EDCD12E9568F09948D5A360699E79C4721866837B34164B57A in OS temp. Monetary cost unknown.
BLOCKERS: no further request without a new human go; nothing proves schema mode or prompt mode is stable.
FOLLOW-UP TASKS: trivial-schema bisect via a throwaway OS-temp script (3 requests remain); prompt-mode
hardening needs a paired BE task (pinned versions); retry of AI_SCHEMA_INVALID needs CONTRACT.
CURRENT-STATE UPDATED: YES.

## Bisect — revision 3

### Live authorization (human prompt, 2026-10-26, verbatim)

```text
2. ỦY QUYỀN LIVE — REVISION 3 (có hiệu lực khi tôi gửi prompt này; chép NGUYÊN VĂN mục này vào task)
- Tổng ngân sách của task: tối đa 4 request; ĐÃ DÙNG 1 -> còn tối đa 3 request.
- Model chỉ gemini-3.5-flash-lite; dữ liệu hoàn toàn synthetic; KHÔNG retry cùng một request.
- Điểm MỚI so với revision 2: được phép tiếp tục sang request kế tiếp sau HTTP 400 INVALID_ARGUMENT, CHỈ khi cây quyết
  định ở mục 4 yêu cầu. Mọi lỗi khác (401/403/404/408/429/5xx, timeout, lỗi mạng) -> DỪNG NGAY, không thử lại.
- Không dùng request còn thừa "cho chắc". Dừng ngay khi cây quyết định cho kết luận.
- Chi phí tiền là "unknown" nếu không có bằng chứng độc lập; ghi usageMetadata token nếu có.
```

This explicit human revision supersedes the historical zero-call/stop-on-any-error gates only for
the prescribed bisect. It authorizes temporary-script message/detail-type/field diagnostics, never
raw body/header/key logging. Current repo mutations: this task, ai/README.md, current-state only.
No new task/Markdown, product code, dependencies, DB, staging/commit/push or new outputMode.

### Baseline and procedure

Branch feat/control-script-be, HEAD a5626f158f5e6e3ba351975ed3a0dd7839c433f0. Shell key presence=False
(boolean check only). Seven pre-existing dirty paths: CLAUDE.md; ai/README.md;
ai/evaluation/control-script-gemini.test.ts; ai/evaluation/control-script-live.ts;
ai/providers/control-script-gemini.ts; docs/report/current-state.md; this untracked task file.
Source hashes before revision 3: provider34756D536DEDB29F38B6B0951F01AB91B442B6F2622A9BA202864230F438F44E;
Gemini testCF78DB1BA8566672A6ECC7AB7B21EF049A273B53161B2D48CF920FF2A181FB11;
runner89D3B1C6E1A83842D506B75971223A862540C12B1710EFC401C35DA749DB31BC;
prompt277205229B80C27E253D788E57A8F51B1430DEBCC68FDD84635537BA92D48091.
CLAUDE hash remains FCC0D792A2C24CE2CCEF4C67C60586BBD7B870957C63AC68443BD7D0FD65F8A7.

Plan: export compact full/trivial/reduced schemas offline; verify SDK2.28.0 and mock-capture each
request before live. Counter starts used_before=1/used=1/limit=4, persists a reservation before
dispatch, blocks repeated variants and enforces the decision tree. Each process sends one variant;
record its sanitized result/hash here before selecting another. Use explicit Windows OS TEMP,
because per-command sandbox TEMP did not persist the earlier snapshot. Child Node loads .env
through --env-file only; parent never reads key contents. All calls use the adapter's exact client
settings, official POST guard, JSON MIME and max256; V3-prod alone adds the existing schema prompt
and synthetic serum context. HTTP acceptance is not canonical output validation.

SDK construction: responseJsonSchema passes a cloned lowercase JSON Schema unchanged. responseSchema
receives the same clone (no $schema); SDK2.28.0 tSchema/processJsonSchema recursively uppercases
types and omits additionalProperties. Mock wire evidence will preserve the resulting schema/hash;
this conversion means a responseSchema comparison also changes the schema representation.

Decision tree: V1 JSON/trivial ->200:V2a JSON/full ->400 INVALID_ARGUMENT:V3-reduced,
or200:V3-prod. V1 ->400 INVALID_ARGUMENT:V2b OpenAPI/trivial ->200:V3-swap OpenAPI/full;
V2b ->400 INVALID_ARGUMENT:STOP. Any other error:STOP. At most3 new requests.

| Variant | Schema field | HTTP / errorStatus | Detail types / fields | Latency / tokens | Evidence |
|---|---|---|---|---|---|
| V1 | responseJsonSchema, trivial |200 /none; STOP |none /none |3067ms; input9/output9/total18 |result-V1.json;418BE1D53F654C9CC568421E2B98E650FC51934005595C4AEC898206EA7F4B91 |
| V2a | responseJsonSchema, full |400 /INVALID_ARGUMENT |none /none |1802ms; usage absent |result-V2a.json;A54D9ED9B2AF04321F57817B3AA514FF307DB4A933A9F2EB1D6CCA5CEA779347 |
| V3-reduced | responseJsonSchema, reduced |200 /none; STOP |none /none |1431ms; input9/output155/total164 |result-V3-reduced.json;BB68C770C81A8B6B056C3D13EBDAE054B2BD922101CEAD9C11C4F733D79FF20A |

Budget before bisect: used1/4, remaining3. Fix design and final evidence labels pending observations;
no implementation is authorized in this revision. Earlier final reports remain historical.

Offline setup PASS (exit0, zero network): six variants passed the actual SDK/mock-fetch wire guard;
counter remains1/4. Trivial JSON wire103 bytes; SDK responseSchema wire74 bytes, OBJECT and no
additionalProperties. Full responseSchema wire1820 bytes (JSON source1936). All use the same harmless
Vietnamese user text, except the declared V3-prod synthetic serum context. No key was loaded offline.
Evidence root: C:/Users/ACER/AppData/Local/Temp/recut-gemini-bisect-20261026/.

| Initial immutable evidence | Bytes / SHA256 |
|---|---|
| schema-full.json |1936 /71EACDD9FA88C33D546EA8ECD7CFFF41C5FFDA35224F6DC48086474FCA355196 |
| schema-trivial.json |103 /D0FC6E2FF3936A66EF76E21127FBF7D0640790F3A5F3DDD2B679CC6765B1CD9F |
| schema-reduced.json |1805 /E0F968B97DF85258622D8F6E591867E451A52C30E96844E38433BEF663CF3AAE |
| schema-mode-prompt.txt |2787 /093DE493410BA32C606A97C192E6CFD8108A458DBF9730D8E88EAEFB682C3D02 |
| contents-serum.json |2203 /3139DC6CD69CC8D81B588B0DA965FD5D28106A757D1AF899F7E11AEAFED3BC5A |
| baseline-revision3.json |600 tracked/untracked hashes (excluding .env paths), after authority record /B00CCA0E95F0315DBE2B6199D0D529FFF3C6A045B8A56D8DBC8023DD19C9FF18 |

Before V1: authorized and selected; live counter/history empty, no previous bisect inference sent.

V1 recorded before V2a: VERIFIED — the JSON Schema field is accepted for this trivial schema/request;
not a general compatibility or stability claim. Exit0, one request, no retry. Total used2/4,
remaining2. The prescribed next variant is V2a (same text/config, full1936-byte JSON Schema).

V2a recorded before V3-reduced: VERIFIED — full schema request is rejected while the trivial schema
request was accepted with the same user text/config. Google message: "Request contains an invalid argument."
No google.rpc details/fields or usage reported. Exit1 is the observed HTTP400, not a local setup failure.
INFERRED — schema content/constraints, rather than unconditional responseJsonSchema support, explains
this pair; the exact rejected keyword is still unknown. Total used3/4, remaining1.
Next and final authorized variant: V3-reduced, removing only minimum/maximum/minItems/maxItems.

V3-reduced recorded: exit0, one request, no retry. Total used4/4 (revision2:1 + revision3:3),
remaining0. Counter nextVariant=null/stopped=true. Tree is complete; do not send unused branches.
V2b/V3-swap/V3-prod were mocked offline only and NOT_RUN live.

### Conclusions

- VERIFIED: V1 trivial JSON Schema accepted1/1; V2a full JSON Schema accepted0/1;
  V3-reduced accepted1/1. Same endpoint/model, text, JSON MIME/max256, no system instruction.
  Full-schema request observations including the two prior runs: accepted0/3, all400; contexts/token
  limits differ across historical runs. These are request-acceptance observations, not valid Script counts.
- VERIFIED: the temporary reduced schema differs only by removing minimum/maximum/minItems/maxItems.
  All three bisect responses have no google.rpc detail types or BadRequest fields. Usage absent for400;
  two200 reports total18+164=182 reported tokens. Cost unknown; no zero-charge inference for the400.
- INFERRED: this bound/array-size constraint group, or its interaction with nesting/other schema features,
  triggers the full-schema rejection in the tested request. Hypothesis1 is now the leading explanation.
  Unconditional lack of responseJsonSchema support is contradicted by V1/V3-reduced in this configuration.
- TODO VERIFY: individual keyword/value or compiler-state threshold; generality across inputs/models;
  canonical/semantic/quality acceptance with production context. No responseSchema comparison was needed.
  HTTP200/STOP was recorded without persisting model text or running canonical content validation.
- Reliability remains unproven. Prompt mode's historical1/2 valid result observations are unchanged.

### Fix design (PROPOSED, not implemented)

Candidate: remove only the four bound/array-size keywords from the private Gemini vendor projection,
leaving canonical foundation schemas, Ajv, semantic timing/CTA/evidence and no-repair/zero-retry
acceptance unchanged. The offline audit identifies ten removed keyword occurrences. This relaxes
only constrained-decoder hints, not accepted canonical outputs; explicit human approval of that
vendor-projection change is still required under the original no-schema-weakening boundary.
No proof yet identifies a smaller individual-keyword removal; additional isolation is optional future work.

Expected AI files: ai/providers/control-script-gemini.ts (projection and honest schema config version),
ai/evaluation/control-script-gemini.test.ts (meaningful pre-code RED and retained canonical bound rejection),
ai/README.md. Preserve both prompt texts and their versions; no new mode/default/model or retry.
Recommended schema configurationVersion: control-script-gemini-generate-content-v1 -> v2, because
the vendor request changes. Read-only caller audit found a FOURTH pin beyond the prompt's three:
tests/backend-control-script-provider.test.ts line133 pins that schema configurationVersion too;
AI evaluation line264 does likewise. Thus all three originally listed prompt/prompt-mode strings
can remain unchanged, but an honest config bump requires paired BE approval/task for its expectation.
AI must not silently preserve a stale config version or edit BE9 from this diagnostic task.
Frozen contracts/BE runtime need no proposed behavior change; the existing invalid-output final policy stays.

Owner decisions: human approval of the exact vendor projection/config-version plan, AI implementation
authority, and BE ownership for the one config-version expectation. Suggested follow-up live ceiling:
2 additional synthetic requests (serum then a distinct fixture), through the real AI adapter/canonical
wrapper with the approved production token cap; stop on error, no retry. Both would measure only x/2
observations, never reliability. They need a new budget; none remain in this task. No fix implemented.

### Final evidence inventory and validation

All relative names below are under the evidence root stated above. Exact schema/context/baseline
hashes are in Initial immutable evidence; result hashes are in the request table. Remaining files:

| File | SHA256 |
|---|---|
| bisect.mjs |371CC099532488FCFC4798A1DBFC3819CC7106D25FD73044754D9A08633E6818 |
| counter.json (final4/4, stopped) |63C69A7B837BCAD54525AEBE7BEC9708AD31FD7A9F0EB7A6A3A53C2945D47F37 |
| schemas-manifest.json |474792867B97DA6EEBD85BAFA1033F1C8DF7DB10A1E2A83DE2DAAC72D2870F7C |
| audit-before-doc-update.json |C32A5EF4535E3D476342C82F00001CE02874362808A0840D199E9AFA4DD7FC40 |
| preservation-revision3.json |7002CAD92DFB3FA60021B5DA6F85965262A65790DDA6479999DDB2A5D9AB423C |
| wire-V1.json |0F5D22592E878F0EF8F6D0BD592AB957CF1AE077A7A538D16930C7E7719F956C |
| wire-V2a.json |0FEEA43387758D32239EB38B761D0A521FDF51BA1DEDD995FA02E0A3A40D52A4 |
| wire-V2b.json (offline only) |29310A5333BBE713E65CC4ED71CAB39706C796EB9E918BEFD5617FF12B2064B6 |
| wire-V3-prod.json (offline only) |AEE2CD8EC29A8AFD2E25DB2832D7D9C25F56948991D7DA02AE28BD56045B76D8 |
| wire-V3-reduced.json |BB97181BABEF787E4564B5C39A19D1031A3E41E10147D23F21B0CE96E302A523 |
| wire-V3-swap.json (offline only) |582823DBEB1F5EE335D7F2EA83016531AF41923BA17428054A4B6A5DDFF20D41 |
| evidence-manifest-final.json (20 files, excludes itself) |42A08EA6B576F7C92D48B93C28919632223E274EA4FB0B3FCE630C1F3F0AE973 |

Validation: offline setup/six SDK wire checks exit0, no network/key; live V1 exit0, V2a exit1
(authorized400), V3-reduced exit0. docs:check, task:check --validate and git diff --check exit0.
Docs warning:66 effective Markdown/budget32, temporary authorized excess34. Git warns about
LF→CRLF for existing CLAUDE/current-state working copies; CLAUDE bytes remain unchanged.
Raw hash audit exit0:600 baseline entries checked, only three authorized docs differ; no unexpected
new Git paths, HEAD unchanged, index empty. Prior dirty provider/test/runner bytes preserved exactly.
No revision-3 source edit occurred, so no source rollback was necessary. Other suites were not rerun
for this docs/temporary-probe revision; revision2's81/81 remains historical evidence.

### Final report addendum — revision 3

TASK: CS-AI-GEMINI-RELIABILITY-01
TYPE: AI
STATUS: PARTIAL
SUMMARY: Bounded bisect complete: JSON Schema trivial200, full400, reduced-bounds200.
Bound/array-size group or its interactions implicated; exact keyword/compiler threshold unknown.
All4/4 task requests consumed (3 this revision), no retries, cost unknown. No implementation;
request acceptance is not canonical Script proof; độ ổn định chưa được chứng minh.
FILES CHANGED (revision3 only): tasks/CS-AI-GEMINI-RELIABILITY-01.md; ai/README.md;
docs/report/current-state.md. Preserved initial dirty CLAUDE.md, ai/providers/control-script-gemini.ts,
ai/evaluation/control-script-gemini.test.ts and ai/evaluation/control-script-live.ts; no source delta.
ALLOWED PATH VIOLATIONS: NONE (raw baseline audit, revision3 docs-only scope).
PROTECTED PATH MODIFICATIONS: NONE revision3.
CONTRACT MODIFICATIONS: NONE; reduced vendor schema exists only in OS TEMP.
OUT-OF-SCOPE CHANGES: NONE.
TEST CONTRACT: N/A new product tests; no code change. Diagnostic protocol is the authorized revision3 tree.
BASELINE:600 raw hashes (excluding env paths), seven pre-existing dirty paths, recorded HEAD and SDK2.28.0;
budget used1/4 before probes. Earlier implementation81/81 not rerun here.
CASE COVERAGE: N/A new product behavior; six offline SDK/mock wire checks PASS; live V1/V2a/V3-reduced
covered once each. V2b/V3-swap/V3-prod NOT_RUN by tree; canonical output validation NOT_RUN.
VALIDATION: Required docs/task metadata/diff checks and preservation audit exit0; live exits0/1/0,
with400 an allowed diagnostic observation. Warnings and all evidence hashes above.
BLOCKERS: Budget exhausted; individual keyword unresolved; no authority to implement the proposed
vendor/config-version change or modify BE9. No runtime/Script quality/stability promotion.
FOLLOW-UP TASKS: Review the Fix design, then authorize paired AI implementation/BE config-version
expectation and at most2 new synthetic canonical-generation calls if proceeding; do not implement now.
CURRENT-STATE UPDATED: YES, Gemini facts/gates/Next work in place.

## Prompt-mode measurement — revision 4

### Live authorization (human prompt, 2026-10-26, verbatim)

```text
2. ỦY QUYỀN LIVE — REVISION 4 (có hiệu lực khi tôi gửi prompt này; chép NGUYÊN VĂN mục này vào task)
- Ngân sách MỚI: tối đa 3 request, mỗi fixture đúng 1 lần (serum, sunscreen, moisturizer), model gemini-3.5-flash-lite,
  outputMode prompt, dữ liệu hoàn toàn synthetic, KHÔNG retry cùng một request.
- Kết quả "output không hợp lệ" (malformed-output, invalid-output, incomplete-output, safety-blocked) là KẾT QUẢ ĐO, không
  phải lỗi dừng: ghi lại rồi chạy tiếp fixture kế tiếp.
- Mọi lỗi HTTP không 2xx (400/401/403/404/408/429/5xx), timeout, lỗi mạng hoặc lỗi cấu hình -> DỪNG NGAY, không gửi các
  fixture còn lại, không thử lại.
- Không dùng thêm request "cho chắc". Chi phí tiền là "unknown" nếu không có bằng chứng độc lập; ghi usageMetadata nếu có.
```

This is a new3-request ceiling, independent of the exhausted4/4 schema budget. No code, prompts,
versions, fixtures, model, outputMode contract, validators or retry behavior may change. The script
explicitly selects the existing prompt mode; no DB/backend/Testcontainers/governance/frontend/build.
Only this task, ai/README.md and current-state are writable; all previous dirty work is preserved.

### Baseline and protocol

Branch feat/control-script-be, HEAD a5626f158f5e6e3ba351975ed3a0dd7839c433f0. Shell key present=False
(presence only). Evidence root: C:/Users/ACER/AppData/Local/Temp/recut-gemini-prompt-mode-20261026/.
Initial baseline captured every dirty/untracked path plus602 non-env raw hashes before repo edits:
baseline-revision4.json SHA2562B54AF8D76945A44D059F88936C1102B25DDBC72A190D5D9F9B0AF6A560CCE76.
During read-only preparation, CS-INT-GEMINI-DOCS-01 completed concurrently: its task changed from
ACTIVE to final report and .env.example became dirty. Its README/default sentences were already
present in the initial baseline; no revision4 repo edit preceded these observations. Original manifest
is immutable. Additional baseline-prework-stable.json includes603 raw hashes and12 dirty/untracked
paths, including the non-secret .env.example template, SHA256
04C535AC469DD7902EE19C9AE1DDEA27572E36C56A234EA238E0183E106BC97C.
It records parent hash and the exact concurrent delta; it does not erase the first baseline.
Actual .env contents/key were never inspected. Preserve the completed docs task/template unchanged.

Offline five-file baseline command from Validation Commands: exit0,82/82 (AI72+BE10), no
failures/cancellations/skips/TODO; baseline-tests.log saved outside repo. No product tests are added.

Plan: one temporary script imports the actual provider/capability/fixtures/reviewSignals; mock-fetch
each fixture first to save exact wire body/hash and validate JSON MIME/max8192/no vendor schema/
BEGIN_EXAMPLE_JSON/trusted prompt/config versions. Live counter reserves before dispatch, enforces
serum->sunscreen->moisturizer, one request each, and requires prior result SHA recorded in this task.
Raw synthetic model text from2xx responses is stored verbatim outside repo; never accept a repaired
result. Separate parse/Ajv/semantic outcomes and automatic reviewSignals from human content review.
Only malformed-output analysis may test deleting exactly one offending character offline; it never
feeds back into generateControlScript or changes the original classification/raw bytes.

| Fixture | HTTP | finishReason | Latency | Token usage | Classification / parse / Ajv / semantics | Result / raw SHA256 |
|---|---|---|---|---|---|---|
| serum |200 |STOP |5873ms total /5831ms HTTP |input3821/output667/total4488 |VALID /PASS /PASS /PASS |result8F0187DAF0C4D467F9D6E561182A5A75E5D3D636193995F87ABA7B02815C214C; rawD385EA4937D7348499C7FFACEF8DF084B1CE5FF156B0BA6B354051B5E50A37D6 |
| sunscreen |200 |STOP |9602ms total /9550ms HTTP |input3823/output680/total4503 |VALID /PASS /PASS /PASS |result3DB8910F3CD40EC857F5B28BAC22FE2D0A0C744D6927206775C67AE00D20B9C3; raw433048BAFA2DA8CF84B35F0950EA099B2047444890F18DABB1C4833E4855D066 |
| moisturizer |200 |STOP |8502ms total /8440ms HTTP |input3843/output725/total4568 |VALID /PASS /PASS /PASS |result8899C1AED92B4271188FFE4BF2B8E5F619E5316E271DDB5B5941C532D608F557; rawC79ABBF9B189A576ECE91F5208751142B2AA2AA60A20EFB9D855E053A96EC44F |

Budget before measurement0/3. Aggregate x/3 and labelled historical pooling pending observations.
Content quality: PENDING HUMAN REVIEW; no ad copy published or human-quality claim.

Offline script setup and three real-adapter/mock-fetch checks: exit0, all VALID in MOCK mode,
zero network/key access, counter0/3. Exact SDK wire bodies are saved before live:

| Wire evidence file | UTF-8 bytes / SHA256 |
|---|---|
| wire-serum.json |15543 /970CA8DF20A5B1B7C3A70E78253A4648A1F6EBFE5B60F4DFCE048FE76B6CCDBC |
| wire-sunscreen.json |15602 /9896D619FA6342AF77485A4EF31412B8D0BA3613D9185E5D811AA06966187655 |
| wire-moisturizer.json |15680 /AA551D01B0E331FB74A28587D63B41B320803BD9251AB2AA0DB78980AED9FF45 |

All three assert JSON MIME/max8192, absence of BOTH vendor schema fields, BEGIN_EXAMPLE_JSON,
and descriptor control-script-openai-v1+gemini-prompt-json-v1 / control-script-gemini-prompt-json-v1.
The live guard compares exact body SHA with the offline capture and raw603-file preservation
baseline before dispatch. No prompt/schema/fixture/model change between fixture runs.

Serum recorded before sunscreen: one live request, exit0, no retry. Result result-serum.json and
verbatim raw-serum.txt hashes above. review-signals-serum.json SHA256
81B53886BD255E2E0BDA588C3791424AE939AE00F4CAE15FAF6AB8B1EE288899 is separate automatic
heuristics, never a validity/stability criterion or human quality review. Used1/3, remaining2.

Sunscreen recorded before moisturizer: one live request, exit0, no retry. Result result-sunscreen.json
and verbatim raw-sunscreen.txt hashes above. review-signals-sunscreen.json SHA256
4F253CD65A889B89DC67458F53A54043FA5947A7C864F4F967452DD1CAD3E018 remains separate automatic
heuristics with PENDING HUMAN REVIEW. Used2/3, remaining1; proceed to final authorized fixture.

Moisturizer recorded: one live request, exit0, no retry. Result result-moisturizer.json and verbatim
raw-moisturizer.txt hashes above. review-signals-moisturizer.json SHA256
7564CBAE701DBEF7D9FA355A6285F404719D840FDE0D696B2C4D7CBAE63405E0 is separate automatic
heuristics with PENDING HUMAN REVIEW. Used3/3, remaining0; counter stopped=true/nextFixture=null.
No further live request is authorized or needed by this measurement.

### Measurement summary and limits

VERIFIED current cohort:3/3 VALID through the real prompt-mode adapter + generateControlScript,
parse3/3 PASS, Content/Result Ajv3/3 PASS, semantic/timing/CTA/evidence/provenance3/3 PASS.
MALFORMED/INVALID/INCOMPLETE/SAFETY/HTTP_ERROR:0 each. Malformed parse diagnostics and offline
single-character deletion analysis: N/A, never invoked. No output was repaired or substituted.

Historical backend cohort:1/2 usable (Phase C valid15s/3-scene Script; VERIFY-01 malformed JSON).
DESCRIPTIVE MIXED HISTORY: (1+3)/(2+3)=4/5 usable observations. This pools DIFFERENT execution paths
and inputs: backend project context (~4544 prompt tokens) versus AI adapter synthetic runner fixtures
(3821/3823/3843 input tokens); only the earlier backend success includes DB/read/confirm proof.
It is not a homogeneous experiment, BE E2E proof, or an estimate establishing reliability.

Three observations cannot prove stability. Even zero failures in3 independent Bernoulli trials
with a common failure probability leaves a one-sided95% upper failure bound
1 - 0.05^(1/3) = 0.63159685 (about63%). The fixtures differ, so that common-rate assumption is
only illustrative and does not establish a production bound. Độ ổn định chưa được chứng minh.
Automatic reviewSignals are stored separately; content quality is PENDING HUMAN REVIEW.
Disclosed on review: the serum output's selectedAngleEvidencePresent signal is false (its evidence cites only product-profile and
creative-setup; sunscreen and moisturizer cite creative-angle). The runner's standard heuristic would mark serum FAIL; canonical
and semantic validation do not require angle evidence, so the 3/3 VALID count above is unchanged. No
human creative/clinical/claim-safety evaluation or advertisement publication occurred.

Fix design for this new cohort: N/A — no new failure pattern observed, no prompt/schema/version
change justified or implemented. Historical malformed-output and optional schema fix designs remain
separate follow-up choices under new authority. Smallest follow-up: human review of the3 synthetic
outputs; a larger measurement needs a new explicit request budget and controlled sampling design.

### Final evidence inventory — revision 4

Every filename below resolves under the explicit Windows evidence root above. Raw outputs are
synthetic and unmodified, not reviewed/published advertisements. The manifest covers26 files;
its own hash is recorded separately. All hashes were rechecked before handoff.

| Evidence file | Bytes / SHA256 |
|---|---|
| baseline-prework-stable.json |67940 /04C535AC469DD7902EE19C9AE1DDEA27572E36C56A234EA238E0183E106BC97C |
| baseline-revision4.json |67250 /2B54AF8D76945A44D059F88936C1102B25DDBC72A190D5D9F9B0AF6A560CCE76 |
| baseline-tests.log |21873 /E5FD529375AB3C5D1B0995A91ABCE454A89955688FD06445D979147DE5EB07B2 |
| counter.json |1087 /76C2A73909F072E93F5BEF068A537F70FBB08B6082657EDA7FE6DBAFDF1CA862 |
| input-moisturizer.json |2326 /D972BDF51C7A9D763BA58D2936C9B64A86AD66532368852F7E77840DA765472D |
| input-serum.json |2203 /3139DC6CD69CC8D81B588B0DA965FD5D28106A757D1AF899F7E11AEAFED3BC5A |
| input-sunscreen.json |2262 /3090280555F48535754013E7BB70F6C4A32882A9C845091F2C63A9C157B9712F |
| measurement-summary.json |983 /AFFE6954D5E58D0FD431D07E56E080D45E26D3C4AA05D9E44021CFBEC47EB8E3 |
| offline-moisturizer.json |985 /5882F4956B20A8BA2A9EF5B7655591FB578F5321F7EFCCE428741F6CEC2CB99E |
| offline-serum.json |979 /771341E4193C21C1A2774762AD1D9E7E8D49A4CEF22520E1B766E13E1EA6E69F |
| offline-sunscreen.json |984 /04C0AF0D8B4B5D03FEFD4775464C42334E125D1CFBE065D5D745CD61724ED2A0 |
| preservation-revision4.json |991 /B2AEAD0DE1E965E13B5A3D7669804C719109BDBDF55E2773726F662377CC1AB2 |
| prompt-mode.mjs |14073 /E16894D09BD96AAD3A17FB85BE046725AF8EBD76FB5FA9C8C4F74890FDEEC7BB |
| raw-moisturizer.txt |2606 /C79ABBF9B189A576ECE91F5208751142B2AA2AA60A20EFB9D855E053A96EC44F |
| raw-serum.txt |2301 /D385EA4937D7348499C7FFACEF8DF084B1CE5FF156B0BA6B354051B5E50A37D6 |
| raw-sunscreen.txt |2479 /433048BAFA2DA8CF84B35F0950EA099B2047444890F18DABB1C4833E4855D066 |
| result-moisturizer.json |1327 /8899C1AED92B4271188FFE4BF2B8E5F619E5316E271DDB5B5941C532D608F557 |
| result-serum.json |1309 /8F0187DAF0C4D467F9D6E561182A5A75E5D3D636193995F87ABA7B02815C214C |
| result-sunscreen.json |1321 /3DB8910F3CD40EC857F5B28BAC22FE2D0A0C744D6927206775C67AE00D20B9C3 |
| review-signals-moisturizer.json |486 /7564CBAE701DBEF7D9FA355A6285F404719D840FDE0D696B2C4D7CBAE63405E0 |
| review-signals-serum.json |496 /81B53886BD255E2E0BDA588C3791424AE939AE00F4CAE15FAF6AB8B1EE288899 |
| review-signals-sunscreen.json |499 /4F253CD65A889B89DC67458F53A54043FA5947A7C864F4F967452DD1CAD3E018 |
| source-bindings.json |868 /22E0B8BD8A5F1FEEB47A0A8D95734AE2A49313FF2196BD83D8B9472BAE2201BE |
| wire-moisturizer.json |15680 /AA551D01B0E331FB74A28587D63B41B320803BD9251AB2AA0DB78980AED9FF45 |
| wire-serum.json |15543 /970CA8DF20A5B1B7C3A70E78253A4648A1F6EBFE5B60F4DFCE048FE76B6CCDBC |
| wire-sunscreen.json |15602 /9896D619FA6342AF77485A4EF31412B8D0BA3613D9185E5D811AA06966187655 |
| evidence-manifest-final.json |SHA256 E96ADF7A88320205EFA63A39BFD7C5867EA0EFEFAC6D622EC038537870C7FAEC |

### Revision 4 verification and final report

Required gates: offline baseline82/82 exit0; three mock-wire runs exit0; live runs exit0/0/0;
docs:check, task:check --validate and git diff --check exit0. Docs warning68 effective Markdown
versus budget32, temporary authorized excess36. Git warns existing CLAUDE/current-state LF will
be replaced by CRLF on future Git touches; CLAUDE bytes did not change.
Raw preservation audit exit0:603 baseline files, only this task/AI README/current-state changed,
no new unexpected Git paths, unchanged HEAD and empty index. The original pre-concurrency
manifest remains intact; the additional prework manifest records CS-INT completion before our
first repo edit. The non-secret .env.example template and other task files are byte-preserved
against that prework checkpoint; actual .env/key never inspected.
Default documentation was already aligned by the completed concurrent CS-INT task before this
revision's repo edits: backend prompt, adapter schema, schema opt-in/full projection400. Those
corrections are preserved; this revision adds measured outcomes and updates the stale latest-
response wording. No .env.example mutation by revision4. No code rollback was needed.

TASK: CS-AI-GEMINI-RELIABILITY-01
TYPE: AI
STATUS: PARTIAL
SUMMARY:3/3 VALID in prompt mode via AI adapter/canonical wrapper, one synthetic fixture each;
parse/Ajv/semantic/provenance all PASS. Mixed historical observations4/5 across different paths/
inputs, not a reliability proof;3/3 new budget used, no retry,13559 reported tokens, cost unknown.
Content quality PENDING HUMAN REVIEW; no new failure pattern or implementation.
FILES CHANGED (revision4 only): tasks/CS-AI-GEMINI-RELIABILITY-01.md; ai/README.md;
docs/report/current-state.md. Pre-existing dirty outside these three, preserved: .env.example;
CLAUDE.md; ai/evaluation/control-script-gemini.test.ts; ai/evaluation/control-script-live.ts;
ai/providers/control-script-gemini.ts; server/src/app/composition/backend.ts;
tests/backend-control-script-provider.test.ts; tasks/CS-BE-GEMINI-DEFAULT-MODE-01.md;
tasks/CS-INT-GEMINI-DOCS-01.md. Source versions/fixtures/validators unchanged.
ALLOWED PATH VIOLATIONS: NONE revision4; earlier concurrent docs delta separately retained in
the immutable initial/prework manifests, never attributed to this measurement.
PROTECTED PATH MODIFICATIONS: NONE revision4.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE revision4.
TEST CONTRACT: N/A new product behavior/tests; authorized measurement protocol above.
BASELINE: Fresh82/82 before live,603 raw file hashes before repo edits, including prior dirty BE/AI
and completed docs work; initial602-file manifest retained with explicit concurrent delta.
CASE COVERAGE: N/A new code;3 mock-wire checks and live serum/sunscreen/moisturizer once each;
all3 VALID with parse/Ajv/semantic PASS. MALFORMED diagnostic/deletion experiment N/A, never run.
VALIDATION: Required baseline/docs/metadata/diff/preservation checks exit0; live0/0/0; evidence
hashes verified. Governance/DB/frontend/build were NOT_RUN by this revision as explicitly required.
BLOCKERS: New live budget exhausted;3 samples cannot establish stability; human content review pending.
FOLLOW-UP TASKS: Human review of3 synthetic outputs first; larger controlled sampling only under
new explicit budget. No new fix design from this all-valid cohort; historical issues remain.
CURRENT-STATE UPDATED: YES, affected Gemini facts/gates/Next work only.
