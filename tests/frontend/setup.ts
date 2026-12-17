/// <reference types="gsap" />
import '@testing-library/jest-dom/vitest';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { afterAll, beforeEach, vi } from 'vitest';

// Existing isolated frontend fixtures use the explicitly authorized dev transport.
// Auth-mode tests override this with Supabase or an unconfigured mode per case.
beforeEach(() => vi.stubEnv('VITE_AUTH_MODE', 'dev'));

// Stop GSAP's global polling before Vitest tears down this file's window.
afterAll(() => {
  if (ScrollTrigger.isTouch !== undefined) ScrollTrigger.disable(true, true);
});
