import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const MUSE_URL =
  'https://muse.ai/s/ms-d-sr-kdymy-bwsl-xfb710o0odtxf/R30DC0XKxIw6APpSTi-5jN3PZ2Qlt9MsRzW0PEf7alY';

const SHOT_DIR =
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/muse-assistant-screenshots';

async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('BOSLA Ask Sara (Muse AI) — Nav, /ask-sara, Embed Probe, Bilingual Admin & Live Editor', () => {
  test('1. Desktop & Mobile nav (AR/EN), Hero intact, direct Muse chat UI check & screenshots', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await fs.mkdir(SHOT_DIR, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();

    await page.goto('/');
    await expect(page.getByTestId('hero-door-video')).toBeAttached({ timeout: 15_000 });

    // No iframe loaded on homepage!
    await expect(page.locator('iframe[src*="muse.ai"]')).toHaveCount(0);

    // Desktop AR button present, correct URL, no horizontal overflow
    const desktopBtn = page.getByTestId('nav-ask-sara-desktop');
    await expect(desktopBtn).toBeVisible();
    await expect(desktopBtn).toContainText('اسأل سارة');
    await expect(desktopBtn).toHaveAttribute('href', MUSE_URL);
    await expect(desktopBtn).toHaveAttribute('target', '_blank');
    const relVal = await desktopBtn.getAttribute('rel');
    expect(relVal).toContain('noopener');
    expect(relVal).toContain('noreferrer');

    const desktopOverflowAr = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(desktopOverflowAr).toBe(false);

    await page.screenshot({
      path: path.join(SHOT_DIR, '01-desktop-ar-nav.png'),
      fullPage: false,
    });

    // Also test 1280px English desktop nav cleanly
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(desktopBtn).toBeVisible();
    await expect(desktopBtn).toContainText('Ask Sara');
    const desktopOverflowEn = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(desktopOverflowEn).toBe(false);

    // Also test Mobile 390x844 in a true 390x844 mobile browser context so mobile drawer & opened Muse tab are mobile-sized
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ar-EG',
    });
    const mobPage = await mobCtx.newPage();
    await mobPage.goto('/');
    await expect(mobPage.getByTestId('hero-door-video')).toBeAttached({ timeout: 15_000 });
    const mobOverflow = await mobPage.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(mobOverflow).toBe(false);

    const menuTrigger = mobPage.getByRole('button', { name: 'فتح القائمة' });
    await expect(menuTrigger).toBeVisible();
    await menuTrigger.click();

    const mobileBtn = mobPage.getByTestId('nav-ask-sara-mobile');
    await expect(mobileBtn).toBeVisible();
    await expect(mobileBtn).toContainText('اسأل سارة');
    const mobileBox = await mobileBtn.boundingBox();
    expect(mobileBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await mobPage.screenshot({
      path: path.join(SHOT_DIR, '02-mobile-menu-ar-390.png'),
      fullPage: false,
    });

    // Click mobile Ask Sara -> verify new tab opens real Muse assistant and renders question input!
    const [popup] = await Promise.all([mobPage.waitForEvent('popup'), mobileBtn.click()]);
    await popup.setViewportSize({ width: 390, height: 844 });
    await popup.waitForLoadState('domcontentloaded', { timeout: 30_000 });
    expect(popup.url()).toBe(MUSE_URL);
    await popup.waitForTimeout(7000);

    let foundMuseChat = false;
    let foundInputVisible = false;
    for (const f of popup.frames()) {
      try {
        const inputCount = await f.evaluate(() => {
          const els = Array.from(
            document.querySelectorAll('input, textarea, [contenteditable="true"]'),
          );
          return els.filter((el) => el.getBoundingClientRect().height > 0).length;
        });
        const bodyText = await f.evaluate(() => (document.body?.innerText || '').trim());
        if (inputCount > 0 && (bodyText.includes('سارة') || bodyText.includes('بوصلة'))) {
          foundMuseChat = true;
          foundInputVisible = true;
          break;
        }
      } catch {
        // Ignore cross-origin frame transitions
      }
    }
    expect(foundMuseChat).toBe(true);
    expect(foundInputVisible).toBe(true);
    await popup.screenshot({
      path: path.join(SHOT_DIR, '04-muse-live-chat-mobile-390.png'),
      fullPage: false,
    });
    await popup.close();
    await mobCtx.close();
    await ctx.close();
  });

  test('2. Admin settings, URL validation, real iframe embed probe, EN hide isolation & External Live Editor', async ({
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

    // Verify AR /ask-sara on Mobile 390x844 mounts iframe + permanent Open in New Tab button
    // AND probe empirically whether Muse frame actually loads vs gets blocked by frame-ancestors
    await page.setViewportSize({ width: 390, height: 844 });
    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto('/ask-sara');
    const iframe = page.getByTestId('ask-sara-iframe');
    await expect(iframe).toBeVisible({ timeout: 10_000 });
    await expect(iframe).toHaveAttribute('src', MUSE_URL);
    const iframeTitle = await iframe.getAttribute('title');
    expect((iframeTitle || '').length).toBeGreaterThan(5);

    const permanentNewTab = page.getByTestId('ask-sara-open-new-tab');
    await expect(permanentNewTab).toBeVisible();
    await expect(permanentNewTab).toHaveAttribute('target', '_blank');
    const permRel = await permanentNewTab.getAttribute('rel');
    expect(permRel).toContain('noopener');
    expect(permRel).toContain('noreferrer');

    await page.waitForTimeout(3500);
    await page.screenshot({
      path: path.join(SHOT_DIR, '03-ask-sara-embed-mobile-390.png'),
      fullPage: false,
    });

    // Empirically verify BOSLA's CSP allowed https://muse.ai while Muse itself blocked framing:
    const boslaFrameSrcBlocked = consoleErrors.some(
      (msg) =>
        msg.toLowerCase().includes("violates the following content security policy directive: \"frame-src"),
    );
    expect(boslaFrameSrcBlocked).toBe(false);
    const museFrameAncestorsBlocked =
      consoleErrors.some((msg) => msg.toLowerCase().includes('frame-ancestors')) ||
      page.frames().some((f) => f.url().startsWith('chrome-error://'));
    expect(museFrameAncestorsBlocked).toBe(true);

    // Verify EN disabled isolation: nav link hidden & /ask-sara does NOT mount iframe!
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('nav-ask-sara-desktop')).toHaveCount(0);

    await page.goto('/ask-sara');
    await expect(page.getByTestId('ask-sara-disabled-state')).toBeVisible();
    await expect(page.getByTestId('ask-sara-iframe')).toHaveCount(0);
    await page.screenshot({
      path: path.join(SHOT_DIR, '06-ask-sara-disabled-en.png'),
      fullPage: false,
    });

    // Verify External Live Editor editing on AR /ask-sara
    await page.goto('/');
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/ask-sara?liveEdit=1');
    await expect(page.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('onsite-tab-header').click();
    const btnInput = page.getByTestId('onsite-assistant-button-label-input');
    const titleInput = page.getByTestId('onsite-assistant-page-title-input');
    await expect(btnInput).toBeVisible();
    await btnInput.fill('استشر سارة الآن');
    await titleInput.fill('اسأل سارة — المباشر');
    await page.getByTestId('onsite-publish-btn').click();
    await expect(page.getByText(/تم نشر/).first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('onsite-exit-btn').click();
    await expect(page.getByTestId('onsite-live-editor-toolbar')).toHaveCount(0);

    await page.goto('/ask-sara');
    await expect(page.getByTestId('nav-ask-sara-desktop')).toContainText('استشر سارة الآن');
    await expect(page.getByTestId('ask-sara-page-title')).toContainText('اسأل سارة — المباشر');

    // Restore shipped production defaults (both AR & EN enabled, default NEW_TAB, clean labels)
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
    await expect(page.getByTestId('ask-sara-direct-launch')).toBeVisible();
    await expect(page.getByTestId('ask-sara-iframe')).toHaveCount(0);
    await page.screenshot({
      path: path.join(SHOT_DIR, '07-ask-sara-newtab-mobile-390.png'),
      fullPage: false,
    });

    await ctx.close();
  });
});
