import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/final-verification-screenshots';

async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('BOSLA Hero Door Video v2 & Unified Multi-Gateway Admin + Checkout E2E', () => {
  for (const width of [1440,390]) {
    test('Graduate hero scrolls forward and back at width ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto('/');
      const canvas = page.locator('#hero-stage canvas');
      await expect(canvas).toHaveCSS('opacity','1');
      const frame = () => canvas.evaluate(node => {
        const sample = document.createElement('canvas');
        sample.width = 24;
        sample.height = 12;
        sample.getContext('2d')!.drawImage(node as HTMLCanvasElement, 0, 0, 24, 12);
        return sample.toDataURL();
      });
      const start = await frame();
      await page.evaluate(() => window.scrollTo(0, innerHeight));
      await expect.poll(frame).not.toBe(start);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(frame).toBe(start);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('#hero-stage h1')).toBeVisible();
      if (width === 1440) {
        await page.getByTestId('language-switcher').filter({visible:true}).first().click();
        await expect(page.locator('html')).toHaveAttribute('dir','ltr');
        await expect(page.locator('html')).toHaveAttribute('lang','en');
        await expect(canvas).toHaveCSS('opacity','1');
      }
      await page.screenshot({path:test.info().outputPath('graduate.png')});
    });
  }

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
    for (const suffix of ['8844', '6622', '9911']) {
      await expect(page.getByTestId('admin-payment-gateways-panel')).toContainText('••••' + suffix);
    }
    const bodyTextAfterReload = (await page.textContent('body')) || '';
    expect(bodyTextAfterReload).not.toContain(kSecretSample);
    expect(bodyTextAfterReload).not.toContain(kApiSample);
    expect(bodyTextAfterReload).not.toContain(shPubSample);
    expect(bodyTextAfterReload).not.toContain(shSecSample);
    expect(bodyTextAfterReload).not.toContain(ekApiSample);
    expect(bodyTextAfterReload).not.toContain(ekHmacSample);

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
