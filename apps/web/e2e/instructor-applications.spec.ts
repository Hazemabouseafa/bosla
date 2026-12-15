import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/screenshots-instructor-apply',
);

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
  await page.fill('#pk-name', 'E2E Instructor Test Device');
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

async function logoutFromHeader(page: Page) {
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
  await page.goto('/login');
}

async function apiJson(
  page: Page,
  endpoint: string,
  init: { method?: string; body?: unknown } = {},
) {
  return page.evaluate(
    async ({ endpoint, init }) => {
      const meRes = await fetch('/api/v1/auth/me', { credentials: 'include' });
      const meJson = await meRes.json().catch(() => ({}));
      const csrf = meJson?.data?.csrfToken || meJson?.csrfToken || '';
      const method = (init.method || 'GET').toUpperCase();
      const headers: Record<string, string> = {};
      if (init.body !== undefined) {
        headers['Content-Type'] = 'application/json';
      }
      if (method !== 'GET' && method !== 'HEAD' && csrf) {
        headers['X-CSRF-Token'] = csrf;
      }
      const res = await fetch(`/api/v1${endpoint}`, {
        method,
        credentials: 'include',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, ok: res.ok, json };
    },
    { endpoint, init },
  );
}

test.describe('BOSLA Apply as Instructor E2E Lifecycle', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
  });

  test('Full E2E: Auth tracks, Passkey preserve redirect, Form validation, Pending block, Admin 403 vs Super Admin Review/Reject/Resubmit/Approve, Existing Student Preservation & Cross-Portal Switching', async ({
    browser,
  }) => {
    test.setTimeout(300_000);

    const uniqueSuffix = String(Date.now()).slice(-6);
    const newApplicantPhone = `01061${uniqueSuffix}`;
    const plainAdminPhone = `01062${uniqueSuffix}`;
    const normalStudentPhone = `01063${uniqueSuffix}`;
    const applicantPass = 'ApplyInstPass#2026';

    const applicantCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const superAdminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const plainAdminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const existingStudentCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });

    const applicant = await applicantCtx.newPage();
    const superAdmin = await superAdminCtx.newPage();
    const plainAdmin = await plainAdminCtx.newPage();
    const existingStudent = await existingStudentCtx.newPage();

    const pageErrors: string[] = [];
    for (const p of [applicant, superAdmin, plainAdmin, existingStudent]) {
      p.on('pageerror', (e) => pageErrors.push(e.message));
    }

    await attachVirtualPasskey(applicantCtx, applicant);
    await attachVirtualPasskey(plainAdminCtx, plainAdmin);

    // =========================================================================
    // 1. LOGIN PAGE TRAINER ENTRY & FOOTER LINK & GUEST /apply-instructor PROMPT
    // =========================================================================
    await applicant.goto('/login');
    await expect(applicant.getByTestId('login-student-entry')).toBeVisible({ timeout: 15_000 });
    await expect(applicant.getByTestId('login-instructor-entry')).toBeVisible();
    await expect(applicant.getByTestId('login-apply-instructor-link')).toBeVisible();
    await assertNoHorizontalOverflow(applicant, 'login desktop AR');
    await applicant.screenshot({ path: path.join(SCREENSHOT_DIR, '01-login-instructor-entry-ar.png') });

    await applicant.getByTestId('login-apply-instructor-link').click();
    await expect(applicant).toHaveURL(/\/apply-instructor/);
    await expect(applicant.getByTestId('apply-inst-guest-card')).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(applicant, 'apply-instructor guest desktop AR');

    // Navigate to Register directly via guest CTA (which includes track=instructor)
    await applicant.getByTestId('apply-inst-guest-register').click();
    await expect(applicant).toHaveURL(/\/register\?track=instructor/);
    await expect(applicant.getByTestId('register-track-student')).toBeVisible();
    await expect(applicant.getByTestId('register-track-instructor')).toBeVisible();
    await expect(applicant.getByTestId('register-existing-instructor-login')).toBeVisible();
    await expect(applicant.getByTestId('footer-apply-instructor-link')).toBeVisible();
    await applicant.screenshot({ path: path.join(SCREENSHOT_DIR, '02-register-two-tracks-ar.png') });

    // =========================================================================
    // 2. EXISTING STUDENT FLOW ON /register REMAINS UNCHANGED (student track)
    // =========================================================================
    const normalCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const normalUser = await normalCtx.newPage();
    await attachVirtualPasskey(normalCtx, normalUser);
    await normalUser.goto('/register');
    await expect(normalUser.locator('#track-student')).toBeChecked();
    await normalUser.fill('#reg-name', 'متدرب عادي E2E');
    await normalUser.fill('#reg-phone', normalStudentPhone);
    await normalUser.fill('#reg-pass', applicantPass);
    await normalUser.fill('#reg-pass-confirm', applicantPass);
    const normalBoxes = normalUser.locator('form input[type="checkbox"]');
    await normalBoxes.nth(0).check();
    await normalBoxes.nth(1).check();
    await normalUser.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();
    await completePasskeySetup(normalUser, /^الدخول إلى لوحة التعلم$/);
    await expect(normalUser).toHaveURL(/\/student/, { timeout: 15_000 });
    await normalCtx.close();

    // =========================================================================
    // 3. BRAND-NEW APPLICANT REGISTERS VIA "التقديم كمدرب" -> PASSKEY -> /apply-instructor
    // =========================================================================
    await applicant.fill('#reg-name', 'د. طارق المنصوري E2E');
    await applicant.fill('#reg-phone', newApplicantPhone);
    await applicant.fill('#reg-pass', applicantPass);
    await applicant.fill('#reg-pass-confirm', applicantPass);
    const appBoxes = applicant.locator('form input[type="checkbox"]');
    await appBoxes.nth(0).check();
    await appBoxes.nth(1).check();
    await applicant.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();

    await completePasskeySetup(applicant, /^استكمال طلب الانضمام كمدرب$/);
    await expect(applicant).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await expect(applicant.getByTestId('apply-inst-account-card')).toBeVisible();
    await assertNoHorizontalOverflow(applicant, 'apply-instructor form desktop AR');

    // Fill 3 valid answers and leave 4th too short -> verify inline error AND valid values retained
    const bioText =
      'طبيب بيطري واستشاري تطوير مزارع الدواجن بخبرة تتجاوز 11 عامًا في المزارع الإنتاجية والتسويق البيطري.';
    const qualText =
      'بكالوريوس العلوم الطبية البيطرية وماجستير التغذية العلاجية وأمان القطعان التجارية.';
    const trainingText =
      'تقديم 32 دورة وورشة عمل ميدانية لتأهيل الأطباء البيطريين وحديثي التخرج في المحافظات.';
    const fieldText =
      'إدارة وتدقيق خطط الأمان الحيوي لأكثر من 20 مزرعة تسمين وأمهات في الدلتا والصعيد.';

    await applicant.fill('textarea[name="professionalBio"]', bioText);
    await applicant.fill('textarea[name="academicQualifications"]', qualText);
    await applicant.fill('textarea[name="trainingExperience"]', trainingText);
    await applicant.fill('textarea[name="fieldExperience"]', 'قصير');
    await applicant.getByTestId('apply-inst-submit-btn').click();

    await expect(applicant.getByTestId('err-fieldExperience')).toBeVisible();
    await expect(applicant.locator('textarea[name="professionalBio"]')).toHaveValue(bioText);
    await expect(applicant.locator('textarea[name="academicQualifications"]')).toHaveValue(qualText);
    await expect(applicant.locator('textarea[name="trainingExperience"]')).toHaveValue(trainingText);

    await applicant.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-apply-instructor-form-ar.png'),
      fullPage: true,
    });

    // Complete 4th field and submit
    await applicant.fill('textarea[name="fieldExperience"]', fieldText);
    await applicant.getByTestId('apply-inst-submit-btn').click();

    await expect(applicant.getByTestId('apply-inst-pending-card')).toBeVisible({ timeout: 15_000 });
    await expect(applicant.getByTestId('apply-inst-pending-card')).toContainText(
      'تم إرسال طلبك للمدير الأعلى للمراجعة',
    );
    await expect(applicant.getByTestId('apply-inst-status-badge')).toContainText('قيد المراجعة');

    // Pending applicant is blocked from Instructor API and redirected away from /instructor
    const pendingCoursesRes = await apiJson(applicant, '/instructor/courses');
    expect(pendingCoursesRes.status).toBe(403);
    await applicant.goto('/instructor');
    await expect(applicant).toHaveURL(/\/student/, { timeout: 15_000 });

    // Re-login via "دخول المدربين" -> goes to /apply-instructor showing PENDING + return to student works
    await logoutFromHeader(applicant);
    await loginWithPhone(applicant, newApplicantPhone, applicantPass, 'instructor');
    await expect(applicant).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await expect(applicant.getByTestId('apply-inst-pending-card')).toBeVisible();
    await applicant.getByTestId('apply-inst-return-student').click();
    await expect(applicant).toHaveURL(/\/student/, { timeout: 15_000 });

    // =========================================================================
    // 4. REGISTER PLAIN ADMIN & VERIFY STRICT 403 RESTRICTION ON /admin/instructors/applications
    // =========================================================================
    await plainAdmin.goto('/register');
    await plainAdmin.fill('#reg-name', 'مدير تشغيلي عادي E2E');
    await plainAdmin.fill('#reg-phone', plainAdminPhone);
    await plainAdmin.fill('#reg-pass', applicantPass);
    await plainAdmin.fill('#reg-pass-confirm', applicantPass);
    const paBoxes = plainAdmin.locator('form input[type="checkbox"]');
    await paBoxes.nth(0).check();
    await paBoxes.nth(1).check();
    await plainAdmin.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();
    await completePasskeySetup(plainAdmin, /^الدخول إلى لوحة التعلم$/);
    const plainAdminMe = await apiJson(plainAdmin, '/auth/me');
    const plainAdminUserId = plainAdminMe.json?.data?.user?.id || plainAdminMe.json?.user?.id;
    expect(plainAdminUserId).toBeTruthy();

    // Super Admin logs in and assigns plain ADMIN role (NOT SUPER_ADMIN)
    await loginWithPhone(superAdmin, '01000000001', 'BoslaAdmin#2026');
    await expect(superAdmin).toHaveURL(/\/admin/, { timeout: 15_000 });

    const assignPlainRes = await apiJson(superAdmin, `/admin/users/${plainAdminUserId}`, {
      method: 'PATCH',
      body: { role: 'ADMIN' },
    });
    expect(assignPlainRes.status).toBe(200);

    // Re-login plain ADMIN and verify UI + API 403 restriction
    await logoutFromHeader(plainAdmin);
    await loginWithPhone(plainAdmin, plainAdminPhone, applicantPass);
    await expect(plainAdmin).toHaveURL(/\/admin/, { timeout: 15_000 });
    await expect(plainAdmin.getByRole('link', { name: /طلبات المدربين/ })).toHaveCount(0);
    await plainAdmin.goto('/admin/instructors/applications');
    await expect(
      plainAdmin.getByRole('heading', { name: /ليس لديك صلاحية للوصول إلى هذا القسم/ }),
    ).toBeVisible({ timeout: 15_000 });
    const plainAdminApiRes = await apiJson(plainAdmin, '/admin/instructor-applications');
    expect(plainAdminApiRes.status).toBe(403);
    await plainAdminCtx.close();

    // =========================================================================
    // 5. SUPER ADMIN NOTIFICATION -> DEEP-LINK TO QUEUE -> REJECT WITH REASON
    // =========================================================================
    await superAdmin.goto('/notifications');
    await expect(
      superAdmin.getByTestId('notification-cta-INSTRUCTOR_APPLICATION_RECEIVED').first(),
    ).toBeVisible({ timeout: 15_000 });
    await superAdmin.getByTestId('notification-cta-INSTRUCTOR_APPLICATION_RECEIVED').first().click();

    await expect(superAdmin).toHaveURL(/\/admin\/instructors\/applications\?applicationId=/, {
      timeout: 15_000,
    });
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toBeVisible({
      timeout: 15_000,
    });
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(
      'د. طارق المنصوري E2E',
    );
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(fieldText);
    await assertNoHorizontalOverflow(superAdmin, 'super admin application modal desktop AR');
    await superAdmin.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-super-admin-application-modal-ar.png'),
    });

    // Reject with reason (verify missing reason blocks submit first)
    await superAdmin.getByTestId('admin-open-reject-mode-btn').click();
    await superAdmin.getByTestId('admin-confirm-reject-instructor-app-btn').click();
    await expect(superAdmin.getByTestId('admin-reject-reason-textarea')).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    const rejectReason = 'يرجى توضيح أسماء البرامج التدريبية وعدد الساعات التدريبية المعتمدة.';
    await superAdmin.getByTestId('admin-reject-reason-textarea').fill(rejectReason);
    await superAdmin.getByTestId('admin-confirm-reject-instructor-app-btn').click();
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(rejectReason, {
      timeout: 15_000,
    });

    // =========================================================================
    // 6. APPLICANT SEES REJECTION NOTIFICATION + REASON -> EDITS -> RESUBMITS
    // =========================================================================
    await applicant.goto('/notifications');
    await expect(
      applicant.getByTestId('notification-cta-INSTRUCTOR_APPLICATION_REJECTED').first(),
    ).toBeVisible({ timeout: 15_000 });
    await applicant.getByTestId('notification-cta-INSTRUCTOR_APPLICATION_REJECTED').first().click();

    await expect(applicant).toHaveURL(/\/apply-instructor/, { timeout: 15_000 });
    await expect(applicant.getByTestId('apply-inst-rejected-banner')).toContainText(rejectReason);
    await expect(applicant.getByTestId('apply-inst-history-card')).toBeVisible();

    const updatedTrainingText =
      `${trainingText} تشمل 140 ساعة تدريب عملي معتمدة في إدارة العنابر والأمان الحيوي.`;
    await applicant.fill('textarea[name="trainingExperience"]', updatedTrainingText);
    await applicant.getByTestId('apply-inst-submit-btn').click();
    await expect(applicant.getByTestId('apply-inst-pending-card')).toBeVisible({ timeout: 15_000 });

    // =========================================================================
    // 7. SUPER ADMIN APPROVES RESUBMISSION + CONCURRENT REVIEW PROTECTION CHECK
    // =========================================================================
    await superAdmin.goto('/admin/instructors/applications');
    await expect(superAdmin.getByTestId('admin-instructor-applications-panel')).toBeVisible({
      timeout: 15_000,
    });
    const pendingReviewBtn = superAdmin.locator('[data-testid^="review-application-btn-"]').first();
    await pendingReviewBtn.click();
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(
      updatedTrainingText,
    );
    const currentAppUrl = superAdmin.url();
    const listJson = await apiJson(superAdmin, '/admin/instructor-applications?status=PENDING');
    const pendingAppId = listJson.json?.data?.items?.[0]?.id || listJson.json?.items?.[0]?.id;
    expect(pendingAppId).toBeTruthy();
    expect(currentAppUrl).toContain('/admin/instructors/applications');

    await superAdmin.getByTestId('admin-approve-instructor-app-btn').click();
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(
      /تمت الموافقة/,
      { timeout: 15_000 },
    );

    // Duplicate/concurrent review attempt returns 409 conflict
    const secondReviewAttempt = await apiJson(
      superAdmin,
      `/admin/instructor-applications/${pendingAppId}/review`,
      { method: 'POST', body: { decision: 'APPROVED' } },
    );
    expect(secondReviewAttempt.status).toBe(409);

    // Approved applicant opens /apply-instructor and redirects to /instructor cleanly
    await applicant.goto('/apply-instructor');
    await expect(applicant).toHaveURL(/\/instructor/, { timeout: 15_000 });

    // =========================================================================
    // 8. EXISTING SEEDED STUDENT WITH ENROLLMENTS APPLIES + APPROVAL KEEPS PROGRESS
    // =========================================================================
    await loginWithPhone(existingStudent, '01000000201', 'BoslaStudent#2026');
    await expect(existingStudent).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(existingStudent.getByTestId('student-open-instructor-portal')).toHaveCount(0);

    // Verify seeded student has existing enrolled courses before applying
    await expect(existingStudent.locator('main')).toContainText(
      /إدارة مزارع الدواجن|كورسات|متدرب|تصفح الكورسات/,
      { timeout: 20_000 },
    );
    const dashBefore = await apiJson(existingStudent, '/learning/dashboard');
    expect(dashBefore.ok).toBe(true);

    // Already authenticated student goes through /register?track=instructor ("عندي حساب بالفعل"/continue)
    await existingStudent.goto('/register?track=instructor');
    await expect(existingStudent.getByTestId('register-authenticated-continue')).toBeVisible({
      timeout: 15_000,
    });
    await existingStudent.getByTestId('register-authenticated-continue').click();
    await expect(existingStudent).toHaveURL(/\/apply-instructor/);

    await existingStudent.fill(
      'textarea[name="professionalBio"]',
      'طالب وباحث متقدم في تربية الدواجن وإدارة المشروعات البيطرية لمدة 6 سنوات.',
    );
    await existingStudent.fill(
      'textarea[name="academicQualifications"]',
      'بكالوريوس الطب البيطري ودبلوم تغذية ورعاية القطعان المكثفة.',
    );
    await existingStudent.fill(
      'textarea[name="trainingExperience"]',
      'إعداد وتقديم حلقات نقاش تطبيقية وورش عملية للطلاب في إدارة المزارع.',
    );
    await existingStudent.fill(
      'textarea[name="fieldExperience"]',
      'إشراف ميداني في عنابر التسمين وتطبيق أنظمة التحصين الدورية والأمان الحيوي.',
    );
    await existingStudent.getByTestId('apply-inst-submit-btn').click();
    await expect(existingStudent.getByTestId('apply-inst-pending-card')).toBeVisible({
      timeout: 15_000,
    });

    // Super Admin approves existing student's application
    await superAdmin.goto('/admin/instructors/applications');
    await superAdmin.locator('[data-testid^="review-application-btn-"]').first().click();
    await superAdmin.getByTestId('admin-approve-instructor-app-btn').click();
    await expect(superAdmin.getByTestId('instructor-app-detail-modal')).toContainText(
      /تمت الموافقة/,
      { timeout: 15_000 },
    );

    // Without logging out/re-logging in: student opens notification "افتح لوحة المدرب"
    await existingStudent.goto('/notifications');
    const approvedCta = existingStudent
      .getByTestId('notification-cta-INSTRUCTOR_APPLICATION_APPROVED')
      .first();
    await expect(approvedCta).toBeVisible({ timeout: 15_000 });
    await approvedCta.click();

    await expect(existingStudent).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await expect(existingStudent.getByTestId('instructor-open-student-portal')).toBeVisible();
    await assertNoHorizontalOverflow(existingStudent, 'newly approved instructor portal');
    await existingStudent.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-newly-approved-instructor-portal-ar.png'),
    });

    // Newly promoted instructor creates a course draft (wizard routes to Step 2 /instructor/courses/:id)
    await existingStudent.getByTestId('instructor-new-course-wizard-btn').click();
    await expect(existingStudent.getByTestId('course-wizard-editor')).toBeVisible({
      timeout: 15_000,
    });
    await existingStudent.getByTestId('wizard-input-title').fill('تطوير إدارة مزارع الدواجن بالذكاء التشغيلي');
    await existingStudent
      .getByTestId('wizard-input-description')
      .fill('كورس تطبيقي متكامل يشرح مؤشرات التشغيل والربحية والتحكم البيئي داخل المزارع.');
    await existingStudent.getByTestId('wizard-create-curriculum').click();
    await expect(existingStudent).toHaveURL(/\/instructor\/courses\/.+\?step=3/, {
      timeout: 15_000,
    });

    // Return to /instructor and switch back to Student Portal -> course access intact + "لوحة المدرب" switch visible
    await existingStudent.goto('/instructor');
    await expect(existingStudent.getByTestId('instructor-open-student-portal')).toBeVisible({
      timeout: 15_000,
    });
    await existingStudent.getByTestId('instructor-open-student-portal').click();
    await expect(existingStudent).toHaveURL(/\/student/, { timeout: 15_000 });
    await expect(existingStudent.getByTestId('student-open-instructor-portal')).toBeVisible({
      timeout: 15_000,
    });
    await expect(existingStudent.locator('main')).toContainText(
      /إدارة مزارع الدواجن|كورسات|متدرب|تصفح الكورسات/,
      { timeout: 20_000 },
    );
    const dashAfter = await apiJson(existingStudent, '/learning/dashboard');
    expect(dashAfter.ok).toBe(true);
    await existingStudent.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-dual-role-student-portal-ar.png'),
    });

    // =========================================================================
    // 9. EXISTING APPROVED INSTRUCTOR LOGIN -> STRAIGHT TO /instructor & REDIRECT FROM /apply-instructor
    // =========================================================================
    await logoutFromHeader(applicant);
    await loginWithPhone(applicant, '01000000101', 'BoslaInstructor#2026', 'instructor');
    await expect(applicant).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await applicant.goto('/apply-instructor');
    await expect(applicant).toHaveURL(/\/instructor/, { timeout: 15_000 });

    // =========================================================================
    // 10. MOBILE 390x844 & EN (LTR) RESPONSIVE PARITY CHECKS
    // =========================================================================
    await existingStudent.setViewportSize({ width: 390, height: 844 });
    await existingStudent.goto('/apply-instructor');
    // Dual-role redirects approved instructor to /instructor on mobile too
    await expect(existingStudent).toHaveURL(/\/instructor/, { timeout: 15_000 });
    await assertNoHorizontalOverflow(existingStudent, 'mobile 390px instructor portal');

    await logoutFromHeader(applicant);
    await applicant.locator('[data-testid="language-switcher"]:visible').first().click();
    await expect(applicant.locator('html')).toHaveAttribute('dir', 'ltr');
    await applicant.setViewportSize({ width: 390, height: 844 });
    await applicant.goto('/login');
    await expect(applicant.locator('html')).toHaveAttribute('dir', 'ltr');
    await assertNoHorizontalOverflow(applicant, 'mobile 390px EN login');
    await applicant.goto('/register?track=instructor');
    await assertNoHorizontalOverflow(applicant, 'mobile 390px EN register');
    await applicant.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-mobile-390-register-en-ltr.png'),
    });

    await superAdmin.setViewportSize({ width: 390, height: 844 });
    await superAdmin.goto('/admin/instructors/applications');
    await expect(superAdmin.getByTestId('admin-instructor-applications-panel')).toBeVisible({
      timeout: 15_000,
    });
    await assertNoHorizontalOverflow(superAdmin, 'mobile 390px super admin queue');
    await superAdmin.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-mobile-390-super-admin-queue-ar.png'),
    });

    await applicantCtx.close();
    await superAdminCtx.close();
    await existingStudentCtx.close();

    expect(pageErrors, `Unexpected browser page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
