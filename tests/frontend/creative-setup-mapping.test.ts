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
  it.each([15, 30, 45])('CS01 VERIFIED_PASS preserves supported %is and untouched fields', seconds => {
    const result = roundTrip(seconds);
    expect(result).toMatchObject({ durationSeconds: seconds, tone: 'Luxury', language: 'vi', aspectRatio: '9:16', cta: 'Only CTA edited' });
    expect(result.claimSafetyConstraints).toEqual(setupState().setup!.claimSafetyConstraints);
  });
  it('CS01/04 KNOWN_DEFECT FE-DEFECT-001 characterizes contract-valid 60s silently mapped to 45s', () => {
    expect(roundTrip(60).durationSeconds).toBe(45);
  });
  it('CS02 KNOWN_DEFECT FE-DEFECT-002 characterizes lost voiceConfig after CTA-only edit', () => {
    expect(roundTrip(30, 'Luxury', { voice: 'female-vi', speed: 1 })).not.toHaveProperty('voiceConfig');
  });
  it('CS03 KNOWN_DEFECT FE-DEFECT-003 characterizes arbitrary contract-valid tone replaced by fallback', () => {
    expect(roundTrip(30, 'Tự nhiên').tone).toBe('Chuyên nghiệp');
  });
  it('CS01 VERIFIED_PASS missing Setup produces no invented server artifact', () => {
    expect(creativeSetupWorkspaceView({ projectId: 'project-1', creativeAngleReady: false })).toBeUndefined();
  });
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-001 / FE-SETUP-FIDELITY: CTA-only save preserves 60 seconds');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-002 / FE-SETUP-FIDELITY: CTA-only save preserves voiceConfig');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-003 / FE-SETUP-FIDELITY: preserve all public contract tones');
});
