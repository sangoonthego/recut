import { createHash, randomUUID } from 'node:crypto';
import type {
  ExecutionLeaseHandle,
  WorkerExecutionLease,
} from '../../../application/ports/execution-lease';

export interface AdvisoryLockClientLike {
  query<TRow = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ readonly rows: readonly TRow[] }>;
  release(destroy?: boolean): void;
}

export interface AdvisoryLockPoolLike {
  connect(): Promise<AdvisoryLockClientLike>;
}

/** Deterministically maps a logical lease key to a signed 64-bit BigInt Postgres advisory lock ID. */
export function computeAdvisoryLockId(leaseKey: string): string {
  const hash = createHash('sha256').update(`recut:design-worker:${leaseKey}`, 'utf8').digest();
  return hash.readBigInt64BE(0).toString();
}

interface ActiveSessionLock {
  readonly client: AdvisoryLockClientLike;
  readonly handle: ExecutionLeaseHandle;
  expiresAtMs: number;
  released: boolean;
}

/**
 * Zero-migration PostgreSQL session advisory-lock Worker lease (`pg_try_advisory_lock`).
 * Serializes remote Worker execution (`maxConcurrency = 1`) across backend instances connected
 * to the same PostgreSQL database without adding lease tables.
 * Limitation: Cannot fence external standalone CLI tools (`client.py` / `smoke-hero.ps1`)
 * that bypass the backend database.
 */
export class PostgresAdvisoryWorkerLease implements WorkerExecutionLease {
  private readonly lockId: string;
  private readonly active = new Map<string, ActiveSessionLock>();

  constructor(
    private readonly pool: AdvisoryLockPoolLike,
    private readonly leaseKey = 'design-worker:default',
    private readonly now: () => Date = () => new Date(),
  ) {
    this.lockId = computeAdvisoryLockId(leaseKey);
  }

  async acquire(holderId: string, ttlMs: number): Promise<ExecutionLeaseHandle | undefined> {
    const client = await this.pool.connect();
    try {
      const result = await client.query<{ readonly locked: boolean }>(
        'SELECT pg_try_advisory_lock($1::bigint) AS locked',
        [this.lockId],
      );
      if (result.rows[0]?.locked !== true) {
        client.release();
        return undefined;
      }

      const nowMs = this.now().getTime();
      const expiresAtMs = nowMs + ttlMs;
      const token = randomUUID();
      const handle: ExecutionLeaseHandle = Object.freeze({
        leaseKey: this.leaseKey,
        holderId,
        token,
        acquiredAt: new Date(nowMs).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
      });
      this.active.set(token, { client, handle, expiresAtMs, released: false });
      return handle;
    } catch (error) {
      client.release(true);
      throw error;
    }
  }

  async renew(handle: ExecutionLeaseHandle, ttlMs: number): Promise<ExecutionLeaseHandle | undefined> {
    const session = this.active.get(handle.token);
    const nowMs = this.now().getTime();
    if (!session || session.released || session.handle.holderId !== handle.holderId || session.expiresAtMs <= nowMs) {
      return undefined;
    }
    try {
      // Lightweight session liveness check on the dedicated lock-holding connection.
      await session.client.query('SELECT 1');
      session.expiresAtMs = nowMs + ttlMs;
      return Object.freeze({
        ...handle,
        expiresAt: new Date(session.expiresAtMs).toISOString(),
      });
    } catch {
      await this.release(handle);
      return undefined;
    }
  }

  async isHeld(handle: ExecutionLeaseHandle): Promise<boolean> {
    const session = this.active.get(handle.token);
    if (!session || session.released || session.handle.holderId !== handle.holderId) {
      return false;
    }
    return session.expiresAtMs > this.now().getTime();
  }

  async release(handle: ExecutionLeaseHandle): Promise<void> {
    const session = this.active.get(handle.token);
    if (!session || session.released) return;
    session.released = true;
    this.active.delete(handle.token);
    try {
      await session.client.query('SELECT pg_advisory_unlock($1::bigint)', [this.lockId]);
      session.client.release();
    } catch {
      session.client.release(true);
    }
  }
}
