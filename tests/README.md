# Test suites

Purpose: verify boundary contracts and observable behavior with isolated data.

- Root `*.test.ts`: domain, contracts, mappings, provider selection, and legacy foundation regression.
- `database/`: PostgreSQL 18 + pgvector Testcontainers integration.
- `frontend/`: Vitest/jsdom TanStack Query behavior.
- `e2e/`: Playwright against Fastify, PostgreSQL, and the production frontend bundle.

Tests must not use production data or credentials. A build is not a substitute for DB/browser checks; failures must not be hidden by snapshot updates.

Behavioral backend tasks follow the [Test Contract workflow](../docs/quality/backend-test-contract.md).
Prepare source-grounded scenarios and Case-ID tests before implementation; record their baseline
and final results in the active task. Mutation fixtures must be isolated, never the shared Neon
DATABASE_URL. Existing meaningful GREEN tests protect preserved behavior; missing setup is not RED.

Creative Angle adds root contract/policy/provider/HTTP tests, real PostgreSQL batch/ONE selection/
history/stale-context/retry concurrency, frontend rendering and mutation/error coverage, and a
production-bundle browser scenario for generation → hard reload → explicit confirmation →
hard reload. Browser captures both themes at four responsive sizes. Vitest uses automatic JSX
runtime, matching the application build, for real page component tests.

Error-path coverage is split by boundary: frontend tests exercise safe body parsing, content types, empty/truncated responses, network/abort/timeout classification and Vietnamese mapping; root tests verify Fastify sanitization, request IDs, typed repository errors and the Vite proxy fallback; database tests retain persistence and recovery guarantees. Assertions must reject raw browser, Ajv/schema, SQL and provider messages in public/UI output.
