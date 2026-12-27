import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { EASYKASH_DEFAULT_PAYMENT_OPTIONS } from '@bosla/shared';
import { PrismaService } from '../../core/prisma.service';
import { decryptPaymobSecretWithFallback } from '../../core/paymob-config.helper';

// Only quote complete, recognized validation messages. Responses can echo secrets or buyer data.
function referenceValidation(value: unknown, depth = 0, field = false): string | undefined {
  if (depth > 4) return;
  if (typeof value === 'string') {
    const message = value.trim();
    if (message.length > 160) return;
    const rule = /^(?:["']?customer[_ -]?reference["']?\s*:?\s+)?(?:must|should|has to) be (?:a |an )?(?:positive )?(?:number|numeric|integer|digits only)(?: conforming to the specified constraints)?[.!]?$/i;
    if ((field || /^["']?customer[_ -]?reference\b/i.test(message)) && rule.test(message)) return message;
    return;
  }
  if (!value || typeof value !== 'object') return;
  const row = value as Record<string, unknown>;
  const scoped = field || [row.field, row.param, row.path, row.property].includes('customerReference');
  for (const [key, item] of Object.entries(row).slice(0, 24)) {
    if (!Array.isArray(value) && !/^(message|msg|description|errors?|data|customerReference|constraints|isNumber|isInt|isNumeric)$/i.test(key)) continue;
    const result = referenceValidation(item, depth + 1, scoped || key === 'customerReference');
    if (result) return result;
  }
}

export class EasykashCheckoutError extends Error {}

function checkoutFailure(status: number, body: unknown): EasykashCheckoutError {
  const detail = JSON.stringify(body ?? '').slice(0, 4096);
  const field = ['customerReference', 'paymentOptions', 'cashExpiry', 'redirectUrl',
    'mobile', 'email', 'currency', 'amount', 'name'].find(key =>
      new RegExp('\\b' + key + '\\b', 'i').test(detail));
  const reason = status === 401 || status === 403 ? 'رفضت البوابة التفويض'
    : status === 429 ? 'طلبات كثيرة، حاول لاحقًا'
    : status >= 500 ? 'الخدمة غير متاحة مؤقتًا'
    : status >= 200 && status < 300 ? 'لم يرجع رابط دفع صالح'
    : field ? 'راجع الحقل الوارد في رد البوابة ' + field
    : 'تعذر إنشاء رابط الدفع';
  return new EasykashCheckoutError(`EasyKash (HTTP ${status}) — ${reason}`);
}

export interface EasykashRuntimeCredentials {
  isEnabled: boolean;
  mode: 'TEST' | 'LIVE';
  currency: string;
  paymentOptions: number[];
  cashExpiry: number;
  apiKey: string;
  hmacSecret: string;
}

export interface EasykashCreatePayInput {
  amountCents: number;
  currency?: string;
  merchantOrderId: string;
  planNameAr?: string;
  returnUrl: string;
  targetType?: string;
  customerReferenceOverride?: string;
  billingUser: {
    userId?: string;
    fullName: string;
    email?: string | null;
    phoneE164?: string | null;
  };
}

export interface EasykashCreatePayResult {
  mode: 'TEST' | 'LIVE';
  customerReference: string;
  checkoutUrl: string;
  merchantAccountRef: string;
  expiresAt: Date;
  rawPayload: Record<string, any>;
}

/**
 * EasyKash (`easykash.net`) DirectPayV1 + Cash-API Inquire Client.
 * Official API contract (easykash.gitbook.io):
 * - Create Hosted Checkout: `POST https://back.easykash.net/api/directpayv1/pay`
 *   with `authorization: <API Key>` -> `{ redirectUrl: "https://easykash.net/DirectPayV1/..." }`
 * - Transaction Inquiry: `POST https://back.easykash.net/api/cash-api/inquire`
 *   with `authorization: <API Key>` and `{ customerReference }`
 * - Webhook `signatureHash` Verification:
 *   HMAC-SHA512(hmacSecret, ProductCode + Amount + ProductType + PaymentMethod + status + easykashRef + customerReference)
 */
@Injectable()
export class EasykashClient {
  readonly providerCode = 'EASYKASH';
  private readonly logger = new Logger(EasykashClient.name);

  constructor(
    @Optional()
    @Inject(PrismaService)
    private readonly prisma?: PrismaService,
  ) {}

  getBaseUrl(): string {
    return (process.env.EASYKASH_BASE_URL || 'https://back.easykash.net').replace(/\/+$/, '');
  }

  async resolveRuntimeCredentials(): Promise<EasykashRuntimeCredentials> {
    let row: any = null;
    if (this.prisma?.paymentGatewayConfig) {
      row = await this.prisma.paymentGatewayConfig.findUnique({
        where: { providerKey: 'EASYKASH' },
      });
    }

    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const dec = (cipher?: string | null) => decryptPaymobSecretWithFallback(cipher);

    const apiKey =
      dec(row?.liveApiKeyEnc) ||
      dec(row?.testApiKeyEnc) ||
      process.env.EASYKASH_API_KEY ||
      '';

    const hmacSecret =
      dec(row?.liveHmacSecretEnc) ||
      dec(row?.liveSecretKeyEnc) ||
      dec(row?.testHmacSecretEnc) ||
      dec(row?.testSecretKeyEnc) ||
      process.env.EASYKASH_HMAC_SECRET ||
      '';

    const rawOptions: unknown[] = Array.isArray(pub.paymentOptions) ? pub.paymentOptions : [];
    const normalizedOptions = Array.from(
      new Set(
        rawOptions
          .map((item) => Number(item))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 99),
      ),
    );
    const paymentOptions =
      normalizedOptions.length > 0 ? normalizedOptions : [...EASYKASH_DEFAULT_PAYMENT_OPTIONS];

    const parsedExpiry = Number(pub.cashExpiry);
    const cashExpiry =
      Number.isInteger(parsedExpiry) && parsedExpiry >= 1 && parsedExpiry <= 168 ? parsedExpiry : 3;

    // Respect explicit admin toggle in DB when configured; preserve env fallback on untouched seed rows
    const adminTouched = Boolean(
      row &&
        (row.updatedById ||
          pub.configuredByAdmin === true ||
          row.liveApiKeyEnc ||
          row.liveHmacSecretEnc ||
          row.liveSecretKeyEnc),
    );
    const isEnabled = adminTouched
      ? Boolean(row?.isEnabled)
      : Boolean(row?.isEnabled) || process.env.EASYKASH_CHECKOUT_ENABLED === 'true';

    return {
      isEnabled,
      mode: row?.mode === 'TEST' ? 'TEST' : 'LIVE',
      currency: (row?.currency || 'EGP').toUpperCase(),
      paymentOptions,
      cashExpiry,
      apiKey: String(apiKey).trim(),
      hmacSecret: String(hmacSecret).trim(),
    };
  }

  isConfigured(creds: EasykashRuntimeCredentials): boolean {
    return Boolean(creds.apiKey && creds.hmacSecret && creds.paymentOptions.length > 0);
  }

  async isReadyForCheckout(): Promise<boolean> {
    const creds = await this.resolveRuntimeCredentials();
    return creds.isEnabled && this.isConfigured(creds);
  }

  normalizeMobile(phoneE164?: string | null): string {
    const raw = String(phoneE164 || '').trim();
    if (!raw) return '01000000000';
    const stripped = raw.replace(/^\+20/, '0').replace(/[^\d]/g, '');
    if (stripped.startsWith('20') && stripped.length === 12) {
      return `0${stripped.slice(2)}`;
    }
    return stripped || '01000000000';
  }

  generateCustomerReference(): string {
    return String(randomInt(10 ** 13, 10 ** 14));
  }

  parseAmountToCents(value: unknown): number | undefined {
    if (typeof value !== 'string' && typeof value !== 'number') return undefined;
    const text = String(value).trim();
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) return undefined;
    const [whole, fraction = ''] = text.split('.');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }

  assertValidCheckoutUrl(rawUrl: unknown): string {
    const text = String(rawUrl || '').trim();
    const customHost = process.env.EASYKASH_ALLOWED_CHECKOUT_HOST?.trim().toLowerCase();
    const allowedHosts = ['easykash.net', 'www.easykash.net', ...(customHost ? [customHost] : [])];
    try {
      const parsed = new URL(text);
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        (!parsed.port || Boolean(customHost)) &&
        allowedHosts.includes(parsed.hostname.toLowerCase()) &&
        parsed.pathname.startsWith('/DirectPayV1/')
      ) {
        return parsed.href;
      }
    } catch {
      // Invalid URL falls through to explicit gateway error below
    }
    throw new EasykashCheckoutError('تعذر الحصول على رابط دفع صالح من EasyKash');
  }

  /**
   * Creates an EasyKash DirectPayV1 hosted checkout link (`POST /api/directpayv1/pay`).
   */
  async createDirectPaySession(input: EasykashCreatePayInput): Promise<EasykashCreatePayResult> {
    const creds = await this.resolveRuntimeCredentials();
    if (!creds.isEnabled) {
      throw new EasykashCheckoutError('بوابة EasyKash معطلة حالياً من إعدادات الإدارة');
    }
    if (!this.isConfigured(creds)) {
      throw new EasykashCheckoutError('بيانات ربط بوابة EasyKash غير مكتملة');
    }

    const baseUrl = this.getBaseUrl();
    const customerReference =
      (input.customerReferenceOverride && /^\d{4,20}$/.test(input.customerReferenceOverride)
        ? input.customerReferenceOverride
        : '') || this.generateCustomerReference();
    const expiresAt = new Date(Date.now() + creds.cashExpiry * 60 * 60 * 1000);
    const currency = (input.currency || creds.currency || 'EGP').toUpperCase();
    const amount = Number((input.amountCents / 100).toFixed(2));

    const payload = {
      amount,
      currency,
      paymentOptions: creds.paymentOptions,
      cashExpiry: creds.cashExpiry,
      name: (input.billingUser.fullName || 'BOSLA Student').trim(),
      email: (input.billingUser.email || 'student@bosla-academy.com').trim(),
      mobile: this.normalizeMobile(input.billingUser.phoneE164),
      redirectUrl: input.returnUrl,
      customerReference,
    };

    const post = async (reference: string | number) => {
      try {
        const res = await fetch(`${baseUrl}/api/directpayv1/pay`, {
          method: 'POST', redirect: 'error',
          headers: { authorization: creds.apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ ...payload, customerReference: reference }),
          signal: AbortSignal.timeout(15_000),
        });
        const text = await res.text();
        let body: unknown = text;
        try { body = JSON.parse(text); } catch { /* Plain text validation errors */ }
        const data = body && typeof body === 'object' ? body as Record<string, unknown> : {};
        return { res, data, body };
      } catch {
        throw new EasykashCheckoutError('تعذر الاتصال بـ EasyKash لتجهيز رابط الدفع');
      }
    };
    let result = await post(customerReference);
    const numeric = Number(customerReference);
    // Only a definitive type rejection permits a second request. Never retry ambiguous outcomes.
    if ([400, 422].includes(result.res.status) && !result.data.redirectUrl &&
        !result.data.easykashRef && !result.data.productCode && !result.data.ProductCode &&
        ![401, 403].includes(Number(result.data.statusCode)) && referenceValidation(result.body) &&
        Number.isSafeInteger(numeric) && numeric > 0 && String(numeric) === customerReference) {
      result = await post(numeric);
    }
    const { res, data, body } = result;
    if (!res.ok || !data.redirectUrl) {
      const error = checkoutFailure(res.status, body);
      this.logger.warn(error.message);
      throw error;
    }
    const checkoutUrl = this.assertValidCheckoutUrl(data.redirectUrl);

    return {
      mode: creds.mode,
      customerReference,
      checkoutUrl,
      merchantAccountRef: 'EASYKASH',
      expiresAt,
      rawPayload: data,
    };
  }

  /**
   * Authoritative server lookup (`POST /api/cash-api/inquire`) using encrypted API Key.
   */
  async inquirePayment(customerReference: string): Promise<{
    httpStatus: number;
    data: Record<string, any> | null;
  }> {
    const creds = await this.resolveRuntimeCredentials();
    if (!creds.apiKey || !customerReference) {
      return { httpStatus: 0, data: null };
    }
    const { httpStatus, data } = await this.requestInquiry(customerReference, creds.apiKey);
    return { httpStatus, data };
  }

  private async requestInquiry(customerReference: string, apiKey: string) {
    const first = await this.postInquiry(customerReference, apiKey);
    const validation = [400, 422].includes(first.httpStatus)
      ? referenceValidation(first.data ?? first.errorText) : undefined;
    const numeric = Number(customerReference);
    // Keep the documented string by default. Never change any reference digits.
    if (validation && ![401, 403].includes(Number(first.data?.statusCode)) &&
        Number.isSafeInteger(numeric) && numeric > 0 && String(numeric) === customerReference) {
      const retry = await this.postInquiry(numeric, apiKey);
      return { ...retry, diagnostic: ` رد الاستعلام النصي (HTTP ${first.httpStatus}) «${validation}». أُعيد الاستعلام بنفس المرجع كرقم.` };
    }
    return { ...first, diagnostic: validation ? ` «${validation}»` : '' };
  }

  private async postInquiry(customerReference: string | number, apiKey: string) {
    const baseUrl = this.getBaseUrl();
    const res = await fetch(`${baseUrl}/api/cash-api/inquire`, {
      redirect: 'error',
      method: 'POST',
      headers: {
        authorization: apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({ customerReference }),
      signal: AbortSignal.timeout(10_000),
    });

    const rawText = await res.text();
    try {
      const json = rawText ? (JSON.parse(rawText) as Record<string, any>) : null;
      return { httpStatus: res.status, data: json, errorText: typeof json === 'string' ? json : '' };
    } catch {
      return { httpStatus: res.status, data: null, errorText: res.ok ? '' : rawText.slice(0, 512) };
    }
  }

  /**
   * Computes EasyKash callback HMAC-SHA512 hex digest from the 7 documented ordered fields:
   * ProductCode + Amount + ProductType + PaymentMethod + status + easykashRef + customerReference
   */
  computeWebhookSignature(payload: Record<string, any>, hmacSecret: string): string {
    const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
    const concatenated = [
      payload?.ProductCode,
      payload?.Amount,
      payload?.ProductType,
      payload?.PaymentMethod,
      payload?.status,
      payload?.easykashRef,
      payload?.customerReference,
    ]
      .map(str)
      .join('');
    return createHmac('sha512', hmacSecret).update(concatenated).digest('hex');
  }

  verifyWebhookSignature(payload: Record<string, any>, hmacSecret: string): boolean {
    const supplied = String(payload?.signatureHash || '').trim().toLowerCase();
    if (!supplied || !hmacSecret) return false;
    const expected = this.computeWebhookSignature(payload, hmacSecret).toLowerCase();
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(supplied, 'utf8');
    if (a.length !== b.length || a.length === 0) return false;
    return timingSafeEqual(a, b);
  }

  parseTransactionOutcome(rawJson: Record<string, any> | null): {
    outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING';
    customerReference?: string;
    easykashRef?: string;
    amountCents?: number;
    currency?: string;
    method?: string;
    voucher?: string;
    productCode?: string;
    failureReason?: string;
  } {
    if (!rawJson) return { outcome: 'PENDING' };
    const root = (rawJson.data && typeof rawJson.data === 'object'
      ? rawJson.data
      : rawJson) as Record<string, any>;

    const statusUpper = String(root.status || '').trim().toUpperCase();
    let outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING' = 'PENDING';
    if (statusUpper === 'PAID' || statusUpper === 'DELIVERED') {
      outcome = 'PAID';
    } else if (statusUpper === 'REFUNDED') {
      outcome = 'REFUNDED';
    } else if (
      statusUpper === 'FAILED' ||
      statusUpper === 'EXPIRED' ||
      statusUpper === 'CANCELED' ||
      statusUpper === 'CANCELLED'
    ) {
      outcome = 'FAILED';
    }

    const customerReference = root.customerReference
      ? String(root.customerReference).trim()
      : undefined;
    const easykashRef =
      root.easykashRef || root.providerRefNum
        ? String(root.easykashRef || root.providerRefNum).trim()
        : undefined;
    const amountCents = this.parseAmountToCents(root.Amount ?? root.amount);
    const currency = root.currency ? String(root.currency).trim().toUpperCase() : undefined;
    const method =
      root.PaymentMethod || root.paymentMethod
        ? String(root.PaymentMethod || root.paymentMethod).trim()
        : undefined;
    const voucher = root.voucher ? String(root.voucher).trim() : undefined;
    const productCode = root.ProductCode ? String(root.ProductCode).trim() : undefined;

    return {
      outcome,
      customerReference,
      easykashRef,
      amountCents,
      currency,
      method,
      voucher,
      productCode,
      failureReason:
        outcome === 'FAILED' ? String(root.message || statusUpper || 'EasyKash payment failed') : undefined,
    };
  }

  async reconcilePayment(params: {
    customerReference?: string | null;
    merchantOrderId?: string;
  }): Promise<
    ReturnType<EasykashClient['parseTransactionOutcome']> & {
      rawPayload?: Record<string, any> | null;
    }
  > {
    // Direct Pay receives customerReference only. Internal order IDs are not inquiry keys.
    const key = params.customerReference?.trim();
    if (!key || !/^\d{4,20}$/.test(key)) return { outcome: 'PENDING', rawPayload: null };
    const info = await this.inquirePayment(key).catch(() => ({ httpStatus: 0, data: null }));
    if (info.httpStatus >= 200 && info.httpStatus < 300 && info.data) {
      const row = info.data.data ?? info.data;
      if (info.data.success === false || info.data.error || row.success === false || row.error ||
          (row.customerReference != null && String(row.customerReference) !== key)) {
        return { outcome: 'PENDING', rawPayload: null };
      }
      const parsed = this.parseTransactionOutcome(info.data);
      if (parsed.outcome === 'PAID' && !parsed.amountCents) {
        return { outcome: 'PENDING', rawPayload: null };
      }
      return { ...parsed, customerReference: key, rawPayload: info.data };
    }
    return { outcome: 'PENDING', rawPayload: null };
  }

  private async latestReference() {
    if (!this.prisma) return undefined;
    const query = {
      where: { provider: 'EASYKASH', providerSessionId: { not: null } },
      select: { providerSessionId: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    } as const;
    const [payment, order] = await Promise.all([
      this.prisma.paymentTransaction.findFirst(query),
      this.prisma.orderPayment.findFirst(query),
    ]);
    return [payment, order].sort((a,b) => (b?.createdAt.getTime() ?? 0) - (a?.createdAt.getTime() ?? 0))
      .find(row => /^\d{4,20}$/.test(row?.providerSessionId ?? ''))?.providerSessionId;
  }

  private async lastCheckoutFailure() {
    if (!this.prisma) return;
    const query = {
      where: { provider: 'EASYKASH', providerSessionId: null, status: 'FAILED' },
      orderBy: { createdAt: 'desc' },
    } as const;
    const [payment, order] = await Promise.all([
      this.prisma.paymentTransaction.findFirst({ ...query, select: { failureReason: true, createdAt: true } }),
      this.prisma.orderPayment.findFirst({ ...query, select: { notesAr: true, createdAt: true } }),
    ]);
    const message = (payment?.createdAt.getTime() ?? 0) > (order?.createdAt.getTime() ?? 0)
      ? payment?.failureReason : order?.notesAr;
    // Rebuild from known fields only. Never display arbitrary logs or order notes.
    const match = message?.match(/^EasyKash \(HTTP (\d{3})\) — /);
    if (match) return checkoutFailure(Number(match[1]), message).message;
    if (message === 'تعذر الاتصال بـ EasyKash لتجهيز رابط الدفع' ||
        message === 'تعذر الحصول على رابط دفع صالح من EasyKash') return message;
  }

  // Inquiry only. Never creates a payment, reconciles an order or writes credentials.
  async verifyCredentialsNonCharging() {
    const creds = await this.resolveRuntimeCredentials();
    const missing: string[] = [];
    if (!creds.apiKey) missing.push('API Key');
    if (!creds.hmacSecret) missing.push('HMAC Secret Key');
    if (creds.paymentOptions.length === 0) missing.push('طرق الدفع (paymentOptions)');

    if (missing.length > 0) {
      return {
        savedCredentialsPresent: Boolean(creds.apiKey || creds.hmacSecret),
        connectionVerified: false,
        status: 'INCOMPLETE',
        missing,
        messageAr: `بيانات EasyKash غير مكتملة. الحقول الناقصة: ${missing.join('، ')}`,
      };
    }

    const reference = await this.latestReference();
    // /inquire looks up an existing Direct Pay transaction. It is not a key validation endpoint.
    if (!reference) {
      const failure = await this.lastCheckoutFailure();
      return {
        savedCredentialsPresent: true, missing: [], connectionVerified: false,
        referenceSource: 'none', status: 'NO_TRANSACTION',
        messageAr: failure
          ? `آخر محاولة لإنشاء رابط الدفع فشلت. ${failure}. لم يتم التحقق من التحصيل.`
          : 'لم يصدر رابط دفع بعد. اختر كورسًا مدفوعًا بالجنيه واضغط الدفع عبر EasyKash حتى تفتح صفحة البوابة، ثم أعد التحقق. لا يلزم إتمام الدفع لاختبار إنشاء الرابط.',
      };
    }
    const common = {
      savedCredentialsPresent: true, missing: [], connectionVerified: false,
      referenceSource: 'transaction',
    };
    try {
      const { httpStatus, data, errorText, diagnostic } = await this.requestInquiry(reference, creds.apiKey);
      const result = { ...common, httpStatus };
      // Only classify known messages. Never store or expose the provider body, customer data or secrets.
      const detail = JSON.stringify([errorText, data?.message, data?.error, data?.errors, data?.code,
        data?.errorCode, data?.data?.message, data?.description]).slice(0, 4096);
      const suffix = ' (HTTP ' + httpStatus + ')' + diagnostic;
      if (httpStatus === 401 || httpStatus === 403 ||
          /invalid[_ -]?(?:easykash )?(api[_ -]?key|token)|unauthori[sz]ed|invalid authorization|api key is invalid/i.test(detail)) {
        return { ...result, status: 'AUTH_FAILED', messageAr: 'رفضت EasyKash المصادقة أو صلاحية الاستعلام' + suffix };
      }
      if (httpStatus >= 500 || httpStatus === 429) {
        return { ...result, status: 'SERVER_ERROR', messageAr: (httpStatus === 429
          ? 'تجاوزت حد الاستعلامات. أعد المحاولة لاحقًا' : 'تعذر إتمام الاستعلام لدى EasyKash') + suffix };
      }
      const transaction = data?.data ?? data;
      // DirectPay inquiry can omit the merchant reference. Reject a contradictory echo.
      const matchesReference = transaction?.customerReference == null
        ? Boolean(transaction?.easykashRef) && this.parseAmountToCents(transaction?.Amount) !== undefined
        : String(transaction.customerReference) === reference;
      if (matchesReference && httpStatus >= 200 && httpStatus < 300 &&
          data?.success !== false && !data?.error && transaction?.success !== false && !transaction?.error &&
          /^(DELIVERED|EXPIRED|FAILED|NEW|PAID|REFUNDED|CANCELED|CANCELLED)$/i.test(String(transaction?.status))) {
        return { ...result, connectionVerified: true, status: 'READY',
          messageAr: 'نجح الاستعلام عن عملية سابقة. لم تُنشأ دفعة جديدة ولم يتم اختبار توقيع إشعار الدفع.' + diagnostic };
      }
      const notFound = /(?:reference|payment|transaction|order|product).*?(?:not[_ -]?found|does not exist)|no (?:such )?(?:transaction|payment|order|product)|لا توجد عملية|لم يتم العثور/i.test(detail);
      if ([200, 400, 404, 422].includes(httpStatus) && notFound) {
        return { ...result, status: 'REFERENCE_MISMATCH',
          messageAr: 'لم تجد EasyKash مرجع آخر عملية محفوظة. راجع حساب التاجر.' + suffix };
      }
      if (httpStatus >= 200 && httpStatus < 300 && transaction?.customerReference != null && !matchesReference) {
        return { ...result, status: 'REFERENCE_MISMATCH',
          messageAr: 'مرجع العملية في رد EasyKash لا يطابق المرجع المحفوظ. لم يتم تأكيد الاتصال.' + suffix };
      }
      const reason = referenceValidation(data ?? errorText) ? 'طلبت EasyKash مرجعًا رقميًا ولم ينجح الاستعلام'
        : /customer[_ -]?reference.{0,100}(?:required|missing)/i.test(detail) ? 'تطلب EasyKash إرسال مرجع العملية'
        : /customer[_ -]?reference.{0,60}(?:invalid|not valid)|invalid[_ -]?customer[_ -]?reference/i.test(detail) ? 'أفادت EasyKash بأن مرجع العملية المحفوظ غير صالح. راجع العملية في حساب التاجر'
        : /customer[_ -]?reference/i.test(detail) ? 'تعذر الاستعلام عن آخر عملية. ورد customerReference في الرد دون تحديد سبب واضح. لم يتم تأكيد صلاحية المفتاح'
        : /not (?:enabled|active)|inactive|disabled/i.test(detail) ? 'أفادت EasyKash بأن الخدمة أو الحساب غير مفعّل'
        : /invalid (?:request|payload)|bad request|validation/i.test(detail) ? 'رفضت EasyKash بيانات طلب الاستعلام'
        : httpStatus >= 200 && httpStatus < 300 ? 'رد الاستعلام لا يؤكد مرجعًا مطابقًا لعملية سابقة'
        : 'تعذر تحديد سبب رفض الاستعلام من الرد المتاح';
      return { ...result, status: 'INQUIRY_FAILED', messageAr: reason + suffix };
    } catch {
      return { ...common, status: 'UNREACHABLE', messageAr: 'تعذر الاتصال بخدمة الاستعلام في EasyKash. أعد المحاولة لاحقًا.' };
    }
  }
}
