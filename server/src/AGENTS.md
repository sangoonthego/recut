# Backend source organization

Inherit [root](../../AGENTS.md) and [backend rules](../AGENTS.md). Before creating/moving code,
read [code organization](../../docs/architecture/code-organization.md) and the module README.
Use [execution policy](../../docs/architecture/agent-execution-policy.md) for documented support
and routine repairs; the local inward-dependency rules remain unchanged.

TARGET: Modular Monolith + Clean Architecture / Hexagonal (Ports & Adapters).
Domain entities/invariants → `modules/<m>/domain`; use cases/orchestration → `application`;
repository/provider interfaces → `application/ports`; Fastify → `adapters/inbound/http`;
PostgreSQL repositories → `adapters/outbound/persistence`; AI implementations → `outbound/ai`;
external/Python adapters → `outbound/external`; generic DB/OpenAI/queue/config clients →
`infrastructure`; composition → `app`; small neutral pure types → `shared/kernel`.

Domain has no framework/infrastructure/generated transport types. Application knows local ports,
not concrete SQL/provider/HTTP/S3 implementations. Inbound maps DTOs and invokes core; outbound
implements ports. No SQL/business rules in route handlers, raw Drizzle rows as DTOs, infrastructure
business-lifecycle decisions, deep cross-module imports/cycles or confirmed-state mutation outside
approved core rules. Intentional public indexes must not export everything or leak private types.

Current modules/workflows/integrations/shared remain LEGACY_PLACEMENT, including generated-type
repository snapshots. New canonical paths obey target rules; no source migration without an
approved material task. Run boundaries/contracts and affected tests, including ownership,
idempotency, recovery and real DB gates where relevant. Passing checks does not authorize new intent.
