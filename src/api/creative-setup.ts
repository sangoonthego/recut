import type { components } from '../../contracts/generated/public';
import type { CreativeSettings } from '../data/demoGeneration';

export interface CreativeSetupWorkspaceModel extends CreativeSettings {
  id?: string;
  version?: number;
  status?: 'draft' | 'approved' | 'superseded';
  cta?: string;
  creativeConstraints?: string[];
  claimSafetyConstraints?: string[];
  notes?: string;
  confirmedAt?: string;
}

export function parseDurationSeconds(duration: string | number): number {
  if (typeof duration === 'number') return duration;
  const match = /^(\d+)/.exec(duration);
  return match ? Number(match[1]) : 30;
}

export function formatDurationString(seconds: number): CreativeSettings['duration'] {
  if (seconds <= 15) return '15s';
  if (seconds <= 30) return '30s';
  return '45s';
}

export function formatAspectRatio(format: string): CreativeSettings['format'] {
  if (format === '1:1' || format === '16:9') return format;
  return '9:16';
}

export function formatPlatform(platform: string): CreativeSettings['platform'] {
  if (platform.includes('Meta') || platform.includes('Reels')) return 'Meta Reels';
  if (platform.includes('YouTube') || platform.includes('Shorts')) return 'YouTube Shorts';
  return 'TikTok';
}

export function formatObjective(objective: string): CreativeSettings['objective'] {
  if (objective === 'Nhận biết' || objective === 'awareness') return 'Nhận biết';
  if (objective === 'Click' || objective === 'traffic') return 'Click';
  return 'Chuyển đổi';
}

export function formatTone(tone: string): CreativeSettings['tone'] {
  const allowed: Array<CreativeSettings['tone']> = [
    'Chuyên nghiệp', 'Luxury', 'Thân thiện', 'Clinical', 'Năng động', 'Tối giản',
  ];
  return allowed.find((t) => t.toLowerCase() === tone.toLowerCase()) ?? 'Chuyên nghiệp';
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
    creativeConstraints: setup.creativeConstraints ?? [],
    claimSafetyConstraints: setup.claimSafetyConstraints ?? [],
    notes: setup.notes,
    confirmedAt: setup.confirmedAt,
  };
}

export function creativeSetupInputFromView(
  model: CreativeSetupWorkspaceModel,
): components['schemas']['CreativeSetupInput'] {
  return {
    platform: model.platform,
    objective: model.objective,
    durationSeconds: parseDurationSeconds(model.duration),
    aspectRatio: model.format,
    language: model.language || 'Tiếng Việt',
    tone: model.tone,
    ...(model.cta ? { cta: model.cta } : {}),
    ...(model.creativeConstraints && model.creativeConstraints.length > 0
      ? { creativeConstraints: model.creativeConstraints }
      : {}),
    ...(model.claimSafetyConstraints && model.claimSafetyConstraints.length > 0
      ? { claimSafetyConstraints: model.claimSafetyConstraints }
      : {}),
    ...(model.notes ? { notes: model.notes } : {}),
  };
}
