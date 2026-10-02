import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function fetchExplore() {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ],
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'vi-VN',
  });

  const page = await context.newPage();

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  console.log('Navigating to https://www.magnific.com/vn/app/explore ...');
  await page.goto('https://www.magnific.com/vn/app/explore', {
    waitUntil: 'networkidle',
    timeout: 60000,
  });

  console.log('Waiting for elements inside #app ...');
  try {
    await page.waitForSelector('#app > *', { timeout: 15000 });
  } catch (e) {
    console.log('Timeout waiting for #app > *:', e.message);
  }

  await page.waitForTimeout(5000);

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';
  await page.screenshot({ path: path.join(outDir, 'magnific_hydrated_explore.png'), fullPage: false });

  // Detailed DOM inspection
  const inspection = await page.evaluate(() => {
    const bodyStyle = window.getComputedStyle(document.body);
    const htmlStyle = window.getComputedStyle(document.documentElement);

    // Recursively find elements with background colors or borders
    const elements = Array.from(document.querySelectorAll('*')).map(el => {
      const s = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        id: el.id,
        className: typeof el.className === 'string' ? el.className.slice(0, 100) : '',
        rect: { top: r.top, left: r.left, width: r.width, height: r.height, right: r.right, bottom: r.bottom },
        bg: s.backgroundColor,
        borderRadius: s.borderRadius,
        border: `${s.borderWidth} ${s.borderColor}`,
        boxShadow: s.boxShadow,
        display: s.display,
        gap: s.gap,
        padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`,
        margin: `${s.marginTop} ${s.marginRight} ${s.marginBottom} ${s.marginLeft}`,
      };
    }).filter(item => item.rect.width > 20 && item.rect.height > 20);

    return {
      bodyBg: bodyStyle.backgroundColor,
      htmlBg: htmlStyle.backgroundColor,
      count: elements.length,
      significantElements: elements.filter(e => e.rect.height > 200 && e.rect.width > 50).slice(0, 20),
      headerElements: elements.filter(e => e.rect.top >= 0 && e.rect.top < 80 && e.rect.height >= 30 && e.rect.height < 100 && e.rect.width > 400).slice(0, 10),
    };
  });

  console.log('Inspection Result:', JSON.stringify(inspection, null, 2));
  fs.writeFileSync(path.join(outDir, 'magnific_live_inspection.json'), JSON.stringify(inspection, null, 2));

  await browser.close();
}

fetchExplore().catch(console.error);
