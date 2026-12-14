import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import * as dns from 'node:dns';
import * as https from 'node:https';
import { ARABYBOT_OTP_BASE_URL, ARABYBOT_OTP_PROVIDER_KEY } from '@bosla/shared';
import {
  ARABYBOT_HTTP_TRANSPORT,
  mapArabyBotErrorToBilingualMessage,
  type OtpHttpResponse,
  type OtpHttpTransport,
  type OtpProviderCredentials,
  type OtpProviderPingResult,
  type OtpProviderPort,
  type OtpProviderResendResult,
  type OtpProviderSendInput,
  type OtpProviderSendResult,
  type OtpProviderStatusResult,
  type OtpProviderVerifyResult,
} from './otp-provider.interface';

const ALLOWED_ARABYBOT_HOST = 'app.arabybot.com';
const ALLOWED_ARABYBOT_PREFIX = '/wa_otp_api/';

function assertSafeArabyBotUrl(fullUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(fullUrl);
  } catch {
    throw new Error('Invalid ArabyBot endpoint URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('ArabyBot integration requires strict HTTPS transport');
  }
  if (parsed.hostname.toLowerCase() !== ALLOWED_ARABYBOT_HOST) {
    throw new Error('Blocked unexpected outbound hostname for OTP provider (SSRF protection)');
  }
  if (!parsed.pathname.startsWith(ALLOWED_ARABYBOT_PREFIX)) {
    throw new Error('Invalid ArabyBot API path');
  }
  return parsed;
}

function parseProviderDate(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const trimmed = value.trim();
  // ArabyBot examples show both ISO timestamps and "YYYY-MM-DD HH:mm:ss" UTC strings
  const normalized =
    /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed;
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? undefined : dt;
}

function redactSecretsForLog(msg: string): string {
  return msg
    .replace(/ab_otp_[A-Za-z0-9_-]+/g, 'ab_otp_[REDACTED]')
    .replace(/sk_otp_[A-Za-z0-9_-]+/g, 'sk_otp_[REDACTED]')
    .replace(/sha256=[A-Fa-f0-9]+/g, 'sha256=[REDACTED]');
}

function ipv4FirstDnsLookup(
  hostname: string,
  options: dns.LookupAllOptions | dns.LookupOneOptions | number,
  callback: (...args: any[]) => void,
): void {
  const opts =
    typeof options === 'number'
      ? ({ family: options } as dns.LookupOneOptions)
      : options && typeof options === 'object'
        ? { ...options }
        : ({} as dns.LookupOneOptions);

  if ((opts as dns.LookupAllOptions).all) {
    dns.lookup(hostname, { ...(opts as dns.LookupAllOptions), all: true }, (err, addresses) => {
      if (!err && Array.isArray(addresses) && addresses.length > 0) {
        const sorted = [...addresses].sort((a, b) => a.family - b.family);
        callback(null, sorted);
        return;
      }
      dns.lookup(hostname, { family: 4, all: true }, (err4, addrs4) => {
        if (!err4 && Array.isArray(addrs4) && addrs4.length > 0) {
          callback(null, addrs4);
          return;
        }
        callback(err || err4 || new Error(`DNS lookup failed for ${hostname}`), []);
      });
    });
    return;
  }

  dns.lookup(hostname, { ...(opts as dns.LookupOneOptions), family: 4 }, (err4, addr4, fam4) => {
    if (!err4 && addr4) {
      callback(null, addr4, fam4);
      return;
    }
    dns.lookup(hostname, opts as dns.LookupOneOptions, callback);
  });
}

