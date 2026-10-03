# Database scope

Inherit [root rules](../AGENTS.md). Read [Database V1](README.md), the
[technology stack](../docs/engineering/tech-stack.md), and the
[pipeline contract](../docs/product/pipeline-contract.md) before schema work.

Use [execution policy](../docs/architecture/agent-execution-policy.md) for directly related isolated
fixtures/test-tool repairs. Destructive data operations, rewriting accepted migrations or new DB
semantics require exact authorization; supporting changes cannot bypass those HARD_STOP boundaries.

Read [code organization](../docs/architecture/code-organization.md). DB schema is not public API;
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
