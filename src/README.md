# Frontend

Purpose: render ReCut workflows and call only the generated public API boundary.

TanStack Query owns API-backed Product/Profile/job snapshots. Zustand remains for client-local UI and the intentionally separate legacy demo; API-backed routes must not mirror authoritative Product/Profile entities into it. `src/api/` owns transport and query integration; components/pages own presentation and temporary edits.

Frontend code must not import server, database, internal AI, provider, or secret configuration. Validate with lint, typecheck, frontend tests, build, and Playwright for integrated flows.
