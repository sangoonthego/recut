import { freeze } from '../../generation-preparation/generation-spec';
import type { ReferenceMetadata } from '../contract';
import type { ReferenceRole } from '../planning/reference-evidence';
import type { CampaignSelectedMediaInput, InputIdentityStatus } from './input-coverage';
import {
  VALID_REFERENCE_ROLES,
  type FactConflictRecord,
  type FactProvenanceRecord,
  type NormalizedReferenceObservation,
  type ProductUnderstandingSnapshot,
} from './product-understanding';

export interface ExternalImageObservation {
  readonly mediaId: string;
  readonly contentDigest?: string;
  readonly roles: readonly ReferenceRole[];
  readonly identityMatch: ReferenceMetadata['identityMatch'];
  readonly quality: ReferenceMetadata['quality'];
  readonly visibleAttributes?: readonly string[];
  readonly evidenceNote?: string;
  readonly uncertaintyNote?: string;
}

export interface ExternalFactObservation {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly evidenceMediaIds: readonly string[];
  readonly origin: 'OBSERVED' | 'INFERRED';
  readonly uncertaintyNote?: string;
}

/** Provider-neutral structured VLM observation envelope (vendor-agnostic). */
export interface ExternalVisualObservationInput {
  readonly providerVersion: string;
  readonly observedInputRevision?: string;
  readonly observedInputDigest?: string;
  readonly partial?: boolean;
  readonly imageObservations: readonly ExternalImageObservation[];
  readonly factObservations?: readonly ExternalFactObservation[];
}

function rejectStaleSnapshot(
  baseline: ProductUnderstandingSnapshot,
  reason: 'INPUT_REVISION_MISMATCH' | 'INPUT_DIGEST_MISMATCH',
): ProductUnderstandingSnapshot {
  const staleMap = new Map<string, NormalizedReferenceObservation>();
  for (const [id, entry] of baseline.referenceObservations.entries()) {
    staleMap.set(id, freeze({ ...entry, analysisStatus: 'STALE', stale: true }));
  }
  return freeze({
    ...baseline,
    mode: 'EXTERNAL_PROVIDER_MERGED',
    referenceObservations: staleMap,
    staleRejected: true,
    staleReason: reason,
    advisories: [
      ...baseline.advisories,
      {
        code: 'UNCLASSIFIED_SECONDARY_REFERENCES',
        severity: 'INFO',
        message: 'External visual observations were rejected because they reference an obsolete input revision or digest.',
      },
    ],
  });
}

function mergeSingleImageObservation(
  baseline: NormalizedReferenceObservation,
  mediaItem: CampaignSelectedMediaInput,
  obs: ExternalImageObservation,
): NormalizedReferenceObservation {
  const expectedDigest = mediaItem.derivativeSha256 ?? mediaItem.contentDigest;
  if (obs.contentDigest && expectedDigest && obs.contentDigest !== expectedDigest) {
    return freeze({ ...baseline, analysisStatus: 'STALE', stale: true });
  }
  const cleanRoles = [...new Set(obs.roles.filter(role => VALID_REFERENCE_ROLES.has(role)))];
  const roles: readonly ReferenceRole[] = cleanRoles.length > 0 ? cleanRoles : ['UNCLASSIFIED'];

  let identityStatus: InputIdentityStatus = baseline.identityStatus;
  let identityMatch: ReferenceMetadata['identityMatch'] = baseline.identityMatch;
  if (baseline.identityStatus === 'CONFIRMED_MISMATCH' || obs.identityMatch === 'MISMATCH') {
    identityStatus = 'CONFIRMED_MISMATCH';
    identityMatch = 'MISMATCH';
  } else if (baseline.identityStatus === 'CONFIRMED_MATCH' || obs.identityMatch === 'MATCH') {
    identityStatus = 'CONFIRMED_MATCH';
    identityMatch = 'MATCH';
  }

  const quality: ReferenceMetadata['quality'] =
    baseline.quality === 'UNUSABLE' ? 'UNUSABLE' : obs.quality;

  return freeze({
    mediaId: baseline.mediaId,
    roles,
    identityStatus,
    identityMatch,
    quality,
    analysisStatus: 'ANALYZED',
    provenance: 'PROVIDER_OBSERVED',
    evidence: [{ mediaId: obs.mediaId, observation: obs.evidenceNote?.trim() || `Observed ${roles.join(', ')}` }],
    stale: false,
    ...(obs.uncertaintyNote ? { uncertaintyNote: obs.uncertaintyNote } : {}),
  });
}

