export interface RemakeSettings {
  hookType: string;
  pacing: string;
  proofPosition: string;
  textOverlay: string;
  creatorAngle: string;
  ctaTone: string;
}

export interface Variant {
  id: string;
  label: string;
  description: string;
  scenes: VariantScene[];
  isWinner: boolean;
  isControl: boolean;
}

export interface VariantScene {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  function: string;
  thumbnail: string;
  locked: boolean;
}
