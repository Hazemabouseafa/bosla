import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOT_DIR =
  __dirname + '/../test-results-evidence/policies-screenshots';

const VERBATIM_POLICIES = {
  privacy: {
    route: '/privacy',
    linkTestId: 'footer-privacy-link',
    footerLabelAr: 'سياسة الخصوصية',
    footerLabelEn: 'Privacy Policy',
    titleAr: 'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
    titleEn: 'Privacy Policy — BOSLA Academy',
    clausesAr: [
      'تجمع أكاديمية بوصلة البيانات اللازمة لتقديم خدماتها فقط: الاسم، ورقم الهاتف، والبريد الإلكتروني عند التسجيل في الدورات أو طلب الكتاب أو الخدمات.',
      'تُستخدم هذه البيانات لتسجيلك في الدورات، ومتابعة تقدمك، وتوصيل الطلبات، والتواصل معك بخصوص طلبك أو دورتك فقط.',
      'لا نبيع بياناتك أو نشاركها مع أي طرف ثالث، إلا إذا كان ذلك ضروريًا لتقديم الخدمة (مثل مزودي الخدمات التقنية اللازمة لتشغيل المنصة) أو إذا طلب القانون ذلك.',
      'يمكنك طلب تعديل بياناتك أو حذفها بالتواصل معنا عبر واتساب 01001226683 أو عبر موقع bosla.academy.',
      'الموقع قد يستخدم ملفات تعريف الارتباط (Cookies) لتحسين تجربة الاستخدام وقياس الأداء.',
    ],
  },
  terms: {
    route: '/terms',
    linkTestId: 'footer-terms-link',
    footerLabelAr: 'الشروط والأحكام',
    footerLabelEn: 'Terms & Conditions',
    titleAr: 'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
    titleEn: 'Terms & Conditions — BOSLA Academy',
    clausesAr: [
      'باستخدامك موقع bosla.academy أو التسجيل في دورات أكاديمية بوصلة، فأنت توافق على هذه الشروط.',
      'تظهر الأسعار بالجنيه المصري داخل مصر، وقد يظهر سعر دولي بالدولار الأمريكي خارج مصر. يظهر المبلغ والعملة قبل تأكيد الشراء.',
      'المحتوى التعليمي (فيديوهات، ملفات، اختبارات) مخصص للاستخدام الشخصي للمشترك فقط، ولا يجوز نسخه أو إعادة نشره أو بيعه.',
      'تحتفظ الأكاديمية بحق تحديث محتوى الدورات أو مواعيدها، مع إبلاغ المشتركين بأي تغيير جوهري.',
      'شهادات إتمام الدورات تُمنح للمشتركين الذين يستوفون متطلبات الدورة كما هو معلن في وصفها.',
      'الدفع يتم عبر وسائل الدفع المتاحة على الموقع وقت الشراء.',
      'لأي استفسار أو شكوى: واتساب 01001226683 أو عبر موقع bosla.academy.',
    ],
  },
  'return-refund': {
    route: '/return-refund',
    linkTestId: 'footer-return-refund-link',
    footerLabelAr: 'سياسة الاستبدال والاسترجاع',
    footerLabelEn: 'Return & Refund Policy',
    titleAr: 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
    titleEn: 'Return & Refund Policy — BOSLA Academy',
    clausesAr: [
      'أكاديمية بوصلة منصة تعليمية إلكترونية تقدم دورات تدريبية في مجال الطب البيطري والإنتاج الحيواني والدواجن والأعلاف وإدارة المزارع والتسويق البيطري.',
      'الدورة الأولى (الوحدة الأولى) مجانية في العروض المعلنة على الموقع.',
      'بعد بدء الوصول إلى المحتوى المدفوع للدورة، لا يمكن استرجاع المبلغ، لأن المحتوى رقمي ويُتاح بالكامل للمشترك فور الدفع.',
      'إذا لم يتمكن المشترك من الوصول إلى الدورة بسبب مشكلة تقنية من جانب الأكاديمية، يتم حل المشكلة أو تحويله إلى دورة بديلة بنفس القيمة، أو استرداد المبلغ خلال 5 أيام عمل من تاريخ الطلب.',
      'طلبات الاسترجاع تُرسل عبر واتساب على الرقم 01001226683 أو عبر موقع bosla.academy، مع ذكر اسم المشترك ورقم الطلب.',
    ],
  },
} as const;

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(hasOverflow).toBe(false);
}

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.fill('#login-phone', '01000000001');
  await page.fill('#login-pass', 'BoslaAdmin#2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
}

