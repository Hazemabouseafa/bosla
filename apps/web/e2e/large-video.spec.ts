import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('large video survives throttling after 100 MiB and finishes processing', async ({ page }) => {
  test.setTimeout(240_000);
  const sample = test.info().outputPath('large-check.mp4');
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=duration=5:size=1280x720:rate=24,noise=alls=64:allf=t',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'libx264',
    '-qp', '0', '-preset', 'ultrafast', '-threads', '3', '-c:a', 'aac', sample,
  ]);
  const bytes = (await stat(sample)).size;
  const threshold = 100 * 1024 * 1024;
  expect(bytes).toBeGreaterThan(threshold);
  await signIn(page, 'instructor');
  await page.goto('/instructor/videos');
  let chunkSize = 0;
  let starts = 0;
  let delayed = false;
  let retries = 0;
  const accepted = new Set<number>();
  page.on('response', res => {
    if (res.url().endsWith('/uploads/initiate')) {
      starts++;
      chunkSize = res.request().postDataJSON().chunkSizeBytes;
    }
    if (res.ok() && res.url().includes('/chunk?chunkIndex=')) {
      accepted.add(Number(new URL(res.url()).searchParams.get('chunkIndex')));
    }
  });
  await page.route('**/uploads/*/chunk?*', async route => {
    const index = Number(new URL(route.request().url()).searchParams.get('chunkIndex'));
    if (chunkSize && index === Math.ceil(threshold / chunkSize)) {
      if (!delayed) {
        delayed = true;
        return route.fulfill({ status: 429, headers: { 'Retry-After': '1' } });
      }
      retries++;
    }
    return route.continue();
  });
  await page.getByTestId('video-chunk-file-input').setInputFiles(sample);
  await page.getByTestId('start-video-upload-btn').click();
  await expect(page.getByTestId('status-upload-failed').or(page.getByTestId('status-ready-for-playback')))
    .toBeVisible({ timeout: 200_000 });
  console.log({ bytes, starts, chunkSize, accepted: accepted.size, delayed, retries });
  expect(delayed).toBe(true);
  expect(retries).toBe(1);
  expect(starts).toBe(1);
  expect(accepted.size).toBe(Math.ceil(bytes / chunkSize));
  await expect(page.getByTestId('status-ready-for-playback')).toBeVisible();
});

test('proxy rejects the first chunk with 413: restart only the empty session using 1 MiB', async ({ page }) => {
  test.setTimeout(120_000);
  const sample = test.info().outputPath('proxy-check.mp4');
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=duration=3:size=640x360:rate=24',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-shortest', '-c:v', 'libx264',
    '-qp', '0', '-preset', 'ultrafast', '-threads', '3', '-c:a', 'aac', sample,
  ]);
  expect((await stat(sample)).size).toBeGreaterThan(1024 * 1024);
  await signIn(page, 'instructor');
  await page.goto('/instructor/videos');
  const sizes: number[] = [];
  let cancelled = 0;
  page.on('response', res => {
    if (res.ok() && res.url().endsWith('/uploads/initiate')) sizes.push(res.request().postDataJSON().chunkSizeBytes);
    if (res.ok() && res.url().endsWith('/cancel')) cancelled++;
  });
  await page.route('**/uploads/*/chunk?*', route =>
    (route.request().postDataBuffer()?.length ?? 0) > 1024 * 1024
      ? route.fulfill({ status: 413 }) : route.continue());
  await page.getByTestId('video-chunk-file-input').setInputFiles(sample);
  await page.getByTestId('start-video-upload-btn').click();
  await expect(page.getByTestId('status-ready-for-playback')).toBeVisible({ timeout: 90_000 });
  expect(sizes).toEqual([4194304, 1048576]);
  expect(cancelled).toBe(1);
});
