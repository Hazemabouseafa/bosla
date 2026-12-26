import { expect, test } from '@playwright/test';
import { signIn } from './sign-in';

function inspectTheme() {
  const issues = new Set<string>();
  const color = (rgb: string) => (rgb.match(/[\d.]+/g) ?? []).map(Number);
  const lum = (channels: number[]) => channels.slice(0, 3).reduce((sum, n, i) => {
    const v = n / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
  for (const el of document.querySelectorAll<HTMLElement>('main *,aside *,header *,footer *,dialog[open] *')) {
    if (!el.innerText?.trim() || !el.offsetWidth || !el.offsetHeight || el.closest('svg, [aria-hidden="true"], .sr-only, :disabled') ||
      !Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim())) continue;
    const style = getComputedStyle(el);
    if (!style.color.startsWith('rgb') || style.visibility !== 'visible') continue;
    let parent: HTMLElement | null = el;
    while (parent) {
      const bg = getComputedStyle(parent);
      if (bg.backgroundImage !== 'none' || bg.opacity === '0') break;
      const channels = color(bg.backgroundColor);
      if (channels.length === 3 && bg.backgroundColor.startsWith('rgb')) {
        const l = lum(channels), f = lum(color(style.color));
        const ratio = (Math.max(l,f)+0.05)/(Math.min(l,f)+0.05);
        const large = parseFloat(style.fontSize) >= (Number(style.fontWeight) >= 700 ? 18.67 : 24);
        if (ratio < (large ? 3 : 4.5)) issues.add([ratio.toFixed(2), style.color, bg.backgroundColor, el.innerText.slice(0,25), el.className.slice(0,110)].join(' '));
        break;
      }
      parent = parent.parentElement;
    }
  }
  return { overflow: document.documentElement.scrollWidth - innerWidth, issues: [...issues] };
}

for (const role of ['public','admin','instructor','student'] as const) {
  test('theme and responsive navigation for ' + role, async ({ page }) => {
    test.setTimeout(240000);
    await page.addInitScript(() => sessionStorage.setItem('bosla-intro-seen','1'));
    if (role !== 'public') await signIn(page, role);
    const routes = {
      public: ['/instructors','/courses','/pricing','/about','/contact','/diplomas','/learning-paths','/teaching','/business-training','/login','/'],
      admin: ['/admin','/admin/courses','/admin/users','/admin/settings','/admin/finance'],
      instructor: ['/instructor','/instructor/videos'], student: ['/student'],
    };
    for (const route of routes[role]) {
      const response = await page.goto(route);
      expect(response?.ok(), route).toBeTruthy();
      await page.locator('main').first().waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      for (const mode of ['dark','light']) {
        const html = page.locator('html');
        const attr = role === 'public' ? 'data-bosla-public-mode' : 'data-bosla-dash-theme';
        if (role === 'public') {
          await page.evaluate(theme => {
            document.documentElement.dataset.boslaPublicMode = theme;
            document.documentElement.dataset.boslaDashTheme = theme === 'light' ? 'dark' : 'light';
          }, mode);
        } else {
          const toggle = page.getByTestId('dashboard-theme-toggle').first();
          await expect(toggle).toBeEnabled();
          if ((await html.getAttribute(attr)) !== mode) {
            await toggle.click();
            await expect(toggle).toBeEnabled();
          }
        }
        await expect(html).toHaveAttribute(attr, mode);
        for (const width of [1366, 360]) {
          await page.setViewportSize({width,height:830});
          await page.waitForTimeout(360);
          const result = await page.evaluate(inspectTheme);
          if (result.issues.length || result.overflow) console.log('CHECK',route,mode,width,JSON.stringify(result));
          expect.soft(result.overflow, route + mode).toBeLessThanOrEqual(1);
          expect.soft(result.issues, route + mode + ' at ' + width).toEqual([]);
          await expect(html).toHaveAttribute(attr, mode);
          if (route === routes[role][0]) await page.screenshot({path:test.info().outputPath(role+mode+width+'.png')});
        }
      }
    }
  });
}

test('public trainer details follow the public switch with the opposite dashboard preference', async ({ page }) => {
  test.setTimeout(120000);
  await page.addInitScript(() => sessionStorage.setItem('bosla-intro-seen','1'));
  await page.goto('/');
  const toggle = page.locator('[data-testid="public-mode-toggle"]:visible').first();
  for (const mode of ['dark','light']) {
    await page.evaluate(value => {
      document.documentElement.dataset.boslaDashTheme = value === 'dark' ? 'light' : 'dark';
    }, mode);
    if (mode === 'light') await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-bosla-public-mode',mode);
    const profile = page.getByTestId('trainer-profile-trigger').first();
    await profile.focus();
    await profile.scrollIntoViewIfNeeded();
    await profile.press('Enter');
    const dialog = page.locator('dialog[open]').first();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading').first()).not.toBeEmpty();
    for (const width of [1366,360]) {
      await page.setViewportSize({width,height:780});
      await page.waitForTimeout(400);
      const surface = await dialog.evaluate(el => {
        const css = getComputedStyle(el);
        return { color: css.backgroundColor, scheme: css.colorScheme, fits: el.scrollWidth <= el.clientWidth + 1 };
      });
      expect(surface.scheme).toBe(mode);
      expect(surface.fits).toBe(true);
      expect(surface.color).toBe(mode === 'light' ? 'rgb(255, 255, 255)' : 'rgb(15, 26, 74)');
      if (width === 360) await page.screenshot({ path: test.info().outputPath(mode + '-trainer.png') });
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.setViewportSize({width:1366,height:830});
  }
  await page.setViewportSize({ width: 360, height: 780 });
  const firstCard = page.getByTestId('trainer-profile-trigger').first();
  await firstCard.click();
  await expect(page.locator('dialog[open]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/instructors');
  await expect(page.locator('html')).toHaveAttribute('data-bosla-public-mode','light');
  const courses = page.locator('main details').first();
  await courses.locator('summary').click();
  await expect(courses.getByRole('link').first()).toBeVisible();
  await courses.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/courses\/[^/]+/);
});

test('dashboard search supports arrow navigation and Escape', async ({page}) => {
  await signIn(page, 'admin');
  const nav = page.locator('aside nav').first();
  const search = nav.getByRole('searchbox');
  await search.fill('الكورسات');
  await search.press('ArrowDown');
  const first = nav.locator('[data-search-results] a').first();
  await expect(first).toBeFocused();
  await first.press('ArrowUp');
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await first.press('Escape');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
});
