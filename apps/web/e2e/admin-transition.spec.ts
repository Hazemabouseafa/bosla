import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('admin switches sections without replacing the shell or refetching the overview', async ({ page }) => {
  await signIn(page, 'admin');
  const nav = page.locator('aside nav').first();
  await expect(nav).toBeVisible();
  await nav.evaluate(node => node.setAttribute('data-session-marker', 'original'));
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v1/admin/overview')) requests.push(request.url());
  });
  for (const [term, href] of [['الكورسات', '/admin/courses'], ['استشارة الشركات', '/admin/company-consultations'], ['سجل التدقيق', '/admin/audit']]) {
    await nav.getByRole('searchbox').fill(term);
    await nav.locator('a[href="' + href + '"]').click();
    await expect(page).toHaveURL(href);
    await expect(nav).toHaveAttribute('data-session-marker', 'original');
    await expect(page.locator('body')).toContainText(term);
  }
  await page.goBack();
  await expect(page).toHaveURL('/admin/company-consultations');
  await expect(nav).toHaveAttribute('data-session-marker', 'original');
  expect(requests).toEqual([]);
});

test('caption language search supports localized names, uncommon languages and regional tags', async ({ page }) => {
  test.setTimeout(150_000);
  const sample = test.info().outputPath('captions.mp4');
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'testsrc=duration=3:size=640x360:rate=24',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-c:a', 'aac', sample,
  ]);
  await signIn(page, 'instructor');
  await page.goto('/instructor/videos');
  await page.getByTestId('video-chunk-file-input').setInputFiles(sample);
  await page.getByTestId('start-video-upload-btn').click();
  await expect(page.getByTestId('instructor-video-asset-row').first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /الترجمات.*WebVTT/ }).first().click();
  const search = page.getByPlaceholder('ابحث باسم اللغة أو رمزها');
  const language = page.getByLabel('لغة الترجمة', { exact: true });
  for (const [term, code] of [['اليابانية', 'ja'], ['Afar', 'aa'], ['pt-BR', 'pt-br'], ['sr-Latn-RS', 'sr-latn-rs'], ['Ghotuo', 'aaa']]) {
    await search.fill(term);
    await page.getByRole('button').filter({ hasText: '(' + code + ')' }).first().click();
    await expect(language).toHaveValue(code);
  }
  await language.selectOption('en');
  await expect(language).toHaveValue('en');
  await language.selectOption('ja');
  await page.locator('input[accept*=".srt"]').setInputFiles({
    name: 'captions.ja.srt', mimeType: 'application/x-subrip',
    buffer: Buffer.from('1\n00:00:00,100 --> 00:00:02,000\nこんにちは\n'),
  });
  await expect(page.locator('textarea').last()).toHaveValue(/こんにちは/);
  const saved = page.waitForResponse(res =>
    res.request().method() === 'POST' && res.url().endsWith('/captions'));
  await page.locator('form').filter({ has: search }).locator('button[type="submit"]').click();
  expect((await saved).ok()).toBeTruthy();
});
