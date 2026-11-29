import { decryptSecretAesGcm } from '@bosla/shared';

export const PAYMOB_PROVIDER_KEY = 'PAYMOB' as const;
export const LEGACY_PAYMOB_PROVIDER_KEYS = ['PAYMOB', 'paymob'] as const;

const DEV_PAYMOB_MASTER_FALLBACK = 'bosla-paymob-master-encryption-key-2026';
const DEV_GATEWAY_LEGACY_FALLBACK = 'bosla_default_gateway_encryption_key_32_chars_min';

export function getCanonicalPaymobEncryptionKey(): string {
  const configured =
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY ||
    process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    '';

  if (configured.trim().length >= 16) {
    return configured.trim();
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Missing PAYMOB_CONFIG_ENCRYPTION_KEY / PAYMENT_GATEWAY_ENCRYPTION_KEY / SESSION_SECRET in production environment.',
    );
  }

  return configured.trim() || DEV_PAYMOB_MASTER_FALLBACK;
}

export function getPaymobDecryptionKeyCandidates(): string[] {
  const isProd = process.env.NODE_ENV === 'production';
  const rawCandidates = [
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY,
    process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY,
    process.env.SESSION_SECRET,
    process.env.JWT_ACCESS_SECRET,
    ...(isProd ? [] : [DEV_PAYMOB_MASTER_FALLBACK, DEV_GATEWAY_LEGACY_FALLBACK]),
  ];

  const unique: string[] = [];
  for (const item of rawCandidates) {
    const trimmed = item?.trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return unique;
}

export function decryptPaymobSecretWithFallback(cipherText?: string | null): string {
  if (!cipherText) return '';
  for (const candidateKey of getPaymobDecryptionKeyCandidates()) {
    try {
      return decryptSecretAesGcm(cipherText, candidateKey);
    } catch {
      // Try next candidate key during key unification/rotation
    }
  }
  return '';
}
