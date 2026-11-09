import type { WriteUser } from './user-writer';

export type BootstrapSelector = { id: string; email?: never } | { email: string; id?: never };
export interface BootstrapUserWriter<Tx> {
  withGovernanceLock<T>(action: (tx: Tx) => Promise<T>): Promise<T>;
  /** Lock candidates, not an arbitrarily selected first match. */
  lockCandidates(tx: Tx, selector: BootstrapSelector): Promise<WriteUser[]>;
  countActiveAdmins(tx: Tx): Promise<number>;
  grantRole(tx: Tx, id: string, updatedAt: Date): Promise<void>;
}
