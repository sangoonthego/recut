# A0 remediation — candidate Test Contract

> Planning artifact for [AUTH-REMEDIATION-PLAN-01](../../tasks/AUTH-REMEDIATION-PLAN-01.md).
> Source hierarchy: [AGENTS](../../AGENTS.md), [contract registry](../../contracts/README.md),
> frozen [Control Script predecessor](../../contracts/frozen/control-script-v1.json), declared
> [Auth successor](../../contracts/frozen/auth-contract-v1.json),
> [selected logout direction](../engineering/tech-stack.md#13-authentication-and-authorization),
> [backend testcase workflow](backend-test-contract.md).

The AUTH-CG cases below are the acceptance oracle for AUTH-CONTRACT-GUARD-02. The AUTH-CA and
AUTH-BE-02 cases remain **SPECIFIED FOR PLANNING; test mapping CANDIDATE; baseline/final NOT_RUN**.
Previous AUTH-BE-TC-001..013 PASS results are historical regression evidence, not proof of these
new negative paths. The future CONTRACT/BE owner must pin a reviewed revision/content hash, fill
exact expected status/code/DB effects from approved sources, write or identify automated assertions,
then record a pre-runtime-edit result for every required ID.
An import/module-existence failure or unavailable Docker is not a behavioral RED.

## Shared fixture rules

- Contract mutations use task-owned copies of OpenAPI, manifests and validator entrypoints.
  Preserve both committed frozen manifests and all original JR/JRR/Auth oracles byte-identically.
  Assert helper result **and real CLI exit code** for the same corrupted fixture.
- HTTP/JWT tests use local generated asymmetric keys, an isolated loopback JWKS stub with
  request counter and controlled clock, plus a fake/injected service where DB is irrelevant.
  Reset keys, outage state, cache/verifier instance and counter for each case; never rely on
  test order or network sleeps.
- DB tests use a container URI from `container.getConnectionUri()` and owned fixture data.
  No request, migration, truncation or E2E goes to shared Neon from `.env`.
- A case that promises HTTP status must call the actual Fastify handler/hook. A case that promises
  PostgreSQL state must assert owned DB rows. Direct verifier/repository tests prove only that
  layer; keep separate assertions and titles for each level.
- Existing chosen A0 policy: logout prevents refresh; a previously issued access JWT may be
  accepted until its bounded expiry. Numeric TTL, clock tolerance and logout scope still require
  an explicit approved CONTRACT decision. No test may invent those values as frozen behavior.

## Contract guard cases — proposed AUTH-CONTRACT-GUARD-02

Candidate test: `tests/governance/control-script-contract.test.mjs`, plus a task-owned isolated
CLI fixture/helper under that test. `scripts/contracts.mjs` is the candidate implementation path.
Each negative case must prove both the exported helper and `contracts:validate`/`contracts:check`
fail with a meaningful diagnostic, not merely that parsing or a test harness crashes.

| Case ID | Given | When | Then / forbidden effect | Baseline target |
|---|---|---|---|---|
| AUTH-CG-001 | Real unchanged predecessor and active FROZEN successor | Run helper and both CLI commands on copies | PASS; old Control Script definition/operation/component checks still run. No tracked contract write | GREEN preserved |
| AUTH-CG-002 | Predecessor differs only in CRLF/LF | Verify SHA under the **reviewed algorithm** | Equivalent source accepted under C1's dual-rendered EOL check. Never silently conflate raw SHA and semantic canonical-JSON digest | C1 algorithm selected |
| AUTH-CG-003 | Copy successor with wrong predecessor taskId | Helper and both CLIs | Nonzero, task mismatch; no later “passed” output | RED now: helper fails, CLI currently swallows ordinary Error |
| AUTH-CG-004 | Copy successor with wrong predecessor schemaVersion, baselineSecurity, manifestPath or task/status | Parameterized helper/CLI checks | Every mismatch nonzero; exact fields must be validated, no optional fallback after FROZEN | RED for unvalidated fields / CLI |
| AUTH-CG-005 | Copy successor with forged 64-hex predecessor.sha256 | Helper and both CLIs | Nonzero even when taskId/security match | RED now: helper omits SHA check |
| AUTH-CG-006 | Copy predecessor whose text changed in a member not already digest-guarded, successor SHA unchanged | Validate | Nonzero, predecessor source mismatch; no original file mutation | RED now for SHA boundary |
| AUTH-CG-007 | Active FROZEN successor absent or malformed JSON in copied fixture | Run both CLIs | Nonzero, actionable missing/parse error; original manifests untouched | RED now: ENOENT/plain SyntaxError swallowed |
| AUTH-CG-008 | Validator throws ordinary Error from successor validation | Run both CLIs | Nonzero; only an explicitly approved optional file may be skipped, never active FROZEN | RED now: generic Error swallowed |
| AUTH-CG-009 | Copy changes a historical Script operation, component, ArtifactRef or security baseline outside approved delta | Run both CLIs | Nonzero, all old invariants retained | GREEN guard preserved; new revision must not weaken it |
| AUTH-CG-010 | Copy changes successor securitySpecification/httpErrors/environmentVariables without a reviewed successor revision | Run active contract checks | Nonzero against an independently pinned approved revision or evidence source; do not self-certify by comparing a manifest to itself | C1 pins the reviewed canonical successor digest outside the manifest |

The current `predecessor.sha256` (`44c39500…`) is a SHA of the protected predecessor's CRLF
source bytes; its LF-rendered SHA is `e01ecd33…`. Neither is the sorted-key `contractDigest`
of the parsed manifest. C1 verifies both EOL renderings of the same content so Windows/Linux
checkouts agree without rewriting the protected predecessor. The independent successor pin uses
`contractDigest` of the reviewed Auth manifest with its permitted status normalized to `FROZEN`;
the pinned digest is `91ca42467ef4dad6a005132198094bb4e801bcc4b31933df720040d7faff313c`.

## Public contract activation cases — separate AUTH-CONTRACT-ACTIVATE task

These cases require explicit CONTRACT authority for a compatibility/version decision.
The guard-only task leaves current OpenAPI and frozen manifests protected. Source candidates
include `contracts/openapi/public.json`, a reviewed successor revision, contract validator and
affected generated client output only if regeneration changes it.

| Case ID | Given | When | Then / forbidden effect | Gate |
|---|---|---|---|---|
| AUTH-CA-001 | Current public bearer description says local dev token; Auth successor describes Supabase/dev | Check active public security against approved active revision | Mismatch is visible/fails activation; after reviewed transition active OpenAPI semantics and successor agree. Historical predecessor remains verifiable | CLOSED / FROZEN |
| AUTH-CA-002 | Existing public operations/error envelope and proposed 401/404/409 plus runtime 503 | Review each affected operation and Error DTO | Status/code/retryability semantics are explicitly approved and testable; no invented response codes or auth fallback. Old operations/Script IO preserved | CLOSED / FROZEN |
| AUTH-CA-003 | Required AUTH_MODE, issuer, audience, JWT expiry/clock tolerance, JWKS trust and logout direction | Freeze exact values/constraints and version plan | Missing/invalid config behavior, required claims including exp, bounded maximum lifetime and key rotation delay are specified. TTL number comes from review, not test author | CLOSED / FROZEN |
| AUTH-CA-004 | Old Script freeze and new Auth revision | Validate/generate/check and negative drift tests | Old source/revision remains intact; only reviewed auth delta passes; closed consumers receive a coordinated upgrade before activation | CLOSED / FROZEN |

## Backend behavior cases — proposed AUTH-BE-02

Candidate test files: `tests/auth.test.ts`, `tests/auth-config.test.ts`,
`tests/database/auth.test.ts`. Preserve original 13 AUTH-BE-TC IDs as regression; clarify their
actual assertion level rather than retroactively claiming HTTP/DB proof they did not run.
Implementation candidates: Supabase JWT adapter, explicit auth config/composition in main,
Fastify injection seam, user repository only if a failed assertion requires a change.

| Case ID | Given | When | Then: HTTP/domain result | DB effects / level / baseline target |
|---|---|---|---|---|
| AUTH-BE-02-TC-001 | Trusted-key JWT has valid iss/aud/UUID sub but **no exp**; control token has future exp | Verify and call protected Fastify route | Missing-exp token 401 Error with empty details; control succeeds | No provisioning/use-case for rejection. Verifier + HTTP; genuine RED on current source |
| AUTH-BE-02-TC-002 | Tokens just before/at/after exp with frozen tolerance, including copied pre-logout token | Verify and call protected route at controlled clock times | Old token accepted only within approved window, then 401; a bad replacement does not revoke it | No writes for rejected calls. Verifier + HTTP; preserve existing TC-009/011 and add boundary assertions |
| AUTH-BE-02-TC-003 | Signed token has `exp` far beyond approved maximum lifetime or missing required `iat` if the policy needs it | Verify | Reject according to frozen TTL/issued-at rule; no “short lifetime” claim from a mere future exp | No provision/use-case. CONTRACT-dependent expected value; unit + HTTP |
| AUTH-BE-02-TC-004 | AUTH_MODE unset, empty, misspelled or mixed-case while dev token exists | Start config composition with local-only invalid DB target | Fail **before DB connection/listen** with mode diagnostic; explicit dev and supabase controls select only their own verifier | No DB/worker side effects. Parser unit + controlled child-process startup; RED now for missing/typo |
| AUTH-BE-02-TC-005 | Supabase mode with absent issuer/audience, invalid JWKS URI or NaN/Infinity/negative/fraction tolerance | Build configuration | Fail before DB/listen; valid reviewed config succeeds. Trusted JWKS host/HTTPS override checks follow AUTH-CA-003, not test-author whim | No DB effects. Config unit + startup smoke; current default audience/unchecked tolerance is RED |
| AUTH-BE-02-TC-006 | Token header or body contains an attacker URL/issuer; verifier has fixed trusted endpoint | Verify | Never fetch token-controlled URL; wrong issuer 401 | Count only configured local JWKS endpoint. Verifier unit; production URL/HTTPS decision is CONTRACT-dependent |
| AUTH-BE-02-TC-007 | Warm cache, five distinct unknown-kid tokens within reviewed cooldown | Verify each and call Fastify | Every token 401, zero service/provision calls; bounded JWKS GET count per approved window | Local stub counter; current cooldown=0 causes five fetches, genuine RED |
| AUTH-BE-02-TC-008 | Cache warm, key2 added after reviewed cooldown; separate cold JWKS 500/timeout and healthy unknown kid | Verify/call Fastify | Key2 eventually succeeds within approved rotation bound; outage 503 retryable/empty details; unknown kid 401, never fail-open | Local JWKS stub reset for each branch, zero DB/use-case on failures. Unit + HTTP; avoid sleeps/shared mutable state |
| AUTH-BE-02-TC-009 | User A exists, B has different verified sub but same email | B calls real protected Fastify route using owned PostgreSQL | 409 IDENTITY_COLLISION with generic Error, no A email/ID leaked | A row/owner unchanged; B user and business row absent. HTTP + Testcontainers; existing TC-005 only proves repository |
| AUTH-BE-02-TC-010 | Active user has valid JWT; DB status is committed disabled between requests | Call real Fastify route before and after commit | First succeeds, next 401 with safe Error; clarify that already-authorized in-flight work is separate | No new business write after disable. HTTP + Testcontainers; existing TC-010 only proves repository |
| AUTH-BE-02-TC-011 | Two first Fastify requests for one verified sub | Hold one actor at an owned PostgreSQL barrier; issue the other concurrently | Both receive approved responses; no duplicate/false collision | Exactly one users row, correct owner and no half-write. Separate actors/pools + observed lock/order; Promise.all alone is not race proof |
| AUTH-BE-02-TC-012 | Invalid/missing token, email collision, cold JWKS outage, unrelated DB failure | Call actual Fastify routes with captured logger | 401/409/503/approved 5xx maps per frozen contract; no bearer, email, JWKS URL or SQL detail in response/logs | No unauthorized business write. HTTP + DB where applicable; existing TC-012 covers only invalid-token log |
| AUTH-BE-02-TC-013 | Supabase mode on fresh owned DB; dev token also configured | Start composition under isolated configuration | No dev identity accepted; whether fixed dev user row must be absent is decided in AUTH-CA-003 | No shared Neon write. Startup + Testcontainers; main currently seeds dev row unconditionally |
| AUTH-BE-02-TC-014 | Owner A/B projects and jobs, existing P0 fixtures | Run old focused cases and affected suites after fixes | 404 cross-owner, Profile/Angle/Job retry/cancel and idempotency unchanged | Reuse existing meaningful tests + full Node/DB regression; report counts and source revision |

For AUTH-BE-02-TC-004/005, a failing import of a new parser module is harness failure,
not the required RED. Assert current startup actually chooses the wrong mode or reaches DB before
rejecting invalid config. For 009–011, prove HTTP response and DB effects in the same owned test;
do not infer HTTP behavior from repository-only assertions. New tests must not be rewritten to fit
existing implementation.

## GOV and final-acceptance cases

| Case ID | Given / When | Then | Mapping / evidence |
|---|---|---|---|
| AUTH-GV-001 | Four copied skill Markdown files under `.agents/teamwork/tester_auth_1/skills/` and `tester_verify_auth_1/skills/` contain 24 wrong relative destinations | Replace exactly 24 destinations, preserve all other bytes/line endings, verify target paths; `docs:check` PASS | Separate GOV task, original-byte comparison + docs command |
| AUTH-GV-002 | `git diff --check` reports whitespace in pre-existing teamwork handoff | Review whether Markdown hard breaks are intentional; choose a content-preserving representation and rerun | Separate GOV scope, diff before/after; no product semantics change |
| AUTH-GV-003 | Mixed dirty checkout and no original AUTH-CONTRACT-01/AUTH-BE-01 reviewed manifests | For **each new** task capture status/contents/HEAD/authority before edit; baseline comparison after shows exact task-local deltas | Task scope `--snapshot`/`--baseline`, report local path/content limits; no retrospective PASS for original task chronology |
| AUTH-GV-004 | Contract + BE remediation complete with independent proof | Re-read current-state and task reports, update current facts in-place, keep old reports as history | Final audit compares case mapping, CLI/DB/HTTP evidence, docs/scope; never promote A0 full FE integration from BE-only PASS |

## Closure rule

The final reviewer checks every required case with file/title/assertion, exact command, exit,
baseline RED/GREEN/UNAVAILABLE and final PASS/FAIL/NOT_RUN. Negative contract tests must exercise
actual CLI, not only exported helpers. Auth HTTP/DB cases must prove their named boundary.
Passing old suite totals alone does not close this matrix. A final DONE claim requires
contract drift, Node/governance/DB, lint/type/boundaries/docs/scope/diff gates PASS or an explicitly
documented unrelated pre-existing limitation; any required unverified race/security case remains
PARTIAL. Live Supabase/browser quality remains a separate FE/INTEGRATION acceptance gate.
