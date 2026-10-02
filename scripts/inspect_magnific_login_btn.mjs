import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function inspectMagnificHome() {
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
    locale: 'en-US',
  });

  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  });

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  console.log('Navigating to https://www.magnific.com/ ...');
  await page.goto('https://www.magnific.com/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(3000);

  await page.screenshot({ path: path.join(outDir, 'magnific_home_full.png'), fullPage: false });

  // Get all interactive elements in header or top 200px
  const topElements = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('header *, nav *, [class*="header"] *, [class*="nav"] *'))
      .map(el => ({
        tag: el.tagName,
        text: el.innerText ? el.innerText.trim() : '',
        href: el.getAttribute('href'),
        className: el.className
      }))
      .filter(item => item.text.length > 0 && item.text.length < 50);
  });

  console.log('Top/Nav elements:', JSON.stringify(topElements.slice(0, 30), null, 2));

  // Also check all links on page
  const allLinks = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a, button'))
      .map(a => ({
        text: a.innerText.trim(),
        href: a.getAttribute('href'),
        role: a.getAttribute('role'),
        type: a.getAttribute('type')
      }))
      .filter(a => a.text.length > 0 && a.text.length < 40);
  });

  console.log('All links count:', allLinks.length);
  console.log('Sample links:', JSON.stringify(allLinks.slice(0, 25), null, 2));

  await browser.close();
}

inspectMagnificHome().catch(console.error);
