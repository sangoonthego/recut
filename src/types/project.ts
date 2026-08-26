export type PipelineStage =
  | 'EMPTY'
  | 'PROJECT_READY'
  | 'ANALYZING'
  | 'DECOMPOSED'
  | 'TIMELINE_READY'
  | 'ALIGNED'
  | 'HYPOTHESES_READY'
  | 'INTERVENTION_SELECTED'
  | 'VARIANTS_READY'
  | 'EXPERIMENT_READY'
  | 'EXPERIMENT_RUNNING'
  | 'EXPERIMENT_COMPLETED'
  | 'LEARNING_SAVED';

export type StageStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface Project {
  id: string;
  name: string;
  brand: string;
  market: string;
  category: string;
  status: ProjectStatus;
  createdAt: string;
}

export type ProjectStatus =
  | 'Đang phân tích'
  | 'Sẵn sàng tái tạo'
  | 'Đang thử nghiệm'
  | 'Đã học'
  | 'Mới';

export interface CreativeMetadata {
  duration: number;
  platform: string;
  campaign: string;
  objective: string;
  product: string;
  format: string;
  language: string;
  uploadDate: string;
  status: string;
}
