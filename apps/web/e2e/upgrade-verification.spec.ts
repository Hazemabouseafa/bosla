import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/screenshots';

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByTestId('login-form-panel').locator('button[type="submit"]').click();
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

async function assertNoHorizontalOverflow(page: Page) {
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
  );
  expect(noOverflow).toBe(true);
}

test.describe('BOSLA Upgrade Verification — AuthSplitLayout, Light Mode Portals, Modular Live Editor & Full AR/EN i18n', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
  });

  test('1. /register & /login share unified AuthSplitLayout (45/55 clean photo, unchecked terms, password toggles, mobile parity)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 840 });

    await page.goto('/login');
    await expect(page.getByTestId('login-form-panel')).toBeVisible();
    await expect(page.getByTestId('login-visual-panel')).toBeVisible();
    const loginVisualText = (await page.getByTestId('login-visual-panel').innerText()).trim();
    expect(loginVisualText).toBe('');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '02-login-desktop-ar-rtl.png') });

    await page.goto('/register');
    await expect(page.getByTestId('register-form-panel')).toBeVisible();
    await expect(page.getByTestId('register-visual-panel')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'إنشاء حساب', exact: true })).toBeVisible();

    const registerGeometry = await page.evaluate(() => {
      const form = document.querySelector('[data-testid="register-form-panel"]')!.getBoundingClientRect();
      const vis = document.querySelector('[data-testid="register-visual-panel"]')!.getBoundingClientRect();
      return {
        formWidthPct: (form.width / window.innerWidth) * 100,
        visWidthPct: (vis.width / window.innerWidth) * 100,
        visText: (document.querySelector('[data-testid="register-visual-panel"]') as HTMLElement).innerText.trim(),
        // In RTL on desktop: 45% form is on the right edge (higher X), 55% photo is on the left edge
        formOnRight: form.left > vis.left,
      };
    });
    expect(registerGeometry.formWidthPct).toBeGreaterThan(42);
    expect(registerGeometry.formWidthPct).toBeLessThan(48);
    expect(registerGeometry.visWidthPct).toBeGreaterThan(52);
    expect(registerGeometry.visWidthPct).toBeLessThan(58);
    expect(registerGeometry.visText).toBe('');
    expect(registerGeometry.formOnRight).toBe(true);

    // Terms & Privacy checkboxes must NOT be pre-checked
    const regChecks = page.locator('form input[type="checkbox"]');
    expect(await regChecks.count()).toBe(2);
    expect(await regChecks.nth(0).isChecked()).toBe(false);
    expect(await regChecks.nth(1).isChecked()).toBe(false);

    await page.fill('#reg-name','طالب تجربة التسجيل');
    await page.fill('#reg-phone','01000000201');
    // Password reveal toggle must toggle input type
    await expect(page.locator('#reg-pass')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: /إظهار كلمة المرور/ }).first().click();
    await expect(page.locator('#reg-pass')).toHaveAttribute('type', 'text');

    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '01-register-desktop-ar-rtl.png') });

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId('register-visual-panel')).toBeVisible();
    await expect(page.getByTestId('register-form-panel')).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '03-register-mobile-ar.png') });
  });

  test('2. Dashboard Light Mode default (#F5F7FC/#FFFFFF/#0C1444), zero dark flash on reload, dark toggle & .bosla-preserve-dark isolation', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();

    // Public storefront must stay Deep Navy even cleanly isolated
    await page.goto('/courses');
    const pubBg = await page.evaluate(
      () => getComputedStyle(document.querySelector('.bosla-public-scope')!).backgroundColor,
    );
    expect(pubBg).toBe('rgb(8, 15, 58)');

    // Admin logs in -> defaults to Light Mode immediately
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
    await expect(page.locator('.bosla-dash-root')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/جاري تحميل لوحة التحكم الإدارية/)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('admin-overview-section')).toBeVisible({ timeout: 15_000 }).catch(async () => {
      await expect(page.locator('header h1')).toBeVisible({ timeout: 15_000 });
    });
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');

    const adminColors = await page.evaluate(() => {
      const root = document.querySelector('.bosla-dash-root')!;
      const style = getComputedStyle(root);
      return {
        bg: style.backgroundColor,
        color: style.color,
        filter: style.filter,
      };
    });
    expect(adminColors.bg).toBe('rgb(245, 247, 252)'); // #F5F7FC
    expect(adminColors.color).toBe('rgb(12, 20, 68)'); // #0C1444
    expect(adminColors.filter).toBe('none');

    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '04-admin-overview-light-ar.png') });

    // Admin Settings preview isolates dark storefront specimen via .bosla-preserve-dark
    await page.goto('/admin/settings');
    await expect(page.getByTestId('admin-appearance-typography-card')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('appearance-font-specimen-preview')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(300);
    const specimenStyle = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="appearance-font-specimen-preview"]')!;
      const cardStyle = getComputedStyle(card);
      const heading = card.querySelector('h3')!;
      return {
        bg: cardStyle.backgroundColor,
        headingColor: getComputedStyle(heading).color,
        hasPreserveDark: card.classList.contains('bosla-preserve-dark'),
      };
    });
    expect(specimenStyle.hasPreserveDark).toBe(true);
    expect(specimenStyle.bg).not.toBe('rgb(255, 255, 255)');
    expect(specimenStyle.headingColor).toBe('rgb(255, 255, 255)');
    await page.screenshot({ path: path.join(SHOT_DIR, '05-admin-settings-light-preserve-dark.png') });

    // Reload stays Light (zero dark flash) and toggles cleanly to Dark and back to Light
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    const toggle = page.getByTestId('dashboard-theme-toggle').first();
    await toggle.click();
    await expect(toggle).toBeEnabled();
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await page.getByTestId('dashboard-theme-toggle').first().click();
    await expect(page.getByTestId('dashboard-theme-toggle').first()).toBeEnabled();
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');

    // Instructor Light Mode + overflow check
    await logoutSession(page);
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    await expect(page.getByTestId('instructor-new-course-wizard-btn')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.animate-pulse')).toHaveCount(0, { timeout: 15_000 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '07-instructor-light-ar.png') });

    // Student Light Mode + overflow check
    await logoutSession(page);
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    await expect(page.locator('.animate-pulse')).toHaveCount(0, { timeout: 15_000 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '06-student-light-ar.png') });

    await ctx.close();
  });

  test('3. Modular Live Editor: Add custom section, bilingual AR/EN edit, hero singleton lock, hide without data loss, reorder, publish -> visitor -> cleanup + RBAC', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    // RBAC check: Student sees NO trigger and gets 403 on live-editor API
    const studentCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const studentPage = await studentCtx.newPage();
    await loginWithPhone(studentPage, '01000000201', 'BoslaStudent#2026');
    await expect(studentPage).toHaveURL(/\/student/, { timeout: 15_000 });
    const studentApiStatus = await studentPage.evaluate(async () => {
      const r = await fetch('/api/v1/admin/live-editor/state?pageKey=home', { credentials: 'include' });
      return r.status;
    });
    expect(studentApiStatus).toBe(403);
    await studentPage.goto('/');
    await expect(studentPage.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);
    await studentCtx.close();

    // Admin edits modular homepage sections visually
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });

    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Open "أقسام الصفحة" tab
    await admin.getByTestId('onsite-tab-sections').click();
    await expect(admin.getByTestId('onsite-modular-sections')).toBeVisible();

    // Verify Hero singleton cannot be deleted
    await expect(admin.getByTestId('onsite-delete-sec-hero')).toHaveCount(0);

    // Add a custom Text Block section
    await admin.getByTestId('onsite-add-section-btn').click();
    await expect(admin.getByTestId('onsite-add-section-drawer')).toBeVisible();
    await admin.getByTestId('onsite-template-text_block').click();

    // Inspector should now show custom-sec-title-input; edit AR copy first
    const arCustomTitle = `قسم مخصص احترافي ${Date.now().toString().slice(-4)}`;
    const enCustomTitle = `Modular Showcase Banner ${Date.now().toString().slice(-4)}`;
    await expect(admin.getByTestId('custom-sec-title-input')).toBeVisible();
    await admin.getByTestId('custom-sec-title-input').fill(arCustomTitle);

    // Locate the newly created custom section ID
    const customSecTestId = await admin
      .locator('[data-testid^="custom-section-inspector-"]')
      .first()
      .getAttribute('data-testid');
    const customSecId = customSecTestId!.replace('custom-section-inspector-', '');

    // Return to Sections tab -> test Hide without data loss + editor preview hidden toggle
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.screenshot({ path: path.join(SHOT_DIR, '08-live-editor-sections-ar.png') });

    // Hide custom section -> disappears from normal stage, reappears when showHidden toggled!
    await admin.getByTestId(`onsite-toggle-vis-${customSecId}`).click();
    await expect(admin.getByTestId(`custom-section-${customSecId}`)).toHaveCount(0);
    await admin.getByTestId('onsite-toggle-show-hidden').click();
    await expect(admin.getByTestId(`custom-section-${customSecId}`)).toBeVisible();
    await expect(admin.getByTestId(`custom-section-${customSecId}`)).toContainText(arCustomTitle);
    await admin.getByTestId('onsite-toggle-show-hidden').click();

    // Unhide and move up one slot, then Publish AR
    await admin.getByTestId(`onsite-toggle-vis-${customSecId}`).click();
    await expect(admin.getByTestId(`custom-section-${customSecId}`)).toBeVisible();
    const moveUpBtn = admin.getByTestId(`onsite-move-up-${customSecId}`);
    if (await moveUpBtn.isEnabled()) {
      await moveUpBtn.click();
    }

    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Switch independently to EN content locale -> copy layout explicitly or author EN section cleanly -> Publish EN!
    await admin.getByTestId('onsite-content-locale-en').click();
    await expect(admin.getByTestId('onsite-active-locale-banner')).toContainText(/EN|الإنجليزية/);
    await admin.getByTestId('onsite-copy-locale-btn').click();
    await expect(admin.getByTestId('onsite-copy-locale-modal')).toBeVisible();
    await admin.getByTestId('onsite-copy-locale-confirm').click();
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId(`onsite-sec-${customSecId}`).click();
    await expect(admin.getByTestId('custom-sec-title-input')).toBeVisible();
    await admin.getByTestId('custom-sec-title-input').fill(enCustomTitle);
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Anonymous visitor sees custom section in AR and EN without layout breakage, GSAP hero stays intact
    const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const visitor = await visitorCtx.newPage();
    await visitor.goto('/');
    await expect(visitor.locator('#hero-stage')).toBeVisible();
    const visitorCustomSec = visitor.getByTestId(`custom-section-${customSecId}`);
    await expect(visitorCustomSec).toContainText(arCustomTitle);

    // Switch visitor to English -> verifies EN copy renders inside custom section
    await visitor.getByTestId('language-switcher').first().click();
    await expect(visitor.locator('html')).toHaveAttribute('lang', 'en');
    await expect(visitor.locator('html')).toHaveAttribute('dir', 'ltr');
    await visitorCustomSec.scrollIntoViewIfNeeded();
    await expect(visitorCustomSec).toContainText(enCustomTitle);
    await visitor.screenshot({ path: path.join(SHOT_DIR, '09-custom-section-visitor-en.png') });
    await visitorCtx.close();

    // Clean up custom section in BOTH EN & AR so live homepage returns cleanly to seeded state
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId(`onsite-delete-sec-${customSecId}`).click();
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('onsite-content-locale-ar').click();
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId(`onsite-delete-sec-${customSecId}`).click();
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await adminCtx.close();
  });

  test('4. Full Platform AR (RTL) <-> EN (LTR), Cookie & DB preferredLocale sync, SEO hreflang/noindex, Legal notice & Mobile zero overflow', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const page = await ctx.newPage();

    // 1. Default AR RTL + hreflang/canonical SEO tags on /
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const seoLinks = await page.evaluate(() => ({
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href'),
      hreflangAr: document.querySelector('link[rel="alternate"][hreflang="ar"]')?.getAttribute('href'),
      hreflangEn: document.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute('href'),
    }));
    expect(seoLinks.canonical).toBeTruthy();
    expect(seoLinks.hreflangAr).toContain('lang=ar');
    expect(seoLinks.hreflangEn).toContain('lang=en');

    // 2. Switch anonymous visitor to EN -> verifies LTR, persistence across reload, and no RTL flicker
    await page.getByTestId('language-switcher').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '10-homepage-en-ltr.png') });

    // EN Courses catalog
    await page.goto('/courses');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '11-courses-catalog-en-ltr.png') });

    // EN Privacy legal draft notice
    await page.goto('/privacy');
    const legalNotice = page
      .getByRole('status')
      .filter({ hasText: /draft convenience translation|pending formal legal counsel review/i });
    await expect(legalNotice).toBeVisible();

    // EN Register page in LTR desktop check
    await page.goto('/register');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { name: 'Create Account', exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '14-register-en-ltr.png') });

    // Mobile 390x844 in EN LTR
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '12-mobile-en-ltr-390.png') });
    await page.setViewportSize({ width: 1280, height: 840 });

    // Check SSR HTML noindex on private portal /support (direct SSR without login redirect)
    const supportHtmlRes = await page.request.get('/support');
    expect(await supportHtmlRes.text()).toMatch(/noindex/i);

    // Log in as Student -> existing bosla_locale='en' cookie keeps UI in EN -> test AR <-> EN DB preferredLocale roundtrip
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
    const studentHtmlRes = await page.request.get('/student');
    expect(await studentHtmlRes.text()).toMatch(/noindex/i);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '13-student-portal-en-light.png') });

    // Switch EN -> AR and verify DB preferredLocale === 'ar'
    const arPatch1Promise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/preferences') && res.request().method() === 'PATCH',
    );
    await page.getByTestId('language-switcher').first().click();
    await arPatch1Promise;
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const dbLocaleAr = await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      return me?.data?.user?.preferredLocale ?? me?.user?.preferredLocale;
    });
    expect(dbLocaleAr).toBe('ar');

    // Switch AR -> EN and verify DB preferredLocale === 'en'
    const enPatchPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/preferences') && res.request().method() === 'PATCH',
    );
    await page.getByTestId('language-switcher').first().click();
    await enPatchPromise;
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    const dbLocaleEn = await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      return me?.data?.user?.preferredLocale ?? me?.user?.preferredLocale;
    });
    expect(dbLocaleEn).toBe('en');

    // Clear locale cookie and reload /student -> DB preferredLocale='en' restores EN automatically
    await page.evaluate(() => {
      document.cookie = 'bosla_locale=; path=/; max-age=0';
    });
    await page.goto('/student');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    // Toggle back to AR -> persists to DB -> verify via /auth/me cleanly
    const arPatch2Promise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/preferences') && res.request().method() === 'PATCH',
    );
    await page.getByTestId('language-switcher').first().click();
    await arPatch2Promise;
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const dbLocaleAfterToggle = await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      return me?.data?.user?.preferredLocale ?? me?.user?.preferredLocale;
    });
    expect(dbLocaleAfterToggle).toBe('ar');

    await ctx.close();
  });
});
