# Test suites

Purpose: verify boundary contracts and observable behavior with isolated data.

- Root `*.test.ts`: domain, contracts, mappings, provider selection, and legacy foundation regression.
- `database/`: PostgreSQL 18 + pgvector Testcontainers integration.
- `frontend/`: Vitest/jsdom TanStack Query behavior.
- `e2e/`: Playwright against Fastify, PostgreSQL, and the production frontend bundle.

Tests must not use production data or credentials. A build is not a substitute for DB/browser checks; failures must not be hidden by snapshot updates.