function extractNetworkErrorDiagnostics(err: unknown): {
  isTimeout: boolean;
  diagnosticCode?: string;
  logMessage: string;
} {
  const e = err as Record<string, any> | null | undefined;
  const cause = e?.cause as Record<string, any> | undefined;
  const nestedCodes: string[] = [];

  if (typeof e?.code === 'string' && e.code.trim()) {
    nestedCodes.push(e.code.trim());
  }
  if (typeof cause?.code === 'string' && cause.code.trim()) {
    nestedCodes.push(cause.code.trim());
  }
  const aggErrors = Array.isArray(e?.errors)
    ? e.errors
    : Array.isArray(cause?.errors)
      ? cause.errors
      : [];
  for (const item of aggErrors) {
    if (typeof item?.code === 'string' && item.code.trim()) {
      nestedCodes.push(item.code.trim());
    }
  }

  const uniqueCodes = Array.from(new Set(nestedCodes));
  const rawParts = [
    typeof e?.message === 'string' ? e.message : '',
    typeof cause?.message === 'string' ? cause.message : '',
    ...aggErrors.map((item: any) => (typeof item?.message === 'string' ? item.message : '')),
  ].filter(Boolean);

  const combinedMsg = redactSecretsForLog(rawParts.join(' | ') || 'Unknown error');
  const name = String(e?.name || '');
  const isTimeout =
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    uniqueCodes.some((c) => /TIMEOUT|ETIMEDOUT/i.test(c)) ||
    /timeout|aborted/i.test(combinedMsg);

  const diagnosticCode =
    uniqueCodes[0] || (isTimeout ? 'ETIMEDOUT' : undefined);
  const codePrefix = uniqueCodes.length > 0 ? `[${uniqueCodes.join(',')}] ` : '';

  return {
    isTimeout,
    diagnosticCode,
    logMessage: `${codePrefix}${combinedMsg}`,
  };
}

@Injectable()
export class ArabyBotService implements OtpProviderPort {
  readonly providerKey = ARABYBOT_OTP_PROVIDER_KEY;
  private readonly logger = new Logger(ArabyBotService.name);

  constructor(
    @Optional()
    @Inject(ARABYBOT_HTTP_TRANSPORT)
    private readonly customTransport?: OtpHttpTransport,
  ) {}

  /**
   * Computes ArabyBot HMAC-SHA256 `X-Signature` header (`sha256=<hex>`)
   * using the exact unparsed raw request body bytes (or "" on GET).
   */
  computeHmacSignature(rawBody: string, apiSecretKey: string): string {
    const digest = createHmac('sha256', apiSecretKey)
      .update(rawBody, 'utf8')
      .digest('hex');
    return `sha256=${digest}`;
  }

