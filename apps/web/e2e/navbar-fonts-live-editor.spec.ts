import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/screenshots-navbar-fonts';
const REAL_WOFF2_PATH = path.resolve(
  __dirname,
  '../src/fonts/cairo-arabic-200-1000.woff2',
);

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByTestId('login-form-panel').locator('button[type="submit"]').click();
}

async function publishEditor(admin: Page) {
  await admin.getByTestId('onsite-publish-btn').click();
  const confirmBtn = admin.getByTestId('onsite-shared-publish-confirm-btn');
  try {
    await confirmBtn.waitFor({ state: 'visible', timeout: 2500 });
    await confirmBtn.click();
  } catch {
    // Modal only appears when shared editorial links changed
  }
  await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 20_000 });
}

async function assertNavbarSingleLineAndNoOverflow(page: Page, label: string) {
  const audit = await page.evaluate(() => {
    const htmlOverflow =
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2;
    const header = document.querySelector('[data-testid="bosla-unified-header"]') as HTMLElement | null;
    if (!header) return { htmlOverflow, hasHeader: false, multiLineLinks: true, clipped: true };
    const wide = header.dataset.navWide === 'true';
    const items = Array.from(
      header.querySelectorAll('nav a, nav button[data-testid^="nav-group-trigger-"]'),
    ).filter((el) => (el as HTMLElement).offsetParent !== null);
    let multiLineLinks = false;
    let clipped = false;
    for (const el of items) {
      const r = el.getBoundingClientRect();
      if (r.height > 54) multiLineLinks = true;
      if (r.right > window.innerWidth + 2 || r.left < -2) clipped = true;
    }
    return {
      htmlOverflow,
      hasHeader: true,
      wide,
      multiLineLinks,
      clipped,
    };
  });
  expect(audit.htmlOverflow, `${label}: horizontal overflow`).toBe(true);
  expect(audit.hasHeader, `${label}: header missing`).toBe(true);
  expect(audit.multiLineLinks, `${label}: header link wrapped onto multiple lines`).toBe(false);
  expect(audit.clipped, `${label}: header link clipped outside viewport`).toBe(false);
}

