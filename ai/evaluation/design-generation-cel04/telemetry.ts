import { same } from './integrity';

type Measured = number | 'NOT_MEASURED';
export interface TimingRow { candidateId: string; endToEndSec: Measured; inferenceSec: Measured; campaignId?: string; recoveryEvents?: number }
interface CampaignTiming { campaignId: string; totalMeasuredInferenceSec: number; meanEndToEndSec: number; campaignWallClockSec: number }
interface TimingEnvelope { candidateId: string; campaignId?: string; createdAt: string; completedAt: string }
export interface CampaignTelemetry {
  experimentStartedAt: string;
  completedAt: string;
  experimentTotals: Record<string, number>;
  campaigns: CampaignTiming[];
  slots: TimingRow[];
}

const round = (value: number) => Math.round(value * 100) / 100;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const numeric = (values: Measured[]) => values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0);
const elapsed = (start: string, end: string) => round((Date.parse(end) - Date.parse(start)) / 1000);

export function summarizeTimings(rows: TimingRow[]) {
  const e2e = numeric(rows.map(row => row.endToEndSec));
  const inference = numeric(rows.map(row => row.inferenceSec));
  return { outputs: rows.length, measuredEndToEndSlotCount: e2e.length, measuredInferenceSlotCount: inference.length,
    missingEndToEnd: rows.filter(row => row.endToEndSec === 'NOT_MEASURED').map(row => row.candidateId),
    missingInference: rows.filter(row => row.inferenceSec === 'NOT_MEASURED').map(row => row.candidateId),
    sumPerRequestEndToEndSec: round(sum(e2e)), meanEndToEndSec: e2e.length ? round(sum(e2e) / e2e.length) : null,
    sumMeasuredInferenceSec: round(sum(inference)), meanMeasuredInferenceSec: inference.length ? round(sum(inference) / inference.length) : null };
}

export function reconcileCampaignTelemetry(telemetry: CampaignTelemetry, envelopes: TimingEnvelope[], receiptInference: (number | undefined)[]) {
  same(telemetry.slots.map(row => row.candidateId), envelopes.map(row => row.candidateId), 'CEL-03 telemetry slot identities');
  const totals = { ...summarizeTimings(telemetry.slots), totalWallClockSec: elapsed(telemetry.experimentStartedAt, telemetry.completedAt) };
  const discrepancies: { field: string; recomputed: number | null; reported: number }[] = [];
  const compare = (field: string, recomputed: number | null, reported: number) => {
    if (recomputed === null || Math.abs(recomputed - reported) > 0.001) discrepancies.push({ field, recomputed, reported });
  };
  for (const field of ['totalWallClockSec', 'sumPerRequestEndToEndSec', 'meanEndToEndSec', 'sumMeasuredInferenceSec', 'measuredInferenceSlotCount'] as const) compare(field, totals[field], telemetry.experimentTotals[field]);
  const campaigns = telemetry.campaigns.map(campaign => {
    const rows = telemetry.slots.filter(row => row.campaignId === campaign.campaignId);
    const times = envelopes.filter(row => row.campaignId === campaign.campaignId);
    same(rows.map(row => row.candidateId), times.map(row => row.candidateId), 'CEL-03 campaign telemetry membership');
    const result = { campaignId: campaign.campaignId, ...summarizeTimings(rows), campaignWallClockSec: elapsed(times[0].createdAt, times.at(-1)!.completedAt) };
    compare(campaign.campaignId + '.campaignWallClockSec', result.campaignWallClockSec, campaign.campaignWallClockSec);
    compare(campaign.campaignId + '.totalMeasuredInferenceSec', result.sumMeasuredInferenceSec, campaign.totalMeasuredInferenceSec);
    compare(campaign.campaignId + '.meanEndToEndSec', result.meanEndToEndSec, campaign.meanEndToEndSec);
    return result;
  });
  return { totals, campaigns, discrepancies, perRequest: telemetry.slots.map((row, index) => ({ ...row, receiptWorkerInferenceMs: receiptInference[index] ?? 'NOT_MEASURED' })),
    campaignWallClockDefinition: 'First execution envelope createdAt to last execution envelope completedAt for each campaign, including interruptions inside that span.',
    experimentWallClockDefinition: 'Persisted experiment start through telemetry completedAt, including interruption and preparation.',
    recoveredSlots: telemetry.slots.filter(row => (row.recoveryEvents ?? 0) > 0).map(row => row.candidateId),
    independentlyUnreconciled: ['resumedInvocationWallSec', 'recoveryTimeSec', 'artifactPreparationSec', 'preflightSec'].map(field => ({ field, seconds: telemetry.experimentTotals[field], status: 'REPORTED', reason: 'Original monotonic timer endpoints were not persisted.' })) };
}
