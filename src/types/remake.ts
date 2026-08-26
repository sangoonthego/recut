export interface RemakeSettings {
  hypothesisId: string;
  interventionId: string;
  targetRegionId: string;
  changeFamily: string;
  allowedChanges: string[];
  previewDuration: number;
  previewContent: string;
}

export interface Variant {
  id: string;
  label: string;
  description: string;
  hypothesisId: string;
  interventionId: string;
  targetRegionId: string;
  proofPreviewStartTime: number;
  scenes: VariantScene[];
  isControl: boolean;
  isWinner?: boolean;
}

export interface VariantScene {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  function: string;
  thumbnail: string;
  locked: boolean;
  isTargetRegion?: boolean;
}
