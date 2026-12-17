# ReCut Database V1

ReCut now has an executable PostgreSQL 18 physical foundation for the 49-table Beauty/Skincare
Generation and Optimizer domain. PostgreSQL stores business state, metadata, provenance, and
lineage; media binaries remain outside the database.

## Source hierarchy

1. `schema/recut-db-v1.dbml` and `schema/recut-db-v1.sql` document the approved logical model.
2. `server/src/shared/database/schema.ts` is the desired Drizzle physical model.
3. `migrations/` is the ordered, immutable deployment ledger.

`AIC-CONTRACT-02` adds the approved nine-table custom AI connection design in
[`schema/ai-connections-v1.sql`](schema/ai-connections-v1.sql) and
[`schema/ai-connections-v1.dbml`](schema/ai-connections-v1.dbml), alongside the unchanged
27-table base. The task records the explicit 2026-11-24 approval and exact hashes.
This logical addendum is not evidence that its physical migration has been applied.

`AIC-DB-APPLY-01` explicitly authorized and applied forward `0009_ai_connections` to the verified
Neon shared-dev endpoint `ep-noisy-snow-b36io6e9` / `neondb` on2026-11-26. The ledger then had 10 rows, and
the first 9 rows and all 27 old-table row counts were unchanged immediately after migration.
Read-only checks matched the9new tables,76columns and17enabled triggers. No sample keys/configs
or test Jobs were inserted. A2026-11-27 follow-up preserved intervening legacy project activity;
it did not roll back business data. Managed mode and credentials depend on the environment.

Under `AIK-CONTRACT-02`, the logical model includes the three AI provider key tables
(`ai_provider_credentials`, `ai_provider_credential_events`, `ai_provider_health`), physically
implemented by forward migration `0008_ai_provider_keys` (with append-only triggers on
`ai_provider_credential_events`).

Never use `drizzle-kit push` for deployment and never rewrite a migration that may have been
applied. Generate forward-only SQL, then review it manually.

## Required migration metadata

Commit the SQL files together with `migrations/meta/_journal.json` and the schema snapshots.
These are deployment inputs, not disposable build caches. A fresh clone cannot run the
Drizzle migrator without the journal. The shared Drizzle snapshot `0009_snapshot.json` includes 36 tables. The active SQL journal also includes
`0010_control_video_runtime` and `0011_design_generation_runtime`, which add 13 module-owned tables.
The application migrator accepts the reviewed legacy checksum for `0009_ai_connections` only at that entry.

ADMIN-DB-01 appends `0006_007_admin_audit_log` as the seventh migration. It adds the
audit table, two indexes and database append-only triggers for UPDATE/DELETE and TRUNCATE.
The six legacy journal entries and snapshots remain unchanged; applying this migration to
Neon shared-dev was a separate ADMIN-DB-APPLY-01 operation, not implied by repository validation.

The original metadata directory was excluded by `.gitignore` and never committed. The restored
six-entry journal uses the SQL introduction commit's timestamp with monotonic offsets; it does
not claim to reconstruct lost local generation timestamps. Existing SQL files are unchanged.
The application migrator validates an applied hash prefix (including unchanged LF/CRLF forms),
keeps the database's recorded timestamps, and uses a temporary compatible journal when needed.
It never updates/deletes applied ledger rows. Unknown/reordered history or pending timestamps
that predate applied history fail before new SQL executes. Resolve those cases from the original
approved metadata; do not reset a populated database or regenerate its historical SQL.

## Table inventory

