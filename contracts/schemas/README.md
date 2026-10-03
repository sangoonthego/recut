# Runtime schemas

Purpose: own JSON Schema definitions shared by public transport and internal AI boundaries.

- Ajv validation in `../runtime.ts` is authoritative at runtime; generated TypeScript is compile-time support only.
- Product Intelligence output is untrusted until it passes schema validation and backend evidence/business checks.
- This folder does not own persistence, job transitions, provider execution, or UI view models.
- Keep schemas provider-neutral and reject unknown properties at controlled boundaries.
- Tests must cover valid fixtures and malformed/unsupported output.

Forbidden: provider SDK objects, API keys, raw prompts, or database-specific columns in public definitions.

`contracts:validate` eagerly compiles all shared definitions and OpenAPI schema roots; runtime
validation still checks payloads at the existing boundaries. See the
[API/data foundation](../../docs/architecture/api-contract-foundation.md) for representation mapping,
optional/null rules and the limits of mechanical validation.

Control Script V1 definitions share this existing foundation (no new runtime loader). Closed script,
scene, command and approved snapshot shapes are distinct from application invariants: ordering,
millisecond precision, full duration, evidence, safety, context and optimistic revision checks belong
to future BE/AI implementations. Decimal seconds deliberately avoid floating-point `multipleOf`.
See [semantics](../../docs/product/control-script-contract.md),
[fixtures](../fixtures/control-script-v1.json) and [freeze manifest](../frozen/control-script-v1.json).
