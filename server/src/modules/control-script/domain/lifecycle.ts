import { ScriptLifecycleError } from './errors';
import { validateScriptContent } from './content-validation';
import type { ScriptContent, ScriptRecord, ScriptScene, ScriptSources } from './model';

function structurallyEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, index) => structurallyEqual(value, right[index]));
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key)
    && structurallyEqual((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

export function decideSave(input: {
  script: ScriptRecord; request: { expectedRevision: number; title: string; scenes: ScriptScene[] };
  activeWork: boolean; currentContextDigest?: string; latestVersion: number; sources: ScriptSources;
}): { kind: 'noop' } | { kind: 'update' | 'fork'; content: ScriptContent } {
  const { script, request } = input;
  if (input.activeWork) throw new ScriptLifecycleError('SCRIPT_GENERATION_ACTIVE');
  if (input.currentContextDigest !== script.context.contextDigest) throw new ScriptLifecycleError('SCRIPT_CONTEXT_STALE');
  if (script.status === 'superseded') throw new ScriptLifecycleError('SCRIPT_NOT_EDITABLE');
  if (request.expectedRevision !== script.revision) throw new ScriptLifecycleError('SCRIPT_REVISION_CONFLICT');
  if (request.title === script.content.title && structurallyEqual(request.scenes, script.content.scenes)) return { kind: 'noop' };
  if (script.status === 'draft' && script.version !== input.latestVersion) throw new ScriptLifecycleError('SCRIPT_NOT_EDITABLE');
  if (script.status === 'approved' && input.latestVersion > script.version) throw new ScriptLifecycleError('SCRIPT_NOT_EDITABLE');
  const content = { ...script.content, title: request.title, scenes: request.scenes };
  validateScriptContent(content, input.sources.setup, input.sources);
  return { kind: script.status === 'draft' ? 'update' : 'fork', content };
}

export function decideConfirm(input: {
  script: ScriptRecord; expectedRevision: number; activeWork: boolean; currentContextDigest?: string;
  latestVersion: number; sources: ScriptSources;
}): 'noop' | 'confirm' {
  const { script } = input;
  if (input.activeWork) throw new ScriptLifecycleError('SCRIPT_GENERATION_ACTIVE');
  if (input.currentContextDigest !== script.context.contextDigest) throw new ScriptLifecycleError('SCRIPT_CONTEXT_STALE');
  if (script.status === 'approved' && input.expectedRevision === script.revision) return 'noop';
  if (script.status !== 'draft' || script.version !== input.latestVersion) throw new ScriptLifecycleError('SCRIPT_NOT_CONFIRMABLE');
  if (input.expectedRevision !== script.revision) throw new ScriptLifecycleError('SCRIPT_REVISION_CONFLICT');
  validateScriptContent(script.content, input.sources.setup, input.sources);
  return 'confirm';
}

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
