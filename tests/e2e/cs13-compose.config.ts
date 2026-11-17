import { defineConfig } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const evidence = process.env.RECUT_CS13_EVIDENCE_DIR;
const input = process.env.RECUT_CS13_CONFIG;
if (!evidence || !input || !path.isAbsolute(evidence) || !path.isAbsolute(input)) throw Error('Set absolute external CS13 evidence/config paths');
const repoRoot = path.resolve(fileURLToPath(new URL('../..', import.meta.url))).toLowerCase();
const evidenceRoot = path.resolve(evidence).toLowerCase();
if (evidenceRoot === repoRoot || evidenceRoot.startsWith(repoRoot + path.sep)) throw Error('Evidence must be outside repository');
const config = JSON.parse(readFileSync(input, 'utf8'));
const featureSuite = process.env.RECUT_CREATIVE_SETUP_SUITE === '1';
const origin = featureSuite ? 'http://127.0.0.1:4313' : 'http://127.0.0.1:4193';
const feature = process.env.RECUT_FEATURE;
const benchmark = featureSuite && feature !== 'CV' && existsSync(path.join(evidence, 'benchmark-plan.json'));
const apiTest = feature === 'PI' || feature === 'CA'
  ? new RegExp(feature + ' API performance uses real owned public operations')
  : /CS-13 cs13-api Excel-driven k6 Save workload/;
export default defineConfig({
  testDir: '.', testMatch: featureSuite ? ['creative-setup-suite.spec.ts', 'cs13-compose.spec.ts']
    : process.env.RECUT_CS13_EXPERIMENT ? 'cs13-experiments.spec.ts' : 'cs13-compose.spec.ts',
  workers: 1, timeout: 240000,
  ...(benchmark ? { projects: [
    { name: 'functional', grepInvert: apiTest },
    { name: 'api-benchmark', grep: apiTest, dependencies: ['functional'] },
  ] } : {}),
  expect: { timeout: 15000 }, outputDir: path.join(evidence, 'browser-artifacts'),
  reporter: [['list'], ['json', { outputFile: path.join(evidence, 'playwright.json') }]],
  globalTeardown: './cs13-compose-teardown.ts',
  use: { baseURL: origin, channel: 'chrome', headless: true,
    viewport: { width: config.width, height: config.height }, colorScheme: 'light',
    screenshot: 'only-on-failure', trace: 'retain-on-failure', reducedMotion: 'reduce' },
  webServer: { command: 'node --import tsx tests/e2e/cs13-compose-server.ts',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: origin + '/__cs13/identity', reuseExistingServer: false, timeout: 180000 },
});
