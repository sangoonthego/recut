import { chromium } from '@playwright/test';
import path from 'path';

async function captureBeautyAuth() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  console.log('Navigating to http://localhost:5173/auth ...');
  await page.goto('http://localhost:5173/auth', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Capture DNA slide in light mode
  await page.screenshot({ path: path.join(outDir, 'recut_auth_dna_light.png'), fullPage: false });
  console.log('Saved recut_auth_dna_light.png');

  // Click Angles tab
  await page.locator('button[aria-label="Angles"]').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outDir, 'recut_auth_angles.png'), fullPage: false });
  console.log('Saved recut_auth_angles.png');

  // Click Variants (video) tab in dark mode
  await page.locator('button[aria-label="Toggle theme"]').click();
  await page.waitForTimeout(500);
  await page.locator('button[aria-label="Variants"]').click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, 'recut_auth_variants_dark.png'), fullPage: false });
  console.log('Saved recut_auth_variants_dark.png');

  await browser.close();
}

captureBeautyAuth().catch(console.error);
