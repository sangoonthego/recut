import { chromium } from 'playwright';

async function run() {
  const browser = await chromium.launch();
  
  // 1. Desktop 1440x900
  const pageDesktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await pageDesktop.goto('http://localhost:5173/app/projects/demo/product', { waitUntil: 'networkidle' });
  await pageDesktop.screenshot({ path: 'catalogue_workflow_desktop.png' });
  console.log('Saved catalogue_workflow_desktop.png');

  // Also test Creative Settings step (step 2)
  await pageDesktop.goto('http://localhost:5173/app/projects/demo/creative-settings', { waitUntil: 'networkidle' });
  await pageDesktop.screenshot({ path: 'catalogue_workflow_step2.png' });
  console.log('Saved catalogue_workflow_step2.png');

  // Also test Dark mode
  await pageDesktop.evaluate(() => {
    document.documentElement.classList.add('dark');
  });
  await pageDesktop.screenshot({ path: 'catalogue_workflow_dark.png' });
  console.log('Saved catalogue_workflow_dark.png');

  await browser.close();
}

run().catch(console.error);
