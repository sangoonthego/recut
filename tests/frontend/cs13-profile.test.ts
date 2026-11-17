import { describe, expect, it } from 'vitest';
import { correlate, overlap, unionDuration, analyzeTrace, sanitizeTraceEvent, classifyResponsiveness,
  type SaveWindow, type PageProfile } from '../e2e/cs13-profile';

const save = (start: number, end: number, id = 'save-1'): SaveWindow => ({
  start, end, id, scenario: 'unit', phase: 'measured', apiStart: start, apiEnd: end, result: 'PASS',
});

describe('CS13 exact interval intersection', () => {
  it.each([
    ['no overlap', 0, 2, 3, 5, 0], ['partial overlap', 0, 4, 2, 6, 2],
    ['contained task', 0, 10, 2, 4, 2], ['contained Save', 2, 4, 0, 10, 2],
    ['touching boundary', 0, 2, 2, 4, 0],
  ])('%s', (_name, a, b, c, d, expected) => {
    expect(overlap({ start: Number(a), end: Number(b) }, { start: Number(c), end: Number(d) })).toBe(expected);
  });
  it('multiple tasks overlap one Save', () => {
    expect([{ start: 1, end: 4 }, { start: 6, end: 11 }].reduce((sum, task) => sum + overlap(task, save(2, 10)), 0)).toBe(6);
  });
  it('one task overlaps multiple Saves, preserving idle time', () => {
    expect(correlate({ start: 0, end: 20 }, [save(2, 4), save(10, 15, 'save-2')]))
      .toEqual({ ids: ['save-1', 'save-2'], phase: 'measured', overlapMs: 7 });
  });
  it('distinguishes warmup and idle', () => {
    expect(correlate({ start: 3, end: 4 }, [{ ...save(0, 5), phase: 'warmup' }]).phase).toBe('warmup');
    expect(correlate({ start: 5, end: 6 }, [save(0, 5)]).phase).toBe('idle');
  });
  it('unions nested CPU spans without double counting', () => {
    expect(unionDuration([{ start: 0, end: 10 }, { start: 2, end: 5 }, { start: 9, end: 15 }])).toBe(15);
  });
  it('aligns trace microseconds against browser monotonic Save markers', () => {
    const result = analyzeTrace({ events: [
      { name: 'save-1-T0', ph: 'R', ts: 1000000, pid: 1, tid: 2 },
      { name: 'Layout', ph: 'X', ts: 1001000, dur: 12000, pid: 1, tid: 2 },
    ] }, [save(100, 120)]);
    expect(result).toMatchObject({ available: true, offsetMs: 900, maxMarkerResidualMs: 0, totalsMs: { layout: 12 } });
    expect(result.expensive?.[0]).toMatchObject({ start: 101, end: 113, ids: ['save-1'] });
  });
  it('redacts arbitrary trace data and URL credentials while keeping useful source locations', () => {
    const event = { name: 'FunctionCall', ph: 'X', ts: 1000, pid: 1, tid: 2, cat: 'devtools.timeline',
      args: { headers: 'SECRET', cookies: 'SECRET', body: 'SECRET', data: {
        url: 'http://user:SECRET@127.0.0.1:4193/assets/index-demo.js?token=SECRET#SECRET',
        functionName: 'render', lineNumber: 12, authorization: 'SECRET', stackTrace: 'SECRET',
      } } };
    const sanitized = sanitizeTraceEvent(event);
    expect(JSON.stringify(sanitized)).not.toContain('SECRET');
    expect(sanitized.args?.data).toMatchObject({ url: 'http://127.0.0.1:4193/assets/index-demo.js', functionName: 'render', lineNumber: 12 });
    expect(sanitizeTraceEvent({ ...event, name: 'SECRET', cat: 'SECRET', args: { data: { url: 'https://external.test/SECRET', functionName: 'SECRET: private' } } }))
      .toMatchObject({ name: 'RedactedEvent', cat: '', args: { data: {} } });
  });
  it('keeps hidden/background and incomplete observations inconclusive', () => {
    const profile = { supported: ['longtask'], visibility: [{ time: 1, state: 'visible' }] } as PageProfile;
    expect(classifyResponsiveness(profile, 30, 30, 2)).toBe('OBSERVED_JANK');
    expect(classifyResponsiveness(profile, 30, 30, 0)).toBe('NO_OBSERVED_JANK_UNDER_TESTED_CONDITIONS');
    expect(classifyResponsiveness({ ...profile, visibility: [{ time: 1, state: 'hidden' }] }, 30, 30, 2)).toBe('INCONCLUSIVE');
    expect(classifyResponsiveness(profile, 29, 30, 2)).toBe('INCONCLUSIVE');
    expect(classifyResponsiveness({ ...profile, supported: [] }, 30, 30, 2)).toBe('INCONCLUSIVE');
  });
});
