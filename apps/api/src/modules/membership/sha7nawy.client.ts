import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Sha7nawyWalletMethod } from '@bosla/shared';
import { SHA7NAWY_WALLET_METHODS } from '@bosla/shared';
import { decryptPaymobSecretWithFallback } from '../../core/paymob-config.helper';
import { PrismaService } from '../../core/prisma.service';

export interface Sha7nawyRuntimeCredentials {
  isEnabled: boolean;
  mode: 'TEST' | 'LIVE';
  currency: string;
  appName: string;
  methods: Sha7nawyWalletMethod[];
  publicKey: string;
  secretKey: string;
}

export interface Sha7nawyCreateLinkInput {
  amountCents: number;
  currency: string;
  merchantOrderId: string;
  planNameAr: string;
  returnUrl: string;
  failUrl?: string;
  webhookUrl: string;
  targetType?: string;
  billingUser: {
    userId?: string;
    fullName: string;
    email: string | null;
    phoneE164: string | null;
  };
}

export interface Sha7nawyCreateLinkResult {
  mode: 'LIVE' | 'TEST';
  token: string;
  checkoutUrl: string;
  merchantAccountRef: string;
  expiresAt: Date;
  rawPayload: Record<string, unknown>;
}

function formatSha7nawyDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

@Injectable()
export class Sha7nawyClient {
  readonly providerCode = 'SHA7NAWY';
  private readonly logger = new Logger(Sha7nawyClient.name);

  constructor(
    @Optional()
    @Inject(PrismaService)
    private readonly prisma?: PrismaService,
  ) {}

  getBaseUrl(): string {
    return (process.env.SHA7NAWY_BASE_URL || 'https://gate.sha7nawy.com').replace(/\/+$/, '');
  }

  async resolveRuntimeCredentials(): Promise<Sha7nawyRuntimeCredentials> {
    let row: any = null;
    if (this.prisma?.paymentGatewayConfig) {
      row = await this.prisma.paymentGatewayConfig.findUnique({
        where: { providerKey: 'SHA7NAWY' },
      });
    }

    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const dec = (cipher?: string | null) => decryptPaymobSecretWithFallback(cipher);

    const publicKey =
      dec(row?.liveApiKeyEnc) ||
      dec(row?.testApiKeyEnc) ||
      row?.livePublicKey ||
      row?.testPublicKey ||
      process.env.SHA7NAWY_PUBLIC_KEY ||
      '';
    const secretKey =
      dec(row?.liveSecretKeyEnc) ||
      dec(row?.testSecretKeyEnc) ||
      process.env.SHA7NAWY_SECRET_KEY ||
      '';

    const rawMethods: unknown[] = Array.isArray(pub.methods) ? pub.methods : [];
    const allowedSet = new Set<string>(SHA7NAWY_WALLET_METHODS);
    const methods = rawMethods
      .map((m) => String(m))
      .filter((m): m is Sha7nawyWalletMethod => allowedSet.has(m));

    return {
      isEnabled: Boolean(row?.isEnabled),
      mode: row?.mode === 'TEST' ? 'TEST' : 'LIVE',
      currency: (row?.currency || 'EGP').toUpperCase(),
      appName: String(pub.appName || process.env.SHA7NAWY_APP_NAME || 'BOSLA Academy').trim(),
      methods: methods.length > 0 ? methods : ['vf_cash', 'or_cash', 'et_cash'],
      publicKey: String(publicKey).trim(),
      secretKey: String(secretKey).trim(),
    };
  }

  isConfigured(creds: Sha7nawyRuntimeCredentials): boolean {
    return Boolean(creds.publicKey && creds.secretKey && creds.appName && creds.methods.length > 0);
  }

  async isReadyForCheckout(): Promise<boolean> {
    const creds = await this.resolveRuntimeCredentials();
    return creds.isEnabled && this.isConfigured(creds);
  }

  /**
   * Official Sha7nawy Gate Payment Link v2 flow ONLY (`POST /api/v2/payment-link/create`).
   * Never creates a direct pull (`payment/create`) in parallel and omits customer wallet `number`
   * so the payer selects their enabled wallet directly on the hosted link page.
   */
  async createPaymentLink(input: Sha7nawyCreateLinkInput): Promise<Sha7nawyCreateLinkResult> {
    const creds = await this.resolveRuntimeCredentials();
    if (!creds.isEnabled) {
      throw new Error('بوابة شحناوي معطلة حالياً من إعدادات الإدارة');
    }
    if (!this.isConfigured(creds)) {
      throw new Error('بيانات ربط بوابة شحناوي غير مكتملة');
    }

    const baseUrl = this.getBaseUrl();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    const body = {
      order_id: input.merchantOrderId,
      amount: Number((input.amountCents / 100).toFixed(2)),
      methods: creds.methods,
      description: (input.planNameAr || `BOSLA ${input.merchantOrderId}`).slice(0, 180),
      success_url: input.returnUrl,
      fail_url: input.failUrl || input.returnUrl,
      expires_at: formatSha7nawyDateTime(expiresAt),
      webhook_url: input.webhookUrl,
      customer_name: input.billingUser.fullName || 'BOSLA Student',
      metadata: {
        source: 'bosla-academy',
        target_type: input.targetType || 'PAYMENT',
        merchant_order_id: input.merchantOrderId,
      },
    };

    const res = await fetch(`${baseUrl}/api/v2/payment-link/create`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: creds.publicKey,
        'X-App-Name': creds.appName,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await res.text();
    let json: Record<string, any> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, any>) : {};
    } catch {
      json = {};
    }

