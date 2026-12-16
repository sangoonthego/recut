export interface ExecutionLeaseHandle {
  readonly leaseKey: string;
  readonly holderId: string;
  readonly token: string;
  readonly acquiredAt: string;
  readonly expiresAt: string;
}

/**
 * Coordinates exclusive remote Worker execution (`maxConcurrency = 1`) across campaigns.
 */
export interface WorkerExecutionLease {
  acquire(holderId: string, ttlMs: number): Promise<ExecutionLeaseHandle | undefined>;
  renew(handle: ExecutionLeaseHandle, ttlMs: number): Promise<ExecutionLeaseHandle | undefined>;
  isHeld(handle: ExecutionLeaseHandle): Promise<boolean>;
  release(handle: ExecutionLeaseHandle): Promise<void>;
}
