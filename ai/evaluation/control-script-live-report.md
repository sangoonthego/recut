# CS-AI-LIVE-01 — Control Script live verification

**Result: PARTIAL. LIVE VERIFIED + READY FOR BE INTEGRATION is not established.**

Verification date: 2026-10-08, Asia/Saigon. Branch `feat/test_ai_script_provider`.
The existing `OpenAiControlScriptProvider` was used through the explicit factory and
`generateControlScript`, with canonical Ajv and existing candidate/provenance validation.
The first serum / Texture Demo / 15-second live attempt received HTTP 429. The run
stopped after exactly one HTTP request; no retry, fallback or optional paid case ran.

## Evidence and classification

| Item | Observed result |
|---|---|
| Requested model | gpt-4.1-mini-2025-04-14 |
| Returned model | Unavailable; no successful model response |
| Case | Synthetic Serum Mộc; Texture Demo; TikTok; vi; 15s; 9:16 |
| Request attempts / allowed limit | 1 / 3 |
| Successful generations | 0 |
| SDK/runner retries | 0 / 0 |
| HTTP outcome | 429 |
| Recognized vendor error code | None retained by the metadata allowlist |
| Failure classification | Rate limit or quota unresolved |
| Latency of rejected request | 8,290 ms |
| Input canonical validation | PASS |
| Output strict-schema compatibility | NOT VERIFIED LIVE |
| Output canonical/semantic validation | NOT RUN; no model content returned |
| Token usage / estimated cost | Unavailable; no invoice/zero-charge assertion |
| Sunscreen / moisturizer | NOT RUN because first smoke failed |

