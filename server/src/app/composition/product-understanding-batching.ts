import sharp from 'sharp';
import {
  DESIGN_FACT_FIELDS,
  DesignCapabilityError,
  type ProductUnderstandingInput,
} from '../../modules/design-generation';

export interface VisionImageBinary {
  readonly mime: string;
  readonly bytes: Uint8Array;
}

export interface VisionBatchLimits {
  readonly maxImagesPerRequest: number;
  readonly maxRawBytesPerRequest: number;
}

export interface ProductUnderstandingBatch {
  readonly batchIndex: number;
  readonly totalBatches: number;
  readonly references: ProductUnderstandingInput['references'];
  readonly images: readonly VisionImageBinary[];
  readonly totalRawBytes: number;
}

interface NormalizedEvidence {
  readonly mediaId: string;
  readonly observation: string;
}

interface NormalizedFact {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly origin: string;
  readonly evidence: readonly NormalizedEvidence[];
}

interface NormalizedReference {
  readonly mediaId: string;
  readonly sha256: string;
  readonly roles: readonly string[];
  readonly identityMatch: string;
  readonly quality: string;
  readonly evidence: readonly NormalizedEvidence[];
}

const VALID_FACT_FIELDS = new Set<string>(DESIGN_FACT_FIELDS);

/**
 * Resolves verified per-request vision limits for the configured provider endpoint and model.
 * Groq's multimodal vision API (including qwen/qwen3.8-27b) enforces a hard 3-image-per-request limit
 * and ~4 MiB base64 payload budget (~2.6 MiB raw bytes before base64 expansion + JSON framing).
 */
export function resolveVisionBatchLimits(baseUrl: string, modelId: string): VisionBatchLimits {
  const host = (() => {
    try {
      return new URL(baseUrl).hostname.toLowerCase();
    } catch {
      return '';
    }
  })();
  const model = modelId.toLowerCase();
  if (host === 'api.groq.com' || host.endsWith('.groq.com') || model.includes('qwen3.8')) {
    return {
      maxImagesPerRequest: 3,
      maxRawBytesPerRequest: 2_600_000,
    };
  }
  // Conservative default compatible with standard OpenAI-compatible vision endpoints.
  return {
    maxImagesPerRequest: 3,
    maxRawBytesPerRequest: 2_600_000,
  };
}

/**
 * Partitions pinned references in exact stable ordinal order into provider-compatible batches.
 * Never truncates or omits references. Single-batch fast path applies whenever total images and bytes fit.
 */
export function partitionUnderstandingReferences(
  references: ProductUnderstandingInput['references'],
  images: readonly VisionImageBinary[],
  limits: VisionBatchLimits,
): readonly ProductUnderstandingBatch[] {
  if (references.length !== images.length || references.length === 0) {
    throw new DesignCapabilityError('BAD_OUTPUT', false, 'Reference and binary counts do not match.');
  }
  const maxImages = Math.max(1, limits.maxImagesPerRequest);
  const maxBytes = Math.max(1, limits.maxRawBytesPerRequest);

  const rawGroups: {
    references: ProductUnderstandingInput['references'][number][];
    images: VisionImageBinary[];
    totalRawBytes: number;
  }[] = [];

  for (let i = 0; i < references.length; i += 1) {
    const ref = references[i]!;
    const img = images[i]!;
    const imgBytes = img.bytes.byteLength;
    const current = rawGroups.at(-1);
    if (
      current
      && current.references.length < maxImages
      && current.totalRawBytes + imgBytes <= maxBytes
    ) {
      current.references.push(ref);
      current.images.push(img);
      current.totalRawBytes += imgBytes;
    } else {
      rawGroups.push({
        references: [ref],
        images: [img],
        totalRawBytes: imgBytes,
      });
    }
  }

  return rawGroups.map((group, idx) => ({
    batchIndex: idx + 1,
    totalBatches: rawGroups.length,
    references: group.references,
    images: group.images,
    totalRawBytes: group.totalRawBytes,
  }));
}

export function batchMediaAlias(indexInBatch: number): string {
  return `IMG_${indexInBatch + 1}`;
}

function buildBatchMediaAliasMap(
  batchReferences: ProductUnderstandingInput['references'],
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  batchReferences.forEach((ref, idx) => {
    map.set(batchMediaAlias(idx).toLowerCase(), ref.mediaId);
    map.set(ref.mediaId.trim().toLowerCase(), ref.mediaId);
  });
  return map;
}

function resolveBatchMediaId(
  value: unknown,
  aliasMap: ReadonlyMap<string, string>,
): string | undefined {
  if (typeof value !== 'string') return undefined;
  return aliasMap.get(value.trim().toLowerCase());
}

