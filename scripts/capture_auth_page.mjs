import { chromium } from '@playwright/test';
import path from 'path';

async function captureAuthPage() {
  const browser = await chromium.launch({
    headless: true,
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();
  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  console.log('Navigating to http://localhost:5173/auth (Light mode) ...');
  await page.goto('http://localhost:5173/auth', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2000);

  // Capture light mode
  await page.screenshot({ path: path.join(outDir, 'recut_auth_light.png'), fullPage: false });
  console.log('Saved recut_auth_light.png');

  // Toggle theme to dark mode
  const themeBtn = page.locator('button[aria-label="Toggle theme"]');
  if (await themeBtn.isVisible()) {
    await themeBtn.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(outDir, 'recut_auth_dark.png'), fullPage: false });
    console.log('Saved recut_auth_dark.png');
  }

  // Click on "Spaces" tab
  const spacesTab = page.locator('button[aria-label="Spaces"]');
  if (await spacesTab.isVisible()) {
    await spacesTab.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(outDir, 'recut_auth_spaces_tab.png'), fullPage: false });
    console.log('Saved recut_auth_spaces_tab.png');
  }

  await browser.close();
}

captureAuthPage().catch(console.error);
