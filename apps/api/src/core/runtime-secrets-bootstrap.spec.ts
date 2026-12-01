import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertProductionSecurityEnv } from '@bosla/config';

const scriptPath = path.resolve(__dirname, '../../../../infrastructure/docker/ensure-runtime-secrets.cjs');
const requireFromHere = createRequire(__filename);
const { resolveRuntimeSecrets } = requireFromHere(scriptPath) as {
  resolveRuntimeSecrets: (options?: {
    env?: Record<string, string | undefined>;
    secretsDir?: string;
  }) => {
    secretsFile: string;
    exportsMap: Record<string, string>;
    generatedKeys: string[];
  };
};

describe('Container persistent runtime secrets bootstrap', () => {
  it('generates persistent 64-hex cryptographic secrets when blank and satisfies production security checks', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bosla-secrets-test-'));
    try {
      const first = resolveRuntimeSecrets({
        secretsDir: tmpDir,
        env: {
          SESSION_SECRET: '',
          RECOVERY_CODE_PEPPER: '   ',
          PLAYBACK_TOKEN_SECRET: undefined,
        },
      });

      expect(first.generatedKeys).toEqual([
        'SESSION_SECRET',
        'RECOVERY_CODE_PEPPER',
        'PLAYBACK_TOKEN_SECRET',
      ]);
      expect(first.exportsMap.SESSION_SECRET).toMatch(/^[a-f0-9]{64}$/);
      expect(first.exportsMap.RECOVERY_CODE_PEPPER).toMatch(/^[a-f0-9]{64}$/);
      expect(first.exportsMap.PLAYBACK_TOKEN_SECRET).toMatch(/^[a-f0-9]{64}$/);
      expect(
        new Set([
          first.exportsMap.SESSION_SECRET,
          first.exportsMap.RECOVERY_CODE_PEPPER,
          first.exportsMap.PLAYBACK_TOKEN_SECRET,
        ]).size,
      ).toBe(3);

      expect(() =>
        assertProductionSecurityEnv({
          NODE_ENV: 'production',
          COOKIE_SECURE: 'true',
          ALLOW_TEST_GOOGLE_TOKENS: 'false',
          ALLOW_INMEMORY_REDIS: 'false',
          ...first.exportsMap,
        }),
      ).not.toThrow();

      // Subsequent container restarts reuse exact same persisted secrets
      const second = resolveRuntimeSecrets({
        secretsDir: tmpDir,
        env: {},
      });
      expect(second.generatedKeys).toEqual([]);
      expect(second.exportsMap).toEqual(first.exportsMap);

      // Operator-supplied env vars always take precedence over persisted store
      const explicitSession = 'e'.repeat(64);
      const third = resolveRuntimeSecrets({
        secretsDir: tmpDir,
        env: {
          SESSION_SECRET: explicitSession,
        },
      });
      expect(third.exportsMap.SESSION_SECRET).toBeUndefined();
      expect(third.exportsMap.RECOVERY_CODE_PEPPER).toBe(first.exportsMap.RECOVERY_CODE_PEPPER);
      expect(third.exportsMap.PLAYBACK_TOKEN_SECRET).toBe(first.exportsMap.PLAYBACK_TOKEN_SECRET);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('emits POSIX export statements over CLI stdout when executed by container entrypoint', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bosla-secrets-cli-'));
    try {
      const stdout = execFileSync('node', [scriptPath], {
        env: {
          ...process.env,
          BOSLA_SECRETS_DIR: tmpDir,
          SESSION_SECRET: '',
          RECOVERY_CODE_PEPPER: '',
          PLAYBACK_TOKEN_SECRET: '',
        },
        encoding: 'utf8',
      });
      expect(stdout).toMatch(/^export SESSION_SECRET='[a-f0-9]{64}'$/m);
      expect(stdout).toMatch(/^export RECOVERY_CODE_PEPPER='[a-f0-9]{64}'$/m);
      expect(stdout).toMatch(/^export PLAYBACK_TOKEN_SECRET='[a-f0-9]{64}'$/m);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
