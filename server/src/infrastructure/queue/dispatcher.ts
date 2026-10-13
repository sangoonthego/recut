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

export function startDispatcher(
  actors: readonly DispatchActor[],
  onError: (error: unknown, jobType: string) => void,
  schedule: IntervalScheduler = intervalScheduler,
) {
  let active: Promise<void> = Promise.resolve();
  let busy = false;
  let stopped = false;
  const cancel = schedule(() => {
    if (busy || stopped) return;
    busy = true;
    active = Promise.allSettled(actors.map(actor => {
      try { return actor.run(); }
      catch (error) { return Promise.reject(error); }
    })).then(results => {
      results.forEach((result, index) => {
        if (result.status === 'rejected') onError(result.reason, actors[index].jobType);
      });
    }).finally(() => { busy = false; });
  }, 250);
  return {
    stop(): Promise<void> {
      if (!stopped) { stopped = true; cancel(); }
      return active;
    },
  };
}
