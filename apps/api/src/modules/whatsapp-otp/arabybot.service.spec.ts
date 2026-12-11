import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  ARABYBOT_OTP_BASE_URL,
  arabyBotSettingsUpdateSchema,
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  isMaskedSecretPlaceholder,
  maskPhoneE164,
  maskSecretValue,
  normalizePhoneToE164,
} from '@bosla/shared';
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
});