test.describe('Unified Navbar, Sitewide/Custom Fonts & Expanded Live Editor', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
  });

  test('1. Admin custom font upload, AR/EN independent fonts & immediate application on /login, inputs, selects & modals', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 20_000 });

    // Confirm Live Editor trigger NEVER appears on /admin or /admin/settings
    await expect(admin.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);
    await admin.goto('/admin/settings');
    await expect(admin.getByTestId('admin-appearance-typography-card')).toBeVisible({
      timeout: 15_000,
    });
    await expect(admin.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);

    // Upload genuine WOFF2 custom font for Arabic UI & publish
    await admin.getByTestId('appearance-locale-ar-btn').click();
    await admin.getByTestId('custom-font-file-input').setInputFiles(REAL_WOFF2_PATH);
    await expect(admin.locator('[data-testid^="custom-font-item-"]').first()).toBeVisible({
      timeout: 15_000,
    });
    await admin.getByTestId('appearance-publish-btn').click();
    await expect(admin.getByText(/تم نشر إعدادات الخطوط/).last()).toBeVisible({ timeout: 15_000 });

    // Configure distinct built-in EN font independently (Tajawal) & publish EN
    await admin.getByTestId('appearance-locale-en-btn').click();
    await admin.getByTestId('clear-custom-fonts-btn').click().catch(() => {});
    await admin.getByTestId('appearance-heading-font-select').selectOption('TAJAWAL');
    await admin.getByTestId('appearance-body-font-select').selectOption('TAJAWAL');
    await admin.getByTestId('appearance-publish-btn').click();
    await expect(admin.getByText(/تم نشر إعدادات الخطوط|published to visitors/i).last()).toBeVisible({
      timeout: 15_000,
    });

    // Fresh visitor opens /login DIRECTLY (without visiting / first) -> verifies uploaded WOFF2 font network 200 & inheritance everywhere!
    const guestCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const guest = await guestCtx.newPage();
    const fontResponses: Array<{ url: string; status: number; contentType: string }> = [];
    guest.on('response', (res) => {
      if (res.url().includes('/api/v1/media/fonts/')) {
        fontResponses.push({
          url: res.url(),
          status: res.status(),
          contentType: res.headers()['content-type'] || '',
        });
      }
    });

    await guest.goto('/login');
    await expect(guest.locator('h1')).toBeVisible({ timeout: 15_000 });
    await guest.evaluate(() => document.fonts.ready);

    expect(fontResponses.some((r) => r.status === 200 && r.contentType.includes('woff2'))).toBe(true);

    const arFontAudit = await guest.evaluate(() => {
      const h1 = document.querySelector('h1') as HTMLElement;
      const input = document.querySelector('#login-phone') as HTMLInputElement;
      const btn = document.querySelector('button[type="submit"]') as HTMLButtonElement;
      const navTrigger = document.querySelector('[data-testid="nav-group-trigger-group_learning"]') as HTMLElement;
      return {
        bodyFont: getComputedStyle(document.body).fontFamily,
        h1Font: getComputedStyle(h1).fontFamily,
        inputFont: getComputedStyle(input).fontFamily,
        btnFont: getComputedStyle(btn).fontFamily,
        navFont: navTrigger ? getComputedStyle(navTrigger).fontFamily : '',
        cssVarBody: getComputedStyle(document.documentElement).getPropertyValue('--bosla-pub-font-body').trim(),
      };
    });
    expect(arFontAudit.bodyFont).toContain('BoslaCustom_');
    expect(arFontAudit.h1Font).toContain('BoslaCustom_');
    expect(arFontAudit.inputFont).toContain('BoslaCustom_');
    expect(arFontAudit.btnFont).toContain('BoslaCustom_');
    expect(arFontAudit.navFont).toContain('BoslaCustom_');

    // Verify <select> control & <dialog> elements also inherit custom font outside .bosla-admin-scope
    await guest.goto('/courses');
    await guest.evaluate(() => document.fonts.ready);
    const selectAndDialogFont = await guest.evaluate(() => {
      const sel = document.querySelector('select') as HTMLSelectElement | null;
      const tmpDialog = document.createElement('dialog');
      tmpDialog.textContent = 'بوصلة';
      document.body.appendChild(tmpDialog);
      const dialogFont = getComputedStyle(tmpDialog).fontFamily;
      tmpDialog.remove();
      return {
        selectFont: sel ? getComputedStyle(sel).fontFamily : null,
        dialogFont,
      };
    });
    if (selectAndDialogFont.selectFont) {
      expect(selectAndDialogFont.selectFont).toContain('BoslaCustom_');
    }
    expect(selectAndDialogFont.dialogFont).toContain('BoslaCustom_');
    await guest.goto('/login');

    // Reload /login and navigate / -> /login: custom font persists smoothly
    await guest.reload();
    await guest.evaluate(() => document.fonts.ready);
    const reloadedInputFont = await guest.evaluate(() =>
      getComputedStyle(document.querySelector('#login-phone') as HTMLElement).fontFamily,
    );
    expect(reloadedInputFont).toContain('BoslaCustom_');

    // Verify EN visitor uses TAJAWAL cleanly without overwriting AR
    await guest.goto('/login?lang=en');
    await guest.evaluate(() => document.fonts.ready);
    const enFonts = await guest.evaluate(() => ({
      dir: document.documentElement.dir,
      h1Font: getComputedStyle(document.querySelector('h1') as HTMLElement).fontFamily,
      inputFont: getComputedStyle(document.querySelector('#login-phone') as HTMLElement).fontFamily,
    }));
    expect(enFonts.dir).toBe('ltr');
    expect(enFonts.h1Font.toLowerCase()).toContain('tajawal');
    expect(enFonts.inputFont.toLowerCase()).toContain('tajawal');

    // Restore clean defaults via Appearance Settings Reset before Nav/Editor scenarios
    await admin.getByTestId('appearance-locale-ar-btn').click();
    await Promise.all([
      admin.waitForResponse(res => res.url().endsWith('/admin/live-editor/publish') && res.ok()),
      admin.getByTestId('appearance-reset-btn').click(),
    ]);
    await expect(admin.getByText(/تمت استعادة|Restored default/i).last()).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('appearance-locale-en-btn').click();
    await Promise.all([
      admin.waitForResponse(res => res.url().endsWith('/admin/live-editor/publish') && res.ok()),
      admin.getByTestId('appearance-reset-btn').click(),
    ]);
    await expect(admin.getByText(/تمت استعادة|Restored default/i).last()).toBeVisible({
      timeout: 15_000,
    });

    await guestCtx.close();
    await adminCtx.close();
  });

  test('2. Unified Navbar dropdowns, move/rename/hide/all-hidden persistence, keyboard & responsive overflow collapse', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 20_000 });

    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const guest = await guestCtx.newPage();

    // Open Live Editor on homepage and verify initial 2 groups + standalone teaching link
    await admin.goto('/?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 20_000 });
    await admin.getByTestId('onsite-tab-header').click();
    await expect(admin.getByTestId('header-nav-structure-editor')).toBeVisible({ timeout: 10_000 });

    // Edit label, move nav_diplomas from group_learning -> group_about, hide nav_careers, then publish
    await admin.getByTestId('header-nav-label-nav_courses').fill('كورسات بوصلة المحدثة');
    await admin.getByTestId('header-nav-href-nav_courses').fill('/courses?featured=1');
    await admin.getByTestId('header-nav-group-select-nav_diplomas').selectOption('group_about');
    await admin.getByTestId('header-nav-toggle-item-nav_careers').click();

    // Impact notice & Shared warning should appear before publishing
    await expect(admin.getByTestId('onsite-change-impact-summary')).toBeVisible();
    await publishEditor(admin);

    // Verify IDENTICAL header across /, /login, /register on Desktop & Keyboard Escape/Outside Click
    for (const route of ['/', '/login', '/register']) {
      await guest.goto(route);
      await assertNavbarSingleLineAndNoOverflow(guest, `AR Desktop ${route}`);

      // Trigger opens on click, shows moved/edited links cleanly, hides Careers
      const learningTrigger = guest.getByTestId('nav-group-trigger-group_learning');
      await learningTrigger.click();
      await expect(learningTrigger).toHaveAttribute('aria-expanded', 'true');
      const learningPanel = guest.getByTestId('nav-group-panel-group_learning');
      await expect(learningPanel).toBeVisible();
      await expect(learningPanel.getByTestId('nav-item-nav_courses')).toHaveText('كورسات بوصلة المحدثة');
      await expect(learningPanel.getByTestId('nav-item-nav_courses')).toHaveAttribute(
        'href',
        '/courses?featured=1',
      );
      await expect(learningPanel.getByTestId('nav-item-nav_diplomas')).toHaveCount(0);

      // Escape closes dropdown & returns focus
      await guest.keyboard.press('Escape');
      await expect(learningTrigger).toHaveAttribute('aria-expanded', 'false');

      // Check About group now holds Diplomas and NOT hidden Careers
      const aboutTrigger = guest.getByTestId('nav-group-trigger-group_about');
      await aboutTrigger.click();
      const aboutPanel = guest.getByTestId('nav-group-panel-group_about');
      await expect(aboutPanel.getByTestId('nav-item-nav_diplomas')).toBeVisible();
      await expect(aboutPanel.getByTestId('nav-item-nav_careers')).toHaveCount(0);

      // Click outside closes popover
      await guest.locator('main').first().click({ position: { x: 20, y: 20 } }).catch(async () => {
        await guest.mouse.click(10, 200);
      });
      await expect(aboutTrigger).toHaveAttribute('aria-expanded', 'false');
    }

    // Verify responsive width collapse BEFORE 2-line wrap at tight desktop width (860px) & 390px mobile
    await guest.setViewportSize({ width: 820, height: 800 });
    await guest.waitForTimeout(300);
    await assertNavbarSingleLineAndNoOverflow(guest, 'AR Narrow 820px');

    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-EG' });
    const mob = await mobCtx.newPage();
    await mob.goto('/login');
    await expect(mob.getByTestId('nav-mobile-menu-toggle')).toBeVisible({ timeout: 10_000 });
    await mob.getByTestId('nav-mobile-menu-toggle').click();
    const mobDrawer = mob.getByTestId('nav-mobile-drawer');
    await expect(mobDrawer).toBeVisible();
    const learning = mobDrawer.getByTestId('mobile-group-trigger-group_learning');
    if ((await learning.getAttribute('aria-expanded')) !== 'true') await learning.click();
    await expect(mobDrawer.getByTestId('mobile-nav-item-nav_courses')).toHaveText('كورسات بوصلة المحدثة');
    await expect(mobDrawer.getByTestId('mobile-nav-item-nav_careers')).toHaveCount(0);

    // Hide ALL links inside group_learning -> group itself disappears from published header
    await admin.getByTestId('header-nav-toggle-item-nav_courses').click();
    await admin.getByTestId('header-nav-toggle-item-nav_learning_paths').click();
    await publishEditor(admin);

    await guest.setViewportSize({ width: 1280, height: 840 });
    await guest.goto('/');
    await expect(guest.getByTestId('nav-group-trigger-group_learning')).toHaveCount(0);

    // Re-enable from Hidden Tray & test ALL-HIDDEN persistence across refresh
    await expect(admin.getByTestId('header-nav-hidden-tray')).toBeVisible();
    await admin.getByTestId('header-nav-unhide-item-nav_courses').click();
    await admin.getByTestId('header-nav-restore-nav_courses').click();
    await publishEditor(admin);

    await guest.reload();
    await expect(guest.getByTestId('nav-group-trigger-group_learning').filter({visible:true})).toBeVisible();
    await guest.getByTestId('nav-group-trigger-group_learning').filter({visible:true}).click();
    await expect(guest.getByTestId('nav-item-nav_courses')).toHaveText('الكورسات');

    // Now hide ALL nav items -> persists as empty across refresh and re-publish!
    for (const id of ['nav_courses', 'nav_about', 'nav_instructors', 'nav_diplomas', 'nav_teaching']) {
      await admin.getByTestId(`header-nav-toggle-item-${id}`).click();
    }
    await publishEditor(admin);

    await guest.goto('/login');
    await guest.reload();
    await expect(guest.getByTestId('nav-group-trigger-group_learning')).toHaveCount(0);
    await expect(guest.getByTestId('nav-group-trigger-group_about')).toHaveCount(0);
    await expect(guest.getByTestId('nav-teach-desktop')).toHaveCount(0);

    // Explicit Reset Restores Default Organized Groups
    await admin.getByTestId('header-nav-reset-all-btn').click();
    await publishEditor(admin);

    await guest.goto('/');
    await expect(guest.getByTestId('nav-group-trigger-group_learning').filter({visible:true})).toBeVisible();
    await expect(guest.getByTestId('nav-group-trigger-group_about').filter({visible:true})).toBeVisible();
    await guest.getByTestId('nav-group-trigger-bosla_more').filter({visible:true}).click();
    await expect(guest.getByTestId('nav-teach-desktop').filter({visible:true})).toBeVisible();
    await guest.keyboard.press('Escape');
    await guest.screenshot({ path: path.join(SHOT_DIR, 'navbar-unified-desktop.png') });

    // Verify EN unified navbar across / and /login as well
    for (const enRoute of ['/?lang=en', '/login?lang=en']) {
      await guest.goto(enRoute);
      await assertNavbarSingleLineAndNoOverflow(guest, `EN Desktop ${enRoute}`);
      await expect(guest.getByTestId('nav-group-trigger-group_learning').filter({visible:true})).toBeVisible();
      await expect(guest.getByTestId('nav-group-trigger-group_about').filter({visible:true})).toBeVisible();
      await guest.getByTestId('nav-group-trigger-bosla_more').filter({visible:true}).click();
      await expect(guest.getByTestId('nav-teach-desktop').filter({visible:true})).toBeVisible();
      await guest.keyboard.press('Escape');
    }

    await mob.goto('/');
    await mob.getByTestId('nav-mobile-menu-toggle').click();
    const homeMobDrawer = mob.getByTestId('nav-mobile-drawer');
    await expect(homeMobDrawer).toBeVisible();
    const drawerBox = await homeMobDrawer.boundingBox();
    expect(drawerBox?.height ?? 0).toBeGreaterThan(500);
    await expect(homeMobDrawer.getByTestId('mobile-group-trigger-group_about')).toBeVisible();
    await mob.screenshot({ path: path.join(SHOT_DIR, 'navbar-unified-mobile.png') });

    await mobCtx.close();
    await guestCtx.close();
    await adminCtx.close();
  });

  test('3. Expanded Live Editor on /login (Guest Preview), /courses/[slug] (Page vs Template Scope), /student, /instructor & RBAC 403', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    // Non-admin student receives 403 and NEVER sees editor trigger
    const studentCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const student = await studentCtx.newPage();
    await loginWithPhone(student, '01000000201', 'BoslaStudent#2026');
    await expect(student).toHaveURL(/\/student/, { timeout: 20_000 });
    await expect(student.getByTestId('onsite-live-editor-trigger')).toHaveCount(0);
    await student.goto('/?liveEdit=1');
    await expect(student.getByTestId('onsite-live-editor-toolbar')).toHaveCount(0);

    const api403 = await student.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      const csrf = me?.data?.csrfToken || me?.csrfToken || '';
      const r = await fetch('/api/v1/admin/live-editor/draft', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
        body: JSON.stringify({ pageKey: 'home', locale: 'ar', config: {} }),
      });
      return r.status;
    });
    expect(api403).toBe(403);
    await studentCtx.close();

    // Admin opens Live Editor directly on /login -> uses Guest Preview + Draft isolation + AR/EN independence
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 20_000 });

    await admin.goto('/login?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 20_000 });
    // Guest Preview automatically active on /login -> guest login button shown while Admin edits
    await admin.getByTestId('onsite-mode-preview').click();
    await expect(admin.getByTestId('nav-guest-login').filter({visible:true})).toBeVisible();
    await admin.getByTestId('onsite-mode-edit').click();

    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 840 }, locale: 'ar-EG' });
    const guest = await guestCtx.newPage();

    // Click H1 on /login to edit page-only draft text -> verify NOT visible to guest before Publish
    await admin.locator('h1[data-bosla-i18n-key="auth.loginTitle"]').click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible({ timeout: 10_000 });
    const draftLoginTitle = 'دخول أعضاء بوصلة المحدّث';
    await admin.getByTestId('onsite-inline-textarea').fill(draftLoginTitle);
    await admin.getByTestId('onsite-inline-save-btn').click();

    await guest.goto('/login');
    await expect(guest.locator('h1')).not.toHaveText(draftLoginTitle);

    // Publish AR -> guest sees new /login AR title; EN visitor stays untouched
    await publishEditor(admin);

    await guest.reload();
    await expect(guest.locator('h1')).toHaveText(draftLoginTitle);
    await guest.goto('/login?lang=en');
    await expect(guest.locator('h1')).not.toHaveText(draftLoginTitle);

    // Restore default on /login
    await admin.locator('h1[data-bosla-i18n-key="auth.loginTitle"]').click();
    await admin.getByTestId('onsite-inline-restore-btn').click();
    await publishEditor(admin);

    // Admin inspects /courses/<slug>: Template scope + dynamic readonly + functional button edit safety
    const coursesRes = await admin.evaluate(async () =>
      fetch('/api/v1/catalog/courses').then((r) => r.json()),
    );
    const courseList: Array<{ slug?: string }> = coursesRes?.data || coursesRes || [];
    const firstSlug = courseList?.[0]?.slug;
    const secondSlug = courseList?.[1]?.slug;
    expect(firstSlug).toBeTruthy();

    await admin.goto(`/courses/${firstSlug}?liveEdit=1`);
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 20_000 });

    // Dynamic course title shows read-only dynamic notice (never corrupts DB)
    await admin.locator('h1[data-bosla-dynamic-source="course.title"]').click();
    await expect(admin.getByTestId('onsite-inline-popover')).toContainText(
      /بيانات ديناميكية|قاعدة البيانات|read-only|DB/i,
    );

    // Clicking functional Add-to-Cart button selects its label for Template scope WITHOUT navigating or modifying cart
    const addCartEl = admin.locator('[data-bosla-i18n-key="courses.addToCart"]').first();
    if (await addCartEl.isVisible()) {
      await addCartEl.click();
      await expect(admin.getByTestId('onsite-inline-scope-template')).toBeVisible();
      await admin.getByTestId('onsite-inline-scope-template').click();
      await admin.getByTestId('onsite-inline-textarea').fill('احجز مقعدك في السلة');
      await admin.getByTestId('onsite-inline-save-btn').click();
      await expect(admin).toHaveURL(new RegExp(`/courses/${firstSlug}`));
      await publishEditor(admin);

      await guest.goto(`/courses/${firstSlug}?lang=ar`);
      await expect(guest.locator('[data-bosla-i18n-key="courses.addToCart"]').first()).toHaveText(
        'احجز مقعدك في السلة',
      );
      if (secondSlug && secondSlug !== firstSlug) {
        await guest.goto(`/courses/${secondSlug}?lang=ar`);
        const secondAddBtn = guest.locator('[data-bosla-i18n-key="courses.addToCart"]').first();
        if (await secondAddBtn.isVisible().catch(() => false)) {
          await expect(secondAddBtn).toHaveText('احجز مقعدك في السلة');
        }
      }
      // Reset template override cleanly
      await admin.locator('[data-bosla-i18n-key="courses.addToCart"]').first().click();
      await admin.getByTestId('onsite-inline-restore-btn').click();
      await publishEditor(admin);
    }

    // Admin opens Live Editor cleanly on /student & /instructor portals (static click vs dynamic DB metrics)
    await admin.goto('/student?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 20_000 });
    await admin.locator('[data-bosla-i18n-key="dash.browseCourses"]').first().click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible({ timeout: 10_000 });
    await admin.locator('[data-bosla-dynamic-source="student.membership"]').first().click();
    await expect(admin.getByTestId('onsite-inline-popover')).toContainText(
      /بيانات ديناميكية|قاعدة البيانات|read-only|DB/i,
    );

    await admin.goto('/instructor?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 20_000 });
    await admin.locator('[data-bosla-dynamic-source="instructor.metrics"]').first().click();
    await expect(admin.getByTestId('onsite-inline-popover')).toContainText(
      /بيانات ديناميكية|قاعدة البيانات|read-only|DB/i,
    );

    await guestCtx.close();
    await adminCtx.close();
  });
});
