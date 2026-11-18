import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installSaveFeedback, type SaveFeedbackProbe } from '../e2e/cs13-feedback';

let probe: SaveFeedbackProbe;
beforeEach(() => {
  document.body.replaceChildren();
  installSaveFeedback();
  probe = (window as unknown as { __cs13Feedback: SaveFeedbackProbe }).__cs13Feedback;
});
afterEach(() => document.body.replaceChildren());

function toast(cta?: string) {
  const node = document.createElement('div');
  node.setAttribute('data-sonner-toast', '');
  node.textContent = 'Đã lưu thiết lập creative (Phiên bản 1 - Bản nháp).';
  if (cta !== undefined) {
    const description = document.createElement('div');
    description.setAttribute('data-description', '');
    description.textContent = cta;
    node.append(description);
  }
  Object.defineProperty(node, 'innerText', { get: () => node.textContent });
  node.style.opacity = '1';
  vi.spyOn(node, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  document.body.append(node);
  return node;
}

it('accepts a new legacy success and rejects a stale unchanged success', () => {
  const previous = probe.capture();
  toast();
  expect(probe.visible(previous, 'CTA')).toBe(true);
  expect(probe.visible(probe.capture(), 'CTA')).toBe(false);
});

it('accepts a reused toast only after matching acknowledged content changes', () => {
  const node = toast('old');
  const previous = probe.capture();
  node.querySelector('[data-description]')!.textContent = 'new';
  expect(probe.visible(previous, 'new')).toBe(true);
  expect(probe.visible(previous, 'wrong')).toBe(false);
  expect(probe.visible(probe.capture(), 'new')).toBe(false);
});

it('rejects hidden, unrelated and wrong-payload notifications', () => {
  const previous = probe.capture();
  const node = toast('CTA');
  node.style.opacity = '0';
  expect(probe.visible(previous, 'CTA')).toBe(false);
  node.style.opacity = '1';
  vi.mocked(node.getClientRects).mockReturnValue([] as unknown as DOMRectList);
  expect(probe.visible(previous, 'CTA')).toBe(false);
  vi.mocked(node.getClientRects).mockReturnValue([{}] as unknown as DOMRectList);
  expect(probe.visible(previous, 'other')).toBe(false);
  node.firstChild!.textContent = 'Save failed';
  expect(probe.visible(previous, 'CTA')).toBe(false);
});
