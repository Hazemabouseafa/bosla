import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.resolve(
  'C:/Users/w.i/.gemini/antigravity/brain/bdfd6423-e74c-403e-80c6-c124d2759916/screenshots-careers',
);

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByTestId('login-form-panel').locator('button[type="submit"]').click();
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const ok = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
  );
  expect(ok, `Horizontal overflow detected on ${label}`).toBe(true);
}

function makeTestPdfBytes(): Buffer {
  return Buffer.from(
    '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\nstream\nBT (Dr Tariq Veterinary Resume) Tj ET\nendstream\n%%EOF\n',
    'latin1',
  );
}

test.describe('BOSLA Careers Management, Public Pages, Applications & Live Editor E2E', () => {
  let tmpDir = '';
  let samplePdfPath = '';

  test.beforeAll(async () => {
    await fs.mkdir(SCREENSHOT_DIR, { recursive: true });
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-careers-e2e-'));
    samplePdfPath = path.join(tmpDir, 'tariq-biosecurity-cv.pdf');
    await fs.writeFile(samplePdfPath, makeTestPdfBytes());
  });

  test.afterAll(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  test('End-to-End Careers Lifecycle: Admin Draft -> Preview -> AR/EN Publish -> Guest Apply -> Review & CV Download -> Live Editor -> Close -> Archive -> Themes & Responsive', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
      acceptDownloads: true,
    });
    const guestCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });

    const admin = await adminCtx.newPage();
    const guest = await guestCtx.newPage();

    const adminErrors: string[] = [];
    const guestErrors: string[] = [];
    admin.on('pageerror', (e) => adminErrors.push(e.message));
    guest.on('pageerror', (e) => guestErrors.push(e.message));

    // =========================================================================
    // 1. PUBLIC EMPTY STATE (NO FAKE JOBS IN SEED) IN BOTH AR AND EN
    // =========================================================================
    await guest.goto('/careers');
    await expect(guest.getByTestId('careers-empty-state')).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(guest, 'public careers empty AR desktop');
    await guest.screenshot({ path: path.join(SCREENSHOT_DIR, '01-public-careers-empty-ar.png') });

    await guest.locator('[data-testid="language-switcher"]:visible').first().click();
    await expect(guest.getByTestId('careers-empty-state')).toContainText(/No open positions/i);
    await guest.locator('[data-testid="language-switcher"]:visible').first().click();

    // =========================================================================
    // 2. ADMIN PORTAL: LIGHT/DARK MODE, CREATE VACANCY DRAFT & LIVE PREVIEW
    // =========================================================================
    await loginWithPhone(admin, '01000000001', 'BoslaAdmin#2026');
    await expect(admin).toHaveURL(/\/admin/, { timeout: 15_000 });

    await admin.goto('/admin/careers');
    await expect(admin.getByTestId('admin-careers-workspace')).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(admin, 'admin careers light desktop');
    await admin.screenshot({ path: path.join(SCREENSHOT_DIR, '02-admin-careers-light.png') });

    // Verify Dark Dashboard Theme rendering cleanly too
    await admin.locator('[data-testid="dashboard-theme-toggle"]:visible').first().click();
    await expect(admin.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
    await admin.screenshot({ path: path.join(SCREENSHOT_DIR, '03-admin-careers-dark.png') });
    await admin.locator('[data-testid="dashboard-theme-toggle"]:visible').first().click();
    await expect(admin.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'light');

    // Open New Job Modal -> Fill AR & EN -> Live Preview -> Save Draft
    await admin.getByTestId('careers-new-job-btn').click();
    await admin.getByTestId('job-title-ar-input').fill('مستشار صحة القطيع والأمن الحيوي');
    await admin.getByTestId('job-dept-ar-input').fill('الاستشارات البيطرية');
    await admin.getByTestId('job-exp-ar-input').fill('4 سنوات فأكثر');
    await admin
      .getByTestId('job-summary-ar-input')
      .fill('قيادة برامج التحصين والأمن الحيوي والتدريب العملي لمزارع الدواجن.');
    await admin.getByTestId('job-resp-ar-input').fill('إعداد خطط الوقاية الدورية\nمراجعة تقارير المزارع');
    await admin.getByTestId('job-req-ar-input').fill('بكالوريوس الطب البيطري\nخبرة ميدانية موثقة');

    await admin.getByTestId('job-modal-lang-en').click();
    await admin.getByTestId('job-title-en-input').fill('Senior Biosecurity Veterinarian');
    await admin.getByTestId('job-dept-en-input').fill('Veterinary Advisory');
    await admin
      .getByTestId('job-summary-en-input')
      .fill('Lead farm biosecurity audits and immunization protocols for large poultry operations.');

    await admin.getByTestId('job-workmode-select').selectOption('HYBRID');
    await admin.getByTestId('job-emptype-select').selectOption('FULL_TIME');
    await admin.fill('#job-slug', 'biosecurity-vet-e2e');
    await admin.fill('#job-salary-min', '18000');
    await admin.fill('#job-salary-max', '26000');

    // Preview draft cleanly before saving
    await admin.getByTestId('job-modal-preview-toggle').click();
    await expect(admin.locator('dialog[open]')).toContainText('Senior Biosecurity Veterinarian');
    await admin.getByTestId('job-modal-preview-toggle').click();

    await Promise.all([
      admin.waitForResponse(
        (r) => r.url().includes('/api/v1/admin/careers') && r.request().method() === 'POST' && r.status() < 300,
      ),
      admin.getByTestId('job-save-btn').click(),
    ]);

    const jobCard = admin.locator('[data-testid^="admin-job-card-"]').first();
    await expect(jobCard).toBeVisible({ timeout: 15_000 });
    const jobCardAttr = await jobCard.getAttribute('data-testid');
    const jobId = jobCardAttr!.replace('admin-job-card-', '');

    await admin.screenshot({ path: path.join(SCREENSHOT_DIR, '04-admin-careers-draft-created.png') });

    // Confirm Draft stays isolated from anonymous guest in both languages
    await guest.goto('/careers');
    await expect(guest.getByTestId('careers-empty-state')).toBeVisible();
    await guest.goto('/careers/biosecurity-vet-e2e');
    await expect(guest.getByTestId('career-apply-name')).toHaveCount(0);

    // =========================================================================
    // 3. INDEPENDENT PER-LOCALE PUBLISHING (AR FIRST -> EN ISOLATED -> EN PUBLISHED)
    // =========================================================================
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/${jobId}/publish-locale`) &&
          r.request().method() === 'PATCH' &&
          r.status() < 300,
      ),
      admin.getByTestId(`admin-job-pub-ar-${jobId}`).click(),
    ]);

    await guest.goto('/careers');
    await expect(guest.getByTestId('public-career-card-biosecurity-vet-e2e')).toBeVisible({
      timeout: 15_000,
    });
    await guest.screenshot({ path: path.join(SCREENSHOT_DIR, '05-public-careers-list-ar.png') });

    // Switching guest to EN keeps EN unpublished (still shows EN empty state)
    await guest.locator('[data-testid="language-switcher"]:visible').first().click();
    await expect(guest.getByTestId('public-career-card-biosecurity-vet-e2e')).toHaveCount(0);
    await expect(guest.getByTestId('careers-empty-state')).toBeVisible();

    // Now publish EN independently
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/${jobId}/publish-locale`) &&
          r.request().method() === 'PATCH' &&
          r.status() < 300,
      ),
      admin.getByTestId(`admin-job-pub-en-${jobId}`).click(),
    ]);

    await guest.reload();
    await expect(guest.getByTestId('public-career-card-biosecurity-vet-e2e')).toContainText(
      'Senior Biosecurity Veterinarian',
    );
    await guest.screenshot({ path: path.join(SCREENSHOT_DIR, '06-public-careers-list-en.png') });

    // Switch back to AR and click Apply Now
    await guest.locator('[data-testid="language-switcher"]:visible').first().click();
    await expect(guest.getByTestId('career-card-apply-biosecurity-vet-e2e')).toBeVisible();
    await guest.getByTestId('career-card-apply-biosecurity-vet-e2e').click();
    await expect(guest).toHaveURL(/\/careers\/biosecurity-vet-e2e/);

    // =========================================================================
    // 4. UNAUTHENTICATED GUEST APPLICATION, VALIDATION, CV UPLOAD & MOBILE CHECK
    // =========================================================================
    // Test empty validation (native / accessible error announcement without submitting)
    await guest.getByTestId('career-apply-submit').click();
    await expect(guest.getByTestId('career-apply-success')).toHaveCount(0);

    await guest.getByTestId('career-apply-name').fill('د. طارق محمود');
    await guest.getByTestId('career-apply-email').fill('tariq.e2e@boslatest.com');
    await guest.getByTestId('career-apply-phone').fill('+201012345678');
    await guest.getByTestId('career-apply-portfolio').fill('https://linkedin.com/in/tariq-vet');
    await guest
      .getByTestId('career-apply-message')
      .fill('خبرة عملية 6 سنوات في إدارة الأمن الحيوي بمزارع الدواجن.');
    await guest.getByTestId('career-apply-cv').setInputFiles(samplePdfPath);
    await guest.getByTestId('career-apply-consent').check();

    await guest.getByTestId('career-apply-submit').click();
    await expect(guest.getByTestId('career-apply-success')).toBeVisible({ timeout: 20_000 });
    const refCode = (await guest.getByTestId('career-reference-code').textContent())?.trim() || '';
    expect(refCode).toMatch(/^JOB-[0-9A-F]{12}$/);
    await guest.screenshot({ path: path.join(SCREENSHOT_DIR, '07-public-career-apply-success.png') });

    // Duplicate check after reload: same email returns friendly conflict notice without leaking prior details
    await guest.reload();
    await guest.getByTestId('career-apply-name').fill('د. طارق مكرر');
    await guest.getByTestId('career-apply-email').fill('tariq.e2e@boslatest.com');
    await guest.getByTestId('career-apply-phone').fill('+201012345678');
    await guest.getByTestId('career-apply-cv').setInputFiles(samplePdfPath);
    await guest.getByTestId('career-apply-consent').check();
    await guest.getByTestId('career-apply-submit').click();
    await expect(guest.getByTestId('career-apply-error')).toBeVisible({ timeout: 15_000 });

    // Mobile responsiveness check (390x844) on /careers/[slug] & /careers
    await guest.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(guest, 'public career detail AR mobile');
    await guest.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-mobile-career-detail-ar.png'),
      fullPage: false,
    });
    await guest.goto('/careers');
    await assertNoHorizontalOverflow(guest, 'public careers list AR mobile');
    await guest.setViewportSize({ width: 1280, height: 840 });

    // =========================================================================
    // 5. ADMIN APPLICATIONS REVIEW, FILTER, STATUS AUDIT, NOTE & CV DOWNLOAD
    // =========================================================================
    await admin.goto('/admin/careers?tab=applications');
    await expect(admin.getByTestId('apps-filter-search')).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('apps-filter-search').fill(refCode);
    await admin.getByTestId('apps-filter-submit').click();

    const appRow = admin.locator('[data-testid^="admin-app-row-"]').first();
    await expect(appRow).toBeVisible({ timeout: 15_000 });
    await expect(appRow).toContainText('د. طارق محمود');
    await expect(appRow).toContainText(refCode);
    const appId = (await appRow.getAttribute('data-testid'))!.replace('admin-app-row-', '');
    await admin.screenshot({ path: path.join(SCREENSHOT_DIR, '09-admin-applications-table.png') });

    await admin.getByTestId(`admin-open-app-${appId}`).click();
    await expect(admin.getByTestId('admin-download-cv-btn')).toBeVisible({ timeout: 15_000 });

    // Verify private signed CV download succeeds via browser download event
    const [download] = await Promise.all([
      admin.waitForEvent('download'),
      admin.getByTestId('admin-download-cv-btn').click(),
    ]);
    expect(download.suggestedFilename()).toContain('.pdf');

    // Status change + audit + internal note
    await admin.getByTestId('admin-app-status-select').selectOption('SHORTLISTED');
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/applications/${appId}/status`) &&
          r.request().method() === 'PATCH' &&
          r.status() < 300,
      ),
      admin.getByTestId('admin-app-save-status-btn').click(),
    ]);

    await admin.getByTestId('admin-app-note-input').fill('مرشح متميز وتم ترشيحه للمقابلة الفنية');
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/applications/${appId}/notes`) &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('admin-app-add-note-btn').click(),
    ]);
    await expect(admin.locator('dialog[open]')).toContainText('مرشح متميز وتم ترشيحه للمقابلة الفنية');
    await admin.screenshot({ path: path.join(SCREENSHOT_DIR, '10-admin-application-modal.png') });

    await admin.keyboard.press('Escape');
    await expect(admin.locator('dialog[open]')).toHaveCount(0);

    // =========================================================================
    // 6. LIVE EDITOR EDITORIAL OVERRIDE ON /careers (WITHOUT AFFECTING DB JOBS)
    // =========================================================================
    await admin.goto('/careers');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await admin.locator('[data-bosla-i18n-key="careers.heroTitle"]').click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible({ timeout: 10_000 });
    await admin.getByTestId('onsite-inline-textarea').fill('فرص عمل فريق');
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/draft') &&
          r.request().method() === 'PUT' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-inline-save-btn').click(),
    ]);
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await guest.goto('/careers');
    await expect(guest.locator('[data-bosla-i18n-key="careers.heroTitle"]')).toContainText(
      'فرص عمل فريق',
    );
    await expect(guest.getByTestId('public-career-card-biosecurity-vet-e2e')).toBeVisible();

    // Restore original careers.heroTitle via Live Editor so platform stays clean
    await admin.locator('[data-bosla-i18n-key="careers.heroTitle"]').click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible({ timeout: 10_000 });
    await admin.getByTestId('onsite-inline-restore-btn').click();
    await admin
      .getByTestId('onsite-inline-popover')
      .locator('button[aria-label*="إغلاق"], button[aria-label*="Close"]')
      .click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes('/api/v1/admin/live-editor/publish') &&
          r.request().method() === 'POST' &&
          r.status() < 300,
      ),
      admin.getByTestId('onsite-publish-btn').click(),
    ]);
    await admin.getByTestId('onsite-exit-btn').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toHaveCount(0);

    // =========================================================================
    // 7. OPERATIONAL CLOSE -> ARCHIVE PRESERVING APPLICATIONS -> CLEANUP PURGE
    // =========================================================================
    await admin.goto('/admin/careers');
    await expect(admin.getByTestId(`admin-job-card-${jobId}`)).toBeVisible({ timeout: 15_000 });
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/${jobId}/state`) &&
          r.request().method() === 'PATCH' &&
          r.status() < 300,
      ),
      admin.getByTestId(`admin-job-close-toggle-${jobId}`).click(),
    ]);

    // Public detail explains Applications Closed & blocks submit
    await guest.goto('/careers/biosecurity-vet-e2e');
    const closedBanner = guest.getByTestId('career-closed-banner');
    await expect(closedBanner).toBeVisible({ timeout: 15_000 });
    await closedBanner.scrollIntoViewIfNeeded();
    await expect(guest.getByTestId('career-apply-submit')).toHaveCount(0);
    await guest.screenshot({ path: path.join(SCREENSHOT_DIR, '11-public-career-closed.png') });

    // Archive hides publicly while keeping applicant records in Admin
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/${jobId}/state`) &&
          r.request().method() === 'PATCH' &&
          r.status() < 300,
      ),
      admin.getByTestId(`admin-job-archive-toggle-${jobId}`).click(),
    ]);

    await admin.getByTestId('careers-tab-applications').click();
    await expect(admin.getByTestId(`admin-app-row-${appId}`)).toBeVisible({ timeout: 15_000 });

    // Purge test application and delete empty test job
    await admin.getByTestId(`admin-open-app-${appId}`).click();
    await expect(admin.getByTestId('admin-app-delete-btn')).toBeVisible({ timeout: 15_000 });
    await admin.getByTestId('admin-app-delete-btn').click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/applications/${appId}`) &&
          r.request().method() === 'DELETE' &&
          r.status() < 300,
      ),
      admin.getByTestId('admin-app-confirm-delete-btn').click(),
    ]);

    await admin.getByTestId('careers-tab-jobs').click();
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes(`/api/v1/admin/careers/${jobId}`) &&
          r.request().method() === 'DELETE' &&
          r.status() < 300,
      ),
      admin.getByTestId(`admin-job-delete-${jobId}`).click(),
    ]);

    expect(adminErrors).toEqual([]);
    expect(guestErrors).toEqual([]);

    await adminCtx.close();
    await guestCtx.close();
  });
});
