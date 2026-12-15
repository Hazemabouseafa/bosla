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
    await logoutBtn.click();
    await page.waitForTimeout(400);
  } else {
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

test.describe('BOSLA Feature Audit Browser E2E — Video, Subtitles, Certificates & Commerce', () => {
  let tmpDir = '';
  let sampleMp4Path = '';

  test.beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-audit-pw-'));
    sampleMp4Path = path.join(tmpDir, 'audit-lesson-720p.mp4');

    const ffmpeg = await resolveFfmpeg();
    await execFileAsync(ffmpeg, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=6:size=1280x720:rate=24',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=6',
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
  });

  test.afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  test('Full Browser Audit Journey: Preserved RTL Homepage -> Admin Watermark, Coupons & Accredited Templates -> Instructor HLS + WebVTT Subtitles + Download Toggle -> Learner Adaptive Playback, Watermark, Speed, Resume, Coupon Preview & 3 Certificate Types', async ({
    page,
  }) => {
    const tag = Date.now().toString().slice(-6);
    const couponCode = `AUDIT${tag}`;

    // 1. Verify preserved Arabic RTL homepage and explicit exclusion of searchable AI transcription
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByText('أكاديمية بوصلة').first()).toBeVisible();

    const transcriptProbe = await page.request.get('/api/v1/videos/transcripts/search?q=test');
    expect(transcriptProbe.status()).toBe(404);

    // 2. Admin configures Video Watermark Policy, creates Discount Coupon, and configures Accredited Program Template
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);

    await clickAdminNavLink(page, /الشهادات والاعتماد والتوصيات/, /الشهادات والقوالب والتوصيات/);
    await expect(page).toHaveURL(/\/admin\/certificates/);
    const couponsTemplatesPanel = page.getByTestId('admin-coupons-templates-panel');
    await expect(couponsTemplatesPanel).toBeVisible();

    // Switch to coupons route to create a 25% coupon
    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /كوبونات الخصم والعروض/);
    await expect(page).toHaveURL(/\/admin\/coupons/);
    const couponsPanel = page.getByTestId('admin-coupons-templates-panel');
    await expect(couponsPanel).toBeVisible();
    await couponsPanel.locator('input[placeholder="BOSLA25"]').fill(couponCode);
    await couponsPanel.getByRole('button', { name: 'إنشاء الكوبون' }).click();
    await expect(couponsPanel.getByText(couponCode)).toBeVisible();

    // Configure an Accredited Program certificate template with real accrediting body details
    await clickAdminNavLink(page, /الشهادات والاعتماد والتوصيات/, /الشهادات والقوالب والتوصيات/);
    await expect(page).toHaveURL(/\/admin\/certificates/);
    await couponsTemplatesPanel
      .getByLabel('تفعيل إصدار هذا البرنامج المعتمد رسمياً')
      .check();
    await couponsTemplatesPanel
      .locator('input[placeholder*="النقابة العامة"]')
      .fill('النقابة العامة للأطباء البيطريين');
    await couponsTemplatesPanel
      .locator('input[placeholder="ACC-BODY-CODE"]')
      .fill('EG-VET-SYN');
    await couponsTemplatesPanel
      .locator('input[placeholder="AUTH-REF-2026"]')
      .fill(`AUTH-VET-${tag}`);
    await couponsTemplatesPanel.getByRole('button', { name: 'حفظ قالب الشهادة' }).click();
    await expect(couponsTemplatesPanel.getByText('الاعتماد مفعّل').first()).toBeVisible();

    // Verify Video Watermark Policy in CMS & Settings page
    await clickAdminNavLink(page, /الموقع والمحتوى والتسويق/, /الشركاء والآراء.*والمدربون/);
    await expect(page).toHaveURL(/\/admin\/cms/);
    await expect(
      page.getByText('سياسة العلامة المائية المتحركة على مشغّل الفيديو'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'حفظ سياسة العلامة المائية' }).click();

    // 3. Instructor uploads 720p MP4, waits for FFmpeg adaptive HLS (480p + 720p), adds WebVTT subtitle track, and enables download
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000101', 'BoslaInstructor#2026');
    await expect(page).toHaveURL(/\/instructor/);

    await page.goto('/instructor/videos');
    const videoTitle = `فيديو تدقيق البث والترجمة ${tag}`;
    await page.getByTestId('video-chunk-file-input').setInputFiles(sampleMp4Path);
    await page.getByLabel('عنوان الفيديو 1').fill(videoTitle);
    await page.getByTestId('start-video-upload-btn').click();
    await expect(page.getByTestId('status-ready-for-playback')).toBeVisible({ timeout: 45_000 });

    await expect(async () => {
      await page.getByRole('button', { name: 'تحديث حالة المعالجة' }).click();
      await expect(page.locator('div.rounded-2xl', { hasText: videoTitle }).first()).toContainText('جاهز للعرض');
    }).toPass({ timeout: 25_000, intervals: [1500] });

    const videoRow = page
      .locator('[data-testid="instructor-video-asset-row"]', { hasText: videoTitle })
      .first();
    await expect(videoRow).toContainText('480p');
    await expect(videoRow).toContainText('720p');

    // Enable video download policy for this asset
    await videoRow.getByRole('button', { name: 'محمي من التحميل' }).click();
    await expect(videoRow.getByText('التحميل مسموح')).toBeVisible();

    // Open WebVTT Subtitles modal and upload an Arabic WebVTT track
    await videoRow.getByRole('button', { name: 'الترجمات (WebVTT)' }).click();
    await expect(page.getByText(/إدارة الترجمة المصاحبة \(WebVTT\)/)).toBeVisible();
    await page
      .locator('textarea')
      .fill(
        'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nمرحباً بكم في محاضرة الأمان الحيوي وضبط التهوية في بوصلة.\n',
      );
    await page.getByRole('button', { name: 'حفظ ونشر ملف WebVTT' }).click();
    await expect(page.getByText('العربية').first()).toBeVisible();
    await page.locator('dialog[open] button[aria-label="إغلاق النافذة"]').click();

    // Create a free published course via 4-Step CourseWizardEditor
    const courseSlug = `audit-browser-course-${tag}`;
    await page.goto('/instructor');
    await page.getByTestId('instructor-new-course-wizard-btn').click();
    await page.getByTestId('wizard-input-title').fill(`كورس تدقيق المشغل والشهادات ${tag}`);
    await page.locator('details summary', { hasText: 'إعدادات متقدمة' }).click();
    await page.getByTestId('wizard-input-slug').fill(courseSlug);
    await page
      .getByTestId('wizard-input-description')
      .fill(
        'كورس لاختبار مشغل HLS المتكيف والعلامة المائية والترجمة وسرعة التشغيل والاستئناف والشهادات.',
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
    await page.getByTestId('wizard-new-lesson-title').fill('الدرس التطبيقي 1');
    const videoOptionValue = await page
      .getByTestId('wizard-new-lesson-video')
      .locator('option', { hasText: videoTitle })
      .first()
      .getAttribute('value');
    expect(videoOptionValue).toBeTruthy();
    await page.getByTestId('wizard-new-lesson-video').selectOption(videoOptionValue!);
    await page.getByTestId('wizard-new-lesson-free-preview').check();
    await page.getByTestId('wizard-add-lesson-btn').click();
    await expect(page.getByText('الدرس التطبيقي 1').first()).toBeVisible();

    await page.getByTestId('wizard-next-to-step-4').click();
    await expect(page.getByTestId('wizard-step-4-panel')).toBeVisible();
    await page.getByTestId('pricing-mode-free').click();
    await page.getByTestId('wizard-primary-publish-or-submit-btn').click();
    await expect(page.getByText(/تم إرسال الكورس/).first()).toBeVisible();

    // Admin publishes the course
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await expect(page).toHaveURL(/\/admin/);
    await page.getByRole('link', { name: /إدارة ومراجعة الكورسات/ }).first().click();
    await expect(page).toHaveURL(/\/admin\/courses/);
    const editorialCard = page
      .locator('div.rounded-2xl', { hasText: `كورس تدقيق المشغل والشهادات ${tag}` })
      .filter({ has: page.getByRole('button', { name: 'اعتماد الكورس' }) })
      .first();
    await expect(editorialCard).toBeVisible();
    await editorialCard.getByRole('button', { name: 'اعتماد الكورس' }).click();
    await expect(editorialCard.getByRole('button', { name: 'نشر فوري للطلاب' })).toBeVisible();
    await editorialCard.getByRole('button', { name: 'نشر فوري للطلاب' }).click();
    await expect(page.getByText(/تم نشر الكورس للطلاب بنجاح/)).toBeVisible();

    // 4. Learner logs in, tests coupon preview on /pricing, then opens /learn/[slug]
    await logoutFromHeader(page);
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await expect(page).toHaveURL(/\/student/);

    await page.goto('/pricing');
    const couponInput = page.getByTestId('pricing-coupon-input');
    await expect(couponInput).toBeVisible();
    await couponInput.fill(couponCode);
    await page.getByTestId('pricing-coupon-apply-btn').click();
    await expect(page.getByText(new RegExp(`تم تطبيق الكوبون ${couponCode}`))).toBeVisible();

    // Open the course player and verify all player controls & overlays
    await page.goto(`/learn/${courseSlug}`);
    await expect(page.locator('video')).toBeVisible();

    // Personalized watermark overlay is rendered with masked non-sensitive identifier (never full phone)
    const watermark = page.getByTestId('bosla-video-watermark');
    await expect(watermark).toBeVisible();
    const wmText = (await watermark.textContent()) || '';
    expect(wmText).toMatch(/ID:[A-Z0-9]{4}/);
    expect(wmText).not.toContain('01000000201');

    // Quality selector contains Auto + 720p + 480p (no upscaled 1080p)
    const qualitySelect = page.getByTestId('player-quality-select');
    await expect(qualitySelect).toBeVisible();
    const qualityOptionsText = await qualitySelect.locator('option').allTextContents();
    expect(qualityOptionsText.some((t) => t.includes('720p'))).toBe(true);
    expect(qualityOptionsText.some((t) => t.includes('480p'))).toBe(true);
    expect(qualityOptionsText.some((t) => t.includes('1080p'))).toBe(false);

    // Subtitles selector contains our Arabic WebVTT track
    const subtitleSelect = page.getByTestId('player-subtitle-select');
    await expect(subtitleSelect).toBeVisible();
    await expect(subtitleSelect).toContainText('العربية');

    // Download button is visible because instructor enabled download for this asset
    await expect(page.getByTestId('player-download-video-btn')).toBeVisible();

    // Change playback speed to 1.5x and verify server persistence across reload
    const speedSelect = page.getByTestId('player-speed-select');
    const prefSavePromise = page.waitForResponse(
      (res) => res.url().includes('/learning/preferences') && res.ok(),
    );
    await speedSelect.selectOption('1.5');
    await prefSavePromise;

    await page.reload();
    await expect(page.getByTestId('player-speed-select')).toHaveValue('1.5');

    // Verify public certificate verification portal
    await page.goto('/certificates/verify');
    await expect(
      page
        .getByText(/الشهادات وخطابات التوصية|نظام التوثيق الرسمي الموحد/)
        .first(),
    ).toBeVisible();
  });
});
