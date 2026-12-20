/// <reference types="vite/client" />

export type DesignGenerationRuntimeMode = 'mock' | 'backend';

const LIVE_SESSION_STORAGE_KEY = 'recut-design-generation-live-ids-v1';

let testModeOverride: DesignGenerationRuntimeMode | null = null;

/** Test-only helper to toggle backend vs mock integration mode deterministically. */
export function setDesignGenerationModeOverrideForTest(
  mode: DesignGenerationRuntimeMode | null,
): void {
  testModeOverride = mode;
}

/**
 * Resolves explicit frontend Design Generation mode:
 * - `VITE_RECUT_DESIGN_GENERATION_MODE=backend` enables real Fastify API requests (no silent mock fallback).
 * - Unset or `mock` preserves the existing offline demo/mock studio.
 */
export function getDesignGenerationMode(): DesignGenerationRuntimeMode {
  if (testModeOverride) return testModeOverride;
  const raw = (import.meta.env.VITE_RECUT_DESIGN_GENERATION_MODE ?? '').trim().toLowerCase();
  return raw === 'backend' ? 'backend' : 'mock';
}

export function isCampaignWorkspaceEnabled(): boolean {
  return isDesignBackendMode() && import.meta.env.VITE_RECUT_DESIGN_WORKSPACE_ENABLED === 'true';
}

export function isDesignBackendMode(): boolean {
  return getDesignGenerationMode() === 'backend';
}

/**
 * Non-secret server identifiers persisted for browser refresh recovery.
 * Never persists binary image data, blob object URLs, or credentials.
 */
export interface PersistedLiveDesignIds {
  readonly projectId: string | null;
  readonly campaignId: string | null;
  readonly activeJobId: string | null;
  readonly activeGenerationId: string | null;
}

const EMPTY_LIVE_IDS: PersistedLiveDesignIds = Object.freeze({
  projectId: null,
  campaignId: null,
  activeJobId: null,
  activeGenerationId: null,
});

export function isSafeServerId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}

export function readPersistedLiveDesignIds(subject = 'dev-local'): PersistedLiveDesignIds {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
      return EMPTY_LIVE_IDS;
    }
    const raw = window.localStorage.getItem(`${LIVE_SESSION_STORAGE_KEY}:${subject}`);
    if (!raw) return EMPTY_LIVE_IDS;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.freeze({
      projectId: isSafeServerId(parsed.projectId) ? parsed.projectId : null,
      campaignId: isSafeServerId(parsed.campaignId) ? parsed.campaignId : null,
      activeJobId: isSafeServerId(parsed.activeJobId) ? parsed.activeJobId : null,
      activeGenerationId: isSafeServerId(parsed.activeGenerationId) ? parsed.activeGenerationId : null,
    });
  } catch {
    return EMPTY_LIVE_IDS;
  }
}

export function writePersistedLiveDesignIds(ids: PersistedLiveDesignIds, subject = 'dev-local'): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.setItem !== 'function') return;
    window.localStorage.setItem(`${LIVE_SESSION_STORAGE_KEY}:${subject}`, JSON.stringify(ids));
  } catch {
    // Ignore restricted storage environments.
  }
}

export function clearPersistedLiveDesignIds(subject = 'dev-local'): void {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.removeItem !== 'function') return;
    window.localStorage.removeItem(`${LIVE_SESSION_STORAGE_KEY}:${subject}`);
  } catch {
    // Ignore restricted storage environments.
  }
}
