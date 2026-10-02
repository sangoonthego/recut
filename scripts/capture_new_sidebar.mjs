import { chromium } from '@playwright/test';
import path from 'path';

async function capture() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:5173/app/projects', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // 1. Expanded sidebar view
  await page.screenshot({ path: path.join(outDir, 'recut_magnific_sidebar_expanded.png') });
  console.log('Saved recut_magnific_sidebar_expanded.png');

  // 2. Collapse the sidebar
  const collapseBtn = page.locator('button[aria-label*="Thu gọn"]').locator('visible=true');
  if (await collapseBtn.count() > 0) {
    await collapseBtn.first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'recut_magnific_sidebar_collapsed.png') });
    console.log('Saved recut_magnific_sidebar_collapsed.png');
  }

  await browser.close();
  console.log('Capture completed successfully!');
}

capture().catch(console.error);
