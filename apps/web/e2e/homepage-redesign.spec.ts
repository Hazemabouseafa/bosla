import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const SCREENSHOT_DIR =
  __dirname + '/../test-results-evidence/homepage-door-hero';


test.describe('Graduate hero', () => {
  test('Reduced motion and image failure show a static poster with accessible courses', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const hero = page.locator('#hero-stage');
    await expect(hero).toHaveAttribute('data-static', 'true');
    await expect(hero.locator('h1')).toBeVisible();
    await expect(hero.locator('a,button')).toHaveCount(0);
    await expect(page.locator('html.lenis')).toHaveCount(0);
    await expect(page.locator('#courses-showcase a[href^="/courses/"]').first()).toBeAttached();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.route('**/graduate.webp', route => route.abort());
    await page.reload();
    await expect(hero).toHaveAttribute('data-static', 'true');
    await expect.poll(() => hero.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.locator('#courses-showcase').scrollIntoViewIfNeeded();
    await expect(page.locator('#courses-showcase')).toBeInViewport();
  });

  test('Live editor publishes and restores the graduate hero title', async ({ page: p2 }) => {
    await fs.mkdir(SCREENSHOT_DIR, {recursive:true});
    const pageErrors: string[] = [];
    p2.on('pageerror', error => pageErrors.push(error.message));
    await p2.goto('/login');
    await p2.fill('#login-phone', '01000000001');
    await p2.fill('#login-pass', 'BoslaAdmin#2026');
    await p2.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(p2).toHaveURL(/\/admin/, { timeout: 15_000 });
    await p2.goto('/admin/live-editor');
    await expect(p2.getByTestId('admin-live-site-editor')).toBeVisible();
    await expect(p2.getByTestId('live-editor-hero-poster-desktop')).toBeVisible();
    await expect(p2.getByTestId('live-editor-hero-video-desktop')).toBeVisible();

    const origTitle = await p2.getByTestId('live-editor-hero-title').inputValue();
    const tempTitle = 'بوصلة التأهيل التطبيقي المتكامل';
    await p2.getByTestId('live-editor-hero-title').fill(tempTitle);
    await p2.getByTestId('live-editor-summary-input').fill('اختبار حفظ عنوان البوابة بالفيديو');
    await p2.getByTestId('live-editor-publish-btn').click();
    await expect(
      p2.getByText('تم نشر التعديلات للزوار بنجاح!').or(p2.getByText('المسودة مطابقة للمنشور')),
    ).toBeVisible({ timeout: 15_000 });

    await p2.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-admin-live-editor-1280.png'),
      fullPage: false,
    });

    await p2.goto('/');
    await expect(p2.getByRole('heading', { level: 1, name: tempTitle })).toContainText(tempTitle);

    await p2.goto('/admin/live-editor');
    await p2.getByTestId('live-editor-hero-title').fill(origTitle || 'معرفة تتحوّل إلى خبرة');
    await p2.getByTestId('live-editor-summary-input').fill('استعادة العنوان الافتراضي');
    await p2.getByTestId('live-editor-publish-btn').click();
    await expect(p2.getByText('المسودة مطابقة للمنشور')).toBeVisible({ timeout: 15_000 });


    expect(pageErrors).toEqual([]);

  });
});
