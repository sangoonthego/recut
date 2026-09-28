# Product Profile module

Purpose: define the Product/Profile persistence boundary used by the application workflow.

Responsibilities:

- Product input persistence and owned reads
- durable Product Profile jobs
- immutable Profile version creation and confirmation
- AI run provenance handoff
- atomic success/failure commits

It does not own provider inference, HTTP, React state, SQL migrations, or Creative Setup. PostgreSQL is authoritative; AI output must be schema- and evidence-validated before `completeProductProfile`. Tests require ownership, retry/failure, version, provenance, and refresh-state coverage.