    const d = (json?.data && typeof json.data === 'object' ? json.data : json) as Record<string, any>;
    const checkoutUrl = String(
      d.payment_url || d.link || d.url || d.checkout_url || json.payment_url || json.link || '',
    ).trim();
    const token = String(d.token || json.token || '').trim();

    if (!res.ok || !checkoutUrl) {
      this.logger.error(`Sha7nawy createPaymentLink failed HTTP ${res.status}`);
      throw new Error('تعذر إنشاء رابط الدفع عبر شحناوي حالياً');
    }

    return {
      mode: creds.mode,
      token: token || input.merchantOrderId,
      checkoutUrl,
      merchantAccountRef: creds.appName,
      expiresAt,
      rawPayload: json,
    };
  }

  /**
   * Authoritative server lookup (`GET /api/v2/payment-link/info/{token_or_order_id}`)
   * authenticated with the encrypted Secret Key.
   */
  async getPaymentLinkInfo(tokenOrOrderId: string): Promise<{
    httpStatus: number;
    data: Record<string, any> | null;
  }> {
    const creds = await this.resolveRuntimeCredentials();
    if (!creds.secretKey) {
      return { httpStatus: 0, data: null };
    }
    const baseUrl = this.getBaseUrl();
    const res = await fetch(
      `${baseUrl}/api/v2/payment-link/info/${encodeURIComponent(tokenOrOrderId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: creds.secretKey,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const rawText = await res.text();
    try {
      const json = rawText ? (JSON.parse(rawText) as Record<string, any>) : null;
      return { httpStatus: res.status, data: json };
    } catch {
      return { httpStatus: res.status, data: null };
    }
  }

  computeHmacSha256Raw(rawBody: Buffer | string, secretKey: string): string {
    return createHmac('sha256', secretKey).update(rawBody).digest('hex');
  }

  /**
   * Verifies `X-Sha7nawy-Signature-256` against the exact raw HTTP request body bytes.
   * Never invents undocumented JSON canonicalization.
   */
  verifyWebhookHmacRaw(
    rawBody: Buffer | string | undefined,
    signatureHeader: string | undefined,
    secretKey: string,
  ): boolean {
    if (!rawBody || !signatureHeader || !secretKey) return false;
    const cleanHeader = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
    const expected = this.computeHmacSha256Raw(rawBody, secretKey).toLowerCase();
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(cleanHeader, 'utf8');
    if (a.length !== b.length || a.length === 0) return false;
    return timingSafeEqual(a, b);
  }

  parseLinkInfoOutcome(rawJson: Record<string, any> | null): {
    outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING';
    token?: string;
    orderId?: string;
    transactionId?: string;
    amountCents?: number;
    currency?: string;
    method?: string;
    failureReason?: string;
  } {
    if (!rawJson) return { outcome: 'PENDING' };
    const root = (rawJson.data && typeof rawJson.data === 'object'
      ? rawJson.data
      : rawJson) as Record<string, any>;
    const txObj =
      (root.transaction && typeof root.transaction === 'object' ? root.transaction : null) ||
      (root.last_transaction && typeof root.last_transaction === 'object'
        ? root.last_transaction
        : null);

    const statusCandidates = [
      txObj?.status,
      root.status,
      rawJson.status,
      root.payment_status,
      rawJson.event,
    ]
      .filter(Boolean)
      .map((s) => String(s).trim().toUpperCase());

    const token = root.token || rawJson.token ? String(root.token || rawJson.token) : undefined;
    const orderId =
      root.order_id || root.merchant_order_id || rawJson.order_id
        ? String(root.order_id || root.merchant_order_id || rawJson.order_id)
        : undefined;
    const txId =
      txObj?.reference ||
      txObj?.id ||
      root.transaction_id ||
      root.reference ||
      rawJson.transaction_id ||
      token ||
      orderId;
    const amountVal = txObj?.amount ?? root.amount ?? rawJson.amount;
    const currency = String(
      txObj?.currency || root.currency || rawJson.currency || 'EGP',
    ).toUpperCase();
    const method = txObj?.method || root.method || rawJson.method;

    let outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING' = 'PENDING';
    if (
      statusCandidates.some((s) =>
        ['COMPLETED', 'PAID', 'SUCCESS', 'SUCCEEDED', 'APPROVED', 'TRANSACTION.COMPLETED'].includes(
          s,
        ),
      )
    ) {
      outcome = 'PAID';
    } else if (
      statusCandidates.some((s) =>
        ['REFUNDED', 'REVERSED', 'TRANSACTION.REFUNDED'].includes(s),
      )
    ) {
      outcome = 'REFUNDED';
    } else if (
      statusCandidates.some((s) =>
        [
          'FAILED',
          'REJECTED',
          'DECLINED',
          'CANCELLED',
          'CANCELED',
          'EXPIRED',
          'TRANSACTION.REJECTED',
          'TRANSACTION.FAILED',
        ].includes(s),
      )
    ) {
      outcome = 'FAILED';
    }

    return {
      outcome,
      token,
      orderId,
      transactionId: txId ? String(txId) : undefined,
      amountCents:
        amountVal !== undefined && amountVal !== null && Number.isFinite(Number(amountVal))
          ? Math.round(Number(amountVal) * 100)
          : undefined,
      currency,
      method: method ? String(method) : undefined,
      failureReason:
        outcome === 'FAILED'
          ? String(root.failure_reason || root.message || statusCandidates[0] || 'Payment failed')
          : undefined,
    };
  }

  async reconcilePaymentLink(params: {
    token?: string | null;
    merchantOrderId: string;
  }): Promise<ReturnType<Sha7nawyClient['parseLinkInfoOutcome']> & { rawPayload?: Record<string, any> | null }> {
    const lookupKeys = [params.token, params.merchantOrderId].filter(
      (k): k is string => Boolean(k && k.trim()),
    );
    for (const key of lookupKeys) {
      const info = await this.getPaymentLinkInfo(key).catch(() => ({ httpStatus: 0, data: null }));
      if (info.httpStatus >= 200 && info.httpStatus < 300 && info.data) {
        const parsed = this.parseLinkInfoOutcome(info.data);
        return { ...parsed, rawPayload: info.data };
      }
    }
    return { outcome: 'PENDING', rawPayload: null };
  }

  /**
   * Read-only credential verification against `GET /api/v2/payment-link/info/BOSLA-HEALTHCHECK-PROBE`
   * using Secret Key + verifying local HMAC capability. Never creates a link or initiates a wallet charge.
   */
  async verifyCredentialsNonCharging() {
    const creds = await this.resolveRuntimeCredentials();
    const missing: string[] = [];
    if (!creds.publicKey) missing.push('Public Key');
    if (!creds.secretKey) missing.push('Secret Key');
    if (!creds.appName) missing.push('App Name (X-App-Name)');
    if (creds.methods.length === 0) missing.push('وسائل المحافظ المفعّلة');

    if (missing.length > 0) {
      return {
        savedCredentialsPresent: false,
        connectionVerified: false,
        status: 'INCOMPLETE',
        missing,
        messageAr: `بيانات شحناوي غير مكتملة. الحقول الناقصة: ${missing.join('، ')}`,
      };
    }

    const baseUrl = this.getBaseUrl();
    try {
      const res = await fetch(
        `${baseUrl}/api/v2/payment-link/info/BOSLA-HEALTHCHECK-PROBE`,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: creds.secretKey,
          },
          signal: AbortSignal.timeout(8_000),
        },
      );

      if (res.status === 401 || res.status === 403) {
        return {
          savedCredentialsPresent: true,
          connectionVerified: false,
          httpStatus: res.status,
          status: 'AUTH_FAILED',
          missing: [],
          messageAr: `البيانات محفوظة ومشفّرة، لكن خادم شحناوي رفض Secret Key (HTTP ${res.status}).`,
        };
      }

      // The test reference is deliberately absent. Only the provider's link-not-found response is expected.
      const missingLink = res.status === 404
        && /link not found/i.test(String((await res.json().catch(() => null))?.message ?? ''));
      if (!res.ok && !missingLink) {
        return {
          savedCredentialsPresent: true, connectionVerified: false, httpStatus: res.status,
          status: 'SERVER_ERROR', missing: [],
          messageAr: `تعذّر تأكيد الاتصال بشحناوي (HTTP ${res.status}). أعد الاختبار قبل إتاحة البوابة.`,
        };
      }
      return {
        savedCredentialsPresent: true,
        connectionVerified: true,
        httpStatus: res.status,
        status: 'READY',
        missing: [],
        messageAr:
          'نجح فحص الاتصال المبدئي بشحناوي. لم يتم اختبار تحصيل دفعة.',
      };
    } catch {
      return {
        savedCredentialsPresent: true,
        connectionVerified: false,
        status: 'UNREACHABLE',
        missing: [],
        messageAr:
          'البيانات محفوظة ومشفّرة، لكن تعذر الوصول إلى خادم gate.sha7nawy.com عبر الشبكة من بيئة التشغيل الحالية.',
      };
    }
  }
}
