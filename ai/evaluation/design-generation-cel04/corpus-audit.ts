import { designDigest } from '../../src/design-generation/contract';
import { auditCEL02, auditCEL03 } from './cinematic';
import { perceptualDistance } from './image-diagnostics';
import { EvidenceReader, requireEvidence, same } from './integrity';
import { auditP05, loadP05References } from './p05';
import { reconcileCampaignTelemetry, summarizeTimings, type CampaignTelemetry, type TimingRow } from './telemetry';
import type { ArtifactIntegrityResult, ArtifactReader, EvaluationCorpusManifest, ExperimentCohort } from './types';

export const historicalObservations = [
  'Minor fine-print label corruption.',
  'LABORATOIRE to LABORATCHE text drift.',
  'Faint mirrored background text in one lifestyle image.',
  'Relatively frontal NIVEA compositions.',
  'Minor reference-inherited lid scuffs.',
  'Contact-sheet header truncation.',
].map(observation => ({ cohort: 'CEL03_CAMPAIGN', status: 'REPORTED', observation }));

export function corpusInventoryFailures(manifest: EvaluationCorpusManifest): string[] {
  const failures: string[] = [];
  const imageIds = new Set(manifest.images.map(image => image.imageId));
  if (imageIds.size !== 33 || manifest.images.length !== 33 || new Set(manifest.images.map(image => image.attemptId)).size !== 33) failures.push('Expected 33 distinct generation identities');
  const expected = { P05_COMPILER: [18, 18], CEL02_CINEMATIC: [3, 6], CEL03_CAMPAIGN: [12, 12] } as const;
  for (const [cohort, [generations, memberships]] of Object.entries(expected)) {
    const rows = manifest.memberships.filter(row => row.cohort === cohort);
    if (manifest.images.filter(row => row.generationCohort === cohort).length !== generations || rows.length !== memberships || new Set(rows.map(row => row.imageId)).size !== memberships) failures.push('Unexpected inventory for ' + cohort);
  }
  const reused = manifest.memberships.filter(row => row.cohort === 'CEL02_CINEMATIC' && row.imageId.startsWith('P05_COMPILER:'));
  if (reused.length !== 3 || manifest.memberships.some(row => !imageIds.has(row.imageId))) failures.push('Invalid historical reuse or missing image membership');
  const byGroup = { COMMON_CAPABILITY_COMPARISON: 6, EXTENDED_CAPABILITY_COMPARISON: 3, COMBINED_INTERVENTION: 3 } as const;
  for (const [group, count] of Object.entries(byGroup)) if (manifest.pairs.filter(pair => pair.group === group).length !== count) failures.push('Invalid comparison count for ' + group);
  for (const pair of manifest.pairs) {
    const members = manifest.memberships.filter(row => row.cohort === pair.cohort && row.comparisonId === pair.id);
    if (members.length !== 2 || pair.before === pair.after || !members.some(row => row.imageId === pair.before) || !members.some(row => row.imageId === pair.after)) failures.push('Invalid comparison membership for ' + pair.id);
  }
  if (manifest.campaigns.length !== 3 || new Set(manifest.campaigns.map(row => row.id)).size !== 3) failures.push('Invalid CEL-03 campaign count');
  return failures;
}

