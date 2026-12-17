import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

test('intro covers every corner and keeps the logo centered during rotation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const style = document.createElement('style');
    style.textContent = '.bosla-preloader, .bosla-preloader img { animation-play-state: paused !important }';
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style));
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const intro = page.locator('.bosla-preloader');
  await expect(intro).toBeVisible();
  for (const [width, height] of [[1366, 768], [390, 844], [844, 390], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => intro.evaluate(el => {
      const logo = el.querySelector('img')!.getBoundingClientRect();
      return Math.abs(logo.x + logo.width / 2 - innerWidth / 2) < 1 &&
        Math.abs(logo.y + logo.height / 2 - innerHeight / 2) < 1 &&
        [1, innerWidth - 2].every(x => [1, innerHeight - 2].every(y =>
          el.contains(document.elementFromPoint(x, y))));
    })).toBe(true);
    if (width === 390) await page.screenshot({path: test.info().outputPath('intro.png')});
  }
  await intro.evaluate(el => el.getAnimations({ subtree: true }).forEach(anim => anim.play()));
  await expect(intro).toBeHidden();
});

for (const role of ['admin', 'instructor', 'student'] as const) {
  test(`${role} dashboard contains text without clipping the workspace`, async ({ page }) => {
    await signIn(page, role);
    const main = page.locator('.bosla-dash-root main').first();
    await expect(main).toBeVisible();
    await expect(main.locator('h2,h3').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    for (const width of [1366, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 });
      await expect.poll(() => main.evaluate(el => {
        return [el, ...el.querySelectorAll<HTMLElement>('.grid, section, article, h2, h3, p')]
          .filter(node => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 2 &&
            !node.closest('.overflow-x-auto, .truncate, [aria-hidden="true"]') &&
            !['auto','scroll'].includes(getComputedStyle(node).overflowX))
          .map(node => node.className);
      }), { message: role + ' at ' + width }).toEqual([]);
      if (width === 390) await page.screenshot({path: test.info().outputPath(role + '.png')});
    }
    const heading = main.locator('h2:visible, h3:visible').first();
    await heading.evaluate(el => {
      el.textContent = 'عنوان دورة طويل ' + 'BoslaAcademy'.repeat(12);
    });
    expect(await heading.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}
