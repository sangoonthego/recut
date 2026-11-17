import { overlap, unionDuration, type PageProfile, type SaveWindow, type TraceCapture } from './cs13-profile';
import type { SaveFeedbackProbe } from './cs13-feedback';

export const experimentConditions = {
  A0: { experiment: 'A', observers: false, trace: false, input: 'dom', toast: 'original', endpoint: 'visible-toast' },
  A1: { experiment: 'A', observers: true, trace: false, input: 'dom', toast: 'original', endpoint: 'visible-toast' },
  A2: { experiment: 'A', observers: true, trace: true, input: 'dom', toast: 'original', endpoint: 'visible-toast' },
  B0: { experiment: 'B', observers: true, trace: true, input: 'dom', toast: 'bridge-pass', endpoint: 'api-plus-window' },
  B1: { experiment: 'B', observers: true, trace: true, input: 'dom', toast: 'suppress-save-only', endpoint: 'api-plus-window' },
  D1: { experiment: 'D', observers: true, trace: true, input: 'trusted', toast: 'original', endpoint: 'visible-toast' },
} as const;
export type ConditionId = keyof typeof experimentConditions;
export type Condition = typeof experimentConditions[ConditionId];
export type Workload = {
  inputs: string[]; warmups: number; samples: number; width: number; height: number;
  expectedStatus: number; scenario: string; browser: string; businessCase: string;
};
export type RunConfig = { runId: string; condition: ConditionId; repetition: number; postApiWindowMs: number };

export function parseRun(value: unknown): RunConfig {
  const run = value as RunConfig;
  if (!run || !/^run\d{2}-[ABD][012]$/.test(run.runId) || !Object.hasOwn(experimentConditions, run.condition)
    || !run.runId.endsWith('-' + run.condition) || ![1, 2].includes(run.repetition) || run.postApiWindowMs !== 500)
    throw Error('Invalid controlled experiment condition');
  return run;
}

export function validateWorkload(value: unknown): Workload {
  const config = value as Workload;
  if (!config || config.warmups !== 5 || config.samples !== 30 || config.width !== 1440 || config.height !== 900
    || config.browser !== 'chrome' || config.businessCase !== 'CS-13' || config.expectedStatus !== 200
    || !Array.isArray(config.inputs) || config.inputs.length !== 35 || new Set(config.inputs).size !== 35
    || config.inputs.some(input => typeof input !== 'string' || !input.trim()) || typeof config.scenario !== 'string')
    throw Error('Experiment requires the unchanged Excel workload');
  return config;
}

// Both B conditions get this exact in-memory browser response transformation.
// The callback controls only the one server-backed Save success message.
export function bridgeSaveToast(bundle: string): string {
  const call = /([$A-Za-z_][$\w]*)\.success\((`Đã lưu thiết lập creative \(Phiên bản \$\{[^}]+\} - Bản nháp\)\.`)(,\{id:`creative-setup-save-\$\{[^}]+\}`,description:[$A-Za-z_][$\w]*\.cta\})?\)/g;
  if ([...bundle.matchAll(call)].length !== 1) throw Error('Expected exactly one compiled Save toast call');
  return bundle.replace(call, 'window.__cs13SaveToastBridge($1,$2$3)');
}

export function verifyToastBridgeAssets(urls: string[]) {
  const uniqueAssets = new Set(urls).size;
  if (uniqueAssets !== 1) throw Error('Expected one unique Save-bearing compiled asset');
  return { uniqueAssets, responses: urls.length };
}

export function installToastBridge({ suppress }: { suppress: boolean }) {
  const calls: { at: number; suppressed: boolean }[] = [];
  const state = window as unknown as {
    __cs13ToastCalls: typeof calls;
    __cs13SaveToastBridge: (receiver: { success: (message: string, options?: unknown) => unknown }, message: string, options?: unknown) => unknown;
  };
  state.__cs13ToastCalls = calls;
  state.__cs13SaveToastBridge = (receiver, message, options) => {
    if (!/^Đã lưu thiết lập creative \(Phiên bản \d+ - Bản nháp\)\.$/.test(message))
      throw Error('Unexpected diagnostic toast target');
    calls.push({ at: performance.now(), suppressed: suppress });
    if (!suppress) return options ? receiver.success(message, options) : receiver.success(message);
  };
}

export type ProbeSave = {
  id: string; start: number; end: number | null; preparedAt: number;
  inputStamp: number | null; capturedAt: number | null; trusted: boolean | null;
  probeCalls: number; probeReadMs: number; beforeToastNodes: number; afterToastNodes?: number;
  afterSaveToastNodes?: number; toasterNodes?: number; closedAt?: number;
};
export type ProbeApi = {
  prepare: (id: string, input: 'dom' | 'trusted', endpoint: string) => void;
  wait: () => Promise<ProbeSave>;
  closeWindow: (end: number) => ProbeSave;
  snapshot: () => ProbeSave;
};

