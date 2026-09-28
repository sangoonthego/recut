# OpenAPI sources

Purpose: own the public FE↔BE API and internal BE↔AI capability descriptions.

- `public.json` is the source for browser-visible resources; it must not expose database rows, provider payloads, prompts, or secrets.
- `internal-ai.json` describes structured capability IO and is not a deployed public route.
- Both depend on `../schemas/foundation.json`; generated TypeScript lives in `../generated/` and must never be hand-edited.
- Allowed direction: requirements/domain semantics → OpenAPI/JSON Schema → generated types → BE/AI/FE.
- Validate, generate, and drift-check with `npm run contracts:validate`, `npm run contracts:generate`, and `npm run contracts:check`.

Forbidden: code-first shadow DTOs, persistence fields in public responses, or relaxing schemas to hide invalid implementation output.
