import * as fs from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/whatsapp-otp-screenshots';

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
}

async function logoutSession(page: Page) {
  await page.evaluate(async () => {
    const me = await fetch('/api/v1/auth/me', { credentials: 'include' })
      .then((r) => r.json())
      .catch(() => null);
    const csrf = me?.data?.csrfToken ?? me?.csrfToken;
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: csrf ? { 'X-CSRF-Token': csrf } : {},
    }).catch(() => {});
  });
  await page.context().clearCookies();
}

test.describe('BOSLA ArabyBot WhatsApp OTP — Admin Settings, Light/Dark RTL & Auth Flows E2E', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
  });

  test('Admin Dashboard Settings, Guardrail, Encryption, Ping, Live Test Card, and User Auth OTP Flows', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Unauthenticated visit to Admin WhatsApp Integration settings redirects to /login
    await page.goto('/admin/settings/integrations/whatsapp');
    await expect(page).toHaveURL(/\/login/);

    // 2. Admin login -> Settings -> External Integrations -> WhatsApp Verification
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await page.goto('/admin/settings');
    await expect(
      page.getByRole('link', { name: 'التكاملات الخارجية: التحقق عبر واتساب' }),
    ).toBeVisible();
    const waNavLink = page.getByRole('link', { name: 'التحقق عبر واتساب (ArabyBot)' });
    await expect(waNavLink).toBeVisible();
    await waNavLink.click();
    await expect(page).toHaveURL(/\/admin\/settings\/integrations\/whatsapp/);

    // Assert RTL & initial "لم يتم إعداد الخدمة" badge + read-only official base URL
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByText('https://app.arabybot.com/wa_otp_api')).toBeVisible();
    await expect(page.getByText('لم يتم إعداد الخدمة').first()).toBeVisible();
    await expect(page.getByText('حماية تشغيلية: يجب تفعيل الخدمة')).toBeVisible();

    // Check desktop & mobile no horizontal overflow in Light mode
    const lightOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(lightOverflow).toBe(false);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01-admin-whatsapp-light-rtl.png`,
      fullPage: true,
    });

    // Save real encrypted credentials against PostgreSQL backend
    const masterSwitch = page.getByRole('switch', {
      name: /تفعيل خدمة التحقق عبر واتساب/,
    });
    await masterSwitch.click();
    await page.fill('input[placeholder="ab_otp_..."]', 'ab_otp_e2e_public_key_2026');
    await page.getByRole('switch', { name: /HMAC-SHA256/ }).click();
    await page.fill('#arabybot-api-secret-key', 'sk_otp_e2e_secret_key_2026');

    const savePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/v1/admin/integrations/whatsapp-otp') &&
        res.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: /حفظ جميع الإعدادات/ }).click();
    const saveRes = await savePromise;
    expect(saveRes.status()).toBe(200);
    const savedJson = await saveRes.json();
    expect(savedJson.apiPublicKeyMasked).toContain('••••');
    expect(savedJson.apiSecretKeyMasked).toContain('••••');

    // Reload & verify secrets stay masked and invalid/unverified key blocks policy activation before valid ping
    await page.reload();
    await expect(page.getByText(/غير متصل|بيانات الربط غير صحيحة/).first()).toBeVisible();
    const publicValAfterReload = await page
      .locator('input[placeholder="ab_otp_..."]')
      .inputValue();
    expect(publicValAfterReload).toContain('••••');
    expect(publicValAfterReload).not.toBe('ab_otp_e2e_public_key_2026');

    // Verify dark mode renders cleanly without overflow
    await page.evaluate(() => {
      document.documentElement.dataset.boslaDashTheme = 'dark';
    });
    const darkOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(darkOverflow).toBe(false);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02-admin-whatsapp-dark-rtl.png`,
      fullPage: true,
    });

    // Mock ONLY external provider-facing ping & test-send/verify responses to test Live UI
    await page.route('**/api/v1/admin/integrations/whatsapp-otp/test-connection', async (route) => {
      const current = await page.evaluate(() =>
        fetch('/api/v1/admin/integrations/whatsapp-otp', { credentials: 'include' }).then((r) =>
          r.json(),
        ),
      );
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          connectionStatus: 'CONNECTED',
          connectionStatusLabelAr: 'متصل بنجاح',
          connectionStatusLabelEn: 'Connected Successfully',
          messageAr: 'تم الاتصال بخدمة ArabyBot بنجاح.',
          messageEn: 'Connected to ArabyBot OTP service successfully.',
          latencyMs: 118,
          providerSnapshot: {
            appName: 'BOSLA Academy Official',
            brandName: 'BOSLA',
            defaultLang: 'ar',
            codeLength: 6,
            validitySeconds: 300,
            providerStatus: 'active',
          },
          settings: {
            ...current,
            connectionStatus: 'CONNECTED',
            connectionStatusLabelAr: 'متصل بنجاح',
            lastSuccessfulTestAt: new Date().toISOString(),
            providerSnapshot: {
              appName: 'BOSLA Academy Official',
              brandName: 'BOSLA',
              defaultLang: 'ar',
              codeLength: 6,
              validitySeconds: 300,
              providerStatus: 'active',
            },
          },
        }),
      });
    });

    await page.route('**/api/v1/admin/integrations/whatsapp-otp/test-send', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          challengeId: 'chl_e2e_1',
          challengeToken: 'tok_e2e_admin_test_1234567890',
          maskedPhone: '+2010****8766',
          purpose: 'ADMIN_TEST',
          codeLength: 6,
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
          expiresInSeconds: 300,
          nextResendAt: new Date(Date.now() + 45_000).toISOString(),
          resendCooldownSeconds: 45,
          maxVerifyAttempts: 5,
          maxResendAttempts: 3,
          providerRequestId: 'araby_e2e_req_99',
        }),
      });
    });

    await page.route('**/api/v1/admin/integrations/whatsapp-otp/test-verify', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          verified: true,
          messageAr: 'تم التحقق من رمز الاختبار بنجاح عبر ArabyBot.',
          messageEn: 'Test OTP verified successfully through ArabyBot.',
        }),
      });
    });

    await page.getByRole('button', { name: /اختبار الاتصال/ }).click();
    await expect(page.getByText('متصل بنجاح').first()).toBeVisible();
    await expect(page.getByText('BOSLA Academy Official')).toBeVisible();

    // Test Section D Live Verification OTP input auto-progression & verification
    await page.fill('input[placeholder="01070038766"]', '01070038766');
    await page.getByRole('button', { name: /إرسال رمز اختبار/ }).click();
    await expect(page.getByText('+2010****8766')).toBeVisible();

    const otpInput = page.locator('input[autocomplete="one-time-code"]');
    await expect(otpInput).toBeVisible();
    await otpInput.fill('654321');
    await expect(
      page.locator('#main-content').getByText('تم التحقق من رمز الاختبار بنجاح عبر ArabyBot.'),
    ).toBeVisible();

    await page.unrouteAll();

    // Cleanly reset integration back to DISABLED in real DB before logging out
    await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      const csrf = me?.csrfToken || '';
      await fetch('/api/v1/admin/integrations/whatsapp-otp', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({
          isEnabled: false,
          apiPublicKey: '',
          apiSecretKey: '',
          hmacEnabled: false,
        }),
      });
    });

    await logoutSession(page);

    // 3. Test Registration OTP UI step cleanly (simulated backend OTP challenge)
    await page.route('**/api/v1/auth/register/phone', async (route) => {
      if (route.request().url().endsWith('/register/phone')) {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            requiresPhoneOtp: true,
            registrationToken: 'reg_e2e_token_1234567890',
            maskedPhone: '+2010****5544',
            challenge: {
              challengeId: 'chl_reg_e2e',
              challengeToken: 'tok_reg_e2e_1234567890',
              maskedPhone: '+2010****5544',
              purpose: 'REGISTRATION',
              codeLength: 6,
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
              nextResendAt: new Date(Date.now() + 60_000).toISOString(),
              resendCooldownSeconds: 60,
            },
            messageAr: 'تم إرسال رمز التحقق عبر واتساب لإتمام إنشاء حسابك.',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/register');
    await page.fill('#reg-name', 'طالب اختبار الواتساب');
    await page.fill('#reg-phone', '01099665544');
    await page.fill('#reg-pass', 'BoslaTestPass#2026');
    await page.fill('#reg-pass-confirm', 'BoslaTestPass#2026');
    await page.locator('input[type="checkbox"]').nth(0).check();
    await page.locator('input[type="checkbox"]').nth(1).check();
    await page.locator('button[type="submit"]').first().click();

    await expect(page.getByText('تحقق من رقم هاتفك').first()).toBeVisible();
    await expect(page.getByText('+2010****5544')).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/03-register-whatsapp-otp-step.png`,
      fullPage: true,
    });

    // Click "تعديل رقم الهاتف" returns cleanly preserving form state
    await page.getByRole('button', { name: /تعديل رقم الهاتف/ }).click();
    await expect(page.locator('#reg-phone')).toHaveValue('01099665544');
    await page.unrouteAll();

    // 4. Test Recovery & Student Settings Phone Card
    await page.route('**/api/v1/auth/providers', async (route) => {
      const resp = await route.fetch();
      const json = await resp.json();
      await route.fulfill({
        status: resp.status(),
        contentType: 'application/json',
        body: JSON.stringify({
          ...json,
          whatsappOtp: {
            ...(json.whatsappOtp || {}),
            enabled: true,
            verifyAddedPhone: true,
            verifyPhoneChange: true,
            enablePasswordRecovery: true,
            enablePasswordlessLogin: true,
            optionalVerifyForGoogleUsers: true,
          },
        }),
      });
    });

    await page.goto('/login');
    await expect(page.getByRole('tab', { name: /واتساب OTP/ })).toBeVisible();

    await page.goto('/recovery');
    await page.fill('#rec-phone', '01000000201');
    await page.getByRole('button', { name: /متابعة خيارات الاسترداد/ }).click();
    await expect(page.getByRole('button', { name: /واتساب \(OTP\)/ })).toBeVisible();

    await page.unrouteAll();

    // Verify existing student login & profile phone settings card works
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/);
    await page.goto('/student/settings');
    await expect(page.getByText('رقم الهاتف والتحقق عبر واتساب')).toBeVisible();
    await expect(page.getByText('+201000000201').first()).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/04-student-settings-phone-whatsapp.png`,
      fullPage: true,
    });

    expect(pageErrors).toEqual([]);
  });
});
