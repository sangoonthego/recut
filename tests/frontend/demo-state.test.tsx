import { afterEach, describe, expect, it } from 'vitest';
import { useReCutStore } from '../../src/store/useReCutStore';
import { demoExperimentResults } from '../../src/data/demoExperiment';

afterEach(() => { useReCutStore.getState().resetDemo(); useReCutStore.persist.clearStorage(); localStorage.clear(); });
describe('Actual Zustand persistence and deterministic simulation', () => {
  it('S03 CURRENT_BEHAVIOR records exact persisted keys; no Profile/Script selection or running-progress persistence', () => {
    useReCutStore.getState().resetDemo();
    const persisted = JSON.parse(localStorage.getItem('recut-store')!).state;
    expect(Object.keys(persisted).sort()).toEqual([
      'projectMode', 'demoMode', 'pipelineStage', 'currentStep', 'project', 'creativeMetadata', 'scenes',
      'functionalTimeline', 'performanceData', 'weakRegions', 'hypotheses', 'selectedHypothesis', 'interventions',
      'selectedIntervention', 'lockedVariables', 'remakeSettings', 'variants', 'selectedVariant', 'experimentConfig',
      'experimentResults', 'winner', 'learningRecord', 'confidenceMemory', 'creativeSettings', 'selectedContentAngle',
    ].sort());
    for (const key of ['productProfile', 'selectedScriptId', 'approvedScriptId', 'approvedScriptVersion', 'selectedTestVariantIds', 'experimentProgress'])
      expect(persisted).not.toHaveProperty(key);
  });
  it('S04 CURRENT_BEHAVIOR rehydrate restores stored Setup/Angle but omitted Script choices return to defaults', async () => {
    const store = useReCutStore.getState(); store.resetDemo();
    store.setCreativeSettings({ tone: 'Clinical' }); store.setSelectedContentAngle('angle-3');
    store.setApprovedScript('custom-script', 2); store.setSelectedTestVariantIds(['var-c']);
    const saved = localStorage.getItem('recut-store')!;
    store.resetDemo(); localStorage.setItem('recut-store', saved);
    await useReCutStore.persist.rehydrate();
    expect(useReCutStore.getState()).toMatchObject({ creativeSettings: { tone: 'Clinical' }, selectedContentAngle: 'angle-3',
      approvedScriptId: 'script-1', approvedScriptVersion: 1, selectedTestVariantIds: ['var-a', 'var-b'] });
  });
  it('S05 KNOWN_DEFECT FE-DEFECT-009 loadDemo resets Optimizer artifacts but retains prior Generation choices', () => {
    const store = useReCutStore.getState(); store.resetDemo();
    store.setCreativeSettings({ tone: 'Clinical' }); store.setSelectedContentAngle('angle-3');
    store.setApprovedScript('previous-project-script', 8); store.setSelectedTestVariantIds(['var-c']);
    store.loadDemo();
    expect(useReCutStore.getState()).toMatchObject({ demoMode: true, pipelineStage: 'PROJECT_READY', currentStep: 1,
      creativeSettings: { tone: 'Clinical' }, selectedContentAngle: 'angle-3', approvedScriptId: 'previous-project-script',
      approvedScriptVersion: 8, selectedTestVariantIds: ['var-c'], winner: null, variants: [] });
  });
  it.each(['completeExperiment', 'fastForwardExperiment'] as const)('S09 VERIFIED_PASS no winner before %s; completion uses canonical result without mutating fixtures', action => {
    const before = JSON.stringify(demoExperimentResults);
    const store = useReCutStore.getState(); store.resetDemo(); store.loadDemo(); store.generateVariants();
    expect(useReCutStore.getState().winner).toBeNull();
    store.startExperiment();
    expect(useReCutStore.getState()).toMatchObject({ pipelineStage: 'EXPERIMENT_RUNNING', winner: null, experimentResults: [] });
    store[action]();
    expect(useReCutStore.getState().winner).toEqual(demoExperimentResults.find(result => result.isWinner));
    expect(useReCutStore.getState().experimentProgress?.isCompleted).toBe(true);
    expect(JSON.stringify(demoExperimentResults)).toBe(before);
  });
  it('S09 VERIFIED_PASS learning cannot fabricate outcome before completed simulation', () => {
    const store = useReCutStore.getState(); store.resetDemo(); store.loadDemo(); store.startExperiment();
    const count = useReCutStore.getState().confidenceMemory.length;
    store.saveLearning();
    expect(useReCutStore.getState().learningRecord).toBeNull();
    expect(useReCutStore.getState().confidenceMemory).toHaveLength(count);
  });
  it('S09 VERIFIED_PASS completed learning is disclosed as simulated and repeated save deduplicates', () => {
    const store = useReCutStore.getState(); store.resetDemo(); store.loadDemo(); store.completeExperiment(); store.saveLearning();
    expect(useReCutStore.getState().learningRecord?.outcome).toContain('mô phỏng');
    const count = useReCutStore.getState().confidenceMemory.length;
    store.saveLearning(); expect(useReCutStore.getState().confidenceMemory).toHaveLength(count);
  });
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-009 / FE-DEMO-ISOLATION: loadDemo resets project-owned Generation choices');
});
