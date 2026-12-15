import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';

const execFileAsync = promisify(execFile);

const WINGET_FFMPEG =
  'C:\\Users\\w.i\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0.1-essentials_build\\bin\\ffmpeg.exe';

async function resolveFfmpeg(): Promise<string> {
  try {
    await fs.access(WINGET_FFMPEG);
    return WINGET_FFMPEG;
  } catch {
    return 'ffmpeg';
  }
}

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
}

async function clickAdminNavLink(page: Page, groupPattern: RegExp, linkPattern: RegExp) {
  await page.locator('aside nav button[aria-expanded]').first().waitFor({ state: 'visible', timeout: 15_000 });
  const link = page.getByRole('link', { name: linkPattern }).first();
  if (!(await link.isVisible().catch(() => false))) {
    const groupBtn = page.locator('aside nav button[aria-expanded]').filter({ hasText: groupPattern }).first();
    if (await groupBtn.count()) {
      await groupBtn.click();
    }
  }
  await link.waitFor({ state: 'visible', timeout: 10_000 });
  await link.click();
}

async function logoutFromHeader(page: Page) {
  const logoutBtn = page.getByRole('button', { name: /خروج/ }).first();
  if (await logoutBtn.isVisible().catch(() => false)) {
    await Promise.all([
      page
        .waitForResponse((res) => res.url().includes('/api/v1/auth/logout'), { timeout: 8_000 })
        .catch(() => null),
      logoutBtn.click(),
    ]);
    await page.waitForLoadState('domcontentloaded').catch(() => {});
  } else {
    // Fallback via cookie/CSRF-safe logout through browser fetch
    await page.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      await fetch('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: me?.csrfToken ? { 'X-CSRF-Token': me.csrfToken } : {},
      });
    });
    await page.goto('/');
  }
}

