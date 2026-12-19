import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { inspect } from 'node:util';
import {
  resolveDesignOrchestratorOptions,
  resolveDesignSimulationFlags,
} from '../server/src/app/composition/design-generation-candidate';
import {
  ProviderKeyResolver,
  type AiProviderId,
  type ProviderHealthRecorder,
  type ProviderHealthState,
} from '../server/src/modules/ai-credentials';
import {
  DesignAiDigestCache,
  DesignCapabilityError,
  DesignDomainError,
  DesignMediaAdapter,
  DesignWorkerError,
  GuardedDesignAiCapabilities,
  HttpDesignWorkerAdapter,
  loadDesignRuntimeConfig,
  MockDesignAiCapabilities,
  canonicalDigest,
  createStructuredDesignAiCapabilities,
  readDesignWorkerToken,
  sha256Hex,
  workerRequestDigest,
  type CampaignPlannerInput,
  type CampaignPlannerResult,
  type CompilerInput,
  type DesignAiAttachmentBinary,
  type DesignAiCapabilitiesPort,
  type DesignWorkerRequest,
  type MarketingContentInput,
  type MarketingContentResult,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
  type QualityAssessmentInput,
  type QualityAssessmentResult,
} from '../server/src/modules/design-generation';
import {
  CloudinaryMediaBlobStore,
  type CloudinaryClient,
  type ProductMediaStore,
} from '../server/src/modules/product-media';
import {
  startDesignWorkerHttpFixture,
  type DesignWorkerHttpFixture,
} from './database/design-worker-http-fixture';

const fixtures = JSON.parse(
  readFileSync(new URL('../contracts/fixtures/design-generation-v1.json', import.meta.url), 'utf8'),
) as {
  valid: { caseId: string; scope: string; schema: string; value: Record<string, unknown> }[];
};

function fixtureValue<T>(caseId: string): T {
  const found = fixtures.valid.find((row) => row.caseId === caseId);
  assert.ok(found, `Missing fixture ${caseId}`);
  return structuredClone(found.value) as T;
}

const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082',
  'hex',
);

const LIVE_AI_SERVICES = {
  'product-understanding': {
    providerId: 'openai' as const,
    modelId: 'gpt-4o-mini',
    modelRevision: '2026-12-01',
  },
  'campaign-planner': {
    providerId: 'openai' as const,
    modelId: 'gpt-4o-mini',
    modelRevision: '2026-12-01',
  },
  'marketing-content': {
    providerId: 'openai' as const,
    modelId: 'gpt-4o-mini',
    modelRevision: '2026-12-01',
  },
  'creative-quality': {
    providerId: 'openai' as const,
    modelId: 'gpt-4o-mini',
    modelRevision: '2026-12-01',
  },
};

function buildWorkerRequest(input: {
  attemptId: string;
  workerEpoch: string;
  stageId: string;
  refSha256: string;
  refBytes: number;
  width?: number;
  height?: number;
  prompt?: string;
}): DesignWorkerRequest {
  const base: Omit<DesignWorkerRequest, 'requestDigest'> = {
    protocol: 'design-worker.v1',
    attemptId: input.attemptId,
    generationId: 'gen_1',
    slotId: 'slot_1',
    effectiveRole: 'hero',
    specDigest: 'a'.repeat(64),
    expectedWorkerEpoch: input.workerEpoch,
    profileId: 'flux_http_fixture_1',
    workflowDigest: 'e'.repeat(64),
    modelDigest: 'f'.repeat(64),
    prompt: input.prompt ?? 'Photograph one amber glass serum bottle on cream stone.',
    inference: {
      width: input.width ?? 16,
      height: input.height ?? 16,
      seed: 101,
      steps: 4,
      sampler: 'euler',
      scheduler: 'simple',
      guidance: 1,
    },
    references: [
      {
        slot: 1,
        stageId: input.stageId,
        sha256: input.refSha256,
        sizeBytes: input.refBytes,
        mime: 'image/png',
      },
    ],
    deadlineAt: '2026-12-30T10:00:00Z',
  };
  return {
    ...base,
    requestDigest: workerRequestDigest(base),
  };
}

function wrapMockAi(overrides: Partial<DesignAiCapabilitiesPort>): DesignAiCapabilitiesPort {
  const base: DesignAiCapabilitiesPort = new MockDesignAiCapabilities();
  return {
    understandProduct: (input, attachments, options) =>
      overrides.understandProduct
        ? overrides.understandProduct(input, attachments, options)
        : base.understandProduct(input, attachments, options),
    planCampaign: (input, options) =>
      overrides.planCampaign ? overrides.planCampaign(input, options) : base.planCampaign(input, options),
    writeMarketingContent: (input, options) =>
      overrides.writeMarketingContent
        ? overrides.writeMarketingContent(input, options)
        : base.writeMarketingContent(input, options),
    assessQuality: (input, attachments, options) =>
      overrides.assessQuality
        ? overrides.assessQuality(input, attachments, options)
        : base.assessQuality(input, attachments, options),
    compileImagePrompt: (input, options) =>
      overrides.compileImagePrompt
        ? overrides.compileImagePrompt(input, options)
        : base.compileImagePrompt(input, options),
  };
}

function buildUnderstandingInputs(count = 1, bytesPerRef = VALID_PNG_BYTES.byteLength): {
  input: ProductUnderstandingInput;
  attachments: DesignAiAttachmentBinary[];
} {
  const baseInput = fixtureValue<ProductUnderstandingInput>('UNDERSTANDING-IN');
  const references: ProductUnderstandingInput['references'][number][] = [];
  const attachments: DesignAiAttachmentBinary[] = [];
  for (let i = 0; i < count; i += 1) {
    const mediaId = i === 0 ? 'm_1' : `m_${i + 1}`;
    const attachmentId = `att_${i + 1}`;
    const bytes = bytesPerRef === VALID_PNG_BYTES.byteLength
      ? new Uint8Array(VALID_PNG_BYTES)
      : new Uint8Array(bytesPerRef).fill((i + 1) & 0xff);
    const sha256 = sha256Hex(bytes);
    references.push({
      mediaId,
      attachmentId,
      sha256,
      mime: 'image/png',
      width: 16,
      height: 16,
      sizeBytes: bytes.byteLength,
    });
    attachments.push({
      attachmentId,
      mime: 'image/png',
      sha256,
      bytes,
    });
  }
  const inputWithoutDigest = {
    analysisId: baseInput.analysisId,
    locale: baseInput.locale,
    product: baseInput.product,
    primaryMediaId: 'm_1',
    references,
  };
  return {
    input: {
      ...inputWithoutDigest,
      inputDigest: canonicalDigest(inputWithoutDigest),
    },
    attachments,
  };
}

