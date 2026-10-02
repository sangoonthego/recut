import { expect, type Page, type TestInfo } from '@playwright/test';

export async function captureWorkflowQA(page: Page, testInfo: TestInfo, name: string, action: string, selectedCard?: string) {
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => { document.documentElement.classList.toggle('dark', value === 'dark'); }, theme);
    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(viewport);
      await page.mouse.move(viewport.width - 20, 60);
      const main = page.getByRole('main');
      await main.evaluate(element => { element.scrollTop = 0; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await main.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      if (viewport.width >= 1024) {
        const sidebar = await page.getByRole('complementary', { name: 'ReCut Navigation Rail' }).boundingBox();
        const workspace = await main.boundingBox();
        expect(workspace!.x).toBeGreaterThanOrEqual(sidebar!.x + sidebar!.width);
      }
      const prefix = `${name}-${theme}-${viewport.width}x${viewport.height}`;
      await page.screenshot({ path: testInfo.outputPath(`${prefix}.png`) });
      if (selectedCard) {
        const card = page.getByTestId(selectedCard).nth(1);
        await card.scrollIntoViewIfNeeded();
        const contrast = () => card.evaluate(element => {
          const luminance = (color: string) => (color.match(/[0-9.]+/g) ?? []).slice(0, 3).map(Number).map(v => {
            const channel = v / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
          const foreground = luminance(getComputedStyle(element.querySelector('dd')!).color);
          const background = luminance(getComputedStyle(element).backgroundColor);
          return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
        });
        await expect.poll(contrast).toBeGreaterThanOrEqual(4.5);
        await page.screenshot({ path: testInfo.outputPath(`${prefix}-cards.png`) });
      }
      await page.getByTestId(action).scrollIntoViewIfNeeded();
      await expect(page.getByTestId(action)).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath(`${prefix}-actions.png`) });
    }
  }
}
