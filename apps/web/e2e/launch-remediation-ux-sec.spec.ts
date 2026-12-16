import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const EVIDENCE_OUT = path.resolve(
  __dirname,
  '../../../docs/launch-remediation/evidence/web-ux-perf-remediation.json',
);

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
}

async function logoutViaApi(page: Page) {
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

test.describe('BOSLA Launch Remediation Security, RBAC, SSR Middleware, CMS & Core Web Vitals E2E', () => {
  test('1. Security headers (CSP, XFO, nosniff, Referrer-Policy) + Zero CSP/Console/Runtime Errors + Unauthenticated SSR Redirects', async ({
    page,
    request,
  }) => {
    const routesToCheck = ['/', '/login', '/courses', '/pricing', '/privacy'];
    const headerSummary: Record<string, Record<string, string | undefined>> = {};
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Public routes mount AuthProvider which probes GET /auth/me expecting 401 when logged out
        if (text.includes('status of 401 (Unauthorized)')) return;
        consoleErrors.push(text);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    for (const route of routesToCheck) {
      const response = await page.goto(route, { waitUntil: 'networkidle' });
      expect(response).not.toBeNull();
      expect(response!.status()).toBeLessThan(400);
      const headers = response!.headers();
      expect(headers['content-security-policy']).toBeTruthy();
      expect(headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['permissions-policy']).toBeTruthy();

      headerSummary[route] = {
        status: String(response!.status()),
        csp: headers['content-security-policy'],
        xfo: headers['x-frame-options'],
        nosniff: headers['x-content-type-options'],
        referrerPolicy: headers['referrer-policy'],
      };
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);

    // Unauthenticated protected portals must redirect server-side via middleware before HTML hydration
    for (const protectedRoute of ['/admin', '/student', '/instructor', '/seller', '/org']) {
      const res = await request.get(protectedRoute, { maxRedirects: 0 });
      expect([301, 302, 303, 307, 308]).toContain(res.status());
      const loc = res.headers()['location'] || '';
      expect(loc).toContain(protectedRoute === '/org' ? '/business-training' : '/login');
    }

    // Store initial evidence (will be merged with perf data in Test 4)
    await fs.mkdir(path.dirname(EVIDENCE_OUT), { recursive: true });
    await fs.writeFile(
      EVIDENCE_OUT,
      JSON.stringify({ generatedAt: new Date().toISOString(), headers: headerSummary }, null, 2),
      'utf8',
    );
  });

  test('2. Strict Portal & RBAC Enforcement in Browser: STUDENT blocked from /instructor & /admin, SUPPORT restricted from Finance, ACADEMY_MANAGER scoped cleanly, ADMIN revalidate OK', async ({
    page,
  }) => {
    // A. STUDENT visiting /instructor must be redirected cleanly to /student, and /admin/users shows 403
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/, { timeout: 12_000 });

    await page.goto('/instructor');
    await expect(page).toHaveURL(/\/student/, { timeout: 10_000 });

    await page.goto('/admin/users');
    await expect(page).toHaveURL(/\/student/, { timeout: 10_000 });

    const studentAdminStatus = await page.evaluate(async () => {
      const r = await fetch('/api/v1/admin/users', { credentials: 'include' });
      return r.status;
    });
    expect(studentAdminStatus).toBe(403);

    const studentRevalStatus = await page.evaluate(async () => {
      const r = await fetch('/api/revalidate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      return r.status;
    });
    expect([401, 403]).toContain(studentRevalStatus);
    await logoutViaApi(page);

    // B. SUPPORT sees support desk ONLY in sidebar (no finance, coupons, memberships, users, live-editor)
    await loginWithPhone(page, '01000000305', 'BoslaEnterprise#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 12_000 });
    await expect(page.getByRole('link', { name: /مكتب الدعم ومنح العضوية/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /المالية والطلبات/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /كوبونات الخصم/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /العضويات والاشتراكات/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /المستخدمون والصلاحيات/ })).toHaveCount(0);
    await logoutViaApi(page);

    // C. ACADEMY_MANAGER allowed /admin/courses, denied /admin/users & /api/v1/admin/users
    await loginWithPhone(page, '01000000301', 'BoslaEnterprise#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 12_000 });
    await page.goto('/admin/courses');
    await expect(page.getByText(/إدارة جميع الكورسات/).first()).toBeVisible({ timeout: 10_000 });
    const managerCoursesStatus = await page.evaluate(async () => {
      const r = await fetch('/api/v1/admin/courses', { credentials: 'include' });
      return r.status;
    });
    expect(managerCoursesStatus).toBe(200);

    await page.goto('/admin/users');
    await expect(page.getByText('ليس لديك صلاحية للوصول إلى هذا القسم')).toBeVisible({ timeout: 10_000 });
    const managerUsersStatus = await page.evaluate(async () => {
      const r = await fetch('/api/v1/admin/users', { credentials: 'include' });
      return r.status;
    });
    expect(managerUsersStatus).toBe(403);
    await logoutViaApi(page);

    // D. ADMIN allowed /api/revalidate with empty/valid body
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 12_000 });
    const adminRevalStatus = await page.evaluate(async () => {
      const r = await fetch('/api/revalidate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: ['/'] }),
      });
      return r.status;
    });
    expect(adminRevalStatus).toBe(200);
    await logoutViaApi(page);
  });

  test('3. Admin CMS Page Body Editing (/admin/cms -> /privacy) persists to DB & strips <script> XSS payloads', async ({
    page,
  }) => {
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 12_000 });

    await page.goto('/admin/cms');
    await expect(page.getByText(/صفحات الموقع التعريفية/)).toBeVisible({ timeout: 10_000 });

    const privacyCard = page.locator('div.rounded-xl', { hasText: '/privacy' }).first();
    await expect(privacyCard).toBeVisible();
    await privacyCard.getByRole('button', { name: 'تعديل بيانات الصفحة' }).click();

    const modal = page.locator('dialog[open]');
    await expect(modal).toBeVisible();
    const originalBody = await modal.locator('#pg-body-ar').inputValue();

    const marker = `سياسة حماية بيانات المتدربين المحدّثة عبر CMS (${Date.now()})`;
    const xssPayload = `${marker}\n<script>window.__boslaXssTriggered=true;</script>`;
    await modal.locator('#pg-body-ar').fill(xssPayload);
    await modal.getByRole('button', { name: 'حفظ التغييرات' }).click();
    await expect(page.getByText('تم تحديث بيانات الصفحة بنجاح').first()).toBeVisible();

    // Visit public /privacy -> verify updated text renders & script tag is stripped
    await logoutViaApi(page);
    await page.goto('/privacy', { waitUntil: 'networkidle' });
    await expect(page.getByText(marker)).toBeVisible();
    const xssCheck = await page.evaluate(() => ({
      triggered: Boolean((window as any).__boslaXssTriggered),
      hasInlineScriptText: (document.querySelector('main')?.innerHTML || '').includes('__boslaXssTriggered'),
    }));
    expect(xssCheck.triggered).toBe(false);
    expect(xssCheck.hasInlineScriptText).toBe(false);

    // Restore clean original privacy body via Admin UI
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 12_000 });
    await page.goto('/admin/cms');
    await page.locator('div.rounded-xl', { hasText: '/privacy' }).first().getByRole('button', { name: 'تعديل بيانات الصفحة' }).click();
    await page.locator('dialog[open] #pg-body-ar').fill(originalBody || '');
    await page.locator('dialog[open]').getByRole('button', { name: 'حفظ التغييرات' }).click();
    await expect(page.getByText('تم تحديث بيانات الصفحة بنجاح').first()).toBeVisible();
    await logoutViaApi(page);
  });

  test('4. Core Web Vitals, RTL Overflow Check (Desktop + Mobile), and Clean Evidence Output', async ({
    page,
  }) => {
    const perfRoutes = ['/', '/courses', '/pricing'];
    const perfResults: Record<string, any> = {};

    for (const route of perfRoutes) {
      await page.setViewportSize({ width: 1280, height: 840 });
      await page.addInitScript(() => {
        (window as any).__boslaMetrics = { lcp: 0, cls: 0 };
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const last = entries[entries.length - 1];
          if (last) (window as any).__boslaMetrics.lcp = Math.round(last.startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as any[]) {
            if (!entry.hadRecentInput) {
              (window as any).__boslaMetrics.cls += entry.value;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });

      await page.goto(route, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);

      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        return {
          ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
          domInteractiveMs: nav ? Math.round(nav.domInteractive) : null,
          loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
          lcpMs: (window as any).__boslaMetrics?.lcp ?? null,
          cls: Number(((window as any).__boslaMetrics?.cls ?? 0).toFixed(4)),
          desktopOverflow:
            document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
          dir: document.documentElement.getAttribute('dir'),
        };
      });

      expect(metrics.dir).toBe('rtl');
      expect(metrics.desktopOverflow).toBe(false);
      expect(metrics.cls).toBeLessThan(0.25);

      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(200);
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      );
      expect(mobileOverflow).toBe(false);

      perfResults[route] = { ...metrics, mobileOverflow };
    }

    let existing: Record<string, any> = {};
    try {
      existing = JSON.parse(await fs.readFile(EVIDENCE_OUT, 'utf8'));
    } catch {
      existing = {};
    }
    await fs.mkdir(path.dirname(EVIDENCE_OUT), { recursive: true });
    await fs.writeFile(
      EVIDENCE_OUT,
      JSON.stringify(
        {
          ...existing,
          perfUpdatedAt: new Date().toISOString(),
          performance: perfResults,
        },
      null,
      2,
    ),
    'utf8',
    );
  });

  test('5. Redesigned Login UX/RTL/Visual Audit: Desktop 45/55 split (form right), Mobile compact top image, Password toggle, Email tab, Invalid-login error, and Visual captures', async ({
    page,
  }) => {
    const shotDir =
      'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/login-redesign';
    await fs.mkdir(shotDir, { recursive: true });

    // Desktop 1280x800 RTL split check
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    const desktopLayout = await page.evaluate(() => {
      const formPanel = document.querySelector('[data-testid="login-form-panel"]') as HTMLElement | null;
      const visualPanel = document.querySelector('[data-testid="login-visual-panel"]') as HTMLElement | null;
      const img = visualPanel?.querySelector('img') as HTMLImageElement | null;
      const formBox = formPanel?.getBoundingClientRect();
      const visualBox = visualPanel?.getBoundingClientRect();
      const h1 = formPanel?.querySelector('h1');
      const submitBtn = Array.from(formPanel?.querySelectorAll('button[type="submit"]') || [])[0] as
        | HTMLButtonElement
        | undefined;
      return {
        vw: window.innerWidth,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        formRect: formBox ? { x: formBox.x, y: formBox.y, width: formBox.width, height: formBox.height } : null,
        visualRect: visualBox
          ? { x: visualBox.x, y: visualBox.y, width: visualBox.width, height: visualBox.height }
          : null,
        visualTextContent: (visualPanel?.innerText || '').trim(),
        imgComplete: Boolean(img?.complete),
        imgNaturalWidth: img?.naturalWidth ?? 0,
        h1Text: (h1?.textContent || '').trim(),
        formBg: formPanel ? getComputedStyle(formPanel).backgroundColor : null,
        btnBg: submitBtn ? getComputedStyle(submitBtn).backgroundColor : null,
      };
    });

    expect(desktopLayout.overflowX).toBe(false);
    expect(desktopLayout.h1Text).toBe('تسجيل الدخول');
    expect(desktopLayout.visualTextContent).toBe('');
    expect(desktopLayout.imgComplete).toBe(true);
    expect(desktopLayout.imgNaturalWidth).toBeGreaterThan(1000);
    expect(desktopLayout.formRect && desktopLayout.visualRect).toBeTruthy();
    // In RTL desktop, form sits on the right (higher X coordinate) ~45%, image on left ~55%
    expect(desktopLayout.formRect!.x).toBeGreaterThan(desktopLayout.visualRect!.x);
    expect(desktopLayout.formRect!.width / desktopLayout.vw).toBeGreaterThan(0.42);
    expect(desktopLayout.formRect!.width / desktopLayout.vw).toBeLessThan(0.48);
    expect(desktopLayout.visualRect!.width / desktopLayout.vw).toBeGreaterThan(0.52);
    expect(desktopLayout.visualRect!.width / desktopLayout.vw).toBeLessThan(0.58);
    // Primary navy #0C1444 -> rgb(12, 20, 68), Royal purple #5E22DC -> rgb(94, 34, 220)
    expect(desktopLayout.formBg).toBe('rgb(12, 20, 68)');
    expect(desktopLayout.btnBg).toBe('rgb(94, 34, 220)');

    await page.screenshot({ path: path.join(shotDir, '01-login-desktop-1280x800.png') });

    // Wide Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(shotDir, '02-login-desktop-1440x900.png') });

    // Test Show/Hide password toggle, Email switch tab, and error message visibility
    await page.fill('#login-pass', 'SecretPass#1');
    const toggleBtn = page.getByRole('button', { name: 'إظهار كلمة المرور' });
    await toggleBtn.click();
    await expect(page.locator('#login-pass')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'إخفاء كلمة المرور' }).click();
    await expect(page.locator('#login-pass')).toHaveAttribute('type', 'password');

    await page.getByRole('tab', { name: 'البريد الموثّق' }).click();
    await expect(page.locator('#login-email')).toBeVisible();
    await page.getByRole('tab', { name: 'رقم الموبايل' }).click();
    await page.fill('#login-phone', '01099999999');
    await page.fill('#login-pass', 'WrongPassword#999');
    await page.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(page.getByTestId('login-form-panel').getByRole('alert')).toBeVisible({
      timeout: 10_000,
    });
    await page.screenshot({ path: path.join(shotDir, '03-login-desktop-error-state.png') });

    // Mobile 390x844 vertical layout: short top image, inputs & submit visible without deep scroll
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    const mobileLayout = await page.evaluate(() => {
      const formPanel = document.querySelector('[data-testid="login-form-panel"]') as HTMLElement | null;
      const visualPanel = document.querySelector('[data-testid="login-visual-panel"]') as HTMLElement | null;
      const passInput = document.querySelector('#login-pass') as HTMLElement | null;
      const submitBtn = Array.from(formPanel?.querySelectorAll('button[type="submit"]') || [])[0] as
        | HTMLElement
        | undefined;
      return {
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        visualY: visualPanel?.getBoundingClientRect().y ?? 0,
        visualHeight: visualPanel?.getBoundingClientRect().height ?? 0,
        formY: formPanel?.getBoundingClientRect().y ?? 0,
        passBottom: passInput?.getBoundingClientRect().bottom ?? 9999,
        submitBottom: submitBtn?.getBoundingClientRect().bottom ?? 9999,
      };
    });
    expect(mobileLayout.overflowX).toBe(false);
    expect(mobileLayout.visualY).toBeLessThan(mobileLayout.formY);
    expect(mobileLayout.visualHeight).toBeLessThanOrEqual(200);
    expect(mobileLayout.submitBottom).toBeLessThanOrEqual(844);
    await page.screenshot({ path: path.join(shotDir, '04-login-mobile-390x844.png') });

    // Short Mobile 375x667 viewport
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(150);
    const shortMobileBottom = await page.evaluate(() => {
      const btn = document.querySelector('button[type="submit"]') as HTMLElement | null;
      return {
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        submitBottom: btn?.getBoundingClientRect().bottom ?? 9999,
      };
    });
    expect(shortMobileBottom.overflowX).toBe(false);
    expect(shortMobileBottom.submitBottom).toBeLessThanOrEqual(667);
    await page.screenshot({ path: path.join(shotDir, '05-login-mobile-short-375x667.png') });
  });
});
