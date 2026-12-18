import { useCallback, useEffect, useRef, useState } from 'react';
import { PublicApiError } from '@/api/client';
import { createReplayKeys, designMessage } from '../services/live/commands';

export function useLiveCommand(refresh: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController>();
  const [replay] = useState(createReplayKeys);
  const [conflict, setConflict] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const run = useCallback(async <T,>(action: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const result = await action(controller.signal);
      controller.signal.throwIfAborted();
      return result;
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(designMessage(cause));
        if (cause instanceof PublicApiError && cause.status === 409) {
          setConflict(true);
          await refresh();
        }
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [refresh]);
  return { run, replay, busy, error, setError, conflict, clearConflict: () => setConflict(false) };
}
