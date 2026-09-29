# Shared backend reliability boundary

`errors.ts` owns the public application error envelope. `AppError.message` must be neutral and safe to cross HTTP; `AppError.details` is internal-only diagnostic context and is logged, never serialized. `errorDto` emits stable `code`, `retryable`, `requestId`, a neutral `message`, and an empty public `details` object.

Contract/Ajv issues, schema names, SQL errors, provider payloads, stack traces, credentials and worker internals must not cross the public API boundary. Unknown exceptions become `INTERNAL_ERROR`. Fastify owns request correlation and severity-aware request logging; PostgreSQL pool errors and worker-loop failures use structured operational logs.

Human-readable error text must never be used for backend control flow. Repository/domain transitions use typed errors with stable codes.
