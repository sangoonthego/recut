import { chromium } from '@playwright/test';
import path from 'path';

async function capture() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  console.log('Navigating to http://localhost:5173/app/projects ...');
  await page.goto('http://localhost:5173/app/projects', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // 1. Initial desktop view
  await page.screenshot({ path: path.join(outDir, 'projects_desktop_view.png') });
  console.log('Saved projects_desktop_view.png');

  // 2. Scroll down a bit to see all project cards
  await page.evaluate(() => window.scrollBy(0, 300));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outDir, 'projects_grid_scroll.png') });
  console.log('Saved projects_grid_scroll.png');

  // 3. Hover over the first project grid card
  const firstCard = await page.$('#library-heading ~ div div[role="button"], div[role="button"]');
  if (firstCard) {
    await firstCard.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'projects_card_hover.png') });
    console.log('Saved projects_card_hover.png');
  }

  // 4. Switch to List view
  const listBtn = await page.$('button[aria-label="Xem dạng danh sách"]');
  if (listBtn) {
    await listBtn.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'projects_list_view.png') });
    console.log('Saved projects_list_view.png');
  }

  await browser.close();
  console.log('Done!');
}

capture().catch(console.error);
