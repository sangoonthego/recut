import { chromium } from '@playwright/test';

async function extractTabs() {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const contexts = browser.contexts();
  let targetPage = null;
  for (const context of contexts) {
    for (const page of context.pages()) {
      if (page.url().includes('magnific.com')) {
        targetPage = page;
        break;
      }
    }
    if (targetPage) break;
  }

  if (!targetPage) {
    console.log('Target page not found');
    return;
  }

  const tabsInfo = [];
  const tabNames = ['Spaces', 'Image', 'Video', 'Audio', '3D'];

  for (const name of tabNames) {
    const btn = targetPage.locator(`button[aria-label="${name}"]`);
    if (await btn.isVisible()) {
      await btn.click();
      await targetPage.waitForTimeout(500);

      const slideData = await targetPage.evaluate(() => {
        const img = document.querySelector('.relative.hidden.h-full img')?.src;
        const h2 = document.querySelector('.relative.hidden.h-full h2')?.innerText;
        const p = document.querySelector('.relative.hidden.h-full p')?.innerText;
        return { img, h2, p };
      });

      tabsInfo.push({ tab: name, ...slideData });
    }
  }

  console.log('Tabs Info:', JSON.stringify(tabsInfo, null, 2));
}

extractTabs().catch(console.error);
