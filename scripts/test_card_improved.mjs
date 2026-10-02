import { chromium } from 'playwright';

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  await page.goto('http://localhost:5173/app/projects', { waitUntil: 'networkidle' });

  // Update styles in-browser to preview the enlarged card and button
  await page.evaluate(() => {
    // Find all FeaturedProjectCard elements
    const cards = document.querySelectorAll('.group.flex.flex-col.sm\\:flex-row');
    cards.forEach(card => {
      // 1. Enlarge card container padding & height
      card.className = "group flex flex-col sm:flex-row overflow-hidden rounded-2xl border border-border/80 bg-card hover:border-primary/50 hover:shadow-lg transition-all duration-300 p-3 sm:p-4 gap-4 sm:min-h-[260px]";
      
      // 2. Adjust thumbnail container
      const thumbCol = card.children[0];
      if (thumbCol) {
        thumbCol.className = "sm:w-[160px] lg:w-[180px] shrink-0";
        const preview = thumbCol.querySelector('div');
        if (preview) {
          preview.className = preview.className.replace(/aspect-\[4\/5\]/, 'aspect-[9/14]');
          preview.className = preview.className.replace(/min-h-\[140px\]/, 'min-h-[220px]');
        }
      }

      // 3. Adjust content column
      const contentCol = card.children[1];
      if (contentCol) {
        contentCol.className = "flex-1 min-w-0 flex flex-col justify-between py-1 pr-1 gap-3.5";
        
        // 4. Adjust button and footer row
        const footer = contentCol.querySelector('.border-t');
        if (footer) {
          footer.className = "flex items-center justify-between gap-3 pt-3 border-t border-border/60";
          const btn = footer.querySelector('button');
          if (btn) {
            btn.className = "h-10 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white px-4 text-xs font-semibold shadow-xs hover:shadow-md transition-all shrink-0 cursor-pointer flex items-center";
          }
        }
      }
    });
  });

  await page.screenshot({ path: 'featured_cards_improved.png' });
  await browser.close();
  console.log('Screenshot captured: featured_cards_improved.png');
}

run().catch(console.error);
