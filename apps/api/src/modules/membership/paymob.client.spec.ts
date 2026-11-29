import { afterEach, describe, expect, it } from 'vitest';
import { encryptSecretAesGcm } from '@bosla/shared';
import { PAYMOB_PROVIDER_KEY } from '../../core/paymob-config.helper';
import { PaymobClient } from './paymob.client';

describe('PaymobClient HMAC verification', () => {
  const originalEnv = {
    PAYMOB_MODE: process.env.PAYMOB_MODE,
    PAYMOB_HMAC_SECRET: process.env.PAYMOB_HMAC_SECRET,
  };

  afterEach(() => {
    if (originalEnv.PAYMOB_MODE === undefined) {
      delete process.env.PAYMOB_MODE;
    } else {
      process.env.PAYMOB_MODE = originalEnv.PAYMOB_MODE;
    }
    if (originalEnv.PAYMOB_HMAC_SECRET === undefined) {
      delete process.env.PAYMOB_HMAC_SECRET;
    } else {
      process.env.PAYMOB_HMAC_SECRET = originalEnv.PAYMOB_HMAC_SECRET;
    }
  });

  it('computes and verifies a valid Paymob transaction HMAC-SHA512', () => {
    process.env.PAYMOB_MODE = 'live';
    process.env.PAYMOB_HMAC_SECRET = 'test_paymob_hmac_secret_123456';
    const client = new PaymobClient();

    const payload = {
      amount_cents: 45000,
      created_at: '2026-11-13T10:00:00',
      currency: 'EGP',
      error_occured: false,
      has_parent_transaction: false,
      id: 987654,
      integration_id: 112233,
      is_3d_secure: true,
      is_auth: false,
      is_capture: false,
      is_refunded: false,
      is_standalone_payment: true,
      is_voided: false,
      order: { id: 556677 },
      owner: 123,
      pending: false,
      source_data: {
        pan: '2345',
        sub_type: 'MasterCard',
        type: 'card',
      },
      success: true,
    };

    const sig = client.computeTransactionHmac(payload, process.env.PAYMOB_HMAC_SECRET);
    expect(sig).toMatch(/^[a-f0-9]{128}$/);
    expect(client.verifyTransactionHmac(payload, sig)).toBe(true);
    expect(client.verifyTransactionHmac(payload, sig.toUpperCase())).toBe(true);
  });

  it('rejects tampered amounts, mismatched lengths, and missing live secrets', () => {
    process.env.PAYMOB_MODE = 'live';
    process.env.PAYMOB_HMAC_SECRET = 'test_paymob_hmac_secret_123456';
    const client = new PaymobClient();

    const payload = {
      amount_cents: 45000,
      currency: 'EGP',
      id: 987654,
      order: { id: 556677 },
      source_data: { pan: '2345', sub_type: 'MasterCard', type: 'card' },
      success: true,
    };

    const sig = client.computeTransactionHmac(payload, process.env.PAYMOB_HMAC_SECRET);
    expect(client.verifyTransactionHmac({ ...payload, amount_cents: 100 }, sig)).toBe(false);
    expect(client.verifyTransactionHmac(payload, 'short-sig')).toBe(false);
    expect(client.verifyTransactionHmac(payload, undefined)).toBe(false);

    delete process.env.PAYMOB_HMAC_SECRET;
    expect(client.verifyTransactionHmac(payload, sig)).toBe(false);
  });

  it('resolves DB config stored under canonical PAYMOB key with admin encryption key and verifies webhook HMAC async (AUD-SEC-04)', async () => {
    const prevKey = process.env.PAYMOB_CONFIG_ENCRYPTION_KEY;
    const prevLegacyKey = process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY;
    const prevEnvHmac = process.env.PAYMOB_HMAC_SECRET;
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = 'unit_test_admin_paymob_master_key_32chars';
    delete process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY;
    delete process.env.PAYMOB_HMAC_SECRET;

    try {
      const dbHmacSecret = 'db_configured_live_hmac_secret_987654';
      const dbApiKey = 'db_configured_api_key_live';
      const encryptedHmac = encryptSecretAesGcm(dbHmacSecret, process.env.PAYMOB_CONFIG_ENCRYPTION_KEY);
      const encryptedApiKey = encryptSecretAesGcm(dbApiKey, process.env.PAYMOB_CONFIG_ENCRYPTION_KEY);

      const mockPrisma = {
        paymentGatewayConfig: {
          findMany: async () => [
            {
              providerKey: PAYMOB_PROVIDER_KEY,
              isEnabled: true,
              mode: 'LIVE',
              currency: 'EGP',
              liveApiKeyEnc: encryptedApiKey,
              liveIntegrationId: '777888',
              liveWalletIntegrationId: '777999',
              liveIframeId: '991122',
              liveHmacSecretEnc: encryptedHmac,
              livePublicKey: null,
              liveSecretKeyEnc: null,
            },
          ],
        },
      } as any;

      const client = new PaymobClient(mockPrisma);
      const creds = await client.resolveRuntimeCredentials();
      expect(creds.isSandboxMode).toBe(false);
      expect(creds.apiKey).toBe(dbApiKey);
      expect(creds.hmacSecret).toBe(dbHmacSecret);

      const payload = {
        amount_cents: 65000,
        created_at: '2026-11-28T10:00:00',
        currency: 'EGP',
        error_occured: false,
        has_parent_transaction: false,
        id: 112233,
        integration_id: 777888,
        is_3d_secure: true,
        is_auth: false,
        is_capture: false,
        is_refunded: false,
        is_standalone_payment: true,
        is_voided: false,
        order: { id: 445566 },
        owner: 12,
        pending: false,
        source_data: { pan: '1111', sub_type: 'Visa', type: 'card' },
        success: true,
      };
      const sig = client.computeTransactionHmac(payload, dbHmacSecret);
      expect(await client.verifyTransactionHmacAsync(payload, sig)).toBe(true);
      expect(await client.verifyTransactionHmacAsync(payload, '0'.repeat(128))).toBe(false);
      expect(await client.verifyTransactionHmacAsync(payload, client.computeTransactionHmac(payload, 'bosla_sandbox_hmac_secret'))).toBe(false);

      const pubCfg = await client.getPublicConfigAsync();
      expect(pubCfg.mode).toBe('LIVE');
      expect(pubCfg.enabledMethods.some((m) => m.code === 'PAYMOB_WALLET')).toBe(true);
    } finally {
      if (prevKey === undefined) delete process.env.PAYMOB_CONFIG_ENCRYPTION_KEY;
      else process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = prevKey;
      if (prevLegacyKey === undefined) delete process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY;
      else process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY = prevLegacyKey;
      if (prevEnvHmac === undefined) delete process.env.PAYMOB_HMAC_SECRET;
      else process.env.PAYMOB_HMAC_SECRET = prevEnvHmac;
    }
  });

  it('decrypts legacy lowercase paymob rows encrypted with PAYMENT_GATEWAY_ENCRYPTION_KEY during migration transition', async () => {
    const prevKey = process.env.PAYMOB_CONFIG_ENCRYPTION_KEY;
    const prevLegacyKey = process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY;
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = 'new_canonical_admin_key_32_characters';
    process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY = 'old_legacy_paymob_client_key_32chars';

    try {
      const legacyHmac = encryptSecretAesGcm(
        'legacy_test_hmac_secret_123',
        process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY,
      );
      const mockPrisma = {
        paymentGatewayConfig: {
          findMany: async () => [
            {
              providerKey: 'paymob',
              isEnabled: true,
              mode: 'TEST',
              currency: 'EGP',
              testApiKeyEnc: null,
              testIntegrationId: '123',
              testWalletIntegrationId: null,
              testIframeId: '456',
              testHmacSecretEnc: legacyHmac,
              testPublicKey: null,
              testSecretKeyEnc: null,
            },
          ],
        },
      } as any;

      const client = new PaymobClient(mockPrisma);
      const creds = await client.resolveRuntimeCredentials();
      expect(creds.hmacSecret).toBe('legacy_test_hmac_secret_123');
    } finally {
      if (prevKey === undefined) delete process.env.PAYMOB_CONFIG_ENCRYPTION_KEY;
      else process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = prevKey;
      if (prevLegacyKey === undefined) delete process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY;
      else process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY = prevLegacyKey;
    }
  });
});
