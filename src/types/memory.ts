export interface LearningRecord {
  id: string;
  pattern: string;
  context: string;
  intervention: string;
  outcome: string;
  confidence: number;
  tests: number;
  status: 'Đã kiểm chứng' | 'Đang thử nghiệm';
  createdAt: string;
}
