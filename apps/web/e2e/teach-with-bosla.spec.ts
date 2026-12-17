import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const SHOT_DIR =
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/screenshots-teach-bosla';

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const ok = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
  );
  expect(ok, `Horizontal overflow detected on ${label}`).toBe(true);
}

async function attachVirtualPasskey(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
}

async function completePasskeySetup(page: Page, expectedButtonRegex: RegExp) {
  await page.waitForURL(/\/security\/passkey-setup/, { timeout: 20_000 });
  await page.fill('#pk-name', 'E2E Teach BOSLA Device');
  await page.getByRole('button', { name: 'تفعيل الحساب وتأكيد الأمان الآن' }).click();
  await expect(page.getByText(/تم تفعيل حسابك بنجاح/)).toBeVisible({ timeout: 15_000 });
  await page.locator('input[type="checkbox"]').last().check();
  await page.getByRole('button', { name: expectedButtonRegex }).click();
}

async function loginWithPhone(
  page: Page,
  phone: string,
  password: string,
  portal: 'default' | 'instructor' = 'default',
) {
  await page.goto(portal === 'instructor' ? '/login?portal=instructor' : '/login');
  if (portal === 'instructor') {
    await page.getByTestId('login-instructor-entry').click();
  }
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByTestId('login-form-panel').locator('button[type="submit"]').click();
}

async function logoutSession(page: Page) {
  await page.evaluate(async () => {
    const meRes = await fetch('/api/v1/auth/me', { credentials: 'include' });
    const meJson = await meRes.json().catch(() => ({}));
    const csrf = meJson?.data?.csrfToken || meJson?.csrfToken || '';
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: csrf ? { 'X-CSRF-Token': csrf } : {},
    });
  });
}

