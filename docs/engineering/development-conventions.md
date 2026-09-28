# Development conventions

> SOT: development workflow, environment and operational limits.
> See [architecture](../architecture/app-architecture.md), [technology stack](tech-stack.md)
> and [API contract](api-contract.md).

## Local work

Node 24 LTS is the selected next-phase baseline; the current foundation is verified on
Node 22.14.0. Use the root npm lockfile. `npm install`, then `npm run dev` for the unchanged
frontend. The optional backend is started separately; see [server setup](../../server/README.md).
No Docker, database or AI account is required for the current demo.

Keep FE local state (dialogs, filters, selection) in existing React/Zustand ownership.
The existing demo deliberately still owns simulated business state. When adopting the
API, server snapshots become authoritative; do not mirror them into a competing state machine.
Persist job IDs for refresh recovery, not imaginary progress or success.

## Change workflow

1. Audit route/store/fixtures and actual boundary callers.
2. Identify the topic SOT and mark current vs proposed behavior.
3. For API changes: edit schema/spec, validate, regenerate, implement BE/AI/FE, test.
4. Map materially different representations explicitly. Avoid passthrough ceremony.
5. Run relevant checks and document migrations, failure behavior and genuine limits.

Use semantic design tokens, generated transport types and structured errors.
Do not hand-edit generated contracts or make a contract looser merely to pass a build.

## Validation

```text
npm run contracts:validate
npm run contracts:check
npm run boundaries:check
npm run docs:check
npm run lint
npm run typecheck
npm run test
npm run ai:check
npm run build
git diff --check
```

`npm run contracts:generate` refreshes generated output after an intentional source change.
`npm run media:download` is an explicit asset maintenance action, not part of validation.

## Environment and storage

Only backend code reads `RECUT_DEV_TOKEN`, `RECUT_DATA_FILE` and `PORT`.
Never put secrets in `VITE_*`, source, fixtures, screenshots or generated contracts.
Local token authentication is a development stand-in, not production identity.
The server binds loopback and refuses `NODE_ENV=production`.

The single-process JSON repository holds ownership, idempotency commands, jobs and
versioned profiles in one atomic snapshot. It fsyncs the pending file before rename.
This is local process-restart durability, NOT a distributed database or a claim of
power-loss-safe directory durability. Back up local data before manual repair.
A second process cannot open the same file. After a hard kill, confirm no process owns
that exact data file before manually removing its adjacent `.lock`; never auto-delete
a lock or point cleanup at a broad directory. Interrupted RUNNING jobs recover as
FAILED_RETRYABLE, retaining the same ID.

Production requires real identity/tenant checks, transactional storage, worker leases,
rate limits, safe ingestion/upload policy, retention, observability and deployment design.
These are not silently implemented by this foundation.
