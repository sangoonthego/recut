import { GenerationContextNotReadyError } from './errors';
import type { AssemblyInput, JsonObject } from './model';

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Latest confirmation time among the four approved artifacts; unparsable values are left to the frozen inspector. */
function latestConfirmation(artifacts: readonly JsonObject[]): number {
  let latest = Number.NEGATIVE_INFINITY;
  for (const artifact of artifacts) {
    const time = typeof artifact.confirmedAt === 'string' ? Date.parse(artifact.confirmedAt) : Number.NaN;
    if (Number.isFinite(time) && time > latest) latest = time;
  }
  return latest;
}

/**
 * Pure assembly of a GenerationContextV1 wire object from already-read approved states.
 * Throws GenerationContextNotReadyError when a prerequisite is missing, stale or inconsistent.
 * `assets` is always empty here: product media is a separate, later capability.
 */
export function buildGenerationContext(input: AssemblyInput): JsonObject {
  const { angleState, scriptState, now } = input;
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
    assets: [],
  });
}
