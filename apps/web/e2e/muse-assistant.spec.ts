import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const MUSE_URL =
  'https://muse.ai/s/ms-d-sr-kdymy-bwsl-xfb710o0odtxf/R30DC0XKxIw6APpSTi-5jN3PZ2Qlt9MsRzW0PEf7alY';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/muse-assistant-screenshots';

async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('Ask Bosla assistant', () => {
  for (const width of [1440, 390]) {
    test('Native assistant and contact link at width ' + width, async ({ page }) => {
      await page.setViewportSize({width, height: 844});
      await page.goto('/');
      await expect(page.locator('#hero-stage canvas')).toBeAttached();
      const shortcut = page.getByTestId('public-assistant');
      await expect(shortcut).toHaveAttribute('href', '/assistant');
      await expect(shortcut).toBeInViewport();
      await page.evaluate(() => window.scrollBy(0, window.innerHeight));
      await expect(shortcut).toBeInViewport();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator('iframe[src*="muse.ai"]')).toHaveCount(0);
      if (width === 390) await page.getByTestId('nav-mobile-menu-toggle').click();
      const more = page.getByTestId(width === 390 ? 'mobile-group-trigger-bosla_more' : 'nav-group-trigger-bosla_more');
      if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
      const link = page.getByTestId(width === 390 ? 'nav-ask-bosla-mobile' : 'nav-ask-bosla-desktop');
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href','/assistant');
      await link.click();
      await expect(page).toHaveURL(/\/assistant\/?$/);
      await expect(page.locator('.head-wa')).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+$/);
      const input = page.locator('#chatInput');
      await input.fill('الدورات');
      await input.press('Enter');
      await expect(input).toHaveValue('');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  test('2. Admin settings, URL validation, legacy embed configuration stays isolated from native assistant', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await fs.mkdir(SHOT_DIR, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();

    await loginAdmin(page);
    await page.goto('/admin/settings?section=assistant');
    await expect(page.getByTestId('admin-muse-assistant-card')).toBeVisible({ timeout: 15_000 });
    await page.screenshot({
      path: path.join(SHOT_DIR, '05-admin-muse-settings.png'),
      fullPage: true,
    });

    // Reject pasted HTML / non-HTTPS domain
    await page.getByTestId('muse-url-ar').fill('<iframe src="https://muse.ai/s/bad"></iframe>');
    await page.getByTestId('muse-settings-save-btn').click();
    await expect(page.getByTestId('muse-save-status')).toBeVisible();

    // Restore valid URL, set AR -> EMBED mode, and DISABLE EN independently
    await page.getByTestId('muse-url-ar').fill(MUSE_URL);
    await page.getByTestId('muse-mode-embed-ar').check();
    await page.getByTestId('muse-enable-en').uncheck();
    await page.getByTestId('muse-settings-save-btn').click();
    await expect(page.getByTestId('muse-save-status')).toContainText('تم حفظ إعدادات مساعد');


    await page.goto('/ask-sara');
    await expect(page).toHaveURL(/\/assistant\/?$/);
    await expect(page.locator('#chatInput')).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);
    await page.goto('/admin/settings?section=assistant');
    await expect(page.getByTestId('admin-muse-assistant-card')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('muse-enable-ar').check();
    await page.getByTestId('muse-button-label-ar').fill('اسأل سارة');
    await page.getByTestId('muse-page-title-ar').fill('اسأل سارة');
    await page.getByTestId('muse-url-ar').fill(MUSE_URL);
    await page.getByTestId('muse-mode-newtab-ar').check();

    await page.getByTestId('muse-enable-en').check();
    await page.getByTestId('muse-button-label-en').fill('Ask Sara');
    await page.getByTestId('muse-page-title-en').fill('Ask Sara');
    await page.getByTestId('muse-url-en').fill(MUSE_URL);
    await page.getByTestId('muse-mode-newtab-en').check();

    await page.getByTestId('muse-settings-save-btn').click();
    await expect(page.getByTestId('muse-save-status')).toContainText('تم حفظ إعدادات مساعد');

    // Final mobile screenshot of clean /ask-sara NEW_TAB page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ask-sara');
    await expect(page.locator('#chatInput')).toBeVisible();
    await expect(page.getByTestId('ask-sara-iframe')).toHaveCount(0);
    await page.screenshot({
      path: path.join(SHOT_DIR, '07-ask-sara-newtab-mobile-390.png'),
      fullPage: false,
    });

    await ctx.close();
  });
});
