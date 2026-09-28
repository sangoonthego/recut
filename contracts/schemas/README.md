# Runtime schemas

Purpose: own JSON Schema definitions shared by public transport and internal AI boundaries.

- Ajv validation in `../runtime.ts` is authoritative at runtime; generated TypeScript is compile-time support only.
- Product Intelligence output is untrusted until it passes schema validation and backend evidence/business checks.
- This folder does not own persistence, job transitions, provider execution, or UI view models.
- Keep schemas provider-neutral and reject unknown properties at controlled boundaries.
- Tests must cover valid fixtures and malformed/unsupported output.

Forbidden: provider SDK objects, API keys, raw prompts, or database-specific columns in public definitions.