test.describe('BOSLA Three Legal & Refund Policies — Footer, Verbatim Copy, Mobile, & Live Editor', () => {
  test.beforeAll(async () => {
    await fs.mkdir(SHOT_DIR, { recursive: true });
  });

  test('1. Desktop Footer navigation, direct visitor access, verbatim Arabic content match, and EN LTR alignment', async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const arCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'ar-EG',
    });
    const enCtx = await browser.newContext({
      viewport: { width: 1280, height: 840 },
      locale: 'en-US',
    });
    const arPage = await arCtx.newPage();
    const enPage = await enCtx.newPage();
    const pageErrors: string[] = [];
    arPage.on('pageerror', (e) => pageErrors.push(e.message));
    enPage.on('pageerror', (e) => pageErrors.push(e.message));

    // Check Homepage Footer in AR: all 3 policy links present once, concise policy name only
    await arPage.goto('/');
    const footer = arPage.locator('footer').first();
    await footer.scrollIntoViewIfNeeded();
    await expect(footer.getByTestId('footer-privacy-link')).toHaveCount(1);
    await expect(footer.getByTestId('footer-terms-link')).toHaveCount(1);
    await expect(footer.getByTestId('footer-return-refund-link')).toHaveCount(1);
    await expect(footer.getByTestId('footer-privacy-link')).toHaveText('سياسة الخصوصية');
    await expect(footer.getByTestId('footer-terms-link')).toHaveText('الشروط والأحكام');
    await expect(footer.getByTestId('footer-return-refund-link')).toHaveText(
      'سياسة الاستبدال والاسترجاع',
    );
    await arPage.screenshot({ path: path.join(SHOT_DIR, '01-desktop-footer-ar.png') });

    // Navigate to each policy from Footer & verify verbatim Arabic content + single title
    for (const key of ['privacy', 'terms', 'return-refund'] as const) {
      const spec = VERBATIM_POLICIES[key];
      await arPage.goto('/');
      const link = arPage.locator('footer').first().getByTestId(spec.linkTestId);
      await expect(link).toBeVisible();
      await link.click();
      await expect(arPage).toHaveURL(new RegExp(`${spec.route}$`), { timeout: 15_000 });

      // Single H1 with exact title
      const headings = arPage.locator('h1');
      await expect(headings).toHaveCount(1);
      await expect(headings.first()).toHaveText(spec.titleAr);

      const card = arPage.getByTestId(`policy-content-card-${key}`);
      await expect(card).toBeVisible();

      // Verify exact clauses in order
      const listItems = await arPage
        .getByTestId(`policy-clauses-list-${key}`)
        .locator('li')
        .allInnerTexts();
      expect(listItems.map((t) => t.trim())).toEqual([...spec.clausesAr]);

      // Verify exact numbers & business metadata
      const metaText = await arPage.getByTestId(`policy-business-meta-${key}`).innerText();
      expect(metaText).toContain('بيانات النشاط:');
      expect(metaText).toContain('رقم التسجيل الضريبي: 508726530');
      expect(metaText).toContain('الموقع: Cairo, Egypt');

      const fullMain = await arPage.locator('main').innerText();
      expect(fullMain).toContain('01001226683');
      expect(fullMain).toContain('508726530');
      if (key === 'return-refund') {
        expect(fullMain).toContain('5 أيام عمل');
      }

      await assertNoHorizontalOverflow(arPage);
      await arPage.screenshot({ path: path.join(SHOT_DIR, `02-desktop-${key}-ar.png`) });

      // Also verify direct visitor navigation in EN (?lang=en) has proper LTR direction
      await enPage.goto(`${spec.route}?lang=en`);
      await expect(enPage.locator('html')).toHaveAttribute('lang', 'en');
      await expect(enPage.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(enPage.locator('h1').first()).toHaveText(spec.titleEn);
      await expect(enPage.getByTestId('legal-draft-translation-notice')).toBeVisible();
      await expect(enPage.getByTestId(`policy-business-meta-${key}`)).toContainText('508726530');
      await expect(enPage.getByTestId(`policy-business-meta-${key}`)).toContainText('Cairo, Egypt');
      await assertNoHorizontalOverflow(enPage);
      if (key === 'return-refund') {
        await enPage.screenshot({ path: path.join(SHOT_DIR, '03-desktop-return-refund-en.png') });
      }
    }

    expect(pageErrors).toEqual([]);
    await arCtx.close();
    await enCtx.close();
  });

  test('2. Mobile (390px) Footer links and policy page responsiveness without horizontal overflow', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'ar-EG',
    });
    const page = await mobileCtx.newPage();

    await page.goto('/');
    const footer = page.locator('footer').first();
    await footer.scrollIntoViewIfNeeded();

    const privacyLink = footer.getByTestId('footer-privacy-link');
    const termsLink = footer.getByTestId('footer-terms-link');
    const refundLink = footer.getByTestId('footer-return-refund-link');
    await expect(privacyLink).toBeVisible();
    await expect(termsLink).toBeVisible();
    await expect(refundLink).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '04-mobile-390-footer.png') });

    // Click Return & Refund Policy on mobile -> lands directly and fits 390px viewport cleanly
    await refundLink.click();
    await expect(page).toHaveURL(/\/return-refund$/, { timeout: 15_000 });
    await expect(page.locator('h1').first()).toHaveText(
      VERBATIM_POLICIES['return-refund'].titleAr,
    );
    await expect(page.getByTestId('policy-business-meta-return-refund')).toContainText('508726530');
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOT_DIR, '05-mobile-390-return-refund.png') });

    await mobileCtx.close();
  });

  test('3. External Live Editor editing of policy title & text, EN review banner, reload persistence, and AR/EN independence', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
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

    await loginAsAdmin(admin);
    await admin.goto('/return-refund?liveEdit=1');
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await expect(admin.getByTestId('policy-editor-title-input')).toBeVisible();
    await expect(admin.getByTestId('policy-editor-body-textarea')).toBeVisible();

    const originalArTitle = await admin.getByTestId('policy-editor-title-input').inputValue();
    const originalArBody = await admin.getByTestId('policy-editor-body-textarea').inputValue();

    // Edit AR title & body inside External Live Editor -> Save Draft -> Reload -> Persists!
    const editedArTitle = 'سياسة الاستبدال والاسترجاع — محدثة عبر المحرر المباشر';
    const editedArMarker = 'ملاحظة اختبار حفظ المسودة من المحرر المباشر';
    await admin.getByTestId('policy-editor-title-input').fill(editedArTitle);
    await admin.getByTestId('policy-editor-body-textarea').fill(`${originalArBody}\n${editedArMarker}`);

    await expect(admin.locator('h1').first()).toHaveText(editedArTitle);
    await admin.screenshot({ path: path.join(SHOT_DIR, '06-live-editor-policy-ar.png') });

    await admin.getByTestId('onsite-save-draft-btn').click();
    await expect(admin.getByText(/مسودة محفوظة/).first()).toBeVisible({ timeout: 12_000 });

    // Reload page -> verify draft persists cleanly inside Live Editor!
    await admin.reload();
    await expect(admin.getByTestId('onsite-live-editor-toolbar')).toBeVisible({ timeout: 15_000 });
    await expect(admin.getByTestId('policy-editor-title-input')).toHaveValue(editedArTitle);
    await expect(admin.getByTestId('policy-editor-body-textarea')).toContainText(editedArMarker);

    // Publish AR changes
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    // AR visitor sees published changes, EN visitor remains untouched!
    await arVisitor.goto('/return-refund');
    await expect(arVisitor.locator('h1').first()).toHaveText(editedArTitle);
    await expect(arVisitor.locator('main')).toContainText(editedArMarker);

    await enVisitor.goto('/return-refund?lang=en');
    await expect(enVisitor.locator('h1').first()).toHaveText(
      VERBATIM_POLICIES['return-refund'].titleEn,
    );

    // Switch Live Editor to EN -> verify prepared EN review banner appears -> inspect EN review state
    await admin.getByTestId('onsite-content-locale-en').click();
    await expect(admin.getByTestId('policy-en-review-banner')).toBeVisible({ timeout: 10_000 });
    await expect(admin.getByTestId('policy-editor-title-input')).toHaveValue(
      VERBATIM_POLICIES['return-refund'].titleEn,
    );
    await admin.screenshot({ path: path.join(SHOT_DIR, '07-live-editor-en-review.png') });

    // Cleanly restore original canonical AR baseline & publish so local DB remains clean
    await admin.getByTestId('onsite-content-locale-ar').click();
    await admin.getByTestId('policy-editor-title-input').fill(originalArTitle);
    await admin.getByTestId('policy-editor-body-textarea').fill(originalArBody);
    await admin.getByTestId('onsite-publish-btn').click();
    await expect(admin.getByText(/تم نشر تعديلات الموقع/).last()).toBeVisible({ timeout: 15_000 });

    await adminCtx.close();
    await arVisitorCtx.close();
    await enVisitorCtx.close();
  });
});
