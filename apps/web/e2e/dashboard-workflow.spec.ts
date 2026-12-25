import { expect, test, type Page } from '@playwright/test';
import { signIn } from './sign-in';

async function inspectLayout(page: Page, role: string) {
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 880 });
    await page.evaluate(() => document.fonts.ready.then(() => window.scrollTo(0, 0)));
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (role === 'instructor') {
      await expect(page.getByTestId('instructor-new-course-wizard-btn')).toBeInViewport({ ratio: 0.99 });
    }
    if (role === 'admin' && width < 640) {
      const row = page.locator('.bosla-course-index tbody tr').first();
      const bounds = await row.getByRole('button', { name: 'تعديل', exact: true }).boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    await page.screenshot({ path: test.info().outputPath(role + '-' + width + '.png'), animations: 'disabled' });
  }
  await page.setViewportSize({ width: 1366, height: 880 });
  await page.getByTestId('dashboard-theme-toggle').first().click();
  await page.screenshot({ path: test.info().outputPath(role + '-alternate.png'), animations: 'disabled' });
}

test('dashboard admin index searches across courses and opens the entire catalog', async ({ page }) => {
  await signIn(page, 'admin');
  const search = page.getByRole('searchbox', { name: 'اسم الكورس أو المدرب' });
  await expect(search).toBeVisible();
  await inspectLayout(page, 'admin');
  await search.fill('unknown-no-result-65379');
  await page.getByRole('button', { name: /لا توجد نتائج. مسح البحث/ }).click();
  await expect(search).toHaveValue('');
  await page.getByRole('link', { name: 'إدارة كل الكورسات', exact: true }).click();
  await expect(page.getByRole('button', { name: 'كل الكورسات', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('dashboard instructor filters by count and can clear the selection', async ({ page }) => {
  await signIn(page, 'instructor');
  const group = page.getByRole('group', { name: 'حالة الكورس' });
  await expect(group).toBeVisible();
  await inspectLayout(page, 'instructor');
  const drafts = group.getByRole('button', { name: /المسودات/ });
  await drafts.click();
  await expect(drafts).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'مسح الفلاتر', exact: true }).click();
  await expect(drafts).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-testid^="instructor-course-card-"]').first()).toBeVisible();
});

test('dashboard student switches from overview to library without repeated spotlight', async ({ page }) => {
  await signIn(page, 'student');
  const current = page.locator('[data-bosla-tour="student-spotlight"]');
  await expect(current).toBeVisible();
  await inspectLayout(page, 'student');
  await page.getByRole('tab', { name: /مكتبة الكورسات/ }).click();
  await expect(current).toBeHidden();
  await page.getByRole('tab', { name: /نظرة عامة/ }).click();
  await expect(current).toBeVisible();
  await expect(page.locator('[data-bosla-tour="student-kpis"]')).toBeVisible();
});

test('mobile drawer clears search before closing and opens a single match', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'instructor');
  const menu = page.locator('button[aria-controls="dashboard-sidebar-nav"]');
  await menu.click();
  const search = page.locator('#dashboard-sidebar-nav').getByRole('searchbox');
  await search.fill('الفيديوهات');
  await search.press('Escape');
  await expect(search).toBeVisible();
  await expect(search).toHaveValue('');
  await search.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  await search.fill('الفيديوهات');
  await expect(page.locator('[data-search-results] a')).toHaveCount(1);
  await search.press('Enter');
  await expect(page).toHaveURL(/\/instructor\/videos/);
});

test('mobile sign-in fits on a short screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/login');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(page.getByRole('button', { name: 'دخول', exact: true })).toBeInViewport({ ratio: 0.99 });
});
