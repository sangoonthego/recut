import { GenerationContextNotReadyError } from './errors';
import type { AssemblyInput, JsonObject, ProductImageAsset } from './model';

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const VALID_ROLES = new Set(['hero', 'gallery', 'demo', 'extra_upload']);
const IMAGE_MEDIA_TYPE_PATTERN = /^image\/[a-z0-9][a-z0-9.+-]*$/;

/** Latest confirmation time among the four approved artifacts; unparsable values are left to the frozen inspector. */
function latestConfirmation(artifacts: readonly JsonObject[]): number {
  let latest = Number.NEGATIVE_INFINITY;
  for (const artifact of artifacts) {
    const time = typeof artifact.confirmedAt === 'string' ? Date.parse(artifact.confirmedAt) : Number.NaN;
    if (Number.isFinite(time) && time > latest) latest = time;
  }
  return latest;
}

function createdAtMillis(value: Date | string): number {
  const millis = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(millis) ? millis : 0;
}

function compareImages(left: ProductImageAsset, right: ProductImageAsset): number {
  const leftHero = left.role === 'hero' ? 0 : 1;
  const rightHero = right.role === 'hero' ? 0 : 1;
  if (leftHero !== rightHero) return leftHero - rightHero;
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  const leftTime = createdAtMillis(left.createdAt);
  const rightTime = createdAtMillis(right.createdAt);
  if (leftTime !== rightTime) return leftTime - rightTime;
  if (left.assetId < right.assetId) return -1;
  if (left.assetId > right.assetId) return 1;
  return 0;
}

function buildAssets(images: readonly ProductImageAsset[]): JsonObject[] {
  let heroCount = 0;
  for (const image of images) {
    if (!VALID_ROLES.has(image.role)) {
      throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');
    }
    if (typeof image.mediaType !== 'string' || image.mediaType.length > 128 || !IMAGE_MEDIA_TYPE_PATTERN.test(image.mediaType)) {
      throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');
    }
    if (image.role === 'hero') {
      heroCount += 1;
      if (heroCount > 1) {
        throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');
      }
    }
  }
  return [...images].sort(compareImages).map((image) => ({
    id: image.assetId,
    role: image.role,
    reference: { kind: 'backend-asset', assetId: image.assetId },
    mediaType: image.mediaType,
    required: image.role === 'hero',
    sha256: image.sha256,
  }));
}

/**
 * Pure assembly of a GenerationContextV1 wire object from already-read approved states and product images.
 * Throws GenerationContextNotReadyError when a prerequisite is missing, stale or inconsistent.
 */
export function buildGenerationContext(input: AssemblyInput): JsonObject {
  const { angleState, scriptState, now, images = [] } = input;
  if (angleState.projectId !== scriptState.projectId || typeof scriptState.projectId !== 'string')
    throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');

  const candidates = Array.isArray(angleState.candidates) ? angleState.candidates : [];
  const selected = candidates.filter((candidate): candidate is JsonObject =>
    isObject(candidate) && candidate.status === 'selected');
  if (selected.length === 0) throw new GenerationContextNotReadyError('ANGLE_NOT_SELECTED');
  if (selected.length > 1) throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');

  const approved = scriptState.approvedScript;
  if (scriptState.controlledVariantsReady !== true || !isObject(approved))
    throw new GenerationContextNotReadyError('SCRIPT_NOT_APPROVED');
  const current = scriptState.currentContext;
  if (!isObject(current) || !isObject(approved.context) || !isObject(angleState.profile) || !isObject(angleState.setup))
    throw new GenerationContextNotReadyError('UPSTREAM_INCONSISTENT');
  if (approved.context.contextDigest !== current.contextDigest)
    throw new GenerationContextNotReadyError('SCRIPT_CONTEXT_STALE');

  const assets = buildAssets(images);
  const pinned = Math.max(now.getTime(), latestConfirmation([angleState.profile, angleState.setup, selected[0], approved]));
  return structuredClone({
    schemaVersion: 'generation-context-v1',
    source: { kind: 'backend-approved', approvalBasis: 'backend-confirmation' },
    pinnedAt: new Date(pinned).toISOString(),
    projectId: scriptState.projectId,
    productId: angleState.profile.productId,
    profile: angleState.profile,
    setup: angleState.setup,
    selectedAngle: selected[0],
    approvedScript: approved,
    assets,
  });
}
