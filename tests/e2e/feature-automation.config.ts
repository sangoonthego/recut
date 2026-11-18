import { defineConfig } from '@playwright/test';
import base from './cs13-compose.config';
import { angleTestPattern } from '../../scripts/testing/features/catalog';

const feature = process.env.RECUT_FEATURE;
if (!['PI', 'CA', 'CV'].includes(feature ?? '')) throw Error('Select PI, CA or CV');
const files = feature === 'PI' ? ['product-profile.spec.ts', 'feature-automation.spec.ts']
  : feature === 'CA' ? ['creative-angle.spec.ts', 'generation-guards.spec.ts', 'feature-automation.spec.ts']
    : ['feature-automation.spec.ts'];
// Reuse the exact production-composition Compose server, reporters and teardown.
export default defineConfig({ ...base, testMatch: [...files, 'acceptance-hardening.spec.ts'],
  grep: feature === 'CA' ? angleTestPattern : undefined });
