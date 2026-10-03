# Frontend scope

Inherit [root rules](../AGENTS.md). Read [design usage](../docs/engineering/design-system.md)
and [architecture](../docs/architecture/app-architecture.md). For dependency or integration
choices, read the [technology stack](../docs/engineering/tech-stack.md).

Follow [execution policy](../docs/architecture/agent-execution-policy.md): independently repair
affected FE tests/fixtures and non-production harness/config inside approved intent, recording
necessary support. HARD_STOP for new workflow, auth/security or public contract decisions;
support is not authority to implement backend/AI behavior.

Read [code organization](../docs/architecture/code-organization.md) and the owning module README
before adding/moving source. TARGET is Feature-first / Feature-Sliced-lite: feature UI/pages →
`features/<feature>/ui` and `pages`; Query → `queries`; generated public API adaptation → `api`;
pure models/rules → `model` (optional pure domain/application only for complex features).
Generic browser/HTTP tech → `infrastructure`; reused business-neutral UI/lib/config → `shared`.
Existing flat paths are LEGACY_PLACEMENT; migrate only in approved material work, no mass moves.
No server/DB/provider access, duplicate OpenAPI DTOs, authoritative server state in Zustand,
business-specific shared dumping, cross-feature cycles or unapproved deep imports. Intentional
feature indexes expose public surfaces. Run `boundaries:check`; it does not replace semantic review.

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
