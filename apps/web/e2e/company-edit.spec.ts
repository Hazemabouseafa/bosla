import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('company entry, mobile navigation and dedicated signup', async ({ page }) => {
  await page.goto('/org');
  await expect(page).toHaveURL(/\/business-training$/);
  await expect(page.getByRole('heading', { name: 'التدريب والاستشارات للشركات' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('company.png') });
  for (const width of [320, 375, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 840 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('header').getByRole('link', { name: 'للشركات', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('company-mobile.png') });
  await page.getByTestId('nav-mobile-menu-toggle').click();
  await expect(
    page.getByTestId('nav-mobile-drawer').getByRole('link', { name: 'للشركات', exact: true }),
  ).toHaveCount(1);
  await page.getByTestId('nav-mobile-drawer').getByRole('link', { name: 'للشركات', exact: true }).click();
  await page.getByRole('link', { name: /تسجيل شركة لتدريب/ }).click();
  await expect(page).toHaveURL(/register\?next=/);
  await expect(page.getByText('إنشاء حساب شركة', { exact: true }).first()).toBeVisible();
  await expect(page.locator('#company')).toBeVisible();
  await expect(page.locator('#reg-name')).toBeVisible();
  await expect(page.locator('#reg-phone')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('company-registration.png'), fullPage: true });
  await page.goto('/register');
  await expect(page.locator('#company')).toHaveCount(0);
  await page.getByRole('link', { name: /تسجيل شركة وتدريب فريق/ }).click();
  await expect(page.locator('#company')).toBeVisible();
});

test('company signup submits training only after OTP and can retry separately', async ({ page }) => {
  let registrations = 0;
  let verified = false;
  const requests: unknown[] = [];
  await page.route('**/api/v1/auth/register/phone', route => {
    registrations++;
    return route.fulfill({ status: 201, json: {
      requiresPhoneOtp: true, registrationToken: 'registration_test_1234567890',
      challenge: {
        challengeId: 'company_otp', challengeToken: 'challenge_test_1234567890',
        maskedPhone: '+2010****5544', purpose: 'REGISTRATION', codeLength: 6,
        expiresAt: new Date(Date.now() + 300000).toISOString(),
        nextResendAt: new Date(Date.now() + 60000).toISOString(), resendCooldownSeconds: 60,
      },
    } });
  });
  await page.route('**/api/v1/auth/register/phone/verify-otp', route => {
    verified = true;
    return route.fulfill({ json: { csrfToken: 'test-session' } });
  });
  await page.route('**/api/v1/catalog/business-requests', route => {
    expect(verified).toBe(true);
    requests.push(route.request().postDataJSON());
    return requests.length === 1
      ? route.fulfill({ status: 503, json: { message: 'Temporarily unavailable' } })
      : route.fulfill({ status: 201, json: { id: 'test-lead' } });
  });

  await page.goto('/register?next=%2Fbusiness-training%2Fcompany');
  await page.fill('#reg-name', 'مسؤول التدريب');
  await page.fill('#reg-phone', '01099665544');
  await page.fill('#company', 'شركة الاختبار');
  await page.fill('#company-email', 'team@example.com');
  await page.fill('#company-team-size', '0');
  await page.fill('#company-needs', 'تدريب فريق الإدارة');
  await page.fill('#reg-pass', 'BoslaTestPass#2026');
  await page.fill('#reg-pass-confirm', 'BoslaTestPass#2026');
  const form = page.locator('form:has(#reg-name)');
  for (const checkbox of await form.locator('input[type=checkbox]').all()) await checkbox.check();
  await form.locator('button[type=submit]').click();
  expect(registrations).toBe(0);
  await page.fill('#company-team-size', '12');
  await form.locator('button[type=submit]').click();
  const otp = page.locator('input[name=whatsappOtpCode]');
  await expect(otp).toBeAttached();
  expect(requests).toHaveLength(0);
  await otp.fill('123456');
  await page.getByRole('button', { name: 'إعادة إرسال الطلب' }).click();
  await expect(page).toHaveURL(/\/business-training\/company$/);
  expect(registrations).toBe(1);
  expect(requests).toHaveLength(2);
  expect(requests[0]).toEqual({
    fullName: 'مسؤول التدريب', phoneNumber: '01099665544', service: 'TEAM_TRAINING',
    companyName: 'شركة الاختبار', email: 'team@example.com', teamSize: '12', notes: 'تدريب فريق الإدارة',
  });
  expect(requests[1]).toEqual(requests[0]);
});

test('linked company admin still opens the seat dashboard', async ({ page }) => {
  await signIn(page, 'student');
  await page.goto('/org');
  await expect(page.getByText(/استهلاك المقاعد/).first()).toBeVisible();
});

test('unlinked account requests training once and can track it', async ({ page }) => {
  await signIn(page, 'instructor');
  await page.goto('/org');
  await page.getByRole('link', { name: /تسجيل شركة لتدريب/ }).click();
  await page.fill('#company', 'شركة الاختبار');
  await page.fill('#representative', 'مسؤول التدريب');
  await page.fill('#company-email', 'test@example.com');
  await page.fill('#company-phone', '01001234567');
  await page.fill('#company-team-size', '12');
  await page.fill('#company-needs', 'تدريب الفريق على إدارة المشروعات');
  await page.getByRole('button', { name: 'إرسال طلب تدريب الفريق' }).click();
  await expect(page.getByText(/تم استلام الطلب/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/حالة الطلب/).first()).toBeVisible();
  await expect(page.locator('#company')).toHaveCount(0);
});

test('instructor can rename a course and edit a lesson without publishing', async ({ page }) => {
  await signIn(page, 'instructor');
  await page.goto('/instructor');
  const list = page.locator('[data-bosla-tour="instructor-courses-list"]');
  await list
    .getByRole('button', { name: /^تعديل اسم الكورس/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[name="titleAr"]').fill('تدريب فريق المزرعة');
  await dialog.getByRole('button', { name: 'حفظ التعديلات' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(list.getByRole('button', { name: /تعديل اسم الكورس — تدريب فريق المزرعة/ })).toBeVisible();
  await list.locator('a[href^="/instructor/courses/"]').first().click();
  await page
    .getByRole('button', { name: /^تعديل الدرس —/ })
    .first()
    .click();
  const editor = page.locator('[data-testid^="wizard-lesson-row-"]').getByRole('region', {name:'تعديل الدرس'});
  await expect(dialog).toHaveCount(0);
  await expect(editor).toBeVisible();
  await expect(editor.locator('xpath=ancestor::*[contains(@class, "bosla-dash-root")]').first()).toBeAttached();
  await editor.scrollIntoViewIfNeeded();
  await page.screenshot({path: test.info().outputPath('inline-light.png')});
  await editor.locator('[name="titleAr"]').fill('تنظيم العمل في المزرعة');
  await editor.locator('[name="descriptionAr"]').fill('وصف الدرس بعد التعديل');
  await expect(editor.locator('[name="durationSeconds"]')).toHaveCount(0);
  await editor.locator('[name="titleEn"]').fill('Farm management');
  await editor.locator('[name="type"]').selectOption('VIDEO');
  await expect(editor.locator('[name="videoAssetId"]')).toBeVisible();
  await editor.locator('[name="type"]').selectOption('QUIZ');
  await expect(editor.locator('[name="quizId"]')).toBeVisible();
  await editor.locator('[name="type"]').selectOption('ARTICLE');
  await editor.locator('[name="articleContentAr"]').fill('محتوى درس إدارة المزرعة');
  await editor.locator('[name="articleContentEn"]').fill('Farm management lesson');
  await page.setViewportSize({width:390,height:844});
  await expect.poll(() => editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({path: test.info().outputPath('lesson-editor.png')});
  await editor.getByRole('button', { name: 'حفظ التعديلات' }).click();
  await expect(editor).toHaveCount(0);
  const editUrl = page.url();
  await page.goto('/instructor');
  const preferences = page.waitForResponse(res => res.url().includes('/auth/preferences') && res.request().method() === 'PATCH');
  await page.getByTestId('dashboard-theme-toggle').first().click();
  expect((await preferences).ok()).toBeTruthy();
  await page.goto(editUrl);
  await page.getByRole('button', { name: /تعديل الدرس — تنظيم العمل في المزرعة/ }).click();
  await expect(editor.locator('[name="descriptionAr"]')).toHaveValue('وصف الدرس بعد التعديل');
  await expect(editor.locator('[name="type"]')).toHaveValue('ARTICLE');
  await expect(editor.locator('[name="durationSeconds"]')).toHaveCount(0);
  await expect(editor.locator('[name="titleEn"]')).toHaveValue('Farm management');
  await expect(editor.locator('[name="articleContentAr"]')).toHaveValue('محتوى درس إدارة المزرعة');
  await expect(editor.locator('[name="articleContentEn"]')).toHaveValue('Farm management lesson');
  await expect(page.locator('html')).toHaveAttribute('data-bosla-dash-theme', 'dark');
  await page.screenshot({path: test.info().outputPath('inline-dark.png')});
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  const edited = page.locator('[data-testid^="wizard-lesson-row-"]').filter({ hasText: 'تنظيم العمل في المزرعة' });
  await expect(edited).toHaveCount(1);
  const lessonCount = await page.locator('[data-testid^="wizard-lesson-row-"]').count();
  await page.getByRole('button', {name: 'قسم جديد', exact: true}).click();
  await page.getByTestId('wizard-new-section-title').fill('قسم التطبيق الميداني');
  await page.getByTestId('wizard-add-section-btn').click();
  const destination = page.locator('[data-testid^="curriculum-section-"]').filter({has: page.getByRole('heading', { name: /قسم التطبيق الميداني/ }) });
  await expect(destination).toBeVisible();
  const targetId = (await destination.getAttribute('data-testid'))!.slice('curriculum-section-'.length);
  await edited.locator('[data-testid^="move-lesson-"]').selectOption(targetId);
  await expect(destination.locator('[data-testid^="wizard-lesson-row-"]')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('curriculum-section-' + targetId).getByRole('button', {name: /تعديل الدرس — تنظيم العمل في المزرعة/})).toBeVisible();
  await expect(page.locator('[data-testid^="wizard-lesson-row-"]')).toHaveCount(lessonCount);
});

test('admin can rename directly from the course list', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/courses');
  await page.getByRole('button', { name: 'كل الكورسات', exact: true }).first().click();
  await page
    .getByRole('button', { name: /^تعديل اسم الكورس/ })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[name="titleAr"]').fill('إدارة فرق الإنتاج');
  await dialog.getByRole('button', { name: 'حفظ التعديلات' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'كل الكورسات', exact: true }).first().click();
  await expect(page.getByRole('button', { name: /تعديل اسم الكورس — إدارة فرق الإنتاج/ })).toBeVisible();
});

test('public consultation reaches the separate admin inbox', async ({ page }) => {
  await page.goto('/business-training');
  await page.getByRole('link', { name: /طلب استشارة للشركة/ }).click();
  await page.fill('#company', 'مزارع الاستشارة');
  await page.fill('#representative', 'مسؤول التواصل');
  await page.fill('#company-email', 'contact@example.com');
  await page.fill('#company-phone', '01001234568');
  await page.fill('#company-needs', 'تقييم احتياجات التدريب للمشرفين');
  await page.getByRole('button', { name: 'أرسل الطلب' }).click();
  await expect(page.getByText(/تم استلام الطلب/)).toBeVisible();
  await signIn(page, 'admin');
  await page.goto('/admin/company-consultations');
  await expect(page.getByText(/مزارع الاستشارة/).first()).toBeVisible();
  await expect(page.getByText(/تقييم احتياجات التدريب للمشرفين/).first()).toBeVisible();
});

test('admin changes the responsible instructor and the selection survives reload', async ({ page }) => {
  await signIn(page, 'admin');
  await page.goto('/admin/courses');
  await page.getByRole('button', { name: 'كل الكورسات', exact: true }).first().click();
  await page.locator('a[href^="/instructor/courses/"]').first().click();
  await page.getByTestId('wizard-step-tab-1').click();
  const select = page.getByTestId('wizard-select-instructor');
  await expect(select).toBeVisible();
  const original = await select.inputValue();
  const alternative = await select.locator('option').evaluateAll((items, current) =>
    items.map(el => (el as HTMLOptionElement).value).find(value => value && value !== current), original);
  expect(alternative).toBeTruthy();
  const saved = page.waitForResponse(r => r.url().endsWith('/international-price') &&
    r.request().method() === 'PATCH' && r.request().postDataJSON().instructorId === alternative, { timeout: 25000 });
  try {
    await select.selectOption(alternative!);
    expect((await saved).ok()).toBeTruthy();
    await page.reload();
    await page.getByTestId('wizard-step-tab-1').click();
    await expect(select).toHaveValue(alternative!);
  } finally {
    // Later instructor tests need the original course owner in the shared test database.
    if (original && (await select.inputValue()) !== original) {
      const restored = page.waitForResponse(r => r.url().endsWith('/international-price') &&
        r.request().method() === 'PATCH' && r.request().postDataJSON().instructorId === original);
      await select.selectOption(original);
      expect((await restored).ok()).toBeTruthy();
    }
  }
});
