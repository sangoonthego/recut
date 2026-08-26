export interface Hypothesis {
  id: string;
  weakRegionId: string;
  rank: number;
  title: string;
  confidence: number;
  estimatedUplift: string;
  statement: string;
  prior: string;
  evidence: HypothesisEvidence[];
  reasoning: string;
}

export interface HypothesisEvidence {
  label: string;
  value: string;
}

export interface Intervention {
  id: string;
  hypothesisId: string;
  targetRegionId: string;
  label: string;
  description: string;
  changeFamily: string;
  allowedChanges: string[];
  thumbnail: string;
  confidence: number;
  estimatedUplift: string;
}

export interface LockedVariable {
  label: string;
  value: string;
}
