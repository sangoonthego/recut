import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function auditProjects() {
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
    console.log('Timeout or error, waiting 5s for DOM load...', err.message);
    await page.waitForTimeout(5000);
  }

  await page.waitForTimeout(3000);
  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // Screenshot explore page
  await page.screenshot({ path: path.join(outDir, 'magnific_explore_cards.png'), fullPage: false });

  // Get navigation links and project/card structures
  const navAndCards = await page.evaluate(() => {
    // 1. Navigation items
    const links = Array.from(document.querySelectorAll('a, button')).map(el => ({
      text: el.innerText.trim(),
      href: el.getAttribute('href'),
      ariaLabel: el.getAttribute('aria-label'),
      className: el.className,
    })).filter(l => l.text.length > 0 || l.ariaLabel);

    // 2. Find cards in the main feed / gallery
    // Look for images or media cards
    const cards = [];
    const images = Array.from(document.querySelectorAll('img, video, canvas'));
    
    // Find card containers (parent of image with some styling/borders/shadows)
    const cardElements = [];
    for (const img of images) {
      let cur = img.parentElement;
      for (let i = 0; i < 4; i++) {
        if (!cur || cur === document.body) break;
        const style = window.getComputedStyle(cur);
        const rect = cur.getBoundingClientRect();
        if (rect.width > 120 && rect.height > 120 && (style.borderRadius !== '0px' || style.overflow === 'hidden' || style.boxShadow !== 'none' || style.borderWidth !== '0px')) {
          if (!cardElements.includes(cur)) {
            cardElements.push(cur);
          }
          break;
        }
        cur = cur.parentElement;
      }
    }

    for (const card of cardElements.slice(0, 8)) {
      const style = window.getComputedStyle(card);
      const rect = card.getBoundingClientRect();
      const text = card.innerText.trim();
      const img = card.querySelector('img');
      const badge = card.querySelector('[class*="badge"], [class*="tag"], [class*="pill"], span');

      cards.push({
        rect: { width: Math.round(rect.width), height: Math.round(rect.height) },
        borderRadius: style.borderRadius,
        border: `${style.borderWidth} ${style.borderStyle} ${style.borderColor}`,
        backgroundColor: style.backgroundColor,
        boxShadow: style.boxShadow,
        overflow: style.overflow,
        text: text.slice(0, 150),
        hasImg: !!img,
        imgSrc: img ? img.src.slice(0, 100) : null,
      });
    }

    // Grid container
    let gridInfo = null;
    if (cardElements.length > 0) {
      const parent = cardElements[0].parentElement;
      if (parent) {
        const pStyle = window.getComputedStyle(parent);
        gridInfo = {
          display: pStyle.display,
          gridTemplateColumns: pStyle.gridTemplateColumns,
          gap: pStyle.gap,
          padding: `${pStyle.paddingTop} ${pStyle.paddingRight} ${pStyle.paddingBottom} ${pStyle.paddingLeft}`,
        };
      }
    }

    return {
      links: links.slice(0, 30),
      gridInfo,
      cardsSample: cards,
    };
  });

  console.log('Nav & Cards:', JSON.stringify(navAndCards, null, 2));
  fs.writeFileSync(path.join(outDir, 'magnific_explore_analysis.json'), JSON.stringify(navAndCards, null, 2));

  // Try hovering over the first card to see hover effects
  const firstCard = await page.$('div:has(> img), a:has(> img)');
  if (firstCard) {
    await firstCard.hover();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, 'magnific_card_hover.png'), fullPage: false });
  }

  await browser.close();
}

auditProjects().catch(console.error);
