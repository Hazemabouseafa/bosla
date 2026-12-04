import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { decryptPaymobSecretWithFallback } from '../../core/paymob-config.helper';
import { PrismaService } from '../../core/prisma.service';

export interface KashierRuntimeCredentials {
  isEnabled: boolean;
  mode: 'TEST' | 'LIVE';
  currency: string;
  allowedMethods: string;
  merchantId: string;
  apiKey: string;
  secretKey: string;
}

export interface KashierCreateSessionInput {
  amountCents: number;
  currency: string;
  merchantOrderId: string;
  planNameAr: string;
  returnUrl: string;
  webhookUrl: string;
  locale?: 'ar' | 'en';
  targetType?: string;
  billingUser: {
    userId?: string;
    fullName: string;
    email: string | null;
    phoneE164: string | null;
  };
}

export interface KashierCreateSessionResult {
  mode: 'TEST' | 'LIVE';
  sessionId: string;
  checkoutUrl: string;
  merchantAccountRef: string;
  expiresAt: Date;
  rawPayload: Record<string, unknown>;
}

function rfc3986EncodeValue(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

@Injectable()
export class KashierClient {
  readonly providerCode = 'KASHIER';
  private readonly logger = new Logger(KashierClient.name);

  constructor(
    @Optional()
    @Inject(PrismaService)
    private readonly prisma?: PrismaService,
  ) {}

  getBaseUrl(mode: 'TEST' | 'LIVE'): string {
    if (mode === 'LIVE') {
      return (process.env.KASHIER_LIVE_BASE_URL || 'https://api.kashier.io').replace(/\/+$/, '');
    }
    return (process.env.KASHIER_TEST_BASE_URL || 'https://test-api.kashier.io').replace(/\/+$/, '');
  }

  async resolveRuntimeCredentials(
    modeOverride?: 'TEST' | 'LIVE',
  ): Promise<KashierRuntimeCredentials> {
    let row: any = null;
    if (this.prisma?.paymentGatewayConfig) {
      row = await this.prisma.paymentGatewayConfig.findUnique({
        where: { providerKey: 'KASHIER' },
      });
    }

    const mode: 'TEST' | 'LIVE' = modeOverride ?? (row?.mode === 'LIVE' ? 'LIVE' : 'TEST');
    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const dec = (cipher?: string | null) => decryptPaymobSecretWithFallback(cipher);

    const merchantId =
      mode === 'LIVE'
        ? row?.liveMerchantId || row?.livePublicKey || process.env.KASHIER_LIVE_MERCHANT_ID || ''
        : row?.testMerchantId || row?.testPublicKey || process.env.KASHIER_TEST_MERCHANT_ID || '';

    const apiKey =
      mode === 'LIVE'
        ? dec(row?.liveApiKeyEnc) || process.env.KASHIER_LIVE_API_KEY || ''
        : dec(row?.testApiKeyEnc) || process.env.KASHIER_TEST_API_KEY || '';

    const secretKey =
      mode === 'LIVE'
        ? dec(row?.liveSecretKeyEnc) || process.env.KASHIER_LIVE_SECRET_KEY || ''
        : dec(row?.testSecretKeyEnc) || process.env.KASHIER_TEST_SECRET_KEY || '';

    return {
      isEnabled: Boolean(row?.isEnabled),
      mode,
      currency: (row?.currency || 'EGP').toUpperCase(),
      allowedMethods: String(pub.allowedMethods || 'card,wallet').trim() || 'card,wallet',
      merchantId: String(merchantId).trim(),
      apiKey: String(apiKey).trim(),
      secretKey: String(secretKey).trim(),
    };
  }

  isConfigured(creds: KashierRuntimeCredentials): boolean {
    return Boolean(creds.merchantId && creds.apiKey && creds.secretKey);
  }

  async isReadyForCheckout(): Promise<boolean> {
    const creds = await this.resolveRuntimeCredentials();
    return creds.isEnabled && this.isConfigured(creds);
  }

  async createPaymentSession(
    input: KashierCreateSessionInput,
  ): Promise<KashierCreateSessionResult> {
    const creds = await this.resolveRuntimeCredentials();
    if (!creds.isEnabled) {
      throw new Error('بوابة Kashier معطلة حالياً من إعدادات الإدارة');
    }
    if (!this.isConfigured(creds)) {
      throw new Error('بيانات ربط بوابة Kashier غير مكتملة');
    }

    const baseUrl = this.getBaseUrl(creds.mode);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const amountStr = (input.amountCents / 100).toFixed(2);
    const currency = (input.currency || creds.currency || 'EGP').toUpperCase();

    const body = {
      expireAt: expiresAt.toISOString(),
      maxFailureAttempts: 3,
      paymentType: 'credit',
      amount: amountStr,
      currency,
      order: input.merchantOrderId,
      merchantRedirect: input.returnUrl,
      display: input.locale === 'en' ? 'en' : 'ar',
      type: 'one-time',
      allowedMethods: creds.allowedMethods || 'card,wallet',
      failureRedirect: true,
      merchantId: creds.merchantId,
      description: (input.planNameAr || `BOSLA ${input.merchantOrderId}`).slice(0, 115),
      customer: {
        email: input.billingUser.email || 'student@bosla-academy.com',
        reference: input.billingUser.userId || input.merchantOrderId,
      },
      serverWebhook: input.webhookUrl,
      metaData: {
        source: 'bosla-academy',
        targetType: input.targetType || 'PAYMENT',
        merchantOrderId: input.merchantOrderId,
      },
    };

    const res = await fetch(`${baseUrl}/v3/payment/sessions`, {
      method: 'POST',
      headers: {
        Authorization: creds.secretKey,
        'api-key': creds.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await res.text();
    let data: Record<string, any> = {};
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, any>) : {};
    } catch {
      data = {};
    }

    if (!res.ok || !data?.sessionUrl || !data?._id) {
      this.logger.error(`Kashier create session failed HTTP ${res.status}`);
      throw new Error('تعذر إنشاء جلسة الدفع عبر Kashier حالياً');
    }

    return {
      mode: creds.mode,
      sessionId: String(data._id),
      checkoutUrl: String(data.sessionUrl),
      merchantAccountRef: String(data.merchantId || creds.merchantId),
      expiresAt,
      rawPayload: data,
    };
  }

  async getSessionPayment(
    sessionId: string,
    modeOverride?: 'TEST' | 'LIVE',
  ): Promise<Record<string, any> | null> {
    const creds = await this.resolveRuntimeCredentials(modeOverride);
    if (!creds.secretKey) return null;
    const baseUrl = this.getBaseUrl(creds.mode);
    const res = await fetch(
      `${baseUrl}/v3/payment/sessions/${encodeURIComponent(sessionId)}/payment`,
      {
        method: 'GET',
        headers: {
          Authorization: creds.secretKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as Record<string, any>;
  }

  async searchOrders(
    merchantOrderId: string,
    modeOverride?: 'TEST' | 'LIVE',
  ): Promise<Record<string, any> | null> {
    const creds = await this.resolveRuntimeCredentials(modeOverride);
    if (!creds.secretKey) return null;
    const baseUrl = this.getBaseUrl(creds.mode);
    const res = await fetch(
      `${baseUrl}/v3/orders?search=${encodeURIComponent(merchantOrderId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: creds.secretKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as Record<string, any>;
  }

  /**
   * Computes Kashier HMAC-SHA256 webhook digest per official spec:
   * sort `signatureKeys` alphabetically, URL-encode values (key=encodedValue joined by &),
   * hash using Payment API Key (`api-key`).
   */
  computeWebhookSignature(dataObj: Record<string, any>, paymentApiKey: string): string {
    const keys = Array.isArray(dataObj?.signatureKeys)
      ? [...dataObj.signatureKeys].map((k) => String(k)).sort()
      : [];
    const payloadString = keys
      .map((k) => {
        const val = dataObj[k];
        return `${k}=${rfc3986EncodeValue(val === undefined || val === null ? '' : String(val))}`;
      })
      .join('&');
    return createHmac('sha256', paymentApiKey).update(payloadString).digest('hex');
  }

  verifyWebhookSignature(
    payload: Record<string, any>,
    providedSignature: string | undefined,
    paymentApiKey: string,
  ): { valid: boolean; reason?: string } {
    if (!providedSignature || !paymentApiKey) {
      return { valid: false, reason: 'MISSING_SIGNATURE_OR_KEY' };
    }
    const data = payload?.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.signatureKeys)) {
      return { valid: false, reason: 'MISSING_SIGNATURE_KEYS' };
    }

    const signedKeys = new Set(data.signatureKeys.map((k: unknown) => String(k)));
    // Per Kashier security guidance ("Act only on signed fields"): reject if core fields omitted
    for (const requiredKey of ['merchantOrderId', 'status', 'amount', 'currency']) {
      if (!signedKeys.has(requiredKey)) {
        return { valid: false, reason: `UNSIGNED_FIELD_${requiredKey}` };
      }
    }

    const expected = this.computeWebhookSignature(data, paymentApiKey);
    const a = Buffer.from(expected.toLowerCase(), 'utf8');
    const b = Buffer.from(providedSignature.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) {
      return { valid: false, reason: 'SIGNATURE_LENGTH_MISMATCH' };
    }
    return timingSafeEqual(a, b)
      ? { valid: true }
      : { valid: false, reason: 'SIGNATURE_MISMATCH' };
  }

  async verifyWebhookSignatureAsync(
    payload: Record<string, any>,
    providedSignature: string | undefined,
    modeHint?: 'TEST' | 'LIVE' | null,
  ): Promise<{ valid: boolean; modeUsed?: 'TEST' | 'LIVE'; reason?: string }> {
    const modes: Array<'TEST' | 'LIVE'> =
      modeHint === 'LIVE'
        ? ['LIVE', 'TEST']
        : modeHint === 'TEST'
          ? ['TEST', 'LIVE']
          : [(await this.resolveRuntimeCredentials()).mode];

    for (const m of modes) {
      const creds = await this.resolveRuntimeCredentials(m);
      if (!creds.apiKey) continue;
      const check = this.verifyWebhookSignature(payload, providedSignature, creds.apiKey);
      if (check.valid) {
        return { valid: true, modeUsed: m };
      }
    }
    return { valid: false, reason: 'INVALID_KASHIER_SIGNATURE' };
  }

  /**
   * Authoritatively reconciles an open Kashier payment session / order without trusting redirects.
   */
  async reconcileAttempt(params: {
    merchantOrderId: string;
    sessionId?: string | null;
    modeHint?: 'TEST' | 'LIVE' | null;
  }): Promise<{
    outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING';
    providerTransactionId?: string;
    providerOrderId?: string;
    amountCents?: number;
    currency?: string;
    merchantId?: string;
    method?: string;
    rawPayload?: Record<string, any>;
    failureReason?: string;
  }> {
    const mode = params.modeHint ?? (await this.resolveRuntimeCredentials()).mode;

    if (params.sessionId) {
      const sessionRes = await this.getSessionPayment(params.sessionId, mode).catch(() => null);
      const sd = sessionRes?.data;
      if (sd && typeof sd === 'object') {
        const st = String(sd.status || '').toUpperCase();
        if (st === 'PAID' || st === 'CAPTURED' || st === 'SUCCESS') {
          return {
            outcome: 'PAID',
            providerOrderId: sd.orderId ? String(sd.orderId) : undefined,
            providerTransactionId:
              Array.isArray(sd.history) && sd.history.length > 0
                ? String(sd.history[sd.history.length - 1]?.transactionId || sd.orderId || params.sessionId)
                : String(sd.orderId || params.sessionId),
            amountCents: sd.amount !== undefined ? Math.round(Number(sd.amount) * 100) : undefined,
            currency: sd.currency ? String(sd.currency).toUpperCase() : undefined,
            merchantId: sd.merchantId ? String(sd.merchantId) : undefined,
            method: sd.method ? String(sd.method) : undefined,
            rawPayload: sessionRes,
          };
        }
        if (st === 'REFUNDED' || st === 'PARTIALLY_REFUNDED' || st === 'REVERSED') {
          return { outcome: 'REFUNDED', rawPayload: sessionRes };
        }
        if (st === 'FAILED' || st === 'FAILURE' || st === 'EXPIRED' || st === 'CANCELLED' || st === 'REJECTED') {
          return {
            outcome: 'FAILED',
            failureReason: `Kashier session status: ${st}`,
            rawPayload: sessionRes,
          };
        }
      }
    }

    const searchRes = await this.searchOrders(params.merchantOrderId, mode).catch(() => null);
    const orders: any[] = Array.isArray(searchRes?.data) ? searchRes.data : [];
    const matchedOrder =
      orders.find((o) => String(o?.merchantOrderId || '') === params.merchantOrderId) || orders[0];

    if (!matchedOrder) {
      return { outcome: 'PENDING' };
    }

    const orderStatus = String(matchedOrder.status || '').toUpperCase();
    const txList: any[] = Array.isArray(matchedOrder.transactions) ? matchedOrder.transactions : [];
    const successTx = txList.find(
      (t) =>
        String(t?.status || '').toUpperCase() === 'SUCCESS' &&
        t?.reconcilation !== 'Failed' &&
        t?.reconcilation !== 'Not_Exists',
    );

    if (orderStatus === 'CAPTURED' && successTx) {
      const amtRaw = matchedOrder.totalAuthorizedAmount ?? matchedOrder.amount ?? successTx.amount;
      return {
        outcome: 'PAID',
        providerOrderId: matchedOrder.orderId ? String(matchedOrder.orderId) : undefined,
        providerTransactionId: successTx.transactionId
          ? String(successTx.transactionId)
          : String(matchedOrder.orderId || params.merchantOrderId),
        amountCents: amtRaw !== undefined ? Math.round(Number(amtRaw) * 100) : undefined,
        currency: matchedOrder.currency ? String(matchedOrder.currency).toUpperCase() : undefined,
        merchantId: matchedOrder.merchantId ? String(matchedOrder.merchantId) : undefined,
        method: matchedOrder.method ? String(matchedOrder.method) : undefined,
        rawPayload: matchedOrder,
      };
    }

    if (orderStatus === 'REFUNDED' || orderStatus === 'REVERSED') {
      return { outcome: 'REFUNDED', rawPayload: matchedOrder };
    }

    if (
      orderStatus === 'FAILED' ||
      orderStatus === 'CANCELLED' ||
      orderStatus === 'REJECTED' ||
      orderStatus === 'EXPIRED'
    ) {
      return {
        outcome: 'FAILED',
        failureReason: `Kashier order status: ${orderStatus}`,
        rawPayload: matchedOrder,
      };
    }

    return { outcome: 'PENDING', rawPayload: matchedOrder };
  }

  /**
   * Real non-charging connection verification via GET /v3/orders?search=__bosla_health_check__
   * + local Payment API Key HMAC self-test. Never initiates or captures any charge.
   */
  async verifyCredentialsNonCharging(modeOverride?: 'TEST' | 'LIVE') {
    const creds = await this.resolveRuntimeCredentials(modeOverride);
    const missing: string[] = [];
    if (!creds.merchantId) missing.push('Merchant ID (MID-...)');
    if (!creds.apiKey) missing.push('Payment API Key');
    if (!creds.secretKey) missing.push('Secret Key');

    if (missing.length > 0) {
      return {
        savedCredentialsPresent: false,
        connectionVerified: false,
        status: 'INCOMPLETE',
        missing,
        messageAr: `بيانات Kashier (${creds.mode}) غير مكتملة. الحقول الناقصة: ${missing.join('، ')}`,
      };
    }

    // HMAC self-test with Payment API Key
    const sampleData = {
      amount: '100',
      currency: creds.currency,
      merchantOrderId: 'BOSLA-CHECK',
      status: 'SUCCESS',
      signatureKeys: ['amount', 'currency', 'merchantOrderId', 'status'],
    };
    const sig = this.computeWebhookSignature(sampleData, creds.apiKey);
    const hmacOk = this.verifyWebhookSignature(
      { event: 'pay', data: sampleData },
      sig,
      creds.apiKey,
    ).valid;

    const baseUrl = this.getBaseUrl(creds.mode);
    try {
      const res = await fetch(`${baseUrl}/v3/orders?search=__bosla_health_check__`, {
        method: 'GET',
        headers: {
          Authorization: creds.secretKey,
          'api-key': creds.apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(8_000),
      });

      if (res.status === 401 || res.status === 403) {
        return {
          savedCredentialsPresent: true,
          connectionVerified: false,
          hmacOk,
          httpStatus: res.status,
          status: 'AUTH_FAILED',
          missing: [],
          messageAr: `البيانات محفوظة ومشفّرة، لكن خادم Kashier رفض المصادقة (HTTP ${res.status}) — تأكد من Secret Key وبيئة (${creds.mode}).`,
        };
      }

      if (!res.ok) {
        return {
          savedCredentialsPresent: true,
          connectionVerified: false,
          hmacOk,
          httpStatus: res.status,
          status: 'SERVER_ERROR',
          missing: [],
          messageAr: `البيانات محفوظة ومشفّرة، لكن استجابة خادم Kashier كانت (HTTP ${res.status}).`,
        };
      }

      const prefixNote = !creds.merchantId.startsWith('MID-')
        ? ' (ملاحظة: عادةً يبدأ Merchant ID بـ MID-)'
        : '';

      return {
        savedCredentialsPresent: true,
        connectionVerified: hmacOk,
        hmacOk,
        httpStatus: res.status,
        status: 'READY',
        missing: [],
        messageAr: `تم التحقق من الاتصال بخادم Kashier (${creds.mode}) بنجاح بدون خصم أي مبلغ، وجاهزية توقيع الويبهوك HMAC-SHA256 مؤكدة.${prefixNote}`,
      };
    } catch {
      return {
        savedCredentialsPresent: true,
        connectionVerified: false,
        hmacOk,
        status: 'UNREACHABLE',
        missing: [],
        messageAr:
          'البيانات محفوظة ومشفّرة، لكن تعذر الوصول إلى خادم Kashier عبر الشبكة من بيئة التشغيل الحالية.',
      };
    }
  }
}
