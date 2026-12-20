export const cohorts = ['P05_COMPILER', 'CEL02_CINEMATIC', 'CEL03_CAMPAIGN'] as const;
export type ExperimentCohort = typeof cohorts[number];
export type EvidenceStatus = 'VERIFIED' | 'REPORTED' | 'INFERRED' | 'NOT_MEASURED' | 'UNAVAILABLE';
export type ReleaseDecision = 'PENDING_EVALUATION' | 'GO' | 'CONDITIONAL_GO' | 'NO_GO';
export type ArtifactRoot = 'p05Freeze' | 'p05Run' | 'closure' | 'cel02Run' | 'cel03Run' | 'references' | 'source';

export interface ArtifactReader {
  read(root: ArtifactRoot, file: string): Buffer;
}

export interface ArtifactIdentity {
  root: ArtifactRoot;
  file: string;
  sha256: string;
  bytes: number;
}

export interface EvaluationImageRecord extends ArtifactIdentity {
  imageId: string;
  generationCohort: ExperimentCohort;
  attemptId: string;
  requestDigest: string;
  workerEpoch: string;
  compilerVersion: string;
  profileId: string;
  modelDigest: string;
  workflowDigest: string;
  width: number;
  height: number;
}

export interface ReviewContext {
  productId: string;
  product: string;
  theme: string;
  role: string;
  requestedRole?: string;
  restrictions: string[];
  treatment?: string;
  mechanism?: string;
}

export interface ExperimentMembership {
  imageId: string;
  cohort: ExperimentCohort;
  context: ReviewContext;
  comparisonId?: string;
  campaignId?: string;
}

export interface ComparisonPair {
  id: string;
  cohort: 'P05_COMPILER' | 'CEL02_CINEMATIC';
  group: 'COMMON_CAPABILITY_COMPARISON' | 'EXTENDED_CAPABILITY_COMPARISON' | 'COMBINED_INTERVENTION';
  before: string;
  after: string;
}

export interface CampaignEvaluationRecord {
  id: string;
  productId: string;
  eligibleRoles: string[];
  acknowledgedFallbackRoles?: string[];
  excludedRoles: { role: string; reason: string }[];
  themeGuidance: string;
}

export interface EvaluationCorpusManifest {
  version: 'cel04-corpus.v1';
  images: EvaluationImageRecord[];
  memberships: ExperimentMembership[];
  pairs: ComparisonPair[];
  campaigns: CampaignEvaluationRecord[];
  artifacts: ArtifactIdentity[];
}

export interface ArtifactIntegrityResult {
  cohort: ExperimentCohort;
  status: 'PASS' | 'FAIL';
  failures: string[];
  limitations: string[];
}

export interface ImageDiagnosticResult {
  imageId: string;
  width: number;
  height: number;
  format: 'png';
  bytes: number;
  dHash64: string;
  meanLuminance: number;
  luminanceStdDev: number;
  nearUniform: boolean;
}
