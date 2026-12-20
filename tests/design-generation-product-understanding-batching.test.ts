import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  mergeProductUnderstandingBatches,
  normalizeSingleBatchUnderstanding,
  parseRateLimitResetMs,
  partitionUnderstandingReferences,
  prepareBatchImagesForVision,
  resolveVisionBatchLimits,
  resolveVisionBatchMaxDimension,
  runWithBoundedConcurrency,
} from '../server/src/app/composition/product-understanding-batching';
import { withManagedDesign } from '../server/src/app/composition/managed-design-ai';
import { DesignCapabilityError, MockDesignAiCapabilities } from '../server/src/modules/design-generation';
import { ConnectionError, type ConnectionTransport } from '../server/src/modules/ai-connections';

function makeRefs(count: number, byteSize = 50_000) {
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
    width: 1000,
    height: 1000,
    sizeBytes: byteSize,
  }));
  return { references, images };
}

describe('Workstream B — Multi-image Product Understanding batching & aggregation', () => {
  it('VLM01–03: keeps 1, 2, and 3 images in a single provider request (fast path)', () => {
    const limits = resolveVisionBatchLimits('https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b');
    assert.equal(limits.maxImagesPerRequest, 3);
    for (const count of [1, 2, 3]) {
      const { references, images } = makeRefs(count);
      const batches = partitionUnderstandingReferences(references, images, limits);
      assert.equal(batches.length, 1);
      assert.equal(batches[0]!.references.length, count);
    }
  });

  it('VLM04–05, VLM08–09: partitions 5 images into [3,2] and 10 images into [3,3,3,1] without omitting any reference', () => {
    const limits = resolveVisionBatchLimits('https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b');

    const five = makeRefs(5);
    const fiveBatches = partitionUnderstandingReferences(five.references, five.images, limits);
    assert.deepEqual(fiveBatches.map((b) => b.references.length), [3, 2]);
    assert.deepEqual(
      fiveBatches.flatMap((b) => b.references.map((r) => r.mediaId)),
      five.references.map((r) => r.mediaId),
    );

    const ten = makeRefs(10);
    const tenBatches = partitionUnderstandingReferences(ten.references, ten.images, limits);
    assert.deepEqual(tenBatches.map((b) => b.references.length), [3, 3, 3, 1]);
    assert.deepEqual(
      tenBatches.flatMap((b) => b.references.map((r) => r.mediaId)),
      ten.references.map((r) => r.mediaId),
    );
  });

  it('VLM06, VLM09: splits batches when aggregate raw bytes exceed per-request payload budget', () => {
    const limits = { maxImagesPerRequest: 3, maxRawBytesPerRequest: 2_000_000 };
    const { references, images } = makeRefs(3, 1_200_000);
    const batches = partitionUnderstandingReferences(references, images, limits);
    assert.deepEqual(batches.map((b) => b.references.length), [1, 1, 1]);
  });

  it('VLM07–08: merges multi-batch outputs deterministically, deduplicates matching facts, preserves conflicts, and maintains ordinal order', () => {
    const { references, images } = makeRefs(5);
    const limits = resolveVisionBatchLimits('https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b');
    const batches = partitionUnderstandingReferences(references, images, limits);

    const merged = mergeProductUnderstandingBatches({
      analysisId: 'analysis-5-img',
      allReferences: references,
      batchOutputs: [
        {
          batch: batches[0]!,
          raw: {
            facts: [
              {
                factId: 'b1_f1',
                field: 'brand',
                value: 'Good Molecules',
                origin: 'INFERRED',
                evidence: [{ mediaId: references[0]!.mediaId, observation: 'Logo trên nhãn chai' }],
              },
              {
                factId: 'b1_f2',
                field: 'colors',
                value: 'Vàng và nâu hổ phách',
                origin: 'OBSERVED',
                evidence: [{ mediaId: references[1]!.mediaId, observation: 'Thân chai nâu hổ phách, nhãn vàng' }],
              },
            ],
            references: batches[0]!.references.map((r, i) => ({
              mediaId: r.mediaId,
              roles: [i === 0 ? 'FRONT' : 'ALTERNATE'],
              identityMatch: 'MATCH',
              quality: 'USABLE',
              evidence: ['Chai serum rõ nét'],
            })),
            missingFields: ['packaging', 'materials'],
          },
        },
        {
          batch: batches[1]!,
          raw: {
            facts: [
              {
                factId: 'b2_f1',
                field: 'brand',
                value: '  good molecules ',
                origin: 'OBSERVED',
                evidence: [{ mediaId: references[3]!.mediaId, observation: 'Tên thương hiệu in trên hộp giấy' }],
              },
              {
                factId: 'b2_f2',
                field: 'packaging',
                value: 'Hộp giấy màu vàng',
                origin: 'OBSERVED',
                evidence: [{ mediaId: references[3]!.mediaId, observation: 'Hộp giấy hình chữ nhật màu vàng' }],
              },
              {
                factId: 'b2_f3',
                field: 'colors',
                value: 'Trắng và vàng pastel',
                origin: 'OBSERVED',
                evidence: [{ mediaId: references[4]!.mediaId, observation: 'Nắp trắng và viền hộp vàng sáng' }],
              },
            ],
            references: batches[1]!.references.map((r, i) => ({
              mediaId: r.mediaId,
              roles: [i === 0 ? 'PACKAGING' : 'ALTERNATE'],
              identityMatch: 'MATCH',
              quality: 'USABLE',
              evidence: [{ mediaId: r.mediaId, observation: 'Góc chụp bao bì rõ nét' }],
            })),
            missingFields: ['materials'],
          },
        },
      ],
    }) as {
      analysisId: string;
      facts: Array<{ factId: string; field: string; value: string; origin: string; evidence: Array<{ mediaId: string; observation: string }> }>;
      references: Array<{ mediaId: string; sha256: string }>;
      missingFields: string[];
    };

    assert.equal(merged.analysisId, 'analysis-5-img');
    // All 5 references in exact ordinal order
    assert.deepEqual(merged.references.map((r) => r.mediaId), references.map((r) => r.mediaId));
    assert.deepEqual(merged.references.map((r) => r.sha256), references.map((r) => r.sha256));
    // Deduplicated brand promoted to OBSERVED with both mediaIds in evidence
    const brandFact = merged.facts.find((f) => f.field === 'brand');
    assert.ok(brandFact);
    assert.equal(brandFact.origin, 'OBSERVED');
    assert.equal(brandFact.evidence.length, 2);
    // Conflicting/distinct color observations preserved as separate facts for human review
    const colorFacts = merged.facts.filter((f) => f.field === 'colors');
    assert.equal(colorFacts.length, 2);
    // packaging observed in batch 2 so removed from missingFields; materials stays missing
    assert.deepEqual(merged.missingFields, ['materials']);
  });

  it('VLM15–16: rejects ambiguous plain-string fact evidence or out-of-batch mediaId in multi-image batches', () => {
    const { references, images } = makeRefs(5);
    const limits = resolveVisionBatchLimits('https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b');
    const batches = partitionUnderstandingReferences(references, images, limits);

    // Multi-image batch plain-string fact evidence must NOT be fabricated to first mediaId
    const normalized = normalizeSingleBatchUnderstanding(batches[0]!.references, {
      facts: [{ factId: 'f1', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: ['plain string'] }],
      references: batches[0]!.references.map((r) => ({ mediaId: r.mediaId, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] })),
      missingFields: [],
    });
    assert.equal((normalized.facts[0] as { evidence: unknown[] }).evidence[0], 'plain string');

    // Out-of-batch mediaId must throw BAD_OUTPUT
    assert.throws(
      () => mergeProductUnderstandingBatches({
        analysisId: 'bad-batch',
        allReferences: references,
        batchOutputs: [
          {
            batch: batches[0]!,
            raw: {
              facts: [{ factId: 'f1', field: 'brand', value: 'GM', origin: 'OBSERVED', evidence: [{ mediaId: references[4]!.mediaId, observation: 'wrong batch' }] }],
              references: batches[0]!.references.map((r) => ({ mediaId: r.mediaId, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] })),
              missingFields: [],
            },
          },
          {
            batch: batches[1]!,
            raw: {
              facts: [],
              references: batches[1]!.references.map((r) => ({ mediaId: r.mediaId, roles: ['ALTERNATE'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] })),
              missingFields: [],
            },
          },
        ],
      }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'BAD_OUTPUT',
    );
  });

  it('VLM04 & VLM14: executes 5-image managed analysis across 2 Groq-safe batches and fails atomically with sanitized error detail on batch failure', async () => {
    const { references, images } = makeRefs(5, 1024);
    const seenImageCounts: number[] = [];
    const transport: ConnectionTransport = {
      async request(_baseUrl, _key, _suffix, body) {
        const msg = (body as { messages: Array<{ content: unknown }> }).messages[1]!.content as Array<{ type: string; text?: string }>;
        const imageItems = msg.filter((part) => part.type === 'image_url');
        seenImageCounts.push(imageItems.length);
        const input = JSON.parse(msg[0]!.text!) as { mediaIds: string[] };
        return {
          status: 200,
          body: {
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  facts: [{
                    factId: 'f1',
                    field: 'brand',
                    value: 'Good Molecules',
                    origin: 'OBSERVED',
                    evidence: [{ mediaId: input.mediaIds[0], observation: 'Nhãn chai hiển thị Good Molecules' }],
                  }],
                  references: input.mediaIds.map((mediaId, idx) => ({
                    mediaId,
                    roles: [idx === 0 ? 'FRONT' : 'ALTERNATE'],
                    identityMatch: 'MATCH',
                    quality: 'USABLE',
                    evidence: [{ mediaId, observation: 'Ảnh rõ nét' }],
                  })),
                  missingFields: ['texture'],
                }),
              },
            }],
          },
        };
      },
    };

    const managed = withManagedDesign(
      new MockDesignAiCapabilities(),
      {
        async designExecution() {
          return {
            configId: 'cfg-1',
            key: 'gsk_test_redacted_key_value_1234',
            selection: { id: 'sel-1', name: 'Groq Qwen', connectionVersionId: 'ver-1', catalogId: 'cat-1', modelId: 'qwen/qwen3.8-27b', createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
            version: { id: 'ver-1', connectionId: 'conn-1', revision: 1, baseUrl: 'https://api.groq.com/openai/v1', protocol: 'openai_chat_completions', last4: '1234', ciphertext: new Uint8Array(), iv: new Uint8Array(), authTag: new Uint8Array(), keyVersion: 1, createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
          };
        },
      },
      transport,
    );

    const res = await managed.understandProduct(
      {
        analysisId: 'an-live-5',
        locale: 'vi-VN',
        product: { id: 'p1', projectId: 'proj-1', name: 'Discoloration Correcting Serum', brand: 'Good Molecules', category: 'Skincare', description: 'Serum', benefits: [], ingredients: [], claims: [], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
        primaryMediaId: references[0]!.mediaId,
        references,
        inputDigest: 'a'.repeat(64),
      },
      references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
      { jobId: 'job-1', ownerScope: 'proj-1' },
    );

    assert.deepEqual(seenImageCounts.sort((a, b) => b - a), [3, 2]);
    assert.equal(res.references.length, 5);
    assert.equal(res.facts.length, 1);
    assert.equal(res.facts[0]!.evidence.length, 2);

    // Fail-fast on HTTP 400 with sanitized errorSummary preserved
    let calls = 0;
    const failingManaged = withManagedDesign(
      new MockDesignAiCapabilities(),
      {
        async designExecution() {
          return {
            configId: 'cfg-1',
            key: 'gsk_test_redacted_key_value_1234',
            selection: { id: 'sel-1', name: 'Groq Qwen', connectionVersionId: 'ver-1', catalogId: 'cat-1', modelId: 'qwen/qwen3.8-27b', createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
            version: { id: 'ver-1', connectionId: 'conn-1', revision: 1, baseUrl: 'https://api.groq.com/openai/v1', protocol: 'openai_chat_completions', last4: '1234', ciphertext: new Uint8Array(), iv: new Uint8Array(), authTag: new Uint8Array(), keyVersion: 1, createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
          };
        },
      },
      {
        async request() {
          calls += 1;
          if (calls === 1) {
            return { status: 400, body: null, errorSummary: 'HTTP 400 · invalid_request_error · Too many images' };
          }
          throw new ConnectionError(502, 'AI_TIMEOUT');
        },
      },
    );

    await assert.rejects(
      () => failingManaged.understandProduct(
        {
          analysisId: 'an-fail-5',
          locale: 'vi-VN',
          product: { id: 'p1', projectId: 'proj-1', name: 'Serum', brand: 'GM', category: 'Skincare', description: 'Serum', benefits: [], ingredients: [], claims: [], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
          primaryMediaId: references[0]!.mediaId,
          references,
          inputDigest: 'b'.repeat(64),
        },
        references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
        { jobId: 'job-2', ownerScope: 'proj-1' },
      ),
      (err: unknown) => err instanceof DesignCapabilityError
        && err.message.includes('HTTP 400')
        && !err.message.includes('gsk_test_redacted_key_value_1234'),
    );
  });

  it('runWithBoundedConcurrency respects concurrency bound and preserves output order', async () => {
    let active = 0;
    let peak = 0;
    const out = await runWithBoundedConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return n * 10;
    });
    assert.deepEqual(out, [10, 20, 30, 40, 50]);
    assert.ok(peak <= 2);
  });

  it('downscales multi-batch VLM payload images for TPM safety without altering single-batch images', async () => {
    assert.equal(resolveVisionBatchMaxDimension(3), null);
    assert.equal(resolveVisionBatchMaxDimension(5), 448);
    assert.equal(resolveVisionBatchMaxDimension(10), 384);
    assert.equal(parseRateLimitResetMs('44.917s'), 44917);
    assert.equal(parseRateLimitResetMs('1m12.5s'), 72500);
    assert.equal(parseRateLimitResetMs('500ms'), 500);

    const png1024 = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 240, g: 200, b: 180 } },
    }).png().toBuffer();
    const orig = { mime: 'image/png', bytes: new Uint8Array(png1024) };

    const singleBatch = await prepareBatchImagesForVision([orig], 3);
    assert.equal(singleBatch[0]!.mime, 'image/png');
    assert.equal(singleBatch[0]!.bytes.byteLength, orig.bytes.byteLength);

    const fiveBatch = await prepareBatchImagesForVision([orig], 5);
    assert.equal(fiveBatch[0]!.mime, 'image/jpeg');
    const meta5 = await sharp(Buffer.from(fiveBatch[0]!.bytes)).metadata();
    assert.equal(meta5.width, 448);
    assert.equal(meta5.height, 448);

    const tenBatch = await prepareBatchImagesForVision([orig], 10);
    const meta10 = await sharp(Buffer.from(tenBatch[0]!.bytes)).metadata();
    assert.equal(meta10.width, 384);
    assert.equal(meta10.height, 384);
  });

  it('paces and recovers a single batch on transient provider_rate_limit 429 without retrying provider_quota', async () => {
    const { references, images } = makeRefs(5, 2000);
    let callCount = 0;
    const managed = withManagedDesign(
      new MockDesignAiCapabilities(),
      {
        async designExecution() {
          return {
            configId: 'cfg-1',
            key: 'gsk_test_redacted_key_value_1234',
            selection: { id: 'sel-1', name: 'Groq Qwen', connectionVersionId: 'ver-1', catalogId: 'cat-1', modelId: 'qwen/qwen3.8-27b', createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
            version: { id: 'ver-1', connectionId: 'conn-1', revision: 1, baseUrl: 'https://api.groq.com/openai/v1', protocol: 'openai_chat_completions', last4: '1234', ciphertext: new Uint8Array(), iv: new Uint8Array(), authTag: new Uint8Array(), keyVersion: 1, createdBy: 'u1', createdAt: '2026-12-20T00:00:00.000Z' },
          };
        },
      },
      {
        async request(_baseUrl, _key, _path, body) {
          callCount += 1;
          if (callCount === 2) {
            return {
              status: 429,
              body: null,
              throttle: { status: 429, category: 'provider_rate_limit', retryAfterMs: 10 },
            };
          }
          const reqBody = body as { messages: { content: unknown }[] };
          const content = reqBody.messages[1]!.content as { type: string; text?: string }[];
          const input = JSON.parse(content[0]!.text!) as { mediaIds: string[] };
          return {
            status: 200,
            body: {
              choices: [{
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    facts: [{ factId: 'f1', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[0], observation: 'Brand visible' }] }],
                    references: input.mediaIds.map((mediaId, idx) => ({
                      mediaId,
                      roles: [idx === 0 ? 'FRONT' : 'ALTERNATE'],
                      identityMatch: 'MATCH',
                      quality: 'USABLE',
                      evidence: [{ mediaId, observation: 'Clear photo' }],
                    })),
                    missingFields: [],
                  }),
                },
              }],
            },
          };
        },
      },
    );

    const res = await managed.understandProduct(
      {
        analysisId: 'an-429-recover',
        locale: 'vi-VN',
        product: { id: 'p1', projectId: 'proj-1', name: 'Serum', brand: 'Good Molecules', category: 'Skincare', description: 'Serum', benefits: [], ingredients: [], claims: [], createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z' },
        primaryMediaId: references[0]!.mediaId,
        references,
        inputDigest: 'c'.repeat(64),
      },
      references.map((ref, idx) => ({ attachmentId: ref.attachmentId, mime: ref.mime, sha256: ref.sha256, bytes: images[idx]!.bytes })),
      { jobId: 'job-429', ownerScope: 'proj-1' },
    );
    assert.equal(callCount, 3);
    assert.equal(res.references.length, 5);
  });
});
