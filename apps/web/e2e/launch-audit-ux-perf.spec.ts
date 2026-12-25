import { expect, test } from '@playwright/test';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const evidenceOutPath = path.resolve(
  __dirname,
  '../test-results-evidence/web-ux-perf-audit.json',
);

test.describe('BOSLA Launch Readiness Audit — Web Production Performance, UX, Accessibility, Headers & Live Editor Checks', () => {
  test('1. Measures production Web Vitals, bundle scripts, active fonts, RTL/Mobile layout, A11y DOM rules, security headers, CMS gaps, and /api/revalidate RBAC', async ({
    browser,
  }) => {
    const visitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const page = await visitorCtx.newPage();

    const loadedScripts: Array<{ url: string; status: number; contentLength: number }> = [];
    const loadedFonts: Array<{ url: string; status: number; contentLength: number }> = [];
    const loadedMedia: Array<{ url: string; status: number; contentLength: number }> = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', async (res) => {
      const url = res.url();
      const ct = (res.headers()['content-type'] || '').toLowerCase();
      const len = Number(res.headers()['content-length'] || 0);
      if (url.includes('/_next/static/chunks/') || ct.includes('javascript')) {
        loadedScripts.push({ url: new URL(url).pathname, status: res.status(), contentLength: len });
      } else if (url.endsWith('.woff2') || ct.includes('font')) {
        loadedFonts.push({ url: new URL(url).pathname, status: res.status(), contentLength: len });
      } else if (url.includes('/videos/') || ct.includes('video/')) {
        loadedMedia.push({ url: new URL(url).pathname, status: res.status(), contentLength: len });
      }
    });

    // Inject PerformanceObservers for LCP & CLS before initial navigation
    await page.addInitScript(() => {
      (window as any).__boslaPerf = { cls: 0, lcpMs: 0, lcpTag: '' };
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as any[]) {
            if (!entry.hadRecentInput) {
              (window as any).__boslaPerf.cls += entry.value || 0;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      } catch { (window as any).__boslaPerf.cls = null; }
      try {
        new PerformanceObserver((list) => {
          const entries = list.getEntries() as any[];
          const last = entries[entries.length - 1];
          if (last) {
            (window as any).__boslaPerf.lcpMs = last.startTime || 0;
            (window as any).__boslaPerf.lcpTag = last.element?.tagName || '';
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      } catch { (window as any).__boslaPerf.lcpMs = null; }
    });

    const homeRes = await page.goto('/', { waitUntil: 'load' });
    expect(homeRes?.status()).toBe(200);
    await page.waitForTimeout(1200);

    const webHeaders = homeRes?.headers() ?? {};
    const perfMetrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const paints = performance.getEntriesByType('paint');
      const fcp = paints.find((p) => p.name === 'first-contentful-paint');
      return {
        ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
        domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
        cls: Number(((window as any).__boslaPerf?.cls || 0).toFixed(4)),
        lcpMs: Math.round((window as any).__boslaPerf?.lcpMs || 0),
        lcpTag: (window as any).__boslaPerf?.lcpTag || '',
        domNodeCount: document.getElementsByTagName('*').length,
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        horizontalOverflowDesktop: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        bodyFontFamily: getComputedStyle(document.body).fontFamily,
      };
    });

    // Accessibility & Form/Landmarks audit on homepage
    await page.keyboard.press('Tab');
    const a11yDesktop = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img'));
      const missingAlt = imgs.filter((img) => !img.hasAttribute('alt')).length;
      const buttons = Array.from(document.querySelectorAll('button'));
      const unnamedButtons = buttons.filter((b) => {
        const txt = (b.textContent || '').trim();
        const aria = (b.getAttribute('aria-label') || b.getAttribute('aria-labelledby') || '').trim();
        return !txt && !aria;
      }).length;
      const mainCount = document.querySelectorAll('main').length;
      const h1Count = document.querySelectorAll('h1').length;
      const skipLink = document.querySelector('a.skip-to-content, a[href="#main-content"]');
      const activeTag = document.activeElement?.tagName || '';
      const activeClass = (document.activeElement as HTMLElement | null)?.className || '';
      return {
        mainCount,
        h1Count,
        hasSkipLink: Boolean(skipLink),
        firstTabTargetTag: activeTag,
        firstTabTargetClass: typeof activeClass === 'string' ? activeClass : '',
        imgCount: imgs.length,
        imgsMissingAlt: missingAlt,
        buttonCount: buttons.length,
        unnamedButtons,
      };
    });

    // Ensure Live Editor trigger/bundle NOT present for visitor
    const visitorLiveTriggerCount = await page.getByTestId('onsite-live-editor-trigger').count();
    const leakedEditorChunk = loadedScripts.some((s) =>
      /BoslaOnSiteVisualEditor|AdminLiveSiteEditor/i.test(s.url),
    );

    // Check Partner CTA link destination
    const partnerCtaHref = await page.getByTestId('footer-partner-apply-link').getAttribute('href');

    // Mobile 390x844 check on homepage
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const mobileOverflowHome = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );

    // Check /about, /privacy, /terms CMS gap (Admin saves custom bodyAr via API or DB; pages ignore bodyAr)
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto('/login', { waitUntil: 'load' });
    const loginA11y = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input, textarea, select')).filter(
        (el) => (el as HTMLInputElement).type !== 'hidden',
      );
      const unlabeledInputs = inputs.filter((el) => {
        const id = el.getAttribute('id');
        const hasLabel = id ? Boolean(document.querySelector(`label[for="${id}"]`)) : false;
        const hasAria = Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby'));
        return !hasLabel && !hasAria;
      });
      return {
        visibleInputs: inputs.length,
        unlabeledInputs: unlabeledInputs.length,
      };
    });

    // Test /api/revalidate without cookie -> 401
    const unauthRevalidateRes = await visitorCtx.request.post('/api/revalidate');

    // Login as Student and verify /api/revalidate -> 403 + /instructor route missing client redirect check
    await page.goto('/login');
    await page.getByPlaceholder(/010|رقم الهاتف|البريد الإلكتروني/i).fill('01000000201');
    await page.locator('input[type="password"]').fill('BoslaStudent#2026');
    await page.getByRole('button', {name:'دخول', exact:true}).click();
    await page.waitForURL(/\/(student|security)/, { timeout: 15_000 });
    const studentRevalidateRes = await visitorCtx.request.post('/api/revalidate');

    // Navigate to /instructor as STUDENT to check whether client redirects or leaves shell open
    await page.goto('/instructor', { waitUntil: 'load' });
    await expect(page).toHaveURL(/\/student(?:[/?#]|$)/);
    const studentOnInstructorUrl = page.url();

    // Test CMS /privacy page ignoring bodyAr
    await page.goto('/privacy', { waitUntil: 'load' });
    const privacyText = await page.locator('main').innerText();

    const output = {
      executedAt: new Date().toISOString(),
      environment: 'local-production-next-start',
      homepagePerformance: {
        ...perfMetrics,
        scriptRequestsCount: loadedScripts.length,
        totalScriptContentLengthBytes: loadedScripts.reduce((s, r) => s + r.contentLength, 0),
        fontRequestsCount: loadedFonts.length,
        loadedFonts: loadedFonts.map((f) => f.url),
        videoRequests: loadedMedia,
      },
      securityHeadersOnNextHome: {
        'content-security-policy': webHeaders['content-security-policy'] ?? null,
        'x-frame-options': webHeaders['x-frame-options'] ?? null,
        'x-content-type-options': webHeaders['x-content-type-options'] ?? null,
        'strict-transport-security': webHeaders['strict-transport-security'] ?? null,
        'referrer-policy': webHeaders['referrer-policy'] ?? null,
      },
      accessibilityAndRtl: {
        desktop: a11yDesktop,
        mobileOverflowHome,
        loginFormLabels: loginA11y,
      },
      uxAndSecurityChecks: {
        visitorLiveTriggerCount,
        leakedEditorChunk,
        partnerCtaHref,
        unauthRevalidateStatus: unauthRevalidateRes.status(),
        studentRevalidateStatus: studentRevalidateRes.status(),
        studentVisitingInstructorPageUrl: studentOnInstructorUrl,
        privacyPageRendersHardcodedTextOnly: privacyText.includes('تلتزم أكاديمية بوصلة بحماية خصوصية بيانات'),
        consoleErrorsCount: consoleErrors.length,
        pageErrorsCount: pageErrors.length,
        consoleErrors,
        pageErrors,
      },
    };

    await fs.mkdir(path.dirname(evidenceOutPath), { recursive: true });
    await fs.writeFile(evidenceOutPath, JSON.stringify(output, null, 2), 'utf8');

    expect(perfMetrics.lang).toBe('ar');
    expect(perfMetrics.dir).toBe('rtl');
    expect(perfMetrics.horizontalOverflowDesktop).toBe(false);
    expect(mobileOverflowHome).toBe(false);
    expect(visitorLiveTriggerCount).toBe(0);
    expect(leakedEditorChunk).toBe(false);
    expect(partnerCtaHref).toBe('/partner-apply');
    expect(unauthRevalidateRes.status()).toBe(401);
    expect(studentRevalidateRes.status()).toBe(403);
    expect(a11yDesktop.imgsMissingAlt).toBe(0);
    expect(pageErrors.length).toBe(0);

    await visitorCtx.close();
  });
});
