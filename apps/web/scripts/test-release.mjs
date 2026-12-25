import process from 'node:process';
import console from 'node:console';
// Run from apps/web after next build. Each batch gets fresh seed data and sessions.
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const selected = new Set(process.argv.slice(2));
const files = readdirSync('e2e').filter(f => f.endsWith('.spec.ts') && (!selected.size || selected.has(f)));
if (!files.length || (selected.size && files.length !== selected.size)) {
  throw new Error('Supply exact filenames from e2e, or omit arguments to run all suites.');
}
const failures = [];
const registration = new Set(['teach-with-bosla.spec.ts', 'instructor-applications.spec.ts']);
const runs = files.flatMap(file => file === 'bosla.spec.ts'
  ? [{ file, mock: false, grep: '--grep' }, { file, mock: true, grep: '--grep-invert' }]
  : [{ file, mock: registration.has(file) }]);

for (const [index, {file, mock, grep}] of runs.entries()) {
  const name = file + (grep ? (mock ? '-registration' : '-missing-provider') : '');
  const args = [cli, 'test', 'e2e/' + file, '--output', 'test-results/' + name];
  if (grep) args.push(grep, 'Phone registration fails closed');
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, E2E_MOCK_REGISTRATION: mock ? '1' : '0',
      E2E_PG_PORT: String(Number(process.env.E2E_PG_PORT || 54339) + index) },
  });
  if (result.error) throw result.error;
  if (result.signal) throw new Error('Test interrupted: ' + result.signal);
  if (result.status !== 0) failures.push(name);
}
if (failures.length) {
  console.error('Failed suites', failures);
  process.exitCode = 1;
}
