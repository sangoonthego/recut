// Compatibility surface for existing DB scripts, tests and legacy adapters.
// Remove when those explicit consumers adopt infrastructure/database. No second pool.
export { createDatabaseContext } from '../../infrastructure/database/client';
export type { RecutDatabase, DatabaseContext, DatabasePoolErrorHandler } from '../../infrastructure/database/client';
