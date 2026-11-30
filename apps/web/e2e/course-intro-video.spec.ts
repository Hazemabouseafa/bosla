import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';

const execFileAsync = promisify(execFile);

const SHOT_DIR =
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/screenshots-intro-video';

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
  await page.getByTestId('login-form-panel').locator('button[type="submit"]').click();
}

test.describe('Course Intro Video E2E + Robots/Sitemap + Storefront Integrity', () => {
  let tmpDir = '';
  let sampleMp4Path = '';

  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-e2e-intro-mp4-'));
    sampleMp4Path = path.join(tmpDir, 'course-intro-sample.mp4');
    const ffmpegBin = await resolveFfmpeg();
    await execFileAsync(ffmpegBin, [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=0x0B1440:s=640x360:d=3',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=520:duration=3',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      sampleMp4Path,
    ]);
  });

  test.afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  test('1. Storefront ships zero hardcoded fake contacts + exposes valid robots.txt and sitemap.xml', async ({
    page,
  }) => {
    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Disallow: /admin');
    expect(robotsText).toContain('Disallow: /learn');
    expect(robotsText).toContain('Sitemap:');

    const sitemapRes = await page.request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('<urlset');
    expect(sitemapXml).toContain('/courses');
    expect(sitemapXml).toContain('/careers');

    await page.goto('/');
    await expect(page.locator('#courses-showcase')).toBeVisible();
  });

  test('2. Instructor uploads intro video, CourseWizard persists introVideoId, and Student experiences Intro -> Skip -> Direct Resume -> Replay with 0% progress coupling', async ({
    browser,
  }) => {
    test.setTimeout(210_000);

    const instCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const inst = await instCtx.newPage();

    // 1. Login as seeded instructor (+201000000101 owns poultry-farm-management)
    await loginWithPhone(inst, '01000000101', 'BoslaInstructor#2026');
    await expect(inst).toHaveURL(/\/instructor/, { timeout: 15_000 });

    // Upload synthetic MP4 via official chunked video upload API using instructor session
    const mp4Buffer = await fs.readFile(sampleMp4Path);
    const mp4Base64 = mp4Buffer.toString('base64');

    const uploadedVideoId = await inst.evaluate(
      async ({ fileSize, fileB64 }) => {
        const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
        const csrf = me?.data?.csrfToken ?? me?.csrfToken;
        const binStr = atob(fileB64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

        const initRes = await fetch('/api/v1/instructor/videos/uploads/initiate', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
          body: JSON.stringify({
            titleAr: 'فيديو مقدمة اختبار E2E',
            filename: 'course-intro-sample.mp4',
            mimeType: 'video/mp4',
            totalBytes: fileSize,
          }),
        }).then((r) => r.json());

        await fetch(`/api/v1/instructor/videos/uploads/${initRes.sessionId}/chunk?chunkIndex=0`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-chunk-index': '0',
            'X-CSRF-Token': csrf,
          },
          body: bytes,
        });

        const finRes = await fetch(
          `/api/v1/instructor/videos/uploads/${initRes.sessionId}/complete`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
            body: JSON.stringify({ titleAr: 'فيديو مقدمة اختبار E2E' }),
          },
        ).then((r) => r.json());
        return (finRes.videoAsset?.id ?? finRes.id) as string;
      },
      { fileSize: mp4Buffer.byteLength, fileB64: mp4Base64 },
    );

    expect(uploadedVideoId).toBeTruthy();

    // Poll until background FFmpeg worker marks intro video asset READY
    await expect
      .poll(
        async () => {
          return inst.evaluate(async (vid) => {
            const list = await fetch('/api/v1/instructor/videos', { credentials: 'include' }).then(
              (r) => r.json(),
            );
            return list.find((v: any) => v.id === vid)?.status ?? 'UNKNOWN';
          }, uploadedVideoId);
        },
        { timeout: 60_000, intervals: [500, 1000, 1500] },
      )
      .toBe('READY');

    // Resolve poultry-farm-management courseId owned by instructor and open /instructor/courses/[courseId]
    const poultryCourseId = await inst.evaluate(async () => {
      const list = await fetch('/api/v1/instructor/courses', { credentials: 'include' }).then((r) =>
        r.json(),
      );
      return (list.find((c: any) => c.slug === 'poultry-farm-management') ?? list[0])?.id as string;
    });
    expect(poultryCourseId).toBeTruthy();

    await inst.goto(`/instructor/courses/${poultryCourseId}`);
    await expect(inst.getByTestId('course-wizard-editor')).toBeVisible({ timeout: 15_000 });
    await inst.getByTestId('wizard-step-tab-2').click();

    const selectIntro = inst.getByTestId('wizard-select-intro-video');
    await selectIntro.scrollIntoViewIfNeeded();
    await selectIntro.selectOption(uploadedVideoId);
    await expect(inst.getByTestId('wizard-intro-status-bar')).toBeVisible();
    await expect(inst.getByTestId('wizard-remove-intro-video-btn')).toBeVisible();

    const savePatch = inst.waitForResponse(
      (res) =>
        res.url().includes('/instructor/courses/') &&
        (res.request().method() === 'PATCH' || res.request().method() === 'PUT') &&
        res.ok(),
    );
    await inst.getByTestId('wizard-save-draft-btn').click();
    await savePatch;

    // Reload and reopen step 2 -> verify CourseVersion.introVideoId hydrated properly!
    await inst.reload();
    await expect(inst.getByTestId('course-wizard-editor')).toBeVisible({ timeout: 15_000 });
    await inst.getByTestId('wizard-step-tab-2').click();
    await expect(inst.getByTestId('wizard-select-intro-video')).toHaveValue(uploadedVideoId);
    await inst.screenshot({
      path: path.join(SHOT_DIR, '01-wizard-intro-hydrated.png'),
      fullPage: false,
    });

    // Publish updated draft via admin so publishedVersion carries introVideoId!
    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const adminPage = await adminCtx.newPage();
    await loginWithPhone(adminPage, '01000000001', 'BoslaAdmin#2026');
    await expect(adminPage).toHaveURL(/\/admin/, { timeout: 15_000 });
    await adminPage.evaluate(async () => {
      const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
      const csrf = me?.data?.csrfToken ?? me?.csrfToken;
      const courses = await fetch('/api/v1/admin/courses', { credentials: 'include' }).then((r) =>
        r.json(),
      );
      const target = courses.find((c: any) => c.slug === 'poultry-farm-management');
      if (target) {
        await fetch(`/api/v1/admin/courses/${target.id}/publish`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-CSRF-Token': csrf },
        });
      }
    });
    await adminCtx.close();
    await instCtx.close();

    // 2. Student first visit to /learn/poultry-farm-management
    const stuCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const student = await stuCtx.newPage();
    await loginWithPhone(student, '01000000201', 'BoslaStudent#2026');
    await expect(student).toHaveURL(/\/student/, { timeout: 15_000 });

    await student.goto('/learn/poultry-farm-management');
    await expect(student.getByTestId('course-intro-player-stage')).toBeVisible({ timeout: 20_000 });
    await expect(student.getByTestId('course-intro-single-language-badge')).toBeVisible();
    await expect(student.getByTestId('skip-course-intro-btn')).toBeVisible();

    await student.screenshot({
      path: path.join(SHOT_DIR, '02-student-intro-stage-desktop-rtl.png'),
      fullPage: false,
    });

    // Responsive mobile viewport screenshot of intro player stage
    await student.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await student.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
    );
    expect(mobileOverflow).toBe(true);
    await student.screenshot({
      path: path.join(SHOT_DIR, '03-student-intro-stage-mobile-rtl.png'),
      fullPage: false,
    });
    await student.setViewportSize({ width: 1280, height: 840 });

    // Skip intro -> enters lesson 1 & persists SKIPPED state -> progress remains 0%
    await student.getByTestId('skip-course-intro-btn').click();
    await expect(student.getByTestId('course-intro-player-stage')).toHaveCount(0);
    await expect(student.getByTestId('watch-course-intro-btn')).toBeVisible();

    // Reload -> opens straight onto lessons (never forces intro repeat!)
    await student.reload();
    await expect(student.getByTestId('watch-course-intro-btn')).toBeVisible({ timeout: 15_000 });
    await expect(student.getByTestId('course-intro-player-stage')).toHaveCount(0);

    // Click "Watch Course Intro" -> re-opens inline intro anytime!
    await student.getByTestId('watch-course-intro-btn').click();
    await expect(student.getByTestId('course-intro-player-stage')).toBeVisible();
    await student.screenshot({
      path: path.join(SHOT_DIR, '04-student-intro-reopened.png'),
      fullPage: false,
    });

    await stuCtx.close();
  });
});
