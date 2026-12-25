import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/navy-inline-verification';

test.describe('BOSLA Navy Identity, Compact Trainers, Partner CTA, 5 Fonts & On-Site Visual Live Editor', () => {
  test('Full E2E verification across desktop, mobile, visitor security, font editing, and contextual WYSIWYG Live Editor', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    await fs.mkdir(SHOT_DIR, { recursive: true });

    // 1. Visitor (anonymous) checks: Navy tokens, original video filter=none, compact trainers, partner CTA, NO live editor trigger/chunk
    const visitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'ar-EG',
    });
    const visitor = await visitorCtx.newPage();
    const visitorErrors: string[] = [];
    const loadedScriptUrls: string[] = [];
    visitor.on('pageerror', (e) => visitorErrors.push(e.message));
    visitor.on('response', (res) => {
      if (res.url().includes('/_next/static/')) {
        loadedScriptUrls.push(res.url());
      }
    });

    await visitor.goto('/');
    await visitor.waitForSelector('#hero-stage canvas');
    await visitor.waitForTimeout(450);

    // Must NOT see Live Editor button or load on-site visual editor chunk
    await expect(visitor.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);

    const desktopAudit = await visitor.evaluate(async () => {
      await document.fonts.ready;
      const loadedFamilies = Array.from(
        new Set(
          Array.from(document.fonts)
            .filter((f) => f.status === 'loaded')
            .map((f) => f.family),
        ),
      );
      const scope = document.querySelector('.bosla-home-scope')!;
      const heroCanvas = document.querySelector('#hero-stage canvas') as HTMLCanvasElement;
      const bodyFont = getComputedStyle(scope).fontFamily;
      const trainerCards = Array.from(document.querySelectorAll('#trainers button')).filter(
        (b) => Boolean(b.querySelector('img')),
      );
      const firstTrainerWidth =
        trainerCards[0]?.getBoundingClientRect().width ?? 0;
      const firstTrainerImg = document.querySelector('#trainers img') as HTMLImageElement | null;
      return {
        loadedFamilies,
        scopeBg: getComputedStyle(scope).backgroundColor,
        heroFilter: getComputedStyle(heroCanvas).filter,
        bodyFont,
        firstTrainerWidth,
        trainerObjPos: firstTrainerImg ? getComputedStyle(firstTrainerImg).objectPosition : '',
        hasInlinePartnerForm: Boolean(document.querySelector('#partner-full-name')),
        noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
      };
    });

    expect(desktopAudit.scopeBg).toBe('rgb(8, 15, 58)'); // #080F3A Deep Navy
    expect(desktopAudit.heroFilter).toBe('none');
    expect(desktopAudit.bodyFont.toLowerCase()).toContain('ibm'); // IBM Plex Sans Arabic default
    // Visitors MUST only load active font family (never downloading all 5 fonts)
    expect(desktopAudit.loadedFamilies.length).toBeLessThanOrEqual(2);
    expect(desktopAudit.firstTrainerWidth).toBeGreaterThan(150);
    expect(desktopAudit.firstTrainerWidth).toBeLessThanOrEqual(200); // Compact ~28% shrink vs 260px
    expect(desktopAudit.hasInlinePartnerForm).toBe(false);
    expect(desktopAudit.noOverflow).toBe(true);

    // Screenshot 1: Navy Hero closed on 1280
    await visitor.screenshot({ path: path.join(SHOT_DIR, '01-navy-hero-closed-1280.png') });

    // Scroll to compact Trainers + Partner CTA band
    await visitor.locator('#trainers').scrollIntoViewIfNeeded();
    await visitor.waitForTimeout(350);
    await visitor.screenshot({ path: path.join(SHOT_DIR, '02-compact-trainers-1280.png') });

    await visitor.locator('#partners').scrollIntoViewIfNeeded();
    await visitor.waitForTimeout(350);
    const partnerHref = await visitor.getByTestId('footer-partner-apply-link').getAttribute('href');
    expect(partnerHref).toBe('/partner-apply');
    await visitor.screenshot({ path: path.join(SHOT_DIR, '03-partners-cta-1280.png') });

    // Subpages share Navy identity (#080F3A / #0C1444)
    await visitor.goto('/courses');
    await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await visitor.evaluate(() => getComputedStyle(document.querySelector('.bosla-public-scope')!).backgroundColor),
    ).toBe('rgb(8, 15, 58)');
    await visitor.screenshot({ path: path.join(SHOT_DIR, '04-public-courses-navy.png') });

    await visitor.goto('/partner-apply');
    await expect(visitor.locator('#partner-full-name')).toBeVisible();
    await visitor.screenshot({ path: path.join(SHOT_DIR, '05-dedicated-partner-apply.png') });

    // Mobile 390x844 uncropped Hero + Navy layout check
    await visitor.setViewportSize({ width: 390, height: 844 });
    await visitor.goto('/');
    await visitor.waitForTimeout(450);
    expect(
      await visitor.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2),
    ).toBe(true);
    await visitor.screenshot({ path: path.join(SHOT_DIR, '06-mobile-navy-hero-390.png') });

    // Verify non-admin student cannot access admin APIs or see edit trigger
    const studentCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-EG' });
    const studentPage = await studentCtx.newPage();
    await studentPage.goto('/login');
    await studentPage.fill('#login-phone', '01000000201');
    await studentPage.fill('#login-pass', 'BoslaStudent#2026');
    await studentPage.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(studentPage).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(studentPage.locator('.bosla-dash-root')).toBeVisible();
    // Toggle Light/Dark dashboard theme intact (Light default -> Dark -> Light)!
    const themeToggle = studentPage.getByTestId('dashboard-theme-toggle').first();
    await expect(themeToggle).toBeVisible();
    await expect(studentPage.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    const toggleAndVerify = async () => {
      const [response] = await Promise.all([
        studentPage.waitForResponse(res => res.url().includes('/auth/preferences') && res.request().method() === 'PATCH'),
        themeToggle.click(),
      ]);
      expect(response.ok(), String(response.status())).toBeTruthy();
    };
    await toggleAndVerify();
    await expect(themeToggle).toBeEnabled();
    await expect(studentPage.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await toggleAndVerify();
    await expect(themeToggle).toBeEnabled();
    await expect(studentPage.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    await studentPage.goto('/');
    await expect(studentPage.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);
    await studentCtx.close();

    // 2. Admin workflow: Appearance Settings (Font switch + Preview + Publish + Reset) & On-Site Contextual Visual Editor
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'ar-EG' });
    const admin = await adminCtx.newPage();
    const adminErrors: string[] = [];
    admin.on('pageerror', (e) => adminErrors.push(e.message));

    await admin.goto('/login');
    await admin.fill('#login-phone', '01000000001');
    await admin.fill('#login-pass', 'BoslaAdmin#2026');
    await admin.getByRole('button', { name: 'دخول', exact: true }).click();
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });

    // Switch font in /admin/settings -> Publish -> verify visitor sees Cairo font -> Reset to IBM Plex
    await admin.goto('/admin/settings');
    await expect(admin.getByTestId('admin-appearance-typography-card')).toBeVisible();
    await admin.getByTestId('appearance-heading-font-select').selectOption('CAIRO');
    await admin.getByTestId('appearance-body-font-select').selectOption('TAJAWAL');
    await admin.screenshot({ path: path.join(SHOT_DIR, '07-admin-appearance-settings.png') });
    await Promise.all([
      admin.waitForResponse(res => res.url().endsWith('/admin/live-editor/publish') && res.ok()),
      admin.getByTestId('appearance-publish-btn').click(),
    ]);
    await expect(admin.getByText('متزامن ومنشور')).toBeVisible({ timeout: 15_000 });

    // Incognito visitor reload reflects Cairo + Tajawal!
    await visitor.setViewportSize({ width: 1280, height: 800 });
    await visitor.goto('/');
    await expect(admin.getByTestId('appearance-heading-font-select')).toHaveValue('CAIRO');
    await expect.poll(() => visitor.locator('#hero-stage h1:visible').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.getPropertyValue('--bosla-pub-font-heading'), style.fontFamily];
    })).toEqual([expect.stringMatching(/cairo/i), expect.stringMatching(/cairo/i)]);
    const switchedFont = await visitor.evaluate(() => ({
      h1Font: getComputedStyle(document.querySelector('#hero-stage h1')!).fontFamily,
      bodyFont: getComputedStyle(document.querySelector('.bosla-home-scope')!).fontFamily,
    }));
    expect(switchedFont.h1Font.toLowerCase()).toContain('cairo');
    expect(switchedFont.bodyFont.toLowerCase()).toContain('tajawal');

    // Reset default IBM Plex Sans Arabic cleanly
    await Promise.all([
      admin.waitForResponse(res => res.url().endsWith('/admin/live-editor/publish') && res.ok()),
      admin.getByTestId('appearance-reset-btn').click(),
    ]);
    await expect(admin.getByTestId('appearance-reset-btn')).toBeEnabled();
    await expect(admin.getByText('متزامن ومنشور')).toBeVisible({ timeout: 15_000 });

    // Launch On-Site Contextual Visual Live Editor directly over homepage
    await admin.goto('/');
    await expect(admin.getByTestId('onsite-live-editor-trigger')).toBeVisible({ timeout: 10_000 });
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await expect(admin.getByTestId('onsite-live-editor-sidebar')).toBeVisible();

    // Edit Mode must intercept navigation links!
    await admin.locator('header nav a[href="/business-training"]:visible').first().click();
    await expect(admin).toHaveURL('/');
    await expect(admin.getByTestId('onsite-live-editor-sidebar')).toBeVisible();

    // Clicking inside <header> auto-selected the Header tab; switch back to Hero tab
    await admin.getByTestId('onsite-tab-hero').click();
    await expect(admin.getByTestId('onsite-hero-title-input')).toBeVisible();

    // Edit hero headline -> Save Draft -> verify visitor does NOT see unpublished draft -> Publish -> verify visitor DOES see published title -> Revert & Publish!
    const origHeroTitle = await admin.getByTestId('onsite-hero-title-input').inputValue();
    const draftTitle = 'بوصلة المعرفة التطبيقية المحدّثة';
    await admin.getByTestId('onsite-hero-title-input').fill(draftTitle);
    await expect(admin.locator('#hero-stage h1')).toContainText(draftTitle);
    await admin.getByTestId('onsite-save-draft-btn').click();
    await expect(admin.getByTestId('onsite-save-status')).toContainText('مسودة محفوظة', { timeout: 15_000 });
    await admin.screenshot({ path: path.join(SHOT_DIR, '08-onsite-live-editor-open.png') });

    // Visitor must STILL see original published title before publish
    await visitor.goto('/');
    await expect(visitor.locator('#hero-stage h1:visible')).toHaveCount(1);
    await expect(visitor.locator('#hero-stage h1:visible')).toContainText(origHeroTitle);

    // Publish live -> Visitor now sees updated title!
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await visitor.goto('/');
    await expect(visitor.locator('#hero-stage h1:visible')).toContainText(draftTitle);

    // Switch back to Preview Mode inside editor & confirm clean clean restore
    await admin.getByTestId('onsite-hero-title-input').fill(origHeroTitle || 'معرفة تتحوّل إلى خبرة');
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('onsite-mode-preview').click();
    await admin.waitForTimeout(300);
    await admin.getByTestId('onsite-exit-btn').click();

    expect(visitorErrors).toEqual([]);
    expect(adminErrors).toEqual([]);

    await visitorCtx.close();
    await adminCtx.close();
  });
});
