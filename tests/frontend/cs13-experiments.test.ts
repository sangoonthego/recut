import { describe, expect, it, vi } from 'vitest';
import { affectedSaveCount, bridgeSaveToast, compareDistributions, distribution, experimentConditions, parseRun, sampleResponsiveness,
  tracePerSave, validateWorkload, verifyToastBridgeAssets, installToastBridge } from '../e2e/cs13-experiments';
import type { SaveWindow } from '../e2e/cs13-profile';

describe('CS13 controlled experiment tooling', () => {
  it('changes only observer/tracing layers between A conditions', () => {
    expect({ ...experimentConditions.A0, observers: true }).toEqual(experimentConditions.A1);
    expect({ ...experimentConditions.A1, trace: true }).toEqual(experimentConditions.A2);
    expect({ ...experimentConditions.B0, toast: 'suppress-save-only' }).toEqual(experimentConditions.B1);
    expect({ ...experimentConditions.A2, experiment: 'D', input: 'trusted' }).toEqual(experimentConditions.D1);
  });
  it('fails closed for unknown run conditions and altered window duration', () => {
    expect(parseRun({ runId: 'run01-A0', condition: 'A0', repetition: 1, postApiWindowMs: 500 }).condition).toBe('A0');
    for (const value of [{ runId: 'run01-A0', condition: 'unknown' },
      { runId: 'run01-A0', condition: 'A0', repetition: 1, postApiWindowMs: 100 }])
      expect(() => parseRun(value)).toThrow();
  });
  it('requires the original unique external inputs and workload size', () => {
    const workload = { warmups: 5, samples: 30, width: 1440, height: 900, expectedStatus: 200,
      browser: 'chrome', businessCase: 'CS-13', scenario: 'external', inputs: Array.from({ length: 35 }, (_, i) => String(i)) };
    expect(validateWorkload(workload)).toEqual(workload);
    expect(() => validateWorkload({ ...workload, inputs: Array(35).fill('same') })).toThrow();
    expect(() => validateWorkload({ ...workload, samples: 29 })).toThrow();
  });
  it('bridges exactly one server Save toast and preserves all other notifications', () => {
    const call = 'z.success(`Đã lưu thiết lập creative (Phiên bản ${a.version} - Bản nháp).`)';
    expect(bridgeSaveToast(call + ';z.error("error");z.success("other")'))
      .toBe('window.__cs13SaveToastBridge(z,`Đã lưu thiết lập creative (Phiên bản ${a.version} - Bản nháp).`);z.error("error");z.success("other")');
    expect(() => bridgeSaveToast('unmatched')).toThrow();
    expect(() => bridgeSaveToast(call + ';' + call)).toThrow();
  });
  it('counts a reloaded bundle as one unique asset, with two transformed responses', () => {
    expect(verifyToastBridgeAssets(['http://127.0.0.1:4193/assets/index-demo.js', 'http://127.0.0.1:4193/assets/index-demo.js']))
      .toEqual({ uniqueAssets: 1, responses: 2 });
    expect(() => verifyToastBridgeAssets([])).toThrow();
    expect(() => verifyToastBridgeAssets(['asset-one', 'asset-two'])).toThrow();
  });
  it('preserves the exact scoped notification options in the compiled bridge', () => {
    const title = '`Đã lưu thiết lập creative (Phiên bản ${a.version} - Bản nháp).`';
    const options = '{id:`creative-setup-save-${p}`,description:a.cta}';
    expect(bridgeSaveToast(`z.success(${title},${options});z.error("other")`))
      .toBe(`window.__cs13SaveToastBridge(z,${title},${options});z.error("other")`);
    expect(() => bridgeSaveToast(`z.success(${title},{duration:0})`)).toThrow();
    const receiver = { success: vi.fn() };
    const savedOptions = { id: 'creative-setup-save-project', description: 'CTA' };
    type Bridge = { __cs13SaveToastBridge: (toastReceiver: typeof receiver, message: string, options: unknown) => void };
    installToastBridge({ suppress: false });
    (window as unknown as Bridge).__cs13SaveToastBridge(receiver, 'Đã lưu thiết lập creative (Phiên bản 1 - Bản nháp).', savedOptions);
    expect(receiver.success).toHaveBeenCalledWith('Đã lưu thiết lập creative (Phiên bản 1 - Bản nháp).', savedOptions);
    receiver.success.mockClear();
    installToastBridge({ suppress: true });
    (window as unknown as Bridge).__cs13SaveToastBridge(receiver, 'Đã lưu thiết lập creative (Phiên bản 1 - Bản nháp).', savedOptions);
    expect(receiver.success).not.toHaveBeenCalled();
  });
  it('keeps unavailable responsiveness values null', () => {
    const save: SaveWindow = { id: 'CS13-save-01', scenario: 'test', phase: 'measured', start: 0, end: 10,
      apiStart: 1, apiEnd: 2, result: 'PASS' };
    expect(sampleResponsiveness(null, save)).toEqual({ longTaskCount: null, longTaskOverlapMs: null, maxFrameGapMs: null, gapsAbove50: null });
  });
  it('distinguishes an unobserved run from an observed zero affected Saves', () => {
    expect(affectedSaveCount([{ longTaskCount: null }])).toBeNull();
    expect(affectedSaveCount([{ longTaskCount: 0 }])).toBe(0);
    expect(affectedSaveCount([{ longTaskCount: 2 }, { longTaskCount: 0 }])).toBe(1);
  });
  it('computes nearest-rank percentiles and handles empty metrics', () => {
    expect(distribution([4, 1, 3, 2])).toEqual({ count: 4, mean: 2.5, p50: 2, p95: 4, p99: 4, max: 4 });
    expect(distribution([]).p95).toBeNull();
  });
  it('compares only available median and p95 values with a consistent sign', () => {
    expect(compareDistributions(distribution([10, 20, 30]), distribution([5, 10, 40])))
      .toEqual({ medianDeltaMs: -10, p95DeltaMs: 10 });
    expect(compareDistributions(distribution([]), distribution([1]))).toEqual({ medianDeltaMs: null, p95DeltaMs: null });
  });
  it('clips nested trace work to each Save without additive double counting', () => {
    const saves: SaveWindow[] = [{ id: 'CS13-save-01', scenario: 'test', phase: 'measured', start: 0, end: 10,
      apiStart: 1, apiEnd: 2, result: 'PASS' }];
    const base = { pid: 1, tid: 1 };
    const trace = { events: [
      { ...base, ph: 'R', name: 'CS13-save-01-T0', ts: 100000 },
      { ...base, ph: 'X', name: 'UpdateLayoutTree', ts: 99000, dur: 6000 },
      { ...base, ph: 'X', name: 'UpdateLayoutTree', ts: 102000, dur: 1000 },
    ] };
    expect(tracePerSave(trace, saves)[0].groups.style).toBe(5);
    expect(tracePerSave(trace, [...saves, { ...saves[0], id: 'unrecorded-warmup', phase: 'warmup' }])).toHaveLength(1);
  });
});
