export type Feature = 'PI' | 'CS' | 'CA' | 'CV';
export type BusinessStatus = 'PASS' | 'PENDING' | 'NOT_IMPLEMENTED' | 'FAIL';
export type Outcome = 'PASS' | 'FAIL' | 'BLOCKED';
export type PerformanceStatus = Outcome | 'NOT_AVAILABLE';
export type CanonicalCase = {
  caseId: string; description: string; preconditions: string; procedure: string;
  expectedResult: string; type: string; sourceRow: number;
};
export type Workload = {
  scenarioId: string; caseId: string; operation: string; vus: number;
  durationSeconds: number; pauseSeconds: number; p95Ms: number; maxErrorRate: number;
};
export type FeatureConfig = {
  feature: Exclude<Feature, 'CS'>; profile: string; width: number; height: number;
  suite: {
    cases: CanonicalCase[];
    scenarios: { scenarioId: string; caseId: string; classification: string }[];
    data: {
      fixture: { name: string; brand: string; description: string };
      base: Record<string, unknown>; edited: Record<string, unknown>;
      capabilities: { selectionIndex?: number };
      metadata: Record<string, string>;
    };
    workloads: Workload[];
  };
};
export type CaseDefinition = {
  acceptance: BusinessStatus; coverage: 'FULL' | 'PARTIAL' | 'ABSENT';
  titles: string[]; limitation: string; implementation: string[];
};
export type Performance = {
  status: PerformanceStatus; reason: string | null; operation?: string; profile?: string; scenarioId?: string;
  method?: string; endpoint?: string;
  vus?: number; observedVus?: number; vuMax?: number; durationSeconds?: number; gracefulStopSeconds?: number; actualSeconds?: number;
  runtimeSeconds?: number; completedIterations?: number; interruptedIterations?: number;
  pauseSeconds?: number; p95BudgetMs?: number; maxErrorRate?: number; measuredWarmups?: number;
  iterations?: number; businessRequests?: number; httpRequests?: number;
  p50?: number; p95?: number; p99?: number; mean?: number; max?: number;
  throughput?: number; errorRate?: number; thresholdsPassed?: boolean;
  simulation?: string;
  successfulOperations?: number; httpRequestRate?: number; httpErrorRate?: number;
  httpMean?: number; httpMedian?: number; httpP95?: number; httpP99?: number; httpMax?: number;
  checksTotal?: number; checksPassed?: number; checksFailed?: number;
};
export type FeatureReport = {
  feature: Feature; automationOutcome: Outcome; exitCode: number;
  evidenceDirectory: string; browserExit: number | null; cleanup: string;
  checks: { passed: number; failed: number; skipped: number; notRun: number };
  cases: (CanonicalCase & CaseDefinition & { automationExecution: string; businessAcceptance: BusinessStatus;
    audit?: import('./acceptance').CaseAudit; evidence: string[] })[];
  performance: Performance; blockers: string[]; metadata: Record<string, unknown>;
};
