import { chromium } from 'playwright';

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  await page.goto('http://localhost:5173/app/projects', { waitUntil: 'networkidle' });
  
  // Test current gap
  await page.screenshot({ path: 'gap_current_10px.png' });
  
  // Test gap-1.5 (6px)
  await page.evaluate(() => {
    const container = document.querySelector('.bg-canvas');
    if (container) {
      container.className = container.className.replace(/gap-2\s+sm:gap-2\.5/, 'gap-1.5');
      container.className = container.className.replace(/p-2\s+sm:p-2\.5/, 'p-1.5');
    }
  });
  await page.screenshot({ path: 'gap_6px.png' });
  
  // Test gap-[5px] / p-[5px]
  await page.evaluate(() => {
    const container = document.querySelector('.bg-canvas');
    if (container) {
      container.style.gap = '5px';
      container.style.padding = '5px';
    }
  });
  await page.screenshot({ path: 'gap_5px.png' });

  // Test gap-1 (4px)
  await page.evaluate(() => {
    const container = document.querySelector('.bg-canvas');
    if (container) {
      container.style.gap = '4px';
      container.style.padding = '6px';
    }
  });
  await page.screenshot({ path: 'gap_4px.png' });
  
  await browser.close();
  console.log('Screenshots captured: gap_current_10px.png, gap_6px.png, gap_5px.png, gap_4px.png');
}

run().catch(console.error);
