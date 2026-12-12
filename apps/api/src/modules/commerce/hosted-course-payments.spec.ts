import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createHostedCourseCheckout, listHostedCourseGateways, verifyHostedCourseCheckout } from './hosted-course-payments';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('exposes hosted gateways only after explicitly enabling and configuring them', () => {
  vi.stubEnv('GEIDEA_CHECKOUT_ENABLED', 'false');
  vi.stubEnv('EASYKASH_CHECKOUT_ENABLED', 'true');
  vi.stubEnv('EASYKASH_API_KEY', 'test-key');
  vi.stubEnv('EASYKASH_HMAC_SECRET', '');
  expect(listHostedCourseGateways()).toEqual([]);
  vi.stubEnv('EASYKASH_HMAC_SECRET', 'test-secret');
  expect(listHostedCourseGateways()).toEqual(['EASYKASH']);
});

it('rejects modified EasyKash amounts and settles only signed paid callbacks', () => {
  vi.stubEnv('EASYKASH_API_KEY', 'test-key');
  vi.stubEnv('EASYKASH_HMAC_SECRET', 'test-secret');
  const payload = {
    ProductCode: 'PRODUCT', Amount: '10.25', ProductType: 'Quick Payment',
    PaymentMethod: 'Credit Card', status: 'PAID', easykashRef: '1234', customerReference: '12345678901234',
    signatureHash: createHmac('sha512', 'test-secret')
      .update('PRODUCT10.25Quick PaymentCredit CardPAID123412345678901234').digest('hex'),
  };
  expect(verifyHostedCourseCheckout('EASYKASH', payload)).toEqual({
    reference: '12345678901234', txId: '1234', amountCents: 1025, currency: 'EGP',
  });
  expect(() => verifyHostedCourseCheckout('EASYKASH', { ...payload, Amount: '10.24' })).toThrow();
});

it('rejects Geidea callbacks for which signed currency or order details were modified', () => {
  vi.stubEnv('GEIDEA_PUBLIC_KEY', 'public-key');
  vi.stubEnv('GEIDEA_API_PASSWORD', 'test-secret');
  const order = { amount: 15.5, currency: 'EGP', orderId: 'gateway-order', status: 'Success', merchantReferenceId: 'ORD-1' };
  const timeStamp = '2026-12-11T12:00:00Z';
  const payload = {
    order, timeStamp, responseCode: '000', detailedResponseCode: '000',
    signature: createHmac('sha256', 'test-secret')
      .update('public-key15.50EGPgateway-orderSuccessORD-1' + timeStamp).digest('base64'),
  };
  expect(verifyHostedCourseCheckout('GEIDEA', payload)).toMatchObject({ amountCents: 1550, reference: 'ORD-1' });
  expect(() => verifyHostedCourseCheckout('GEIDEA', { ...payload, order: { ...order, currency: 'USD' } })).toThrow();
});


it('preserves the international amount and currency and requires USD enablement', async () => {
  vi.stubEnv('GEIDEA_CHECKOUT_ENABLED', 'true');
  vi.stubEnv('GEIDEA_PUBLIC_KEY', 'test-key');
  vi.stubEnv('GEIDEA_API_PASSWORD', 'test-secret');
  vi.stubEnv('GEIDEA_USD_ENABLED', 'false');
  const request = {
    gateway: 'GEIDEA' as const,
    currency: 'USD' as const,
    amountCents: 4375,
    reference: 'ORD-USD',
    orderNumber: 'ORD-USD',
    publicOrigin: 'https://academy.example',
    fullName: 'Test Student',
    email: 'student@example.test',
  };
  const fetchMock = vi.fn().mockResolvedValue(Response.json({
    responseCode: '000',
    paymentIntent: {
      paymentIntentId: '10000000-0000-4000-8000-000000000567',
      link: 'https://merchant.geidea.net/payByLink/test',
    },
  }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(createHostedCourseCheckout(request)).rejects.toThrow();
  expect(fetchMock).not.toHaveBeenCalled();
  vi.stubEnv('GEIDEA_USD_ENABLED', 'true');
  await createHostedCourseCheckout(request);
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
    amount: 43.75,
    currency: 'USD',
    eInvoiceDetails: { subtotal: 43.75, grandTotal: 43.75 },
  });
});
