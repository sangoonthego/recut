# CS-AI-GEMINI-01 — Gemini Script Provider handoff

TASK: CS-AI-GEMINI-01
TYPE: AI / PROVIDER INTEGRATION / LIVE VERIFICATION
OWNER: Dev 3 AI/Data
STATUS: PARTIAL — implemented and MOCK VERIFIED; successful live output blocked by HTTP 503.
DATE: 2026-10-09

SUMMARY: The existing Control Script factory now supports an official-SDK Gemini provider with
frozen input/result validation, trusted provenance, a canonical-derived vendor schema and safe
errors. Deterministic/OpenAI remain available. One authorized real serum/Texture Demo/15s/vi
request returned HTTP 503 UNAVAILABLE in 2680ms. The run stopped at one request without retry
or optional cases. The code and offline evidence are ready for BE review; LIVE API VERIFIED,
creative quality and BE E2E are not claimed.

## Audit

| Classification | Verified evidence / remaining work |
|---|---|
| VERIFIED | Existing frozen IO, provider port, prompt/context, canonical Ajv, provenance, fixtures and live runner reused; approved SDK 2.28.0 installed and TypeScript-compatible. |
| VERIFIED | GEMINI_API_KEY read by the process from ignored/untracked .env; only key-presence/matching/placeholder booleans and model/version were printed during preflight. |
| VERIFIED | Correct task branch and real develop baseline; no unrelated source or BE workspace changes. |
| MISSING | No successful real structured output/evaluation fixture exists because the first live attempt failed. |
| CONFLICT RESOLVED | The 2026-10-09 human approval allowed package.json/package-lock.json solely for @google/genai@2.28.0. Original audit/baseline retained. |
| TODO VERIFY | Successful live schema acceptance, key/model access, project billing/quota, actual copy grounding/angle/tone/timeline/CTA and production-quality claims. |

Branch: feat/test_ai_script_provider.
HEAD: 4de7709ec7b550ccebb0a2e7a8a369f1c0bc19d0.
Reviewed origin/develop: c6d458cc71ecdc9783942605c4ac42b0a5a76988.
Remote: https://github.com/sangoonthego/recut.git.
Committed trees are identical, HEAD six merge commits behind develop. No Git shared-dev branch
or remote task branch was returned at audit. User selected develop; no merge/rebase/push performed.

Audited paths: AGENTS/CLAUDE, execution policy/task/ownership rules, architecture/code organization,
AI scoped rules/README, feature slice registry and Control Script SOT, current-state, frozen
manifest/foundation/generated internal IO/runtime; existing capability, factory, OpenAI provider,
prompt/context, fixtures, live runner, tests and package/tooling. Separately launched BE Job/Script
work is not assumed DONE.

## Authorization and scope evidence

Explicit 2026-10-09 approval authorizes exactly the pinned SDK and necessary lock entries, then
the original AI implementation/live objective. Task metadata uses INTEGRATION/SHARED only because
the checker does not admit TOOLING-owned dependency paths in ordinary AI tasks. Product ownership
remains Dev 3; BE/FE/DB and contracts remain HARD_PROTECTED. No checker/policy change or BE wiring.

Original baseline: .agent-runs/CS-AI-GEMINI-01/scope-baseline.json.
Approved baseline: .agent-runs/CS-AI-GEMINI-01/scope-approved-baseline.json.
Immutable explanation with old/new authority hashes: scope-approval.json in the same ignored folder.
The original preflight report is retained there as preflight-report.md. Before implementation,
review of both inventories found only this report and task specification as the previous task-local
delta. The new baseline does not erase earlier source work or a scope violation.

Pre-existing CS-AI-LIVE-01 work: ai/README.md and live runner/test/report JSON/report MD plus
tasks/CS-AI-LIVE-01.md. Existing README/runner are extended in place; prior tests and OpenAI
capture/report/task remain byte-identical. No other owner's code is overwritten.

## SDK and dependency review

