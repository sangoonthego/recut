export class PersistenceConflictError extends Error {
  readonly code = 'IDEMPOTENCY_CONFLICT';
  constructor(message = 'Idempotency key was already used for different input.') {
    super(message);
    this.name = 'PersistenceConflictError';
  }
}
