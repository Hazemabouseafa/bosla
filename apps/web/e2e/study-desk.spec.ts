import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('admin pins sections and reopens a saved account view', async ({ page }) => {
  await signIn(page, 'admin');
  await page.getByRole('button', { name: 'تخصيص الاختصارات' }).click();
  await page.locator('fieldset input[type=checkbox]').first().check();
  await page.getByRole('button', { name: 'تم', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'الأقسام المفضلة' }).getByRole('link')).toHaveCount(1);
  await page.getByRole('button', { name: 'ترتيب أقسام لوحة التحكم' }).click();
  await page.getByRole('button', { name: 'لأسفل' }).first().click();
  await page.reload();
  await page.getByRole('button', { name: 'ترتيب أقسام لوحة التحكم' }).click();
  await expect(page.getByText('الأرقام الرئيسية', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'الترتيب الأصلي' }).click();
  await page.getByRole('button', { name: 'تم الترتيب' }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('wave-admin.png') });
  await page.goto('/admin/users');
  await page.getByText('الأعمدة وطرق العرض المحفوظة').click();
  await page.getByRole('checkbox', { name: 'بيانات التواصل' }).uncheck();
  await page.getByPlaceholder('اسم طريقة العرض').fill('متابعة');
  await page.getByRole('button', { name: 'حفظ الأعمدة والدور' }).click();
  await page.getByRole('button', { name: 'إعادة ضبط', exact: true }).click();
  await page.getByRole('button', { name: 'متابعة', exact: true }).click();
  const table = page.getByRole('table', { name: 'إدارة الحسابات والأدوار' });
  await expect(table.getByRole('columnheader', { name: 'الاسم' })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'الهاتف / البريد' })).toHaveCount(0);
  await table.locator('tbody tr td:first-child button').first().click();
  await expect(page.getByRole('dialog').getByText('أحدث العمليات')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('student can navigate study month and search glossary', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'student');
  const interest = page.getByRole('combobox', { name: /التخصص اللي يهمك/ });
  await interest.selectOption({ index: 1 });
  const chosen = await interest.inputValue();
  await page.reload();
  await expect(interest).toHaveValue(chosen);
  const result = page.waitForResponse((r) => r.url().includes('/study-library'));
  await page.getByText('مذاكرتي وملاحظاتي', { exact: true }).click();
  expect((await result).ok()).toBeTruthy();
  await page.getByRole('button', { name: 'السابق', exact: true }).first().click();
  await page.getByText('قاموس بوصلة للمصطلحات').click();
  await page.getByPlaceholder('ابحث بالعربي أو الإنجليزي').fill('stocktaking');
  await expect(page.getByText('الجرد', { exact: true })).toBeVisible();
  await page.getByText('تقرير الشهر').scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('wave-study.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
test('catalog comparison, estimation, recent courses and quick search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/courses');
  const fields = page.getByRole('checkbox', { name: /قارن/ });
  await fields.nth(0).check();
  await fields.nth(1).check();
  const comparison = page.getByRole('region', { name: 'مقارنة الكورسات' });
  await expect(comparison.getByRole('link')).toHaveCount(2);
  const name = await comparison.getByRole('link').first().innerText();
  await comparison.getByRole('link').first().click();
  await page.getByText('هتخلص الكورس في قد إيه؟').click();
  await page.getByLabel('ساعات المذاكرة أسبوعيًا').selectOption('5');
  await expect(page.getByText(/عدد الأسابيع التقريبي/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('شوفتها مؤخرًا')).toBeVisible();
  await page.locator('#home-course-search').fill(name);
  await expect(page.locator('form[role="search"] + div[aria-live] a').first()).toBeVisible();
  await page.locator('#home-course-search').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: test.info().outputPath('wave-discovery.png') });
});
test('instructor sees teaching report and can remove public intro', async ({ page }) => {
  await signIn(page, 'instructor');
  await page.getByText('جدول المحاضرات ومتابعة المتدربين والأرباح').click();
  await expect(page.getByText(/الحصص الشهرية/)).toBeVisible();
  await page.goto('/instructor/profile');
  await page.locator('input[name="video"]').fill('https://youtu.be/12345678901');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  const preview = page.getByRole('button', { name: /اتعرف على المدرب/ });
  await expect(preview).toBeVisible();
  await page.locator('input[name="video"]').fill('');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(preview).toBeHidden();
});

