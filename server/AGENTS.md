# Backend scope

Inherit [root rules](../AGENTS.md). Read [API conventions](../docs/engineering/api-contract.md)
and [runtime sequences](../docs/architecture/app-architecture.md). For runtime, persistence,
queue or auth choices, read the [technology stack](../docs/engineering/tech-stack.md).

Follow [execution policy](../docs/architecture/agent-execution-policy.md) for routine implementation,
test and local-tool repairs. Record support; HARD_STOP for unauthorized destructive data/migration,
auth semantics, secrets, breaking contracts or other new product decisions. No approval pause for
intent-preserving test isolation or stale fixtures.

- HTTP handles transport/auth/validation; workflows orchestrate; domain modules enforce invariants.
- Use generated public/internal DTOs. Map private owner/storage fields rather than leaking records.
- Enforce ownership, approved versions, one intervention/change, locks and lineage server-side.
- Validate AI schema then business meaning before persistence; integration adapters own provider calls.
- Persist job acceptance/idempotency atomically. Retry reuses ID; immutable artifacts append versions.
- Keep repository changes transactional. Local file storage is single-process only; do not call it production DB.
- No new provider/framework/DB, schema changes or migrations outside the task's authorization.
- Run contracts checks, lint, typecheck, tests, ai:check and boundaries:check.
  Cover cross-owner access, duplicate commands, interrupted jobs and invalid AI output.
