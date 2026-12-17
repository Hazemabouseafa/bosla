import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('guest admin requests redirect before rendering any admin page', async ({ request }) => {
  for (const path of ['/admin', '/admin/users', '/admin/memberships', '/admin/audit', '/admin/test.csv']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const target = new URL(res.headers().location, res.url());
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('next')).toBe(path);
    expect(await res.text()).not.toContain('<html');
  }
});

test('admin can correct a validation error and save a quarterly plan', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/memberships');
  await page.getByRole('button', { name: /إضافة باقة عضوية جديدة|Add Membership Plan/ }).click();
  await page.fill('#pl-name', 'اختبار الباقة ربع السنوية');
  await page.selectOption('#pl-interval', 'QUARTERLY');
  await page.fill('#pl-price', '1190');
  await page.fill('#pl-slug', 'quarterly-e2e-' + Date.now());
  await page.fill('#pl-desc', 'abc');
  const form = page.locator('form:has(#pl-price)');
  await form.locator('button[type=submit]').click();
  await expect(form.getByRole('alert')).toBeVisible();
  await page.fill('#pl-desc', 'اختبار دورة فوترة ثلاثة أشهر');
  const response = page.waitForResponse(r => r.url().endsWith('/admin/membership-plans') && r.request().method() === 'POST');
  await form.locator('button[type=submit]').click();
  const saved = await response;
  expect(saved.ok()).toBeTruthy();
  expect(saved.request().postDataJSON()).toMatchObject({ interval: 'QUARTERLY', priceCents: 119000 });
  await expect(form).toBeHidden();
});
