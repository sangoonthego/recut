---
task_id: AIC-CONTRACT-02
task_type: CONTRACT
owner: SHARED
feature: Additive logical persistence design for approved custom AI connections
status: FROZEN
allowed_paths:
  - tasks/AIC-CONTRACT-02.md
  - database/schema/ai-connections-v1.sql
  - database/schema/ai-connections-v1.dbml
  - database/README.md
  - tests/governance/ai-connections-schema.test.mjs
protected_paths:
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
  - database/migrations/**
  - contracts/**
  - server/**
  - src/**
  - ai/**
  - .env
  - .env.*
contract_mutation: true
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AIC-CONTRACT-01.md
  - .agents/skills/api-contract/SKILL.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/ai-connections-v1.json
  - database/schema/recut-db-v1.sql
  - database/schema/recut-db-v1.dbml
---

# AIC-CONTRACT-02 — Additive logical persistence

## Objective

Translate the user-approved ai-connections-v1-r1 capability into an additive logical persistence design. User approval2026-11-23 “Oke hãy làm cho tôi” authorizes continuing this feature after public contract review; no live data/migration permission is inferred. Existing27-table frozen design remains byte-identical. Use a versioned additive SQL/DBML addendum so historical approvals are not rewritten.

## Context

Human design approval2026-11-24: user selected “Duyệt phương án 9 bảng và triển khai (đề nghị)” in response to the explicit nine-table DB review question. This approves the reviewed additive design and dependent implementation, NOT shared-dev migration or paid provider calls. Approved SQL SHA256 `420FBF812CB8126AF37D342547C1EED69EB1EF5F27455428BD0682455004D7AC`; DBML SHA256 `9A88E7C69AE14D54FC8FDEC644E3FEEBCE6E44565C40646DD3E61156F822048F`. Both include the explicit response_status IS NOT NULL correction. The authority correction below remains historical evidence; this new explicit answer resolves its structural decision.

Public bundle bf73f06d45a963ba0fa56dc3db5daeb3788b2f19ada756d483d5bfee8be55579 is approved. The nine-table SQL/DBML addendum is a PROPOSED design only. The user's public-contract approval and requests to continue do not approve this unseen database structure. The preceding interpretation that all table details were merely already-authorized implementation choices was too broad. No database successor is FROZEN, and these draft files cannot be used as an implementation dependency. No existing table/column/policy is repurposed.

## Audit Before Change

Existing migrations end0008; current tasks/FE/contracts have dirty work. Preserve original hashes using task snapshot before schema/test edits. Existing models users/projects/jobs are referenced via RESTRICT foreign keys; no auth semantic change. Docker initially stopped; no shared DATABASE_URL may be used for tests.

## Scope

Nine new tables: ai_connections, ai_connection_versions, ai_model_catalogs, ai_model_selections, ai_model_tests, ai_project_configs, ai_job_execution_configs, ai_connection_commands, ai_connection_audit. Connection versions/config revisions/observations/selections/Job snapshots/audit are append-only. Commands can transition pending/completed/in_doubt and expire; no raw request bodies/secrets in them. Composite FK identity prevents cross-version catalog/selection and cross-project config/Job mismatches. FK deletion RESTRICT; no cascades or business-table rewrites.

## Allowed Paths

Exact frontmatter. database/README records the addendum's relationship to the unchanged frozen base.

## Protected Paths

Exact frontmatter; old logical model and all accepted migrations immutable.

## Out of Scope

Physical migration, Drizzle implementation, runtime/UI, data writes, paid calls, deployment, legacy credential import, destructive cleanup and extra capabilities.

## Implementation Requirements

Key ciphertext only in connection versions, AES-256-GCM IV12bytes/tag16bytes; AAD version identity and key-version number. Version revision unique per connection. Protocol constrained to two approved values. Catalog result/models shape and test mode/capability outcomes mirror public wire. Selection references catalog and exact connection version. Config has three nullable selection FK columns and unique(project,revision). Job snapshot binds job/project/config/capability/selection/version/model/protocol/adapter/base URL and never plaintext. Only explicit managed Jobs have rows; no row means original legacy behavior, including old queued Jobs. Project lock serializes config publish/enqueue; version/admin locks serialize outbound reservations across processes; no lock held during vendor IO. Command unique actor/operation/resource/key, keyed digest, safe result, durable dispatch marker and bounded expiry. Audit metadata allowlisted by application, encrypted fields prohibited.

## Test Contract

AICD01 exact9tables in SQL/DBML; AICD02 encrypted-only credential storage/crypto bounds; AICD03 reference identity and revision uniqueness; AICD04 enum/mode/state constraints; AICD05 old27-table logical source remains byte-identical; AICD06 every foreign key is RESTRICT and immutable-table physical trigger requirements explicit. Static schema review only; actual SQL execution/concurrency/crypto tests belong to subsequent physical/backend task.

## Stop Conditions

Do not modify base logical models or accepted migrations. Stop dependent physical schema/migration/persistence/Job wiring until the concrete database design is reviewed and approved. Draft static review and approved public-contract freeze verification may continue. No shared DB mutation or schema push. Preserve original baseline.

## Validation Commands

node --test tests/governance/ai-connections-schema.test.mjs; task metadata/snapshot scope; git diff --check. Later physical task must run owned PostgreSQL tests before claiming runtime readiness.

## Acceptance Criteria

Additive design matches approved wire/version/pinning semantics; checks pass, original frozen base unchanged, review hashes recorded. No physical/runtime delivery inferred.

## Final Report Format

Standard task report with exact paths/results/limits/current-state and no independent-review claim unless actually performed.

## Active teamwork summary

Current status2026-11-24: FROZEN following the exact approval recorded above. Draft+base schema checks25/25PASS exit0; correction's new null-status assertion was RED before SQL/DBML repair. SQL execution still belongs to physical integration, not this static proof. Scope uses original manifests with explicit two-task attribution, not replacement baselines. Database README may now register this approved addendum. No existing frozen table, migration or live DB was modified.

2026-11-24 authority correction: status BLOCKED pending explicit DB-design review. Draft comprises two additive SQL/DBML files and static tests; no runtime, Drizzle, migration, existing frozen schema, dependency or DB mutation occurred. Earlier static test result was6/6PASS after5RED/1preservationPASS; that proves only these limited draft assertions, not design approval or SQL execution. Existing base logical files remain byte-identical (newline-normalized) in AICD05. `scripts/check-db-design.mjs` does not exist in this checkout; no execution or PASS of that nonexistent checker is claimed. Actual available governance checks are ai-connections-schema, ai-provider-keys-schema and admin-audit-schema tests.

Review findings: (1) completed command state must explicitly require non-null response_status because SQL CHECK permits UNKNOWN; this draft needs correction before acceptance; (2) job/project, chosen config binding and endpoint/protocol consistency are only physical-trigger obligations in comments, not implemented protection; (3) the addendum has not been registered as an approved logical source in database/README. No weakened checker, echoed success or unrun command is evidence.

Decision proposed: A keeps nine separate tables for connection identity, encrypted versions, catalog observations, selected models, tests, configuration revisions, immutable Job execution configuration, command replay and audit. B redesigns to seven tables by combining connection identity/versions and combining catalog/test observations, retaining other five responsibilities; fewer tables increase mixed-shape/conditional-constraint complexity and require new design validation. Neither permits touching old migrations or shared-dev. A is recommended for explicit FK/lifecycle boundaries; this is a recommendation, not approval.

TASK:AIC-CONTRACT-02; TYPE:CONTRACT; STATUS:BLOCKED. FILES CHANGED in this phase: tasks/AIC-CONTRACT-02.md, database/schema/ai-connections-v1.sql, database/schema/ai-connections-v1.dbml, tests/governance/ai-connections-schema.test.mjs. No protected-path or out-of-scope runtime changes. CONTRACT MODIFICATIONS:draft DB addendum only, not frozen. VALIDATION:limited static results above; physical DB/browser/live NOT_RUN. CURRENT-STATE UPDATED:NO by this task. BLOCKER:unapproved structural DB successor. FOLLOW-UP:explicit review of A or request revision B before persistence/runtime implementation. Original scope/AIC-CONTRACT-02/baseline-20261123.json retained; metadata correction must not be represented as new human approval.