export function installSaveProbe() {
  let current: ProbeSave;
  let inputMethod: 'dom' | 'trusted';
  let existing: Map<HTMLElement, string>;
  let expectedCta: string;
  const feedback = (window as unknown as { __cs13Feedback: SaveFeedbackProbe }).__cs13Feedback;
  let completion: Promise<ProbeSave>;
  let resolveCompletion: (result: ProbeSave) => void;
  let rejectCompletion: (error: Error) => void;
  const toastPrefix = 'Đã lưu thiết lập creative';
  const snapshot = () => {
    const nodes = Array.from(document.querySelectorAll('[data-sonner-toast]'));
    return { ...current, afterToastNodes: nodes.length,
      afterSaveToastNodes: nodes.filter(node => node.textContent?.startsWith(toastPrefix)).length,
      toasterNodes: document.querySelectorAll('[data-sonner-toaster]').length };
  };
  const button = () => document.querySelector<HTMLButtonElement>('[data-testid="setup-save-draft"]');
  document.addEventListener('click', event => {
    if (!current || !(event.target instanceof Element) || !event.target.closest('[data-testid="setup-save-draft"]')) return;
    current.inputStamp = event.timeStamp;
    current.capturedAt = performance.now();
    current.trusted = event.isTrusted;
    if (inputMethod === 'trusted') {
      current.start = current.capturedAt;
      performance.mark(`${current.id}-T0`, { startTime: current.start });
    }
  }, true);
  function checkVisibleSaveToast() {
    if (current.end !== null) return;
    const readStart = performance.now();
    // Same layout-sensitive visible-toast endpoint as the Stage4.1 benchmark.
    const toast = feedback.visible(existing, expectedCta);
    current.probeReadMs += performance.now() - readStart;
    current.probeCalls++;
    if (toast) {
      current.end = performance.now();
      performance.mark(`${current.id}-T1`, { startTime: current.end });
      resolveCompletion(snapshot());
    } else if (performance.now() - current.preparedAt > 15000) {
      rejectCompletion(Error('No fresh visible Save confirmation'));
    } else requestAnimationFrame(checkVisibleSaveToast);
  }
  const api: ProbeApi = {
    prepare(id, input, endpoint) {
      const saveButton = button();
      if (!saveButton || saveButton.disabled) throw Error('Save unavailable');
      inputMethod = input;
      existing = feedback.capture();
      expectedCta = document.querySelector<HTMLInputElement>('[data-testid="setup-cta-input"]')!.value;
      current = { id, start: -1, end: null, preparedAt: performance.now(), inputStamp: null,
        capturedAt: null, trusted: null, probeCalls: 0, probeReadMs: 0, beforeToastNodes: existing.size };
      if (endpoint === 'visible-toast') {
        completion = new Promise((resolve, reject) => { resolveCompletion = resolve; rejectCompletion = reject; });
        requestAnimationFrame(checkVisibleSaveToast);
      }
      if (input === 'dom') {
        current.start = performance.now();
        performance.mark(`${id}-T0`, { startTime: current.start });
        saveButton.click();
      }
    },
    wait: () => completion,
    closeWindow(end) {
      current.end = end;
      current.closedAt = performance.now();
      performance.mark(`${current.id}-T1`, { startTime: end });
      return snapshot();
    },
    snapshot,
  };
  (window as unknown as { __cs13Probe: ProbeApi }).__cs13Probe = api;
}

export function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (fraction: number) => sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
  return { count: sorted.length, mean: sorted.length ? sorted.reduce((sum, value) => sum + value, 0) / sorted.length : null,
    p50: quantile(.5), p95: quantile(.95), p99: quantile(.99), max: quantile(1) };
}

export function compareDistributions(baseline: ReturnType<typeof distribution>, experimental: ReturnType<typeof distribution>) {
  return { medianDeltaMs: baseline.p50 !== null && experimental.p50 !== null ? experimental.p50 - baseline.p50 : null,
    p95DeltaMs: baseline.p95 !== null && experimental.p95 !== null ? experimental.p95 - baseline.p95 : null };
}

export function affectedSaveCount(samples: { longTaskCount: number | null }[]): number | null {
  const available = samples.filter(sample => sample.longTaskCount !== null);
  return available.length ? available.filter(sample => sample.longTaskCount! > 0).length : null;
}

export function sampleResponsiveness(profile: PageProfile | null, save: SaveWindow) {
  if (!profile) return { longTaskCount: null, longTaskOverlapMs: null, maxFrameGapMs: null, gapsAbove50: null };
  const tasks = profile.longTasks.filter(task => overlap(task, save) > 0);
  const gaps = profile.frames.slice(1).map((end, index) => ({ start: profile.frames[index], end }))
    .filter(gap => overlap(gap, save) > 0).map(gap => gap.end - gap.start);
  return { longTaskCount: tasks.length, longTaskOverlapMs: tasks.reduce((sum, task) => sum + overlap(task, save), 0),
    maxFrameGapMs: Math.max(0, ...gaps), gapsAbove50: gaps.filter(gap => gap > 50).length };
}

export function tracePerSave(trace: TraceCapture, saves: SaveWindow[]) {
  const first = saves.find(save => trace.events.some(event => event.name === `${save.id}-T0`));
  const marker = first && trace.events.find(event => event.name === `${first.id}-T0`);
  if (!marker || !first) return [];
  const offset = marker.ts / 1000 - first.start;
  const groups: Record<string, string[]> = {
    scripting: ['FunctionCall', 'EvaluateScript', 'EventDispatch', 'V8.Execute'],
    style: ['UpdateLayoutTree', 'RecalculateStyles'], layout: ['Layout'],
    paint: ['Paint', 'PrePaint'], mainTasks: ['RunTask'],
  };
  const events = trace.events.filter(event => event.pid === marker.pid && event.tid === marker.tid && event.ph === 'X')
    .map(event => ({ ...event, start: event.ts / 1000 - offset, end: (event.ts + (event.dur ?? 0)) / 1000 - offset }));
  return saves.filter(save => trace.events.some(event => event.name === `${save.id}-T0`)).map(save => ({ id: save.id,
    groups: Object.fromEntries(Object.entries(groups).map(([group, names]) => [group,
      unionDuration(events.filter(event => names.includes(event.name) && overlap(event, save) > 0)
        .map(event => ({ start: Math.max(save.start, event.start), end: Math.min(save.end, event.end) }))),
    ])),
    largestTaskMs: Math.max(0, ...events.filter(event => event.name === 'RunTask' && overlap(event, save) > 0).map(event => (event.dur ?? 0) / 1000)),
  }));
}
