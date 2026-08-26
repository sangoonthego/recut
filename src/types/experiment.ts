export interface ExperimentConfig {
  objective: string;
  trafficSplit: TrafficSplit[];
  primaryKpi: string;
  secondaryKpi: string;
  duration: string;
  audience: string;
  market: string;
}

export interface TrafficSplit {
  variant: string;
  percentage: number;
}

export interface ExperimentResult {
  variantId: string;
  variantLabel: string;
  ctr: number;
  ctrUplift: number;
  holdRate: number;
  cpa: number;
  purchases: number;
  confidence: number;
  isWinner: boolean;
}

export interface ExperimentProgress {
  steps: ExperimentStep[];
  currentStep: number;
  isRunning: boolean;
  isCompleted: boolean;
}

export interface ExperimentStep {
  label: string;
  status: 'pending' | 'active' | 'completed';
}
