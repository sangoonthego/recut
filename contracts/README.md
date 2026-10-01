# Canonical contracts

- `openapi/public.json`: FE ↔ BE HTTP API, OpenAPI 3.1.
- `openapi/internal-ai.json`: BE ↔ AI capability IO; in-process transport, not HTTP routes.
- `schemas/foundation.json`: shared JSON Schema definitions; runtime Ajv validation.
- `generated/`: generated TypeScript types, never a competing source.

```text
npm run contracts:validate
npm run contracts:generate
npm run contracts:check
```

Requirement → schema/spec → validation → generated types → BE → AI if affected →
FE → tests → documentation. Removing/renaming fields, changing meaning, making inputs
required or changing lifecycle semantics requires an explicit compatibility/version plan.
Do not update snapshots to hide unexplained drift.

The Product/Profile surface owns Product create/read/update, durable Profile generation,
project-scoped recovery state, immutable Profile reads, confirmation, and Job observation/retry.
Provider internals and database representation remain private.

Creative Setup owns read/save/confirm version state. Creative Angle owns project state,
async generate and ONE confirm; shared Job read/retry/cancel handles both Product Profile and
Creative Angle. Internal `creative-angle-generation` input snapshots confirmed Profile/Setup;
closed output requires exactly three explained candidates, grounding and simulation provenance.
The angle-set artifact reference uses the first persisted candidate identity plus batch version;
positions do not represent quality ranks.

See [API conventions](../docs/engineering/api-contract.md) for endpoints, async jobs,
errors, DTO mapping, security and limits. Generated types are compile-time support,
not a replacement for server-side validation.
