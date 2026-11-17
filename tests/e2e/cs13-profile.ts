import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CDPSession, Page } from '@playwright/test';

export type Interval = { start: number; end: number };
export type SaveWindow = Interval & {
  id: string; scenario: string; phase: 'warmup' | 'measured';
  apiStart: number; apiEnd: number; result: string;
};
export type TimedEntry = Interval & { duration: number; name: string; type: string };
export type PageProfile = {
  timeOrigin: number; started: number; ended: number;
  supported: string[]; frames: number[]; longTasks: TimedEntry[];
  events: (TimedEntry & { processingStart: number; processingEnd: number; interactionId: number })[];
  visibility: { time: number; state: string }[];
  feedback: { saveId: string; time: number; disabled: boolean; label: string }[];
};

export function overlap(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

export function correlate(interval: Interval, saves: SaveWindow[]) {
  const matching = saves.filter(save => overlap(interval, save) > 0);
  return {
    ids: matching.map(save => save.id),
    phase: matching.length ? [...new Set(matching.map(save => save.phase))].join('|') : 'idle',
    overlapMs: matching.reduce((sum, save) => sum + overlap(interval, save), 0),
  };
}

export function unionDuration(intervals: Interval[]): number {
  const sorted = intervals.filter(x => x.end > x.start).sort((a, b) => a.start - b.start);
  let total = 0, end = -Infinity;
  for (const interval of sorted) {
    total += Math.max(0, interval.end - Math.max(end, interval.start));
    end = Math.max(end, interval.end);
  }
  return total;
}

// Serialized into the page by Playwright. All timestamps use this page's time origin.
export function installPageProfile() {
  const profile: PageProfile = {
    timeOrigin: performance.timeOrigin, started: performance.now(), ended: 0,
    supported: [...PerformanceObserver.supportedEntryTypes], frames: [], longTasks: [], events: [],
    visibility: [{ time: performance.now(), state: document.visibilityState }], feedback: [],
  };
  const observers: PerformanceObserver[] = [];
  const consume = (entries: PerformanceEntry[]) => {
    for (const entry of entries) {
      const base = { start: entry.startTime, end: entry.startTime + entry.duration,
        duration: entry.duration, name: entry.name, type: entry.entryType };
      if (entry.entryType === 'longtask') profile.longTasks.push(base);
      if (entry.entryType === 'event') {
        const event = entry as PerformanceEntry & {
          processingStart: number; processingEnd: number; interactionId: number;
        };
        profile.events.push({ ...base, processingStart: event.processingStart,
          processingEnd: event.processingEnd, interactionId: event.interactionId });
      }
    }
  };
  for (const type of ['longtask', 'event']) {
    if (!profile.supported.includes(type)) continue;
    const observer = new PerformanceObserver(list => consume(list.getEntries()));
    observer.observe({ type, ...(type === 'event' ? { durationThreshold: 16 } : {}) });
    observers.push(observer);
  }
  let frameId = 0;
  const frame = (time: number) => { profile.frames.push(time); frameId = requestAnimationFrame(frame); };
  frameId = requestAnimationFrame(frame);
  const visibility = () => profile.visibility.push({ time: performance.now(), state: document.visibilityState });
  document.addEventListener('visibilitychange', visibility);
  (window as unknown as { cs13ProfileFeedback: PageProfile['feedback'] }).cs13ProfileFeedback = profile.feedback;
  (window as unknown as { cs13FinishProfile: () => PageProfile }).cs13FinishProfile = () => {
    for (const observer of observers) { consume(observer.takeRecords()); observer.disconnect(); }
    cancelAnimationFrame(frameId);
    document.removeEventListener('visibilitychange', visibility);
    profile.ended = performance.now();
    return profile;
  };
}

type TraceEvent = {
  name: string; ph: string; ts: number; dur?: number; pid: number; tid: number;
  cat?: string; args?: Record<string, unknown>;
};
export type TraceCapture = { events: TraceEvent[]; unavailable?: string };

export function sanitizeTraceEvent(event: TraceEvent): TraceEvent {
  const structuralNames = new Set(['thread_name', 'process_name', 'RunTask', 'TimerFire', 'TimerInstall',
    'TimerRemove', 'FireAnimationFrame', 'RequestAnimationFrame', 'CancelAnimationFrame', 'FunctionCall',
    'EvaluateScript', 'EventDispatch', 'V8.Execute', 'UpdateLayoutTree', 'RecalculateStyles', 'Layout',
    'Paint', 'PrePaint', 'Layerize', 'Commit', 'CompositeLayers', 'UpdateLayer', 'ParseHTML',
    'ScheduleStyleRecalculation', 'InvalidateLayout', 'HitTest', 'UpdateCounters', 'RasterTask']);
  const name = structuralNames.has(event.name) || /^CS13-save-\d+-T[01]$/.test(event.name)
    ? event.name : 'RedactedEvent';
  const data = event.args?.data as Record<string, unknown> | undefined;
  const source: Record<string, unknown> = {};
  for (const key of ['lineNumber', 'columnNumber']) {
    if (typeof data?.[key] === 'number') source[key] = data[key];
  }
  if (typeof data?.functionName === 'string' && /^[\w$]{0,80}$/.test(data.functionName))
    source.functionName = data.functionName;
  if (typeof data?.scriptId === 'string' && /^\d+$/.test(data.scriptId)) source.scriptId = data.scriptId;
  if (typeof data?.url === 'string') {
    try {
      const url = new URL(data.url);
      if (url.origin === 'http://127.0.0.1:4193' && /^\/assets\/[\w.-]+\.js$/.test(url.pathname))
        source.url = url.origin + url.pathname;
    } catch { /* Non-URL script names carry no required source location. */ }
  }
  const thread = event.args?.name;
  const args = event.ph === 'M' && typeof thread === 'string' && /^(CrRendererMain|CrBrowserMain|Compositor|VizCompositorThread)$/.test(thread)
    ? { name: thread } : { data: source };
  const cat = event.cat?.split(',').filter(category =>
    ['devtools.timeline', 'blink.user_timing', 'v8.execute', 'toplevel',
      'disabled-by-default-devtools.timeline'].includes(category)).join(',');
  return { name, ph: event.ph, ts: event.ts, dur: event.dur, pid: event.pid, tid: event.tid, cat, args };
}

export async function startTrace(page: Page): Promise<CDPSession | null> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Tracing.start', { transferMode: 'ReturnAsStream',
      traceConfig: { recordMode: 'recordContinuously', traceBufferSizeInKb: 16384,
        includedCategories: ['devtools.timeline', 'blink.user_timing', 'v8.execute',
          'disabled-by-default-devtools.timeline'] } });
    return session;
  } catch {
    await session.detach();
    return null;
  }
}