| Group | Tables | Count |
|---|---|---:|
| Foundation | `users`, `projects`, `assets`, `jobs`, `ai_runs` | 5 |
| Product | `products`, `product_sources`, `product_media`, `product_profile_versions` | 4 |
| Creative | `creative_setup_versions`, `creative_angles`, `scripts`, `script_scenes` | 4 |
| Pattern/reasoning | `patterns`, `pattern_embeddings`, `pattern_retrievals`, `intervention_candidates`, `evidence_items` | 5 |
| Controlled variants | `experiments`, `variants`, `variant_validations`, `renders` | 4 |
| Export | `exports` | 1 |
| Administration | `admin_audit_log` | 1 |
| Custom AI configuration | `ai_connections`, `ai_connection_versions`, `ai_model_catalogs`, `ai_model_selections`, `ai_model_tests`, `ai_project_configs`, `ai_job_execution_configs`, `ai_connection_commands`, `ai_connection_audit` | 9 |
| Legacy AI key management | `ai_provider_credentials`, `ai_provider_credential_events`, `ai_provider_health` | 3 |
| Control Video | `control_video_revocations` | 1 |
| Design Generation | `design_campaigns`, `design_analyses`, `design_visual_profiles`, `design_pinned_references`, `design_generations`, `design_asset_slots`, `design_jobs`, `design_asset_attempts`, `design_asset_versions`, `design_review_events`, `design_content_versions`, `design_idempotency_keys` | 12 |
| **Total** |  | **49** |

Drizzle's migration ledger lives in its own `drizzle` schema and is not a business table.

## Product price and media columns

Forward migration `0006_product_media` (journal entry and `0006_snapshot.json`) keeps the 23-table
inventory unchanged and adds: `products.price_amount` (bigint, 0 to 1,000,000,000,000 smallest unit) and
`products.price_currency` (char(3), uppercase ISO code), with a pair check so both are set or both are null;
`product_media.idempotency_key` (unique per product, format-checked); and the partial unique index
`product_media_one_hero_per_product_idx` (one `hero` row per product). Image bytes stay outside the database:
`assets` rows use `storage_provider = 'other'`, `status` pending then ready, and `checksum` holds the SHA-256 of
the original bytes. The `database/schema/recut-db-v1.{sql,dbml}` logical documents do not yet record these
columns (mirrored under CONTRACT-PRODUCT-MEDIA-02).

