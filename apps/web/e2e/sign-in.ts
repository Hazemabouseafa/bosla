import type { Page } from '@playwright/test';

export async function signIn(page: Page, role: 'student' | 'instructor' | 'admin') {
  const accounts = {
    student: ['01000000201', 'BoslaStudent#2026'],
    instructor: ['01000000101', 'BoslaInstructor#2026'],
    admin: ['01000000001', 'BoslaAdmin#2026'],
  };
  await page.goto('/login');
  await page.fill('#login-phone', accounts[role][0]);
  await page.fill('#login-pass', accounts[role][1]);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.waitForURL((url) => url.pathname.startsWith('/' + role));
}