describe('Phase 4 HTTP Worker Transport & AI Runtime Guardrails (DG-W01..DG-W03, DG-AI-G01..DG-AI-G03)', { concurrency: false }, () => {
  let fixture: DesignWorkerHttpFixture;
  let adapter: HttpDesignWorkerAdapter;

  before(async () => {
    fixture = await startDesignWorkerHttpFixture({
      bearerToken: 'secret-worker-bearer-token-phase4',
      initialEpoch: 'http_epoch_1',
      pollsBeforeSucceeded: 2,
    });
    adapter = new HttpDesignWorkerAdapter({
      baseUrl: fixture.baseUrl,
      expectedHostname: fixture.expectedHostname,
      bearerToken: fixture.bearerToken,
      allowLoopbackHttp: true,
    });
  });

  after(async () => {
    await fixture?.close();
  });

  it('DG-W01: authenticated health/capabilities (including 503 ready:false), staging replay, conflict, and >2 MiB client rejection', async () => {
    fixture.resetFaults();
    fixture.resetStats();

    const health = await adapter.getHealth();
    assert.deepEqual(health, {
      protocol: 'design-worker.v1',
      ready: true,
      workerEpoch: 'http_epoch_1',
    });

    // Wrong token -> WORKER_AUTH_REQUIRED(false)
    const badAuthAdapter = new HttpDesignWorkerAdapter({
      baseUrl: fixture.baseUrl,
      expectedHostname: fixture.expectedHostname,
      bearerToken: 'wrong-secret-token',
      allowLoopbackHttp: true,
    });
    await assert.rejects(
      () => badAuthAdapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_AUTH_REQUIRED'
        && err.retryable === false,
    );

    // Capabilities 200
    const caps = await adapter.getCapabilities();
    assert.equal(caps.ready, true);
    assert.equal(caps.profiles[0]?.id, 'flux_http_fixture_1');

    // Capabilities 503 with ready: false MUST return Capabilities per OpenAPI
    fixture.setFaults({ capabilitiesReady: false });
    const notReadyCaps = await adapter.getCapabilities();
    assert.equal(notReadyCaps.ready, false);
    assert.deepEqual(notReadyCaps.profiles, []);
    fixture.setFaults({ capabilitiesReady: true });

    // Capabilities 503 with Error JSON MUST throw retryable WORKER_UNAVAILABLE
    fixture.setFaults({ capabilities503ErrorOnce: true });
    await assert.rejects(
      () => adapter.getCapabilities(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_UNAVAILABLE'
        && err.retryable === true,
    );

    // Staging: 201 -> replay 200 same stageId -> mismatch 409 WORKER_CONFLICT
    const attemptId = 'attempt_w01_1';
    const refBytes = new Uint8Array(VALID_PNG_BYTES);
    const refSha = sha256Hex(refBytes);
    const stage1 = await adapter.stageReference({
      attemptId,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });
    assert.equal(stage1.staged.slot, 1);
    assert.equal(stage1.staged.sha256, refSha);
    assert.equal(stage1.staged.sizeBytes, refBytes.byteLength);

    const replayStage = await adapter.stageReference({
      attemptId,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });
    assert.equal(replayStage.staged.stageId, stage1.staged.stageId);

    const otherBytes = Buffer.from([1, 2, 3, 4, 5, 6]);
    await assert.rejects(
      () =>
        adapter.stageReference({
          attemptId,
          slot: 1,
          workerEpoch: 'http_epoch_1',
          sha256: sha256Hex(otherBytes),
          mime: 'image/png',
          bytes: new Uint8Array(otherBytes),
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_CONFLICT'
        && err.retryable === false,
    );

    // > 2 MiB ref MUST be rejected client-side BEFORE upload
    const oversizedBytes = new Uint8Array(2_097_153).fill(0x55);
    const oversizedSha = sha256Hex(oversizedBytes);
    const statsBeforeOversized = fixture.getStats().stagingRequests;
    await assert.rejects(
      () =>
        adapter.stageReference({
          attemptId,
          slot: 2,
          workerEpoch: 'http_epoch_1',
          sha256: oversizedSha,
          mime: 'image/png',
          bytes: oversizedBytes,
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_LIMIT'
        && err.retryable === false,
    );
    assert.equal(
      fixture.getStats().stagingRequests,
      statsBeforeOversized,
      'Oversized staging payload must fail before hitting network',
    );
  });

  it('DG-W02: submitJob (202 receipt check), QUEUED -> RUNNING -> SUCCEEDED polling, cancel, and verified PNG readOutput', async () => {
    fixture.resetFaults();
    fixture.resetStats();

    const refBytes = new Uint8Array(VALID_PNG_BYTES);
    const refSha = sha256Hex(refBytes);
    const attemptId = 'attempt_w02_poll';

    const staged = await adapter.stageReference({
      attemptId,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });

    const request = buildWorkerRequest({
      attemptId,
      workerEpoch: 'http_epoch_1',
      stageId: staged.staged.stageId,
      refSha256: refSha,
      refBytes: refBytes.byteLength,
    });

    const receipt = await adapter.submitJob({
      workerEpoch: 'http_epoch_1',
      request,
    });
    assert.equal(receipt.attemptId, attemptId);
    assert.equal(receipt.requestDigest, request.requestDigest);
    assert.equal(receipt.specDigest, request.specDigest);
    assert.equal(receipt.workerEpoch, 'http_epoch_1');

    // Poll 1 -> QUEUED, Poll 2 -> RUNNING, Poll 3 -> SUCCEEDED
    const poll1 = await adapter.readJob({ attemptId, workerEpoch: 'http_epoch_1' });
    assert.equal(poll1.state, 'QUEUED');
    const poll2 = await adapter.readJob({ attemptId, workerEpoch: 'http_epoch_1' });
    assert.equal(poll2.state, 'RUNNING');
    const poll3 = await adapter.readJob({ attemptId, workerEpoch: 'http_epoch_1' });
    assert.equal(poll3.state, 'SUCCEEDED');
    assert.equal(poll3.output.mime, 'image/png');

    const output = await adapter.readOutput({
      attemptId,
      outputId: poll3.output.id,
      workerEpoch: 'http_epoch_1',
    });
    assert.equal(output.mime, 'image/png');
    assert.equal(output.contentLength, output.bytes.byteLength);
    assert.equal(output.sha256, poll3.output.sha256);
    assert.equal(sha256Hex(output.bytes), poll3.output.sha256);

    // Corrupted receipt digest from server -> WORKER_OUTCOME_UNKNOWN
    const badReceiptAttempt = 'attempt_w02_bad_receipt';
    const stagedBad = await adapter.stageReference({
      attemptId: badReceiptAttempt,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });
    fixture.setFaults({ corruptNextSubmitReceiptDigest: true });
    await assert.rejects(
      () =>
        adapter.submitJob({
          workerEpoch: 'http_epoch_1',
          request: buildWorkerRequest({
            attemptId: badReceiptAttempt,
            workerEpoch: 'http_epoch_1',
            stageId: stagedBad.staged.stageId,
            refSha256: refSha,
            refBytes: refBytes.byteLength,
          }),
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_OUTCOME_UNKNOWN'
        && err.retryable === false,
    );

    // Cancel flow
    const cancelAttempt = 'attempt_w02_cancel';
    const stagedCancel = await adapter.stageReference({
      attemptId: cancelAttempt,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });
    await adapter.submitJob({
      workerEpoch: 'http_epoch_1',
      request: buildWorkerRequest({
        attemptId: cancelAttempt,
        workerEpoch: 'http_epoch_1',
        stageId: stagedCancel.staged.stageId,
        refSha256: refSha,
        refBytes: refBytes.byteLength,
      }),
    });
    const cancelled = await adapter.cancelJob({
      attemptId: cancelAttempt,
      workerEpoch: 'http_epoch_1',
    });
    assert.equal(cancelled.state, 'CANCELLED');
  });

  it('DG-W03: SSRF/host/URL guards, redirect rejection, 64 KiB JSON bomb, 16 MiB PNG bomb, SHA mismatch, malformed JSON, and zero token leakage', async () => {
    fixture.resetFaults();
    const secret = 'ultra-secret-bearer-token-do-not-leak-98765';

    // 1. Config / URL / Host pin negatives
    assert.throws(
      () =>
        new HttpDesignWorkerAdapter({
          baseUrl: 'http://worker.example.com',
          expectedHostname: 'worker.example.com',
          bearerToken: secret,
          allowLoopbackHttp: true,
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INVALID_INPUT'
        && !err.message.includes(secret),
    );
    assert.throws(
      () =>
        new HttpDesignWorkerAdapter({
          baseUrl: 'http://127.0.0.1:9000',
          expectedHostname: '127.0.0.1',
          bearerToken: secret,
          allowLoopbackHttp: false,
        }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INVALID_INPUT',
    );
    assert.throws(
      () =>
        new HttpDesignWorkerAdapter({
          baseUrl: 'https://evil.example.com',
          expectedHostname: 'trusted.example.com',
          bearerToken: secret,
        }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INVALID_INPUT',
    );
    for (const badUrl of [
      'https://user:pass@worker.example.com',
      'https://worker.example.com?foo=bar',
      'https://worker.example.com#frag',
    ]) {
      assert.throws(
        () =>
          new HttpDesignWorkerAdapter({
            baseUrl: badUrl,
            expectedHostname: 'worker.example.com',
            bearerToken: secret,
          }),
        (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INVALID_INPUT',
        badUrl,
      );
    }

    // 2. Secret non-leakage on adapter instance, JSON.stringify, util.inspect, and caught error messages
    const inspected = inspect(adapter, { showHidden: true, depth: 5 });
    assert.equal(inspected, 'HttpDesignWorkerAdapter {}');
    assert.equal(inspected.includes(fixture.bearerToken), false);
    assert.equal(JSON.stringify(adapter).includes(fixture.bearerToken), false);
    assert.equal(Object.getOwnPropertyNames(adapter).includes('bearerToken'), false);

    const leakyFetchAdapter = new HttpDesignWorkerAdapter({
      baseUrl: 'https://worker.example.com',
      expectedHostname: 'worker.example.com',
      bearerToken: secret,
      fetchImpl: async () => {
        throw new Error(`Socket failed with Authorization: Bearer ${secret} and raw ${secret}`);
      },
    });
    await assert.rejects(
      () => leakyFetchAdapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_UNAVAILABLE'
        && !err.message.includes(secret),
    );

    // 3. Path traversal attemptId / outputId
    const reqBeforeTraversal = fixture.getStats().totalRequests;
    await assert.rejects(
      () => adapter.readJob({ attemptId: '../escape', workerEpoch: 'http_epoch_1' }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INVALID_INPUT',
    );
    await assert.rejects(
      () =>
        adapter.readOutput({
          attemptId: 'ok_attempt',
          outputId: 'bad/output',
          workerEpoch: 'http_epoch_1',
        }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INVALID_INPUT',
    );
    assert.equal(fixture.getStats().totalRequests, reqBeforeTraversal);

    // 4. 302 redirect rejected via redirect: 'error'
    fixture.setFaults({ redirect302OnNext: true });
    await assert.rejects(
      () => adapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_UNAVAILABLE'
        && err.retryable === false,
    );

    // 5. > 64 KiB JSON bomb rejected as WORKER_INTEGRITY_FAILED
    fixture.setFaults({ jsonBombOnNext: true });
    await assert.rejects(
      () => adapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );

    // 6. Malformed JSON & invalid schema JSON rejected as WORKER_INTEGRITY_FAILED
    fixture.setFaults({ malformedJsonOnNext: true });
    await assert.rejects(
      () => adapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );
    fixture.setFaults({ invalidSchemaJsonOnNext: true });
    await assert.rejects(
      () => adapter.getHealth(),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );

    // 7. > 16 MiB PNG stream bomb (even when Content-Length lies = 100) + X-Content-SHA256 mismatch
    const refBytes = new Uint8Array(VALID_PNG_BYTES);
    const refSha = sha256Hex(refBytes);
    const attemptId = 'attempt_w03_output';
    const staged = await adapter.stageReference({
      attemptId,
      slot: 1,
      workerEpoch: 'http_epoch_1',
      sha256: refSha,
      mime: 'image/png',
      bytes: refBytes,
    });
    fixture.setFaults({ pollsBeforeSucceeded: 0 });
    await adapter.submitJob({
      workerEpoch: 'http_epoch_1',
      request: buildWorkerRequest({
        attemptId,
        workerEpoch: 'http_epoch_1',
        stageId: staged.staged.stageId,
        refSha256: refSha,
        refBytes: refBytes.byteLength,
      }),
    });
    const done = await adapter.readJob({ attemptId, workerEpoch: 'http_epoch_1' });
    assert.equal(done.state, 'SUCCEEDED');

    fixture.setFaults({ pngBombOnNext: true });
    await assert.rejects(
      () =>
        adapter.readOutput({
          attemptId,
          outputId: done.output.id,
          workerEpoch: 'http_epoch_1',
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );

    fixture.setFaults({ badOutputShaOnNext: true });
    await assert.rejects(
      () =>
        adapter.readOutput({
          attemptId,
          outputId: done.output.id,
          workerEpoch: 'http_epoch_1',
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );

    fixture.setFaults({ wrongOutputContentTypeOnNext: true });
    await assert.rejects(
      () =>
        adapter.readOutput({
          attemptId,
          outputId: done.output.id,
          workerEpoch: 'http_epoch_1',
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );

    fixture.setFaults({ missingOutputContentLengthOnNext: true });
    await assert.rejects(
      () =>
        adapter.readOutput({
          attemptId,
          outputId: done.output.id,
          workerEpoch: 'http_epoch_1',
        }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_INTEGRITY_FAILED'
        && err.retryable === false,
    );
  });

  it('DG-AI-G01: runtime config strictness (zero silent fallback), DB-over-env key precedence, observedFetch health transitions, and secret redaction', async () => {
    const defaultCfg = loadDesignRuntimeConfig({});
    assert.equal(defaultCfg.aiMode, 'fake');
    assert.equal(defaultCfg.workerMode, 'mock');

    assert.throws(
      () => loadDesignRuntimeConfig({ RECUT_DESIGN_AI_MODE: 'magic' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );
    assert.throws(
      () => loadDesignRuntimeConfig({ RECUT_DESIGN_AI_MODE: 'live' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );
    assert.throws(
      () =>
        loadDesignRuntimeConfig({
          RECUT_DESIGN_AI_MODE: 'live',
          RECUT_DESIGN_AI_CONFIG: '{invalid-json',
        }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );
    assert.throws(
      () => loadDesignRuntimeConfig({ RECUT_DESIGN_WORKER_MODE: 'http' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );
    assert.throws(
      () =>
        loadDesignRuntimeConfig({
          RECUT_DESIGN_WORKER_MODE: 'http',
          RECUT_DESIGN_WORKER_URL: 'http://remote.example.com',
          RECUT_DESIGN_WORKER_EXPECTED_HOST: 'remote.example.com',
          RECUT_DESIGN_WORKER_TOKEN: 'worker-secret-xyz',
        }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );

    const liveCfg = loadDesignRuntimeConfig({
      RECUT_DESIGN_AI_MODE: 'live',
      RECUT_DESIGN_AI_CONFIG: JSON.stringify(LIVE_AI_SERVICES),
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.example.com',
      RECUT_DESIGN_WORKER_EXPECTED_HOST: 'worker.example.com',
      RECUT_DESIGN_WORKER_TOKEN: 'super-secret-cfg-token',
    });
    assert.equal(liveCfg.aiMode, 'live');
    assert.equal(liveCfg.workerMode, 'http');
    assert.equal(readDesignWorkerToken(liveCfg), 'super-secret-cfg-token');
    assert.equal(JSON.stringify(liveCfg).includes('super-secret-cfg-token'), false);
    assert.equal(
      inspect(liveCfg, { showHidden: true, depth: 5 }).includes('super-secret-cfg-token'),
      false,
    );

    // Missing API key in live mode -> AUTH(false), zero silent fallback to mock
    const emptyResolver = new ProviderKeyResolver({
      readStored: async () => null,
      envKeys: {},
    });
    const plannerIn = fixtureValue<CampaignPlannerInput>('PLANNER-IN');
    const plannerOut = fixtureValue<CampaignPlannerResult>('PLANNER-OUT');
    let invokedWithMissingKey = 0;
    const missingKeyGuarded = new GuardedDesignAiCapabilities(
      createStructuredDesignAiCapabilities({
        provider: {
          async invoke() {
            invokedWithMissingKey += 1;
            return { payload: plannerOut, modelRevision: '2026-12-01' };
          },
        },
      }),
      {
        mode: 'live',
        services: liveCfg.aiConfig,
        keyResolver: emptyResolver,
      },
    );
    await assert.rejects(
      () => missingKeyGuarded.planCampaign(plannerIn, { ownerScope: 'proj_1' }),
      (err: unknown) =>
        err instanceof DesignCapabilityError
        && err.category === 'AUTH'
        && err.retryable === false,
    );
    assert.equal(invokedWithMissingKey, 0);

    // ProviderKeyResolver DB-first precedence + createObservedFetch health recording + secret redaction
    const dbSecret = 'db-openai-live-key-secret-001';
    const envSecret = 'env-openai-fallback-secret-002';
    const keyResolver = new ProviderKeyResolver({
      readStored: async (provider) => (provider === 'openai' ? { apiKey: dbSecret } : null),
      envKeys: { openai: envSecret, groq: 'env-groq-key-003' },
    });
    const healthEvents: { provider: AiProviderId; state: ProviderHealthState }[] = [];
    const healthRecorder: ProviderHealthRecorder = {
      async record(provider, state) {
        healthEvents.push({ provider, state });
      },
    };

    const fetchStatusSequence = [429, 200];
    const bridged = createStructuredDesignAiCapabilities({
      provider: () => ({
        async invoke(req) {
          assert.equal(req.apiKey, dbSecret);
          assert.ok(req.observedFetch);
          const nextStatus = fetchStatusSequence.shift() ?? 200;
          await req.observedFetch('https://api.openai.invalid/v1/responses');
          if (nextStatus === 429) {
            throw new DesignCapabilityError('RATE_LIMIT', true, `Throttled using ${dbSecret}`, 0);
          }
          return {
            payload: plannerOut,
            modelRevision: '2026-12-01',
          };
        },
      }),
    });

    let callIdx = 0;
    const statuses = [429, 200];
    const guardedLive = new GuardedDesignAiCapabilities(bridged, {
      mode: 'live',
      services: liveCfg.aiConfig,
      keyResolver,
      healthRecorder,
      fetchImpl: async () => {
        const status = statuses[callIdx] ?? 200;
        callIdx += 1;
        return new Response('{}', { status });
      },
      sleep: async () => undefined,
      retryBaseDelayMs: 0,
    });

    const res = await guardedLive.planCampaign(plannerIn, { ownerScope: 'proj_health' });
    assert.equal(res.plan.generationId, plannerOut.plan.generationId);
    assert.deepEqual(healthEvents, [
      { provider: 'openai', state: 'quota_limited' },
      { provider: 'openai', state: 'ok' },
    ]);

    // Ensure secret is scrubbed from thrown errors & util.inspect
    const errWithSecretGuarded = new GuardedDesignAiCapabilities(
      createStructuredDesignAiCapabilities({
        provider: {
          async invoke() {
            throw new DesignCapabilityError('AUTH', false, `Upstream rejected ${dbSecret}`);
          },
        },
      }),
      {
        mode: 'live',
        services: liveCfg.aiConfig,
        keyResolver,
        healthRecorder,
      },
    );
    await assert.rejects(
      () => errWithSecretGuarded.planCampaign(plannerIn, { ownerScope: 'proj_secret' }),
      (err: unknown) =>
        err instanceof DesignCapabilityError
        && err.category === 'AUTH'
        && !err.message.includes(dbSecret),
    );
    assert.equal(inspect(guardedLive, { showHidden: true, depth: 5 }).includes(dbSecret), false);
    assert.equal(JSON.stringify(guardedLive).includes(dbSecret), false);
  });

  it('DG-AI-G02: per-stage budgets (45s vision / 30s text), timeout abort, <=2 invocation cap, retryAfter cap, attachment caps, and Ajv BAD_OUTPUT rejection', async () => {
    const plannerIn = fixtureValue<CampaignPlannerInput>('PLANNER-IN');
    const plannerOut = fixtureValue<CampaignPlannerResult>('PLANNER-OUT');
    const copyIn = fixtureValue<MarketingContentInput>('COPY-IN');
    const copyOut = fixtureValue<MarketingContentResult>('COPY-OUT');
    const qualityIn = fixtureValue<QualityAssessmentInput>('QUALITY-IN');
    const qualityOut = fixtureValue<QualityAssessmentResult>('QUALITY-OUT');
    const { input: underIn, attachments: underAtts } = buildUnderstandingInputs(1);
    const underOut = fixtureValue<ProductUnderstandingResult>('UNDERSTANDING-OUT');

    // 1. Default deadlineMs propagation: 45_000 for vision, 30_000 for text
    const observedDeadlines: Record<string, number> = {};
    const deadlineBridge = createStructuredDesignAiCapabilities({
      provider: {
        async invoke(req) {
          observedDeadlines[req.service] = req.deadlineMs;
          if (req.service === 'product-understanding') return { payload: underOut, modelRevision: 'r1' };
          if (req.service === 'campaign-planner') return { payload: plannerOut, modelRevision: 'r1' };
          if (req.service === 'marketing-content') return { payload: copyOut, modelRevision: 'r1' };
          return { payload: qualityOut, modelRevision: 'r1' };
        },
      },
    });
    const guardedDeadlines = new GuardedDesignAiCapabilities(deadlineBridge, { mode: 'fake' });
    await guardedDeadlines.understandProduct(underIn, underAtts);
    await guardedDeadlines.planCampaign(plannerIn);
    await guardedDeadlines.writeMarketingContent(copyIn);
    await guardedDeadlines.assessQuality(qualityIn, underAtts);
    assert.equal(observedDeadlines['product-understanding'], 45_000);
    assert.equal(observedDeadlines['creative-quality'], 45_000);
    assert.equal(observedDeadlines['campaign-planner'], 30_000);
    assert.equal(observedDeadlines['marketing-content'], 30_000);

    // 2. Timeout enforcement -> TIMEOUT(true), retried up to max 2 attempts
    let timeoutCalls = 0;
    const hangingAi = wrapMockAi({
      async planCampaign() {
        timeoutCalls += 1;
        return new Promise<CampaignPlannerResult>(() => undefined);
      },
    });
    const timeoutGuarded = new GuardedDesignAiCapabilities(hangingAi, {
      mode: 'fake',
      services: {
        'campaign-planner': {
          providerId: 'openai',
          modelId: 'gpt-4o-mini',
          modelRevision: 'r1',
          timeoutMs: 20,
          maxInvocations: 2,
        },
      },
      sleep: async () => undefined,
      retryBaseDelayMs: 0,
    });
    await assert.rejects(
      () => timeoutGuarded.planCampaign(plannerIn),
      (err: unknown) =>
        err instanceof DesignCapabilityError
        && err.category === 'TIMEOUT'
        && err.retryable === true,
    );
    assert.equal(timeoutCalls, 2);

    // 3. Retry cap <= 2 on transient RATE_LIMIT/UNAVAILABLE + Retry-After capped at 60_000ms
    const sleptMs: number[] = [];
    let transientCalls = 0;
    const transientAi = wrapMockAi({
      async planCampaign() {
        transientCalls += 1;
        throw new DesignCapabilityError('RATE_LIMIT', true, 'Rate limited', 120_000);
      },
    });
    const transientGuarded = new GuardedDesignAiCapabilities(transientAi, {
      mode: 'fake',
      sleep: async (ms) => {
        sleptMs.push(ms);
      },
    });
    await assert.rejects(
      () => transientGuarded.planCampaign(plannerIn),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'RATE_LIMIT',
    );
    assert.equal(transientCalls, 2);
    assert.deepEqual(sleptMs, [60_000]);

    // 4. ZERO retry on AUTH / SAFETY / CONFIG / BAD_OUTPUT
    for (const nonRetryCategory of ['AUTH', 'SAFETY', 'CONFIG', 'BAD_OUTPUT'] as const) {
      let calls = 0;
      const failAi = wrapMockAi({
        async planCampaign() {
          calls += 1;
          throw new DesignCapabilityError(nonRetryCategory, false, `Non-retryable ${nonRetryCategory}`);
        },
      });
      const guardedNonRetry = new GuardedDesignAiCapabilities(failAi, {
        mode: 'fake',
        sleep: async () => undefined,
      });
      await assert.rejects(
        () => guardedNonRetry.planCampaign(plannerIn),
        (err: unknown) =>
          err instanceof DesignCapabilityError
          && err.category === nonRetryCategory
          && err.retryable === false,
      );
      assert.equal(calls, 1, `Expected zero retry for ${nonRetryCategory}`);
    }

    // 5. Attachment caps on understandProduct: >10 images, >2 MiB each, >12 MiB total, sha256 mismatch
    let innerUnderCalls = 0;
    const mockUnderstandingBase: DesignAiCapabilitiesPort = new MockDesignAiCapabilities();
    const countingMock = wrapMockAi({
      async understandProduct(input, attachments, options) {
        innerUnderCalls += 1;
        return mockUnderstandingBase.understandProduct(input, attachments, options);
      },
    });
    const guardedCaps = new GuardedDesignAiCapabilities(countingMock, { mode: 'fake' });

    const eleven = buildUnderstandingInputs(11);
    await assert.rejects(
      () => guardedCaps.understandProduct(eleven.input, eleven.attachments),
      (err: unknown) =>
        err instanceof DesignCapabilityError && err.category === 'CAPABILITY' && !err.retryable,
    );

    const tooBigSingle = buildUnderstandingInputs(1, 2_097_153);
    await assert.rejects(
      () => guardedCaps.understandProduct(tooBigSingle.input, tooBigSingle.attachments),
      (err: unknown) =>
        err instanceof DesignCapabilityError && err.category === 'CAPABILITY' && !err.retryable,
    );

    const tooBigTotal = buildUnderstandingInputs(7, 1_900_000); // 13.3 MB > 12 MiB
    await assert.rejects(
      () => guardedCaps.understandProduct(tooBigTotal.input, tooBigTotal.attachments),
      (err: unknown) =>
        err instanceof DesignCapabilityError && err.category === 'CAPABILITY' && !err.retryable,
    );

    const badSha = buildUnderstandingInputs(1);
    badSha.attachments[0]!.bytes[0] ^= 0xff;
    await assert.rejects(
      () => guardedCaps.understandProduct(badSha.input, badSha.attachments),
      (err: unknown) =>
        err instanceof DesignCapabilityError && err.category === 'INTEGRITY' && !err.retryable,
    );
    assert.equal(innerUnderCalls, 0);

    // 6. Ajv schema validation failure -> BAD_OUTPUT(false) with ZERO retry
    let badSchemaCalls = 0;
    const badSchemaAi = wrapMockAi({
      async writeMarketingContent() {
        badSchemaCalls += 1;
        return {
          ...copyOut,
          fields: {
            ...copyOut.fields,
            hashtags: ['invalid-no-hash'],
          },
        };
      },
    });
    const guardedSchema = new GuardedDesignAiCapabilities(badSchemaAi, {
      mode: 'fake',
      sleep: async () => undefined,
    });
    await assert.rejects(
      () => guardedSchema.writeMarketingContent(copyIn),
      (err: unknown) =>
        err instanceof DesignCapabilityError
        && err.category === 'BAD_OUTPUT'
        && err.retryable === false,
    );
    assert.equal(badSchemaCalls, 1);

    // Also verify compileImagePrompt output schema validation
    const mockCompileBase: DesignAiCapabilitiesPort = new MockDesignAiCapabilities();
    const badCompileAi = wrapMockAi({
      async compileImagePrompt(input: CompilerInput) {
        return {
          ...(await mockCompileBase.compileImagePrompt(input)),
          specDigest: 'not-a-sha256',
        };
      },
    });
    const guardedCompile = new GuardedDesignAiCapabilities(badCompileAi, { mode: 'fake' });
    await assert.rejects(
      () => guardedCompile.compileImagePrompt(fixtureValue<CompilerInput>('COMPILE-IN')),
      (err: unknown) =>
        err instanceof DesignCapabilityError
        && err.category === 'BAD_OUTPUT'
        && err.retryable === false,
    );
  });

  it('DG-AI-G03: 24h scoped DigestCache isolates fake vs live, isolates owners, expires after 24h, supports invalidateOwner, and bypassCache forces fresh call', async () => {
    let nowMs = Date.parse('2026-12-16T00:00:00Z');
    const cache = new DesignAiDigestCache({
      clock: () => nowMs,
    });

    const copyIn = fixtureValue<MarketingContentInput>('COPY-IN');
    const copyOut = fixtureValue<MarketingContentResult>('COPY-OUT');
    let copyCalls = 0;
    let shouldFail = false;

    const inner = wrapMockAi({
      async writeMarketingContent() {
        copyCalls += 1;
        if (shouldFail) {
          throw new DesignCapabilityError('UNAVAILABLE', true, 'Transient error must not be cached');
        }
        return {
          ...copyOut,
          fields: {
            ...copyOut.fields,
            headline: `Generated copy #${copyCalls}`,
          },
        };
      },
    });

    const fakeGuarded = new GuardedDesignAiCapabilities(inner, {
      mode: 'fake',
      cache,
      clock: () => new Date(nowMs),
      sleep: async () => undefined,
      retryBaseDelayMs: 0,
    });

    // Errors are never cached
    shouldFail = true;
    await assert.rejects(
      () => fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'UNAVAILABLE',
    );
    assert.equal(copyCalls, 2);
    assert.equal(cache.size, 0);

    // First valid call populates cache; second identical call hits cache
    shouldFail = false;
    copyCalls = 0;
    const hit1 = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' });
    const hit2 = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' });
    assert.equal(copyCalls, 1);
    assert.equal(hit1.fields.headline, 'Generated copy #1');
    assert.equal(hit2.fields.headline, 'Generated copy #1');

    // Cross-ownerScope isolation
    const hitOwnerB = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_B' });
    assert.equal(copyCalls, 2);
    assert.equal(hitOwnerB.fields.headline, 'Generated copy #2');

    // fake vs live isolation sharing same DesignAiDigestCache
    const keyResolver = new ProviderKeyResolver({
      readStored: async () => ({ apiKey: 'live-cache-test-key' }),
      envKeys: {},
    });
    const liveGuarded = new GuardedDesignAiCapabilities(inner, {
      mode: 'live',
      services: LIVE_AI_SERVICES,
      keyResolver,
      cache,
      clock: () => new Date(nowMs),
    });
    const hitLiveA = await liveGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' });
    assert.equal(copyCalls, 3);
    assert.equal(hitLiveA.fields.headline, 'Generated copy #3');

    // bypassCache: true (CONTENT_REGEN) MUST skip cache read and call inner every time
    const regenFresh1 = await fakeGuarded.writeMarketingContent(copyIn, {
      ownerScope: 'owner_A',
      bypassCache: true,
    });
    const regenFresh2 = await fakeGuarded.writeMarketingContent(copyIn, {
      ownerScope: 'owner_A',
      bypassCache: true,
    });
    assert.equal(copyCalls, 5);
    assert.equal(regenFresh1.fields.headline, 'Generated copy #4');
    assert.equal(regenFresh2.fields.headline, 'Generated copy #5');

    // invalidateOwner('owner_A') clears owner_A only, keeping owner_B cached
    const removed = cache.invalidateOwner('owner_A');
    assert.ok(removed >= 1);
    const cachedOwnerB = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_B' });
    assert.equal(copyCalls, 5);
    assert.equal(cachedOwnerB.fields.headline, 'Generated copy #2');

    const missOwnerA = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' });
    assert.equal(copyCalls, 6);
    assert.equal(missOwnerA.fields.headline, 'Generated copy #6');

    // 24h TTL expiry
    nowMs += 86_400_000 + 1;
    const afterExpiry = await fakeGuarded.writeMarketingContent(copyIn, { ownerScope: 'owner_A' });
    assert.equal(copyCalls, 7);
    assert.equal(afterExpiry.fields.headline, 'Generated copy #7');
  });

  it('DG-CLD-01: DesignMediaAdapter round-trips private blobs via CloudinaryMediaBlobStore with exact image formats and SHA-256 verification', async () => {
    const uploadedBlobs = new Map<string, Buffer>();
    const downloadCalls: Array<{ publicId: string; format: string; type: string }> = [];
    let tamperNextDownload = false;

    const mockClient: CloudinaryClient = {
      async uploadStream(options, bytes) {
        assert.equal(options.resource_type, 'image');
        assert.equal(options.type, 'authenticated');
        assert.equal(options.overwrite, false);
        uploadedBlobs.set(options.public_id, Buffer.from(bytes));
        return {
          public_id: options.public_id,
          bytes: bytes.byteLength,
        };
      },
      privateDownloadUrl(publicId, format, options) {
        downloadCalls.push({ publicId, format, type: options.type });
        assert.equal(options.resource_type, 'image');
        assert.equal(options.type, 'authenticated');
        return `https://api.cloudinary.test/download/${encodeURIComponent(publicId)}.${format}`;
      },
      async destroy(publicId, options) {
        assert.equal(options.resource_type, 'image');
        assert.equal(options.type, 'authenticated');
        assert.equal(options.invalidate, true);
        uploadedBlobs.delete(publicId);
        return { result: 'ok' };
      },
    };

    const blobStore = new CloudinaryMediaBlobStore({
      cloudName: 'test-cloud',
      apiKey: 'test-api-key',
      apiSecret: 'test-api-secret',
      environment: 'dev',
      client: mockClient,
      async fetchBytes(url) {
        const prefix = 'https://api.cloudinary.test/download/';
        const withoutPrefix = url.slice(prefix.length);
        const dotIdx = withoutPrefix.lastIndexOf('.');
        const publicId = decodeURIComponent(withoutPrefix.slice(0, dotIdx));
        const stored = uploadedBlobs.get(publicId);
        if (!stored) return { status: 404, bytes: Buffer.alloc(0) };
        if (tamperNextDownload) {
          const corrupted = Buffer.from(stored);
          corrupted[0] = (corrupted[0] ?? 0) ^ 0xff;
          return { status: 200, bytes: corrupted };
        }
        return { status: 200, bytes: stored };
      },
    });

    const adapter = new DesignMediaAdapter({} as unknown as ProductMediaStore, blobStore, {
      storageEnvironment: 'dev',
    });

    const projectId = '00000000-0000-4000-8000-000000000123';
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const pngSha = sha256Hex(pngBytes);
    const storedPng = await adapter.storePrivateBlob({
      projectId,
      kind: 'IMAGE',
      mime: 'image/png',
      bytes: pngBytes,
      expectedSha256: pngSha,
    });
    assert.ok(storedPng.storageKey.startsWith(`recut/dev/${projectId}/design/image/`));
    assert.ok(uploadedBlobs.has(storedPng.storageKey));

    const roundTripPng = await adapter.readAndVerifyPrivateBlob({
      storageKey: storedPng.storageKey,
      mimeType: 'image/png',
      expectedSha256: pngSha,
    });
    assert.deepEqual(roundTripPng, pngBytes);
    assert.equal(downloadCalls.at(-1)?.format, 'png');
    assert.equal(downloadCalls.at(-1)?.type, 'authenticated');

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]);
    const jpegSha = sha256Hex(jpegBytes);
    const storedJpeg = await adapter.storePrivateBlob({
      projectId,
      kind: 'DERIVATIVE',
      mime: 'image/jpeg',
      bytes: jpegBytes,
      expectedSha256: jpegSha,
    });
    const roundTripJpeg = await adapter.readAndVerifyPrivateBlob({
      storageKey: storedJpeg.storageKey,
      mimeType: 'image/jpeg',
      expectedSha256: jpegSha,
    });
    assert.deepEqual(roundTripJpeg, jpegBytes);
    assert.equal(downloadCalls.at(-1)?.format, 'jpg');

    tamperNextDownload = true;
    await assert.rejects(
      () =>
        adapter.readAndVerifyPrivateBlob({
          storageKey: storedPng.storageKey,
          mimeType: 'image/png',
          expectedSha256: pngSha,
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_INTEGRITY_FAILED',
    );
  });

  it('DG-E2E-CFG-01: loadDesignRuntimeConfig accepts shared RECUT_DESIGN_WORKER_HOST and fails closed on host conflict', () => {
    const sharedHostCfg = loadDesignRuntimeConfig({
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
      RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
      RECUT_DESIGN_WORKER_TOKEN: 'shared-host-worker-secret-token-1234',
    });
    assert.equal(sharedHostCfg.workerMode, 'http');
    assert.equal(sharedHostCfg.workerHttp?.expectedHostname, 'worker.ngrok-free.dev');
    assert.equal(readDesignWorkerToken(sharedHostCfg), 'shared-host-worker-secret-token-1234');

    // Mismatch between URL host and RECUT_DESIGN_WORKER_HOST fails closed
    assert.throws(
      () =>
        loadDesignRuntimeConfig({
          RECUT_DESIGN_WORKER_MODE: 'http',
          RECUT_DESIGN_WORKER_URL: 'https://other.ngrok-free.dev/',
          RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
          RECUT_DESIGN_WORKER_TOKEN: 'shared-host-worker-secret-token-1234',
        }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );

    // Conflicting RECUT_DESIGN_WORKER_EXPECTED_HOST and RECUT_DESIGN_WORKER_HOST fails closed
    assert.throws(
      () =>
        loadDesignRuntimeConfig({
          RECUT_DESIGN_WORKER_MODE: 'http',
          RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
          RECUT_DESIGN_WORKER_EXPECTED_HOST: 'worker.ngrok-free.dev',
          RECUT_DESIGN_WORKER_HOST: 'other.ngrok-free.dev',
          RECUT_DESIGN_WORKER_TOKEN: 'shared-host-worker-secret-token-1234',
        }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CONFIG' && !err.retryable,
    );

    // Matching both keys (case-insensitive) succeeds
    const bothMatching = loadDesignRuntimeConfig({
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
      RECUT_DESIGN_WORKER_EXPECTED_HOST: 'WORKER.NGROK-FREE.DEV',
      RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
      RECUT_DESIGN_WORKER_TOKEN: 'shared-host-worker-secret-token-1234',
    });
    assert.equal(bothMatching.workerHttp?.expectedHostname, 'WORKER.NGROK-FREE.DEV');
  });

  it('DG-E2E-CFG-02: HTTP worker composition defaults polling budget to cover real GPU inference deadline (>= 300s)', () => {
    const httpCfg = loadDesignRuntimeConfig({
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
      RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
      RECUT_DESIGN_WORKER_TOKEN: 'gpu-poll-budget-secret-token-1234',
    });
    const resolvedHttp = resolveDesignOrchestratorOptions({ runtimeConfig: httpCfg });
    assert.ok((resolvedHttp.workerPollIntervalMs ?? 0) >= 1_000);
    assert.ok(
      (resolvedHttp.workerPollIntervalMs ?? 0) * (resolvedHttp.workerMaxPollAttempts ?? 0) >= 300_000,
      'HTTP worker polling budget must cover the 300s worker deadline',
    );

    const overridden = resolveDesignOrchestratorOptions({
      runtimeConfig: httpCfg,
      orchestratorOptions: { workerPollIntervalMs: 50, workerMaxPollAttempts: 10 },
    });
    assert.equal(overridden.workerPollIntervalMs, 50);
    assert.equal(overridden.workerMaxPollAttempts, 10);

    const mockCfg = loadDesignRuntimeConfig({});
    const resolvedMock = resolveDesignOrchestratorOptions({ runtimeConfig: mockCfg });
    assert.equal(resolvedMock.workerPollIntervalMs, undefined);
    assert.equal(resolvedMock.workerMaxPollAttempts, undefined);
  });

  it('DG-E2E-CFG-03: composition separates workerSimulated from aiSimulated for honest real-GPU status', () => {
    const httpFakeAi = loadDesignRuntimeConfig({
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
      RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
      RECUT_DESIGN_WORKER_TOKEN: 'sim-flag-secret-token-1234567890',
    });
    assert.deepEqual(resolveDesignSimulationFlags({ runtimeConfig: httpFakeAi }), {
      workerSimulated: false,
      aiSimulated: true,
    });

    const mockAll = loadDesignRuntimeConfig({});
    assert.deepEqual(resolveDesignSimulationFlags({ runtimeConfig: mockAll }), {
      workerSimulated: true,
      aiSimulated: true,
    });

    const liveAll = loadDesignRuntimeConfig({
      RECUT_DESIGN_AI_MODE: 'live',
      RECUT_DESIGN_AI_CONFIG: JSON.stringify(LIVE_AI_SERVICES),
      RECUT_DESIGN_WORKER_MODE: 'http',
      RECUT_DESIGN_WORKER_URL: 'https://worker.ngrok-free.dev/',
      RECUT_DESIGN_WORKER_HOST: 'worker.ngrok-free.dev',
      RECUT_DESIGN_WORKER_TOKEN: 'sim-flag-secret-token-1234567890',
    });
    assert.deepEqual(resolveDesignSimulationFlags({ runtimeConfig: liveAll }), {
      workerSimulated: false,
      aiSimulated: false,
    });
  });
});
