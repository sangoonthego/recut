type TimedScene = { id: string; order: number; startSeconds: number; endSeconds: number };

const milliseconds = (seconds: number): number | undefined => {
  const value = seconds * 1000;
  const rounded = Math.round(value);
  return Number.isFinite(value) && value >= 0 && Number.isSafeInteger(rounded)
    && Math.abs(value - rounded) <= 0.000001 ? rounded : undefined;
};

/** Structural operations only run on a contiguous integer-millisecond timeline. */
export function validSceneTimeline<T extends TimedScene>(scenes: readonly T[]): boolean {
  let end = 0;
  const ids = new Set<string>();
  return scenes.length > 0 && scenes.length <= 20 && scenes.every((scene, index) => {
    const start = milliseconds(scene.startSeconds), nextEnd = milliseconds(scene.endSeconds);
    const valid = scene.order === index && !ids.has(scene.id) && start === end
      && nextEnd !== undefined && start !== undefined && nextEnd > start;
    ids.add(scene.id);
    if (nextEnd !== undefined) end = nextEnd;
    return valid;
  });
}

export function splitScene<T extends TimedScene>(scenes: readonly T[], index: number, id: string): T[] | undefined {
  const scene = scenes[index];
  if (!scene || scenes.length >= 20 || !validSceneTimeline(scenes) || !id || scenes.some(item => item.id === id)) return;
  const start = milliseconds(scene.startSeconds)!, end = milliseconds(scene.endSeconds)!;
  if (end - start < 2) return;
  const boundary = (start + Math.floor((end - start) / 2)) / 1000;
  const first = { ...scene, endSeconds: boundary };
  const second = { ...structuredClone(scene), id, startSeconds: boundary };
  return [...scenes.slice(0, index), first, second, ...scenes.slice(index + 1)]
    .map((item, order) => ({ ...item, order }));
}

export function removeScene<T extends TimedScene>(scenes: readonly T[], index: number): T[] | undefined {
  if (!scenes[index] || scenes.length <= 1 || !validSceneTimeline(scenes)) return;
  const removed = scenes[index];
  const next = scenes.filter((_, position) => position !== index).map(item => ({ ...item }));
  if (index > 0) next[index - 1].endSeconds = removed.endSeconds;
  else next[0].startSeconds = removed.startSeconds;
  return next.map((item, order) => ({ ...item, order }));
}

export function moveScene<T extends TimedScene>(scenes: readonly T[], index: number, offset: -1 | 1): T[] | undefined {
  const target = index + offset;
  if (!scenes[index] || target < 0 || target >= scenes.length || !validSceneTimeline(scenes)) return;
  const next = [...scenes];
  [next[index], next[target]] = [next[target], next[index]];
  let start = 0;
  return next.map((scene, order) => {
    const duration = milliseconds(scene.endSeconds)! - milliseconds(scene.startSeconds)!;
    const result = { ...scene, order, startSeconds: start / 1000, endSeconds: (start + duration) / 1000 };
    start += duration;
    return result;
  });
}
