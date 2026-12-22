import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {
  DesignWorkerError,
  type CancelDesignWorkerJobInput,
  type DesignWorkerCapabilities,
  type DesignWorkerHealth,
  type DesignWorkerOutputBytes,
  type DesignWorkerOutputMeta,
  type DesignWorkerPort,
  type DesignWorkerReceipt,
  type DesignWorkerStageReceipt,
  type DesignWorkerStatus,
  type ReadDesignWorkerJobInput,
  type ReadDesignWorkerOutputInput,
  type StageDesignWorkerReferenceInput,
  type SubmitDesignWorkerJobInput,
} from '../../../application/ports/worker';
import { sha256Hex, workerRequestDigest } from '../../../domain/digests';
import type { DesignEffectiveRole, DesignWorkerRequest } from '../../../domain/model';

export interface MockDesignWorkerOptions {
  readonly initialEpoch?: string;
  readonly failSlotRoles?: readonly DesignEffectiveRole[];
  /** Deterministically fail any request whose UTF-8 prompt SHA-256 is listed (every attempt). */
  readonly failPromptDigests?: readonly string[];
  /** Deterministically fail the first submission for each listed prompt SHA-256, allowing retry to succeed. */
  readonly failOncePromptDigests?: readonly string[];
  /** Deterministically fail the first submission matching a 1-based ordinal (seed - 100), allowing retry to succeed. */
  readonly failOnceOrdinals?: readonly number[];
  readonly failPredicate?: (request: DesignWorkerRequest, submitIndex: number) => boolean;
  readonly failAfterSubmit?: boolean;
  readonly cancellationMode?: 'QUEUED' | 'COOPERATIVE' | 'NONE';
  readonly onBeforeSubmit?: (input: SubmitDesignWorkerJobInput) => Promise<void> | void;
  readonly onAfterSubmit?: (input: SubmitDesignWorkerJobInput, receipt: DesignWorkerReceipt) => Promise<void> | void;
  readonly onBeforeRead?: (input: ReadDesignWorkerJobInput) => Promise<void> | void;
  readonly clock?: () => Date;
}

interface StagedEntry {
  readonly workerEpoch: string;
  readonly stageId: string;
  readonly sha256: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly sizeBytes: number;
  readonly stageExpiresAt: string;
}

interface WorkerJobEntry {
  readonly workerEpoch: string;
  readonly requestDigest: string;
  readonly request: DesignWorkerRequest;
  readonly receipt: DesignWorkerReceipt;
  state: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  outputMeta?: DesignWorkerOutputMeta;
  outputBytes?: Uint8Array;
  error?: { readonly code: 'WORKER_INFERENCE_FAILED'; readonly retryable: boolean };
}

const ROLE_COLORS: Record<DesignEffectiveRole, string> = {
  hero: '#e6dcc8',
  packaging: '#dde5d3',
  lifestyle: '#e5d5cd',
  artistic: '#d7dfe8',
  texture: '#eae0d5',
  'alternate-hero': '#e0e7db',
};

const WORKFLOW_DIGEST = 'e'.repeat(64);
const MODEL_DIGEST = 'f'.repeat(64);

/**
 * Deterministic mock implementation of the 7-operation design-worker.v1 contract.
 * Produces real sharp-encoded PNG bytes and enforces epoch, digest, and receipt idempotency.
 */
export class MockDesignWorker implements DesignWorkerPort {
  private epochCounter = 1;
  private workerEpoch: string;
  private readonly staged = new Map<string, StagedEntry>();
  private readonly jobs = new Map<string, WorkerJobEntry>();
  private readonly failedOnceKeys = new Set<string>();
  private submitCount = 0;
  private readonly now: () => Date;

  constructor(private readonly options: MockDesignWorkerOptions = {}) {
    this.workerEpoch = options.initialEpoch ?? 'mock_epoch_1';
    this.now = options.clock ?? (() => new Date());
  }

  rotateEpoch(nextEpoch?: string): string {
    this.epochCounter += 1;
    this.workerEpoch = nextEpoch ?? `mock_epoch_${this.epochCounter}`;
    return this.workerEpoch;
  }

  getCurrentEpoch(): string {
    return this.workerEpoch;
  }

  async getHealth(): Promise<DesignWorkerHealth> {
    return {
      protocol: 'design-worker.v1',
      ready: true,
      workerEpoch: this.workerEpoch,
    };
  }