test.describe('BOSLA Academy Full-Stack E2E (Chromium + PostgreSQL + WebAuthn + FFmpeg HLS)', () => {
  let tmpDir = '';
  let sampleMp4Path = '';
  let samplePdfPath = '';

  test.beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-pw-assets-'));
    sampleMp4Path = path.join(tmpDir, 'e2e-lesson-sample.mp4');
    samplePdfPath = path.join(tmpDir, 'e2e-checklist.pdf');

    const ffmpeg = await resolveFfmpeg();
    await execFileAsync(ffmpeg, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=3:size=640x360:rate=24',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=3',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-shortest',
      sampleMp4Path,
    ]);

    await fs.writeFile(
      samplePdfPath,
      Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n', 'utf8'),
    );
  });

  test.afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  test('1. Public Arabic RTL storefront, specialization quiz, B2B lead, and strict 3-type catalog (no /programs)', async ({
    page,
  }) => {
    await page.goto('/');

    const htmlDir = await page.locator('html').getAttribute('dir');
    const htmlLang = await page.locator('html').getAttribute('lang');
    expect(htmlDir).toBe('rtl');
    expect(htmlLang).toBe('ar');

    await expect(page.locator('#hero-stage')).toBeVisible();

    // Verify all removed sections and slogans never appear on /
    const homeText = await page.locator('main').innerText();
    expect(homeText).not.toContain('من الطالب إلى المدير');
    expect(homeText).not.toContain('من الطالب الى المدير');
    expect(homeText).not.toContain('المعيار الميداني');
    expect(homeText).not.toContain('رحلة التأهيل التطبيقي في بوصلة');
    expect(homeText).not.toContain('أربعة أركان تشغيلية بلغة قرار واحدة');
    expect(homeText).not.toContain('الفارق الحقيقي يبدأ عند قرار اللحظة الميدانية');

    // Courses, learning paths, and diplomas are discoverable directly after hero
    await expect(page.locator('#courses-showcase a[href^="/courses/"]').first()).toBeVisible();
    await expect(page.locator('#courses-showcase a[href^="/learning-paths/"]').first()).toBeVisible();
    await expect(page.locator('#courses-showcase a[href^="/diplomas/"]').first()).toBeVisible();

    // Verify Partner CTA on homepage links to /partner-apply (NO inline form on /)
    await expect(page.locator('#partner-full-name')).toHaveCount(0);
    await page.getByTestId('partners-cta-btn').click();
    await expect(page).toHaveURL(/\/partner-apply/);
    await page.fill('#partner-full-name', 'د. أحمد سامي E2E');
    await page.fill('#partner-org-name', 'شركة النيل للأعلاف');
    await page.fill('#partner-phone', '01099776655');
    await page.getByRole('button', { name: 'إرسال طلب الشراكة' }).click();
    await expect(page.getByText(/تم استلام طلب الشراكة بنجاح/).first()).toBeVisible();

    // General lead inquiry form stays removed from #contact
    await expect(page.locator('#home-contact-name')).toHaveCount(0);
    await expect(page.locator('#contact form')).toHaveCount(0);

    // Verify ONLY Courses, Learning Paths, and Diplomas (NO /programs)
    await page.goto('/courses');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('/learning-paths');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('/diplomas');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const programsRes = await page.request.get('/programs');
    expect(programsRes.status()).toBe(404);
  });

  test('2. Phone + Password registration -> Mandatory WebAuthn Passkey enrollment (NO OTP) -> Recovery codes -> Passkey login & non-OTP recovery', async ({
    page,
  }) => {
    // Enable Chromium CDP virtual FIDO2 authenticator
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });

    const uniquePhone = `01055${String(Date.now()).slice(-6)}`;
    const initialPass = 'StudentPass#2026';
    const newPass = 'ResetStudentPass#2026';

    try {
      await page.goto('/register');
      await expect(page.getByRole('heading', { name: 'إنشاء حساب', exact: true })).toBeVisible();
      await page.fill('#reg-name', 'د. سارة حسام E2E');
      await page.fill('#reg-phone', uniquePhone);
      await page.fill('#reg-pass', initialPass);
      await page.fill('#reg-pass-confirm', initialPass);

      const checkboxes = page.locator('form input[type="checkbox"]');
      await checkboxes.nth(0).check();
      await checkboxes.nth(1).check();
      await page.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();

      // Must land on Mandatory Passkey Enrollment (NO OTP)
      await expect(page).toHaveURL(/\/security\/passkey-setup/);
      await expect(
        page.getByRole('heading', { name: /حماية حسابك\s*وتفعيله/ }),
      ).toBeVisible();

      await page.fill('#pk-name', 'جهاز الاختبار الافتراضي');
      await page.getByRole('button', { name: 'تفعيل الحساب وتأكيد الأمان الآن' }).click();

      // Capture 10 single-use recovery codes displayed once
      await expect(page.getByText(/تم تفعيل حسابك بنجاح/)).toBeVisible();
      const codeElements = page.locator('code');
      const codeCount = await codeElements.count();
      expect(codeCount).toBeGreaterThanOrEqual(10);
      const firstRecoveryCode = (await codeElements.nth(0).innerText()).trim();
      expect(firstRecoveryCode.length).toBeGreaterThanOrEqual(8);

      // Acknowledge recovery codes and proceed to Student dashboard
      await page.locator('input[type="checkbox"]').last().check();
      await page.getByRole('button', { name: 'الدخول إلى لوحة التعلم' }).click();
      await expect(page).toHaveURL(/\/student/);

      // Logout and test Passkey login
      await logoutFromHeader(page);
      await page.goto('/login');
      await page.fill('#login-phone', uniquePhone);
      await page.getByRole('button', { name: 'الدخول السريع ببصمة أو قفل الجهاز' }).click();
      await expect(page).toHaveURL(/\/student/);

      // Logout and test non-OTP Password Recovery via Recovery Code
      await logoutFromHeader(page);
      await page.goto('/recovery');
      await expect(page.getByText('استرداد آمن للحساب')).toBeVisible();
      await page.fill('#rec-phone', uniquePhone);
      await page.getByRole('button', { name: 'متابعة خيارات الاسترداد' }).click();

      // Confirm Device biometric + Recovery Code + Support options appear (zero OTP!)
      await expect(page.getByRole('button', { name: 'بصمة الجهاز', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'كود استرداد', exact: true }).click();
      await page.fill('#rec-code', firstRecoveryCode);
      await page.getByRole('button', { name: 'التحقق واستهلاك الكود' }).click();

      await expect(page.locator('#rst-pass')).toBeVisible();
      await page.fill('#rst-pass', newPass);
      await page.fill('#rst-confirm', newPass);
      await page.getByRole('button', { name: 'حفظ كلمة المرور الجديدة' }).click();
      await expect(page.getByText('تم تحديث كلمة المرور بنجاح')).toBeVisible();

      // Verify login works with the newly reset password
      await loginWithPhone(page, uniquePhone, newPass);
      await expect(page).toHaveURL(/\/student/);
    } finally {
      await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
    }
  });

  test('3. Full End-to-End Flow: Instructor chunked upload + FFmpeg HLS -> Admin editorial publish -> Student Paymob HMAC sandbox -> hls.js playback -> Quiz -> Public Certificate', async ({
    page,
  }) => {
    // STEP A: Instructor uploads real MP4 via chunked uploader and waits for FFmpeg HLS READY
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/);

    await page.goto('/instructor/videos');
    const videoTitle = 'فيديو التهوية E2E HLS';
    await page.getByTestId('video-chunk-file-input').setInputFiles(sampleMp4Path);
    await page.getByLabel('عنوان الفيديو 1').fill(videoTitle);
    await page.getByTestId('start-video-upload-btn').click();
    await expect(page.getByTestId('status-ready-for-playback')).toBeVisible({ timeout: 45_000 });

    // Poll UI refresh button until local FFmpeg worker marks asset READY in library
    await expect(async () => {
      await page.getByRole('button', { name: 'تحديث حالة المعالجة' }).click();
      await expect(page.locator('div.rounded-2xl', { hasText: videoTitle }).first()).toContainText('جاهز للعرض');
    }).toPass({ timeout: 25_000, intervals: [1500] });

    // STEP B: Instructor creates a new course via 4-Step Wizard, attaches video + PDF + quiz, submits
    await page.goto('/instructor');
    await page.getByTestId('instructor-new-course-wizard-btn').click();

    const courseSlug = `e2e-hls-course-${Date.now()}`;
    const courseTitle = 'كورس البث الذاتي والشهادات E2E';
    await page.getByTestId('wizard-input-title').fill(courseTitle);
    await page.locator('details summary', { hasText: 'إعدادات متقدمة' }).click();
    await page.getByTestId('wizard-input-slug').fill(courseSlug);
    await page
      .getByTestId('wizard-input-description')
      .fill(
        'كورس متكامل يختبر البث المتكيف HLS والمرفقات والاختبارات وإصدار الشهادات عبر بوابة بوصلة.',
      );
    await page.getByTestId('wizard-create-curriculum').click();
    await page.waitForURL(/\/instructor\/courses\/.+\?step=3/);
    await page.getByTestId('wizard-step-tab-2').click();
    await expect(page.getByTestId('wizard-step-2-panel')).toBeVisible();

    await page
      .getByTestId('wizard-input-thumbnail-url')
      .fill('/images/brand/course-biosecurity.webp');
    await page.getByTestId('wizard-next-to-step-3').click();
    await expect(page.getByTestId('wizard-step-3-panel')).toBeVisible();

    await page.getByTestId('open-lesson-composer').click();
    await page.getByTestId('lesson-kind-VIDEO').click();
    // Lesson 1: VIDEO linked to uploaded READY video + PDF attachment
    await page.getByTestId('wizard-new-lesson-title').fill('الدرس الأول: أساسيات التهوية');
    const videoOptionValue = await page
      .getByTestId('wizard-new-lesson-video')
      .locator('option', { hasText: videoTitle })
      .first()
      .getAttribute('value');
    expect(videoOptionValue).toBeTruthy();
    await page.getByTestId('wizard-new-lesson-video').selectOption(videoOptionValue!);
    await page.getByTestId('wizard-add-lesson-btn').click();
    await expect(page.getByText('الدرس الأول: أساسيات التهوية').first()).toBeVisible();

    // Attach PDF to Lesson 1
    await page.getByRole('button', { name: /المرفقات \(0\)/ }).first().click();
    await page.getByPlaceholder('مثال: جدول التحصينات PDF').fill('جدول التحصينات E2E PDF');
    await page.locator('input[type="file"]').last().setInputFiles(samplePdfPath);
    await page.getByRole('button', { name: 'رفع المرفق' }).click();
    await expect(page.getByRole('button', { name: /المرفقات \(1\)/ }).first()).toBeVisible({ timeout: 10_000 });

    // Lesson 2: Create interactive Quiz inline and add as QUIZ lesson
    await page.getByTestId('open-lesson-composer').click();
    await page.getByTestId('lesson-kind-QUIZ').click();
    const openQuizBtn = page.getByTestId('wizard-open-quiz-creator-btn');
    if (!(await page.getByTestId('wizard-inline-quiz-creator').isVisible().catch(() => false))) {
      await openQuizBtn.click();
    }
    await page.getByTestId('wizard-quiz-title').fill('اختبار نهاية الكورس E2E');
    await page.getByTestId('wizard-quiz-pass-percent').fill('70');
    await page.getByTestId('wizard-quiz-question').fill('ما هي صيغة البث المستخدمة في أكاديمية بوصلة؟');
    await page.getByTestId('wizard-quiz-opt-a').fill('بث HLS متكيف محلي عبر FFmpeg');
    await page.getByTestId('wizard-quiz-opt-b').fill('رابط عام غير محمي');
    await page.getByTestId('wizard-quiz-save-btn').click();
    await expect(page.getByText(/تم إنشاء الاختبار/).first()).toBeVisible();

    await page.getByTestId('wizard-new-lesson-title').fill('درس جديد 2');
    await page.getByTestId('wizard-add-lesson-btn').click();
    await expect(page.getByText('درس جديد 2').first()).toBeVisible();

    await page.getByTestId('wizard-next-to-step-4').click();
    await expect(page.getByTestId('wizard-step-4-panel')).toBeVisible();
    await page.getByTestId('wizard-primary-publish-or-submit-btn').click();
    await expect(page.getByText(/تم إرسال الكورس/).first()).toBeVisible();

    // STEP C: Admin approves & publishes course, then includes it in Monthly Membership Plan
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await page.getByRole('link', { name: /إدارة ومراجعة الكورسات/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/courses/);
    const editorialCard = page
      .locator('div.rounded-2xl', { hasText: courseTitle })
      .filter({ has: page.getByRole('button', { name: 'اعتماد الكورس' }) })
      .first();
    await expect(editorialCard).toBeVisible();
    await editorialCard.getByRole('button', { name: 'اعتماد الكورس' }).click();
    await expect(editorialCard.getByRole('button', { name: 'نشر فوري للطلاب' })).toBeVisible();
    await editorialCard.getByRole('button', { name: 'نشر فوري للطلاب' }).click();
    await expect(page.getByText(/تم نشر الكورس للطلاب بنجاح/)).toBeVisible();

    // Verify Admin direct course creation + immediate publish via AdminCreateCourseModal Wizard
    await page.getByRole('button', { name: /إضافة كورس جديد/ }).first().click();
    const wizardModal = page.getByRole('dialog', { name: 'إنشاء كورس جديد' });
    await expect(wizardModal).toBeVisible();
    const quickCourseTitle = `كورس إدارة سريع ${Date.now()}`;
    await wizardModal.getByTestId('wizard-input-title').fill(quickCourseTitle);
    await wizardModal
      .getByTestId('wizard-input-description')
      .fill('كورس إداري تجريبي تم إنشاؤه مباشرة من لوحة تحكم مدير المنصة.');
    await wizardModal.getByTestId('wizard-create-curriculum').click();
    await wizardModal.getByTestId('wizard-step-tab-2').click();
    await wizardModal
      .getByTestId('wizard-input-thumbnail-url')
      .fill('/images/brand/course-biosecurity.webp');
    await wizardModal.getByTestId('wizard-next-to-step-3').click();
    await wizardModal.getByTestId('open-lesson-composer').click();
    await wizardModal.getByTestId('lesson-kind-ARTICLE').click();
    await wizardModal.getByTestId('lesson-article-content').fill('محتوى تطبيقي للدرس النصي');
    await wizardModal.getByTestId('wizard-new-lesson-title').fill('الدرس الإداري الأول');
    await wizardModal.getByTestId('wizard-add-lesson-btn').click();
    await expect(wizardModal.getByText('الدرس الإداري الأول').first()).toBeVisible();
    await wizardModal.getByTestId('wizard-next-to-step-4').click();
    await wizardModal.getByTestId('wizard-primary-publish-or-submit-btn').click();
    await expect(page.getByText(/تم اعتماد ونشر الكورس مباشرة/).first()).toBeVisible();

    // Edit newly created course via Wizard modal & verify local cover image upload
    const quickCard = page
      .locator('div.rounded-2xl', { hasText: quickCourseTitle })
      .filter({ has: page.getByRole('button', { name: 'تعديل البيانات' }) })
      .first();
    await quickCard.getByRole('button', { name: 'تعديل البيانات' }).click();
    const editModal = page.getByTestId('admin-edit-course-panel');
    await expect(editModal).toBeVisible();
    await editModal.getByTestId('wizard-step-tab-2').click();
    const miniPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      'base64',
    );
    const imgUploadPromise = page.waitForResponse(
      (res) => res.url().includes('/instructor/media/images') && res.ok(),
    );
    await editModal.getByTestId('wizard-cover-file-input').setInputFiles({
      name: 'admin-cover.png',
      mimeType: 'image/png',
      buffer: miniPng,
    });
    await imgUploadPromise;
    await expect(page.getByText('تم رفع صورة غلاف الكورس بنجاح').first()).toBeVisible();
    await editModal.getByTestId('wizard-save-draft-btn').click();
    await page.waitForTimeout(400);
    await editModal.getByRole('button', { name: 'إغلاق' }).click();

    // Verify Admin Full Control: duplicate course, Media Asset Library, Learning Path, and User 360
    await quickCard.getByRole('button', { name: 'نسخ', exact: true }).click();
    await expect(page.getByText('تم نسخ الكورس كمسودة جديدة بنجاح')).toBeVisible();
    await page.getByRole('link', { name: /مكتبة الوسائط والأصول/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/media/);
    await expect(page.getByText(/مكتبة الصور المرفوعة من الجهاز/)).toBeVisible();
    await expect(page.locator('img[src*="/api/v1/media/images/cover-"]').first()).toBeVisible();

    // Verify Learning Path creation with device cover image upload
    await page.getByRole('link', { name: /المسارات والدبلومات/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/programs/);
    await page.getByRole('button', { name: /إنشاء مسار تعلم/ }).first().click();
    const quickPathTitle = `مسار إدارة بالصورة ${Date.now()}`;
    await page.fill('#ap-title', quickPathTitle);
    await page.fill('#ap-desc', 'مسار تعليمي إداري متكامل مع غلاف مرفوع مباشرة من الجهاز.');
    const pathImgUploadPromise = page.waitForResponse(
      (res) => res.url().includes('/instructor/media/images') && res.ok(),
    );
    await page.setInputFiles('#ap-image-file', {
      name: 'path-cover.png',
      mimeType: 'image/png',
      buffer: miniPng,
    });
    await pathImgUploadPromise;
    await page.locator('dialog[open] button[type="submit"]').click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByText(quickPathTitle)).toBeVisible();
    await expect(
      page.locator(`img[alt="${quickPathTitle}"], img[alt="غلاف ${quickPathTitle}"]`),
    ).toHaveAttribute(
      'src',
      /\/api\/v1\/media\/images\/cover-/,
    );

    await clickAdminNavLink(page, /المستخدمون والمدربون والدعم/, /المستخدمون والصلاحيات/);
    await expect(page).toHaveURL(/\/admin\/users/);
    await page.getByRole('button', { name: /إدارة 360/ }).first().click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(page.getByText('الهوية والأمان وكلمة المرور')).toBeVisible();
    await page.getByRole('button', { name: /العودة لقائمة المستخدمين/ }).click();

    // Include newly published course in Monthly membership plan
    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /العضويات والاشتراكات/);
    await expect(page).toHaveURL(/\/admin\/memberships/);
    await page.getByRole('button', { name: 'تعديل السعر والمحتوى المشمول' }).first().click();
    const courseCheckbox = page
      .locator('dialog label', { hasText: courseTitle })
      .locator('input[type="checkbox"]');
    await courseCheckbox.check();
    await page
      .getByRole('button', { name: 'حفظ التغييرات وإصدار نسخة خطة جديدة' })
      .click();
    await expect(page.getByText('تم تحديث سعر ومحتوى العضوية بنسخة جديدة')).toBeVisible();

    // STEP D: New Student enrolls Passkey, subscribes via Paymob Sandbox HMAC, watches HLS, passes quiz, gets verified certificate
    await logoutFromHeader(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });

    const buyerPhone = `01066${String(Date.now()).slice(-6)}`;
    try {
      await page.goto('/register');
      await page.fill('#reg-name', 'م. كريم طارق التميمي');
      await page.fill('#reg-phone', buyerPhone);
      await page.fill('#reg-pass', 'BuyerPass#2026');
      await page.fill('#reg-pass-confirm', 'BuyerPass#2026');
      const checkboxes = page.locator('form input[type="checkbox"]');
      await checkboxes.nth(0).check();
      await checkboxes.nth(1).check();
      await page.getByRole('button', { name: 'إنشاء حساب', exact: true }).click();
      await expect(page).toHaveURL(/\/security\/passkey-setup/);

      await page.getByRole('button', { name: 'تفعيل الحساب وتأكيد الأمان الآن' }).click();
      await expect(page.getByText(/تم تفعيل حسابك بنجاح/).first()).toBeVisible();
      await page.locator('input[type="checkbox"]').last().check();
      await page.getByRole('button', { name: 'الدخول إلى لوحة التعلم' }).click();
      await expect(page).toHaveURL(/\/student/);

      // Confirm gated access BEFORE membership on /learn/[slug]
      await page.goto(`/learn/${courseSlug}`);
      await expect(page.getByText('هذا الدرس متاح للمشتركين فقط')).toBeVisible();

      // Subscribe Monthly via Sandbox Checkout (real HMAC webhook server-side)
      await page.goto('/pricing');
      await page.getByRole('button', { name: /اشترك/ }).first().click();
      await expect(page).toHaveURL(/\/membership\/sandbox-checkout/);
      await page.getByRole('button', { name: 'تأكيد دفع تجريبي ناجح' }).click();
      await expect(page).toHaveURL(/\/membership\/checkout-result/);
      await expect(page.getByText('تم تفعيل عضويتك في بوصلة بنجاح!')).toBeVisible();

      // Watch adaptive HLS stream + save lesson progress + complete quiz for automatic certificate
      const masterPlaylistResponse = page.waitForResponse(
        (res) => res.url().includes('/master.m3u8?token=') && res.status() === 200,
      );
      await page.goto(`/learn/${courseSlug}`);
      await expect(page.locator('video')).toBeVisible();
      const playlistRes = await masterPlaylistResponse;
      expect(playlistRes.ok()).toBe(true);

      await expect(page.getByTestId('bosla-video-watermark')).toBeVisible();
      await expect(page.getByTestId('player-speed-select')).toBeVisible();
      const progressPromise = page.waitForResponse(
        (res) => res.url().includes('/progress') && res.ok(),
      );
      await page.getByRole('button', { name: 'تحديد هذا الدرس كمكتمل' }).click();
      await progressPromise;

      // Open Quiz lesson (Lesson 2) in sidebar and answer correctly
      await page.getByRole('button', { name: /درس جديد 2/ }).click();
      await expect(page.getByText('اختبار نهاية الكورس E2E')).toBeVisible();
      await page.locator('input[type="radio"][value="a"]').check();
      await page.getByRole('button', { name: 'إرسال إجابات الاختبار' }).click();

      await expect(page.getByText(/نجحت بنسبة 100%/)).toBeVisible();
      await expect(page.getByText(/تم إصدار شهادتك الرسمية برمز:/)).toBeVisible();

      // Open public verifiable certificate page
      await page.getByText('عرض الشهادة').click();
      await expect(page).toHaveURL(/\/certificates\/BOSLA-/);
      await expect(page.getByText('م. كريم طارق التميمي')).toBeVisible();
      await expect(page.getByText(courseTitle)).toBeVisible();
    } finally {
      await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
    }
  });

  test('4. Admin-only Offline Event creation (inline + cover upload) -> Public Catalog -> Electronic Checkout -> Student Ticket (Zero Paymob UI)', async ({
    page,
  }) => {
    const samplePngPath = path.join(tmpDir, 'e2e-event-cover.png');
    await fs.writeFile(
      samplePngPath,
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=',
        'base64',
      ),
    );

    // 1. Admin logs in and creates an Offline Event inline in /admin/events with standalone EGP price + device cover upload
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await clickAdminNavLink(page, /التدريب والفعاليات والمجتمعات/, /الفعاليات الأوفلاين والحضور/);
    await expect(page).toHaveURL(/\/admin\/events/);
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await page.getByRole('button', { name: /إضافة فعالية أو كورس أوفلاين/ }).first().click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    const uniqueTag = Date.now();
    const evSlug = `e2e-offline-event-${uniqueTag}`;
    const evTitle = `معسكر الدواجن الأوفلاين ${uniqueTag}`;
    await page.fill('#ev-title', evTitle);
    await page.fill('#ev-slug', evSlug);
    await page.fill('#ev-price-egp', '750');
    await page.fill('#ev-capacity', '15');
    await page.fill('#ev-city', 'الإسكندرية');
    await page.fill('#ev-venue', 'فندق هلنان فلسطين');
    await page.fill('#ev-address', 'كورنيش المنتزه، الإسكندرية');
    await page.fill(
      '#ev-description',
      'معسكر تدريبي أوفلاين متكامل لإدارة العنابر والتغذية والتهوية الميدانية مع شهادة حضور.',
    );

    await page.setInputFiles('#ev-image-file', samplePngPath);
    await expect(page.getByText('مرفوعة من جهازك')).toBeVisible();

    await page.getByRole('button', { name: 'إنشاء وتفعيل الحجز الإلكتروني' }).click();
    await expect(page.getByText(evTitle)).toBeVisible();

    // 2. Verify INSTRUCTOR cannot access or create Offline Events (admin-only RBAC)
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/);
    await expect(page.getByRole('button', { name: /إضافة فعالية/ })).toHaveCount(0);
    const instAdminCheck = await page.evaluate(async () => {
      const r = await fetch('/api/v1/admin/events', { credentials: 'include' });
      return r.status;
    });
    expect(instAdminCheck).toBe(403);

    // 3. Student discovers event on /events, sees standalone price, and completes electronic checkout
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/);

    await page.goto('/events');
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await expect(page.getByText(evTitle)).toBeVisible();
    await page.locator(`a[href="/events/${evSlug}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/events/${evSlug}`));
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await expect(page.getByText(/(?:750|٧٥٠)\s*ج\.م/).first()).toBeVisible();

    await page.fill('#event-attendee-name', 'د. طارق نبيل');
    await page.getByRole('button', { name: /احجز الآن وادفع إلكترونياً/ }).click();
    await expect(page).toHaveURL(/\/membership\/sandbox-checkout/);
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);

    await page.getByRole('button', { name: 'تأكيد دفع تجريبي ناجح' }).click();
    await expect(page).toHaveURL(/\/membership\/checkout-result/);
    await expect(page.getByText(/EVT-/).first()).toBeVisible();

    // 4. Confirm issued ticket appears in /student dashboard without Paymob mentions
    await page.goto('/student');
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await expect(page.getByRole('link', { name: evTitle })).toBeVisible();
    await expect(page.getByText(/EVT-/).first()).toBeVisible();
  });

  test('5. Admin Section Visibility Control hides a section live on / and restores it', async ({
    page,
  }) => {
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await clickAdminNavLink(page, /الموقع والمحتوى والتسويق/, /تخصيص الموقع \(Live Editor\)/);
    await expect(page).toHaveURL(/\/admin\/live-editor/);
    await page.getByRole('button', { name: /إظهار وإخفاء الأقسام العامة/ }).first().click();
    const toggleDiplomas = page.locator('#toggle-section-diplomas');
    await expect(toggleDiplomas).toBeVisible();

    // Ensure diplomas starts visible (aria-pressed="true")
    const initialPressed = await toggleDiplomas.getAttribute('aria-pressed');
    if (initialPressed !== 'true') {
      await toggleDiplomas.click();
      await expect(toggleDiplomas).toHaveAttribute('aria-pressed', 'true');
    }

    // Hide diplomas section
    await toggleDiplomas.click();
    await expect(toggleDiplomas).toHaveAttribute('aria-pressed', 'false');

    // Verify homepage hides diploma links when diplomas visibility is disabled
    await page.goto('/');
    await expect(page.locator('#courses-showcase a[href^="/diplomas/"]')).toHaveCount(0);

    // Re-enable diplomas section in /admin/live-editor so site returns to full state
    await page.goto('/admin/live-editor?area=sections');
    await expect(page.locator('#toggle-section-diplomas')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#toggle-section-diplomas').click();
    await expect(page.locator('#toggle-section-diplomas')).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/');
    await expect(page.locator('#courses-showcase a[href^="/diplomas/"]').first()).toBeVisible();
  });

  test('6. Excluded course standalone direct checkout, Quora /community Q&A, 100% attendance + competency cert approval, dual review & admin finance split', async ({
    page,
  }) => {
    const tag = Date.now();
    const courseSlug = `e2e-standalone-${tag}`;
    const courseTitle = `برنامج الأمان البيولوجي الفردي E2E ${tag}`;

    // 1. Admin creates standalone excluded course via Wizard UI and sets multi-instructor split in Finance page
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await page.getByRole('link', { name: /إدارة ومراجعة الكورسات/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/courses/);
    await page.getByRole('button', { name: /إضافة كورس جديد/ }).first().click();
    const wizardModal = page.getByRole('dialog', { name: 'إنشاء كورس جديد' });
    await expect(wizardModal).toBeVisible();

    const instOptVal = await wizardModal
      .getByTestId('wizard-select-instructor')
      .locator('option', { hasText: 'د/ الحسيني داود' })
      .first()
      .getAttribute('value');
    expect(instOptVal).toBeTruthy();
    await wizardModal.getByTestId('wizard-select-instructor').selectOption(instOptVal!);
    await wizardModal.getByTestId('wizard-input-title').fill(courseTitle);
    await wizardModal.locator('details summary', { hasText: 'إعدادات متقدمة' }).click();
    await wizardModal.getByTestId('wizard-input-slug').fill(courseSlug);
    await wizardModal
      .getByTestId('wizard-input-description')
      .fill(
        'برنامج تطبيقي غير مشمول بالاشتراك الشهري ومتاح للشراء المنفرد مع شهادة حضور وشهادة كفاءة.',
      );
    await wizardModal.getByTestId('wizard-create-curriculum').click();
    await wizardModal.getByTestId('wizard-step-tab-2').click();
    await wizardModal
      .getByTestId('wizard-input-thumbnail-url')
      .fill('/images/brand/course-biosecurity.webp');
    await wizardModal.getByTestId('wizard-next-to-step-3').click();
    await wizardModal.getByTestId('open-lesson-composer').click();
    await wizardModal.getByTestId('lesson-kind-ARTICLE').click();
    await wizardModal.getByTestId('lesson-article-content').fill('محتوى تطبيقي للدرس النصي');
    await wizardModal.getByTestId('wizard-new-lesson-title').fill('بروتوكول التطهير الكامل E2E');
    await wizardModal.getByTestId('wizard-add-lesson-btn').click();
    await expect(wizardModal.getByText('بروتوكول التطهير الكامل E2E').first()).toBeVisible();
    await wizardModal.getByTestId('wizard-next-to-step-4').click();
    await wizardModal.getByTestId('wizard-input-price-egp').fill('550');
    await wizardModal
      .locator('label', { hasText: 'مشمول ضمن باقات العضوية الشهرية والسنوية' })
      .locator('input[type="checkbox"]')
      .uncheck();
    await wizardModal.getByTestId('wizard-primary-publish-or-submit-btn').click();
    await expect(page.getByText(/تم اعتماد ونشر الكورس مباشرة/).first()).toBeVisible();

    // Configure multi-instructor revenue % in Admin Finance page
    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /المالية والطلبات والتسويات/);
    await expect(page).toHaveURL(/\/admin\/finance/);
    await expect(page.locator('#fin-target-id')).toBeVisible();
    const optionVal = await page
      .locator('#fin-target-id option', { hasText: courseTitle })
      .first()
      .getAttribute('value');
    expect(optionVal).toBeTruthy();
    await page.locator('#fin-target-id').selectOption(optionVal!);
    await page.getByRole('button', { name: /إضافة مدرب آخر للبرنامج/ }).click();
    await page.locator('#save-program-instructors-btn').click();
    await expect(
      page.getByText('تم حفظ توزيع المدربين والنسب المئوية وتسجيله في السجل الإداري'),
    ).toBeVisible();

    // 2. Student logs in, sees excluded notice on /courses/[slug], purchases ONLY this course cleanly
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/);

    await page.goto(`/courses/${courseSlug}`);
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await expect(page.getByText('غير مشمول في الاشتراك الشهري والسنوي')).toBeVisible();
    await page.locator('#direct-buy-course-btn').click();
    await expect(page).toHaveURL(/\/membership\/sandbox-checkout/);
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);

    await page.getByRole('button', { name: 'تأكيد دفع تجريبي ناجح' }).click();
    await expect(page).toHaveURL(/\/membership\/checkout-result/);
    await expect(page.getByText('تم تفعيل اشتراكك في البرنامج بنجاح!')).toBeVisible();

    // 3. Quora-style /community Q&A flow
    await page.goto('/community');
    await expect(page.locator('body')).not.toContainText(/paymob|باي موب|بايموب/i);
    await page.locator('#open-ask-question-btn').click();
    const qTitle = `سؤال تطبيقي في الأمان الحيوي E2E ${tag}`;
    await page.fill('#quora-title', qTitle);
    await page.fill(
      '#quora-body',
      'ما التركيز الأمثل للمطهرات الرباعية بعد تنظيف العنابر بين الدورات؟',
    );
    await page.getByRole('button', { name: 'نشر السؤال في المجتمع' }).click();
    await expect(page.getByText(qTitle)).toBeVisible();

    await page
      .locator('input[placeholder="أضف إجابتك أو خبرتك العملية على هذا السؤال..."]')
      .first()
      .fill('ينصح بالتركيز المعتمد من المصنع بعد التجفيف التام للأرضيات.');
    await page.getByRole('button', { name: 'نشر الإجابة' }).first().click();
    await expect(
      page.getByText('ينصح بالتركيز المعتمد من المصنع بعد التجفيف التام للأرضيات.'),
    ).toBeVisible();

    // 4. Complete lesson -> 100% -> Attendance Completion Cert -> Request Competency Cert + Dual Review
    await page.goto(`/learn/${courseSlug}`);
    await page.getByRole('button', { name: 'تحديد هذا الدرس كمكتمل' }).click();
    await expect(page.locator('#course-certificates-box').getByText('التقدم: 100%')).toBeVisible();
    await expect(page.getByRole('button', { name: /عرض شهادة الحضور/ })).toBeVisible();

    await page.fill('#comp-notes', 'تم تطبيق جميع بنود البروتوكول بنجاح E2E');
    await page.locator('#submit-competency-request-btn').click();
    await expect(page.getByText('قيد المراجعة لدى الإدارة والمدرب')).toBeVisible();

    await page.fill('#rev-comment', 'برنامج عملي ممتاز وشرح وافٍ من المدرب');
    await page.getByRole('button', { name: 'إرسال التقييم المرتبط بالمدرب والبرنامج' }).click();
    await expect(page.getByText('تم حفظ تقييمك للدورة والمدرب بنجاح')).toBeVisible();

    // 5. Instructor checks independent financial statement, dual reviews & approves Competency Cert
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/);
    await page.getByRole('button', { name: /كشف الحساب وشهادات الكفاءة/ }).first().click();
    await expect(page.getByText('كشف الحساب المالي المستقل للمدرب')).toBeVisible();
    await expect(page.getByText(/تقييمات المتدربين المرتبطة بك وبالبرامج/)).toBeVisible();
    await page.getByRole('button', { name: 'اعتماد شهادة الكفاءة' }).first().click();
    await expect(page.getByText('تم الاعتماد').first()).toBeVisible();

    // 6. Student verifies BOTH attendance & competency certificates + standalone purchase in /student
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/);
    await expect(page.getByText('البرامج والكورسات المشتراة بشكل مستقل').first()).toBeVisible();
    await expect(page.getByText('شهادة الكفاءة المهنية').first()).toBeVisible();
  });

  test('9. Super Admin <-> Instructor Direct Chat & Tasks workflow from Admin & Instructor Dashboards', async ({
    page,
  }) => {
    const tag = Date.now().toString().slice(-5);
    const taskTitle = `تجهيز حقيبة الأمان الحيوي التدريبية E2E ${tag}`;

    // 1. Admin / Super Admin logs in and opens Instructor Chat & Tasks route
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await clickAdminNavLink(page, /المستخدمون والمدربون والدعم/, /التواصل ومهام المدربين/);
    await expect(page).toHaveURL(/\/admin\/instructors\/tasks/);
    await expect(page.getByTestId('admin-instructor-collab-panel')).toBeVisible();

    const targetInstructorItem = page
      .locator('button[data-testid^="instructor-roster-item-"]', { hasText: 'د/ الحسيني داود' })
      .first();
    await expect(targetInstructorItem).toBeVisible();
    await targetInstructorItem.click();

    // 2. Assign a new task to the selected instructor
    await page.getByTestId('open-assign-task-modal-btn').click();
    await page.getByTestId('task-title-input').fill(taskTitle);
    await page
      .getByTestId('task-desc-input')
      .fill('يرجى مراجعة ورفع ملفات المحاضرات التطبيقية مع اختبار التقييم النهائي.');
    await page.getByTestId('task-priority-select').selectOption('URGENT');
    await page.getByTestId('submit-task-btn').click();

    await expect(page.getByText(taskTitle).first()).toBeVisible();

    // 3. Send a direct chat message from Super Admin to Instructor
    const adminMsg = `مرحباً دكتور، تم إسناد المهمة (${taskTitle})، يرجى البدء وتحديث الحالة.`;
    await page.getByTestId('admin-chat-input').fill(adminMsg);
    await page.getByTestId('admin-chat-send-btn').click();
    await expect(page.getByTestId('admin-instructor-chat-messages')).toContainText(adminMsg);

    // 4. Instructor logs in, opens Collab tab, views assigned task & chat message, replies
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/);

    await page.getByRole('button', { name: /المهام والتواصل مع الإدارة/ }).first().click();
    await expect(page.getByTestId('instructor-collab-panel')).toBeVisible();
    await expect(page.getByTestId('instructor-tasks-list')).toContainText(taskTitle);
    await expect(page.getByTestId('instructor-chat-messages')).toContainText(adminMsg);

    const instructorReply = `تم استلام المهمة (${tag}) وإنجازها بالكامل يا فندم.`;
    await page.getByTestId('instructor-chat-input').fill(instructorReply);
    await page.getByTestId('instructor-chat-send-btn').click();
    await expect(page.getByTestId('instructor-chat-messages')).toContainText(instructorReply);
  });
});
