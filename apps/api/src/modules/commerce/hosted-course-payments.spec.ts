import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { listHostedCourseGateways, verifyHostedCourseCheckout } from './hosted-course-payments';

afterEach(() => vi.unstubAllEnvs());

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
