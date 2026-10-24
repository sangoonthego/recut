import type { components } from '../../../../contracts/generated/public';
import type { CreativeSetupWorkspaceModel } from '../model/setup-draft';
import { PublicApiError } from '../../../api/client';
export type { CreativeSetupWorkspaceModel } from '../model/setup-draft';

export function parseDurationSeconds(duration: string | number): number {
  if (typeof duration === 'number') return duration;
  const match = /^(\d+)s?$/.exec(duration);
  return match ? Number(match[1]) : Number.NaN;
}

export function formatDurationString(seconds: number): string {
  return `${seconds}s`;
}

export function formatAspectRatio(format: string): CreativeSetupWorkspaceModel['format'] {
  if (format === '1:1' || format === '16:9') return format;
  return '9:16';
}

export function formatPlatform(platform: string): CreativeSetupWorkspaceModel['platform'] {
  if (platform.includes('Meta') || platform.includes('Reels')) return 'Meta Reels';
  if (platform.includes('YouTube') || platform.includes('Shorts')) return 'YouTube Shorts';
  return 'TikTok';
}

export function formatObjective(objective: string): CreativeSetupWorkspaceModel['objective'] {
  if (objective === 'Nhận biết' || objective === 'awareness') return 'Nhận biết';
  if (objective === 'Click' || objective === 'traffic') return 'Click';
  return 'Chuyển đổi';
}

export function formatTone(tone: string): string {
  return tone;
}

export function creativeSetupWorkspaceView(state: components['schemas']['CreativeSetupState']): CreativeSetupWorkspaceModel | undefined {
  if (!state.setup) return undefined;
  const setup = state.setup;
  return {
    id: setup.id,
    version: setup.version,
    status: setup.status,
    platform: formatPlatform(setup.platform),
    objective: formatObjective(setup.objective),
    duration: formatDurationString(setup.durationSeconds),
    format: formatAspectRatio(setup.aspectRatio),
    language: setup.language || 'Tiếng Việt',
    tone: formatTone(setup.tone),
    cta: setup.cta,
    creativeConstraints: setup.creativeConstraints,
    claimSafetyConstraints: setup.claimSafetyConstraints,
    voiceConfig: setup.voiceConfig === undefined ? undefined : structuredClone(setup.voiceConfig),
    notes: setup.notes,
    confirmedAt: setup.confirmedAt,
  };
}

export function creativeSetupInputFromView(
  model: CreativeSetupWorkspaceModel,
): components['schemas']['CreativeSetupInput'] {
  const seconds = parseDurationSeconds(model.duration);
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300 || [...model.tone].length < 1 || [...model.tone].length > 64) {
    throw new PublicApiError({ code: 'VALIDATION_ERROR' });
  }
  return {
    platform: model.platform,
    objective: model.objective,
    durationSeconds: seconds,
    aspectRatio: model.format,
    language: model.language || 'Tiếng Việt',
    tone: model.tone,
    ...(model.cta !== undefined ? { cta: model.cta } : {}),
    ...(model.creativeConstraints !== undefined
      ? { creativeConstraints: model.creativeConstraints }
      : {}),
    ...(model.claimSafetyConstraints !== undefined
      ? { claimSafetyConstraints: model.claimSafetyConstraints }
      : {}),
    ...(model.notes !== undefined ? { notes: model.notes } : {}),
    ...(model.voiceConfig !== undefined ? { voiceConfig: structuredClone(model.voiceConfig) } : {}),
  };
}
