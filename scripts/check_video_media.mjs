import { chromium } from '@playwright/test';

async function checkVideo() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages().find(p => p.url().includes('magnific.com'));
  if (!page) return;

  await page.locator('button[aria-label="Video"]').click();
  await page.waitForTimeout(1000);

  const media = await page.evaluate(() => {
    const v = document.querySelector('.relative.hidden.h-full video');
    const i = document.querySelector('.relative.hidden.h-full img');
    return {
      videoSrc: v ? (v.src || v.querySelector('source')?.src) : null,
      imgSrc: i ? i.src : null,
    };
  });

  console.log('Video tab media:', media);
}

checkVideo().catch(console.error);
