# Product Profile module

Purpose: define the Product/Profile persistence boundary used by the application workflow.

Responsibilities:

- Product input persistence and owned reads
- durable Product Profile jobs
- immutable Profile version creation and confirmation
- AI run provenance handoff
- atomic success/failure commits

It does not own provider inference, HTTP, React state, SQL migrations, or Creative Setup. PostgreSQL is authoritative; AI output must be schema- and evidence-validated before `completeProductProfile`. Tests require ownership, retry/failure, version, provenance, and refresh-state coverage.

## Current and target placement

CURRENT VERIFIED: `repository.ts` defines records/ports using generated public/internal snapshots;
the use case and DTO mappers live in `workflows/generate-product-profile`, persistence in shared.
LEGACY_PLACEMENT, not pure target domain. [Code organization](../../../../docs/architecture/code-organization.md)
targets separate domain models, application/use-cases and ports, inbound/http DTO mapping,
outbound/persistence and AI adapters. TODO MIGRATE only in approved material work; no moves here.
Preserve ProductProfileRepository callers, atomic commits, provenance and ownership/version tests.
