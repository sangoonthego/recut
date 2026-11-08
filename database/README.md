# ReCut Database V1

ReCut now has an executable PostgreSQL 18 physical foundation for the 23-table Beauty/Skincare
Generation and Optimizer domain. PostgreSQL stores business state, metadata, provenance, and
lineage; media binaries remain outside the database.

## Source hierarchy

1. `schema/recut-db-v1.dbml` and `schema/recut-db-v1.sql` document the approved logical model.
2. `server/src/shared/database/schema.ts` is the desired Drizzle physical model.
3. `migrations/` is the ordered, immutable deployment ledger.

Never use `drizzle-kit push` for deployment and never rewrite a migration that may have been
applied. Generate forward-only SQL, then review it manually.

## Required migration metadata

Commit the SQL files together with `migrations/meta/_journal.json` and the schema snapshots.
These are deployment inputs, not disposable build caches. A fresh clone cannot run the
Drizzle migrator without the journal. The latest `0005_snapshot.json` is the generated
baseline for the approved 23-table model, so future generation does not recreate those tables.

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
| **Total** |  | **23** |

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
- **Privacy & proxy delivery**: images are private (`resource_type: 'image'`, `type: 'authenticated'`, `overwrite: false`, `public_id = recut/<RECUT_ENV|NODE_ENV|'dev'>/<projectId>/<mediaId>`, no eager transformations). Reads fetch private bytes server-side via a short-lived signed download URL and proxy them through `GET /api/v1/product-media/{id}/content`; signed URLs and `CLOUDINARY_API_SECRET` are never returned to clients or logged. Deleting an image commits DB row removal first and then calls `uploader.destroy` with `invalidate: true` (`"not found"` counts as idempotent success; a post-commit delete failure logs `media_blob_orphaned` with `retryPending: true`).
- **Persistence & Free Plan**: Cloudinary-backed `assets` rows persist `storage_provider = 'other'`, `storage_key = publicId`, and `metadata = { provider: 'cloudinary', publicId, version? }` without any CHECK-constraint or migration change. Only Cloudinary Free Plan features are used (no paid add-ons or transformations). Official Cloudinary Free Plan documentation specifies a `10 MB` (`10,485,760` bytes = 10 MiB) max single image upload size; any upstream Cloudinary size rejection is mapped to HTTP 413 `MEDIA_TOO_LARGE`.
- **Opt-in live smoke test**: default and CI runs make zero Cloudinary network calls. To run the opt-in live round-trip smoke test (`PMC-LIVE-001`: upload tiny PNG -> read back & verify SHA-256 -> delete -> confirm gone) locally with valid `.env` credentials:
  `RECUT_LIVE_CLOUDINARY=1 node --env-file=.env --import tsx --test tests/product-media-cloudinary.test.ts`

## Neon shared development database

[NEON-DEV-01](README.md#neon-shared-development-database) established the private local connection;
[NEON-DB-01](README.md#neon-shared-development-database) initialized project `tiny-pond-22967474`, branch `shared-dev`
(`br-sweet-boat-b3p9u3p9`), database `neondb`. PostgreSQL 18.6 and installed pgvector 0.8.6 are
verified. All six accepted migrations and their exact ledger hashes/order match the repository.
Independent read-only verification matches 23 business tables, 275 columns, 23 primary keys,
52 RESTRICT foreign keys, nine uniques, 46 checks and 18 explicit indexes (50 including key indexes).
No business data was seeded, no PUBLIC business-table grants added and no production SQL executed.
This is shared-development schema readiness, not staging/production or complete application E2E.

The application `.env` keeps its pooled `DATABASE_URL` with `sslmode=verify-full`; its pool/timeouts
and `POSTGRES_*` local Compose values are unchanged. Bootstrap used an authoritatively verified
branch-specific direct URL only in the migration process's environment, never in a committed file.
Credentials were not printed or persisted. Normal migration tooling reads whichever DATABASE_URL
is loaded; it does **not** independently validate Neon branch identity or serialize external runners.
Do not run `db:migrate` blindly against the active shared target. Future migration/data work needs
its own approved task, direct target verification, preflight and recovery review; never use push/reset.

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
npm run db:inspect     Verify PostgreSQL, pgvector, and the exact 23-table inventory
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
