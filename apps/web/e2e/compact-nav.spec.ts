import { expect, test } from '@playwright/test';

for (const lang of ['ar', 'en']) {
  test(`compact navbar in ${lang}`, async ({ page }) => {
    await page.goto('/courses?lang=' + lang);
    const header = page.getByTestId('bosla-unified-header');
    await expect(header).toHaveAttribute('data-nav-measured', 'true');
    await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const width of [1440, 1366, 1280, 1152, 1100, 1024, 900, 768, 430, 390, 375, 360, 320]) {
      await page.setViewportSize({ width, height: 840 });
      await page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect.poll(() => header.evaluate(el => {
        const rects = Array.from(el.querySelectorAll<HTMLElement>('.bosla-site-container a, .bosla-site-container button'))
          .filter(node => node.checkVisibility() && !node.closest('[popover], [aria-hidden="true"]'))
          .map(node => {
            const { width, height, left, right } = node.getBoundingClientRect();
            return { name: node.innerText, width, height, left, right };
          })
          .filter(rect => rect.width > 1 && rect.height > 1)
          .sort((a,b) => a.left - b.left);
        return rects.every((r,i) => r.left >= -1 && r.right <= innerWidth + 1 &&
          (!i || r.left >= rects[i-1].right - 1)) ? [] : rects;
      }), { message: 'header overlap at ' + width }).toEqual([]);
      if (width === 1366) {
        const more = header.getByTestId('nav-group-trigger-bosla_more');
        await more.click();
        await expect(header.getByTestId('nav-teach-desktop')).toBeVisible();
        await expect(header.locator('a[href="/certificates/verify"]')).toBeVisible();
        await expect(header.getByTestId('nav-ask-bosla-desktop')).toBeVisible();
        await page.screenshot({ path: test.info().outputPath('nav.png'), clip: { x: 0, y: 0, width, height: 375 } });
        await page.keyboard.press('Escape');
        await expect(more).toHaveAttribute('aria-expanded', 'false');
      }
    }
    await header.getByTestId('nav-mobile-menu-toggle').click();
    await header.getByTestId('mobile-group-trigger-bosla_more').click();
    await expect(header.getByTestId('nav-teach-mobile')).toBeVisible();
    await expect(header.getByTestId('nav-ask-bosla-mobile')).toBeVisible();
    await header.locator('a[href="/certificates/verify"]').click();
    await expect(page).toHaveURL(/\/certificates\/verify/);
    await expect(header.getByTestId('nav-mobile-drawer')).toBeHidden();
  });
}
