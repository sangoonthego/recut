# OpenAPI sources

Purpose: own the public FE↔BE API and internal BE↔AI capability descriptions.

- `public.json` is the source for browser-visible resources; it must not expose database rows, provider payloads, prompts, or secrets.
- `internal-ai.json` describes structured capability IO and is not a deployed public route.
- Both depend on `../schemas/foundation.json`; generated TypeScript lives in `../generated/` and must never be hand-edited.
- Allowed direction: requirements/domain semantics → OpenAPI/JSON Schema → generated types → BE/AI/FE.
- Validate, generate, and drift-check with `npm run contracts:validate`, `npm run contracts:generate`, and `npm run contracts:check`.

Forbidden: code-first shadow DTOs, persistence fields in public responses, or relaxing schemas to hide invalid implementation output.

The [API/data foundation](../../docs/architecture/api-contract-foundation.md) records the actual
21 public operations, three internal capabilities, consumer tracing and compatibility/legacy limits.
It is boundary guidance, not a second executable schema or historical freeze approval.

CS-CONTRACT-01 adds five Control Script public operations and one internal capability, marked
`x-recut-delivery.status=contract-only`: these are frozen contract surfaces, not deployed endpoints.
The [manifest](../frozen/control-script-v1.json) pins semantic revisions; the
[feature SOT](../../docs/product/control-script-contract.md) defines edits/versioning/stale context.
Generated types do not activate routes/providers. Preserve all 21 implemented route/auth checks;
only the five digest-bound new operations may be absent during independent implementation.