export async function stopTrace(session: CDPSession | null): Promise<TraceCapture> {
  if (!session) return { events: [], unavailable: 'CDP Tracing.start unavailable' };
  const completed = new Promise<{ stream?: string }>(resolve => session.once('Tracing.tracingComplete', resolve));
  await session.send('Tracing.end');
  const { stream } = await completed;
  if (!stream) { await session.detach(); return { events: [], unavailable: 'CDP returned no stream' }; }
  let raw = '';
  try {
    for (;;) {
      const chunk = await session.send('IO.read', { handle: stream, size: 1024 * 1024 });
      raw += chunk.base64Encoded ? Buffer.from(chunk.data, 'base64').toString('utf8') : chunk.data;
      if (chunk.eof) break;
    }
  } finally {
    await session.send('IO.close', { handle: stream });
    await session.detach();
  }
  const parsed = JSON.parse(raw) as { traceEvents: TraceEvent[] };
  const events = parsed.traceEvents.map(sanitizeTraceEvent);
  return { events };
}

export function analyzeTrace(trace: TraceCapture, saves: SaveWindow[]) {
  const anchor = saves.find(save => trace.events.some(event => event.name === `${save.id}-T0`));
  const marker = anchor && trace.events.find(event => event.name === `${anchor.id}-T0`);
  if (!marker || !anchor) return { available: false, reason: trace.unavailable ?? 'No aligned Save marker' };
  const offsetMs = marker.ts / 1000 - anchor.start;
  const main = trace.events.filter(event => event.pid === marker.pid && event.tid === marker.tid && event.ph === 'X');
  const groups: Record<string, string[]> = {
    scripting: ['FunctionCall', 'EvaluateScript', 'EventDispatch', 'V8.Execute'],
    style: ['UpdateLayoutTree', 'RecalculateStyles'], layout: ['Layout'],
    paint: ['Paint', 'PrePaint'], compositing: ['Layerize', 'Commit', 'CompositeLayers'],
  };
  const totals = Object.fromEntries(Object.entries(groups).map(([group, names]) => [group,
    unionDuration(main.filter(event => names.includes(event.name)).map(event => ({
      start: event.ts / 1000 - offsetMs, end: (event.ts + (event.dur ?? 0)) / 1000 - offsetMs,
    }))),
  ]));
  const expensive = main.filter(event => (event.dur ?? 0) >= 10000)
    .map(event => ({ name: event.name, start: event.ts / 1000 - offsetMs,
      end: (event.ts + (event.dur ?? 0)) / 1000 - offsetMs,
      duration: (event.dur ?? 0) / 1000, source: event.args?.data }))
    .map(event => ({ ...event, ...correlate(event, saves) })).sort((a, b) => b.duration - a.duration);
  const residuals = saves.flatMap(save => trace.events.filter(event => event.name === `${save.id}-T0`)
    .map(event => Math.abs(event.ts / 1000 - offsetMs - save.start)));
  return { available: true, offsetMs, alignedSaveMarkers: residuals.length,
    renderer: { pid: marker.pid, tid: marker.tid },
    maxMarkerResidualMs: Math.max(...residuals), totalsMs: totals, expensive };
}