  async getCapabilities(): Promise<DesignWorkerCapabilities> {
    return {
      protocol: 'design-worker.v1',
      ready: true,
      workerEpoch: this.workerEpoch,
      minimumReceiptRetentionSec: 86_400,
      profiles: [
        {
          id: 'mock_flux_profile_1',
          workflowDigest: WORKFLOW_DIGEST,
          modelDigest: MODEL_DIGEST,
          runtimeRevision: 'mock_flux_runtime_1',
          maxReferences: 2,
          maxConcurrency: 1,
          maxPromptBytes: 2800,
          maxReferenceBytes: 2_097_152,
          maxTotalReferenceBytes: 4_194_304,
          maxOutputBytes: 16_777_216,
          sizes: [
            { width: 1024, height: 1024 },
            { width: 512, height: 512 },
          ],
          cancellation: this.options.cancellationMode ?? 'COOPERATIVE',
        },
      ],
    };
  }

  async stageReference(input: StageDesignWorkerReferenceInput): Promise<DesignWorkerStageReceipt> {
    if (input.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Stale worker epoch during staging.', false);
    }
    if (sha256Hex(input.bytes) !== input.sha256) {
      throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Staged reference checksum mismatch.', false);
    }
    if (input.bytes.byteLength < 1 || input.bytes.byteLength > 2_097_152) {
      throw new DesignWorkerError('WORKER_LIMIT', 'Staged reference size outside limit.', false);
    }

    const key = `${input.attemptId}:${input.slot}`;
    const existing = this.staged.get(key);
    if (existing && existing.workerEpoch === this.workerEpoch) {
      if (existing.sha256 !== input.sha256) {
        throw new DesignWorkerError(
          'WORKER_CONFLICT',
          'Attempt slot already staged with different bytes.',
          false,
        );
      }
      return {
        protocol: 'design-worker.v1',
        attemptId: input.attemptId,
        workerEpoch: existing.workerEpoch,
        staged: {
          slot: input.slot,
          stageId: existing.stageId,
          sha256: existing.sha256,
          sizeBytes: existing.sizeBytes,
          mime: existing.mime,
        },
        stageExpiresAt: existing.stageExpiresAt,
      };
    }

    const stageId = `stage_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const stageExpiresAt = new Date(this.now().getTime() + 60 * 60 * 1000).toISOString();
    const entry: StagedEntry = {
      workerEpoch: this.workerEpoch,
      stageId,
      sha256: input.sha256,
      mime: input.mime,
      sizeBytes: input.bytes.byteLength,
      stageExpiresAt,
    };
    this.staged.set(key, entry);

    return {
      protocol: 'design-worker.v1',
      attemptId: input.attemptId,
      workerEpoch: this.workerEpoch,
      staged: {
        slot: input.slot,
        stageId,
        sha256: entry.sha256,
        sizeBytes: entry.sizeBytes,
        mime: entry.mime,
      },
      stageExpiresAt,
    };
  }

  async submitJob(input: SubmitDesignWorkerJobInput): Promise<DesignWorkerReceipt> {
    await this.options.onBeforeSubmit?.(input);

    if (input.workerEpoch !== this.workerEpoch || input.request.expectedWorkerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Worker epoch mismatch on submit.', false);
    }
    if (workerRequestDigest(input.request) !== input.request.requestDigest) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker request digest mismatch.', false);
    }

    const existing = this.jobs.get(input.request.attemptId);
    if (existing && existing.workerEpoch === this.workerEpoch) {
      if (existing.requestDigest !== input.request.requestDigest) {
        throw new DesignWorkerError(
          'WORKER_CONFLICT',
          'Attempt ID already bound to a different request digest.',
          false,
        );
      }
      return existing.receipt;
    }

    for (const ref of input.request.references) {
      const staged = this.staged.get(`${input.request.attemptId}:${ref.slot}`);
      if (
        !staged
        || staged.workerEpoch !== this.workerEpoch
        || staged.stageId !== ref.stageId
        || staged.sha256 !== ref.sha256
      ) {
        throw new DesignWorkerError('WORKER_INVALID_INPUT', `Missing staged reference slot ${ref.slot}.`, false);
      }
    }

    const now = this.now();
    const receipt: DesignWorkerReceipt = {
      protocol: 'design-worker.v1',
      attemptId: input.request.attemptId,
      specDigest: input.request.specDigest,
      requestDigest: input.request.requestDigest,
      workerEpoch: this.workerEpoch,
      remoteId: `remote_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      acceptedAt: now.toISOString(),
      receiptExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    };

    this.submitCount += 1;
    const promptDigest = sha256Hex(input.request.prompt);
    const derivedOrdinal = input.request.inference.seed - 100;
    const failOnceByPrompt =
      this.options.failOncePromptDigests?.includes(promptDigest) === true
      && !this.failedOnceKeys.has(`prompt:${promptDigest}`);
    if (failOnceByPrompt) this.failedOnceKeys.add(`prompt:${promptDigest}`);

