# Job regression remediation — Test Contract

Revision v1, 2026-10-08. Task [JOB-REGRESSION-BE-02](../../tasks/JOB-REGRESSION-BE-02.md) **DRAFT**.
Scenario definition READY; new automated assertions NOT_WRITTEN; baseline/final NOT_RUN.
Existing tests are present, but their legacy PASS does not satisfy the new assertions automatically.

This additive matrix preserves [original JR-TC-001..015](job-regression-test-contract.md).
Sources: foundation.json Job/Error/ArtifactRef; public OpenAPI Job get/retry/cancel/Profile state;
[API lifecycle](../engineering/api-contract.md); [testcase policy](backend-test-contract.md).
Sources determine observable outcomes; this document does not change wire/state semantics.

## Mapping and fixtures

- U/H: tests/job-regression.test.ts; real ProductProfileApplicationService + jobDto + Fastify inject
  for positive HTTP; fake repository/provider only at explicit boundaries. Direct invalid DTO injection
  remains a separate validator guard, not cancel acceptance.
- D/H: tests/database/job-regression.test.ts; repository/application/HTTP and own PostgreSQL container.
- Fixture owners A/B; valid UUIDs, ProductInput, provider descriptor and dates. SUCCEEDED has real
  persisted Profile + ArtifactRef `{ kind: 'PRODUCT_PROFILE', id, version }`, not invented URI fields.
- Seed failed AI run/history before cancel, and compare snapshots/counts afterward. Retry happy path
  preserves failed run and creates exactly one new successful run/Profile; accepted Job ID/payload stable.
- Same container per suite is fine with beforeEach reset of test-owned fixtures and awaited actor cleanup.
  No unconsumed queued Job from another case; no dependency on execution order.

## Required remediation cases

Every row starts baseline NOT_RUN / final NOT_RUN. Test title includes the literal JRR-TC-ID.
Original JR IDs remain mapped to their actual assertions after revisions.

| Case ID | Source / original mapping | Given | When | Then: API + DB assertions | Mapping |
|---|---|---|---|---|---|
| JRR-TC-001 | Job schema; JR-TC-001 | Real service/mapper with explicit fake persistence returning clean CANCELLED record | POST cancel via Fastify inject | 200, same ID/state, absent error/result, valid Job; record called owner/ID; explicitly no claim of SQL persistence | U/H: positive cancel response |
| JRR-TC-002 | Outbound validation; JR-TC-014 guard | Inject invalid CANCELLED DTO containing error | POST cancel | 500 INTERNAL_ERROR safe envelope; keep validator assertion; use separate guard name and do not count it as positive JR-TC-001 | U/H: validator negative guard |
| JRR-TC-003 | Fixture isolation; JR-TC-007/012/015 | Run ownership case leaving queued work within its fixture, then prepare next case | Reset own fixture; run retry case alone and in full suite | Worker processes exact target ID; no foreign queued input; both runs same outcome; teardown awaits all actors | D/H: independent worker fixtures |
| JRR-TC-004 | JR-TC-001/004/006/007/009/011/013 | Valid success result/error plus non-empty failed-run history | Cancel/replay/reject/read operations | Exact expected status; errors cleared only on cancel; rejected/read/replay snapshots unchanged; result/input/history preserved; no fabricated DTO fixture | D/H: state and history integrity |
| JRR-TC-005 | JR-TC-012; same-ID retry/replay | FAILED_RETRYABLE attempt=1; valid fake provider paused by test-owned provider barrier after claim | Retry; replay QUEUED; claim; replay RUNNING; release provider; replay SUCCEEDED | Same ID/input; attempt only becomes 2 on claim; one new successful run/Profile; no errors in non-failure states; replay changes no data | D/H: full retry replay lifecycle |
| JRR-TC-006 | Retry eligibility, cancellation terminal; new defect | FAILED_RETRYABLE; controlled cancel wins while retry request is already in flight | Release observed DB lock barrier after both actors reached required phases | Cancel 200 CANCELLED; retry 409 JOB_NOT_RETRYABLE; final CANCELLED, no errors, no extra attempt/artifact, immutable payload/history; stale retry must not revive Job | D/H: cancel wins overlapping retry |
| JRR-TC-007 | Same sources; valid serialization | FAILED_RETRYABLE; controlled retry wins before overlapping cancel | Execute both actors with observed ordering | Retry 200 QUEUED, then cancel 200 CANCELLED; final CANCELLED; no extra attempt/run/Profile; preserve ID/input/history | D/H: retry wins overlapping cancel |
| JRR-TC-008 | JR-TC-015, RUNNING not cancellable | QUEUED; real worker claim owns Job before mutation is allowed to commit | Start overlapping cancel; release observed barrier | Exact target claimed RUNNING; cancel rejects JOB_NOT_CANCELLABLE / HTTP 409; final RUNNING, attempt=1; no cancellation overwrite | D/H: claim wins overlapping cancel |
| JRR-TC-009 | JR-TC-015, claim SKIP LOCKED eligibility | QUEUED; cancellation has target Job lock | Start real competing claim; release barrier | Cancel returns CANCELLED; worker must not claim target; no unrelated queued fixture to masquerade as success; final attempt=0 | D/H: cancel wins overlapping claim |
| JRR-TC-010 | Retry idempotency/ownership | Two overlapping retries on same FAILED_RETRYABLE plus foreign/missing and non-retryable requests | Serialize two valid retries; run negative commands | Both valid retry responses same QUEUED Job, no attempt increase/new Job; foreign/missing 404, CANCELLED/FAILED_FINAL 409; negative/replay rows unchanged | D/H: concurrent retry and guards |