HTTP 429 can describe request rate limits or exhausted quota. The captured metadata does
not establish which applies here; do not infer authentication success, billing status,
model access or schema compatibility from this rejection. See the
[official error-code guide](https://developers.openai.com/api/docs/guides/error-codes).
The requested model's documented Responses/Structured Outputs support and pricing are
available in [OpenAI Docs](https://developers.openai.com/api/docs/models/gpt-4.1-mini),
but documentation does not prove this account's access.

The [sanitized JSON evidence](control-script-live-report.json) preserves the original
capture and its SHA-256 plus a separate review. In that original capture the old generic
`validation=FAIL` meant the pipeline attempt failed, not that Ajv rejected generated
content. Review explicitly records output validation NOT_RUN. The runner now distinguishes
NOT_RUN transport rejection and unrecognized 429 uncertainty; this reporting correction
was tested offline and was not followed by another live request.

The original allowlist recognized legacy quota/rate codes but not all currently documented
credit/spend/usage codes. Current OpenAI Docs were checked after the failure and the runner
now classifies those codes in offline regressions as well. Because raw errors were deliberately
not retained, this improvement cannot recover the first attempt's discarded detail; its exact
429 cause remains unresolved. No further request was made to obtain that detail.

The report includes only the existing synthetic fixture context and allowlisted metadata.
An in-memory check against the loaded credential passed before saving. No credentials,
authorization headers, raw response/error payloads, environment dump or business data are saved.
Original ignored capture remains under `.agent-runs/CS-AI-LIVE-01/serum-live.json`.

## Verification levels

| Level | Status |
|---|---|
| MOCK VERIFIED | PASS — Script 17/17 and runner 8/8 |
| LIVE API VERIFIED | NOT ACHIEVED — HTTP request observed; no successful result |
| CONTENT QUALITY REVIEWED | NOT RUN — no live generated content |
| BE E2E NOT VERIFIED | Explicitly NOT VERIFIED |
| READY FOR BE INTEGRATION | NOT ESTABLISHED by this live-verification task |

The runner measures exact setup/CTA/timing/evidence/provenance through the existing
capability; synthetic fixture signals additionally check product-name presence,
selected-angle evidence, Vietnamese copy, representative unsupported claims and narration
length. These are conservative heuristics, not clinical safety or general language proof.
Actual grounding, selected-angle adherence, CTA, unsupported claims, Vietnamese quality,
scene execution and output provenance all still require review after a successful live result.
No live output is relabelled as a fixture, and mock provenance does not prove network execution.

## Explicit developer runner

[Runner](control-script-live.ts) stays outside normal `ai:check`/unit-test entrypoints.
Importing it or running without `--live` never sends a request. It has no filesystem,
backend, database or Testcontainers dependency. Explicit shell redirection saves sanitized
stdout; safe attempt counts go to stderr. The only allowed request is POST to
`https://api.openai.com/v1/responses`, with SDK retries disabled and 30-second timeout.
SDK debug logs are disabled in the evaluation process. No Images/TTS/Video/tools call.

After resolving the external 429 and obtaining a fresh human-authorized live run, a developer
can execute this PowerShell example from the repository root. Choose a new evidence directory;
the failed artifact must not be overwritten. The command below was NOT rerun in this task:

```powershell
$scriptLiveEvidenceDir = '.agent-runs/CS-AI-LIVE-01-next'
New-Item -ItemType Directory -Path $scriptLiveEvidenceDir -Force | Out-Null
$scriptSerumReport = Join-Path $scriptLiveEvidenceDir 'serum-live.json'
if (Test-Path -LiteralPath $scriptSerumReport) { throw 'Existing evidence; choose a new file.' }
node --env-file=.env --import tsx ai/evaluation/control-script-live.ts --live --model gpt-4.1-mini-2025-04-14 --cases serum > $scriptSerumReport
if ($LASTEXITCODE -ne 0) { throw 'Stop this live run; inspect sanitized report. Do not retry.' }
```

Only after that new serum smoke PASS, optional continuation consumes the remaining two
requests. A failed/mismatched/previously continued report is rejected before network dispatch:

```powershell
$scriptExtendedReport = Join-Path $scriptLiveEvidenceDir 'extended-live.json'
if (Test-Path -LiteralPath $scriptExtendedReport) { throw 'Existing evidence; choose a new file.' }
Get-Content -Raw -LiteralPath $scriptSerumReport | node --env-file=.env --import tsx ai/evaluation/control-script-live.ts --live --model gpt-4.1-mini-2025-04-14 --continue --cases sunscreen,moisturizer > $scriptExtendedReport
```

Reviewable handoff inputs are the unchanged
[serum/sunscreen/moisturizer fixtures](control-script-fixtures.ts). The runner constructs the
existing provider; it does not implement a new provider or an application workflow.

## Git and validation

Initial checkout clean at `4de7709ec7b550ccebb0a2e7a8a369f1c0bc19d0`.
`origin/shared-dev` was absent; the user authorized `develop` instead. Fetched
`origin/develop=c6d458cc71ecdc9783942605c4ac42b0a5a76988`. Initial HEAD is its ancestor,
six merge commits behind, with identical file trees. No merge/rebase/push performed.
This task does not inspect or assume completion of the separate BE job workspace.

Validated commands:

- Targeted Script + live-runner + existing Angle AI tests: 45/45 PASS (17 + 8 + 20).
- Frozen Script contract/reference regressions: 13/13 PASS.
- Existing root Node regressions: 38/38 PASS; isolated fixtures, no live DB/E2E claim.
- `contracts:validate`, `contracts:check`, `typecheck`, `ai:check`, `boundaries:check`,
  `lint`, `docs:check`, scope and whitespace checks: PASS after routine repairs.
- Lint retains 10 pre-existing Fast Refresh warnings. No dependency or contract generation.
- Reviewed immutable before-source-edit baseline and user-authorized develop comparisons
  isolate task-local paths; path-only evidence does not prove ignored/external writes or
  live semantic correctness. Original baseline includes only the new authorized task spec.
- Secret/metadata scan: PASS. `.env` remains ignored/untracked; no secret file changes.
- Actual live smoke: FAIL, HTTP 429, exit 1; intentional stop at one request.

No production build/UI, PostgreSQL/Testcontainers, full BE E2E, media or further paid
verification was performed for this AI-only task. Green offline gates do not promote the
live outcome to PASS.

## Proposed current-state update — not applied

After BE's current-state edit is reconciled, its owner can record: "CS-AI-LIVE-01 adds an
explicit isolated live verification runner and sanitized evidence. Offline Script/runner
validation passes; one serum live request was rejected with HTTP 429, cause quota versus
rate limit unresolved. Live output/schema/quality and READY FOR BE INTEGRATION remain TODO
VERIFY. Script BE E2E not verified; JOB-REGRESSION-BE-01 remains externally LAUNCHED until
independent evidence establishes completion."

`docs/report/current-state.md` was not edited under the user's explicit concurrent-work rule.

## Smallest follow-up

Account owner resolves/identifies the external 429 and confirms availability of the intended
model, then explicitly authorizes a fresh isolated live verification run with the same
three-request cap. Start with serum again; do not continue the failed report. No BE/DB/public
or frozen-contract revision is indicated by this rejection. Real integration/E2E remains
separate owner work after successful provider evidence.
