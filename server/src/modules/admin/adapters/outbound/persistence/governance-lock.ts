import { is, sql } from 'drizzle-orm';
import { PgTransaction } from 'drizzle-orm/pg-core';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';

// ASCII RECUTADM: one bigint namespace reserved ONLY for user administration.
// Role changes, status changes and bootstrap CLI must use this helper before user row locks.
export const ADMIN_GOVERNANCE_LOCK = 0x524543555441444dn;
type Tx = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
declare const governanceLockHeld: unique symbol;
export type AdminGovernanceTx = Tx & { readonly [governanceLockHeld]: true };

export async function withAdminGovernanceLock<T>(database: RecutDatabase, action: (tx: AdminGovernanceTx) => Promise<T>): Promise<T> {
  if (is(database, PgTransaction)) throw new Error('Governance lock requires a root database context.');
  return database.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${ADMIN_GOVERNANCE_LOCK.toString()}::bigint)`);
    return action(tx as AdminGovernanceTx);
  }, { isolationLevel: 'read committed' });
}
