/// <reference types="gsap" />
import '@testing-library/jest-dom/vitest';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { afterAll, beforeEach, vi } from 'vitest';

function createMemoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear() {
      entries.clear();
    },
    getItem(key: string) {
      return entries.has(key) ? (entries.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(entries.keys())[index] ?? null;
    },
    removeItem(key: string) {
      entries.delete(key);
    },
    setItem(key: string, value: string) {
      entries.set(String(key), String(value));
    },
  };
}

function ensureWebStorage(name: 'localStorage' | 'sessionStorage') {
  const existing = (globalThis as Record<string, unknown>)[name] as Partial<Storage> | undefined;
  if (existing && typeof existing.getItem === 'function' && typeof existing.clear === 'function') {
    return;
  }
  const storage = createMemoryStorage();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: storage,
  });
  if (typeof window !== 'undefined') {
    Object.defineProperty(window, name, {
      configurable: true,
      writable: true,
      value: storage,
    });
  }
}

// Node 25+/26 exposes an incomplete global localStorage stub when --localstorage-file is omitted,
// shadowing jsdom's Storage implementation. Install a standard Web Storage shim if methods are absent.
ensureWebStorage('localStorage');
ensureWebStorage('sessionStorage');

// Existing isolated frontend fixtures use the explicitly authorized dev transport.
// Auth-mode tests override this with Supabase or an unconfigured mode per case.
beforeEach(() => vi.stubEnv('VITE_AUTH_MODE', 'dev'));

// Stop GSAP's global polling before Vitest tears down this file's window.
afterAll(() => {
  if (ScrollTrigger.isTouch !== undefined) ScrollTrigger.disable(true, true);
});
