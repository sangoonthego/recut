# Project structure and vocabulary

> SOT: physical boundaries and vocabulary mapping.
> Runtime sequences: [application architecture](../architecture/app-architecture.md).

## Verified baseline

Before this foundation, ReCut was a React/Vite/TypeScript UI with Zustand-persisted
demo state. `server/` was empty; there were no API routes, provider calls, database,
queue or automated test script. Supabase/Zod dependencies were not an existing
contract system. No SRS or `docs/03-system-design/` was present in the audited tree.

## Current boundaries

| Location | Responsibility |
|---|---|
| `src/App.tsx`, `src/layout/`, `src/pages/` | Existing routes, shell and workflow UI; retained |
| `src/components/`, `src/lib/` | Shared UI, media, theme and helpers |
| `src/data/`, `src/types/`, `src/store/` | Existing deterministic demo, local domain types/state |
| `src/api/` | Opt-in public API client and DTO-to-view mapping; not wired into demo |
| `contracts/openapi/` | Public HTTP and internal AI capability specifications |
| `contracts/schemas/` | Shared canonical JSON Schema definitions |
| `contracts/generated/` | Generated public/internal TypeScript; never hand-edit |
| `server/src/modules/` | Business rules, storage records and response mapping |
| `server/src/workflows/` | Backend orchestration and durable job transitions |
| `server/src/integrations/ai/` | Validated AI boundary |
| `ai/capabilities/`, `ai/providers/`, `ai/evaluation/` | Stateless structured capabilities, adapters and smoke checks |
| `scripts/`, `tests/` | Operational utilities and cross-boundary tests |

No monorepo conversion, new frontend framework or source-only relocation is needed.
Feature-oriented ownership is incremental: extract when a feature is actually changed,
not simply to satisfy a directory diagram.

## Canonical vocabulary

| Concept | Current representation | Decision |
|---|---|---|
| Project | FE `Project`; public `Project`; storage `ProjectRecord` | Explicit title/name and owner mapping; do not leak owner |
| Product | Product brief `ProductInput` | No independent catalog entity without a use case |
| ProductProfile / ProductProfileVersion | FE demo `ProductProfile`; public versioned `ProductProfile` | Not interchangeable: API has no invented reviews/prices |
| CreativeSetup / Version | Integrated PostgreSQL versions + separate demo configuration | Server read/save/approval and refresh recovery |
| CreativeAngle | Integrated three-candidate generations + separate deterministic demo | ONE explicit confirmation; existing batch/rank/AI snapshot lineage |
| Script / ScriptVersion | Page-local scripts; approved ID/version in store | Future immutable server artifact, not implemented persistence |
| Scene | Existing scene/storyboard types | Retain domain-specific time units and IDs |
| Creative | Existing creative/demo artifacts | Not synonymous with Project or Variant |
| GenerationRun | No durable orchestration aggregate | Proposed only, no empty entity |
| Hypothesis | Existing Optimizer hypothesis; controlled input hypothesis ID | Domain vocabulary shared, fixtures not migrated |
| InterventionCandidate / SelectedIntervention | Legacy recommendation vs committed selection | Only selected intervention authorizes controlled changes |
| Experiment / Control | Legacy experiment; backend `ExperimentControl` domain specification | Pure controlled-plan rules now; no public experiment endpoint |
| Variant / VariantVersion | Legacy `Variant`, FE `GenerationVariant`, backend accepted plan versions | Different semantics; do not merge by name |
| VariantValidation | Shared structured validation shape; backend rule checks | Parameter-level validation is not perceptual video validation |
| Asset | Local `public/mock-media/` URLs | No new asset/upload service |
| Job | Public snapshot + private `JobRecord` | Business lifecycle, not UI percentage |
| ExportPackage | No durable implementation | Future render/package artifact |

Only DTOs in migrated API code derive from generated types. Existing FE fixture/domain
types are not duplicate API DTOs and must not be replaced indiscriminately.
