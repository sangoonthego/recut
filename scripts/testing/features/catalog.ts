import type { CaseDefinition, Feature } from './model';

export const featureNames: Record<Feature, string> = {
  PI: 'Product Information', CS: 'Creative Setup', CA: 'Creative Angle', CV: 'Controlled Variants',
};
export const fixtureNames = {
  PI: 'Product_Information_Test_Data.xlsx', CA: 'Creative_Angle_Test_Data.xlsx', CV: 'Controlled_Variants_Test_Data.xlsx',
};
// Playwright greps the full project/file/title string, not only the test title.
export const angleTestPattern = /(CA data-driven|CA ownership|CA prerequisites|CA capability|CA API|CA hardening|CA-01\/09\/15|CA-11\/12|CA-13 E2E-04)/;
export function dashboardEnabled(feature: Feature, environment: Record<string, string | undefined>) {
  const value = feature === 'CS' ? environment.RECUT_CS_K6_DASHBOARD ?? environment.RECUT_K6_DASHBOARD
    : environment.RECUT_K6_DASHBOARD ?? environment.RECUT_CS_K6_DASHBOARD;
  return value === '1';
}

export function definition(feature: Exclude<Feature, 'CS'>, caseId: string): CaseDefinition {
  const number = Number(caseId.slice(3));
  if (!Number.isInteger(number) || number < 1 || number > 15 || !caseId.startsWith(feature + '-'))
    throw Error('Unknown canonical case');
  const common = { acceptance: 'PENDING' as const, coverage: 'PARTIAL' as const,
    titles: [feature + ' capability assessment'], limitation: 'Full canonical acceptance is not demonstrated by the bounded local suite.',
    implementation: ['tests/e2e/feature-automation.spec.ts'] };
  if (feature === 'CV') {
    const domainCases = [2, 3, 4, 8, 9, 10, 11, 12];
    return domainCases.includes(number)
      ? { ...common, titles: ['CV domain ONE change'], implementation: ['server/src/modules/experiment/controlled-variant.ts', 'ai/capabilities/variant-planning.ts'],
        limitation: 'Pure controlled-plan rules are tested. Durable experiment API, UI persistence and generated-media acceptance are unavailable.' }
      : { ...common, acceptance: 'NOT_IMPLEMENTED', coverage: 'ABSENT', titles: ['CV capability assessment'],
        limitation: 'Real-project variants route explicitly reports unavailable. Durable public experiment/render/export workflow is not implemented.' };
  }
  if (feature === 'PI') {
    if ([9, 10].includes(number)) return { ...common, acceptance: 'PASS', coverage: 'FULL',
      implementation: ['tests/e2e/acceptance-hardening.spec.ts'],
      titles: ['PI hardening PI-' + String(number).padStart(2, '0')],
      limitation: number === 9 ? 'Real repeated UI intent, concurrent API replay and exact owned PostgreSQL counts.'
        : 'Frozen Unicode length/item boundaries through real API, unchanged rejected state and actual UI trim/readback.' };
    if ([5, 6, 8, 11].includes(number)) return { ...common, acceptance: 'NOT_IMPLEMENTED', coverage: 'ABSENT',
      limitation: 'End-to-end remote URL/image import and its security/fetch failure fixtures are unavailable. No live provider is invoked.' };
    if ([1, 2, 3, 4, 12, 13].includes(number)) return { ...common, acceptance: 'PASS', coverage: 'FULL',
      titles: number === 2 ? ['PI validation'] : number === 4 ? ['PI ownership'] : ['PI data-driven', 'PI-01/03/10/12/13'],
      limitation: 'Owned PostgreSQL and real UI/HTTP with deterministic Product Profile provider. Live inference and hosted auth are outside this result.' };
    return { ...common, titles: ['PI data-driven', 'PI capability assessment'],
      limitation: 'Manual input and safe persistence are observed. Semantic extraction, exhaustive boundaries, concurrent jobs or failure/retry need their complete canonical acceptance.' };
  }
  if ([2, 6, 7, 8, 12].includes(number)) return { ...common, acceptance: 'PASS', coverage: 'FULL',
    implementation: ['tests/e2e/acceptance-hardening.spec.ts'],
    titles: [number === 2 ? 'CA hardening CA-02' : number === 12 ? 'CA hardening CA-12' : 'CA hardening CA-06/07/08'],
    limitation: number === 2 ? 'Unsaved prerequisites and zero owned Angle Jobs/candidates.'
      : number === 12 ? 'Real Confirm/Cancel, persisted selection/history, one new batch and hard reload.'
        : 'Persisted deterministic source-grounding/unsafe-claim rubric and duplicate-intent/replay counts. Live-model quality remains unmeasured.' };
  if ([1, 9, 11, 13, 14, 15].includes(number)) return { ...common, acceptance: 'PASS', coverage: 'FULL',
    titles: number === 13 ? ['CA-13 E2E-04'] : number === 14 ? ['CA ownership'] : number === 11 ? ['CA-11/12'] : ['CA data-driven', 'CA-01/09/15'],
    limitation: 'Real persistence/selection/context with deterministic Angle/Script providers, not live model quality or latency.' };
  if (number === 2) return { ...common, titles: ['CA prerequisites'],
    limitation: 'API prerequisite/schema negatives are tested. The complete unsaved-form interaction oracle remains separately scoped.' };
  return { ...common, titles: ['CA capability assessment'],
    limitation: number === 5 ? 'Gemini live integration requires separate provider authorization and configured credentials. Not executed.'
      : 'Provider faults, invalid provider output, semantic/claims review, duplicate jobs, selection replacement or regenerate Cancel need complete case-specific acceptance.' };
}
