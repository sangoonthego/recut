import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

async function cdpAudit() {
  console.log('Connecting to browser over CDP at http://127.0.0.1:9222 ...');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const contexts = browser.contexts();
  console.log(`Found ${contexts.length} contexts`);

  let targetPage = null;
  for (const context of contexts) {
    const pages = context.pages();
    for (const page of pages) {
      const url = page.url();
      console.log('Page URL:', url);
      if (url.includes('magnific.com')) {
        targetPage = page;
        break;
      }
    }
    if (targetPage) break;
  }

  if (!targetPage) {
    console.log('Magnific page not found among open pages!');
    await browser.close();
    return;
  }

  console.log('Found target page:', targetPage.url(), await targetPage.title());

  const outDir = 'C:\\Users\\TUAN NGOC\\.gemini\\antigravity-ide\\brain\\9679f8dc-c7c7-4ebe-b350-e69085862c0a';

  // Take screenshot of the active login page
  const screenshotPath = path.join(outDir, 'magnific_actual_login_page.png');
  await targetPage.screenshot({ path: screenshotPath, fullPage: true });
  console.log('Saved screenshot to:', screenshotPath);

  // Extract full DOM, CSS, colors, fonts, layout, and HTML
  const auditData = await targetPage.evaluate(() => {
    const getStyles = (el) => {
      const s = window.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(),
        id: el.id,
        className: el.className,
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        bg: s.backgroundColor,
        color: s.color,
        fontFamily: s.fontFamily,
        fontSize: s.fontSize,
        fontWeight: s.fontWeight,
        lineHeight: s.lineHeight,
        borderRadius: s.borderRadius,
        border: s.border,
        boxShadow: s.boxShadow,
        padding: s.padding,
        margin: s.margin,
        gap: s.gap,
        display: s.display,
        justifyContent: s.justifyContent,
        alignItems: s.alignItems,
      };
    };

    // Body and root styles
    const bodyStyles = getStyles(document.body);
    const htmlStyles = getStyles(document.documentElement);

    // Find main container / card / modal / form
    const forms = Array.from(document.querySelectorAll('form')).map(f => ({
      styles: getStyles(f),
      html: f.outerHTML,
    }));

    // Find all headings
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, p, span, a')).map(el => {
      const text = el.innerText ? el.innerText.trim() : '';
      if (!text || text.length > 200) return null;
      return {
        text,
        styles: getStyles(el),
      };
    }).filter(Boolean);

    // Find all buttons
    const buttons = Array.from(document.querySelectorAll('button, a[role="button"], a.btn, input[type="submit"]')).map(btn => ({
      text: btn.innerText.trim(),
      html: btn.outerHTML,
      styles: getStyles(btn),
    }));

    // Find all inputs
    const inputs = Array.from(document.querySelectorAll('input')).map(inp => ({
      type: inp.type,
      name: inp.name,
      placeholder: inp.placeholder,
      styles: getStyles(inp),
    }));

    // Find SVGs / icons
    const svgs = Array.from(document.querySelectorAll('svg')).map(s => ({
      viewBox: s.getAttribute('viewBox'),
      width: s.getAttribute('width') || s.clientWidth,
      height: s.getAttribute('height') || s.clientHeight,
      html: s.outerHTML.slice(0, 500),
      parentText: s.parentElement ? s.parentElement.innerText.trim() : '',
    }));

    return {
      url: window.location.href,
      title: document.title,
      bodyStyles,
      htmlStyles,
      forms,
      headings: headings.slice(0, 30),
      buttons,
      inputs,
      svgs,
      fullBodyHtml: document.body.innerHTML.slice(0, 50000),
    };
  });

  fs.writeFileSync(path.join(outDir, 'magnific_login_audit.json'), JSON.stringify(auditData, null, 2));
  console.log('Saved audit data to magnific_login_audit.json');

  // Do not close browser so we don't disrupt user's session!
  // Just disconnect CDP
}

cdpAudit().catch(console.error);
