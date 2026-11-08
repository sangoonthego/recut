import type { IntervalScheduler } from '../../infrastructure/queue/dispatcher';
import type { OrphanSweepInput, OrphanSweepResult } from '../../modules/product-media';

/** First sweep shortly after start, then on a fixed cadence. Injectable for tests; no environment variables. */
export const PRODUCT_MEDIA_SWEEP_INITIAL_DELAY_MS = 30_000;
export const PRODUCT_MEDIA_SWEEP_INTERVAL_MS = 10 * 60_000;

export interface ProductMediaSweepTarget {
  sweepOrphanedBlobs(input?: OrphanSweepInput): Promise<OrphanSweepResult>;
}

export interface ProductMediaSweeperOptions {
  readonly onError: (error: unknown) => void;
  readonly onResult?: (result: OrphanSweepResult) => void;
  readonly schedule?: IntervalScheduler;
  readonly initialDelayMs?: number;
  readonly intervalMs?: number;
}

/** Timers must never keep the process alive on their own; the HTTP listener does that. */
const unrefIntervalScheduler: IntervalScheduler = (tick, intervalMs) => {
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
};

/**
 * Explicit startup only (called by `startBackend`, never by `composeApp`). Sweeps never overlap, every failure is
 * handed to `onError` instead of being thrown, and `stop()` cancels the timers without waiting for a running sweep.
 */
export function startProductMediaSweeper(
  target: ProductMediaSweepTarget,
  options: ProductMediaSweeperOptions,
): { stop(): void } {
  const schedule = options.schedule ?? unrefIntervalScheduler;
  let stopped = false;
  let running = false;

  const run = (): void => {
    if (stopped || running) return;
    running = true;
    let pending: Promise<OrphanSweepResult>;
    try {
      pending = target.sweepOrphanedBlobs({ shouldStop: () => stopped });
    } catch (error) {
      pending = Promise.reject(error);
    }
    void pending.then(
      result => options.onResult?.(result),
      error => options.onError(error),
    ).finally(() => { running = false; });
  };

  let initialFired = false;
  let cancelInitial: () => void = () => undefined;
  cancelInitial = schedule(() => {
    if (initialFired) return;
    initialFired = true;
    cancelInitial();
    run();
  }, options.initialDelayMs ?? PRODUCT_MEDIA_SWEEP_INITIAL_DELAY_MS);
  const cancelInterval = schedule(run, options.intervalMs ?? PRODUCT_MEDIA_SWEEP_INTERVAL_MS);

  return {
    stop(): void {
      stopped = true;
      cancelInitial();
      cancelInterval();
    },
  };
}
