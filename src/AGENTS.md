# Frontend scope

Inherit [root rules](../AGENTS.md). Read [design usage](../docs/engineering/design-system.md)
and [architecture](../docs/architecture/app-architecture.md). For dependency or integration
choices, read the [technology stack](../docs/engineering/tech-stack.md).

- Keep existing feature/page ownership; extract shared code only for real reuse.
- Import generated public DTOs through src/api; no internal AI/server/provider imports.
- Keep local view state separate from authoritative API snapshots. The current demo
  is local by design; never silently replace it or add a second global state system.
- Async UI must distinguish queued/running/retryable/final/cancelled, recover by job ID,
  and avoid treating animated progress as business success.
- Preserve current semantic theme and shared shadcn/media components.
- Audit route, store partialization, fixtures and selected versions before changing flow.
- Contracts/generated files are protected; follow the canonical contract workflow.
- Run lint/typecheck/build and affected tests. For meaningful UI edits, perform responsive
  light/dark visual and interaction QA; do not claim a build proves visual correctness.
