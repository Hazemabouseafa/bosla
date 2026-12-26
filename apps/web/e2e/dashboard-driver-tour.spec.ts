import { expect, test, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const screenshotDir = () => test.info().outputPath("tour-screenshots");

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
}

async function advanceTourToEnd(page: Page, popover: Locator) {
  const progress = popover.locator('.driver-popover-progress-text');
  const nextBtn = popover.locator('.driver-popover-next-btn');

  const initialText = (await progress.textContent())?.trim() || '';
  const match = initialText.match(/(\d+)\s+(?:من|of)\s+(\d+)/);
  expect(match).toBeTruthy();
  const current = Number(match![1]);
  const total = Number(match![2]);

  for (let step = current; step <= total; step++) {
    await expect(progress).toHaveText(new RegExp(`^${step}\\s+(?:من|of)\\s+${total}$`), {
      timeout: 8_000,
    });
    if (step === total) {
      await expect(nextBtn).toHaveText(/^(?:إنهاء|Finish)$/);
    }
    await nextBtn.click();
    if (step < total) {
      await expect(progress).toHaveText(new RegExp(`^${step + 1}\\s+(?:من|of)\\s+${total}$`), {
        timeout: 8_000,
      });
    }
  }
  await expect(popover).toBeHidden({ timeout: 8_000 });
}

test.describe('Student & Instructor Driver.js Guided Tour', () => {
  test('1. Student Dashboard Driver.js Tour (AR RTL, tab reset, EN LTR, and Mobile 390px)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await fs.mkdir(screenshotDir(), { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/, { timeout: 20_000 });

    const trigger = page.getByTestId('dashboard-tour-trigger');
    await expect(trigger).toBeVisible({ timeout: 15_000 });

    // Switch to another tab first so we verify onBeforeStart switches cleanly back to overview
    await page.getByRole('tab', { name: /مكتبة الكورسات|Course Library/i }).click();
    await trigger.click();

    const popover = page.locator('.driver-popover.bosla-driver-popover');
    await expect(popover).toBeVisible({ timeout: 8_000 });
    await expect(popover).toHaveClass(/bosla-driver-rtl/);
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/1 من \d+/);

    // Step 1 -> Welcome centered popover
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(screenshotDir(), '01-student-tour-welcome.png') });

    // Step 2 -> Sidebar nav -> Step 3 -> Spotlight
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/2 من \d+/);
    await expect(page.locator('#dashboard-sidebar-nav nav.driver-active-element')).toBeVisible();

    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/3 من \d+/);
    await expect(page.locator('[data-bosla-tour="student-spotlight"].driver-active-element')).toBeVisible();
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(screenshotDir(), '02-student-tour-spotlight.png') });

    // Walk remaining steps cleanly through Finish
    await advanceTourToEnd(page, popover);

    // Language switch to English -> LTR popover labels
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await trigger.click();
    await expect(popover).toBeVisible({ timeout: 8_000 });
    await expect(popover).toHaveClass(/bosla-driver-ltr/);
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/1 of \d+/);
    await expect(popover.locator('.driver-popover-next-btn')).toHaveText('Next');
    await popover.locator('.driver-popover-close-btn').click();
    await expect(popover).toBeHidden();

    // Mobile 390px viewport -> hidden sidebar skipped automatically, popover fits within viewport width
    await page.setViewportSize({ width: 390, height: 844 });
    await trigger.click();
    await expect(popover).toBeVisible({ timeout: 8_000 });
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/2 of \d+/);
    await page.waitForTimeout(260);
    const activeSelectorTag = await page.evaluate(
      () => document.querySelector('.driver-active-element')?.tagName || '',
    );
    expect(activeSelectorTag).not.toBe('NAV');

    const box = await popover.boundingBox();
    expect(box).toBeTruthy();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(392);
    await page.screenshot({ path: path.join(screenshotDir(), '03-student-tour-mobile.png') });
    await popover.locator('.driver-popover-close-btn').click();

    // Restore the seeded student's language for subsequent dashboard journeys.
    await page.setViewportSize({ width: 1440, height: 900 });
    const restored = page.waitForResponse(r => r.url().endsWith('/auth/preferences') && r.request().method() === 'PATCH');
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    expect((await restored).ok()).toBeTruthy();
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('2. Instructor Dashboard Driver.js Tour (AR RTL, Light/Dark themes, and visible metrics/wizard targets)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await fs.mkdir(screenshotDir(), { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/, { timeout: 20_000 });

    const trigger = page.getByTestId('dashboard-tour-trigger');
    await expect(trigger).toBeVisible({ timeout: 15_000 });
    await trigger.click();

    const popover = page.locator('.driver-popover.bosla-driver-popover');
    await expect(popover).toBeVisible({ timeout: 8_000 });
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/1 من \d+/);

    // Step 1 -> Step 2 (Sidebar) -> Step 3 (Create Course Wizard CTA)
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/2 من \d+/);
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/3 من \d+/);
    await expect(page.locator('[data-bosla-tour="instructor-create"].driver-active-element')).toBeVisible();
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(screenshotDir(), '04-instructor-tour-light.png') });

    // Finish tour cleanly
    await advanceTourToEnd(page, popover);

    // Switch dashboard theme to Dark and launch tour -> popover reflects dark styling cleanly
    if (await page.locator('html').getAttribute('data-bosla-dash-theme') !== 'dark') {
      await page.getByTestId('dashboard-theme-toggle').first().click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await trigger.click();
    await expect(popover).toBeVisible({ timeout: 8_000 });
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/2 من \d+/);
    await popover.locator('.driver-popover-next-btn').click();
    await expect(popover.locator('.driver-popover-progress-text')).toHaveText(/3 من \d+/);
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(screenshotDir(), '05-instructor-tour-dark.png') });
    await popover.locator('.driver-popover-close-btn').click();

    expect(errors).toEqual([]);
    await ctx.close();
  });
});