test('lesson focus, intro and A–B practice with synthetic HLS media', async ({ page }) => {
  const folder = process.env.BOSLA_TEST_HLS_FOLDER;
  test.skip(!folder, 'Supply a synthetic 640x360.m3u8 test fixture');
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'student');
  await page.route('**/api/v1/learning/courses/demo/player*', (r) =>
    r.fulfill({
      json: {
        course: { id: 'demo', slug: 'demo', titleAr: 'تجربة' },
        introVideo: { id: 'demo-intro', status: 'READY', durationSeconds: 5 },
        access: { allowed: true },
        hasStartedCourse: true,
        introState: { seenOrSkipped: true },
        progress: [],
        sections: [
          {
            id: 'unit',
            titleAr: 'الوحدة',
            lessons: [
              {
                id: 'example',
                stableKey: 'example',
                hasAccess: true,
                titleAr: 'تجربة',
                type: 'VIDEO',
                descriptionAr: '00:01 نهاية المقدمة',
                videoAssetId: 'example',
                videoAsset: { status: 'READY' },
                durationSeconds: 5,
                attachments: [],
              },
            ],
          },
        ],
      },
    }),
  );
  await page.route('**/api/v1/learning/lessons/example/playback-readiness*', (r) =>
    r.fulfill({ json: { readyForPlayback: true, status: 'READY' } }),
  );
  await page.route('**/api/v1/learning/lessons/example/notes/sync', (r) =>
    r.fulfill({ json: [{ id: 'marker1', text: 'نقطة تدريب', at: 3 }] }),
  );
  await page.route('**/api/v1/lessons/example/playback-session', (r) =>
    r.fulfill({ json: { manifestUrl: '/api/test/640x360.m3u8', watermark: { text: 'BOSLA QA' } } }),
  );
  await page.route('**/api/test/**', (r) => {
    const file = new URL(r.request().url()).pathname.split('/').pop()!;
    if (!/^640x360(\d+\.ts|\.m3u8)$/.test(file)) return r.abort();
    return r.fulfill({
      path: folder + '/' + file,
      contentType: file.endsWith('m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
    });
  });
  await page.route('**/api/v1/learning/courses/demo/intro/playback-readiness*', r =>
    r.fulfill({ json: { readyForPlayback: true, status: 'READY' } }));
  await page.route('**/api/v1/learning/courses/demo/intro/playback-session*', r =>
    r.fulfill({ json: { manifestUrl: '/api/test/640x360.m3u8', watermark: { text: 'BOSLA QA' } } }));
  await page.goto('/learn/demo');
  const intro = page.getByTestId('course-intro-player-stage').locator('video');
  await expect.poll(() => intro.evaluate((el: HTMLVideoElement) =>
    el.muted && !el.paused && el.currentTime > 0)).toBe(true);
  await page.getByRole('button', { name: 'إلغاء كتم الصوت' }).click();
  await expect(intro).toHaveJSProperty('muted', false);
  await page.goto('/learn/demo?lesson=example');
  const video = page.locator('video').first();
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) =>
    el.muted && !el.paused && el.currentTime > 0)).toBe(true);
  await video.evaluate((el: HTMLVideoElement) => el.pause());
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.duration)).toBeGreaterThan(3);
  await page.getByRole('button', { name: 'تخطي المقدمة' }).click();
  await page.getByRole('button', { name: 'بداية التكرار A' }).click();
  await page.getByRole('button', { name: /نقطة تدريب/ }).click();
  await page.getByRole('button', { name: /نهاية التكرار B/ }).click();
  await expect(page.getByRole('button', { name: /إيقاف التكرار/ })).toBeVisible();
  await video.evaluate(async (el: HTMLVideoElement) => {
    el.muted = true;
    await el.play();
  });
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeLessThan(2.8);
  await video.evaluate((el: HTMLVideoElement) => el.pause());
  await page.getByRole('button', { name: 'وضع التركيز' }).click();
  await expect(page.getByText('BOSLA QA')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('wave-focus.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'وضع التركيز' })).toBeVisible();
});

test('registration reveals credentials and consent in order', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/register');
  await page.locator('#reg-name').fill('حساب تجريبي');
  await expect(page.locator('#reg-pass')).toBeHidden();
  await page.locator('#reg-phone').fill('01002223333');
  await page.locator('#reg-pass').fill('Testing1234!');
  await expect(page.getByText(/قوة كلمة المرور/)).toBeVisible();
  await page.locator('#reg-pass-confirm').fill('Testing1234!');
  await expect(page.locator('form input[type="checkbox"]').first()).toBeVisible();
});

test('visitors can review their level without enrolling', async ({ page }) => {
  await page.goto('/learning-paths');
  await page.getByRole('combobox', { name: /عايز تتخصص/ }).selectOption({ index: 1 });
  await page.getByText(/تحديد مستوى استرشادي/).click();
  const rows = page.locator('fieldset').filter({ has: page.locator('input[type=radio][name^=case-]') });
  for (const [i, j] of [0, 1, 2, 0].entries()) await rows.nth(i).getByRole('radio').nth(j).check();
  await expect(page.getByText(/جاهز للتدريبات التطبيقية/)).toBeVisible();
});

test('published course starts its authorized intro muted without a click', async ({page}) => {
  const folder = process.env.BOSLA_TEST_HLS_FOLDER;
  const slug = process.env.BOSLA_TEST_INTRO_SLUG;
  test.skip(!folder || !slug, 'Requires a published course with a ready intro and synthetic HLS');
  await page.goto('/courses/' + slug);
  await expect(page.getByTestId('course-page-intro')).toHaveCount(0);
  await signIn(page, 'student');
  await page.route('**/api/v1/learning/courses/*/intro/playback-readiness*', r =>
    r.fulfill({ json: { readyForPlayback: true, status: 'READY' } }));
  await page.route('**/api/v1/learning/courses/*/intro/playback-session*', r =>
    r.fulfill({ json: { manifestUrl: '/api/test/640x360.m3u8', watermark: { text: 'BOSLA QA' } } }));
  await page.route('**/api/test/**', r => {
    const file = new URL(r.request().url()).pathname.split('/').pop()!;
    if (!/^640x360(\d+\.ts|\.m3u8)$/.test(file)) return r.abort();
    return r.fulfill({ path: folder + '/' + file,
      contentType: file.endsWith('m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t' });
  });
  for (const width of [1366,390]) {
    await page.setViewportSize({width,height:844});
    await page.goto('/courses/' + slug);
    const video = page.getByTestId('course-page-intro').locator('video');
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) =>
      el.muted && !el.paused && el.currentTime > 0)).toBe(true);
    await page.screenshot({path:test.info().outputPath('course-' + width + '.png')});
  }
});