export async function auditCorpus(port: ArtifactReader) {
  const reader = new EvidenceReader(port);
  const integrity: ArtifactIntegrityResult[] = [];
  async function check<T>(cohort: ExperimentCohort, limitations: string[], audit: () => Promise<T>) {
    try {
      const result = await audit();
      integrity.push({ cohort, status: 'PASS', failures: [], limitations });
      return result;
    } catch (error) {
      integrity.push({ cohort, status: 'FAIL', failures: [error instanceof Error ? error.message : String(error)], limitations });
      return undefined;
    }
  }
  const p05 = await check('P05_COMPILER', ['The full run has no standalone checksum list. Frozen artifacts, canonical requests, terminal receipts, output and reviewer inventories provide per-file evidence.', 'Actual submitted remote workflow graphs are unavailable.'], async () => {
    const result = await auditP05(reader);
    requireEvidence(result.dryRun.dryRunPassed && result.dryRun.validatedRequestCount === 18, 'P05 frozen dry-run: ' + result.dryRun.blockers.join(', '));
    return result;
  });
  const cel02 = await check('CEL02_CINEMATIC', ['Remote graphs are unavailable. Local graphs are deterministic reconstructions.', 'Combined art direction and compiler intervention across a worker epoch discontinuity.'], async () => {
    requireEvidence(p05, 'CEL-02 requires verified P05 comparators');
    const result = await auditCEL02(reader, loadP05References(reader), p05);
    const timing = reader.json<{ candidates: TimingRow[]; totalMeasuredInferenceSec: number; meanEndToEndSec: number; totalPilotWallClockSec: number }>('cel02Run', 'telemetry/timing-telemetry.json');
    same(timing.candidates.map(row => 'CEL02_CINEMATIC:' + row.candidateId), result.assets.map(item => item.image.imageId), 'CEL-02 telemetry mapping');
    const totals = summarizeTimings(timing.candidates);
    return { ...result, telemetry: { totals, perRequest: timing.candidates.map((row, index) => ({ ...row, receiptWorkerInferenceMs: result.assets[index].receiptInferenceMs ?? 'NOT_MEASURED' })),
      reported: { meanEndToEndSec: timing.meanEndToEndSec, measuredInferenceSec: timing.totalMeasuredInferenceSec, wallClockSec: timing.totalPilotWallClockSec } } };
  });
  const cel03 = await check('CEL03_CAMPAIGN', ['Remote graphs are unavailable. Local graphs are deterministic reconstructions.', 'Recovered requests lack runner timing measurements for some phases.'], async () => {
    const result = await auditCEL03(reader, loadP05References(reader));
    if (cel02) same(result.source.combinedSourceByteDigest, cel02.source.combinedSourceByteDigest, 'CEL-03 compiler matches closure');
    const timing = reader.json<CampaignTelemetry>('cel03Run', 'execution/telemetry/performance-telemetry.json');
    same(timing.slots.map(({ candidateId, inferenceSec, endToEndSec }) => ({ candidateId, inferenceSec, endToEndSec })), result.timingPins, 'CEL-03 telemetry to execution timings');
    const telemetry = reconcileCampaignTelemetry(timing, result.envelopes, result.assets.map(item => item.receiptInferenceMs));
    return { ...result, telemetry };
  });
  const assets = [...p05?.assets ?? [], ...cel02?.assets ?? [], ...cel03?.assets ?? []];
  const images = assets.map(item => item.image);
  const manifest: EvaluationCorpusManifest = {
    version: 'cel04-corpus.v1', images, memberships: [...p05?.memberships ?? [], ...cel02?.memberships ?? [], ...cel03?.memberships ?? []],
    pairs: [...p05?.pairs ?? [], ...cel02?.pairs ?? []], campaigns: cel03?.campaigns ?? [], artifacts: [...reader.inventory.values()],
  };
  const inventoryFailures = corpusInventoryFailures(manifest);
  const exactDuplicates = new Map<string, string[]>();
  for (const image of images) exactDuplicates.set(image.sha256, [...exactDuplicates.get(image.sha256) ?? [], image.imageId]);
  const diagnosticRows = assets.map(item => item.diagnostics);
  const pairwiseDistances = diagnosticRows.flatMap((left, index) => diagnosticRows.slice(index + 1).map(right => ({ left: left.imageId, right: right.imageId, hammingDistance: perceptualDistance(left.dHash64, right.dHash64) })));
  const p05Timing = p05?.timings.map(({ id, ...measurements }) => ({ candidateId: id, ...measurements }));
  return { manifest, manifestDigest: designDigest(manifest), integrity, inventoryFailures, ready: integrity.every(row => row.status === 'PASS') && inventoryFailures.length === 0,
    p05, cel02, cel03,
    diagnostics: { images: diagnosticRows, pairwiseDistances, exactDuplicateGroups: [...exactDuplicates.values()].filter(group => group.length > 1),
      semanticQuality: 'NOT_MEASURED', note: 'dHash64 is an auxiliary luminance similarity signal. Near-uniform means pixel luminance standard deviation below 2 on a 0–255 scale.' },
    telemetry: { p05: p05Timing ? { totals: summarizeTimings(p05Timing), perRequest: p05Timing } : null, cel02: cel02?.telemetry ?? null, cel03: cel03?.telemetry ?? null },
  };
}

export type CorpusAudit = Awaited<ReturnType<typeof auditCorpus>>;
