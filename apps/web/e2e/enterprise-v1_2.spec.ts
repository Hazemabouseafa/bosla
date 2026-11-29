import { expect, test, type Page } from '@playwright/test';

async function loginWithPhone(page: Page, phone: string, password: string) {
  await page.goto('/login');
  await page.fill('#login-phone', phone);
  await page.fill('#login-pass', password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.waitForTimeout(800);
}

async function logoutViaApi(page: Page) {
  await page.evaluate(async () => {
    const me = await fetch('/api/v1/auth/me', { credentials: 'include' }).then((r) => r.json());
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: me?.csrfToken ? { 'X-CSRF-Token': me.csrfToken } : {},
    });
  });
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

test.describe('BOSLA Academy Enterprise v1.2 E2E (Referral, Cart, Seller Portal, B2B Org, Support, Admin Suite)', () => {
  test('1. Referral link -> Multi-course Cart checkout (no Paymob string) -> Sandbox confirm -> Invoice', async ({ page }) => {
    // Visit server-tracked referral link
    await page.goto('/r/BOSLA2026');
    await expect(page.getByText('BOSLA2026')).toBeVisible({ timeout: 10_000 });

    // Login as student & visit /cart
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: /شراء الدورات/ })).toBeVisible();

    // Ensure zero Paymob string appears anywhere on cart/checkout UI
    const pageText = (await page.textContent('body')) || '';
    expect(pageText.toLowerCase()).not.toContain('paymob');

    // Add first 2 courses from quick-add list (wait for async catalog fetch to render)
    const addButtons = page.getByRole('button', { name: 'أضف', exact: true });
    await expect(addButtons.first()).toBeVisible({ timeout: 10_000 });
    const count = await addButtons.count();
    expect(count).toBeGreaterThanOrEqual(2);
    await addButtons.nth(0).click();
    await page.waitForTimeout(500);
    await addButtons.nth(0).click();
    await page.waitForTimeout(500);

    // Preview & create multi-course order
    await page.getByRole('button', { name: 'احتساب السعر والتحقق من الأكواد' }).click();
    await expect(page.getByText('كود البائع المطبّق')).toBeVisible({ timeout: 8000 });

    await page.getByRole('button', { name: 'تأكيد وإنشاء الطلب الآن' }).click();
    await expect(page.getByRole('button', { name: 'تأكيد السداد الإلكتروني' }).first()).toBeVisible({ timeout: 10_000 });

    // Confirm sandbox payment & open invoice
    await page.getByRole('button', { name: 'تأكيد السداد الإلكتروني' }).first().click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'الفاتورة' }).first().click();
    await expect(page.getByText(/فاتورة رسمية/)).toBeVisible();

    // Check zero horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(hasOverflow).toBe(false);
    await logoutViaApi(page);
  });

  test('2. Seller Portal (/seller) shows approved codes, SVG QR code, commissions, and strict Arabic RTL', async ({ page }) => {
    await loginWithPhone(page, '01000000306', 'BoslaEnterprise#2026');
    await page.goto('/seller');
    await expect(page.getByText(/لوحة (البائع|الإحالات) والعمولات/)).toBeVisible({ timeout: 10_000 });

    // Navigate to Codes & QR tab
    await page.getByRole('button', { name: /الأكواد والروابط و QR/ }).click();
    await expect(page.getByText('BOSLA2026', { exact: true })).toBeVisible();
    await expect(page.locator('.bg-white svg').first()).toBeVisible();

    // Navigate to Commissions tab
    await page.getByRole('button', { name: /سجل العمولات/ }).click();
    await expect(page.getByText(/سجل العمولات التفصيلي/)).toBeVisible();

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(hasOverflow).toBe(false);
    await logoutViaApi(page);
  });

  test('3. B2B Organization Portal (/org) & Support Portal (/support)', async ({ page }) => {
    await loginWithPhone(page, '01000000201', 'BoslaStudent#2026');

    // Organization portal (seeded demoStudent is ORG_ADMIN of seeded company)
    await page.goto('/org');
    await expect(page.getByText(/استهلاك المقاعد/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /المتدربون والتسجيل الجماعي/ }).click();
    await expect(page.getByText(/إضافة متدرب إلى مقاعد المؤسسة/)).toBeVisible();

    // Support portal: open a new ticket
    await page.goto('/support');
    await expect(page.getByText('فتح تذكرة دعم جديدة')).toBeVisible({ timeout: 10_000 });
    await page.fill('input[placeholder*="ملخص المشكلة"]', 'اختبار تذكرة E2E من المتصفح');
    await page.fill('textarea[placeholder*="كافة التفاصيل"]', 'هذه تذكرة اختبار آلية للتحقق من مركز المساعدة.');
    await page.getByRole('button', { name: 'إرسال التذكرة' }).click();
    await expect(page.getByText('اختبار تذكرة E2E من المتصفح')).toBeVisible({ timeout: 10_000 });

    await logoutViaApi(page);
  });

  test('4. Admin Enterprise Control Suite (/admin/*) renders RBAC, Sellers, Finance Reconciliation & Analytics', async ({ page }) => {
    await loginWithPhone(page, '01000000001', 'BoslaAdmin#2026');
    await page.goto('/admin');

    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /البائعون وقواعد العمولات/);
    await expect(page).toHaveURL(/\/admin\/sellers/);
    await expect(page.getByText(/البائعون الأفراد وطلبات الانضمام/)).toBeVisible({ timeout: 10_000 });

    // Switch to Finance & Reconciliation split route
    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /المالية والطلبات والتسويات/);
    await expect(page).toHaveURL(/\/admin\/finance/);
    await expect(page.getByText(/تقرير المطابقة المالية الآلي/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('REC-01')).toBeVisible();

    // Switch to Executive Analytics split route
    await clickAdminNavLink(page, /الرئيسية والتقارير/, /التحليلات والتقارير التنفيذية/);
    await expect(page).toHaveURL(/\/admin\/analytics/);
    await expect(page.getByText(/أفضل البائعين أداءً/)).toBeVisible({ timeout: 10_000 });

    // Switch to Professional CRM split route and create a lead with empty email
    await clickAdminNavLink(page, /المؤسسات وعلاقات العملاء/, /إدارة علاقات العملاء \(CRM\)/);
    await expect(page).toHaveURL(/\/admin\/crm/);
    await expect(page.getByRole('button', { name: /لوحة المراحل البيعية \(Kanban\)/ })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /إضافة عميل محتمل جديد/ }).click();
    await page.fill('input[placeholder="مثال: د. محمد عبد الرحمن"]', 'عميل اختبار CRM احترافي');
    await page.fill('input[placeholder="01012345678"]', '01099887766');
    await page.getByRole('button', { name: /إضافة العميل للمسار/ }).click();
    await expect(page.getByText('عميل اختبار CRM احترافي').first()).toBeVisible({ timeout: 10_000 });

    // Check Users + RBAC Matrix route exposes all assignable roles in dropdown
    await clickAdminNavLink(page, /المستخدمون والمدربون والدعم/, /المستخدمون والصلاحيات/);
    await expect(page).toHaveURL(/\/admin\/users/);
    await expect(page.getByText(/مصفوفة الأدوار والصلاحيات الدقيقة/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel('تصفية حسب الدور')).toBeVisible({ timeout: 10_000 });
    const roleFilterText = (await page.getByLabel('تصفية حسب الدور').textContent()) || '';
    expect(roleFilterText).toContain('خدمة العملاء والدعم');
    expect(roleFilterText).toContain('مسؤول مالي');
    expect(roleFilterText).toContain('بائع / مسوّق بالعمولة');

    await logoutViaApi(page);
  });

  test('5. Dedicated Support Agent Dashboard (SUPPORT) sees only support/CRM routes (NO Finance/Coupons), replies to & resolves ticket', async ({ page }) => {
    await loginWithPhone(page, '01000000305', 'BoslaEnterprise#2026');
    await page.waitForURL(/\/admin/, { timeout: 12_000 });

    // Verify dedicated Support Portal badge & strictly scoped sidebar (NO Admin/Finance/LiveEditor routes)
    await expect(page.getByText('بوابة خدمة العملاء والدعم الفني').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('link', { name: /مكتب الدعم ومنح العضوية/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /المستخدمون والصلاحيات/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /تخصيص الموقع/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /المالية والطلبات/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /كوبونات الخصم/ })).toHaveCount(0);

    // Navigate to Support Desk, reply, and resolve the ticket
    await clickAdminNavLink(page, /المستخدمون والمدربون والدعم/, /مكتب الدعم ومنح العضوية/);
    await expect(page).toHaveURL(/\/admin\/support/);
    await expect(page.getByText('اختبار تذكرة E2E من المتصفح').first()).toBeVisible({ timeout: 10_000 });
    const replyInput = page.locator('input[placeholder*="اكتب ردك الرسمي للعميل"]').first();
    await replyInput.fill('تم فحص المشكلة من فريق خدمة العملاء وحلها بنجاح.');
    await page.getByRole('button', { name: /إرسال الرد للعميل/ }).first().click();
    await expect(page.getByText('تم فحص المشكلة من فريق خدمة العملاء وحلها بنجاح.').first()).toBeVisible({ timeout: 10_000 });

    const resolveBtn = page.getByRole('button', { name: /حل التذكرة/ }).first();
    if (await resolveBtn.isVisible()) {
      await resolveBtn.click();
      await page.waitForTimeout(500);
    }

    await logoutViaApi(page);
  });

  test('6. Dedicated Finance Officer Dashboard (FINANCE_OFFICER) sees only financial/Maker-Checker/audit routes', async ({ page }) => {
    await loginWithPhone(page, '01000000303', 'BoslaEnterprise#2026');
    await page.waitForURL(/\/admin/, { timeout: 12_000 });

    // Verify dedicated Finance Portal badge & strictly finance sidebar
    await expect(page.getByText('بوابة الإدارة المالية والمراجعة (Maker-Checker)').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('link', { name: /المالية والطلبات والتسويات/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /البائعون وقواعد العمولات/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /سجل التدقيق المالي والإداري/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /المستخدمون والصلاحيات/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /مكتب الدعم ومنح العضوية/ })).toHaveCount(0);

    // Verify Reconciliation and Maker-Checker Settlements render on /admin/finance
    await clickAdminNavLink(page, /العضويات والمبيعات والمالية/, /المالية والطلبات والتسويات/);
    await expect(page).toHaveURL(/\/admin\/finance/);
    await expect(page.getByText('REC-01')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/التسويات الشهرية للبائعين/)).toBeVisible();

    await logoutViaApi(page);
  });
});
