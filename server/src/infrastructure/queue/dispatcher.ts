/** Generic scheduling only: actors retain claims, recovery and all business transitions. */
export interface DispatchActor {
  jobType: string;
  run(): Promise<unknown>;
}

export type IntervalScheduler = (tick: () => void, intervalMs: number) => () => void;

export const intervalScheduler: IntervalScheduler = (tick, intervalMs) => {
  const timer = setInterval(tick, intervalMs);
  return () => clearInterval(timer);
};

export interface DispatcherHandle {
  stop(): Promise<void>;
  nudge(): void;
}

export function startDispatcher(
  actors: readonly DispatchActor[],
  onError: (error: unknown, jobType: string) => void,
  schedule: IntervalScheduler = intervalScheduler,
): DispatcherHandle {
  let active: Promise<void> = Promise.resolve();
  let busy = false;
  let stopped = false;
  let idleStreak = 0;
  let skipTicks = 0;
  const cancel = schedule(() => {
    if (busy || stopped) return;
    if (skipTicks > 0) {
      skipTicks--;
      return;
    }
    busy = true;
    active = Promise.allSettled(actors.map(actor => {
      try { return actor.run(); }
      catch (error) { return Promise.reject(error); }
    })).then(results => {
      let processedAny = false;
      results.forEach((result, index) => {
        if (result.status === 'rejected') onError(result.reason, actors[index].jobType);
        else if (result.value === true) processedAny = true;
      });
      if (processedAny) {
        idleStreak = 0;
        skipTicks = 0;
      } else {
        idleStreak++;
        if (idleStreak >= 2) {
          skipTicks = Math.min(2 ** Math.min(idleStreak - 1, 3) - 1, 5);
        }
      }
    }).finally(() => { busy = false; });
  }, 250);
  return {
    nudge(): void {
      idleStreak = 0;
      skipTicks = 0;
    },
    stop(): Promise<void> {
      if (!stopped) { stopped = true; cancel(); }
      return active;
    },
  };
}
