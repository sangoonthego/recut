export interface SlidingWindowRateLimiterOptions {
  readonly max?: number;
  readonly windowMs?: number;
  readonly clock?: () => number;
}

const DEFAULT_MAX = 5;
const DEFAULT_WINDOW_MS = 60_000;

export class SlidingWindowRateLimiter {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly clock: () => number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: SlidingWindowRateLimiterOptions = {}) {
    this.max = Math.max(1, options.max ?? DEFAULT_MAX);
    this.windowMs = Math.max(1, options.windowMs ?? DEFAULT_WINDOW_MS);
    this.clock = options.clock ?? Date.now;
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const existing = this.buckets.get(key);
    if (!existing || existing.length === 0) {
      return [];
    }
    const active = existing.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, active);
    }
    return active;
  }

  consume(key: string): boolean {
    const now = this.clock();
    const active = this.prune(key, now);
    if (active.length >= this.max) {
      return false;
    }
    active.push(now);
    this.buckets.set(key, active);
    return true;
  }

  record(key: string): void {
    const now = this.clock();
    const active = this.prune(key, now);
    if (active.length < this.max) {
      active.push(now);
      this.buckets.set(key, active);
    }
  }
}
