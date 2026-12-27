import { easykashCheckoutUrl } from '../membership/easykash-checkout-url';
import { BadGatewayException, BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export type HostedCourseGateway = 'GEIDEA' | 'EASYKASH';
type ObjectRecord = Record<string, unknown>;

function asRecord(value: unknown): ObjectRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as ObjectRecord : {};
}
function stringField(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
function minorUnits(value: unknown): number {
  const text = stringField(value);
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text)) throw new BadRequestException('مبلغ الدفع غير صالح');
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
function assertSignature(expected: string, supplied: unknown) {
  const signature = stringField(supplied);
  if (signature.length !== expected.length || Buffer.byteLength(signature) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    throw new ForbiddenException('توقيع الدفع غير صالح');
  }
}
function assertCheckoutUrl(value: unknown, domains: string[], pathPrefix: string): string {
  try {
    const url = new URL(stringField(value));
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        domains.includes(url.hostname) && url.pathname.startsWith(pathPrefix)) return url.href;
  } catch {
    // Reject invalid or unrecognized checkout URLs.
  }
  throw new BadGatewayException('تعذر الحصول على رابط الدفع');
}
function credentials(gateway: HostedCourseGateway, checkEnabled = true) {
  const enabled = process.env[gateway + '_CHECKOUT_ENABLED'] === 'true';
  const key = (gateway === 'GEIDEA' ? process.env.GEIDEA_PUBLIC_KEY : process.env.EASYKASH_API_KEY)?.trim();
  const secret = (gateway === 'GEIDEA' ? process.env.GEIDEA_API_PASSWORD : process.env.EASYKASH_HMAC_SECRET)?.trim();
  if ((checkEnabled && !enabled) || !key || !secret) {
    throw new ServiceUnavailableException('بوابة الدفع غير متاحة حاليًا');
  }
  return { key, secret };
}
export function listHostedCourseGateways(): HostedCourseGateway[] {
  return (['GEIDEA', 'EASYKASH'] as const).filter((gateway) => {
    try { credentials(gateway); return true; } catch { return false; }
  });
}
export function supportsUsdCourseCheckout() {
  return process.env.GEIDEA_USD_ENABLED === 'true' && listHostedCourseGateways().includes('GEIDEA');
}
export function isHostedCourseGateway(value: unknown): value is HostedCourseGateway {
  return value === 'GEIDEA' || value === 'EASYKASH';
}
export function coursePaymentReference(gateway: HostedCourseGateway, orderNumber: string) {
  return gateway === 'EASYKASH' ? String(randomInt(10 ** 13, 10 ** 14)) : orderNumber;
}

export async function createHostedCourseCheckout(input: {
  gateway: HostedCourseGateway;
  amountCents: number;
  currency?: 'EGP' | 'USD';
  reference: string;
  orderNumber: string;
  publicOrigin: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  locale?: 'ar' | 'en';
}) {
  const { key, secret } = credentials(input.gateway);
  const amount = input.amountCents / 100;
  const currency = input.currency ?? 'EGP';
  if (currency === 'USD' && (input.gateway !== 'GEIDEA' || !supportsUsdCourseCheckout())) {
    throw new ServiceUnavailableException('الدفع بالدولار غير متاح حاليًا');
  }
  if (input.gateway === 'EASYKASH') {
    const resultUrl = new URL('/cart', input.publicOrigin);
    resultUrl.searchParams.set('order', input.orderNumber);
    resultUrl.searchParams.set('provider', 'EASYKASH');
    const response = await fetch('https://back.easykash.net/api/directpayv1/pay', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000),
      headers: { authorization: key, 'content-type': 'application/json' },
      body: JSON.stringify({
        amount, currency: 'EGP', name: input.fullName, email: input.email,
        mobile: input.phone?.replace(/^\+20/, '0'), customerReference: input.reference,
        redirectUrl: resultUrl.href,
      }),
    });
    if (!response.ok) throw new BadGatewayException('تعذر بدء الدفع عبر إيزي كاش');
    const data = asRecord(await response.json());
    try {
      return { checkoutUrl: easykashCheckoutUrl(data.redirectUrl), sessionId: input.reference };
    } catch {
      throw new BadGatewayException('تعذر التحقق من وجهة الدفع عبر EasyKash');
    }
  }

  const callbackUrl = new URL('/api/v1/commerce/webhooks/geidea', input.publicOrigin);
  const customer = input.email
    ? { name: input.fullName, email: input.email }
    : { name: input.fullName, phoneCountryCode: '+20', phoneNumber: input.phone?.slice(3) };
  const response = await fetch('https://api.merchant.geidea.net/payment-intent/api/v1/direct/eInvoice', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12_000),
    headers: { authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'content-type': 'application/json' },
    body: JSON.stringify({
      amount, currency, callbackUrl: callbackUrl.href, customer,
      eInvoiceDetails: {
        language: input.locale === 'ar' ? 'AR' : 'EN', merchantReferenceId: input.reference,
        subtotal: amount, grandTotal: amount,
        eInvoiceItems: [{ description: 'BOSLA ' + input.orderNumber, price: amount, quantity: 1, total: amount }],
      },
    }),
  });
  if (!response.ok) throw new BadGatewayException('تعذر بدء الدفع عبر جيديا');
  const result = asRecord(await response.json());
  const intent = asRecord(result.paymentIntent);
  const sessionId = stringField(intent.paymentIntentId);
  if (result.responseCode !== '000' || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
    throw new BadGatewayException('تعذر بدء الدفع عبر جيديا');
  }
  return { checkoutUrl: assertCheckoutUrl(intent.link, ['merchant.geidea.net'], '/payByLink/'), sessionId };
}

export function verifyHostedCourseCheckout(gateway: HostedCourseGateway, payload: unknown) {
  const data = asRecord(payload);
  const { key, secret } = credentials(gateway, false);
  if (gateway === 'EASYKASH') {
    const reference = stringField(data.customerReference);
    const txId = stringField(data.easykashRef);
    const signature = createHmac('sha512', secret).update([
      data.ProductCode, data.Amount, data.ProductType, data.PaymentMethod, data.status, data.easykashRef, data.customerReference,
    ].map(stringField).join('')).digest('hex');
    assertSignature(signature, data.signatureHash);
    if (data.status !== 'PAID') return null;
    if (!/^\d{14}$/.test(reference) || !/^\d{1,30}$/.test(txId)) throw new BadRequestException('مرجع الدفع غير صالح');
    return { reference, txId, amountCents: minorUnits(data.Amount), currency: 'EGP' };
  }

  const order = asRecord(data.order);
  const reference = stringField(order.merchantReferenceId);
  const txId = stringField(order.orderId);
  const amountCents = minorUnits(order.amount);
  const currency = stringField(order.currency);
  const status = stringField(order.status);
  const timestamp = stringField(data.timeStamp);
  if (!timestamp || !reference || !txId) throw new BadRequestException('بيانات الدفع غير مكتملة');
  const signature = createHmac('sha256', secret).update(
    [key, (amountCents / 100).toFixed(2), currency, txId, status, reference, timestamp].join(''),
  ).digest('base64');
  assertSignature(signature, data.signature);
  if (status.toLowerCase() !== 'success' && status.toLowerCase() !== 'paid') return null;
  if (data.responseCode !== '000' || data.detailedResponseCode !== '000') return null;
  return { reference, txId, amountCents, currency };
}