export function normalizeEvidenceEntries(
  evidence: unknown,
  unambiguousMediaId: string | null,
  aliasMap?: ReadonlyMap<string, string>,
): unknown {
  if (!Array.isArray(evidence)) return evidence;
  return evidence.map((entry) => {
    if (typeof entry === 'string' && unambiguousMediaId) {
      return { mediaId: unambiguousMediaId, observation: entry };
    }
    if (entry && typeof entry === 'object' && aliasMap) {
      const rec = entry as Record<string, unknown>;
      const resolved = resolveBatchMediaId(rec.mediaId, aliasMap);
      if (resolved) {
        return { ...rec, mediaId: resolved };
      }
    }
    return entry;
  });
}

/**
 * Normalizes one batch's raw VLM output using lossless, unambiguous mediaId rules.
 * Deterministically maps per-batch alias tokens (IMG_1..IMG_k) back to canonical mediaIds.
 * Never fabricates mediaIds for multi-image fact evidence.
 */
export function normalizeSingleBatchUnderstanding(
  batchReferences: ProductUnderstandingInput['references'],
  raw: Record<string, unknown>,
): {
  readonly facts: readonly unknown[];
  readonly references: readonly Record<string, unknown>[];
  readonly missingFields: readonly string[];
} {
  const hashes = new Map(batchReferences.map((r) => [r.mediaId, r.sha256]));
  const aliasMap = buildBatchMediaAliasMap(batchReferences);
  if (!Array.isArray(raw.references)) {
    throw new DesignCapabilityError('BAD_OUTPUT', false, 'Missing image observations.');
  }

  // Only a single-reference batch has a deterministic unambiguous mediaId for plain-string fact evidence.
  const singleFactMediaId = batchReferences.length === 1 ? batchReferences[0]!.mediaId : null;
  const seenFactIds = new Set<string>();
  const normalizedFacts = Array.isArray(raw.facts)
    ? raw.facts.map((fact, idx) => {
        if (!fact || typeof fact !== 'object') return fact;
        const rec = fact as Record<string, unknown>;
        const rawId = typeof rec.factId === 'string' ? rec.factId.trim() : '';
        const candidateId = /^[a-zA-Z0-9_-]{1,100}$/.test(rawId) && !seenFactIds.has(rawId)
          ? rawId
          : `fact_${String(idx + 1).padStart(3, '0')}`;
        seenFactIds.add(candidateId);
        return {
          ...rec,
          factId: candidateId,
          evidence: normalizeEvidenceEntries(
            rec.evidence,
            singleFactMediaId,
            aliasMap,
          ),
        };
      })
    : [];

  const normalizedReferences = raw.references.map((item) => {
    const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const resolvedMediaId = resolveBatchMediaId(rec.mediaId, aliasMap);
    const refMediaId = resolvedMediaId && hashes.has(resolvedMediaId) ? resolvedMediaId : null;
    return {
      ...rec,
      ...(resolvedMediaId ? { mediaId: resolvedMediaId } : {}),
      evidence: normalizeEvidenceEntries(rec.evidence, refMediaId, aliasMap),
      sha256: resolvedMediaId ? hashes.get(resolvedMediaId) : undefined,
    };
  });

  const missingFields = Array.isArray(raw.missingFields)
    ? [...new Set(
        raw.missingFields.filter(
          (field): field is string => typeof field === 'string' && VALID_FACT_FIELDS.has(field),
        ),
      )]
    : [];

  return {
    facts: normalizedFacts,
    references: normalizedReferences,
    missingFields,
  };
}

function normalizeFactValueKey(field: string, value: string): string {
  return `${field}::${value.trim().replace(/\s+/gu, ' ').toLowerCase()}`;
}

function evidenceKey(ev: NormalizedEvidence): string {
  return `${ev.mediaId}::${ev.observation.trim().replace(/\s+/gu, ' ').toLowerCase()}`;
}

/**
 * Deterministically merges multi-batch Product Understanding outputs with zero extra LLM calls:
 * - Preserves 100% of submitted references in exact pinned ordinal order (no silent omission).
 * - Deduplicates identical (field, value) facts across batches by unioning their evidence and preferring OBSERVED.
 * - Preserves genuinely distinct/conflicting values for the same field for explicit human review.
 * - Recomputes missingFields as fields missing across batches that have no observed/inferred fact.
 */
