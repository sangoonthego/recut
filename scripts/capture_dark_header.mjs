import { chromium } from '@playwright/test';
import path from 'path';

async function capture() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  await page.goto('http://localhost:5173/app', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
  });
  await page.waitForTimeout(1000);

  const outDir = 'C:/Users/TUAN NGOC/.gemini/antigravity-ide/brain/9679f8dc-c7c7-4ebe-b350-e69085862c0a';
  await page.screenshot({ path: path.join(outDir, 'recut_magnific_header_dark.png') });

  await browser.close();
  console.log('Dark mode screenshot captured successfully!');
}

capture().catch(console.error);
