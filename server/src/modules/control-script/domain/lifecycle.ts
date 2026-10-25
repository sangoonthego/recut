import { ScriptLifecycleError } from './errors';

export function decideJobChange(input: {
  status: string; attempt: number; maxAttempts: number; operation: 'retry' | 'cancel';
  contextCurrent: boolean; isLatest: boolean;
}): 'unchanged' | 'cancel' | 'requeue' {
  if (input.operation === 'cancel') {
    if (input.status === 'CANCELLED') return 'unchanged';
    if (input.status === 'QUEUED' || input.status === 'FAILED_RETRYABLE') return 'cancel';
    throw new ScriptLifecycleError('JOB_NOT_CANCELLABLE');
  }
  if (['QUEUED', 'RUNNING', 'SUCCEEDED'].includes(input.status)) return 'unchanged';
  if (input.status !== 'FAILED_RETRYABLE' || input.attempt >= input.maxAttempts)
    throw new ScriptLifecycleError('JOB_NOT_RETRYABLE');
  if (!input.contextCurrent || !input.isLatest) throw new ScriptLifecycleError('SCRIPT_CONTEXT_STALE');
  return 'requeue';
}
