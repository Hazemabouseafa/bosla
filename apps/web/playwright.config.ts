import * as path from 'node:path';
import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:' + (process.env.E2E_WEB_PORT || '3000');
const apiTsconfig = path.resolve(__dirname, '../api/tsconfig.json');
const e2eServerScript = path.resolve(__dirname, '../api/test/e2e-server.ts');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL,
    locale: 'ar-EG',
    viewport: { width: 1280, height: 840 },
    actionTimeout: 20_000,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `"${process.execPath}" "${require.resolve('tsx/cli')}" --tsconfig "${apiTsconfig}" "${e2eServerScript}"`,
    url: baseURL + '/api/v1/health',
    timeout: 360_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
