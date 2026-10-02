import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function auditLogin() {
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

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // Try direct login URLs
  const candidateUrls = [
    'https://www.magnific.com/login',
    'https://www.magnific.com/vn/login',
    'https://auth.magnific.ai',
    'https://magnific.ai/login',
    'https://www.magnific.com/vn',
  ];

  for (const url of candidateUrls) {
    try {
      console.log(`Checking ${url} ...`);
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      console.log(`Status for ${url}: ${response?.status()}, Final URL: ${page.url()}`);
      await page.waitForTimeout(3000);
      
      const title = await page.title();
      console.log(`Title: ${title}`);

      // Check if this looks like a login page
      const hasLoginElements = await page.evaluate(() => {
        const text = document.body.innerText.toLowerCase();
        const hasSignIn = text.includes('sign in') || text.includes('log in') || text.includes('đăng nhập') || text.includes('continue with google') || text.includes('tiếp tục với google');
        const inputs = Array.from(document.querySelectorAll('input')).map(i => ({ type: i.type, name: i.name, placeholder: i.placeholder }));
        const buttons = Array.from(document.querySelectorAll('button, a')).map(b => b.innerText.trim()).filter(Boolean).slice(0, 20);
        return { hasSignIn, inputs, buttons, url: window.location.href };
      });

      console.log(`Page details:`, JSON.stringify(hasLoginElements, null, 2));

      if (hasLoginElements.hasSignIn && hasLoginElements.inputs.length > 0) {
        console.log(`Found login page at ${page.url()}! Capturing screenshot...`);
        await page.screenshot({ path: path.join(outDir, 'magnific_login_found.png'), fullPage: true });
        break;
      }
    } catch (e) {
      console.log(`Error checking ${url}:`, e.message);
    }
  }

  // If not found yet, go to explore page and look for the login / account button in bottom toolbar or header
  console.log('Navigating to explore to find login link/modal...');
  await page.goto('https://www.magnific.com/vn/app/explore', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(4000);

  // Look for login / sign in buttons
  const authLinks = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a, button'))
      .map(el => ({
        tag: el.tagName,
        text: el.innerText.trim(),
        href: el.getAttribute('href'),
        aria: el.getAttribute('aria-label'),
        classes: el.className
      }))
      .filter(item => {
        const t = (item.text + ' ' + (item.aria || '') + ' ' + (item.href || '')).toLowerCase();
        return t.includes('login') || t.includes('sign') || t.includes('đăng nhập') || t.includes('auth') || t.includes('account');
      });
  });

  console.log('Auth links/buttons found on explore page:', JSON.stringify(authLinks, null, 2));

  await browser.close();
}

auditLogin().catch(console.error);
