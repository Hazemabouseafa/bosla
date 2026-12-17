import { createHmac } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  ARABYBOT_OTP_BASE_URL,
  ARABYBOT_OTP_PROVIDER_KEY,
  arabyBotSettingsUpdateSchema,
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  isMaskedSecretPlaceholder,
  maskPhoneE164,
  maskSecretValue,
  normalizePhoneToE164,
} from '@bosla/shared';
import { ArabyBotSettingsService } from './arabybot-settings.service';
import { ArabyBotService } from './arabybot.service';
import {
  mapArabyBotErrorToBilingualMessage,
  type OtpHttpTransport,
} from './otp-provider.interface';

describe('ArabyBotService & Security Primitives (Unit)', () => {
  it('computes lowercase sha256=<hex> HMAC signature over exact raw request body bytes', async () => {
    const captured: Array<{
      url: string;
      method: string;
      headers: Record<string, string>;
      body?: string;
    }> = [];

    const transport: OtpHttpTransport = async (req) => {
      captured.push({
        url: req.url,
        method: req.method,
        headers: req.headers,
        body: req.body,
      });
      if (req.url.endsWith('/ping')) {
        return {
          status: 200,
          bodyText: JSON.stringify({
            success: true,
            app_name: 'BOSLA Academy',
            brand_name: 'BOSLA',
            default_lang: 'ar',
            code_length: 6,
            validity_seconds: 300,
            status: 'active',
          }),
        };
      }
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: 'req_12345',
          expires_in: 300,
          expires_at: '2026-12-01T12:00:00Z',
        }),
      };
    };

    const service = new ArabyBotService(transport);
    const creds = {
      apiPublicKey: 'ab_otp_public_key_sample',
      apiSecretKey: 'sk_otp_secret_key_sample',
      hmacEnabled: true,
      timeoutMs: 8000,
    };

    const pingRes = await service.ping(creds);
    expect(pingRes.ok).toBe(true);
    expect(pingRes.appSnapshot?.appName).toBe('BOSLA Academy');

    const getReq = captured[0]!;
    expect(getReq.url).toBe(`${ARABYBOT_OTP_BASE_URL}/ping`);
    expect(getReq.method).toBe('GET');
    expect(getReq.headers['X-Public-Key']).toBe('ab_otp_public_key_sample');
    const expectedGetSig =
      'sha256=' +
      createHmac('sha256', creds.apiSecretKey).update('', 'utf8').digest('hex');
    expect(getReq.headers['X-Signature']).toBe(expectedGetSig);

    const sendRes = await service.sendOtp(creds, {
      phone: '+201070038766',
      lang: 'ar',
      length: 6,
      expirySeconds: 300,
      metadata: { purpose: 'ADMIN_TEST' },
    });
    expect(sendRes.ok).toBe(true);
    expect(sendRes.requestId).toBe('req_12345');

    const postReq = captured[1]!;
    expect(postReq.url).toBe(`${ARABYBOT_OTP_BASE_URL}/send`);
    expect(postReq.method).toBe('POST');
    expect(typeof postReq.body).toBe('string');
    expect(JSON.parse(postReq.body || '{}').phone).toBe('201070038766');
    const expectedPostSig =
      'sha256=' +
      createHmac('sha256', creds.apiSecretKey)
        .update(postReq.body || '', 'utf8')
        .digest('hex');
    expect(postReq.headers['X-Signature']).toBe(expectedPostSig);
  });

  it('accepts a send response containing only a request ID without accepting explicit failures', async () => {
    const transport = vi.fn<OtpHttpTransport>();
    transport
      .mockResolvedValueOnce({ status: 200, bodyText: '{"request_id":"req_minimal"}' })
      .mockResolvedValueOnce({ status: 200, bodyText: '{"success":false,"request_id":"req_failed","error_code":"quota_exceeded"}' });
    const service = new ArabyBotService(transport);
    const creds = { apiPublicKey: 'ab_otp_fixture', hmacEnabled: false, timeoutMs: 5000 };
    const input = { phone: '+201001234567', lang: 'ar' as const, length: 6, expirySeconds: 300 };

    expect(await service.sendOtp(creds, input)).toMatchObject({ ok: true, requestId: 'req_minimal' });
    expect(await service.sendOtp(creds, input)).toMatchObject({ ok: false, errorCode: 'quota_exceeded' });
  });

  it('omits X-Signature header when HMAC signing is disabled', async () => {
    let seenHeaders: Record<string, string> = {};
    const service = new ArabyBotService(async (req) => {
      seenHeaders = req.headers;
      return {
        status: 200,
        bodyText: JSON.stringify({ success: true, app_name: 'BOSLA' }),
      };
    });

    await service.ping({
      apiPublicKey: 'ab_otp_only_public',
      hmacEnabled: false,
      timeoutMs: 5000,
    });

    expect(seenHeaders['X-Public-Key']).toBe('ab_otp_only_public');
    expect(seenHeaders['X-Signature']).toBeUndefined();
  });

  it('never automatically retries POST /send or POST /resend on timeout or network failure', async () => {
    const spy = vi.fn(async () => {
      const err = new Error('Request timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const service = new ArabyBotService(spy);
    const creds = {
      apiPublicKey: 'ab_otp_public',
      apiSecretKey: 'sk_otp_secret',
      hmacEnabled: true,
      timeoutMs: 3000,
    };

    const sendOut = await service.sendOtp(creds, {
      phone: '+201070038766',
      lang: 'ar',
      length: 6,
      expirySeconds: 300,
    });
    expect(sendOut.ok).toBe(false);
    expect(sendOut.errorCode).toBe('provider_timeout');
    expect(spy).toHaveBeenCalledTimes(1);

    const resendOut = await service.resendOtp(creds, { requestId: 'req_1' });
    expect(resendOut.ok).toBe(false);
    expect(resendOut.errorCode).toBe('provider_timeout');
    expect(spy).toHaveBeenCalledTimes(2); // 1 for send + 1 for resend = zero retries
  });

  it('maps official ArabyBot error codes into localized Arabic & English messages without leaking internals', async () => {
    expect(mapArabyBotErrorToBilingualMessage('bad_signature', 401).messageAr).toContain(
      'توقيع',
    );
    expect(mapArabyBotErrorToBilingualMessage('invalid_key', 401).messageAr).toContain('مفتاح');
    expect(mapArabyBotErrorToBilingualMessage('insufficient_balance', 402).messageAr).toContain(
      'رصيد',
    );
    expect(
      mapArabyBotErrorToBilingualMessage('invalid_code', 401, undefined, 3).messageAr,
    ).toContain('3');
    expect(mapArabyBotErrorToBilingualMessage('too_many_attempts', 429).messageEn).toContain(
      'Maximum',
    );
    expect(mapArabyBotErrorToBilingualMessage('expired', 410).messageAr).toContain('صلاحية');
    expect(
      mapArabyBotErrorToBilingualMessage('cooldown_active', 429, 45).messageAr,
    ).toContain('45');
  });

  it('rejects missing HMAC secret cleanly before making outbound network call', async () => {
    const spy = vi.fn();
    const service = new ArabyBotService(spy);
    const res = await service.ping({
      apiPublicKey: 'ab_otp_public',
      hmacEnabled: true,
      timeoutMs: 5000,
    });
    expect(res.ok).toBe(false);
    expect(res.invalidCredentials).toBe(true);
    expect(res.errorCode).toBe('missing_signature');
    expect(spy).not.toHaveBeenCalled();
  });

  it('validates encryption, secret masking, phone normalization, and ArabyBot configuration bounds', () => {
    const masterKey = 'super-strong-master-encryption-key-2026';
    const secret = 'sk_otp_live_very_secret_987654321';
    const enc = encryptSecretAesGcm(secret, masterKey);
    expect(enc).not.toContain(secret);
    expect(decryptSecretAesGcm(enc, masterKey)).toBe(secret);

    const masked = maskSecretValue(secret);
    expect(masked).not.toContain(secret);
    expect(masked).toContain('••••');
    expect(isMaskedSecretPlaceholder(masked)).toBe(true);
    expect(isMaskedSecretPlaceholder(secret)).toBe(false);

    expect(normalizePhoneToE164('01070038766', '+20')).toBe('+201070038766');
    expect(normalizePhoneToE164('٠١٠٧٠٠٣٨٧٦٦', '+20')).toBe('+201070038766');
    expect(maskPhoneE164('+201070038766')).toBe('+2010****8766');

    expect(() =>
      arabyBotSettingsUpdateSchema.parse({
        isEnabled: false,
        otpLength: 9,
      }),
    ).toThrow();
    expect(() =>
      arabyBotSettingsUpdateSchema.parse({
        isEnabled: false,
        expirySeconds: 45,
      }),
    ).toThrow();
  });

  it('handles verify {success:false}, resend/status without success:true, 00-prefixed phones, paused /ping, and HTTP status fallbacks', async () => {
    const capturedBodies: string[] = [];
    const transport = vi.fn<OtpHttpTransport>(async (req) => {
      if (req.body) capturedBodies.push(req.body);
      if (req.url.endsWith('/ping')) {
        return {
          status: 200,
          bodyText: JSON.stringify({ success: true, app_name: 'bosla', status: 'paused' }),
        };
      }
      if (req.url.endsWith('/send')) {
        return {
          status: 200,
          bodyText: JSON.stringify({ request_id: 'req_00_prefix' }),
        };
      }
      if (req.url.endsWith('/verify')) {
        const body = JSON.parse(req.body || '{}');
        if (body.code === '000001') {
          return { status: 200, bodyText: JSON.stringify({ success: false }) };
        }
        if (body.code === '000002') {
          return { status: 401, bodyText: JSON.stringify({ message: 'Wrong OTP code' }) };
        }
        return {
          status: 401,
          bodyText: JSON.stringify({ error_code: 'invalid_key', message: 'Invalid public key' }),
        };
      }
      if (req.url.endsWith('/resend')) {
        return { status: 200, bodyText: JSON.stringify({ request_id: 'req_resent_2' }) };
      }
      if (req.url.includes('/status/')) {
        return {
          status: 200,
          bodyText: JSON.stringify({ request_id: 'req_resent_2', status: 'pending' }),
        };
      }
      return { status: 404, bodyText: '{"error_code":"not_found"}' };
    });

    const service = new ArabyBotService(transport);
    const creds = { apiPublicKey: 'ab_otp_test', hmacEnabled: false, timeoutMs: 5000 };

    const pingPaused = await service.ping(creds);
    expect(pingPaused.ok).toBe(false);
    expect(pingPaused.invalidCredentials).toBe(true);

    const sendRes = await service.sendOtp(creds, {
      phone: '00201001234567',
      lang: 'ar',
      length: 6,
      expirySeconds: 300,
    });
    expect(sendRes.ok).toBe(true);
    expect(sendRes.requestId).toBe('req_00_prefix');
    expect(JSON.parse(capturedBodies[0] || '{}').phone).toBe('201001234567');

    const verifyBooleanFalse = await service.verifyOtp(creds, {
      requestId: 'req_00_prefix',
      code: '000001',
    });
    expect(verifyBooleanFalse.ok).toBe(false);
    expect(verifyBooleanFalse.errorCode).toBe('invalid_code');
    expect(verifyBooleanFalse.messageAr).toContain('غير صحيح');

    const verifyHttp401NoCode = await service.verifyOtp(creds, {
      requestId: 'req_00_prefix',
      code: '000002',
    });
    expect(verifyHttp401NoCode.ok).toBe(false);
    expect(verifyHttp401NoCode.errorCode).toBe('invalid_code');

    const verifyBadKey = await service.verifyOtp(creds, {
      requestId: 'req_00_prefix',
      code: '000003',
    });
    expect(verifyBadKey.ok).toBe(false);
    expect(verifyBadKey.errorCode).toBe('invalid_key');

    const resendRes = await service.resendOtp(creds, { requestId: 'req_00_prefix' });
    expect(resendRes.ok).toBe(true);
    expect(resendRes.requestId).toBe('req_resent_2');

    const statusRes = await service.getStatus(creds, 'req_resent_2');
    expect(statusRes.ok).toBe(true);
    expect(statusRes.status).toBe('pending');

    expect(mapArabyBotErrorToBilingualMessage(undefined, 402).messageAr).toContain('الحصة');
    expect(mapArabyBotErrorToBilingualMessage(undefined, 410).messageAr).toContain('صلاحية');
    expect(mapArabyBotErrorToBilingualMessage(undefined, 422).messageAr).toContain('صيغة رقم الهاتف');
    expect(mapArabyBotErrorToBilingualMessage('rate_limit', 429).messageEn).toContain('limit');
  });
});

describe('ArabyBotSettingsService Env Bootstrap & One-Step Save (Unit)', () => {
  it('bootstraps runtime configuration from ARABYBOT_PUBLIC_KEY when DB is empty and heals INVALID_CREDENTIALS DB rows', async () => {
    const savedEnv = { ...process.env };
    try {
      process.env.ARABYBOT_PUBLIC_KEY = 'ab_otp_env_live_key_999';
      delete process.env.ARABYBOT_SECRET_KEY;
      delete process.env.ARABYBOT_ENABLED;
      delete process.env.ARABYBOT_HMAC_ENABLED;
      delete process.env.ARABYBOT_REQUIRE_ON_REGISTER;

      let dbRow: any = null;
      const prismaMock: any = {
        systemIntegrationConfig: {
          findUnique: vi.fn(async () => dbRow),
          upsert: vi.fn(async (args: any) => {
            dbRow = dbRow
              ? { ...dbRow, ...args.update }
              : { id: 'cfg_1', ...args.create, createdAt: new Date(), updatedAt: new Date() };
            return dbRow;
          }),
        },
        otpProviderEventLog: {
          create: vi.fn(async () => ({})),
        },
        $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
      };
      const auditMock: any = { log: vi.fn(async () => {}) };
      const providerMock: any = {
        ping: vi.fn(async (creds: any) =>
          creds.apiPublicKey === 'ab_otp_env_live_key_999'
            ? {
                ok: true,
                httpStatus: 200,
                messageAr: 'تم الاتصال بخدمة ArabyBot بنجاح.',
                messageEn: 'Connected.',
                latencyMs: 12,
                appSnapshot: {
                  appName: 'bosla',
                  brandName: 'أكاديمية بوصلة',
                  defaultLang: 'ar',
                  codeLength: 6,
                  validitySeconds: 300,
                  providerStatus: 'active',
                },
              }
            : {
                ok: false,
                httpStatus: 401,
                invalidCredentials: true,
                errorCode: 'invalid_key',
                messageAr: 'مفتاح API غير صالح.',
                messageEn: 'Invalid key.',
                latencyMs: 10,
              },
        ),
      };

      const settingsService = new ArabyBotSettingsService(prismaMock, auditMock, providerMock);
      const rtEmpty = await settingsService.resolveRuntimeConfig();
      expect(rtEmpty.credentialSource).toBe('env');
      expect(rtEmpty.isEnabled).toBe(true);
      expect(rtEmpty.hmacEnabled).toBe(false);
      expect(rtEmpty.apiPublicKey).toBe('ab_otp_env_live_key_999');
      expect(rtEmpty.connectionStatus).toBe('CONNECTED');

      const caps = await settingsService.getPublicCapabilities();
      expect(caps.enabled).toBe(true);
      expect(caps.requireOnRegister).toBe(true);

      const adminView = await settingsService.getSettingsForAdmin();
      expect(adminView.hasPublicKey).toBe(true);
      expect(adminView.apiPublicKeyMasked).not.toContain('live_key');
      expect(adminView.apiPublicKeyMasked).toContain('••••');
      expect((adminView as any).credentialSource).toBe('env');

      // Test connection persists verification via upsert even without an initial DB row
      const pingResult = await settingsService.testConnectionForAdmin({
        id: 'admin_1',
        role: 'SUPER_ADMIN',
        fullName: 'BOSLA Owner',
      } as any);
      expect(pingResult.ok).toBe(true);
      expect(dbRow).not.toBeNull();
      expect(dbRow.providerKey).toBe(ARABYBOT_OTP_PROVIDER_KEY);
      expect(dbRow.lastVerifyStatus).toBe('CONNECTED');

      // Failed testConnection on the env key itself stays INVALID_CREDENTIALS (no false CONNECTED)
      process.env.ARABYBOT_PUBLIC_KEY = 'ab_otp_env_bad_key';
      const failedPingResult = await settingsService.testConnectionForAdmin({
        id: 'admin_1',
        role: 'SUPER_ADMIN',
        fullName: 'BOSLA Owner',
      } as any);
      expect(failedPingResult.ok).toBe(false);
      const afterFailedEnvPing = await settingsService.resolveRuntimeConfig();
      expect(afterFailedEnvPing.connectionStatus).toBe('INVALID_CREDENTIALS');
      process.env.ARABYBOT_PUBLIC_KEY = 'ab_otp_env_live_key_999';

      // Heal broken DB key with a different invalid key saved previously
      dbRow = {
        id: 'cfg_1',
        providerKey: ARABYBOT_OTP_PROVIDER_KEY,
        isEnabled: true,
        publicConfig: { hmacEnabled: false, policies: { requireOnRegister: true } },
        encryptedSecrets: {
          apiPublicKeyEnc: encryptSecretAesGcm('ab_otp_stale_bad_key', 'dev_secret'),
          apiSecretKeyEnc: null,
        },
        lastVerifyStatus: 'INVALID_CREDENTIALS',
      };
      const healed = await settingsService.resolveRuntimeConfig();
      expect(healed.credentialSource).toBe('env');
      expect(healed.apiPublicKey).toBe('ab_otp_env_live_key_999');
      expect(healed.connectionStatus).toBe('CONNECTED');
    } finally {
      process.env = savedEnv;
    }
  });

  it('auto-verifies valid credentials in one step when enabling policies, and rejects bad keys', async () => {
    let dbRow: any = null;
    const prismaMock: any = {
      systemIntegrationConfig: {
        findUnique: vi.fn(async () => dbRow),
        upsert: vi.fn(async (args: any) => {
          dbRow = dbRow ? { ...dbRow, ...args.update } : { id: 'cfg_2', ...args.create };
          return dbRow;
        }),
      },
    };
    const auditMock: any = { log: vi.fn(async () => {}) };
    const providerMock: any = {
      ping: vi.fn(async (creds: any) => ({
        ok: creds.apiPublicKey === 'ab_otp_valid_single_step',
        httpStatus: creds.apiPublicKey === 'ab_otp_valid_single_step' ? 200 : 401,
        invalidCredentials: creds.apiPublicKey !== 'ab_otp_valid_single_step',
        messageAr:
          creds.apiPublicKey === 'ab_otp_valid_single_step'
            ? 'تم الاتصال بنجاح.'
            : 'مفتاح API غير صالح.',
        messageEn: 'mock',
        latencyMs: 10,
      })),
    };

    const settingsService = new ArabyBotSettingsService(prismaMock, auditMock, providerMock);
    const actor = { id: 'admin_1', role: 'SUPER_ADMIN', fullName: 'BOSLA Owner' } as any;

    await expect(
      settingsService.updateSettingsForAdmin(actor, {
        isEnabled: true,
        apiPublicKey: 'ab_otp_invalid_key',
        hmacEnabled: false,
        policies: { requireOnRegister: true },
      }),
    ).rejects.toThrow(BadRequestException);

    const saved = await settingsService.updateSettingsForAdmin(actor, {
      isEnabled: true,
      apiPublicKey: 'ab_otp_valid_single_step',
      hmacEnabled: false,
      policies: { requireOnRegister: true },
    });
    expect(saved.connectionStatus).toBe('CONNECTED');
    expect(saved.policies.requireOnRegister).toBe(true);
    expect(providerMock.ping).toHaveBeenCalledTimes(2);
  });

  it('auto-pings on save even before policies are enabled, supports unsaved candidate testConnection, and self-heals DISCONNECTED rows', async () => {
    const savedEnv = { ...process.env };
    try {
      delete process.env.ARABYBOT_PUBLIC_KEY;
      delete process.env.ARABYBOT_SECRET_KEY;

      let dbRow: any = null;
      const prismaMock: any = {
        systemIntegrationConfig: {
          findUnique: vi.fn(async () => dbRow),
          upsert: vi.fn(async (args: any) => {
            dbRow = dbRow
              ? { ...dbRow, ...args.update }
              : { id: 'cfg_3', ...args.create, createdAt: new Date(), updatedAt: new Date() };
            return dbRow;
          }),
        },
        otpProviderEventLog: {
          create: vi.fn(async () => ({})),
        },
        $transaction: vi.fn(async (fn: any) => fn(prismaMock)),
      };
      const auditMock: any = { log: vi.fn(async () => {}) };
      let transientOutage = false;
      const providerMock: any = {
        ping: vi.fn(async (creds: any) => {
          if (transientOutage) {
            return {
              ok: false,
              httpStatus: null,
              errorCode: 'provider_unavailable',
              networkDiagnostic: 'ENETUNREACH',
              invalidCredentials: false,
              messageAr: 'تعذر الاتصال بخدمة ArabyBot عبر الشبكة حاليًا. (ENETUNREACH)',
              messageEn: 'Network connection to ArabyBot service failed. (ENETUNREACH)',
              latencyMs: 15,
            };
          }
          if (creds.apiPublicKey === 'ab_otp_good_key') {
            return {
              ok: true,
              httpStatus: 200,
              messageAr: 'تم الاتصال بخدمة ArabyBot بنجاح.',
              messageEn: 'Connected to ArabyBot OTP service successfully.',
              latencyMs: 12,
              appSnapshot: {
                appName: 'bosla',
                brandName: 'أكاديمية بوصلة',
                defaultLang: 'ar',
                codeLength: 6,
                validitySeconds: 300,
                providerStatus: 'active',
              },
            };
          }
          return {
            ok: false,
            httpStatus: 401,
            invalidCredentials: true,
            errorCode: 'invalid_key',
            messageAr: 'مفتاح الربط غير صالح.',
            messageEn: 'Invalid key.',
            latencyMs: 10,
          };
        }),
      };

      const actor = { id: 'admin_1', role: 'SUPER_ADMIN', fullName: 'BOSLA Owner' } as any;
      const settingsService = new ArabyBotSettingsService(prismaMock, auditMock, providerMock);

      // 1. Save with all policies OFF -> automatically pings & connects immediately in 1 click
      const savedConnected = await settingsService.updateSettingsForAdmin(actor, {
        isEnabled: true,
        apiPublicKey: 'ab_otp_good_key',
        hmacEnabled: false,
        policies: { requireOnRegister: false },
      });
      expect(savedConnected.connectionStatus).toBe('CONNECTED');
      expect(savedConnected.providerSnapshot?.appName).toBe('bosla');

      // 2. Saving during transient network outage with policies OFF stores DISCONNECTED + diagnostic without blocking
      transientOutage = true;
      const savedDuringOutage = await settingsService.updateSettingsForAdmin(actor, {
        isEnabled: true,
        apiPublicKey: 'ab_otp_good_key',
        hmacEnabled: false,
        timeoutMs: 9000,
        policies: { requireOnRegister: false },
      });
      expect(savedDuringOutage.connectionStatus).toBe('DISCONNECTED');
      expect(savedDuringOutage.lastVerifyMessageAr).toContain('ENETUNREACH');

      // 3. Once network recovers, getPublicCapabilities() self-heals DISCONNECTED -> CONNECTED automatically
      transientOutage = false;
      (settingsService as any).autoVerifyLastAttemptAt.clear();
      const healedCaps = await settingsService.getPublicCapabilities();
      expect(healedCaps.enabled).toBe(true);
      const afterHeal = await settingsService.resolveRuntimeConfig();
      expect(afterHeal.connectionStatus).toBe('CONNECTED');

      // 4. Direct testConnectionForAdmin with unsaved candidate credentials works & persists
      const testedCandidate = await settingsService.testConnectionForAdmin(actor, undefined, {
        apiPublicKey: 'ab_otp_good_key',
        hmacEnabled: false,
        timeoutMs: 7000,
      });
      expect(testedCandidate.ok).toBe(true);
      expect(testedCandidate.connectionStatus).toBe('CONNECTED');

      // 5. Transient disconnects preserve the saved key unless the operator forces env
      dbRow = {
        ...dbRow,
        lastVerifyStatus: 'DISCONNECTED',
        encryptedSecrets: {
          apiPublicKeyEnc: encryptSecretAesGcm('ab_otp_old_disconnected_key', 'bosla-integrations-encryption-key-2026'),
          apiSecretKeyEnc: null,
        },
      };
      process.env.ARABYBOT_PUBLIC_KEY = 'ab_otp_good_key';
      process.env.ARABYBOT_FORCE_ENV = 'false';
      const saved = await settingsService.resolveRuntimeConfig();
      expect(saved.credentialSource).toBe('database');
      expect(saved.apiPublicKey).toBe('ab_otp_old_disconnected_key');
      process.env.ARABYBOT_FORCE_ENV = 'true';
      const overridden = await settingsService.resolveRuntimeConfig();
      expect(overridden.credentialSource).toBe('env');
      expect(overridden.apiPublicKey).toBe('ab_otp_good_key');
      expect(overridden.connectionStatus).toBe('CONNECTED');
    } finally {
      process.env = savedEnv;
    }
  });

  it('surfaces redacted underlying cause codes on network failures without exposing secrets', async () => {
    const netTransport: OtpHttpTransport = async () => {
      const inner: any = new Error(
        'connect ENETUNREACH 2606:4700:3034::ac43:9451:443 for key ab_otp_secret_leak_check',
      );
      inner.code = 'ENETUNREACH';
      const wrapper: any = new TypeError('fetch failed');
      wrapper.cause = inner;
      throw wrapper;
    };

    const service = new ArabyBotService(netTransport);
    const ping = await service.ping({
      apiPublicKey: 'ab_otp_secret_leak_check',
      hmacEnabled: false,
      timeoutMs: 5000,
    });

    expect(ping.ok).toBe(false);
    expect(ping.errorCode).toBe('provider_unavailable');
    expect(ping.networkDiagnostic).toBe('ENETUNREACH');
    expect(ping.messageAr).toContain('ENETUNREACH');
    expect(ping.messageEn).toContain('ENETUNREACH');
    expect(ping.messageAr).not.toContain('ab_otp_secret_leak_check');
    expect(ping.messageEn).not.toContain('ab_otp_secret_leak_check');
  });
});