test.describe('BOSLA Teach With BOSLA (/teaching) Public Landing, State Routing & Live Editor', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
  });

  test('1. Guest entry (Desktop & Mobile), Hero media & directional layout, Tabs/Accordions, Real DB stats & EN LTR', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const pageErrors: string[] = [];

    // 1A. Desktop AR (RTL) Guest Visitor
    const arCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const page = await arCtx.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByTestId('nav-group-trigger-bosla_more').click();
    const desktopNavLink = page.getByTestId('nav-teach-desktop');
    await expect(desktopNavLink).toBeVisible({ timeout: 15_000 });
    await expect(desktopNavLink).toContainText('درّب مع بوصلة');
    await assertNoHorizontalOverflow(page, 'home desktop AR with Teach nav');
    await desktopNavLink.click();

    await expect(page).toHaveURL(/\/teaching$/, { timeout: 15_000 });
    await expect(page.getByTestId('teach-hero-section')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('footer-teaching-link')).toHaveAttribute('href', '/teaching');

    // Exact Hero AR copy & primary/secondary actions
    const heroHeading = page.getByTestId('teach-hero-section').locator('h1');
    await expect(heroHeading).toHaveText('فيه حاجات اتعلّمتها في الميدان. درّسها مع بوصلة.');
    await expect(page.getByTestId('teach-hero-section')).toContainText(
      'شارك خبرتك في الطب البيطري أو الإنتاج الحيواني أو الأجريبيزنس مع الجيل الجاي من المتخصصين.',
    );

    const heroPrimaryCta = page.getByTestId('teach-hero-primary-cta');
    const closingPrimaryCta = page.getByTestId('teach-closing-primary-cta');
    await expect(heroPrimaryCta).toContainText('قدّم كمدرب');
    await expect(heroPrimaryCta).toHaveAttribute('href', '/register?track=instructor');
    await expect(closingPrimaryCta).toContainText('قدّم كمدرب');
    await expect(closingPrimaryCta).toHaveAttribute('href', '/register?track=instructor');

    const secondaryLogin = page.getByTestId('teach-hero-secondary-login');
    await expect(secondaryLogin).toContainText('دخول المدربين');
    await expect(secondaryLogin).toHaveAttribute('href', '/login?portal=instructor');

    // BOSLA palette check (deep navy section #0B1440 & royal violet CTA #5E22DC)
    const palette = await page.evaluate(() => {
      const hero = document.querySelector('[data-testid="teach-hero-section"]') as HTMLElement;
      const ctaBtn = document.querySelector('[data-testid="teach-hero-primary-cta"]') as HTMLElement;
      return {
        heroBg: hero ? getComputedStyle(hero).backgroundColor : '',
        ctaBg: ctaBtn ? getComputedStyle(ctaBtn).backgroundColor : '',
      };
    });
    expect(['rgb(11, 20, 64)', 'rgb(20, 38, 96)', 'rgb(12, 20, 68)']).toContain(palette.heroBg);
    expect(palette.ctaBg).toBe('rgb(94, 34, 220)');

    // RTL Desktop visual order: Text on right (higher x), photo on left (lower x)
    const textBox = await heroHeading.boundingBox();
    const photoBox = await page.getByTestId('teach-hero-photo').boundingBox();
    expect(textBox).not.toBeNull();
    expect(photoBox).not.toBeNull();
    expect(textBox!.x).toBeGreaterThan(photoBox!.x);

    // Wide field photo loaded with focal crop & high fetch priority (no lazy load)
    const imgMeta = await page.evaluate(() => {
      const img = document.querySelector('[data-testid="teach-hero-photo"]') as HTMLImageElement | null;
      return img
        ? {
            complete: img.complete,
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            fetchPriority: img.getAttribute('fetchpriority') || (img as any).fetchPriority,
            loading: img.getAttribute('loading'),
            objectPosition: img.style.objectPosition,
          }
        : null;
    });
    expect(imgMeta?.complete).toBe(true);
    expect(imgMeta?.naturalWidth).toBeGreaterThan(1000);
    expect(imgMeta?.fetchPriority).toBe('high');
    expect(imgMeta?.loading).toBeNull();
    expect(imgMeta?.objectPosition).toBe('50% 20%');

    // Topics section: concrete examples
    const topicsSec = page.getByTestId('teach-topics-section');
    await expect(topicsSec).toContainText('إيه اللي ممكن تدرّسه؟');
    for (const topic of [
      'قراءة مؤشرات أداء القطيع',
      'تقييم جودة العلف',
      'إدارة فريق مبيعات بيطرية',
      'الأمان الحيوي وتشخيص الحقل',
    ]) {
      await expect(topicsSec).toContainText(topic);
    }

    // Desktop Interactive Tabs ("من خبرتك لأول كورس") + RTL keyboard navigation + underline indicator
    await expect(page.getByTestId('teach-journey-section')).toContainText('من خبرتك لأول كورس');
    const tab1 = page.getByTestId('teach-desktop-tab-introduce');
    const tab2 = page.getByTestId('teach-desktop-tab-track');
    const tab3 = page.getByTestId('teach-desktop-tab-build');
    await expect(tab1).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('teach-desktop-panel-introduce')).toBeVisible();
    await expect(page.getByTestId('teach-desktop-panel-track')).toBeHidden();

    const underlineBorder = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="teach-desktop-tab-introduce"]');
      return t ? getComputedStyle(t, '::after').borderBlockEndWidth : '';
    });
    expect(underlineBorder).toBe('3px');

    await tab1.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tab2).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('teach-desktop-panel-track')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(tab3).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('teach-desktop-panel-build')).toBeVisible();
    await page.keyboard.press('Home');
    await expect(tab1).toHaveAttribute('aria-selected', 'true');

    // Real DB Stats verification against live /api/v1/catalog/home
    const catalogHome = await page.evaluate(async () => {
      const res = await fetch('/api/v1/catalog/home');
      const json = await res.json();
      const d = json?.data ?? json;
      return {
        instructorsCount: Array.isArray(d?.instructors) ? d.instructors.length : 0,
        coursesCount: Array.isArray(d?.courses) ? d.courses.length : 0,
        categoriesCount: Array.isArray(d?.categories) ? d.categories.length : 0,
      };
    });
    const statsSection = page.getByTestId('teach-real-stats-section');
    await expect(statsSection).toContainText(String(catalogHome.instructorsCount));
    await expect(statsSection).toContainText(String(catalogHome.coursesCount));

    // Closing CTA & Instructors directory cross-link
    await expect(page.getByTestId('teach-closing-section')).toContainText('جاهز تشارك خبرتك؟');
    await assertNoHorizontalOverflow(page, 'teaching desktop AR');

    // Clean top-of-page desktop AR hero screenshot + section shot
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(SHOT_DIR, '01-teaching-desktop-ar-rtl.png') });

    // Check /instructors page links back to /teaching
    await page.goto('/instructors');
    await expect(page.locator('a[href="/teaching"]').first()).toBeVisible({ timeout: 15_000 });
    await arCtx.close();

    // 1B. Mobile 390x844 AR (RTL) Guest Visitor + Accordion + Stacking Order
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ar-EG',
    });
    const mobile = await mobileCtx.newPage();
    mobile.on('pageerror', (e) => pageErrors.push(e.message));

    await mobile.goto('/');
    await mobile.locator('button[aria-expanded]').first().click();
    await mobile.getByTestId('mobile-group-trigger-bosla_more').click();
    const mobileNavLink = mobile.getByTestId('nav-teach-mobile');
    await expect(mobileNavLink).toBeVisible({ timeout: 10_000 });
    await mobileNavLink.click();

    await expect(mobile).toHaveURL(/\/teaching$/, { timeout: 15_000 });
    const mobileH1 = mobile.getByTestId('teach-hero-section').locator('h1');
    const mobileCta = mobile.getByTestId('teach-hero-primary-cta');
    const mobileImg = mobile.getByTestId('teach-hero-photo');
    await expect(mobileH1).toBeVisible({ timeout: 15_000 });

    const mhBox = await mobileH1.boundingBox();
    const mcBox = await mobileCta.boundingBox();
    const miBox = await mobileImg.boundingBox();
    expect(mhBox!.y).toBeLessThan(miBox!.y);
    expect(mcBox!.y).toBeLessThan(miBox!.y);

    // Desktop tabs hidden, mobile accordion visible with zero headings inside <summary>
    await expect(mobile.getByTestId('teach-desktop-tab-introduce')).toBeHidden();
    await expect(mobile.getByTestId('teach-mobile-accordion')).toBeVisible();
    const headingsInsideSummary = await mobile.evaluate(() => {
      return document.querySelectorAll(
        '[data-testid="teach-mobile-accordion"] summary :is(h1,h2,h3,h4,h5,h6)',
      ).length;
    });
    expect(headingsInsideSummary).toBe(0);

    await expect(mobile.getByTestId('teach-mobile-step-introduce')).toHaveAttribute('open', '');
    await mobile.getByTestId('teach-mobile-step-track').locator('summary').click();
    await expect(mobile.getByTestId('teach-mobile-step-track')).toHaveAttribute('open', '');

    await assertNoHorizontalOverflow(mobile, 'teaching mobile 390px AR');
    await mobile.evaluate(() => window.scrollTo(0, 0));
    await mobile.screenshot({ path: path.join(SHOT_DIR, '02-teaching-mobile-390-ar.png') });
    await mobileCtx.close();

    // 1C. Desktop EN (LTR) Guest Visitor
    const enCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'en-US',
    });
    const enPage = await enCtx.newPage();
    enPage.on('pageerror', (e) => pageErrors.push(e.message));
    await enPage.goto('/teaching?lang=en');
    await expect(enPage.locator('html')).toHaveAttribute('dir', 'ltr');
    const enH1 = enPage.getByTestId('teach-hero-section').locator('h1');
    await expect(enH1).toHaveText('You learned things in the field. Teach them with BOSLA.');
    await expect(enPage.getByTestId('teach-hero-primary-cta')).toContainText('Apply as Instructor');

    // LTR: Text column on left (lower x), Photo column on right (higher x)
    const enTextBox = await enH1.boundingBox();
    const enPhotoBox = await enPage.getByTestId('teach-hero-photo').boundingBox();
    expect(enTextBox!.x).toBeLessThan(enPhotoBox!.x);

    await assertNoHorizontalOverflow(enPage, 'teaching desktop EN');
    await enPage.evaluate(() => window.scrollTo(0, 0));
    await enPage.screenshot({ path: path.join(SHOT_DIR, '03-teaching-desktop-en-ltr.png') });
    await enCtx.close();

    expect(pageErrors, `Unexpected pageerrors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('2. Account-state routing for Guest, Signed-in Non-Applicant, Pending, Rejected, Approved Instructor & Login Intent Return', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const suffix = String(Date.now()).slice(-6);
    const nonApplicantPhone = `01071${suffix}`;
    const applicantPhone = `01072${suffix}`;
    const testPass = 'TeachBoslaPass#2026';

    const guestCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const guest = await guestCtx.newPage();
    await attachVirtualPasskey(guestCtx, guest);

    // Register a clean normal user (student track) first so they have an account with NO instructor application
    await guest.goto('/register');
    await guest.fill('#reg-name', 'طبيب بدون طلب مدرب E2E');
    await guest.fill('#reg-phone', nonApplicantPhone);
    await guest.fill('#reg-pass', testPass);
    await guest.fill('#reg-pass-confirm', testPass);
    const regBoxes = guest.locator('form input[type="checkbox"]');
    await regBoxes.nth(0).check();
    await regBoxes.nth(1).check();
    await guest.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();
    await completePasskeySetup(guest, /^الدخول إلى لوحة التعلم$/);
    await expect(guest).toHaveURL(/\/student/, { timeout: 15_000 });

    // Signed-in non-applicant visits /teaching -> CTAs route straight to /apply-instructor
    await guest.goto('/teaching');
    await guest.getByTestId('nav-group-trigger-bosla_more').click();
    await expect(guest.getByTestId('nav-teach-desktop')).toBeVisible();
    await guest.keyboard.press('Escape');
    await expect(guest.getByTestId('teach-hero-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/apply-instructor',
    );
    await expect(guest.getByTestId('teach-closing-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/apply-instructor',
    );
    await guest.getByTestId('teach-hero-primary-cta').click();
    await expect(guest).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await expect(guest.getByTestId('apply-inst-account-card')).toBeVisible();

    // Log out -> return to /teaching as guest -> click "دخول المدربين" -> log back in -> returns to /apply-instructor
    await logoutSession(guest);
    await guest.goto('/teaching');
    await guest.getByTestId('teach-hero-secondary-login').click();
    await expect(guest).toHaveURL(/\/login\?portal=instructor/);
    await guest.fill('#login-phone', nonApplicantPhone);
    await guest.fill('#login-pass', testPass);
    await guest.getByTestId('login-form-panel').locator('button[type="submit"]').click();
    await expect(guest).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await guestCtx.close();

    // Fresh Visitor clicks /teaching hero CTA -> /register?track=instructor (preserves intent for Google/Passkey) -> /apply-instructor
    const appCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const appPage = await appCtx.newPage();
    await attachVirtualPasskey(appCtx, appPage);

    await appPage.goto('/teaching');
    await appPage.getByTestId('teach-hero-primary-cta').click();
    await expect(appPage).toHaveURL(/\/register\?track=instructor/, { timeout: 15_000 });
    await expect(appPage.locator('#track-instructor')).toBeChecked();
    const storedIntent = await appPage.evaluate(() =>
      window.sessionStorage.getItem('bosla_pending_post_auth_next'),
    );
    expect(storedIntent).toBe('/apply-instructor');

    await appPage.fill('#reg-name', 'د. سمير خطاب E2E');
    await appPage.fill('#reg-phone', applicantPhone);
    await appPage.fill('#reg-pass', testPass);
    await appPage.fill('#reg-pass-confirm', testPass);
    const appBoxes = appPage.locator('form input[type="checkbox"]');
    await appBoxes.nth(0).check();
    await appBoxes.nth(1).check();
    await appPage.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();
    await completePasskeySetup(appPage, /^استكمال طلب الانضمام كمدرب$/);
    await expect(appPage).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });

    // Submit application -> PENDING
    await appPage.fill(
      'textarea[name="professionalBio"]',
      'استشاري طب بيطري وتغذية دواجن بخبرة ميدانية 10 أعوام في مزارع التسمين.',
    );
    await appPage.fill(
      'textarea[name="academicQualifications"]',
      'بكالوريوس العلوم الطبية البيطرية وماجستير صحة ورعاية الدواجن.',
    );
    await appPage.fill(
      'textarea[name="trainingExperience"]',
      'قدمت 18 دورة وورشة عمل ميدانية للأطباء البيطريين الجدد.',
    );
    await appPage.fill(
      'textarea[name="fieldExperience"]',
      'إشراف بيطري مباشر على عنابر التسمين والأمهات وتطبيق برامج التحصين.',
    );
    await appPage.getByTestId('apply-inst-submit-btn').click();
    await expect(appPage.getByTestId('apply-inst-pending-card')).toBeVisible({ timeout: 15_000 });

    // PENDING applicant visits /teaching -> BOTH CTAs show "متابعة طلبي" -> /apply-instructor
    await appPage.goto('/teaching');
    await expect(appPage.getByTestId('teach-account-status-banner')).toBeVisible({ timeout: 15_000 });
    await expect(appPage.getByTestId('teach-hero-primary-cta')).toContainText('متابعة طلبي');
    await expect(appPage.getByTestId('teach-hero-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/apply-instructor',
    );
    await expect(appPage.getByTestId('teach-closing-primary-cta')).toContainText('متابعة طلبي');
    await expect(appPage.getByTestId('teach-closing-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/apply-instructor',
    );

    // SUPER_ADMIN rejects applicant with feedback
    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const admin = await adminCtx.newPage();
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });
    await admin.goto('/admin/instructors/applications');
    await expect(admin.getByTestId('admin-instructor-applications-panel')).toBeVisible({
      timeout: 15_000,
    });
    await admin.locator('[data-testid^="review-application-btn-"]').first().click();
    await expect(admin.getByTestId('instructor-app-detail-modal')).toContainText('د. سمير خطاب E2E');
    await admin.getByTestId('admin-open-reject-mode-btn').click();
    const feedback = 'يرجى توضيح أسماء البرامج التدريبية العملية التي قمت بتقديمها.';
    await admin.getByTestId('admin-reject-reason-textarea').fill(feedback);
    await admin.getByTestId('admin-confirm-reject-instructor-app-btn').click();
    await expect(admin.getByTestId('instructor-app-detail-modal')).toContainText(feedback, {
      timeout: 15_000,
    });
    await adminCtx.close();

    // REJECTED applicant visits /teaching -> sees recorded feedback + CTA "مراجعة القرار وتعديل الطلب"
    await appPage.goto('/teaching');
    await expect(appPage.getByTestId('teach-account-status-banner')).toContainText(feedback, {
      timeout: 15_000,
    });
    await expect(appPage.getByTestId('teach-hero-primary-cta')).toContainText(
      'مراجعة القرار وتعديل الطلب',
    );
    await expect(appPage.getByTestId('teach-closing-primary-cta')).toContainText(
      'مراجعة القرار وتعديل الطلب',
    );
    await appPage.getByTestId('teach-closing-primary-cta').click();
    await expect(appPage).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await expect(appPage.getByTestId('apply-inst-rejected-banner')).toContainText(feedback);
    await appCtx.close();

    // Approved INSTRUCTOR visits /teaching -> sees "افتح لوحة المدرب" -> /instructor & nav link still in header
    const instCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const instPage = await instCtx.newPage();
    await loginWithPhone(instPage, '01000000101', 'BoslaInstructor#2026', 'instructor');
    await expect(instPage).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await instPage.goto('/teaching');
    await instPage.getByTestId('nav-group-trigger-bosla_more').click();
    await expect(instPage.getByTestId('nav-teach-desktop')).toBeVisible();
    await instPage.keyboard.press('Escape');
    await expect(instPage.getByTestId('teach-hero-primary-cta')).toContainText('افتح لوحة المدرب', {
      timeout: 15_000,
    });
    await expect(instPage.getByTestId('teach-hero-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/instructor',
    );
    await expect(instPage.getByTestId('teach-closing-primary-cta')).toContainText('افتح لوحة المدرب');
    await instPage.getByTestId('teach-hero-primary-cta').click();
    await expect(instPage).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await instCtx.close();
  });

  test('3. Live Editor (/teaching?liveEdit=1): Hero focal/image & text edit, independent AR/EN publishing, & state CTA action preservation', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const arGuestCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const enGuestCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'en-US',
    });
    const instCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });

    const admin = await adminCtx.newPage();
    const arGuest = await arGuestCtx.newPage();
    const enGuest = await enGuestCtx.newPage();
    const instPage = await instCtx.newPage();

    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });
    await loginWithPhone(instPage, '01000000101', 'BoslaInstructor#2026', 'instructor');
    await expect(instPage).toHaveURL(/\/instructor/, { timeout: 15_000 });

    await admin.goto('/teaching?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Click Hero photograph -> Page Hero Inspector opens -> adjust focalY to 42 & alt text
    await admin.getByTestId('teach-hero-photo').click();
    await expect(admin.getByTestId('page-hero-inspector-card')).toBeVisible({ timeout: 10_000 });
    await admin.getByTestId('page-hero-alt-input').fill('صورة تدريب ميداني محدثة عبر المحرر');
    await admin.getByTestId('page-hero-focal-y').fill('42');
    const previewPos = await admin.evaluate(() => {
      const img = document.querySelector('[data-testid="teach-hero-photo"]') as HTMLImageElement;
      return img.style.objectPosition;
    });
    expect(previewPos).toBe('50% 42%');

    // Edit AR copy via Page Texts inspector
    await admin.getByTestId('onsite-tab-texts').click();
    await expect(admin.getByTestId('onsite-page-texts-panel')).toBeVisible();

    const editedArTitle = 'خبرتك الميدانية تستحق أن تُدرَّس في بوصلة.';
    const editedArCta = 'ابدأ طلب التدريس الآن';

    await admin.getByTestId('onsite-texts-search').fill('teachingPage.heroTitle');
    const titleInput = admin.getByTestId('onsite-text-item-teachingPage.heroTitle').locator('textarea');
    await titleInput.fill(editedArTitle);
    await titleInput.blur();

    await admin.getByTestId('onsite-texts-search').fill('teachingPage.heroPrimaryCta');
    const ctaInput = admin.getByTestId('onsite-text-item-teachingPage.heroPrimaryCta').locator('textarea');
    await ctaInput.fill(editedArCta);
    await ctaInput.blur();

    await expect(admin.getByTestId('teach-hero-section').locator('h1')).toHaveText(editedArTitle);
    await admin.screenshot({ path: path.join(SHOT_DIR, '04-teaching-live-editor-ar.png') });

    // Publish AR changes
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // AR guest sees edited AR text & focal crop, AND href STILL points to /register?track=instructor
    await arGuest.goto('/teaching');
    await expect(arGuest.getByTestId('teach-hero-section').locator('h1')).toHaveText(editedArTitle);
    await expect(arGuest.getByTestId('teach-hero-primary-cta')).toContainText(editedArCta);
    await expect(arGuest.getByTestId('teach-hero-primary-cta')).toHaveAttribute(
      'href',
      '/register?track=instructor',
    );
    const guestFocalPos = await arGuest.evaluate(() => {
      const img = document.querySelector('[data-testid="teach-hero-photo"]') as HTMLImageElement;
      return img.style.objectPosition;
    });
    expect(guestFocalPos).toBe('50% 42%');

    // Approved instructor STILL sees state-driven "افتح لوحة المدرب" -> /instructor despite guest CTA text edit!
    await instPage.goto('/teaching');
    await expect(instPage.getByTestId('teach-hero-primary-cta')).toContainText('افتح لوحة المدرب', {
      timeout: 15_000,
    });
    await expect(instPage.getByTestId('teach-hero-primary-cta')).toHaveAttribute(
      'data-state-href',
      '/instructor',
    );

    // EN visitor was NOT affected by AR edits!
    await enGuest.goto('/teaching?lang=en');
    await expect(enGuest.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(enGuest.getByTestId('teach-hero-section').locator('h1')).toHaveText(
      'You learned things in the field. Teach them with BOSLA.',
    );

    // Edit EN independently -> publish EN -> EN changes while AR edit remains intact
    await admin.getByTestId('onsite-content-locale-en').click();
    await expect(admin.getByTestId('teach-hero-section').locator('h1')).toHaveText(
      'You learned things in the field. Teach them with BOSLA.',
    );
    await admin.getByTestId('onsite-texts-search').fill('teachingPage.heroTitle');
    const enTitleInput = admin.getByTestId('onsite-text-item-teachingPage.heroTitle').locator('textarea');
    const editedEnTitle = 'Real-world livestock mastery belongs on BOSLA.';
    await enTitleInput.fill(editedEnTitle);
    await enTitleInput.blur();
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await enGuest.reload();
    await expect(enGuest.getByTestId('teach-hero-section').locator('h1')).toHaveText(editedEnTitle);
    await arGuest.reload();
    await expect(arGuest.getByTestId('teach-hero-section').locator('h1')).toHaveText(editedArTitle);

    // Restore canonical AR & EN defaults cleanly
    await admin.getByTestId('onsite-text-restore-teachingPage.heroTitle').click();
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await admin.getByTestId('onsite-content-locale-ar').click();
    await admin.getByTestId('onsite-tab-page').click();
    await admin.getByTestId('page-hero-reset-image-btn').click();
    await admin.getByTestId('onsite-tab-texts').click();
    await admin.getByTestId('onsite-texts-search').fill('teachingPage.');
    await admin.getByTestId('onsite-text-restore-teachingPage.heroTitle').click();
    await admin.getByTestId('onsite-text-restore-teachingPage.heroPrimaryCta').click();
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await adminCtx.close();
    await arGuestCtx.close();
    await enGuestCtx.close();
    await instCtx.close();
  });
});
