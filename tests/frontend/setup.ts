import '@testing-library/jest-dom/vitest';
import { beforeEach, vi } from 'vitest';

// Existing isolated frontend fixtures use the explicitly authorized dev transport.
// Auth-mode tests override this with Supabase or an unconfigured mode per case.
beforeEach(() => vi.stubEnv('VITE_AUTH_MODE', 'dev'));