function mergeFactObservations(
  baselineFacts: readonly FactProvenanceRecord[],
  externalFacts: readonly ExternalFactObservation[],
  validMediaIds: ReadonlySet<string>,
): { readonly factRecords: readonly FactProvenanceRecord[]; readonly conflicts: readonly FactConflictRecord[] } {
  const confirmedByField = new Map<string, FactProvenanceRecord>();
  for (const fact of baselineFacts) {
    if (fact.provenance === 'USER_CONFIRMED') confirmedByField.set(fact.field.toLowerCase(), fact);
  }

  const factRecords: FactProvenanceRecord[] = [...baselineFacts];
  const conflicts: FactConflictRecord[] = [];
  for (const obsFact of externalFacts) {
    const validEvidenceIds = obsFact.evidenceMediaIds.filter(id => validMediaIds.has(id));
    const trimmed = obsFact.value.trim();
    if (validEvidenceIds.length === 0 || !trimmed) continue;

    const confirmed = confirmedByField.get(obsFact.field.toLowerCase());
    if (confirmed && confirmed.value.toLowerCase() !== trimmed.toLowerCase()) {
      conflicts.push(freeze({
        field: obsFact.field,
        confirmedValue: confirmed.value,
        observedValue: trimmed,
        observedMediaIds: validEvidenceIds,
        resolution: 'USER_CONFIRMED_PRESERVED',
      }));
      factRecords.push(freeze({
        factId: obsFact.factId,
        field: obsFact.field,
        value: trimmed,
        provenance: obsFact.origin === 'INFERRED' ? 'INFERRED' : 'PROVIDER_OBSERVED',
        evidenceMediaIds: validEvidenceIds,
        status: 'CONFLICTING',
        uncertaintyNote: obsFact.uncertaintyNote ?? 'Conflicts with user-confirmed product fact.',
      }));
      continue;
    }

    factRecords.push(freeze({
      factId: obsFact.factId,
      field: obsFact.field,
      value: trimmed,
      provenance: obsFact.origin === 'INFERRED' ? 'INFERRED' : 'PROVIDER_OBSERVED',
      evidenceMediaIds: validEvidenceIds,
      status: 'OBSERVED',
      ...(obsFact.uncertaintyNote ? { uncertaintyNote: obsFact.uncertaintyNote } : {}),
    }));
  }
  return { factRecords, conflicts };
}

/**
 * Normalizes and validates structured external VLM observations against the current input revision/digest.
 * Associates strictly by mediaId (immune to array reordering) and preserves user-confirmed facts on conflict.
 */
export function ingestExternalVisualObservations(
  baseline: ProductUnderstandingSnapshot,
  mediaInputs: readonly CampaignSelectedMediaInput[],
  external: ExternalVisualObservationInput,
): ProductUnderstandingSnapshot {
  if (external.observedInputRevision && external.observedInputRevision !== baseline.inputRevision) {
    return rejectStaleSnapshot(baseline, 'INPUT_REVISION_MISMATCH');
  }
  if (external.observedInputDigest && external.observedInputDigest !== baseline.inputDigest) {
    return rejectStaleSnapshot(baseline, 'INPUT_DIGEST_MISMATCH');
  }

  const mediaById = new Map(mediaInputs.map(item => [item.mediaId, item]));
  const mergedMap = new Map(baseline.referenceObservations);
  const unknownObservedMediaIds: string[] = [];
  let anyImageStale = false;

  for (const obs of external.imageObservations) {
    const current = mergedMap.get(obs.mediaId);
    const mediaItem = mediaById.get(obs.mediaId);
    if (!current || !mediaItem) {
      unknownObservedMediaIds.push(obs.mediaId);
      continue;
    }
    const updated = mergeSingleImageObservation(current, mediaItem, obs);
    if (updated.stale) anyImageStale = true;
    mergedMap.set(obs.mediaId, updated);
  }

  const { factRecords, conflicts } = mergeFactObservations(
    baseline.factRecords,
    external.factObservations ?? [],
    new Set(mediaById.keys()),
  );
  const unanalyzedMediaIds = [...mergedMap.values()]
    .filter(entry => entry.analysisStatus !== 'ANALYZED')
    .map(entry => entry.mediaId);

  return freeze({
    mode: 'EXTERNAL_PROVIDER_MERGED',
    inputRevision: baseline.inputRevision,
    inputDigest: baseline.inputDigest,
    referenceObservations: mergedMap,
    factRecords,
    conflicts,
    staleRejected: anyImageStale,
    staleReason: anyImageStale ? 'MEDIA_CONTENT_DIGEST_MISMATCH' : null,
    unknownObservedMediaIds,
    unanalyzedMediaIds,
    advisories: baseline.advisories.filter(a => unanalyzedMediaIds.length > 0 || a.code !== 'UNCLASSIFIED_SECONDARY_REFERENCES'),
  });
}
