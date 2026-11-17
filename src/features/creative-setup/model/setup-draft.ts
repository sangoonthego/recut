export interface CreativeSetupWorkspaceModel  {
  platform: 'TikTok' | 'Meta Reels' | 'YouTube Shorts' | '';
  objective: 'Chuyển đổi' | 'Nhận biết' | 'Click' | '';
  format: '9:16' | '1:1' | '16:9';
  language: string;
  duration: string;
  tone: string;
  voiceConfig?: Record<string, unknown>;
  id?: string;
  version?: number;
  status?: 'draft' | 'approved' | 'superseded';
  cta?: string;
  creativeConstraints?: string[];
  claimSafetyConstraints?: string[];
  notes?: string;
  confirmedAt?: string;
}
