#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const RUNTIME_SECRET_KEYS = [
  'SESSION_SECRET',
  'RECOVERY_CODE_PEPPER',
  'PLAYBACK_TOKEN_SECRET',
];

const SAFE_PERSISTED_SECRET_RE = /^[A-Za-z0-9_-]{32,256}$/;

/**
 * Resolves required runtime secrets for containerized deployments without ever
 * committing secret material to Git or weakening `assertProductionSecurityEnv`.
 *
 * - Explicit non-empty environment variables ALWAYS take precedence unchanged.
 * - Blank/unset secrets are generated once per server using CSPRNG (32 random
 *   bytes -> 64 hex chars) and persisted atomically inside a private Docker volume
 *   (`/var/bosla/secrets/runtime-secrets.json`, mode 0600).
 */
function resolveRuntimeSecrets(options = {}) {
  const env = options.env || process.env;
  const secretsDir = path.resolve(
    options.secretsDir || env.BOSLA_SECRETS_DIR || '/var/bosla/secrets',
  );
  const secretsFile = path.join(secretsDir, 'runtime-secrets.json');

  fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(secretsDir, 0o700);
  } catch {
    // Non-POSIX filesystems (e.g., Windows dev/test) may ignore mode bits
  }

  let stored = {};
  if (fs.existsSync(secretsFile)) {
    const raw = fs.readFileSync(secretsFile, 'utf8').trim();
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Invalid runtime secrets store format at ${secretsFile}`);
      }
      stored = parsed;
    }
  }

  const exportsMap = {};
  const generatedKeys = [];
  let dirty = false;

  for (const key of RUNTIME_SECRET_KEYS) {
    const explicit = typeof env[key] === 'string' ? env[key].trim() : '';
    if (explicit.length > 0) {
      continue;
    }

    const existing = typeof stored[key] === 'string' ? stored[key].trim() : '';
    if (SAFE_PERSISTED_SECRET_RE.test(existing)) {
      exportsMap[key] = existing;
      continue;
    }

    const fresh = crypto.randomBytes(32).toString('hex');
    stored[key] = fresh;
    exportsMap[key] = fresh;
    generatedKeys.push(key);
    dirty = true;
  }

  if (dirty) {
    const tmpFile = `${secretsFile}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpFile, `${JSON.stringify(stored, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    try {
      fs.chmodSync(tmpFile, 0o600);
    } catch {
      // Ignore on non-POSIX filesystems
    }
    fs.renameSync(tmpFile, secretsFile);
    try {
      fs.chmodSync(secretsFile, 0o600);
    } catch {
      // Ignore on non-POSIX filesystems
    }
  }

  return { secretsFile, exportsMap, generatedKeys };
}

if (require.main === module) {
  const { secretsFile, exportsMap, generatedKeys } = resolveRuntimeSecrets();
  const exportKeys = Object.keys(exportsMap);
  if (generatedKeys.length > 0) {
    console.error(
      `[bosla-api] Generated persistent runtime secret(s) (${generatedKeys.join(', ')}) in ${secretsFile}`,
    );
  } else if (exportKeys.length > 0) {
    console.error(
      `[bosla-api] Loaded persistent runtime secret(s) (${exportKeys.join(', ')}) from ${secretsFile}`,
    );
  }
  for (const key of exportKeys) {
    const val = exportsMap[key];
    if (!SAFE_PERSISTED_SECRET_RE.test(val)) {
      throw new Error(`Refusing unsafe character set in runtime secret ${key}`);
    }
    process.stdout.write(`export ${key}='${val}'\n`);
  }
}

module.exports = {
  RUNTIME_SECRET_KEYS,
  SAFE_PERSISTED_SECRET_RE,
  resolveRuntimeSecrets,
};