JRR-TC-004 expands assertions inside original cases; it does not require one large combined test.
Auth JR-TC-008 and mapper/error JR-TC-010/011/014 remain mandatory existing regressions.
Artifact versioning/stale creative context/variants remain N/A for this lifecycle-only task.

## Observable concurrency protocol

Use independent actor pools/connections (one connection per actor), known backend PID, coordinator
connection and actual `pg_blocking_pids` / `pg_locks` observation. A small polling interval can observe
a condition; elapsed sleep alone is never evidence that a phase was reached. Bound every wait and
print safe actor/Job/state diagnostics on timeout; always release coordinator locks in finally.

The proposed harness protocols below are design proposals, **not executed DB evidence**:

1. Retry/cancel: coordinator locks target row in a transaction; enqueue cancel first and observe its
   DB lock wait; enqueue retry and observe its pending mutation/locking phase. Release coordinator.
   Validate actual ordering and final outcomes. Existing retry reads stale state before its blocked
   UPDATE; repaired retry must classify authoritative CANCELLED after lock release. Reverse actor
   order for JRR-TC-007. If the chosen SQL strategy changes where an actor blocks, adapt technical
   phase observation without changing expected product outcome.
2. Claim/cancel: coordinator may hold `LOCK TABLE jobs IN SHARE MODE` in the fixture DB to allow
   the worker locking SELECT while pausing its UPDATE. Observe worker waiting at its UPDATE before
   starting cancel, then release coordinator. This aims to exercise the original stale-cancel window
   with the real claim method. Reverse actors for cancellation-first; classify a skipped/blocked
   claim explicitly. Verify lock graph/order; reject an unproven interleaving rather than calling PASS.
3. Do not force races with schema triggers, injected sleeps inside business code, private-method
   interception or a detached synthetic worker update in place of actual claim. Random stress may
   supplement the controlled tests, not replace them. Isolate target queued fixture for every run.

PostgreSQL documents the table-lock compatibility used by this proposal and row locking behavior in
[Explicit Locking](https://www.postgresql.org/docs/18/explicit-locking.html); blocker inspection is in
[System Information Functions](https://www.postgresql.org/docs/18/functions-info.html).
The orchestration design is an inference from those mechanisms and still needs runtime verification.

## Evidence rules

Pin original and additive hashes plus contract commit when task activates. Before runtime edits,
run positive/negative tests and deterministic PostgreSQL retry race: record existing correct behavior
GREEN, new regression RED only when asserted behavior really fails. Docker/import errors UNAVAILABLE.
No historical RED is invented for BE-01's missing SQL baseline.

Final report maps every JR/JRR ID to file/title/command/results. DB proof cannot be replaced by
unit fake persistence or number of authored lines. Preserve negative guard, compare non-empty history,
check no writes on rejects/replays, and rerun focused then full DB suites.