Read-only npm metadata verified @google/genai@2.28.0 exists and requires Node >=20; local Node
22.14.0/npm 10.9.2 satisfy that requirement. Installed through npm with exact pin, lifecycle
scripts disabled, no audit/fund calls; typecheck confirms the actual SDK/TypeScript surface.
The lock adds 21 entries for SDK/transitives and removes dev-only flags on 17 reused packages
now needed at runtime. Every pre-existing package version, resolution, integrity and other
metadata remains unchanged; no entry is removed and no unrelated manifest dependency changes.

npm reported existing engine warnings for testcontainers 12.1.0 and undici 8.11.2 on Node 22.14,
plus node-domexception deprecation in the SDK auth dependency chain. Those packages were not
upgraded. This task uses no Testcontainers/database runtime.

The [official SDK reference](https://googleapis.github.io/js-genai/release_docs/interfaces/types.GenerateContentConfig.html)
supports generateContent JSON MIME/responseJsonSchema. The
[model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash) lists stable
gemini-3.8-flash and structured outputs. Public documentation is not proof of access for this key.
SDK error/timeout/retry behavior was also inspected locally and exercised with its real transport
hook. No handwritten HTTP client or media/tool endpoints were introduced.

## Implementation

- [Gemini adapter](../providers/control-script-gemini.ts): implements the existing provider port;
  explicit API key/model, official Developer API base/version, 30-second default deadline,
  maxOutputTokens=8192, SDK attempts=1. No environment selection, DB/jobs/storage or fallback.
- [Factory](../providers/control-script.ts): adds explicit gemini while retaining fake/default
  deterministic and openai. No backend composition/runtime configuration is changed.
- Structured output: generate only Content; parse JSON, canonical Content Ajv, assemble trusted
  schemaVersion/taskId/provenance, canonical Result Ajv; generateControlScript still enforces
  accepted-snapshot provenance, ordered/contiguous timing, Setup/CTA/evidence and size limits.
- Prompt: existing exact context and system prompt reused; append only explicit seconds versus
  milliseconds clarification. Composite promptVersion=control-script-openai-v1+gemini-seconds-v1.
  No shared prompt or old provider mutation.
- Provenance: provider=gemini, configured modelVersion, configurationVersion=
  control-script-gemini-generate-content-v1, simulated=false, exact JSON.stringify snapshot SHA-256,
  actual execution clock. Mock transport is explicitly labeled MOCK by evaluation.
- Errors: private sanitized configuration/auth/permission/model/quota/rate/ambiguous 429/schema/
  timeout/transport/provider/malformed/empty/incomplete/safety/canonical categories. Daily/zero
  quota and unknown 429 are not automatically retryable; evidenced short-window rate, timeout
  and server errors may be. Retryability is metadata; this runner never retries.
- [Existing runner](control-script-live.ts): explicit --live/--provider, official exact POST
  endpoint guard, first Gemini smoke restricted to serum only; same-provider/model successful
  capture required for continuation, aggregate <=3. No duplicate runner or filesystem dependency.
  Canonical pass remains distinct from a later fixture creative-review failure.
- Gemini usage retains only reported prompt/candidate/total counters, optional thinking/cache
  counters. Candidate output tokens exclude the separately reported thinking count. No unknown
  cache/thinking value or cost is filled in.

## Canonical schema and vendor compatibility

Frozen CS-CONTRACT-01 / control-script-v1 input digest:
d295e37e3c97e5933df3018d5f20d6104d75203693e6e3ec37f6a4b6a5250fd2.
Result digest: fe8394a1b69ad7aec47144c8b17f41e37639c9880a145bbbacf6dc2ee0bd8f31.
Frozen schemas/generated output remain unchanged.

| Schema feature | Adapter / canonical authority |
|---|---|
| $ref/$defs | Resolve current acyclic canonical Content refs privately; no copied business DTO. |
| Required/optional | Retain required arrays and optional cameraDirection; prompt requests nonempty camera direction. Optional never becomes null. |
| Enums/nesting | Retain canonical values, infer string type for source enum; keep nested arrays/closed objects. |
| Numeric/array bounds | Keep supported integer/inclusive ranges and min/maxItems. |
| Unsupported keywords | Vendor omits minLength/maxLength/pattern/exclusiveMinimum; canonical Ajv still rejects their violations. |
| Nullable | None in current Content/Scene subtree; no invented nullable fields/coercion. |
| Result metadata | Model generates Content only; adapter owns canonical identity and provenance. |
| Timing/semantics | Seconds with integer-millisecond precision, exact duration/CTA, contiguous indexed scenes and source-pointer/value checks remain capability obligations. |

Mock tests show vendor-subset validity cannot replace canonical validity. Actual Google strict
schema acceptance remains TODO VERIFY because HTTP 503 returned no content or schema verdict.

## Provider and verification levels

| Provider | MOCK VERIFIED | LIVE API VERIFIED | CONTENT QUALITY REVIEWED | BE E2E VERIFIED |
|---|---|---|---|---|
| Deterministic | YES (existing regression) | N/A | Offline fixture coverage only | NOT VERIFIED for Script |
| OpenAI | YES (regression retained) | NO; prior CS-AI-LIVE-01 HTTP 429 unchanged | NO real output | NOT VERIFIED |
| Gemini | YES | NO; this run HTTP 503 | NOT RUN; no output | NOT VERIFIED / out of scope |

## Live evidence

Sanitized [capture + review](control-script-gemini-report.json) retains the original live capture,
request input fixture and allowlisted diagnostics. Ignored original stdout:
.agent-runs/CS-AI-GEMINI-01/gemini-serum-live.json.

| Field | Actual result |
|---|---|
| Model | gemini-3.8-flash, explicitly supplied; no model env setting required. |
| Case | Serum Moc / Texture Demo / 15 seconds / Vietnamese, existing frozen synthetic fixture. |
| Requests | 1 of max 3; zero retries/fallback; sunscreen and moisturizer NOT RUN. |
| HTTP / provider code | 503 / UNAVAILABLE, category provider, retryable=true metadata only. |
| Latency | 2680ms measured from generation start to failure. |
| Canonical Result / schema compatibility | NOT_RUN; no generated content. |
| Identity/grounding/angle/timing/CTA/claims/language/tone/quality | NOT_RUN; no live output to inspect. |
| Request ID | Not provided in captured allowlisted fields. |
| Usage / estimated cost | Unknown / null; no API-reported usage. No zero-cost claim. |
| Billing/quota/access | Unknown / TODO VERIFY; 503 does not prove key/model entitlement or quota. |

Completed command (documentation of this run, not authorization to repeat it):

~~~text
node --env-file-if-exists=.env --import tsx ai/evaluation/control-script-live.ts --live --provider gemini --model gemini-3.8-flash --cases serum --timeout-ms 60000
~~~

Stdout was redirected explicitly into the ignored capture. Request counts were emitted before
dispatch and after failure. Any error ends this verification run; no retry, alternate model,
provider swap, model-list request or optional case was executed. The
[rate-limit guide](https://ai.google.dev/gemini-api/docs/rate-limits) puts active project limits in
AI Studio; no authenticated billing/quota context was available. The
[pricing documentation](https://ai.google.dev/gemini-api/docs/pricing) distinguishes API tiers;
consumer subscription status is not used as API billing evidence.

## Validation

| Actual check | Result |
|---|---|
| Explicit Gemini + Script + runner + Creative Angle AI suite | PASS 58/58: Gemini 13, Script 17, runner 8, Angle 20; all injected transports offline. |
| Frozen Script contract regression | PASS 13/13, node --test tests/governance/control-script-contract.test.mjs. |
| npm test | PASS 38/38 existing local repository/HTTP fixture tests. |
| contracts:check | PASS public/internal source-generated synchronization. |
| boundaries:check | PASS existing architectural import/ownership guards. |
| typecheck | PASS app and foundation with installed SDK. |
| ai:check | PASS simulation only. |
| lint | PASS exit 0, 10 pre-existing Fast Refresh warnings. |
| CLI without --live | Exit 1, no dispatch/checkpoint; opt-in guard proven. |
| Live SDK execution | FAIL 503, one controlled request; no retry. |
| docs:check | PASS final local Markdown links. |
| task metadata / approved-baseline scope | PASS exactly 10 permitted task-local paths; original evidence retained. |
| git diff --check / status/stat/name review | PASS; tracked diff plus newly untracked task files inspected, old task deltas separated. |
| Preservation fingerprints | PASS OpenAI adapter, capability, shared prompt, old Script/runner tests, prior OpenAI reports/task and current-state are byte-identical to the approved baseline. |

Normal npm test/AI imports never make real provider requests. No DB/PostgreSQL/Testcontainers,
FE/browser, media API or BE E2E runtime validation is claimed.

## Files and scope

Exact task-local changes, including the earlier preflight documentation:

- package.json — one exact SDK runtime dependency.
- package-lock.json — npm-generated SDK/transitive lock changes only.
- ai/providers/control-script-gemini.ts — new stateless SDK adapter/projection/diagnostics.
- ai/providers/control-script.ts — explicit Gemini factory selection.
- ai/evaluation/control-script-gemini.test.ts — offline SDK/canonical/runner regressions.
- ai/evaluation/control-script-live.ts — extension of existing runner.
- ai/README.md — Gemini configuration/validation/handoff guidance, old changes retained.
- ai/evaluation/control-script-gemini-report.md — this final sanitized report.
- ai/evaluation/control-script-gemini-report.json — real capture and honest review flags.
- tasks/CS-AI-GEMINI-01.md — approval/scope/amended baseline/final task evidence.

ALLOWED PATH VIOLATIONS: NONE — approved-baseline path check PASS, exactly 10 files.
PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE.
BE CHANGES: NONE. FE CHANGES: NONE. DB CHANGES: NONE.
CURRENT-STATE UPDATED: NO — explicitly protected by the human concurrent-BE constraint.
No PR merge/push/production configuration change.

Scope mode: reviewed immutable local dirty baseline bound to HEAD, scope and ownership, after
explicit approval. Original baseline and old/new hashes are retained. Develop/HEAD full diff
includes earlier CS-AI-LIVE-01 work and is not presented as this task's delta. Scope checker
covers non-ignored file paths, not arbitrary semantic safety or absence of ignored/external writes.

## Acceptance, limitations and follow-up

AC-01–09, AC-11–15, AC-16–19: implemented/offline-validated within approved scope; live model
semantic quality is not inferred from these mock checks. AC-10 live unsupported-claim evaluation
and AC-20 live-verified handoff remain TODO VERIFY. One schema-valid response would still not
establish production quality, and this run had none.

KNOWN LIMITATIONS: conservative lexical fixture checks cover representative unsupported claims,
not every possible medical/marketing assertion or arbitrary language constraint. Upstream fixtures
are synthetic and sparse; they are not real product efficacy evidence. Live schema acceptance,
creative quality, quota/tier/key/model access and production readiness remain unverified.

BLOCKER: external HTTP 503 UNAVAILABLE stopped the authorized live run; no AI implementation
defect is established by that response.
FOLLOW-UP: a fresh explicitly authorized CS-AI-GEMINI live verification run after provider
availability is restored; start with one serum request and only continue from PASS. BE can
review the factory/port/schema/provenance/error handoff now, but BE acceptance/composition/jobs/
persistence/E2E requires its own authorized task. No adjacent task is initiated here.

Proposed current-state statement for its owner (not applied): Gemini Control Script adapter and
offline evaluation implemented; first real request HTTP 503, successful live/creative validation
TODO VERIFY; deterministic/OpenAI retained; Script BE E2E not established.
