import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, role: 'student' | 'instructor' | 'admin') {
  const accounts = {
    student: ['01000000201', 'BoslaStudent#2026'],
    instructor: ['01000000101', 'BoslaInstructor#2026'],
    admin: ['01000000001', 'BoslaAdmin#2026'],
  };
  await page.goto('/login');
  await page.fill('#login-phone', accounts[role][0]);
  await page.fill('#login-pass', accounts[role][1]);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.waitForURL(url => url.pathname.startsWith('/' + role));
}

test('student shortcuts are mobile-only and lead to catalog and wishlist', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'student');
  const dock = page.getByRole('navigation', { name: 'اختصارات المتدرب' });
  await expect(dock.getByRole('link')).toHaveCount(5);
  await dock.getByRole('link', { name: 'استكشف' }).click();
  await expect(page.locator('#catalog-search')).toBeVisible();
  await page.getByRole('combobox', { name: 'المدة', exact: true }).selectOption('short');
  await expect(page).toHaveURL(/duration=short/);
  await page.getByRole('button', { name: 'مسح الفلاتر' }).click();
  await expect(page).not.toHaveURL(/duration=/);
  await dock.getByRole('link', { name: 'المفضلة' }).click();
  await expect(page.locator('#wishlist')).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(dock).toBeHidden();
});

test('admin can find a finance page without opening each group', async ({ page }) => {
  await signIn(page, 'admin');
  const nav = page.locator('aside nav').first();
  await nav.getByRole('searchbox').fill('التسويات');
  await expect(nav.locator('a[href="/admin/finance"]')).toBeVisible();
  await expect(nav.locator('a[href="/admin/users"]')).toHaveCount(0);
  await nav.getByRole('searchbox').clear();
  await expect(nav.getByRole('button', { name: /الحسابات والتسويات/ })).toBeVisible();
});

test('instructor can clear a course search with no results', async ({ page }) => {
  await signIn(page, 'instructor');
  const field = page.getByPlaceholder('ابحث في كورساتي');
  await field.fill('no-matching-course-987654321');
  await page.getByRole('button', { name: 'مسح الفلاتر' }).click();
  await expect(field).toHaveValue('');
});

test('visitor can save a course without following its cover link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/courses');
  await expect(page.locator('.student-dock')).toHaveCount(0);
  const save = page.getByRole('button', { name: 'حفظ في المفضلة', exact: true }).first();
  await expect(save).toBeVisible();
  const cover = page.locator('main .bosla-image-frame').first();
  await expect(cover).toBeVisible();
  const imageBox = await cover.boundingBox();
  const saveBox = await save.boundingBox();
  expect(saveBox!.y).toBeGreaterThanOrEqual(imageBox!.y + imageBox!.height - 1);
  await save.click();
  await expect(page.getByRole('button', { name: 'إزالة من المفضلة', exact: true }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/courses$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('weekly goal survives a reload', async ({ page }) => {
  await signIn(page, 'student');
  const target = page.getByRole('combobox', { name: 'عدد الدروس في الأسبوع' });
  await target.selectOption('5');
  await page.reload();
  await expect(target).toHaveValue('5');
});

test('instructor can create a separate course draft', async ({ page }) => {
  await signIn(page, 'instructor');
  page.once('dialog', dialog => dialog.accept());
  const response = page.waitForResponse(r => r.url().endsWith('/copy') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'نسخ لمسودة' }).first().click();
  const result = await response;
  expect(result.ok()).toBeTruthy();
  const copy = await result.json();
  expect(copy.id).toBeTruthy();
  expect(result.url()).not.toContain('/' + copy.id + '/copy');
  await expect(page).toHaveURL(new RegExp('/instructor/courses/' + copy.id + '$'));
});

test('mobile visitors can explore a path and compare plans', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/learning-paths');
  await page.getByRole('combobox', { name: /عايز تتخصص/ }).selectOption({ index: 1 });
  await page.getByText(/حالة عملية لتقييم/).click();
  await page.getByRole('button', { name: 'المجموعة ب' }).click();
  await expect(page.getByText(/إجابة صحيحة/)).toBeVisible();
  await page.goto('/pricing');
  await page.getByText(/قارن الباقات حسب/).click();
  await page.getByRole('searchbox', { name: 'اسم البرنامج' }).fill('دواجن');
  await expect(page.locator('details table tbody tr').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('production offline fallback handles navigation', async ({ page, context }) => {
  await page.goto('/courses');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await context.setOffline(true);
  try {
    await page.goto('/courses?offline-test=true');
    await expect(page.getByRole('heading', { name: 'الاتصال انقطع' })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
