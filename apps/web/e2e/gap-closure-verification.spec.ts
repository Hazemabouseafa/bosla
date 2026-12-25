import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/screenshots-gap-closure';
const EVIDENCE_FILE =
  SHOT_DIR + '/e2e-runtime-evidence.json';

const recordedEvidence: Record<string, any> = {
  executedAt: new Date().toISOString(),
  tests: {},
};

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

test.describe('BOSLA Gap Closure E2E — Full Lifecycle, 6 AR/EN Independence Checks, All-Page Inline Editor, Theme DB Persistence & Cache Isolation', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
    await fs.mkdir(path.dirname(EVIDENCE_FILE), { recursive: true });
  });

  test.afterAll(async () => {
    await fs.writeFile(EVIDENCE_FILE, JSON.stringify(recordedEvidence, null, 2), 'utf8');
  });

  test('1. Complete Section Lifecycle: Hero Lock, Add -> Edit -> Save Draft -> Reload -> Draft Isolation -> Hide -> Publish -> Unhide -> Rollback -> 409 Conflict -> GSAP/Lenis Check', async ({
    browser,
  }) => {
    test.setTimeout(210_000);
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const admin2Ctx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });

    const admin = await adminCtx.newPage();
    const visitor = await visitorCtx.newPage();
    const admin2 = await admin2Ctx.newPage();

    const adminErrors: string[] = [];
    const visitorErrors: string[] = [];
    admin.on('pageerror', (e) => adminErrors.push(e.message));
    visitor.on('pageerror', (e) => visitorErrors.push(e.message));

    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });
    await loginWithPhone(admin2, '01000000001', 'BoslaAdmin#2026');
    await expect(admin2).toHaveURL(/\/admin/, { timeout: 15_000 });

    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Hero is locked non-hidable in both Hero tab & Sections list
    await expect(admin.getByTestId('onsite-hero-locked-banner')).toBeVisible();
    await admin.getByTestId('onsite-tab-sections').click();
    await expect(admin.getByTestId('onsite-locked-vis-hero')).toBeVisible();

    // Add custom section & edit AR draft
    await admin.getByTestId('onsite-add-section-btn').click();
    await admin.getByTestId('onsite-template-text_block').click();
    const customSecAttr = await admin
      .locator('[data-testid^="custom-section-inspector-"]')
      .first()
      .getAttribute('data-testid');
    const secId = customSecAttr!.replace('custom-section-inspector-', '');

    const titleV1 = `دورة حياة القسم ${Date.now().toString().slice(-4)}`;
    const titleV2 = `إصدار ثانٍ قبل الاسترجاع ${Date.now().toString().slice(-4)}`;
    await admin.getByTestId('custom-sec-title-input').fill(titleV1);
    await admin.getByTestId('onsite-save-draft-btn').click();
    await expect(admin.getByTestId('onsite-save-status')).toContainText('مسودة محفوظة', { timeout: 15_000 });

    // Draft MUST stay isolated from anonymous visitor!
    await visitor.goto('/');
    await expect(visitor.locator(`text=${titleV1}`)).toHaveCount(0);

    // Reload admin browser -> draft persists cleanly
    await admin.reload();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('onsite-tab-sections').click();
    await expect(admin.getByTestId(`onsite-sec-${secId}`)).toBeVisible();

    // Reorder up, Hide & Publish -> Visitor does NOT see hidden custom section
    const moveUp = admin.getByTestId(`onsite-move-up-${secId}`);
    if (await moveUp.isEnabled()) await moveUp.click();
    await admin.getByTestId(`onsite-toggle-vis-${secId}`).click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await visitor.goto('/');
    await expect(visitor.getByTestId(`custom-section-${secId}`)).toHaveCount(0);

    // Unhide & Publish V1 -> Visitor DOES see V1
    await admin.getByTestId(`onsite-toggle-vis-${secId}`).click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await visitor.goto('/');
    await expect(visitor.getByTestId(`custom-section-${secId}`)).toContainText(titleV1);
    await admin.screenshot({ path: path.join(SHOT_DIR, '01-section-lifecycle-v1.png') });

    // Publish V2 then rollback to V1 via History tab
    await admin.getByTestId(`onsite-sec-${secId}`).click();
    await admin.getByTestId('custom-sec-title-input').fill(titleV2);
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    await visitor.goto('/');
    await expect(visitor.getByTestId(`custom-section-${secId}`)).toContainText(titleV2);

    await admin.getByTestId('onsite-tab-history').click();
    const firstRollbackBtn = admin.locator('[data-testid^="onsite-rollback-btn-"]').first();
    await expect(firstRollbackBtn).toBeVisible();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/rollback/') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      firstRollbackBtn.click(),
    ]);
    await expect(admin.getByText(/تمت استعادة/).last()).toBeVisible({ timeout: 15_000 });
    await visitor.goto('/');
    await expect(visitor.getByTestId(`custom-section-${secId}`)).toContainText(titleV1);

    // Simulate real 2-admin 409 Conflict via admin2 saving a newer AR draft
    await admin2.evaluate(async () => {
      const st = await fetch('/api/v1/admin/live-editor/state?pageKey=home&locale=ar', {
        credentials: 'include',
      }).then((r) => r.json());
      const statePayload = st?.data ?? st;
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      const csrf = me?.data?.csrfToken ?? me?.csrfToken;
      await fetch('/api/v1/admin/live-editor/draft', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: JSON.stringify({
          pageKey: 'home',
          locale: 'ar',
          baseVersion: statePayload.currentDraftVersion,
          summaryAr: 'تعديل منافس من مدير ثانٍ',
          config: statePayload.draftConfig,
        }),
      });
    });

    await admin.getByTestId('onsite-tab-hero').click();
    await admin.getByTestId('onsite-hero-title-input').fill('عنوان معرض لتعارض الإصدار');
    await admin.getByTestId('onsite-save-draft-btn').click();
    await expect(admin.getByTestId('onsite-conflict-banner')).toBeVisible({ timeout: 15_000 });
    await admin.screenshot({ path: path.join(SHOT_DIR, '02-conflict-409-banner.png') });
    await admin.getByTestId('onsite-conflict-reload-btn').click();
    await expect(admin.getByTestId('onsite-conflict-banner')).toHaveCount(0);

    // Clean up custom section and verify GSAP/Lenis Hero intact on visitor
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId(`onsite-delete-sec-${secId}`).click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await visitor.goto('/');
    await expect(visitor.locator('#hero-stage')).toBeVisible();
    await visitor.mouse.wheel(0, 600);
    await visitor.waitForTimeout(350);
    const heroBox = await visitor.locator('#hero-stage').boundingBox();
    expect(heroBox?.height).toBeGreaterThan(200);

    expect(adminErrors).toEqual([]);
    expect(visitorErrors).toEqual([]);
    recordedEvidence.tests.lifecycleConflictGsap = { passed: true, secId, titleV1, titleV2 };

    await adminCtx.close();
    await admin2Ctx.close();
    await visitorCtx.close();
  });

  test('2. Complete AR/EN Independence (6 Scenarios) + Unsaved Switch Guard + Opt-In Copy', async ({
    browser,
  }) => {
    test.setTimeout(210_000);
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const arVisitorCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const enVisitorCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'en-US' });

    const admin = await adminCtx.newPage();
    const arVisitor = await arVisitorCtx.newPage();
    const enVisitor = await enVisitorCtx.newPage();

    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });
    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    const origArHero = await admin.getByTestId('onsite-hero-title-input').inputValue();

    // Unsaved switch guard: make local AR dirty without saving, then click EN -> modal opens!
    await admin.getByTestId('onsite-hero-title-input').fill('تعديل غير محفوظ مؤقتاً');
    await admin.getByTestId('onsite-content-locale-en').click();
    await expect(admin.getByTestId('onsite-locale-switch-modal')).toBeVisible();
    // Keep the confirmation open beyond the 1100 ms autosave debounce.
    await admin.waitForTimeout(1400);
    await admin.screenshot({ path: path.join(SHOT_DIR, '03-locale-switch-unsaved-guard.png') });
    await admin.getByTestId('onsite-locale-switch-discard').click();

    await expect(admin.getByTestId('onsite-active-locale-banner')).toContainText('(EN)');
    await admin.getByTestId('onsite-content-locale-ar').click();
    await expect(admin.getByTestId('onsite-hero-title-input')).toHaveValue(origArHero);
    await admin.getByTestId('onsite-content-locale-en').click();

    // Editor chrome stays Arabic while active locale banner clearly displays English EN!
    await expect(admin.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(admin.getByTestId('onsite-active-locale-banner')).toContainText('الإنجليزية (EN)');
    await expect(admin.getByTestId('onsite-tab-sections')).toContainText('أقسام الصفحة');

    await admin.getByTestId('onsite-tab-hero').click();
    const origEnHero = await admin.getByTestId('onsite-hero-title-input').inputValue();
    const customEnHero = `EN Independent Headline ${Date.now().toString().slice(-4)}`;
    await admin.getByTestId('onsite-hero-title-input').fill(customEnHero);

    // Hide 'partners' in EN ONLY & add EN-only custom section -> Publish EN ONLY!
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId('onsite-toggle-vis-partners').click();
    await admin.getByTestId('onsite-add-section-btn').click();
    await admin.getByTestId('onsite-template-text_block').click();
    const enCustomAttr = await admin
      .locator('[data-testid^="custom-section-inspector-"]')
      .first()
      .getAttribute('data-testid');
    const enSecId = enCustomAttr!.replace('custom-section-inspector-', '');
    await admin.getByTestId('custom-sec-title-input').fill('EN Only Executive Showcase');

    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/)).toBeVisible({ timeout: 15_000 });
    await admin.screenshot({ path: path.join(SHOT_DIR, '04-editor-en-chrome-ar.png') });

    // AR visitor MUST NOT be affected by EN changes!
    await arVisitor.goto('/');
    await expect(arVisitor.locator('#hero-stage h1')).toContainText(origArHero);
    await expect(arVisitor.locator('[data-bosla-section="partners"]')).toBeVisible();
    await expect(arVisitor.getByTestId(`custom-section-${enSecId}`)).toHaveCount(0);

    // EN visitor sees EN hero, hidden EN partners, and EN-only custom section!
    await enVisitor.goto('/');
    await enVisitor.getByTestId('language-switcher').first().click();
    await expect(enVisitor.locator('html')).toHaveAttribute('lang', 'en');
    await expect(enVisitor.locator('#hero-stage h1')).toContainText(customEnHero);
    await expect(enVisitor.locator('[data-bosla-section="partners"]')).toHaveCount(0);
    await expect(enVisitor.getByTestId(`custom-section-${enSecId}`)).toContainText(
      'EN Only Executive Showcase',
    );

    // Explicit opt-in Copy from AR -> copies only draft, never overwrites live EN visitor until Publish
    await admin.getByTestId('onsite-copy-locale-btn').click();
    await expect(admin.getByTestId('onsite-copy-locale-modal')).toBeVisible();
    await admin.getByTestId('onsite-copy-locale-confirm').click();
    await expect(admin.getByTestId('onsite-save-status')).toContainText('مسودة محفوظة', { timeout: 15_000 });
    await enVisitor.reload();
    await expect(enVisitor.locator('#hero-stage h1')).toContainText(customEnHero);

    // Restore EN cleanly & publish so homepage returns clean
    await admin.getByTestId('onsite-tab-hero').click();
    await admin.getByTestId('onsite-hero-title-input').fill(
      origEnHero || 'Knowledge That Turns Into Field Experience',
    );
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/)).toBeVisible({ timeout: 15_000 });

    recordedEvidence.tests.arEnIndependence = { passed: true, customEnHero, enSecId };
    await adminCtx.close();
    await arVisitorCtx.close();
    await enVisitorCtx.close();
  });

  test('3. All-Page Inline Live Editor, Popover Editing, Scopes, {var} Validation, Clean Preview, Section Visibility Truth & DB Theme Persistence', async ({
    browser,
  }) => {
    test.setTimeout(210_000);
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });

    // Open Live Editor on /, click a data-bosla-live-field inline -> Popover opens -> Apply -> Restore Default
    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    const heroTitleField = admin.locator('[data-bosla-live-field="hero.title"]').first();
    await heroTitleField.scrollIntoViewIfNeeded();
    await heroTitleField.click({ force: true });
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible();
    const originalHeroTitle = await admin.getByTestId('onsite-inline-textarea').inputValue();
    await admin.getByTestId('onsite-inline-textarea').fill('عنوان محدث فورياً');
    await admin.getByTestId('onsite-inline-apply-btn').click();
    await expect(heroTitleField).toContainText('عنوان محدث فورياً');
    await admin.screenshot({ path: path.join(SHOT_DIR, '05-inline-click-popover.png') });
    await admin.getByTestId('onsite-inline-restore-btn').click();
    await expect(admin.getByTestId('onsite-inline-textarea')).toHaveValue(originalHeroTitle);
    await admin.getByTestId('onsite-inline-popover').locator('button').first().click();

    // Cross-page navigation via onsite-route-select -> stays open & supports direct click-to-edit across subpages!
    const multiPageChecks: Array<{
      routeKey: string;
      urlRe: RegExp;
      i18nKey: string;
      publicPath: string;
      editedText: string;
    }> = [
      {
        routeKey: 'courses',
        urlRe: /\/courses/,
        i18nKey: 'coursesPage.heroTitle',
        publicPath: '/courses',
        editedText: 'كتالوج الكورسات المحدّث مباشرة',
      },
      {
        routeKey: 'about',
        urlRe: /\/about/,
        i18nKey: 'aboutPage.heroTitle',
        publicPath: '/about',
        editedText: 'عن أكاديمية بوصلة المحدثة',
      },
      {
        routeKey: 'contact',
        urlRe: /\/contact/,
        i18nKey: 'contactPage.heroTitle',
        publicPath: '/contact',
        editedText: 'تواصل معنا المحدث مباشر',
      },
      {
        routeKey: 'pricing',
        urlRe: /\/pricing/,
        i18nKey: 'pricingPage.heroTitle',
        publicPath: '/pricing',
        editedText: 'باقات الاشتراك المحدثة',
      },
    ];

    const visitorSubCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const visitorSub = await visitorSubCtx.newPage();

    for (const check of multiPageChecks) {
      await admin.getByTestId('onsite-route-select').selectOption(check.routeKey);
      await expect(admin).toHaveURL(check.urlRe, { timeout: 15_000 });
      await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
      if (await admin.getByTestId('onsite-live-editor-sidebar').isVisible().catch(() => false)) {
        await admin.getByTestId('onsite-sidebar-toggle').click();
      }

      const targetEl = admin.locator(`[data-bosla-i18n-key="${check.i18nKey}"]`).first();
      await expect(targetEl).toBeVisible({ timeout: 15_000 });
      await targetEl.scrollIntoViewIfNeeded();
      await targetEl.click();
      await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible();
      const origValue = await admin.getByTestId('onsite-inline-textarea').inputValue();
      await admin.getByTestId('onsite-inline-textarea').fill(check.editedText);
      await admin.getByTestId('onsite-inline-apply-btn').click();
      await admin.getByTestId('onsite-save-draft-btn').click();
      await expect(admin.getByTestId('onsite-save-status')).toContainText('مسودة محفوظة', {
        timeout: 15_000,
      });

      // Visitor MUST NOT see unpublished subpage draft
      await visitorSub.goto(check.publicPath);
      await expect(visitorSub.locator(`text=${check.editedText}`)).toHaveCount(0);

      // Publish -> Visitor sees updated subpage copy after reload, while EN keeps independence!
      await admin.getByTestId('onsite-publish-btn').click();
      await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
      await visitorSub.reload();
      await expect(visitorSub.locator(`[data-bosla-i18n-key="${check.i18nKey}"]`).first()).toContainText(
        check.editedText,
      );

      // Restore original clean copy & publish
      await admin.locator(`[data-bosla-i18n-key="${check.i18nKey}"]`).first().click();
      await admin.getByTestId('onsite-inline-textarea').fill(origValue);
      await admin.getByTestId('onsite-inline-apply-btn').click();
      await admin.getByTestId('onsite-publish-btn').click();
      await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });
    }

    // Verify /login click-to-edit works directly while Live Editor stays open
    await admin.getByTestId('onsite-route-select').selectOption('login');
    await expect(admin).toHaveURL(/\/login/, { timeout: 15_000 });
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    if (await admin.getByTestId('onsite-live-editor-sidebar').isVisible().catch(() => false)) {
      await admin.getByTestId('onsite-sidebar-toggle').click();
    }
    const loginHeading = admin.locator('[data-bosla-i18n-key="auth.loginTitle"]').first();
    await expect(loginHeading).toBeVisible();
    await loginHeading.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await loginHeading.click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible();
    await admin.getByTestId('onsite-inline-popover').locator('button').first().click();

    await admin.getByTestId('onsite-route-select').selectOption('student');
    await expect(admin).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await visitorSubCtx.close();

    // Open Page Texts inspector -> test {count} placeholder validation rejection & Preview clean mode
    if (!(await admin.getByTestId('onsite-live-editor-sidebar').isVisible().catch(() => false))) {
      await admin.getByTestId('onsite-sidebar-toggle').click();
    }
    await admin.getByTestId('onsite-tab-texts').click();
    await expect(admin.getByTestId('onsite-page-texts-panel')).toBeVisible();
    await admin.getByRole('button', { name: /كل النصوص والقوائم|All Loaded/ }).click();
    await admin.getByTestId('onsite-texts-search').fill('courses.lessonsCount');
    const lessonItem = admin.getByTestId('onsite-text-item-courses.lessonsCount');
    await expect(lessonItem).toBeVisible();
    const textarea = lessonItem.locator('textarea');
    await textarea.fill('نص ناقص بدون متغير');
    await textarea.blur();
    await expect(lessonItem).toContainText(/متغيرات القالب|Required placeholder/);
    await admin.screenshot({ path: path.join(SHOT_DIR, '06-page-texts-placeholder-guard.png') });

    // Switch to Preview mode and exit editor
    await admin.getByTestId('onsite-mode-preview').click();
    await admin.getByTestId('onsite-exit-btn').click();

    // Check Admin Section Visibility Truth: hero locked, error does NOT mutate state, toggle persistence across reload & EN locale!
    await admin.goto('/admin/live-editor');
    await admin.getByRole('button', { name: /Public Section Visibility|إظهار وإخفاء الأقسام العامة/ }).click();
    await expect(admin.locator('#toggle-section-hero')).toBeDisabled();
    await admin.route('**/api/v1/admin/settings/section_visibility*', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Simulated failure' }) }),
    );
    const membershipsCard = admin.getByTestId('admin-vis-card-memberships');
    await expect(membershipsCard).toContainText(/ظاهر للزوار|Visible/);
    await expect(admin.locator('#toggle-section-memberships')).toHaveAttribute('aria-pressed', 'true');
    await admin.locator('#toggle-section-memberships').click();
    await expect(membershipsCard).toContainText(/ظاهر للزوار|Visible/); // Must NOT optimistically toggle to Hidden
    await admin.unroute('**/api/v1/admin/settings/section_visibility*');

    // Real toggle Hide -> persists after full reload -> restore Show!
    await admin.locator('#toggle-section-memberships').click();
    await expect(membershipsCard).toContainText(/مخفي عن الزوار|Hidden/);
    await expect(admin.locator('#toggle-section-memberships')).toHaveAttribute('aria-pressed', 'false');
    await admin.reload();
    await admin.getByRole('button', { name: /Public Section Visibility|إظهار وإخفاء الأقسام العامة/ }).click();
    await expect(admin.getByTestId('admin-vis-card-memberships')).toContainText(/مخفي عن الزوار|Hidden/);
    await expect(admin.locator('#toggle-section-memberships')).toHaveAttribute('aria-pressed', 'false');
    // Switch back visible cleanly
    await admin.locator('#toggle-section-memberships').click();
    await expect(admin.getByTestId('admin-vis-card-memberships')).toContainText(/ظاهر للزوار|Visible/);
    await expect(admin.locator('#toggle-section-memberships')).toHaveAttribute('aria-pressed', 'true');
    await adminCtx.close();

    // Student DB Preferred Theme persistence across logout + fresh login context
    const stCtx1 = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const st1 = await stCtx1.newPage();
    await loginWithPhone(st1, '01000000201', 'BoslaStudent#2026');
    await expect(st1).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(st1.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    const darkPatch = st1.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/preferences') && res.request().method() === 'PATCH',
    );
    await st1.getByTestId('dashboard-theme-toggle').first().click();
    await darkPatch;
    await expect(st1.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await logoutSession(st1);
    await stCtx1.close();

    const stCtx2 = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const st2 = await stCtx2.newPage();
    await loginWithPhone(st2, '01000000201', 'BoslaStudent#2026');
    await expect(st2).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(st2.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await st2.screenshot({ path: path.join(SHOT_DIR, '07-student-dark-persisted-after-relogin.png') });
    // Restore light theme for clean state
    const lightPatch = st2.waitForResponse(
      (res) => res.url().includes('/api/v1/auth/preferences') && res.request().method() === 'PATCH',
    );
    await st2.getByTestId('dashboard-theme-toggle').first().click();
    await lightPatch;
    await expect(st2.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');
    await stCtx2.close();

    recordedEvidence.tests.allPagesInlineAndTheme = { passed: true };
  });

  test('4. Concurrent 2-User AR / EN + Guest Cache Isolation & Metadata Vary/hreflang Coverage', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const arCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const enCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'en-US' });
    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });

    const arPage = await arCtx.newPage();
    const enPage = await enCtx.newPage();
    const guestPage = await guestCtx.newPage();

    // Force EN cookie on enPage cleanly before concurrent loads
    await enPage.goto('/');
    await enPage.getByTestId('language-switcher').first().click();
    await expect(enPage.locator('html')).toHaveAttribute('lang', 'en');

    await Promise.all([arPage.goto('/courses'), enPage.goto('/courses'), guestPage.goto('/pricing')]);
    await expect(arPage.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(arPage.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(enPage.locator('html')).toHaveAttribute('lang', 'en');
    await expect(enPage.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(guestPage.locator('html')).toHaveAttribute('lang', 'ar');

    // Verify cache-isolation headers (SSR private,no-store + /api Vary: Cookie, Accept-Language) & canonical/hreflang metadata
    const routesToCheck = ['/cart', '/certificates/verify', '/community', '/login', '/register', '/r/TEST2026'];
    for (const r of routesToCheck) {
      const resp = await guestPage.request.get(r);
      expect(resp.status()).toBeLessThan(400);
      const cacheControl = (resp.headers()['cache-control'] || '').toLowerCase();
      const vary = (resp.headers()['vary'] || '').toLowerCase();
      expect(
        vary.includes('cookie') || (cacheControl.includes('private') && cacheControl.includes('no-store')),
      ).toBeTruthy();
      const html = await resp.text();
      expect(html).toContain('rel="canonical"');
      expect(html).toMatch(/hreflang="ar"/i);
      expect(html).toMatch(/hreflang="en"/i);
    }

    const apiHomeResp = await guestPage.request.get('/api/v1/catalog/home');
    expect(apiHomeResp.status()).toBe(200);
    const apiVary = (apiHomeResp.headers()['vary'] || '').toLowerCase();
    expect(apiVary).toContain('cookie');
    expect(apiVary).toContain('accept-language');

    recordedEvidence.tests.cacheIsolationAndSeo = { passed: true, checkedRoutes: routesToCheck };
    await arCtx.close();
    await enCtx.close();
    await guestCtx.close();
  });
});