    const failOnceByOrdinal =
      this.options.failOnceOrdinals?.includes(derivedOrdinal) === true
      && !this.failedOnceKeys.has(`ord:${input.request.generationId}:${derivedOrdinal}`);
    if (failOnceByOrdinal) this.failedOnceKeys.add(`ord:${input.request.generationId}:${derivedOrdinal}`);

    const shouldFail =
      this.options.failAfterSubmit === true
      || this.options.failSlotRoles?.includes(input.request.effectiveRole) === true
      || this.options.failPromptDigests?.includes(promptDigest) === true
      || failOnceByPrompt
      || failOnceByOrdinal
      || this.options.failPredicate?.(input.request, this.submitCount) === true;

    if (shouldFail) {
      this.jobs.set(input.request.attemptId, {
        workerEpoch: this.workerEpoch,
        requestDigest: input.request.requestDigest,
        request: input.request,
        receipt,
        state: 'FAILED',
        error: { code: 'WORKER_INFERENCE_FAILED', retryable: true },
      });
      await this.options.onAfterSubmit?.(input, receipt);
      return receipt;
    }

    const color = ROLE_COLORS[input.request.effectiveRole] ?? '#f5e9d6';
    const pngBuffer = await sharp({
      create: {
        width: input.request.inference.width,
        height: input.request.inference.height,
        channels: 3,
        background: color,
      },
    })
      .png()
      .toBuffer();
    const outputBytes = new Uint8Array(pngBuffer);
    const outputSha256 = sha256Hex(outputBytes);
    const outputMeta: DesignWorkerOutputMeta = {
      id: `out_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
      mime: 'image/png',
      sizeBytes: outputBytes.byteLength,
      sha256: outputSha256,
      width: input.request.inference.width,
      height: input.request.inference.height,
      downloadExpiresAt: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      inferenceMs: 120,
    };

    this.jobs.set(input.request.attemptId, {
      workerEpoch: this.workerEpoch,
      requestDigest: input.request.requestDigest,
      request: input.request,
      receipt,
      state: 'SUCCEEDED',
      outputMeta,
      outputBytes,
    });

    await this.options.onAfterSubmit?.(input, receipt);
    return receipt;
  }

  async readJob(input: ReadDesignWorkerJobInput): Promise<DesignWorkerStatus> {
    await this.options.onBeforeRead?.(input);

    if (input.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Worker epoch changed.', false);
    }
    const entry = this.jobs.get(input.attemptId);
    if (!entry || entry.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Attempt receipt absent in current epoch.', false);
    }
    if (entry.state === 'SUCCEEDED' && entry.outputMeta) {
      return {
        receipt: entry.receipt,
        state: 'SUCCEEDED',
        output: entry.outputMeta,
      };
    }
    if (entry.state === 'FAILED' && entry.error) {
      return {
        receipt: entry.receipt,
        state: 'FAILED',
        error: entry.error,
      };
    }
    return {
      receipt: entry.receipt,
      state: entry.state === 'CANCELLED' ? 'CANCELLED' : 'RUNNING',
    };
  }

  async cancelJob(input: CancelDesignWorkerJobInput): Promise<DesignWorkerStatus> {
    if (input.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Worker epoch changed.', false);
    }
    const entry = this.jobs.get(input.attemptId);
    if (!entry || entry.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_NOT_FOUND', 'Attempt not found on worker.', false);
    }
    if (this.options.cancellationMode === 'NONE') {
      throw new DesignWorkerError('WORKER_NOT_CANCELLABLE', 'Worker does not support cancellation.', false);
    }
    if (entry.state === 'QUEUED' || entry.state === 'RUNNING') {
      entry.state = 'CANCELLED';
    }
    return this.readJob(input);
  }

  async readOutput(input: ReadDesignWorkerOutputInput): Promise<DesignWorkerOutputBytes> {
    if (input.workerEpoch !== this.workerEpoch) {
      throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Worker epoch changed.', false);
    }
    const entry = this.jobs.get(input.attemptId);
    if (!entry || entry.workerEpoch !== this.workerEpoch || !entry.outputMeta || !entry.outputBytes) {
      throw new DesignWorkerError('WORKER_NOT_FOUND', 'Worker output not found.', false);
    }
    if (entry.outputMeta.id !== input.outputId) {
      throw new DesignWorkerError('WORKER_NOT_FOUND', 'Output ID mismatch.', false);
    }
    return {
      bytes: new Uint8Array(entry.outputBytes),
      sha256: entry.outputMeta.sha256,
      contentLength: entry.outputBytes.byteLength,
      mime: 'image/png',
    };
  }
}
