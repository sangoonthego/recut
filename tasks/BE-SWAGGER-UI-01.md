---
task_id: BE-SWAGGER-UI-01
task_type: INTEGRATION
owner: SHARED
feature: local-backend-api-documentation
status: PARTIAL
allowed_paths:
  - tasks/BE-SWAGGER-UI-01.md
  - server/src/app/server/swagger.ts
  - server/src/app/server/http.ts
  - server/src/fastify-app.ts
  - server/src/app/bootstrap/start-backend.ts
  - tests/backend-swagger.test.ts
  - tests/database/backend-swagger.test.ts
  - package.json
  - package-lock.json
  - server/README.md
  - docs/report/current-state.md
protected_paths:
  - tasks/CS-BE-01.md
  - src/**
  - public/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - tests/fixtures/**
  - .agents/**
  - AGENTS.md
  - CLAUDE.md
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - contracts/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/frozen/auth-contract-v2.json
---

# Local Swagger UI for backend API testing

## Objective

Install and integrate Swagger UI at /docs so the developer can inspect and execute existing APIs in a browser with one Bearer authorization entry.

## Context

Human approval on 2026-10-19: "hãy cài giúp tôi", directly approving the preceding bounded design, including @fastify/swagger and @fastify/swagger-ui installation, dev-only HTTP documentation, unchanged API authentication, tests and guidance. This separate INTEGRATION task explicitly covers BE HTTP/bootstrap and shared package dependencies; no FE implementation. It grants no CS-BE-01 G1/G2 approval. Existing dirty tasks/CS-BE-01.md SHA256 f5f67867cb272079ebc07afa5e598d53c41aace64d4ec2cc298805347c0d190b must remain unchanged.

## Audit Before Change

Read backend route, HTTP/composition callers, architecture placement/ownership/catalog, QA testcase workflow and current-state. Canonical OpenAPI has 26 operations: 21 implemented and five annotated contract-only. External schema references require a derived in-memory bundle. Capture original scope inventory before tests/runtime/dependency changes. No .env loading, shared DB mutation, workers or live providers during verification. Owned PostgreSQL is permitted for composition proof.

## Scope

HTTP adapter module in app/server, explicit bootstrap wiring, two Fastify plugins compatible with Fastify 5, focused API tests, owned-DB composition proof, concise backend usage instructions and accurate current-state evidence. Documentation defaults on only when actual auth mode is dev and NODE_ENV is not production; SWAGGER_ENABLED=false opts out. Direct HTTP factories remain disabled by default. Only registered documentation GET/HEAD routes are public; API auth/error behavior stays intact. Same-origin API server URL, locally served assets, external validator disabled, no stored/embedded credentials. Contract-only operations are visibly labelled; no endpoints implemented by this task.

## Out of Scope

FE, AI activation, CS-BE-01 runtime/tests, public contract changes, schema/migrations, production enablement, user environment changes, shared Neon connection, Git commits/pushes and governance checker/lifecycle revisions.

## Usage

Configure DATABASE_URL to your local PostgreSQL in the same shell (never shared Neon), AUTH_MODE=dev, RECUT_DEV_TOKEN with at least 24 characters and RECUT_AI_PROVIDER=fake. Run `npm.cmd run dev:server`; open [Swagger UI](http://127.0.0.1:3001/docs/) (use PORT if overridden). Restart an already running backend to load the new documentation. Existing explicit auth and database configuration is still required; this task does not rewrite .env.

Click **Authorize**, enter the RECUT_DEV_TOKEN value only, without `Bearer`, then **Authorize → Close**. Select an operation, click **Try it out**, enter its path/header/body values and click **Execute**. Begin with GET /api/v1/health (no token needed). Mutation operations write to the configured local database; required Idempotency-Key values follow the schema. Five Control Script operations labelled NOT IMPLEMENTED are contract-only. SWAGGER_ENABLED=false opts out; Supabase auth and NODE_ENV=production disable documentation. Tokens are not embedded in the page or persisted across reloads.

## Allowed Paths

Exact primary paths are declared above. Shared TOOLING authority is limited to installation/lock changes for the two approved plugins; no incidental dependency upgrades.

## Protected Paths

All machine protected paths above are HARD_PROTECTED. Preserve the initial dirty CS-BE-01 task and frozen contracts/DB files. Existing auth verifier and business route semantics are behavior protected.

## Implementation Requirements

Keep documentation at HTTP/app boundaries; core/domain/application remain framework independent. Bundle existing OpenAPI in memory; never hand-edit frozen or generated contracts. Gate public documentation with registered-route metadata, method and actual dev auth; no blanket URL-prefix exemption. Test before runtime code. Package installation may access npm only for the approved dependencies; review manifest/lock deltas. No actual credentials in HTML, logs or evidence.

## Test Contract

Revision 1 ACCEPTED from the human-approved design. Sources: approved scope above; canonical public OpenAPI and delivery annotations; HTTP authentication hook; AUTH-CONTRACT-REPAIR-04 frozen policy; architecture catalog; QA backend testcase workflow. No business-DB writes are expected for documentation requests.

| Case ID | Given / When | Then / DB effects | Mapping |
|---|---|---|---|
| SWG-001 | Dev documentation enabled; GET /docs/ without token | HTML UI and required local JS/CSS are accessible; CSP/no-store; no provisioning/business call | tests/backend-swagger.test.ts |
| SWG-002 | GET /docs/json | OpenAPI 3.1; 26 operations; external refs bundled locally; same-origin server; five contract-only operations visibly labelled; source bytes unchanged | tests/backend-swagger.test.ts |
| SWG-003 | UI initializer requested | Bearer authorization available from schema; no persisted credentials or external validator; no embedded server token | tests/backend-swagger.test.ts |
| SWG-004 | Dev docs enabled; missing/invalid token on business API and lookalike/unregistered docs paths | Existing 401 envelope; valid token still reaches the real health/API boundary; docs access does not invoke verifier/provisioner | tests/backend-swagger.test.ts |
| SWG-005 | Disabled option, production environment or Supabase auth, including explicit documentation=true | Documentation is not public/registered; health remains public and API token requirements unchanged | tests/backend-swagger.test.ts |
| SWG-006 | Canonical composeApp with suite-owned PostgreSQL, fake provider and dev auth; read docs | Actual wiring serves UI/schema without worker/listener on composition or DB row changes from documentation requests | tests/database/backend-swagger.test.ts |
| SWG-007 | Browser on owned ephemeral local app | Render UI; inspect operation/schema; execute health via Try it out; responsive desktop/mobile; zero schema-resolution failure | Browser verification with ignored local evidence |

Baseline before runtime edits: `node --import tsx --test tests/backend-swagger.test.ts` exit1: four meaningful failures (missing /docs returning 401), one existing negative-control PASS. `node --import tsx --test tests/database/backend-swagger.test.ts` initially unavailable because sandbox denied Docker pipe; identical unrestricted run exit1 with real PostgreSQL and expected /docs/ 401 vs 200 (SWG-006 RED). Test teardown corrected to close apps/pool before container after observing an administrator-termination cleanup log; oracle unchanged. SWG-007 browser NOT_RUN. These are source-grounded behavioral RED baselines, distinct from the sandbox setup failure.

Installation: explicit approved plugins locked to @fastify/swagger 9.9.2 and @fastify/swagger-ui 5.2.6 (Fastify 5 compatibility verified from official docs). Install exit0; 23 packages added, one changed; dependency delta reviewed below. Existing Node22.17.1 emits EBADENGINE for testcontainers12.1.0 (requires >=22.22) and undici8.11.2 (requires >=22.19.0); no unsolicited Node/dependency upgrade.

Dependency review: the only existing package version delta is minipass7.1.2→7.1.3, required by new @fastify/static→glob13.0.6 (^7.1.3). This necessary transitive patch supports the explicitly approved Swagger UI install; no existing direct dependency upgraded. No install scripts ran. This is not unrelated dependency hygiene.

## Active teamwork summary

- TASK: BE-SWAGGER-UI-01 / INTEGRATION; one orchestrator, no implementation delegation.
- SUMMARY: Swagger installed and verified through API, real owned PostgreSQL and browser. Independent review PASS after one no-store P3 fix. Product/tooling acceptance complete; task remains PARTIAL only for separate exact DONE lifecycle review.
- FILES CHANGED: Exact allowed runtime/package/test/guide paths; initial dirty tasks/CS-BE-01.md preserved.
- VALIDATION: Focused5/5, final full Node91/91, owned PostgreSQL40/40 and governance135/135, exit0/zero skips. Typecheck/lint/contracts/boundaries/docs/metadata/original-baseline scope/diff pass; browser health200, desktop/mobile and no errors verified. Existing warnings recorded below.
- BLOCKERS: Administrative exact DONE review only; no functional blocker.
- CURRENT-STATE UPDATED: YES, verified Swagger capability, gates, limitation and next step updated in place.

## Verification and review notes

- Focused API baseline4 failures/1 control PASS, then GREEN5/5; owned PostgreSQL baseline meaningful401→200 RED, then GREEN1/1. Full Node91/91 and full isolated PostgreSQL40/40 pass with zero skips. Browser renders OpenAPI3.1, resolves Health schema and Bearer dialog, executes GET health with200 and postgresql body on own port3002; desktop1280/mobile375 have no document overflow, zero browser error logs; temporary viewport reset. No actual credential entered in browser. Screenshot stored outside repository in the task visualization output.
- Typecheck initially found upstream static Swagger document types omit3.1 and a test header union type. Added a local adapter-only type compatibility assertion (wire remains3.1, covered by test) and string normalization of test header. Final typecheck exit0. Lint exit0 with20 pre-existing FE/react-refresh warnings, including ignored review copy. Contracts validate/check and boundaries exit0. Full Node emits existing experimental MockTimers warning.
- Initial docs gate required the exact single Active teamwork summary; corrected metadata prose without policy change. Full governance initially134/135: expanded backend guide violates the existing <=800 estimated-token guard. Moved detailed usage here and retained a concise README link, preserving the seven sections and safety; final guide797 estimated tokens. Final full governance135/135 exit0, zero skips.
- Independent read-only review found one P3: static CSS/JS overrode no-store. Added asset assertion, observed meaningful SWG-001 RED, then scoped documentation onSend preserves no-store; focused5/5 GREEN. Final independent confirmation PASS/no findings. Final source reruns: Node91/91, PostgreSQL40/40, typecheck/lint/contracts/boundaries PASS. No auth exposure or frozen-source change found.
- Completion lifecycle trial: docs checker exit1 at DONE with "Additional task requires lifecycle review: tasks/BE-SWAGGER-UI-01.md". Status PARTIAL records only this administrative limitation; do not weaken checker or invent governance approval. Final independent review confirms P3 fixed and focused5/5 PASS, no remaining findings.

## Stop Conditions

Stop for a new public/auth semantic policy, frozen source modification, dependency major upgrade outside the two plugins, non-owned DB mutation or unclear new product requirement. Complete safe independent work. No changes to docs checker merely to admit DONE.

## Validation Commands

Focused Node API tests; owned PostgreSQL composition test; full npm test; affected Auth/architecture regressions; typecheck, lint, contracts validate/check, boundaries, docs, task metadata/original baseline scope and git diff --check. Render Swagger and execute only read-only health in browser. Record exact exits and warnings. No production build is feature proof.

## Acceptance Criteria

SWG-001..007 verified, documented startup and authorize steps, plugins installed compatibly, no FE/contract/DB/schema/CS-BE changes, API auth preserved and relevant gates pass. Any existing docs lifecycle limitation is disclosed without changing policy or falsely promoting completion.

## Final Report Format

TASK / TYPE / STATUS / SUMMARY / FILES CHANGED (task-local vs initial dirty) / ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES / VALIDATION (actual exits/warnings) / TEST CONTRACT / BASELINE / CASE COVERAGE / BLOCKERS / FOLLOW-UP TASKS / CURRENT-STATE UPDATED.

## Final report — 2026-10-19

- **TASK / TYPE / STATUS:** BE-SWAGGER-UI-01 / INTEGRATION / PARTIAL for administrative lifecycle recognition only; installation and functional acceptance VERIFIED.
- **SUMMARY:** Installed @fastify/swagger9.9.2 and @fastify/swagger-ui5.2.6. Canonical dev backend serves /docs with local assets, bundled immutable OpenAPI3.1, same-origin Try it out and five NOT IMPLEMENTED labels. Registered documentation GET/HEAD only is public in dev outside production; API auth unchanged. No tokens embedded/persisted or external validator. SWAGGER_ENABLED=false opts out.
- **FILES CHANGED:** Eleven task-local paths: tasks/BE-SWAGGER-UI-01.md; server/src/app/server/swagger.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; server/src/app/bootstrap/start-backend.ts; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts; package.json; package-lock.json; server/README.md; docs/report/current-state.md. Initial unrelated untracked tasks/CS-BE-01.md preserved at SHA256 f5f67867cb272079ebc07afa5e598d53c41aace64d4ec2cc298805347c0d190b. Scope baseline captured own new task plus that original dirty path before implementation. No supporting-path expansion.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE; original-baseline scope passes for all eleven paths. No user .env, FE, AI, schema/migration or CS test/runtime change; no Git mutation.
- **VALIDATION:** Install exit0 (ignore-scripts; necessary minipass patch only). Final focused Node5/5; full npm.cmd test91/91; npm.cmd run db:test40/40 on owned PostgreSQL; npm.cmd run test:governance135/135; all exit0 and zero skips. npm.cmd run typecheck, lint, boundaries:check, contracts:validate, contracts:check, docs:check, task metadata/original-baseline scope and git diff --check exit0. Browser used canonical composeApp/fake provider/owned PostgreSQL on temporary loopback3002; actual health HTTP200 with postgresql body; schema and Bearer dialog render; desktop1280/mobile375 without page overflow/error logs. Preview process/container/helper removed after testing. Existing Node engine, MockTimers, twenty react-refresh warnings and Git LF→CRLF warnings retained; none concealed or opportunistically fixed. Initial docs/guide/type issues and review P3 resolved as detailed above. No FE E2E/build/live-AI/shared-Neon run; these are outside this dev-documentation scope.
- **TEST CONTRACT:** Inline revision1 ACCEPTED. **BASELINE:** Node4 behavioral failures plus1 existing control PASS; owned PostgreSQL401-vs200 behavioral RED after separate sandbox-denial setup failure. **CASE COVERAGE:** SWG-001..005 focused HTTP tests PASS; SWG-006 real canonical PostgreSQL composition PASS; SWG-007 rendered browser health/schema/auth/responsive smoke PASS. No required case skipped.
- **BLOCKERS:** Existing docs checker rejects this new task at DONE; PARTIAL docs pass with51 effective Markdown and temporary excess19 above unchanged budget32. Implementation is usable. This task has no governance-policy mutation authority.
- **FOLLOW-UP TASKS:** Narrow exact DONE lifecycle review for BE-SWAGGER-UI-01; do not infer CS-BE-01 G1/G2 approval. User restarts their locally configured dev backend to use /docs on its actual PORT.
- **CURRENT-STATE UPDATED:** YES; affected capability, validation gates, administrative limitation and next step updated after final PASS.
- **EVIDENCE:** Ignored original scope-baseline.json and verification.json under .recut-data/governance/BE-SWAGGER-UI-01; final Node/PostgreSQL/governance/lint logs under .recut-data/tmp/swagger-*.log. External visualization output swagger-health.png records actual browser200. Evidence contains only fixture facts/hashes, no user credentials.
