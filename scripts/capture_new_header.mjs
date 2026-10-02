import { chromium } from '@playwright/test';
import path from 'path';

async function capture() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  console.log('Navigating to http://localhost:5173/app ...');
  await page.goto('http://localhost:5173/app', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // 1. Light mode full page
  await page.screenshot({ path: path.join(outDir, 'recut_magnific_header_light.png') });

  // 2. Hover over "Xem giá"
  const xemGiaBtn = page.locator('text=Xem giá');
  if (await xemGiaBtn.count() > 0) {
    await xemGiaBtn.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'recut_header_hover_xem_gia.png') });
  }

  // 3. Hover over "+ Mời"
  const inviteBtn = page.locator('button:has-text("Mời")');
  if (await inviteBtn.count() > 0) {
    await inviteBtn.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'recut_header_hover_invite.png') });
  }

  // 4. Switch to dark mode
  const themeToggle = page.locator('button[aria-label*="chế độ"]').first();
  if (await themeToggle.count() > 0) {
    await themeToggle.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(outDir, 'recut_magnific_header_dark.png') });
  }

  await browser.close();
  console.log('All screenshots captured successfully!');
}

capture().catch(console.error);
