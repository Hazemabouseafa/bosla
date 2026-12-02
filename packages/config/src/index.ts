import * as fs from 'node:fs/promises';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  SESSION_SECRET: z.string().min(16),
  RECOVERY_CODE_PEPPER: z.string().min(16),
  PLAYBACK_TOKEN_SECRET: z.string().min(16),
  APP_URL: z.string().default('http://localhost:3000'),
  API_URL: z.string().default('http://localhost:4000'),
  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  WEBAUTHN_RP_NAME: z.string().default('BOSLA Academy'),
  WEBAUTHN_RP_ID: z.string().default('localhost'),
  WEBAUTHN_ORIGIN: z.string().default('http://localhost:3000'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  ALLOW_TEST_GOOGLE_TOKENS: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  PAYMOB_MODE: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYMOB_API_KEY: z.string().optional().default(''),
  PAYMOB_SECRET_KEY: z.string().optional().default(''),
  PAYMOB_PUBLIC_KEY: z.string().optional().default(''),
  PAYMOB_INTEGRATION_ID_CARD: z.string().optional().default(''),
  PAYMOB_INTEGRATION_ID_WALLET: z.string().optional().default(''),
  PAYMOB_IFRAME_ID: z.string().optional().default(''),
  PAYMOB_HMAC_SECRET: z.string().optional().default(''),
  PAYMOB_BASE_URL: z.string().default('https://accept.paymob.com'),
  MEDIA_ROOT: z.string().default('/var/bosla/media'),
  MAX_VIDEO_UPLOAD_BYTES: z.coerce.number().int().positive().default(2147483648),
  INSTRUCTOR_STORAGE_QUOTA_BYTES: z.coerce.number().int().positive().default(21474836480),
  VIDEO_UPLOAD_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(24),
  FFMPEG_PATH: z.string().default('ffmpeg'),
  FFPROBE_PATH: z.string().default('ffprobe'),
  FFMPEG_THREADS: z.coerce.number().int().min(1).max(8).default(1),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
  ALLOWED_VIDEO_QUALITIES: z.string().default('480p,720p,1080p'),
  DISK_ALERT_THRESHOLD_PERCENT: z.coerce.number().int().min(50).max(99).default(85),
  NGINX_INTERNAL_HLS_PREFIX: z.string().default('/_internal_hls'),
  NGINX_INTERNAL_ATTACHMENTS_PREFIX: z.string().default('/_internal_attachments'),
  PLAYBACK_TOKEN_TTL_SECONDS: z.coerce.number().int().min(30).max(600).default(120),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse(raw);
}

const KNOWN_DEV_PLACEHOLDERS = new Set([
  'dev_only_replace_with_64_char_random_secret_for_production_use',
  'dev_only_replace_with_64_char_random_pepper_for_recovery_codes',
  'dev_only_replace_with_64_char_random_secret_for_hls_playback',
  'dev_only_replace_with_64_char_random_secret_for_sessions',
  'bosla_test_google_secret',
  'bosla-paymob-master-encryption-key-2026',
  'bosla_default_gateway_encryption_key_32_chars_min',
  'bosla-oauth-state-secret-2026',
  'bosla-integrations-encryption-key-2026',
  'bosla_sandbox_hmac_secret',
]);

function isUnsafeProductionSecret(val: string | undefined, minLen = 32): boolean {
  const trimmed = (val || '').trim();
  if (trimmed.length < minLen) return true;
  if (KNOWN_DEV_PLACEHOLDERS.has(trimmed)) return true;
  if (trimmed.startsWith('dev_only_replace_with_')) return true;
  return false;
}

/**
 * Validates critical runtime security configuration when `NODE_ENV === 'production'`.
 * Never includes secret values in thrown messages.
 */
export function assertProductionSecurityEnv(
  raw: Record<string, string | undefined> = process.env,
): void {
  if (raw.NODE_ENV !== 'production') {
    return;
  }

  const failures: string[] = [];

  if (raw.COOKIE_SECURE !== 'true') {
    failures.push('COOKIE_SECURE must be explicitly set to "true" in production');
  }
  if (raw.ALLOW_TEST_GOOGLE_TOKENS === 'true') {
    failures.push('ALLOW_TEST_GOOGLE_TOKENS must not be enabled in production');
  }
  if (raw.ALLOW_INMEMORY_REDIS === 'true') {
    failures.push('ALLOW_INMEMORY_REDIS must not be enabled in production');
  }

  for (const keyName of ['SESSION_SECRET', 'RECOVERY_CODE_PEPPER', 'PLAYBACK_TOKEN_SECRET'] as const) {
    if (isUnsafeProductionSecret(raw[keyName], 32)) {
      failures.push(`${keyName} must be set to a unique random secret (>= 32 chars) in production`);
    }
  }

  for (const encKey of [
    'INTEGRATION_ENCRYPTION_KEY',
    'PAYMOB_CONFIG_ENCRYPTION_KEY',
    'PAYMENT_GATEWAY_ENCRYPTION_KEY',
    'INTEGRATION_CONFIG_ENCRYPTION_KEY',
  ] as const) {
    const value = raw[encKey];
    if (value !== undefined && value.trim().length > 0 && isUnsafeProductionSecret(value, 16)) {
      failures.push(`${encKey} must not use a development/example secret or < 16 chars`);
    }
  }

  if (raw.PAYMOB_HMAC_SECRET && isUnsafeProductionSecret(raw.PAYMOB_HMAC_SECRET, 16)) {
    failures.push('PAYMOB_HMAC_SECRET must not use a sandbox placeholder in production');
  }

  if (failures.length > 0) {
    throw new Error(`Production security configuration error:\n- ${failures.join('\n- ')}`);
  }
}

/**
 * Performs `fs.rename` with brief retry backoff for transient Windows NTFS/AV locks (`EPERM`/`EBUSY`/`EACCES`).
 */
export async function renamePathWithRetry(
  srcPath: string,
  destPath: string,
  maxAttempts = 6,
): Promise<void> {
  let attempt = 0;
  while (true) {
    attempt += 1;
    try {
      await fs.rename(srcPath, destPath);
      return;
    } catch (err: any) {
      const code = String(err?.code || '');
      const retryable = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 80 * attempt));
    }
  }
}
