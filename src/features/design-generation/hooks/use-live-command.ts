import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PublicApiError } from '@/api/client';
import { createReplayKeys, designMessage } from '../services/live/commands';

export function useLiveCommand(refresh: () => Promise<void>, step?: string) {
  const scope = useMemo(() => ({ step }), [step]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ scope: typeof scope; message: string } | null>(null);
  const setError = useCallback((message: string | null) => {
    setFailure(message ? { scope, message } : null);
  }, [scope]);
  const request = useRef<AbortController>();
  const [replay] = useState(createReplayKeys);
  const [conflictScope, setConflictScope] = useState<typeof scope | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const run = useCallback(async <T,>(action: (signal: AbortSignal) => Promise<T>, failureContext?: string): Promise<T | undefined> => {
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
        const detail = designMessage(cause);
        setError(failureContext ? `${failureContext} ${detail}` : detail);
        if (cause instanceof PublicApiError && cause.code === 'DESIGN_REVISION_CONFLICT') {
          setConflictScope(scope);
          await refresh();
        }
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setBusy(false);
    }
  }, [refresh, scope, setError]);
  return {
    run, replay, busy, error: failure?.scope === scope ? failure.message : null, setError,
    conflict: conflictScope === scope, clearConflict: () => setConflictScope(null),
  };
}
