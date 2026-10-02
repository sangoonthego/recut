import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function audit() {
  console.log('Launching browser...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'vi-VN',
  });
  const page = await context.newPage();

  console.log('Navigating to https://www.magnific.com/vn/app/explore ...');
  try {
    await page.goto('https://www.magnific.com/vn/app/explore', {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
  } catch (err) {
    console.log('Networkidle timeout or error, waiting 5s for DOM load...', err.message);
    await page.waitForTimeout(5000);
  }

  // Ensure DOM is ready
  await page.waitForTimeout(3000);

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  console.log('Taking full page screenshot...');
  await page.screenshot({ path: path.join(outDir, 'magnific_explore_desktop.png'), fullPage: false });

  // Evaluate DOM structure and styles
  const auditData = await page.evaluate(() => {
    function getRgb(colorStr) {
      return colorStr;
    }

    const bodyStyle = window.getComputedStyle(document.body);
    const htmlStyle = window.getComputedStyle(document.documentElement);

    // Look for panels: main layout containers
    // Find elements that look like sidebars and main content
    const allDivs = Array.from(document.querySelectorAll('div, aside, nav, main, section'));
    
    // Find left panel: contains "Magnific" or logo or navigation
    // Let's inspect the top-level layout tree
    const rootEl = document.getElementById('__next') || document.getElementById('root') || document.body.firstElementChild;

    // Gather background colors
    const bodyBg = bodyStyle.backgroundColor;
    const htmlBg = htmlStyle.backgroundColor;

    // Find panels by looking for distinct background / borders / position
    const candidates = [];
    for (const el of allDivs) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      // Panel candidate: large height (> 500px), visible, rounded corners or border
      if (rect.height > 500 && rect.width > 50 && style.display !== 'none' && style.visibility !== 'hidden') {
        candidates.push({
          tag: el.tagName.toLowerCase(),
          id: el.id,
          className: el.className,
          rect: {
            top: rect.top,
            left: rect.left,
            bottom: rect.bottom,
            right: rect.right,
            width: rect.width,
            height: rect.height,
          },
          borderRadius: style.borderRadius,
          border: `${style.borderWidth} ${style.borderStyle} ${style.borderColor}`,
          backgroundColor: style.backgroundColor,
          boxShadow: style.boxShadow,
          overflow: style.overflow,
          position: style.position,
        });
      }
    }

    // Identify the outer container wrapping the panels
    // Usually has display flex, or grid
    let outerContainer = null;
    for (const el of allDivs) {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if ((style.display === 'flex' || style.display === 'grid') && rect.width > 1000 && rect.height > 600) {
        outerContainer = {
          tag: el.tagName.toLowerCase(),
          className: el.className,
          display: style.display,
          gap: style.gap,
          padding: `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`,
          margin: `${style.marginTop} ${style.marginRight} ${style.marginBottom} ${style.marginLeft}`,
          backgroundColor: style.backgroundColor,
          rect: {
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
          },
        };
        break;
      }
    }

    // Find the right panel's header
    // Look for header elements or top elements inside the right panel
    const headers = Array.from(document.querySelectorAll('header, [role="banner"], div')).filter(el => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return rect.top >= 0 && rect.top < 100 && rect.left > 150 && rect.width > 600 && rect.height > 30 && rect.height < 150;
    }).map(el => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        className: el.className,
        rect: {
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        height: style.height,
        padding: `${style.paddingTop} ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`,
        backgroundColor: style.backgroundColor,
        borderBottom: `${style.borderBottomWidth} ${style.borderBottomStyle} ${style.borderBottomColor}`,
        boxShadow: style.boxShadow,
        text: el.innerText.slice(0, 200),
      };
    });

    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      bodyBg,
      htmlBg,
      outerContainer,
      panelCandidates: candidates.slice(0, 15),
      headers: headers.slice(0, 10),
    };
  });

  console.log('Audit Data Summary:', JSON.stringify(auditData, null, 2));

  // Write audit json
  fs.writeFileSync(path.join(outDir, 'magnific_audit.json'), JSON.stringify(auditData, null, 2));

  await browser.close();
}

audit().catch(console.error);
