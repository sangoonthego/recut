# Product Profile schema audit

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
