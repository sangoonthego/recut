import { ScriptBoundaryError, ScriptIdempotencyKeyError, ScriptLifecycleError } from '../../domain/errors';
import type { ControlScriptRepository } from '../ports/repository';
import type { ScriptProvider } from '../ports/provider';
import { ScriptProviderFailure } from '../ports/provider';
import { safeScriptFailureDiagnostic, type ScriptFailureDiagnostic } from '../../domain/failure-diagnostic';
import type { ScriptResultBoundary } from '../ports/result-boundary';
import { dispatchProvider, type ProviderRoute } from '../../../../shared/kernel/provider-route';
import {
  fixedProviderSource,
  isProviderSource,
  isProviderUnavailableCredentialError,
  type ProviderSource,
} from '../../../../shared/kernel/provider-source';

export class ControlScriptService {
  private working = false;
  private readonly source: ProviderSource<ScriptProvider>;
  private readonly closeRoute?: (runId: string, latencyMs: number) => Promise<void>;

  constructor(
    private readonly repository: ControlScriptRepository,
    private readonly provider: ScriptProvider | ProviderSource<ScriptProvider>,
    private readonly boundary: ScriptResultBoundary,
    private readonly options: { timeoutMs: number },
    private readonly route?: ProviderRoute<ScriptProvider>,
    routeOptions?: { readonly close?: (runId: string, latencyMs: number) => Promise<void> },
  ) {
    this.source = isProviderSource(provider) ? provider : fixedProviderSource(provider, route?.backups);
    this.closeRoute = route?.close ?? routeOptions?.close;
  }

  validateGenerationKey(key: string) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key))
      throw new ScriptIdempotencyKeyError();
  }

  async generate(ownerId: string, projectId: string, key: string) {
    this.validateGenerationKey(key);
    const { jobId } = await this.repository.accept(projectId, ownerId, key);
    return { jobId, statusUrl: '/api/v1/jobs/' + jobId, simulated: this.source.simulationFor ? await this.source.simulationFor(jobId) : this.source.simulated };
  }
  getState(ownerId: string, projectId: string) {
    return this.repository.getState(projectId, ownerId);
  }
  getVersion(ownerId: string, scriptId: string) {
    return this.repository.getVersion(scriptId, ownerId);
  }
  handlesJob(ownerId: string, jobId: string) { return this.repository.ownsJob(jobId, ownerId); }
  save(ownerId: string, scriptId: string, body: unknown) { return this.repository.save(scriptId, ownerId, body); }
  confirm(ownerId: string, scriptId: string, body: unknown) { return this.repository.confirm(scriptId, ownerId, body); }
  async getJob(ownerId: string, jobId: string) {
    const job = await this.repository.getJob(jobId, ownerId);
    if (!job) throw new ScriptLifecycleError('NOT_FOUND');
    return job;
  }

  private async changeJob(ownerId: string, jobId: string, operation: 'retry' | 'cancel') {
    const job = await this.repository.changeJob(jobId, ownerId, operation);
    if (!job) throw new ScriptLifecycleError('NOT_FOUND');
    return job;
  }
  retryJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'retry'); }
  cancelJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'cancel'); }
  recoverInterruptedJobs() { return this.repository.recover(); }

  async processNext(): Promise<boolean> {
    if (this.working) return false;
    this.working = true;
    try {
      const claimed = await this.repository.claim();
      if (!claimed) return false;
      const { job, snapshot } = claimed;
      if (!snapshot) return true;
      let runId: string | undefined;
      let responseMetadata: ReturnType<NonNullable<ScriptProvider['diagnosticFor']>>;
      let startedAt = performance.now();
      let activeProvider: ScriptProvider | undefined;
      const expiresAt = startedAt + this.options.timeoutMs;
      const timeout = new Error('Control Script attempt timed out.');
      try {
        const selection = await this.source.acquire(job.id);
        const route: ProviderRoute<ScriptProvider> | undefined = selection.routed
          ? { backups: selection.backups, close: this.closeRoute ?? (async () => {}) }
          : undefined;
        const result = await dispatchProvider(selection.primary, route, async (provider, started) => {
          activeProvider = provider;
          runId = undefined;
          runId = await this.repository.beginRun(job, snapshot, provider.descriptor, this.options.timeoutMs);
          if (!runId) return undefined;
          started(runId);
          startedAt = performance.now();
          const remaining = selection.routed ? expiresAt - startedAt : this.options.timeoutMs;
          if (remaining <= 0) throw timeout;
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            const deadline = new Promise<never>((_resolve, reject) => {
              timer = setTimeout(() => reject(timeout), remaining);
            });
            const raw = await Promise.race([provider.generate(snapshot.snapshot), deadline]);
            responseMetadata = provider.diagnosticFor?.(raw);
            return this.boundary.parseResult(raw, { snapshot, descriptor: provider.descriptor });
          } finally { clearTimeout(timer); }
        });
        if (!result || !runId) return true;
        await this.repository.complete(job, runId, result, Math.round(performance.now() - startedAt));
      } catch (error) {
        const credentialUnavailable = isProviderUnavailableCredentialError(error);
        const code = credentialUnavailable ? 'AI_PROVIDER_NOT_CONFIGURED'
          : error instanceof ScriptBoundaryError || error instanceof ScriptProviderFailure ? error.code
            : error === timeout ? 'AI_PROVIDER_ERROR' : 'INTERNAL_ERROR';
        const retryable = credentialUnavailable ? true
          : error instanceof ScriptBoundaryError ? false
            : error instanceof ScriptProviderFailure ? error.retryable : true;
        const directDiagnostic = error instanceof ScriptBoundaryError || error instanceof ScriptProviderFailure
          ? error.diagnostic : undefined;
        const inferred = error === timeout ? { category: 'timeout' }
          : directDiagnostic ? { ...responseMetadata, ...directDiagnostic }
            : error instanceof ScriptBoundaryError && error.code === 'AI_SCHEMA_INVALID'
              ? { category: 'schema-invalid', ...responseMetadata }
              : error instanceof ScriptBoundaryError && error.code === 'AI_SCRIPT_OUTPUT_INVALID'
                ? { category: 'semantic-invalid', ...responseMetadata }
                : undefined;
        const diagnostic: ScriptFailureDiagnostic | undefined = activeProvider
          && ['xkiro-qwen', 'groq'].includes(activeProvider.descriptor.provider)
          ? safeScriptFailureDiagnostic(inferred) : undefined;
        try {
          await this.repository.fail(job, runId, code, retryable,
            error === timeout ? null : Math.round(performance.now() - startedAt), diagnostic);
        } catch { /* Recovery closes interrupted work when failure recording is itself unavailable. */ }
      }
      return true;
    } finally { this.working = false; }
  }
}