Media blob storage is selected by `RECUT_MEDIA_STORAGE=memory|cloudinary` in `composeProductMedia`:
- `RECUT_MEDIA_STORAGE=memory` selects `MemoryMediaBlobStore` for local development without Cloudinary and automated test suites.
- `RECUT_MEDIA_STORAGE=cloudinary` selects `CloudinaryMediaBlobStore` for dev/demo runs and requires `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (missing variables fail fast naming the variable without printing secret values).
- Leaving `RECUT_MEDIA_STORAGE` unset fails fast with instructions to set `memory` or `cloudinary`, except when `NODE_ENV === 'test'`.
- **Privacy & proxy delivery**: images are private (`resource_type: 'image'`, `type: 'authenticated'`, `overwrite: false`, `public_id = recut/<RECUT_ENV|NODE_ENV|'dev'>/<projectId>/<mediaId>`, no eager transformations). Reads fetch private bytes server-side via a short-lived signed download URL and proxy them through `GET /api/v1/product-media/{id}/content`; signed URLs and `CLOUDINARY_API_SECRET` are never returned to clients or logged. Deleting an image removes the `product_media` row and sets the asset to `status = 'deleted'` in one transaction (the row and its `storage_key` are kept), then calls `uploader.destroy` with `invalidate: true` (`"not found"` counts as idempotent success) and finally removes the asset row; a post-commit delete failure keeps the `deleted` row as the durable retry marker and logs `media_blob_orphaned` with `retryPending: true`. Calls are bounded by explicit timeouts (30 s upload and destroy through the SDK `timeout` option, 15 s for the signed-URL download through `AbortSignal.timeout`); a timeout surfaces as HTTP 503 `STORAGE_UNAVAILABLE`.
- **Persistence & Free Plan**: Cloudinary-backed `assets` rows persist `storage_provider = 'other'`, `storage_key = publicId`, and `metadata = { provider: 'cloudinary', publicId, version? }` without any CHECK-constraint or migration change. Only Cloudinary Free Plan features are used (no paid add-ons or transformations). Cloudinary's official plan comparison (https://cloudinary.com/pricing/compare-plans) lists the Free plan "Max image file size" as `10 MB`; no official page found states whether that is 10,000,000 or 10,485,760 bytes (unverified; `PMC-LIVE-002` below measures it). The contract limit stays 10 MiB and any upstream Cloudinary size rejection is mapped to HTTP 413 `MEDIA_TOO_LARGE`.
- **Orphan cleanup and sweeper**: an upload whose blob write fails with anything other than a definitive size/type rejection (for example a timeout), or whose database commit fails, marks the asset `failed`, tries to delete the blob and removes the row only when that delete succeeds. `ProductMediaService.sweepOrphanedBlobs` (no new table or column; state lives in `assets.status` and `assets.metadata`) selects, one row per transaction with `FOR UPDATE SKIP LOCKED`, assets that are `deleted`, `failed`, or `pending` for more than 15 minutes, limited to `asset_type = 'image'`, `storage_provider = 'other'`, `metadata.provider` equal to the active blob provider and no `product_media` reference. It deletes the blob (idempotent) and then the row; a failure records `metadata.purge = { attempts, lastAttemptAt }`, and after 10 attempts it logs `media_blob_purge_gave_up` once and keeps the row without retrying. `ready` assets are never touched. `startBackend` runs it 30 s after start and then every 10 minutes (unref'd timers, batch of 25, failures logged, never blocking start or shutdown); `composeApp` starts no timer.
- **Opt-in live smoke test**: default and CI runs make zero Cloudinary network calls. To run the opt-in live round-trip smoke test (`PMC-LIVE-001`: upload tiny PNG -> read back & verify SHA-256 -> delete -> confirm gone) locally with valid `.env` credentials:
  `RECUT_LIVE_CLOUDINARY=1 node --env-file=.env --import tsx --test tests/product-media-cloudinary.test.ts`
- **Opt-in free-plan size diagnostic** (`PMC-LIVE-002`, owner-run, needs both flags): uploads a valid uncompressed noise PNG of about 10,224,000 bytes (between 10 MB decimal and 10 MiB) through the adapter, prints one line `PMC-LIVE-002 diagnostic: size=... outcome=accepted` (and verifies the SHA-256 round trip) or `outcome=rejected-as-MEDIA_TOO_LARGE`, and always deletes what it uploaded. Both outcomes pass; the printed line is the evidence.
  `RECUT_LIVE_CLOUDINARY=1 RECUT_LIVE_CLOUDINARY_LARGE=1 node --env-file=.env --import tsx --test tests/product-media-cloudinary.test.ts`

## Neon shared development database

[NEON-DEV-01](README.md#neon-shared-development-database) established the private local connection;
[NEON-DB-01](README.md#neon-shared-development-database) initialized project `tiny-pond-22967474`, branch `shared-dev`
(`br-sweet-boat-b3p9u3p9`, endpoint `ep-noisy-snow-b36io6e9`), database `neondb`. PostgreSQL 18.7 and
installed pgvector 0.8.6 are verified. Earlier, ADMIN-DB-APPLY-01 applied `0006_007_admin_audit_log`
on 2026-10-31 (`xmin 27651`, leaving `0000`–`0005` ledger rows intact at `xmin 6147`). On 2026-11-16,
`0007_product_media` and `0008_ai_provider_keys` were applied to `shared-dev` out-of-process in one
transaction (`xmin 35841`); because both migrations are additive-only and the branch was kept without
rollback, AIK-DB-APPLY-01 performed an independent read-only verification on 2026-11-18 confirming
all nine migrations and their exact ledger hashes/order match the repository. Independent read-only
verification matches 27 business tables, 313 columns, 27 primary keys, 56 RESTRICT foreign keys, ten
uniques, 72 checks, 22 explicit indexes (including partial unique
`product_media_one_hero_per_product_idx`), and both the `admin_audit_log` and
`ai_provider_credential_events` append-only triggers, enabled.
At that schema verification, existing row counts (`users=1`, `projects=2`, `products=2`, `product_sources=2`,
`product_profile_versions=2`, `creative_setup_versions=2`, `jobs=2`, `ai_runs=2`) were intact and
`admin_audit_log`, `ai_provider_credentials`, `ai_provider_credential_events`, and `ai_provider_health`
were empty (`0` rows); no PUBLIC business-table grants were added and no production SQL was executed.
Subsequently on 2026-11-18 under `AIK-SEED-01`, manual-testing sample data was seeded on `shared-dev`
through application write paths without altering existing rows: dev owner `00000000-0000-4000-8000-000000000001`
was promoted to `admin`, three sample users (`seed-aik-*@placeholder.recut.invalid`, one `disabled`),
two `[SEED]` projects/products, two sample `PRODUCT_PROFILE` jobs (one `fake` `SUCCEEDED`, one `qwen`
`FAILED_RETRYABLE` `AI_PROVIDER_NOT_CONFIGURED`), and three `openai` key-history events (`verify: false`,
`0` active keys remaining in `ai_provider_credentials`) were added. The `admin_audit_log` rows (`2`)
and `ai_provider_credential_events` rows (`3`), along with their referenced users, are permanent on
`shared-dev` due to append-only triggers and `RESTRICT` foreign keys.
This is shared-development schema readiness, not staging/production or complete application E2E.

The application `.env` keeps its pooled `DATABASE_URL` with `sslmode=verify-full`; its pool/timeouts
and `POSTGRES_*` local Compose values are unchanged. Bootstrap used an authoritatively verified
branch-specific direct URL only in the migration process's environment, never in a committed file.
Credentials were not printed or persisted. Normal migration tooling reads whichever DATABASE_URL
is loaded; it does **not** independently validate Neon branch identity or serialize external runners.
Do not run `db:migrate` blindly against the active shared target. Future migration/data work needs
its own approved task, direct target verification, preflight and recovery review; never use push/reset.

### After pulling code that contains migration 0008

1. On a local Compose database, start PostgreSQL with `npm run db:up`, set an explicit loopback
   `DATABASE_URL` (`127.0.0.1` or `localhost`) for the command, run `npm run db:migrate`, then
   verify 27 tables with `npm run db:inspect`.
2. On Neon `shared-dev` (`br-sweet-boat-b3p9u3p9`, `ep-noisy-snow-b36io6e9`), migrations `0007` and
   `0008` are already applied (verified read-only on 2026-11-18 under `AIK-DB-APPLY-01`), so no
   migration step is needed and `npm run db:inspect` expects 27 tables; still **never** run
   `npm run db:migrate` when `DATABASE_URL` points to Neon.
3. By design, `UPDATE`, `DELETE`, and `TRUNCATE` on `ai_provider_credential_events` are rejected
   by database triggers (`ai_provider_credential_events is append-only`).

### After pulling code that contains migration 0006

1. Run `npm install`. Do not use `npm ci`: the lockfile is currently out of sync. Do not commit a lockfile change this produces.
2. Keep your `.env`; do not copy `.env.example` over it. It needs `AUTH_MODE=dev` and a `RECUT_DEV_TOKEN` of at least 24 characters.
3. On Neon shared-dev, do not migrate: 0006 is already applied. Run `npm run db:inspect` and expect 24 tables.
4. On a local Compose database, run `npm run db:up`, `npm run db:migrate`, then `npm run db:inspect`.

| What you see | Meaning | What to do |
|---|---|---|
| `Public table inventory mismatch`, Expected lacks `admin_audit_log` | Your code predates 0006 | Pull |
| `Public table inventory mismatch`, Expected has `admin_audit_log`, found lacks it | That database has not applied 0006 | Local: run `db:migrate`. Neon: tell the repo owner |
| `Migration history is ahead of or inconsistent with this checkout` | Your code is older than the database | Pull |
| `relation "admin_audit_log" does not exist` | The database in use has not applied 0006 | As above |
| 403 from an admin API | The account is not an admin. This is correct; the repo owner grants admin separately | Nothing |
| `truncate users` or deleting an audit row is rejected | By design: `admin_audit_log` is append-only, and users with audit rows cannot be deleted | Do not bypass it |

`npm run db:inspect` is read-only and loads `.env`; its table/version output is not a replacement
for relational/ledger validation. Never run ordinary E2E or mutation-capable checks on shared-dev.
Existing `db:test` owns an isolated Testcontainers URI, but requires Docker availability. Backend
`main.ts` provisions the development owner and runs job recovery/dispatch; it is not a read-only smoke.
NEON-DB-01 used repository reads and Fastify GET injection in read-only transactions without workers.

The ignored owner-restricted `.env.local-postgres.neon-dev-01.backup` remains recoverable. Restore
only its DATABASE_URL when newer unrelated settings must survive; copying the whole backup would
replace those settings. The local setup below is for Compose: do not overwrite an existing Neon
`.env` with the example. Local bearer authentication remains development-only; schema bootstrap
does not authorize Auth, provider activation, services, deployment or new workflow behavior.

## Local setup

Requirements: Node dependencies installed, Docker Desktop running, and enough free disk space
for the pinned `pgvector/pgvector:0.8.6-pg18-bookworm` image.

```powershell
Copy-Item .env.example .env
# Replace the example password in .env with a local-only password.
npm run db:up
npm run db:migrate
npm run db:inspect
```

The Compose service binds only to `127.0.0.1`, persists data in the named
`recut_postgres_data` volume, and exposes PostgreSQL on `POSTGRES_PORT` (default `5432`).
The app uses a bounded `node-postgres` Pool configured by `DATABASE_POOL_MAX`,
`DATABASE_IDLE_TIMEOUT_MS`, and `DATABASE_STATEMENT_TIMEOUT_MS`.

Useful commands:

```text
npm run db:up          Start PostgreSQL+pgvector
npm run db:down        Stop services without deleting the volume
npm run db:logs        Follow PostgreSQL logs
npm run db:generate    Generate a reviewed forward migration from Drizzle schema changes
npm run db:check       Validate the migration journal
npm run db:migrate     Apply pending migrations
npm run db:inspect     Verify PostgreSQL, pgvector, and the exact 27-table inventory
npm run db:test        Run isolated Testcontainers integration tests
```

`db:reset:local` is deliberately guarded. It refuses non-local hosts and database names that
do not end in `_dev` or `_test`, and also requires
`RECUT_CONFIRM_LOCAL_DB_RESET=<exact_database_name>`. It drops the target schemas and therefore
must never be run against data that needs to be retained.

## DBeaver

Create a PostgreSQL connection using host `127.0.0.1`, the configured `POSTGRES_PORT`, database
`POSTGRES_DB`, and the local username/password from `.env`. Keep SSL disabled for this loopback
development container only. The application password must not be committed or pasted into docs.

## Resolved design blockers

- **Project/Product:** the dependent relationship is `products.project_id -> projects.id`.
  `products.project_id` is unique and not null, enforcing one product per project in V1.
- **Idempotency:** project creation is unique on `(owner_user_id, idempotency_key)`; job commands
  are unique on `(project_id, job_type, idempotency_key)`. Replays return the existing record only
  when the canonical input matches; different input raises a conflict.
- **Vector:** migration `004_pattern_reasoning` creates pgvector. The column remains unsized
  `vector` while each row enforces `vector_dims(embedding) = embedding_dim`. No ANN index exists
  until the embedding model/dimension and retrieval benchmark are approved.
- **Identity/time:** UUIDv4 values are generated by application code. Database timestamps use
  `timestamptz`; application mappings use JavaScript `Date` with UTC semantics.

All business foreign keys use `ON DELETE RESTRICT` to preserve versioned artifacts and lineage.
JSONB is reserved for flexible snapshots/provenance; relational invariants remain columns,
constraints, and indexes.

## Repository and async boundaries

`server/src/modules/foundation/application/ports/repository.ts` and `server/src/modules/product-profile/repository.ts`
are persistence contracts. Their PostgreSQL adapters back the Fastify Product Profile runtime; the
older file repository is retained only for legacy foundation regression tests. Frontend and AI
capability code never import Drizzle or `pg` directly.

The `jobs` table is the durable business job record. pg-boss wiring is intentionally deferred to
the worker phase; its future queue tables do not replace ReCut job identity, ownership, or status.

Creative Angle uses existing `creative_angles` batch/rank/setup/AI-run references; structured
candidate content and Profile context live in validated immutable AI input/output snapshots.
Rank is display position only. Project locks serialize acceptance, completion and ONE confirmation;
historical selected batches remain unchanged. No migration was required for this vertical slice.
Direct SQL bypasses these application invariants and is not an approved business write interface.

See [pipeline semantics](../docs/product/pipeline-contract.md),
[architecture](../docs/architecture/app-architecture.md), and
[API conventions](../contracts/README.md#api-conventions).

<a id="db-safety"></a>

## DB safety

Inherit [root rules](../AGENTS.md). Read [Database V1](README.md), the
[technology stack](../docs/engineering/tech-stack.md), and the
[pipeline contract](../docs/product/pipeline-contract.md) before schema work.

Use [execution policy](../tasks/README.md#execution) for directly related isolated
fixtures/test-tool repairs. Destructive data operations, rewriting accepted migrations or new DB
semantics require exact authorization; supporting changes cannot bypass those HARD_STOP boundaries.

Read [code organization](../docs/architecture/app-architecture.md#placement-and-imports). DB schema is not public API;
Drizzle rows are not domain models. Map row/domain/public DTO/AI representations explicitly.
Accepted historical migrations are immutable; approved schema changes require forward migrations
and real DB tests. No destructive migration without explicit authorization. Architecture governance
does not authorize changing business table definitions or Database V1 semantics.

- `schema/recut-db-v1.dbml` and `.sql` document the approved logical model; the Drizzle
  schema is the desired physical model and immutable SQL migrations are deployment history.
- Never rewrite a migration that may have been applied. Generate a forward migration, then
  manually review PostgreSQL constraints, indexes, extension SQL, and delete behavior.
- Keep all business foreign keys `ON DELETE RESTRICT` unless retention requirements explicitly
  authorize a different policy. Approved/versioned lineage is never silently cascaded away.
- Application code creates UUIDv4 identifiers. Store time as `timestamptz` and use UTC semantics.
- Keep flexible snapshots/provenance in JSONB; relational invariants and query keys stay typed.
- Do not add a pgvector ANN index or lock `vector(D)` until an embedding model, dimension,
  corpus size, and retrieval benchmark are approved.
- Local reset tooling must verify localhost, a `_dev`/`_test` database name, and an exact
  confirmation variable. Never run destructive reset commands against shared/production data.
- Database integration tests use the pinned PostgreSQL+pgvector image and must cover migrations,
  foreign keys, uniqueness, idempotency, version history, transactions, and restart durability.

<a id="historical-schema-evidence"></a>

## Historical schema evidence

Audit date: 2026-09-28. Scope: the six PostgreSQL tables used by the Product Profile vertical slice.

Method: compared `server/src/shared/database/schema.ts` with immutable migrations `0000_001_foundation.sql` and `0001_002_product.sql`, then ran `db:migrate`, `db:inspect`, and the PostgreSQL Testcontainers suite against PostgreSQL 18 + pgvector.

| Table | Drizzle ↔ migration | Runtime | Impact/action |
|---|---|---|---|
| `products` | MATCH: UUID PK, unique/restrict `project_id`, nullable identity columns, UTC timestamps | VERIFIED | No migration |
| `product_sources` | MATCH: typed source metadata, JSONB raw payload, restrict ownership/product FKs, index | VERIFIED | Stores versioned Product input snapshots; no migration |
| `product_media` | MATCH: Product/Asset restrict FKs, role/sort checks, unique pair | VERIFIED | Not used for uploads in this slice |
| `product_profile_versions` | MATCH: immutable `(product_id, version_no)`, JSONB facts, AI run/confirmation lineage | VERIFIED | No migration |
| `jobs` | MATCH: lifecycle/stage checks, scoped idempotency, attempts, JSONB payload/result, timestamps | VERIFIED | Durable business job; in-process dispatcher remains a limitation |
| `ai_runs` | MATCH: provider/model/prompt snapshots, JSONB IO/config, status/latency/error, Job/Project lineage | VERIFIED | No migration |

Observed runtime: PostgreSQL 18.6, pgvector 0.8.6, exactly 23 public business tables, six applied Drizzle migrations. No unexplained drift or destructive repair was found.
