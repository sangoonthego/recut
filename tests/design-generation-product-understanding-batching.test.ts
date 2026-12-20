import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  batchMediaAlias,
  normalizeSingleBatchUnderstanding,
  parseRateLimitResetMs,
} from '../server/src/app/composition/product-understanding-batching';
import { withManagedDesign } from '../server/src/app/composition/managed-design-ai';
import { DesignCapabilityError, MockDesignAiCapabilities } from '../server/src/modules/design-generation';
import { type ConnectionTransport } from '../server/src/modules/ai-connections';

function makeRefs(count: number, byteSize = 2000) {
  const images = Array.from({ length: count }, (_, idx) => {
    const bytes = new Uint8Array(byteSize);
    bytes[0] = idx + 1;
    return { mime: 'image/jpeg' as const, bytes };
  });
  const references = images.map((img, idx) => ({
    mediaId: `00000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, '0')}`,
    attachmentId: `att_${idx + 1}`,
    sha256: createHash('sha256').update(img.bytes).digest('hex'),
    mime: img.mime,
    width: 1024,
    height: 1024,
    sizeBytes: img.bytes.byteLength,
  }));
  return { references, images };
}

const mockExecutionService = {
  async designExecution() {
    return {
      configId: 'cfg-1',
      key: 'gsk_test_redacted_key_value_1234',
      selection: {
        id: 'sel-1',
        name: 'Groq Qwen',
        connectionVersionId: 'ver-1',
        catalogId: 'cat-1',
        modelId: 'qwen/qwen3.8-27b',
        createdBy: 'u1',
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      version: {
        id: 'ver-1',
        connectionId: 'conn-1',
        revision: 1,
        baseUrl: 'https://api.groq.com/openai/v1',
        protocol: 'openai_chat_completions' as const,
        last4: '1234',
        ciphertext: new Uint8Array(),
        iv: new Uint8Array(),
        authTag: new Uint8Array(),
        keyVersion: 1,
        createdBy: 'u1',
        createdAt: '2026-12-20T00:00:00.000Z',
      },
    };
  },
};

describe('Managed Product Understanding MVP (1-2 selected images, single request, provenance & usage)', () => {
  it('executes 2-image managed analysis in 1 request, remaps IMG_k aliases, and captures real provider usage', async () => {
    const { references, images } = makeRefs(2);
    let requestCount = 0;
    let transmittedImages = 0;

    const transport: ConnectionTransport = {
      async request(_baseUrl, _key, _path, body) {
        requestCount += 1;
        const reqBody = body as { messages: { content: unknown }[] };
        const content = reqBody.messages[1]!.content as { type: string; text?: string }[];
        transmittedImages = content.filter((p) => p.type === 'image_url').length;
        const input = JSON.parse(content[0]!.text!) as { mediaIds: string[] };
        assert.deepEqual(input.mediaIds, [batchMediaAlias(0), batchMediaAlias(1)]);

        return {
          status: 200,
          body: {
            id: 'chatcmpl-test-123',
            usage: { prompt_tokens: 1420, completion_tokens: 380 },
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  facts: [{
                    factId: 'f1',
                    field: 'brand',
                    value: 'Good Molecules',
                    origin: 'OBSERVED',
                    evidence: [{ mediaId: 'IMG_1', observation: 'Logo Good Molecules trên nhãn chai' }],
                  }],
                  references: [
                    { mediaId: 'IMG_1', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [{ mediaId: 'IMG_1', observation: 'Ảnh chính diện rõ nét' }] },
                    { mediaId: 'IMG_2', roles: ['PACKAGING'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [{ mediaId: 'IMG_2', observation: 'Hộp giấy màu vàng' }] },
                  ],
                  missingFields: ['materials'],
                }),
              },
            }],
          },
        };
      },
    };

    const managed = withManagedDesign(new MockDesignAiCapabilities(), mockExecutionService, transport);
    const res = await managed.understandProduct(
      {
        analysisId: 'an-mvp-2',
        locale: 'vi-VN',
        product: {
          id: 'p1', projectId: 'proj-1', name: 'Discoloration Correcting Serum', brand: 'Good Molecules',
          category: 'Skincare', description: 'Serum', benefits: [], ingredients: [], claims: [],
          createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z',
        },
        primaryMediaId: references[0]!.mediaId,
        references,
        inputDigest: 'a'.repeat(64),
      },
      references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
      { jobId: 'job-1', ownerScope: 'proj-1' },
    );

    assert.equal(requestCount, 1);
    assert.equal(transmittedImages, 2);
    assert.equal(res.references.length, 2);
    assert.equal(res.references[0]!.mediaId, references[0]!.mediaId);
    assert.equal(res.references[1]!.mediaId, references[1]!.mediaId);
    assert.equal(res.facts[0]!.evidence[0]!.mediaId, references[0]!.mediaId);
    assert.deepEqual(res.provenance.usage, { inputTokens: 1420, outputTokens: 380 });
    assert.equal(res.provenance.executionId, 'chatcmpl-test-123');
  });

  it('rejects >2 images directly at the managed MVP boundary without issuing any provider request', async () => {
    const { references, images } = makeRefs(5);
    let requestCount = 0;
    const managed = withManagedDesign(new MockDesignAiCapabilities(), mockExecutionService, {
      async request() {
        requestCount += 1;
        return { status: 200, body: {} };
      },
    });

    await assert.rejects(
      () => managed.understandProduct(
        {
          analysisId: 'an-too-many',
          locale: 'vi-VN',
          product: {
            id: 'p1', projectId: 'proj-1', name: 'Serum', brand: 'GM', category: 'Skincare', description: 'Serum',
            benefits: [], ingredients: [], claims: [],
            createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z',
          },
          primaryMediaId: references[0]!.mediaId,
          references,
          inputDigest: 'b'.repeat(64),
        },
        references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
        { jobId: 'job-2', ownerScope: 'proj-1' },
      ),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'CAPABILITY',
    );
    assert.equal(requestCount, 0);
  });

  it('preserves sanitized 4xx diagnostics without leaking API keys and parses reset duration headers', async () => {
    assert.equal(parseRateLimitResetMs('44.917s'), 44917);
    assert.equal(parseRateLimitResetMs('500ms'), 500);

    const { references, images } = makeRefs(2);
    const normalized = normalizeSingleBatchUnderstanding(references, {
      facts: [{ factId: 'f1', field: 'brand', value: 'GM', origin: 'OBSERVED', evidence: ['ambiguous plain string'] }],
      references: references.map((r) => ({ mediaId: r.mediaId, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: ['ok'] })),
      missingFields: [],
    });
    // Plain-string fact evidence is NOT fabricated on 2-image inputs
    assert.deepEqual((normalized.facts[0] as { evidence: unknown[] }).evidence, ['ambiguous plain string']);

    const failingManaged = withManagedDesign(new MockDesignAiCapabilities(), mockExecutionService, {
      async request() {
        return { status: 400, body: null, errorSummary: 'HTTP 400 · invalid_request_error · Bad payload' };
      },
    });
    await assert.rejects(
      () => failingManaged.understandProduct(
        {
          analysisId: 'an-400',
          locale: 'vi-VN',
          product: {
            id: 'p1', projectId: 'proj-1', name: 'Serum', brand: 'GM', category: 'Skincare', description: 'Serum',
            benefits: [], ingredients: [], claims: [],
            createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z',
          },
          primaryMediaId: references[0]!.mediaId,
          references,
          inputDigest: 'c'.repeat(64),
        },
        references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
        { jobId: 'job-3', ownerScope: 'proj-1' },
      ),
      (err: unknown) => err instanceof DesignCapabilityError
        && err.message.includes('HTTP 400')
        && !err.message.includes('gsk_test_redacted_key_value_1234'),
    );
  });
});
