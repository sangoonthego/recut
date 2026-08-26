import type { ProjectStatus } from './project';

export type ProjectPlatform = 'TikTok' | 'Meta Reels' | 'YouTube Shorts';
export type ProjectInsightKind =
  | 'weak-region'
  | 'intervention'
  | 'experiment'
  | 'learning'
  | 'generation-info';
export type ProjectMetricTone = 'neutral' | 'weak' | 'positive' | 'ai';

export interface ProjectInsight {
  kind: ProjectInsightKind;
  title: string;
  description: string;
}

export interface ProjectMetric {
  label: string;
  value: string;
  context: string;
  tone: ProjectMetricTone;
}

export interface CreativeLibraryProject {
  id: string;
  mode: 'Generation' | 'Optimizer';
  name: string;
  brand: string;
  category: string;
  domain: 'Skincare' | 'Cosmetics';
  platform: ProjectPlatform;
  status: ProjectStatus;
  thumbnail: string;
  objectPosition?: string;
  duration: string;
  aspectRatio: '9:16' | '4:5' | '1:1';
  currentStage: number;
  currentStageLabel: string;
  insight: ProjectInsight;
  metrics: ProjectMetric[];
  experimentProgress?: number;
  updatedAt: string;
  updatedLabel: string;
  mediaSourcePage: string;
}
