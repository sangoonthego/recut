import { describe, expect, it } from 'vitest';
import { creativeSetupInputFromView, creativeSetupWorkspaceView } from '../../src/api/creative-setup';
import { setupState } from './baseline-fixtures';

function roundTrip(seconds: number, tone = 'Luxury', voiceConfig?: Record<string, unknown>) {
  const state = setupState();
  state.setup = { ...state.setup!, durationSeconds: seconds, tone, voiceConfig };
  const view = creativeSetupWorkspaceView(state)!;
  return creativeSetupInputFromView({ ...view, cta: 'Only CTA edited' });
}
describe('Creative Setup public DTO read → CTA edit → save', () => {
  it.each([5, 15, 30, 45, 60, 300])('CS01 VERIFIED_PASS preserves supported %is and untouched fields', seconds => {
    const result = roundTrip(seconds);
    expect(result).toMatchObject({ durationSeconds: seconds, tone: 'Luxury', language: 'vi', aspectRatio: '9:16', cta: 'Only CTA edited' });
    expect(result.claimSafetyConstraints).toEqual(setupState().setup!.claimSafetyConstraints);
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-001 CTA-only save preserves contract-valid60s', () => {
    expect(roundTrip(60).durationSeconds).toBe(60);
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-002 voiceConfig survives CTA-only edit', () => {
    expect(roundTrip(30, 'Luxury', { voice: 'female-vi', speed: 1 })).toHaveProperty('voiceConfig', { voice: 'female-vi', speed: 1 });
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-003 arbitrary valid tone preserved', () => {
    expect(roundTrip(30, 'Tự nhiên').tone).toBe('Tự nhiên');
  });
  it('CS01 VERIFIED_PASS missing Setup produces no invented server artifact', () => {
    expect(creativeSetupWorkspaceView({ projectId: 'project-1', creativeAngleReady: false })).toBeUndefined();
  });
  it.each([{}, { voice: 'custom', pronunciation: { dictionary: ['A', 'B'] }, speed: 1.15 }])('voice config retains exact nested values %j', config => {
    expect(roundTrip(60, 'a'.repeat(64), config).voiceConfig).toEqual(config);
  });
  it.each([4, 301, 15.5])('rejects invalid duration %s without rounding', seconds => expect(() => roundTrip(seconds)).toThrow());
  it('rejects oversized tone, preserves empty optional fields and explicit array clears', () => {
    expect(() => roundTrip(30, 'a'.repeat(65))).toThrow();
    const view = creativeSetupWorkspaceView(setupState())!;
    expect(creativeSetupInputFromView({ ...view, cta: '', notes: '', creativeConstraints: [], claimSafetyConstraints: [] }))
      .toMatchObject({ cta: '', notes: '', creativeConstraints: [], claimSafetyConstraints: [] });
  });
});
