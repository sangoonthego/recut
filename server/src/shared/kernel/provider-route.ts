export interface ProviderRoute<T> {
  readonly backups: readonly T[];
  close(runId: string, latencyMs: number): Promise<void>;
}

/** Each dispatch must bind its own run before sending a request. Never retry a completed Job. */
export async function dispatchProvider<T, R>(primary: T, route: ProviderRoute<T> | undefined,
  invoke: (provider: T, started: (runId: string) => void) => Promise<R>): Promise<R> {
  const providers = [primary, ...(route?.backups ?? [])];
  for (const [index, provider] of providers.entries()) {
    let runId: string | undefined;
    let start = performance.now();
    try {
      return await invoke(provider, id => { runId = id; start = performance.now(); });
    } catch (error) {
      if (!route || !runId || index === providers.length - 1 || !(error instanceof Error)
        || !('providerUnavailable' in error) || error.providerUnavailable !== true) throw error;
      await route.close(runId, Math.round(performance.now() - start));
    }
  }
  throw new Error('Provider route is empty.');
}
