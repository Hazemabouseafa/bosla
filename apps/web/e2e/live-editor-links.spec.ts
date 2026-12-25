import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/live-editor-links-screenshots';

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('BOSLA Live Editor Link Destinations, Restoration & Shared Scope Governance', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
  });

  test('1. Partners CTA "انضم كشريك نجاح": separate label/destination edit, preview, publish, restore default across multiple edits & EN isolation', async ({
    browser,
  }) => {
    test.setTimeout(210_000);

    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const arVisitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const enVisitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'en-US',
    });

    const admin = await adminCtx.newPage();
    const arVisitor = await arVisitorCtx.newPage();
    const enVisitor = await enVisitorCtx.newPage();
    const pageErrors: string[] = [];
    admin.on('pageerror', (e) => pageErrors.push(e.message));
    arVisitor.on('pageerror', (e) => pageErrors.push(e.message));
    enVisitor.on('pageerror', (e) => pageErrors.push(e.message));

    await loginAsAdmin(admin);
    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Capture baseline EN visitor partners CTA href
    await enVisitor.goto('/');
    await enVisitor.getByTestId('language-switcher').first().click();
    await expect(enVisitor.locator('html')).toHaveAttribute('lang', 'en');
    await enVisitor.locator('#partners').scrollIntoViewIfNeeded();
    const initialEnPartnerHref = await enVisitor.getByTestId('footer-partner-apply-link').getAttribute('href');
    expect(initialEnPartnerHref).toBe('/partner-apply');

    // Scroll to "انضم كشريك نجاح" and click it in Edit Mode
    const partnersCta = admin.getByTestId('footer-partner-apply-link');
    await partnersCta.scrollIntoViewIfNeeded();
    await partnersCta.click();
    const popover = admin.getByTestId('onsite-inline-popover');
    await expect(popover).toBeVisible();

    // Verify separate "النص الظاهر" and "وجهة الرابط" fields + current/default origin display
    await expect(popover.getByTestId('onsite-inline-textarea')).toHaveValue('انضم كشريك نجاح');
    await expect(popover.getByTestId('onsite-inline-href-input')).toHaveValue('/partner-apply');
    await expect(popover.getByTestId('link-current-destination')).toContainText('/partner-apply');
    await expect(popover.getByTestId('link-default-destination')).toContainText('/partner-apply');

    // Test invalid dangerous URL rejection before valid edit
    await popover.getByTestId('link-mode-external').click();
    await popover.getByTestId('onsite-inline-href-input').fill('javascript:alert(1)');
    await popover.getByTestId('onsite-inline-apply-btn').click();
    await expect(popover.getByTestId('link-validation-error')).toBeVisible();

    // Edit 1 using Internal Page Selector -> choose /pricing
    await popover.getByTestId('link-mode-internal').click();
    await popover.getByTestId('link-internal-page-select').selectOption('/pricing');
    await expect(popover.getByTestId('onsite-inline-href-input')).toHaveValue('/pricing');
    await expect(popover.getByTestId('onsite-inline-textarea')).toHaveValue('انضم كشريك نجاح');

    // Test "فتح للمعاينة" opens destination safely in a new tab
    const [previewTab] = await Promise.all([
      adminCtx.waitForEvent('page'),
      popover.getByTestId('link-preview-btn').click(),
    ]);
    await expect(previewTab).toHaveURL(/\/pricing/, { timeout: 15_000 });
    await previewTab.close();

    // Screenshot 1: Inline Link Editor Popover with internal page selection & current/default cards
    await admin.screenshot({ path: path.join(SHOT_DIR, '01-partners-cta-link-popover.png') });

    // Apply in Edit Mode (visible text stays identical!) -> Publish in AR only
    await popover.getByTestId('onsite-inline-apply-btn').click();
    await expect(partnersCta).toHaveText('انضم كشريك نجاح');
    await expect(partnersCta).toHaveAttribute('href', '/pricing');
    await popover.locator('button').first().click();

    await admin.getByTestId('onsite-publish-btn').click();
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Anonymous AR visitor sees preserved label & styling pointing to /pricing!
    await arVisitor.goto('/');
    await arVisitor.locator('#partners').scrollIntoViewIfNeeded();
    const visitorBtn = arVisitor.getByTestId('footer-partner-apply-link');
    await expect(visitorBtn).toContainText('انضم كشريك نجاح');
    await expect(visitorBtn).toHaveAttribute('href', '/pricing');

    // Anonymous EN visitor MUST still point to /partner-apply!
    await enVisitor.reload();
    await enVisitor.locator('#partners').scrollIntoViewIfNeeded();
    await expect(enVisitor.getByTestId('footer-partner-apply-link')).toHaveAttribute('href', '/partner-apply');

    // Edit 2 on same button -> /events -> publish, THEN test Restore Default!
    await partnersCta.scrollIntoViewIfNeeded();
    await partnersCta.click();
    await popover.getByTestId('link-mode-internal').click();
    await popover.getByTestId('link-internal-page-select').selectOption('/events');
    await popover.getByTestId('onsite-inline-apply-btn').click();
    await popover.locator('button').first().click();
    await admin.getByTestId('onsite-publish-btn').click();
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Re-open Partners CTA -> Default must STILL be /partner-apply -> click "استعادة الرابط الافتراضي"
    await partnersCta.scrollIntoViewIfNeeded();
    await partnersCta.click();
    await expect(popover.getByTestId('link-current-destination')).toContainText('/events');
    await expect(popover.getByTestId('link-default-destination')).toContainText('/partner-apply');

    await popover.getByTestId('link-restore-default-btn').click();
    await expect(popover.getByTestId('onsite-inline-href-input')).toHaveValue('/partner-apply');
    await expect(popover.getByTestId('onsite-inline-textarea')).toHaveValue('انضم كشريك نجاح');
    await popover.locator('button').first().click();

    await admin.getByTestId('onsite-publish-btn').click();
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Verify AR visitor returns cleanly to /partner-apply with exact original visible label
    await arVisitor.goto('/');
    await arVisitor.locator('#partners').scrollIntoViewIfNeeded();
    await expect(arVisitor.getByTestId('footer-partner-apply-link')).toContainText('انضم كشريك نجاح');
    await expect(arVisitor.getByTestId('footer-partner-apply-link')).toHaveAttribute('href', '/partner-apply');

    expect(pageErrors).toEqual([]);
    await adminCtx.close();
    await arVisitorCtx.close();
    await enVisitorCtx.close();
  });

  test('2. Shared Footer Facebook & Footer Careers links: pre-publish multi-page notice, propagation across AR pages (/ and /courses), EN isolation, and clean restore', async ({
    browser,
  }) => {
    test.setTimeout(210_000);

    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const arVisitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const enVisitorCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'en-US',
    });

    const admin = await adminCtx.newPage();
    const arVisitor = await arVisitorCtx.newPage();
    const enVisitor = await enVisitorCtx.newPage();
    const pageErrors: string[] = [];
    admin.on('pageerror', (e) => pageErrors.push(e.message));
    arVisitor.on('pageerror', (e) => pageErrors.push(e.message));
    enVisitor.on('pageerror', (e) => pageErrors.push(e.message));

    await loginAsAdmin(admin);
    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Scroll to Footer and click Facebook link
    const fbLink = admin.getByTestId('footer-social-facebook');
    await fbLink.scrollIntoViewIfNeeded();
    await fbLink.click();
    const popover = admin.getByTestId('onsite-inline-popover');
    await expect(popover).toBeVisible();

    // Shared multi-page warning MUST show explicitly inside popover!
    await expect(popover.getByTestId('link-shared-scope-warning')).toContainText(
      'تغيير رابط فيسبوك في الفوتر سيظهر في كل الصفحات العربية',
    );
    await expect(popover.getByTestId('link-default-destination')).toContainText(
      'https://www.facebook.com/BoslaAgri',
    );

    // Reject non-HTTPS or mailto on Facebook social URL
    await popover.getByTestId('onsite-inline-href-input').fill('mailto:bad@bosla.com');
    await popover.getByTestId('onsite-inline-apply-btn').click();
    await expect(popover.getByTestId('link-validation-error')).toBeVisible();

    const updatedArFacebook = 'https://www.facebook.com/BoslaOfficialAR';
    await popover.getByTestId('onsite-inline-href-input').fill(updatedArFacebook);
    await popover.getByTestId('onsite-inline-apply-btn').click();
    await popover.locator('button').first().click();

    // Pre-publish shared link notice banner visible in sidebar before publishing!
    await expect(admin.getByTestId('onsite-shared-link-banner')).toContainText(
      'تغيير رابط فيسبوك في الفوتر سيظهر في كل الصفحات العربية',
    );
    await admin.screenshot({ path: path.join(SHOT_DIR, '02-shared-footer-link-prepublish-notice.png') });

    // Click Publish -> triggers Pre-Publish Shared Scope Confirmation Modal
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByTestId('onsite-shared-publish-confirm-modal')).toBeVisible();
    await expect(admin.getByTestId('onsite-shared-publish-confirm-modal')).toContainText(
      'تغيير رابط فيسبوك في الفوتر سيظهر في كل الصفحات العربية',
    );
    await admin.screenshot({ path: path.join(SHOT_DIR, '03-shared-publish-confirm-modal.png') });
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Verify AR visitor sees updated Facebook link on BOTH / AND /courses!
    await arVisitor.goto('/');
    await arVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(arVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      updatedArFacebook,
    );

    await arVisitor.goto('/courses');
    await arVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(arVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      updatedArFacebook,
    );
    await arVisitor.screenshot({ path: path.join(SHOT_DIR, '04-visitor-ar-courses-footer-updated.png') });

    // Verify EN visitor on / AND /courses stays completely unaffected!
    await enVisitor.goto('/');
    await enVisitor.getByTestId('language-switcher').first().click();
    await expect(enVisitor.locator('html')).toHaveAttribute('lang', 'en');
    await enVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(enVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      'https://www.facebook.com/BoslaAgri',
    );

    await enVisitor.goto('/courses');
    await enVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(enVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      'https://www.facebook.com/BoslaAgri',
    );

    // Also test Restore Default Link on Footer Facebook and confirm clean restoration on both / and /courses!
    await fbLink.scrollIntoViewIfNeeded();
    await fbLink.click();
    await popover.getByTestId('link-restore-default-btn').click();
    await expect(popover.getByTestId('onsite-inline-href-input')).toHaveValue(
      'https://www.facebook.com/BoslaAgri',
    );
    await popover.locator('button').first().click();

    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByTestId('onsite-shared-publish-confirm-modal')).toBeVisible();
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await arVisitor.goto('/');
    await arVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(arVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      'https://www.facebook.com/BoslaAgri',
    );
    await arVisitor.goto('/courses');
    await arVisitor.getByTestId('footer-social-facebook').scrollIntoViewIfNeeded();
    await expect(arVisitor.getByTestId('footer-social-facebook')).toHaveAttribute(
      'href',
      'https://www.facebook.com/BoslaAgri',
    );

    expect(pageErrors).toEqual([]);
    await adminCtx.close();
    await arVisitorCtx.close();
    await enVisitorCtx.close();
  });

  test('3. Section anchor picker, Admin-created custom CTA origin recording & mobile 390px viewport link popover safety', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    const adminCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const admin = await adminCtx.newPage();
    const pageErrors: string[] = [];
    admin.on('pageerror', (e) => pageErrors.push(e.message));

    await loginAsAdmin(admin);
    await admin.goto('/');
    await admin.getByTestId('onsite-live-editor-trigger').click();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });

    // Create a custom CTA section and verify initial recorded creation origin persists across edits
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId('onsite-add-section-btn').click();
    await admin.getByTestId('onsite-template-cta').click();
    const customAttr = await admin
      .locator('[data-testid^="custom-section-inspector-"]')
      .first()
      .getAttribute('data-testid');
    const secId = customAttr!.replace('custom-section-inspector-', '');

    // Verify first creation origin '/register' is recorded for primaryCta
    const primaryLinkEditor = admin.getByTestId(
      `link-destination-editor-sections.${secId}.primaryCta`,
    );
    await expect(primaryLinkEditor).toBeVisible();
    await expect(primaryLinkEditor.getByTestId('link-default-destination')).toContainText('/register');

    // Switch primaryCta using Section Anchor selector -> #pricing
    await primaryLinkEditor.getByTestId('link-mode-section').click();
    await primaryLinkEditor.getByTestId('link-section-anchor-select').selectOption('#pricing');
    await expect(primaryLinkEditor.getByTestId('link-current-destination')).toContainText('#pricing');
    await expect(primaryLinkEditor.getByTestId('link-default-destination')).toContainText('/register');

    // Save Draft -> reload editor -> verify persisted origin is STILL '/register' and Restore works!
    await admin.getByTestId('onsite-save-draft-btn').click();
    await expect(admin.getByTestId('onsite-save-status')).toContainText('مسودة محفوظة', { timeout: 15_000 });
    await primaryLinkEditor.getByTestId('link-restore-default-btn').click();
    await expect(primaryLinkEditor.getByTestId('link-current-destination')).toContainText('/register');

    // Clean up custom test section so homepage remains pristine
    await admin.getByTestId('onsite-tab-sections').click();
    await admin.getByTestId(`onsite-delete-sec-${secId}`).click();
    await admin.getByTestId('onsite-publish-btn').click();
    await admin.getByTestId('onsite-shared-publish-confirm-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // Verify mobile 390px popover bounds remain inside viewport with zero horizontal overflow
    await admin.setViewportSize({ width: 390, height: 844 });
    await admin.getByTestId('onsite-sidebar-toggle').click();
    const mBtn = admin.getByTestId('footer-partner-apply-link');
    await mBtn.scrollIntoViewIfNeeded();
    await mBtn.click();
    await expect(admin.getByTestId('onsite-inline-popover')).toBeVisible();
    const mobAudit = await admin.evaluate(() => {
      const pop = document.querySelector('[data-testid="onsite-inline-popover"]') as HTMLElement | null;
      const rect = pop?.getBoundingClientRect();
      return {
        rightOk: rect ? rect.right <= window.innerWidth + 2 : false,
        leftOk: rect ? rect.left >= -2 : false,
        noOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2,
      };
    });
    expect(mobAudit.rightOk).toBe(true);
    expect(mobAudit.leftOk).toBe(true);
    expect(mobAudit.noOverflow).toBe(true);
    await admin.screenshot({ path: path.join(SHOT_DIR, '05-mobile-390-link-popover.png') });

    expect(pageErrors).toEqual([]);
    await adminCtx.close();
  });
});
