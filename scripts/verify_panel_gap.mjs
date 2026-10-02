import { chromium } from 'playwright';

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  await page.goto('http://localhost:5173/app/projects', { waitUntil: 'networkidle' });
  
  // Measure distance between sidebar right edge and content panel left edge
  const measurements = await page.evaluate(() => {
    const sidebar = document.querySelector('aside');
    const content = document.querySelector('aside').parentElement.nextElementSibling.nextElementSibling; // div for Panel 2
    
    const sidebarRect = sidebar.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    
    return {
      sidebarRight: sidebarRect.right,
      contentLeft: contentRect.left,
      gap: contentRect.left - sidebarRect.right,
      sidebarWidth: sidebarRect.width,
    };
  });
  
  console.log('Measurements:', measurements);
  await page.screenshot({ path: 'panel_gap_verified_5px.png' });
  await browser.close();
}

run().catch(console.error);
