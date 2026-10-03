# Frontend

Purpose: render ReCut workflows and call only the generated public API boundary.

TanStack Query owns API-backed Product/Profile/job snapshots. Zustand remains for client-local UI and the intentionally separate legacy demo; API-backed routes must not mirror authoritative Product/Profile entities into it. `src/api/` owns transport and query integration; components/pages own presentation and temporary edits.

Frontend code must not import server, database, internal AI, provider, or secret configuration. Validate with lint, typecheck, frontend tests, build, and Playwright for integrated flows.

## Current and target placement

CURRENT VERIFIED: flat pages/components/hooks/api/layout/store; no target feature tree migration.
[Code organization](../docs/architecture/code-organization.md) defines Feature-first / Feature-Sliced-lite:
app composition, feature model/api/queries/ui/pages, neutral shared and technical infrastructure.
These paths are LEGACY_PLACEMENT / TODO MIGRATE when materially touched under an approved task.
New code uses target paths now; no mass moves or authoritative Zustand cache.