export function mergeProductUnderstandingBatches(input: {
  readonly analysisId: string;
  readonly allReferences: ProductUnderstandingInput['references'];
  readonly batchOutputs: readonly {
    readonly batch: ProductUnderstandingBatch;
    readonly raw: Record<string, unknown>;
  }[];
}): Record<string, unknown> {
  if (input.batchOutputs.length === 1) {
    const single = normalizeSingleBatchUnderstanding(
      input.batchOutputs[0]!.batch.references,
      input.batchOutputs[0]!.raw,
    );
    return {
      ...input.batchOutputs[0]!.raw,
      analysisId: input.analysisId,
      facts: single.facts,
      references: single.references,
      missingFields: single.missingFields,
    };
  }

  const refByMediaId = new Map<string, NormalizedReference>();
  const factOrder: string[] = [];
  const mergedFactsByKey = new Map<
    string,
    {
      field: string;
      value: string;
      origin: string;
      evidence: NormalizedEvidence[];
      evidenceKeys: Set<string>;
    }
  >();
  const rawMissingByBatch: Set<string>[] = [];

  for (const { batch, raw } of input.batchOutputs) {
    const batchMediaIds = new Set(batch.references.map((r) => r.mediaId));
    const normalized = normalizeSingleBatchUnderstanding(batch.references, raw);

    // Verify complete, unambiguous reference accounting for this batch.
    const seenInBatch = new Set<string>();
    for (const ref of normalized.references) {
      const mediaId = typeof ref.mediaId === 'string' ? ref.mediaId : '';
      if (!batchMediaIds.has(mediaId) || seenInBatch.has(mediaId) || refByMediaId.has(mediaId)) {
        throw new DesignCapabilityError(
          'BAD_OUTPUT',
          false,
          'Batch product understanding returned unknown, duplicate, or out-of-batch mediaId.',
        );
      }
      seenInBatch.add(mediaId);
      refByMediaId.set(mediaId, ref as unknown as NormalizedReference);
    }
    if (seenInBatch.size !== batch.references.length) {
      throw new DesignCapabilityError(
        'BAD_OUTPUT',
        false,
        `Batch ${batch.batchIndex}/${batch.totalBatches} omitted ${batch.references.length - seenInBatch.size} reference(s).`,
      );
    }

    for (const rawFact of normalized.facts) {
      if (!rawFact || typeof rawFact !== 'object') {
        throw new DesignCapabilityError('BAD_OUTPUT', false, 'Invalid candidate fact object in batch output.');
      }
      const f = rawFact as Record<string, unknown>;
      const field = typeof f.field === 'string' ? f.field.trim() : '';
      const value = typeof f.value === 'string' ? f.value.trim() : '';
      const origin = typeof f.origin === 'string' ? f.origin.trim() : '';
      const evidenceList = Array.isArray(f.evidence) ? f.evidence : [];
      if (!field || !value || evidenceList.length === 0) {
        throw new DesignCapabilityError('BAD_OUTPUT', false, 'Candidate fact missing field, value, or evidence.');
      }
      const validEv: NormalizedEvidence[] = [];
      for (const item of evidenceList) {
        if (
          !item
          || typeof item !== 'object'
          || typeof (item as Record<string, unknown>).mediaId !== 'string'
          || typeof (item as Record<string, unknown>).observation !== 'string'
        ) {
          throw new DesignCapabilityError('BAD_OUTPUT', false, 'Ambiguous or malformed fact evidence in multi-image batch.');
        }
        const evMediaId = (item as Record<string, unknown>).mediaId as string;
        const observation = ((item as Record<string, unknown>).observation as string).trim();
        if (!batchMediaIds.has(evMediaId)) {
          throw new DesignCapabilityError(
            'BAD_OUTPUT',
            false,
            `Fact evidence cited unknown or out-of-batch mediaId (${evMediaId.slice(0, 40)}).`,
          );
        }
        if (!observation) {
          throw new DesignCapabilityError('BAD_OUTPUT', false, 'Fact evidence observation is empty.');
        }
        validEv.push({ mediaId: evMediaId, observation });
      }

      const key = normalizeFactValueKey(field, value);
      const existing = mergedFactsByKey.get(key);
      if (!existing) {
        const evKeys = new Set<string>();
        const dedupedEv: NormalizedEvidence[] = [];
        for (const ev of validEv) {
          const ek = evidenceKey(ev);
          if (!evKeys.has(ek)) {
            evKeys.add(ek);
            dedupedEv.push(ev);
          }
        }
        mergedFactsByKey.set(key, {
          field,
          value,
          origin,
          evidence: dedupedEv,
          evidenceKeys: evKeys,
        });
        factOrder.push(key);
      } else {
        if (origin === 'OBSERVED') {
          existing.origin = 'OBSERVED';
        }
        for (const ev of validEv) {
          const ek = evidenceKey(ev);
          if (!existing.evidenceKeys.has(ek)) {
            existing.evidenceKeys.add(ek);
            existing.evidence.push(ev);
          }
        }
      }
    }

    rawMissingByBatch.push(new Set(normalized.missingFields));
  }

  // Reconstruct references in exact original pinned ordinal order.
  const orderedReferences: NormalizedReference[] = [];
  for (const ref of input.allReferences) {
    const found = refByMediaId.get(ref.mediaId);
    if (!found) {
      throw new DesignCapabilityError('BAD_OUTPUT', false, 'Merged product understanding omitted a submitted reference.');
    }
    orderedReferences.push(found);
  }

  const finalFacts: NormalizedFact[] = factOrder.map((key, idx) => {
    const entry = mergedFactsByKey.get(key)!;
    return {
      factId: `f${idx + 1}`,
      field: entry.field,
      value: entry.value,
      origin: entry.origin,
      evidence: entry.evidence,
    };
  });

  const observedFields = new Set(finalFacts.map((fact) => fact.field));
  const mergedMissing = new Set<string>();
  for (const missingSet of rawMissingByBatch) {
    for (const field of missingSet) {
      if (!observedFields.has(field) && VALID_FACT_FIELDS.has(field)) {
        mergedMissing.add(field);
      }
    }
  }

  return {
    analysisId: input.analysisId,
    facts: finalFacts,
    references: orderedReferences,
    missingFields: [...mergedMissing],
  };
}