  private buildHeaders(params: {
    method: 'GET' | 'POST';
    rawBody: string;
    creds: OtpProviderCredentials;
  }): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Public-Key': params.creds.apiPublicKey,
    };

    if (params.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }

    if (params.creds.hmacEnabled) {
      const secret = (params.creds.apiSecretKey || '').trim();
      if (!secret) {
        throw new Error('HMAC_SECRET_MISSING');
      }
      headers['X-Signature'] = this.computeHmacSignature(params.rawBody, secret);
    }

    return headers;
  }

  private executeHttpsRequest(params: {
    url: URL;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
  }): Promise<OtpHttpResponse & { locationHeader?: string }> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const bodyStr = params.body;
      const requestHeaders: Record<string, string> = {
        ...params.headers,
        'User-Agent': 'BOSLA-Academy-API/1.0 (+https://bosla.academy)',
      };
      if (params.method === 'POST' && bodyStr !== undefined) {
        requestHeaders['Content-Length'] = String(Buffer.byteLength(bodyStr, 'utf8'));
      }

      const requestOptions: https.RequestOptions = {
        protocol: params.url.protocol,
        hostname: params.url.hostname,
        port: params.url.port || 443,
        path: `${params.url.pathname}${params.url.search}`,
        method: params.method,
        headers: requestHeaders,
        servername: params.url.hostname,
        lookup: ipv4FirstDnsLookup as unknown as https.RequestOptions['lookup'],
        timeout: params.timeoutMs,
      };
      const req = https.request(requestOptions, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer | string) => {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
          });
          res.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(err);
          });
          res.on('end', () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            const rawLocation = Array.isArray(res.headers.location)
              ? res.headers.location[0]
              : res.headers.location;
            resolve({
              status: res.statusCode ?? 0,
              bodyText: Buffer.concat(chunks).toString('utf8'),
              locationHeader: typeof rawLocation === 'string' ? rawLocation : undefined,
            });
          });
        },
      );

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const err = new Error(`ArabyBot HTTPS request timed out after ${params.timeoutMs}ms`);
        err.name = 'TimeoutError';
        req.destroy(err);
        reject(err);
      }, params.timeoutMs);

      req.on('timeout', () => {
        const err = new Error(`ArabyBot socket timeout after ${params.timeoutMs}ms`);
        err.name = 'TimeoutError';
        req.destroy(err);
      });

      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      if (params.method === 'POST' && bodyStr !== undefined) {
        req.write(bodyStr, 'utf8');
      }
      req.end();
    });
  }

  /**
   * Executes a single non-retried HTTPS call against ArabyBot's official endpoint.
   * Never automatically retries POST requests to guarantee zero duplicate billed OTPs.
   */
  private async executeRequest(params: {
    path: string;
    method: 'GET' | 'POST';
    payload?: Record<string, unknown>;
    creds: OtpProviderCredentials;
  }): Promise<{
    httpStatus: number | null;
    json: Record<string, any> | null;
    networkErrorCode?: 'provider_timeout' | 'provider_unavailable' | 'hmac_secret_missing';
    networkDiagnostic?: string;
    latencyMs: number;
  }> {
    const startedAt = Date.now();
    const cleanPath = params.path.startsWith('/') ? params.path : `/${params.path}`;
    const fullUrl = `${ARABYBOT_OTP_BASE_URL}${cleanPath}`;
    const parsedUrl = assertSafeArabyBotUrl(fullUrl);
    const rawBody = params.method === 'POST' ? JSON.stringify(params.payload ?? {}) : '';

    let headers: Record<string, string>;
    try {
      headers = this.buildHeaders({
        method: params.method,
        rawBody,
        creds: params.creds,
      });
    } catch (err: any) {
      if (err?.message === 'HMAC_SECRET_MISSING') {
        return {
          httpStatus: null,
          json: null,
          networkErrorCode: 'hmac_secret_missing',
          latencyMs: Date.now() - startedAt,
        };
      }
      throw err;
    }

    try {
      let response: OtpHttpResponse;
      if (this.customTransport) {
        response = await this.customTransport({
          url: parsedUrl.toString(),
          method: params.method,
          headers,
          body: params.method === 'POST' ? rawBody : undefined,
          timeoutMs: params.creds.timeoutMs,
        });
      } else {
        const directRes = await this.executeHttpsRequest({
          url: parsedUrl,
          method: params.method,
          headers,
          body: params.method === 'POST' ? rawBody : undefined,
          timeoutMs: params.creds.timeoutMs,
        });

        // Follow at most 1 strictly verified same-origin HTTPS GET redirect if any CDN/proxy redirects
        if (
          params.method === 'GET' &&
          directRes.status >= 300 &&
          directRes.status < 400 &&
          directRes.locationHeader
        ) {
          const redirectedUrl = assertSafeArabyBotUrl(
            new URL(directRes.locationHeader, parsedUrl).toString(),
          );
          const remainingMs = Math.max(1500, params.creds.timeoutMs - (Date.now() - startedAt));
          response = await this.executeHttpsRequest({
            url: redirectedUrl,
            method: 'GET',
            headers,
            timeoutMs: remainingMs,
          });
        } else if (directRes.status >= 300 && directRes.status < 400) {
          throw new Error(`Unexpected redirect HTTP ${directRes.status} from OTP provider`);
        } else {
          response = directRes;
        }
      }

      let parsedJson: Record<string, any> | null = null;
      if (response.bodyText && response.bodyText.trim()) {
        try {
          parsedJson = JSON.parse(response.bodyText);
        } catch {
          parsedJson = null;
        }
      }

      return {
        httpStatus: response.status,
        json: parsedJson,
        latencyMs: Date.now() - startedAt,
      };
    } catch (err: unknown) {
      const diag = extractNetworkErrorDiagnostics(err);
      this.logger.warn(
        `ArabyBot ${params.method} ${cleanPath} failed (${diag.isTimeout ? 'timeout' : 'network'}): ${diag.logMessage}`,
      );
      return {
        httpStatus: null,
        json: null,
        networkErrorCode: diag.isTimeout ? 'provider_timeout' : 'provider_unavailable',
        networkDiagnostic: diag.diagnosticCode,
        latencyMs: Date.now() - startedAt,
      };
    }
  }

  async ping(creds: OtpProviderCredentials): Promise<OtpProviderPingResult> {
    const res = await this.executeRequest({
      path: '/ping',
      method: 'GET',
      creds,
    });

    if (res.networkErrorCode === 'hmac_secret_missing') {
      return {
        ok: false,
        httpStatus: null,
        errorCode: 'missing_signature',
        invalidCredentials: true,
        messageAr: 'توقيع HMAC-SHA256 مفعّل، يرجى إدخال المفتاح السري (API Secret Key).',
        messageEn: 'HMAC-SHA256 signing is enabled, but the API Secret Key is missing.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.networkErrorCode) {
      const mapped = mapArabyBotErrorToBilingualMessage(res.networkErrorCode);
      const diagSuffix = res.networkDiagnostic ? ` (${res.networkDiagnostic})` : '';
      return {
        ok: false,
        httpStatus: null,
        errorCode: res.networkErrorCode,
        networkDiagnostic: res.networkDiagnostic,
        invalidCredentials: false,
        messageAr: `${mapped.messageAr}${diagSuffix}`,
        messageEn: `${mapped.messageEn}${diagSuffix}`,
        latencyMs: res.latencyMs,
      };
    }

    const body = res.json;
    const providerStatus =
      typeof body?.status === 'string' ? body.status.trim().toLowerCase() : null;
    if (
      providerStatus &&
      ['paused', 'inactive', 'disabled', 'suspended'].includes(providerStatus)
    ) {
      return {
        ok: false,
        httpStatus: res.httpStatus,
        errorCode: 'invalid_key',
        invalidCredentials: true,
        messageAr: 'تطبيق ArabyBot متوقف أو موقوف حاليًا. فعّل المفتاح من لوحة ArabyBot.',
        messageEn: 'The ArabyBot OTP application is currently paused or inactive.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.httpStatus && res.httpStatus >= 200 && res.httpStatus < 300 && body?.success === true) {
      return {
        ok: true,
        httpStatus: res.httpStatus,
        messageAr: 'تم الاتصال بخدمة ArabyBot بنجاح.',
        messageEn: 'Connected to ArabyBot OTP service successfully.',
        latencyMs: res.latencyMs,
        appSnapshot: {
          appName: typeof body.app_name === 'string' ? body.app_name : null,
          brandName: typeof body.brand_name === 'string' ? body.brand_name : null,
          defaultLang: typeof body.default_lang === 'string' ? body.default_lang : null,
          codeLength:
            typeof body.code_length === 'number' && Number.isFinite(body.code_length)
              ? body.code_length
              : null,
          validitySeconds:
            typeof body.validity_seconds === 'number' && Number.isFinite(body.validity_seconds)
              ? body.validity_seconds
              : typeof body.expiry_seconds === 'number' && Number.isFinite(body.expiry_seconds)
                ? body.expiry_seconds
                : null,
          providerStatus: typeof body.status === 'string' ? body.status : null,
        },
      };
    }

    const errorCode = this.resolveProviderErrorCode(body, res.httpStatus);
    const mapped = mapArabyBotErrorToBilingualMessage(errorCode, res.httpStatus);
    return {
      ok: false,
      httpStatus: res.httpStatus,
      errorCode,
      invalidCredentials: mapped.invalidCredentials,
      messageAr: mapped.messageAr,
      messageEn: mapped.messageEn,
      latencyMs: res.latencyMs,
    };
  }

  private resolveProviderErrorCode(
    body: Record<string, any> | null,
    httpStatus: number | null,
    options?: { treatFailureAsInvalidCode?: boolean },
  ): string | undefined {
    const rawCode =
      typeof body?.error_code === 'string' && body.error_code.trim()
        ? body.error_code.trim()
        : undefined;
    if (rawCode) return rawCode;

    if (httpStatus === 402) return 'quota_exceeded';
    if (httpStatus === 410) return 'expired';
    if (httpStatus === 422) return 'invalid_phone';
    if (httpStatus === 429) {
      return options?.treatFailureAsInvalidCode ? 'too_many_attempts' : 'rate_limit_phone';
    }
    if (options?.treatFailureAsInvalidCode && (body?.success === false || httpStatus === 401)) {
      const msg = typeof body?.message === 'string' ? body.message : '';
      if (!/(?:api[_ ]?key|public[_ ]?key|signature|suspended|paused)/i.test(msg)) {
        return 'invalid_code';
      }
    }
    return undefined;
  }

  async sendOtp(
    creds: OtpProviderCredentials,
    input: OtpProviderSendInput,
  ): Promise<OtpProviderSendResult> {
    const payload: Record<string, unknown> = {
      // Keep E.164 in BOSLA; the provider accepts the international digits.
      phone: input.phone.trim().replace(/^(?:\+|00)/, ''),
      lang: input.lang,
      length: input.length,
      expiry_seconds: input.expirySeconds,
    };
    if (input.metadata && Object.keys(input.metadata).length > 0) {
      payload.metadata = input.metadata;
    }

    const res = await this.executeRequest({
      path: '/send',
      method: 'POST',
      payload,
      creds,
    });

    if (res.networkErrorCode === 'hmac_secret_missing') {
      return {
        ok: false,
        httpStatus: null,
        errorCode: 'missing_signature',
        messageAr: 'توقيع الطلب مفعّل لكن المفتاح السري غير مضبوط.',
        messageEn: 'HMAC request signing is enabled without a secret key.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.networkErrorCode) {
      const mapped = mapArabyBotErrorToBilingualMessage(res.networkErrorCode);
      return {
        ok: false,
        httpStatus: null,
        errorCode: res.networkErrorCode,
        messageAr: mapped.messageAr,
        messageEn: mapped.messageEn,
        latencyMs: res.latencyMs,
      };
    }

    const body = res.json;
    if (
      res.httpStatus &&
      res.httpStatus >= 200 &&
      res.httpStatus < 300 &&
      body?.success !== false &&
      !body?.error_code &&
      typeof body?.request_id === 'string' &&
      body.request_id.trim().length > 0
    ) {
      const expiresIn =
        typeof body.expires_in === 'number' && Number.isFinite(body.expires_in)
          ? body.expires_in
          : input.expirySeconds;
      const expiresAt =
        parseProviderDate(body.expires_at) ?? new Date(Date.now() + expiresIn * 1000);
      return {
        ok: true,
        httpStatus: res.httpStatus,
        requestId: body.request_id.trim(),
        expiresInSeconds: expiresIn,
        expiresAt,
        messageAr: 'تم إرسال رمز التحقق عبر واتساب بنجاح.',
        messageEn: 'WhatsApp verification code sent successfully.',
        latencyMs: res.latencyMs,
      };
    }

    const errorCode = this.resolveProviderErrorCode(body, res.httpStatus);
    const retryAfter =
      typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after)
        ? body.retry_after
        : undefined;
    const mapped = mapArabyBotErrorToBilingualMessage(errorCode, res.httpStatus, retryAfter);
    return {
      ok: false,
      httpStatus: res.httpStatus,
      errorCode,
      retryAfterSeconds: retryAfter,
      messageAr: mapped.messageAr,
      messageEn: mapped.messageEn,
      latencyMs: res.latencyMs,
      rawErrorSnapshot: body ? { error_code: errorCode, retry_after: retryAfter } : undefined,
    };
  }

  async verifyOtp(
    creds: OtpProviderCredentials,
    input: { requestId: string; code: string },
  ): Promise<OtpProviderVerifyResult> {
    const res = await this.executeRequest({
      path: '/verify',
      method: 'POST',
      payload: {
        request_id: input.requestId,
        code: input.code,
      },
      creds,
    });

    if (res.networkErrorCode === 'hmac_secret_missing') {
      return {
        ok: false,
        httpStatus: null,
        errorCode: 'missing_signature',
        messageAr: 'توقيع الطلب مفعّل لكن المفتاح السري غير مضبوط.',
        messageEn: 'HMAC request signing is enabled without a secret key.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.networkErrorCode) {
      const mapped = mapArabyBotErrorToBilingualMessage(res.networkErrorCode);
      return {
        ok: false,
        httpStatus: null,
        errorCode: res.networkErrorCode,
        messageAr: mapped.messageAr,
        messageEn: mapped.messageEn,
        latencyMs: res.latencyMs,
      };
    }

    const body = res.json;
    if (res.httpStatus && res.httpStatus >= 200 && res.httpStatus < 300 && body?.success === true) {
      return {
        ok: true,
        httpStatus: res.httpStatus,
        requestId: typeof body.request_id === 'string' ? body.request_id : input.requestId,
        phone: typeof body.phone === 'string' ? body.phone : undefined,
        verifiedAt: parseProviderDate(body.verified_at) ?? new Date(),
        messageAr: 'تم التحقق من الرمز بنجاح.',
        messageEn: 'Verification code confirmed successfully.',
        latencyMs: res.latencyMs,
      };
    }

    const errorCode = this.resolveProviderErrorCode(body, res.httpStatus, {
      treatFailureAsInvalidCode: true,
    });
    const retryAfter =
      typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after)
        ? body.retry_after
        : undefined;
    const attemptsRemaining =
      typeof body?.attempts_remaining === 'number' && Number.isFinite(body.attempts_remaining)
        ? body.attempts_remaining
        : undefined;
    const mapped = mapArabyBotErrorToBilingualMessage(
      errorCode,
      res.httpStatus,
      retryAfter,
      attemptsRemaining,
    );

    return {
      ok: false,
      httpStatus: res.httpStatus,
      errorCode,
      retryAfterSeconds: retryAfter,
      attemptsRemaining,
      messageAr: mapped.messageAr,
      messageEn: mapped.messageEn,
      latencyMs: res.latencyMs,
    };
  }

  async resendOtp(
    creds: OtpProviderCredentials,
    input: { requestId: string },
  ): Promise<OtpProviderResendResult> {
    const res = await this.executeRequest({
      path: '/resend',
      method: 'POST',
      payload: {
        request_id: input.requestId,
      },
      creds,
    });

    if (res.networkErrorCode === 'hmac_secret_missing') {
      return {
        ok: false,
        httpStatus: null,
        errorCode: 'missing_signature',
        messageAr: 'توقيع الطلب مفعّل لكن المفتاح السري غير مضبوط.',
        messageEn: 'HMAC request signing is enabled without a secret key.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.networkErrorCode) {
      const mapped = mapArabyBotErrorToBilingualMessage(res.networkErrorCode);
      return {
        ok: false,
        httpStatus: null,
        errorCode: res.networkErrorCode,
        messageAr: mapped.messageAr,
        messageEn: mapped.messageEn,
        latencyMs: res.latencyMs,
      };
    }

    const body = res.json;
    const hasRequestId =
      typeof body?.request_id === 'string' && body.request_id.trim().length > 0;
    if (
      res.httpStatus &&
      res.httpStatus >= 200 &&
      res.httpStatus < 300 &&
      body?.success !== false &&
      !body?.error_code &&
      (body?.success === true || hasRequestId)
    ) {
      const expiresIn =
        typeof body.expires_in === 'number' && Number.isFinite(body.expires_in)
          ? body.expires_in
          : 300;
      const expiresAt =
        parseProviderDate(body.expires_at) ?? new Date(Date.now() + expiresIn * 1000);
      return {
        ok: true,
        httpStatus: res.httpStatus,
        requestId: hasRequestId ? body.request_id.trim() : input.requestId,
        expiresInSeconds: expiresIn,
        expiresAt,
        messageAr: 'تمت إعادة إرسال رمز التحقق عبر واتساب.',
        messageEn: 'Verification code resent via WhatsApp.',
        latencyMs: res.latencyMs,
      };
    }

    const errorCode = this.resolveProviderErrorCode(body, res.httpStatus);
    const retryAfter =
      typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after)
        ? body.retry_after
        : undefined;
    const mapped = mapArabyBotErrorToBilingualMessage(errorCode, res.httpStatus, retryAfter);
    return {
      ok: false,
      httpStatus: res.httpStatus,
      errorCode,
      retryAfterSeconds: retryAfter,
      messageAr: mapped.messageAr,
      messageEn: mapped.messageEn,
      latencyMs: res.latencyMs,
    };
  }

  async getStatus(
    creds: OtpProviderCredentials,
    requestId: string,
  ): Promise<OtpProviderStatusResult> {
    const cleanId = encodeURIComponent(requestId.trim());
    const res = await this.executeRequest({
      path: `/status/${cleanId}`,
      method: 'GET',
      creds,
    });

    if (res.networkErrorCode === 'hmac_secret_missing') {
      return {
        ok: false,
        httpStatus: null,
        errorCode: 'missing_signature',
        messageAr: 'توقيع الطلب مفعّل لكن المفتاح السري غير مضبوط.',
        messageEn: 'HMAC request signing is enabled without a secret key.',
        latencyMs: res.latencyMs,
      };
    }

    if (res.networkErrorCode) {
      const mapped = mapArabyBotErrorToBilingualMessage(res.networkErrorCode);
      return {
        ok: false,
        httpStatus: null,
        errorCode: res.networkErrorCode,
        messageAr: mapped.messageAr,
        messageEn: mapped.messageEn,
        latencyMs: res.latencyMs,
      };
    }

    const body = res.json;
    const hasStatusPayload =
      typeof body?.status === 'string' || typeof body?.request_id === 'string';
    if (
      res.httpStatus &&
      res.httpStatus >= 200 &&
      res.httpStatus < 300 &&
      body?.success !== false &&
      !body?.error_code &&
      (body?.success === true || hasStatusPayload)
    ) {
      return {
        ok: true,
        httpStatus: res.httpStatus,
        requestId: typeof body.request_id === 'string' ? body.request_id : requestId,
        status: typeof body.status === 'string' ? body.status : undefined,
        attempts:
          typeof body.attempts === 'number' && Number.isFinite(body.attempts)
            ? body.attempts
            : undefined,
        expiresAt: parseProviderDate(body.expires_at) ?? null,
        verifiedAt: parseProviderDate(body.verified_at) ?? null,
        messageAr: 'تم تحديث حالة الطلب من مزود التحقق.',
        messageEn: 'OTP request status retrieved from provider.',
        latencyMs: res.latencyMs,
      };
    }

    const errorCode = typeof body?.error_code === 'string' ? body.error_code : undefined;
    const mapped = mapArabyBotErrorToBilingualMessage(errorCode, res.httpStatus);
    return {
      ok: false,
      httpStatus: res.httpStatus,
      errorCode,
      messageAr: mapped.messageAr,
      messageEn: mapped.messageEn,
      latencyMs: res.latencyMs,
    };
  }
}
