import { readFileSync } from 'node:fs';
import type { Dto } from './product-flow';

export const caseIds = Array.from({ length: 15 }, (_, index) => `CS-${String(index + 1).padStart(2, '0')}`);
export type ExecutionStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT_IMPLEMENTED' | 'NOT_RUN';
export type CanonicalCase = {
  caseId: string; description: string; preconditions: string; procedure: string;
  expectedResult: string; type: string; sourceRow: number;
};
export type SuiteScenario = {
  scenarioId: string; caseId: string; inputRef: string; fixtureRef: string;
  expectedStatus: number; classification: string;
};
export type SuiteWorkload = {
  scenarioId: string; caseId: string; operation: string; warmups?: number; samples?: number;
  vus?: number; durationSeconds?: number; pauseSeconds?: number; p95Ms?: number; maxErrorRate?: number;
};
export type SuiteConfig = {
  scenario: string; businessCase: string; warmups: number; samples: number; expectedStatus: number;
  thresholdMs: number; width: number; height: number; browser: string; inputs: string[];
  requests: Record<string, Dto['CreativeSetupInput']>; scenarios: Record<string, object>;
  suite: {
    cases: CanonicalCase[]; scenarios: SuiteScenario[]; workloads: SuiteWorkload[];
    data: {
      base: Dto['CreativeSetupInput']; edited: Dto['CreativeSetupInput'];
      tabA: { cta: string; notes: string }; tabB: { cta: string; notes: string };
      fixture: { name: string; brand: string; description: string; angleIndex: number };
      invalid: { enumValue: string; durationBelow: number; durationAbove: number; omittedFields: string[] };
      limits: { maxNotes: number; oversizedNotes: number; character: string };
      security: { injection: string; script: string };
      capabilities: { language: string; voice: string; platform: Dto['CreativeSetupInput']['platform']; aspectRatio: Dto['CreativeSetupInput']['aspectRatio'] };
      network: { timeoutHoldMs: number; timeoutWaitMs: number };
      metadata: { workbook: string; sheet: string; sha256: string };
    };
  };
};

export const caseCatalog = caseIds.map(caseId => {
  const unsupported = caseId === 'CS-09';
  const partial = ['CS-04', 'CS-10', 'CS-14', 'CS-15'].includes(caseId);
  const limitations: Record<string, string> = {
    'CS-04': 'Draft edits update in place. Version increments after editing an approved Setup. Literal draft-to-v2 expectation conflicts with the frozen lifecycle.',
    'CS-09': 'No frozen language-to-voice compatibility rules or filtered voice selector.',
    'CS-10': 'Aspect Ratio selection and real UI/API persistence are supported. Platform/ratio compatibility restrictions have no approved matrix or cross-field validation.',
    'CS-13': 'Formal smoothness/no-freezing acceptance remains PENDING. Current measurements are fresh evidence.',
    'CS-14': 'In-flight disconnect/native timeout recovery is supported. Offline-before-click pauses/resumes the mutation without the requested error/Retry UI.',
    'CS-15': 'Coherent last-write-wins draft storage is supported. Stale-write conflict detection is unavailable.',
  };
  return { caseId, availability: unsupported ? 'NOT_IMPLEMENTED' : partial ? 'PARTIAL' : 'SUPPORTED',
    acceptance: unsupported ? 'NOT_IMPLEMENTED' : partial || caseId === 'CS-13' ? 'PENDING' : 'PASS',
    limitation: limitations[caseId] ?? '',
    expectedTitles: caseId === 'CS-13' ? ['CS-13 cs13-api', 'CS-13 real Save preflight and Excel-driven browser completion']
      : caseId === 'CS-14' ? ['CS-14 offline', 'CS-14 timeout', 'CS-14 queued-offline'] : [caseId + ' canonical'],
    implementation: caseId === 'CS-13' ? ['tests/e2e/creative-setup-suite.spec.ts', 'tests/e2e/cs13-compose.spec.ts', 'scripts/performance/creative-setup-save.js']
      : ['tests/e2e/creative-setup-suite.spec.ts'],
  };
});

export function loadSuiteConfig(): SuiteConfig {
  const config = JSON.parse(readFileSync(process.env.RECUT_CS13_CONFIG!, 'utf8')) as SuiteConfig;
  if (JSON.stringify(config.suite.cases.map(item => item.caseId).sort()) !== JSON.stringify(caseIds))
    throw Error('Expected all 15 canonical cases');
  return config;
}

export function scenarioFor(config: SuiteConfig, caseId: string): SuiteScenario {
  const scenario = config.suite.scenarios.find(item => item.caseId === caseId);
  if (!scenario) throw Error('Missing case scenario ' + caseId);
  return scenario;
}

export function metricSummary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (fraction: number) => sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
  return { samples: sorted.length, mean: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : null,
    p50: quantile(.5), p95: quantile(.95), p99: quantile(.99), max: quantile(1) };
}
