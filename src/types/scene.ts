export type SceneFunction =
  | 'Móc câu'
  | 'Vấn đề'
  | 'Giới thiệu'
  | 'Demo'
  | 'Bằng chứng'
  | 'CTA';

export interface Scene {
  id: string;
  index: number;
  name: string;
  function: SceneFunction;
  startTime: number;
  endTime: number;
  thumbnail: string;
  quote: string;
  confidence: number;
  signals: SceneSignal[];
}

export interface SceneSignal {
  type: 'ASR' | 'OCR' | 'PainPoint' | 'Value' | 'Creator' | 'CTA';
  label: string;
  value: string;
  detected: boolean;
}

export interface TimelineSegment {
  id: string;
  name: SceneFunction;
  startTime: number;
  endTime: number;
  purpose: string;
  message: string;
  commercialRole: string;
  highlight: string;
  confidence: number;
  sceneIds: string[];
}
