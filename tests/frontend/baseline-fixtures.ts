import type { components } from '../../contracts/generated/public';
import { facts, setup } from '../fixtures/creative-angle';

// Transport fixtures are PUBLIC DTOs only. No server, AI or database is started.
export const timestamp = '2026-10-01T00:00:00.000Z';
export const provenance: components['schemas']['Provenance'] = {
  provider: 'deterministic-local', modelVersion: '1', promptVersion: 'none',
  configurationVersion: '1', inputDigest: 'fixture', simulated: true, createdAt: timestamp,
};
export function productState(id = 'project-1', approved = true): components['schemas']['ProductProfileState'] {
  return {
    product: { id: `product-${id}`, projectId: id, name: `Product ${id}`, brand: 'Nuvia', category: 'Skincare',
      description: 'User supplied facts', benefits: ['Hydration'], ingredients: ['Ceramide NP'], claims: [],
      createdAt: timestamp, updatedAt: timestamp },
    profile: { id: `profile-${id}`, projectId: id, productId: `product-${id}`, version: 1,
      status: approved ? 'approved' : 'draft', facts: { ...facts, name: `Product ${id}` }, provenance },
  };
}
export function setupState(id = 'project-1', approved = true): components['schemas']['CreativeSetupState'] {
  const value: components['schemas']['CreativeSetup'] = {
    ...setup, id: `setup-${id}`, projectId: id, status: approved ? 'approved' : 'draft', tone: 'Luxury', cta: `CTA ${id}`,
  };
  return { projectId: id, setup: value, versions: [value], creativeAngleReady: approved };
}
export function angleState(id = 'project-1', ready = false): components['schemas']['CreativeAngleState'] {
  return { projectId: id, profile: productState(id).profile!, setup: setupState(id).setup!,
    candidates: [], history: [], contextCurrent: true, controlScriptReady: ready };
}
export function jobState(state: components['schemas']['JobState'], id = 'project-1'): components['schemas']['Job'] {
  return { id: `job-${id}`, projectId: id, state, attempt: 1, createdAt: timestamp, updatedAt: timestamp,
    ...(state.startsWith('FAILED') ? { error: { code: 'INTERNAL_ERROR', message: 'Fixture failure', details: {},
      requestId: 'baseline-request', retryable: state === 'FAILED_RETRYABLE' } } : {}) };
}
export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export type RequestRecord = { path: string; method: string; body: unknown; headers: Headers; signal?: AbortSignal | null };
export function requestRecord(url: RequestInfo | URL, init?: RequestInit): RequestRecord {
  return { path: new URL(String(url), 'http://localhost').pathname, method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: new Headers(init?.headers), signal: init?.signal };
}
