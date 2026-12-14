import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const SHOT_DIR =
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/final-verification-screenshots';

async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('BOSLA Hero Door Video v2 & Unified Multi-Gateway Admin + Checkout E2E', () => {
  test('1. Hero door video v2 (AR & EN, desktop 1440px & mobile 390px), framing, scroll sync & screenshots', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    await fs.mkdir(SHOT_DIR, { recursive: true });

    // Desktop AR (1440x900)
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/');
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement | null;
      return Boolean(v && v.readyState >= 2);
    });
    await page.waitForTimeout(450);

    const arAudit = await page.evaluate(() => {
      const v = document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement;
      const p = document.querySelector('[data-testid="hero-door-poster"]') as HTMLImageElement;
      return {
        src: v.currentSrc,
        poster: p?.getAttribute('src') || '',
        duration: v.duration,
        currentTime: v.currentTime,
      };
    });
    expect(arAudit.src).toContain('/videos/bosla-door-hero-desktop.mp4?v=20261202');
    expect(arAudit.poster).toContain('/images/homepage/bosla-door-poster-desktop.webp?v=20261202');
    expect(arAudit.duration).toBeGreaterThan(7.5);
    expect(arAudit.currentTime).toBeLessThan(0.1);

    await page.screenshot({
      path: path.join(SHOT_DIR, '01-hero-ar-desktop-1440.png'),
      fullPage: false,
    });

    // Scroll to open door (~55% of hero scroll range)
    await page.mouse.wheel(0, 520);
    await page.waitForTimeout(650);
    const openTime = await page.evaluate(
      () => (document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement).currentTime,
    );
    expect(openTime).toBeGreaterThan(2.0);

    await page.screenshot({
      path: path.join(SHOT_DIR, '02-hero-ar-desktop-open-1440.png'),
      fullPage: false,
    });

    // Scroll up -> reverses door cleanly back to frame 0
    await page.mouse.wheel(0, -700);
    await page.waitForTimeout(600);
    const closedBackTime = await page.evaluate(
      () => (document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement).currentTime,
    );
    expect(closedBackTime).toBeLessThan(0.2);

    // Verify EN version uses the same new video asset cleanly via BOSLA language switcher
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.goto('/');
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement | null;
      return Boolean(v && v.readyState >= 2);
    });
    await page.waitForTimeout(450);
    const enSrc = await page.evaluate(
      () => (document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement).currentSrc,
    );
    expect(enSrc).toContain('/videos/bosla-door-hero-desktop.mp4?v=20261202');
    await page.screenshot({
      path: path.join(SHOT_DIR, '03-hero-en-desktop-1440.png'),
      fullPage: false,
    });

    // Switch back to AR before capturing mobile AR screenshot
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    // Mobile 390x844 (uncropped 16:9 composition showing BOSLA purple banner & 4 students)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement | null;
      return Boolean(v && v.readyState >= 2);
    });
    await page.waitForTimeout(450);
    const mobAudit = await page.evaluate(() => {
      const v = document.querySelector('[data-testid="hero-door-video"]') as HTMLVideoElement;
      const rect = v.getBoundingClientRect();
      return {
        src: v.currentSrc,
        aspect: rect.width / rect.height,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      };
    });
    expect(mobAudit.src).toContain('/videos/bosla-door-hero-mobile.mp4?v=20261202');
    expect(mobAudit.aspect).toBeGreaterThan(1.65);
    expect(mobAudit.aspect).toBeLessThan(1.9);
    expect(mobAudit.overflow).toBe(false);
    await page.screenshot({
      path: path.join(SHOT_DIR, '04-hero-ar-mobile-390.png'),
      fullPage: false,
    });

    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('2. Unified Admin Payment Settings (Paymob, Kashier, Sha7nawy, EasyKash), masked reload, multi-gateway Pricing selector & screenshots', async ({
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
    await page.goto('/admin/settings?section=payments');
    await expect(page.getByTestId('admin-payment-gateways-panel')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('admin-kashier-settings-card')).toBeVisible();
    await expect(page.getByTestId('admin-sha7nawy-settings-card')).toBeVisible();
    await expect(page.getByTestId('admin-easykash-settings-card')).toBeVisible();
    await expect(page.getByTestId('admin-paymob-settings-panel')).toBeVisible();

    const kSecretSample = 'ksk_test_bosla_e2e_secret_7733';
    const kApiSample = 'kap_test_bosla_e2e_api_8844';
    const shPubSample = 'sh7_pub_bosla_e2e_5511';
    const shSecSample = 'sh7_sec_bosla_e2e_6622';
    const ekApiSample = 'ek_api_bosla_e2e_3344';
    const ekHmacSample = 'ek_hmac_bosla_e2e_9911';

    // Fill & save Kashier Test credentials + enable
    await page.getByTestId('kashier-enable-toggle').check();
    await page.getByTestId('kashier-input-test-merchantId').fill('MID-E2E-1234');
    await page.getByTestId('kashier-input-test-apiKey').fill(kApiSample);
    await page.getByTestId('kashier-input-test-secretKey').fill(kSecretSample);
    await page.getByTestId('kashier-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات Kashier|تم حفظ بيانات Kashier/).first()).toBeVisible({
      timeout: 12_000,
    });

    // Fill & save Sha7nawy credentials + enable
    await page.getByTestId('sha7nawy-enable-toggle').check();
    await page.getByTestId('sha7nawy-input-appName').fill('BOSLA-E2E');
    await page.getByTestId('sha7nawy-input-publicKey').fill(shPubSample);
    await page.getByTestId('sha7nawy-input-secretKey').fill(shSecSample);
    await page.getByTestId('sha7nawy-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات شحناوي|تم حفظ بيانات شحناوي/).first()).toBeVisible({
      timeout: 12_000,
    });

    // Fill & save EasyKash credentials + enable
    await page.getByTestId('easykash-enable-toggle').check();
    await page.getByTestId('easykash-input-paymentOptions').fill('2, 3, 4, 5');
    await page.getByTestId('easykash-input-cashExpiry').fill('4');
    await page.getByTestId('easykash-input-apiKey').fill(ekApiSample);
    await page.getByTestId('easykash-input-hmacSecret').fill(ekHmacSample);
    await page.getByTestId('easykash-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات EasyKash|تم حفظ بيانات EasyKash/).first()).toBeVisible({
      timeout: 12_000,
    });

    // Reload page -> raw secrets NEVER appear anywhere in DOM, masked badges are visible!
    await page.reload();
    await expect(page.getByTestId('admin-payment-gateways-panel')).toBeVisible({ timeout: 15_000 });
    const bodyTextAfterReload = (await page.textContent('body')) || '';
    expect(bodyTextAfterReload).not.toContain(kSecretSample);
    expect(bodyTextAfterReload).not.toContain(kApiSample);
    expect(bodyTextAfterReload).not.toContain(shPubSample);
    expect(bodyTextAfterReload).not.toContain(shSecSample);
    expect(bodyTextAfterReload).not.toContain(ekApiSample);
    expect(bodyTextAfterReload).not.toContain(ekHmacSample);
    expect(bodyTextAfterReload).toContain('••••8844');
    expect(bodyTextAfterReload).toContain('••••6622');
    expect(bodyTextAfterReload).toContain('••••9911');

    await page.screenshot({
      path: path.join(SHOT_DIR, '05-admin-payment-gateways.png'),
      fullPage: true,
    });

    // Visit /pricing -> multiple active gateways show native radio selector!
    await page.goto('/pricing');
    await expect(page.getByTestId('payment-gateway-selector')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByTestId('checkout-gateway-option-paymob')).toBeVisible();
    await expect(page.getByTestId('checkout-gateway-option-kashier')).toBeVisible();
    await expect(page.getByTestId('checkout-gateway-option-sha7nawy')).toBeVisible();
    await expect(page.getByTestId('checkout-gateway-option-easykash')).toBeVisible();
    await page.screenshot({
      path: path.join(SHOT_DIR, '06-pricing-multi-gateway.png'),
      fullPage: false,
    });

    // Restore Kashier, Sha7nawy & EasyKash back to disabled at end of test
    await page.goto('/admin/settings?section=payments');
    await expect(page.getByTestId('kashier-enable-toggle')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('kashier-enable-toggle').uncheck();
    await page.getByTestId('kashier-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات Kashier|تم حفظ بيانات Kashier/).first()).toBeVisible({
      timeout: 10_000,
    });

    await page.getByTestId('sha7nawy-enable-toggle').uncheck();
    await page.getByTestId('sha7nawy-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات شحناوي|تم حفظ بيانات شحناوي/).first()).toBeVisible({
      timeout: 10_000,
    });

    await page.getByTestId('easykash-enable-toggle').uncheck();
    await page.getByTestId('easykash-save-btn').click();
    await expect(page.getByText(/تم حفظ إعدادات EasyKash|تم حفظ بيانات EasyKash/).first()).toBeVisible({
      timeout: 10_000,
    });

    await ctx.close();
  });
});
