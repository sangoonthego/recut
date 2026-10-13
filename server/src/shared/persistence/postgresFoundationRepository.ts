// Compatibility for existing isolated DB/Job tests and legacy runtime consumers.
// Remove once those explicit callers adopt the canonical adapter; never a second repository.
export { PostgresFoundationRepository } from '../../modules/foundation/adapters/outbound/persistence/postgres-repository';