/**
 * Executes async tasks with bounded concurrency, preserving output order and aborting promptly on first failure.
 */
export async function runWithBoundedConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  let firstError: unknown;
  const maxWorkers = Math.max(1, Math.min(concurrency, items.length));

  await Promise.all(
    Array.from({ length: maxWorkers }, async () => {
      while (firstError === undefined) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= items.length) return;
        try {
          results[current] = await worker(items[current]!, current);
        } catch (error) {
          if (firstError === undefined) firstError = error;
          return;
        }
      }
    }),
  );

  if (firstError !== undefined) {
    throw firstError;
  }
  return results;
}

/**
 * Selects a token-efficient VLM payload max dimension for multi-batch requests so 4-10 reference
 * analyses stay within tight provider TPM budgets (e.g. Groq qwen/qwen3.8-27b 8,000 TPM) without
 * modifying persisted originals or FLUX reference derivatives.
 */
export function resolveVisionBatchMaxDimension(totalImages: number): number | null {
  if (totalImages <= 3) return null;
  if (totalImages <= 6) return 448;
  return 384;
}

/**
 * Downscales multi-batch VLM payload images in memory while preserving aspect ratio and label legibility.
 * Falls back gracefully to original bytes if a non-decodable synthetic buffer is supplied in unit tests.
 */
export async function prepareBatchImagesForVision(
  images: readonly VisionImageBinary[],
  totalImages: number,
): Promise<readonly VisionImageBinary[]> {
  const maxDim = resolveVisionBatchMaxDimension(totalImages);
  if (maxDim === null) return images;
  const quality = maxDim <= 448 ? 80 : 82;
  return Promise.all(
    images.map(async (image): Promise<VisionImageBinary> => {
      try {
        const resized = await sharp(Buffer.from(image.bytes))
          .rotate()
          .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality, mozjpeg: true })
          .toBuffer();
        if (resized.byteLength > 0) {
          return { mime: 'image/jpeg', bytes: new Uint8Array(resized) };
        }
      } catch {
        // Synthetic unit-test buffers or unsupported decode inputs fall back cleanly to original bytes.
      }
      return image;
    }),
  );
}

/**
 * Parses Go/Groq duration headers such as "44.917s", "1m12.5s", or "500ms" into milliseconds.
 */
export function parseRateLimitResetMs(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  let totalMs = 0;
  let matched = false;
  for (const match of raw.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/gi)) {
    matched = true;
    const value = Number(match[1]);
    const unit = match[2]!.toLowerCase();
    if (unit === 'ms') totalMs += value;
    else if (unit === 's') totalMs += value * 1000;
    else if (unit === 'm') totalMs += value * 60_000;
    else if (unit === 'h') totalMs += value * 3_600_000;
  }
  return matched ? Math.ceil(totalMs) : undefined;
}

/**
 * Abort-aware sleep used for bounded provider rate-limit Retry-After pacing between multi-image batches.
 */
export function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error('Aborted'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('Aborted'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