function csv(columns: string[], rows: unknown[][]) {
  const cell = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return [columns.join(','), ...rows.map(row => row.map(cell).join(','))].join('\n') + '\n';
}

export function classifyResponsiveness(profile: PageProfile, completed: number, expected: number,
  significantSaveCount: number) {
  if (!profile.supported.includes('longtask') || profile.visibility.some(entry => entry.state !== 'visible') || completed !== expected)
    return 'INCONCLUSIVE';
  return significantSaveCount ? 'OBSERVED_JANK' : 'NO_OBSERVED_JANK_UNDER_TESTED_CONDITIONS';
}

export function exportProfile(directory: string, profile: PageProfile, saves: SaveWindow[],
  trace: TraceCapture, metadata: Record<string, unknown>, thresholds = [50, 100]) {
  const write = (name: string, value: string) => writeFileSync(path.join(directory, name), value, { flag: 'wx' });
  const gaps = profile.frames.slice(1).map((end, index) => ({
    start: profile.frames[index], end, duration: end - profile.frames[index],
  }));
  const measured = saves.filter(save => save.phase === 'measured');
  const taskRows = profile.longTasks.map((task, index) => ({ ...task, id: `LT-${index + 1}`, ...correlate(task, saves) }));
  const saveRows = saves.map(save => {
    const tasks = profile.longTasks.filter(task => overlap(task, save) > 0);
    const frames = gaps.filter(gap => overlap(gap, save) > 0);
    return { ...save, longTaskCount: tasks.length,
      longTaskOverlapMs: tasks.reduce((sum, task) => sum + overlap(task, save), 0),
      maxFrameGapMs: Math.max(0, ...frames.map(frame => frame.duration)),
      // Programmatic DOM Save clicks do not produce trusted Event Timing interaction entries.
      inputDelayMs: null };
  });
  const phases = ['warmup', 'measured', 'idle'].map(phase => {
    const tasks = taskRows.filter(task => task.phase.split('|').includes(phase));
    return { phase, count: tasks.length, durationMs: tasks.reduce((sum, task) => sum + task.duration, 0),
      maxDurationMs: Math.max(0, ...tasks.map(task => task.duration)),
      saveIds: [...new Set(tasks.flatMap(task => task.ids))] };
  });
  const classifiedGaps = gaps.map(gap => ({ ...gap, ...correlate(gap, saves) }));
  const significant = thresholds.map(threshold => ({ thresholdMs: threshold,
    gapCount: gaps.filter(gap => gap.duration > threshold).length,
    measuredSaveIds: measured.filter(save => gaps.some(gap => gap.duration > threshold && overlap(gap, save) > 0)).map(save => save.id) }));
  const measuredTasks = taskRows.filter(task => measured.some(save => overlap(task, save) > 0));
  const summary = {
    ...metadata, cs13Status: 'PENDING',
    clock: { domain: 'page performance.now milliseconds', timeOrigin: profile.timeOrigin,
      apiAlignment: 'request.timing.startTime (epoch ms) - page.timeOrigin + relative requestStart/responseEnd',
      t0: 'Immediately before DOM click dispatch', t1: 'First rAF-observed fresh visible matching success toast',
      overlap: 'max(0,min(a.end,b.end)-max(a.start,b.start))' },
    capture: { started: profile.started, ended: profile.ended, supported: profile.supported },
    samples: { warmup: saves.length - measured.length, measured: measured.length },
    longTasks: { total: taskRows.length, durationMs: taskRows.reduce((sum, task) => sum + task.duration, 0),
      maxDurationMs: Math.max(0, ...taskRows.map(task => task.duration)),
      measuredOverlappingTasks: measuredTasks.length,
      measuredSavesAffected: measured.filter(save => measuredTasks.some(task => overlap(task, save) > 0)).length,
      outsideSaveWindows: taskRows.filter(task => task.ids.length === 0).length, phases,
      beforeFirstSave: taskRows.filter(task => task.end <= (saves[0]?.start ?? 0)).length,
      afterLastSave: taskRows.filter(task => task.start >= (saves.at(-1)?.end ?? Infinity)).length },
    frames: { count: profile.frames.length, maxGapMs: Math.max(0, ...gaps.map(gap => gap.duration)),
      maxMeasuredSaveGapMs: Math.max(0, ...saveRows.filter(save => save.phase === 'measured').map(save => save.maxFrameGapMs)),
      diagnosticThresholdsOnly: significant, visibility: profile.visibility },
    input: { supported: profile.supported.includes('event'), entries: profile.events.length,
      saveInputDelay: 'UNAVAILABLE: preserved workload dispatches synthetic DOM clicks', inp: 'NOT_MEASURED',
      events: profile.events.map(event => ({ ...event, inputDelayMs: event.processingStart - event.start,
        processingMs: event.processingEnd - event.processingStart,
        presentationEstimateMs: Math.max(0, event.end - event.processingEnd) })) },
    feedback: measured.map(save => ({ saveId: save.id,
      framesDuringRequest: profile.feedback.filter(frame => frame.saveId === save.id && frame.time >= save.apiStart && frame.time <= save.apiEnd),
      totalFrames: profile.feedback.filter(frame => frame.saveId === save.id).length })),
    trace: analyzeTrace(trace, saves),
    classification: classifyResponsiveness(profile, measured.filter(save => save.result === 'PASS').length,
      Number(metadata.expectedMeasured), significant[0]?.measuredSaveIds.length ?? 0),
  };
  write('save-timeline.csv', csv(['save_id', 'scenario_id', 't0_ms', 'api_start_ms', 'api_end_ms', 't1_ms',
    'ui_duration_ms', 'long_task_count', 'long_task_overlap_ms', 'max_frame_gap_ms', 'input_delay_ms', 'save_result'],
  saveRows.map(save => [save.id, save.scenario, save.start, save.apiStart, save.apiEnd, save.end,
    save.end - save.start, save.longTaskCount, save.longTaskOverlapMs, save.maxFrameGapMs, save.inputDelayMs, save.result])));
  write('long-tasks.csv', csv(['task_id', 'start_ms', 'end_ms', 'duration_ms', 'phase', 'overlapping_save_ids', 'overlap_duration_ms'],
    taskRows.map(task => [task.id, task.start, task.end, task.duration, task.phase, task.ids.join('|'), task.overlapMs])));
  write('frame-gaps.csv', csv(['start_ms', 'end_ms', 'gap_ms', 'phase', 'overlapping_save_ids'],
    classifiedGaps.map(gap => [gap.start, gap.end, gap.duration, gap.phase, gap.ids.join('|')])));
  write('raw-page-profile.json', JSON.stringify({ profile, saves }, null, 2));
  write('chrome-trace.json', JSON.stringify({ traceEvents: trace.events, unavailable: trace.unavailable }));
  write('profiling-summary.json', JSON.stringify(summary, null, 2));
  return summary;
}
