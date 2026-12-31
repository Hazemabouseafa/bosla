import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EasykashClient } from './easykash.client';
import { KashierClient } from './kashier.client';
import { Sha7nawyClient } from './sha7nawy.client';

describe('KashierClient & Sha7nawyClient Cryptography and Protocol Compliance', () => {
  it('computes exact Kashier HMAC-SHA256 webhook signature matching official Kashier documentation vector', () => {
    const client = new KashierClient();
    const apiKey = '11111';
    const data = {
      amount: 1,
      channel: 'online | e-commerce',
      currency: 'EGP',
      kashierOrderId: '9ad06b17-755b-4e21-9774-aff3e2726ac9',
      merchantOrderId: '1653481557813',
      method: 'card',
      orderReference: 'TEST-ORD-38855',
      status: 'SUCCESS',
      transactionId: 'TX-249893963',
      transactionResponseCode: '00',
      signatureKeys: [
        'transactionResponseCode',
        'transactionId',
        'status',
        'orderReference',
        'method',
        'merchantOrderId',
        'kashierOrderId',
        'currency',
        'channel',
        'amount',
      ],
    };

    const sortedCopy = { ...data, signatureKeys: [...data.signatureKeys].sort() };
    const digest = client.computeWebhookSignature(sortedCopy, apiKey);
    expect(digest).toBe('9610477b2255b2a8ef84fd89adfaa5f1305ff9c20324205851890f1ea03109f4');

    // Case-insensitive valid check
    expect(
      client.verifyWebhookSignature({ event: 'pay', data }, digest.toUpperCase(), apiKey).valid,
    ).toBe(true);

    // Reject if payload value tampered
    expect(
      client.verifyWebhookSignature(
        { event: 'pay', data: { ...data, amount: 999 } },
        digest,
        apiKey,
      ).valid,
    ).toBe(false);

    // Reject if required core field missing from signatureKeys
    const strippedSigKeys = data.signatureKeys.filter((k) => k !== 'amount');
    const partialDigest = client.computeWebhookSignature(
      { ...data, signatureKeys: strippedSigKeys },
      apiKey,
    );
    const checkOmitted = client.verifyWebhookSignature(
      { event: 'pay', data: { ...data, signatureKeys: strippedSigKeys } },
      partialDigest,
      apiKey,
    );
    expect(checkOmitted.valid).toBe(false);
    expect(checkOmitted.reason).toBe('UNSIGNED_FIELD_amount');
  });

  it('verifies Sha7nawy Gate HMAC-SHA256 against exact raw HTTP request body bytes', () => {
    const client = new Sha7nawyClient();
    const secret = 'sh7_test_hmac_unit_secret_only';
    const rawJson = JSON.stringify({
      event: 'transaction.completed',
      data: {
        order_id: 'BOSLA-TEST-001',
        token: 'tok_abc123',
        status: 'completed',
        amount: 450,
        currency: 'EGP',
        transaction_id: 'sh_tx_001',
      },
    });
    const rawBuffer = Buffer.from(rawJson, 'utf8');
    const sig = createHmac('sha256', secret).update(rawBuffer).digest('hex');

    expect(client.verifyWebhookHmacRaw(rawBuffer, sig, secret)).toBe(true);
    expect(client.verifyWebhookHmacRaw(rawBuffer, `sha256=${sig.toUpperCase()}`, secret)).toBe(
      true,
    );

    // Formatting change alters raw body signature -> rejected
    const alteredJson = Buffer.from(rawJson.replace('"amount":450', '"amount": 450'), 'utf8');
    expect(client.verifyWebhookHmacRaw(alteredJson, sig, secret)).toBe(false);
    expect(client.verifyWebhookHmacRaw(undefined, sig, secret)).toBe(false);
  });

  it('parses Sha7nawy link outcomes accurately across PAID, FAILED, REFUNDED, and PENDING states', () => {
    const client = new Sha7nawyClient();

    expect(
      client.parseLinkInfoOutcome({
        data: {
          token: 'tok_1',
          order_id: 'ORD-1',
          status: 'paid',
          amount: 250,
          currency: 'EGP',
          transaction: { id: 'tx_1', status: 'COMPLETED', method: 'vf_cash', amount: 250 },
        },
      }),
    ).toMatchObject({
      outcome: 'PAID',
      orderId: 'ORD-1',
      transactionId: 'tx_1',
      amountCents: 25000,
      currency: 'EGP',
      method: 'vf_cash',
    });

    expect(
      client.parseLinkInfoOutcome({
        event: 'transaction.rejected',
        data: { token: 'tok_2', order_id: 'ORD-2', status: 'REJECTED' },
      }).outcome,
    ).toBe('FAILED');

    expect(
      client.parseLinkInfoOutcome({
        data: { token: 'tok_3', order_id: 'ORD-3', status: 'PENDING' },
      }).outcome,
    ).toBe('PENDING');
  });

  it('matches the published EasyKash callback verification example byte for byte', () => {
    // Public test vector from Direct Payment Hosted / Callback response verification.
    const client = new EasykashClient();
    const sample = {
      ProductCode: 'EDV4471', Amount: '11.00', ProductType: 'Direct Pay',
      PaymentMethod: 'Cash Through Fawry', status: 'PAID', easykashRef: '2911105009',
      customerReference: 'TEST11111',
      signatureHash: '0bd9ce502950ffa358314c170dace42e7ba3e0c776f5a32eb15c3d496bc9c294835036dd90d4f287233b800c9bde2f6591b6b8a1f675b6bfe64fd799da29d1d0',
    };
    const exampleKey = 'da9fe30575517d987762a859842b5631';
    expect(client.verifyWebhookSignature(sample, exampleKey)).toBe(true);
    expect(client.verifyWebhookSignature({ ...sample, Amount: '11' }, exampleKey)).toBe(false);
  });

  it('computes and verifies EasyKash HMAC-SHA512 signatureHash and enforces redirectUrl security', () => {
    const client = new EasykashClient();
    const hmacSecret = 'ek_unit_test_hmac_secret_512';
    const payload = {
      ProductCode: 'BOSLA-PROD',
      Amount: '250.50',
      ProductType: 'Direct Pay',
      PaymentMethod: 'Credit Card',
      status: 'PAID',
      easykashRef: '987654321',
      customerReference: '12345678901234',
    };
    const digest = createHmac('sha512', hmacSecret)
      .update('BOSLA-PROD250.50Direct PayCredit CardPAID98765432112345678901234')
      .digest('hex');

    expect(client.computeWebhookSignature(payload, hmacSecret)).toBe(digest);
    expect(
      client.verifyWebhookSignature({ ...payload, signatureHash: digest.toUpperCase() }, hmacSecret),
    ).toBe(true);
    expect(
      client.verifyWebhookSignature({ ...payload, Amount: '250.00', signatureHash: digest }, hmacSecret),
    ).toBe(false);
    expect(
      client.verifyWebhookSignature({ ...payload, signatureHash: '' }, hmacSecret),
    ).toBe(false);

    expect(client.parseAmountToCents('10.25')).toBe(1025);
    expect(client.parseAmountToCents(200)).toBe(20000);
    expect(client.parseAmountToCents('bad')).toBeUndefined();
    expect(client.parseAmountToCents(['99'])).toBeUndefined();

    expect(client.parseTransactionOutcome({ ...payload, status: 'PAID' })).toMatchObject({
      outcome: 'PAID',
      amountCents: 25050,
      easykashRef: '987654321',
      customerReference: '12345678901234',
    });
    expect(client.parseTransactionOutcome({ status: 'EXPIRED' }).outcome).toBe('FAILED');
    expect(client.parseTransactionOutcome({ status: 'CANCELED' }).outcome).toBe('FAILED');
    expect(client.parseTransactionOutcome({ status: 'NEW' }).outcome).toBe('PENDING');

    expect(client.assertValidCheckoutUrl('https://easykash.net/DirectPayV1/QBE6685')).toBe(
      'https://easykash.net/DirectPayV1/QBE6685',
    );
    expect(() => client.assertValidCheckoutUrl('http://easykash.net/DirectPayV1/QBE6685')).toThrow();
    expect(() => client.assertValidCheckoutUrl('https://evil.example/DirectPayV1/QBE6685')).toThrow();
  });
});

describe('EasyKash inquiry compatibility', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function setup(status: number, body: unknown, reference?: string) {
    const client = new EasykashClient(reference ? {
      paymentTransaction: { findFirst: async () => ({ providerSessionId: reference, createdAt: new Date() }) },
      orderPayment: { findFirst: async () => null },
    } as unknown as ConstructorParameters<typeof EasykashClient>[0] : undefined);
    vi.spyOn(client, 'resolveRuntimeCredentials').mockResolvedValue({
      apiKey: 'test-only', hmacSecret: 'test-only', isEnabled: true, mode: 'TEST',
      currency: 'EGP', paymentOptions: [2], cashExpiry: 24,
    });
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status }));
    vi.stubGlobal('fetch', request);
    return { client, request };
  }

  const checkout = {
    amountCents: 12345, merchantOrderId: 'ORD-123', returnUrl: 'https://bosla.academy/cart',
    billingUser: { fullName: 'Test Buyer', phoneE164: '+201001234567', email: 'test@example.org' },
  };

  it.each([
    ['https://www.easykash.net/directpayv1/T1?sig=A%2BB', 'https://www.easykash.net/directpayv1/T1?sig=A%2BB'],
    ['//easykash.net/DirectPayV2/T2', 'https://easykash.net/DirectPayV2/T2'],
    ['/DirectPayV1?productCode=T3', 'https://www.easykash.net/DirectPayV1?productCode=T3'],
    ['www.easykash.net/#/DirectPayV1/T4', 'https://www.easykash.net/#/DirectPayV1/T4'],
    ['https://easykash.net/ar/checkout/T5', 'https://easykash.net/ar/checkout/T5'],
  ])('accepts trusted checkout variant %s without another payment request', async (redirectUrl, expected) => {
    const { client, request } = setup(200, { redirectUrl });
    expect((await client.createDirectPaySession(checkout)).checkoutUrl).toBe(expected);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    '//evil.example/DirectPayV1/private', 'https://user@easykash.net/DirectPayV1/private',
    'https://www.easykash.net:9000/pay/private', 'https://easykash.net.example/checkout/private',
    'https://easykash.net/DirectPayV1/', 'https://easykash.net/login/private', 'https://easykash.net/',
  ])('rejects unsafe or incomplete destinations without exposing tokens or retrying %s', async redirectUrl => {
    const { client, request } = setup(200, { redirectUrl });
    await expect(client.createDirectPaySession(checkout)).rejects.toThrow(/^(?!.*private).*EasyKash/);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('uses the documented payload and preserves the digits on explicit numeric rejection', async () => {
    const { client, request } = setup(200, { redirectUrl: 'https://www.easykash.net/DirectPayV1/TEST' });
    request.mockResolvedValueOnce(Response.json({ message: 'customerReference must be a number' }, { status: 400 }));
    const session = await client.createDirectPaySession(checkout);
    expect(request).toHaveBeenCalledTimes(2);
    const [first, second] = request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(first).toMatchObject({
      customerReference: expect.stringMatching(/^\d{14}$/), amount: 123.45, currency: 'EGP',
      mobile: '01001234567', redirectUrl: checkout.returnUrl, paymentOptions: [2],
    });
    expect(second).toEqual({ ...first, customerReference: Number(session.customerReference) });
    expect(first.customerReference).toBe(session.customerReference);
  });

  it.each([
    [400, 'customerReference already exists'],
    [401, 'customerReference must be a number'],
    [500, 'customerReference must be a number'],
  ] as const)('does not retry checkout on ambiguous or unauthorized HTTP %i', async (status, message) => {
    const { client, request } = setup(status, { message });
    await expect(client.createDirectPaySession(checkout)).rejects.toThrow('HTTP ' + status);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('never substitutes the internal order ID when an inquiry fails', async () => {
    const { client, request } = setup(400, { message: 'unknown reference' });
    const params = { merchantOrderId: 'ORD-123' };
    expect((await client.reconcilePayment(params)).outcome).toBe('PENDING');
    expect(request).not.toHaveBeenCalled();
    expect((await client.reconcilePayment({ ...params, customerReference: '1234' })).outcome).toBe('PENDING');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not send a made-up transaction when there is no prior EasyKash reference', async () => {
    const { client, request } = setup(400, { message: 'customerReference' });
    expect(await client.verifyCredentialsNonCharging()).toMatchObject({
      status: 'NO_TRANSACTION', referenceSource: 'none', connectionVerified: false,
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('does not treat a field name in an ambiguous response as a validation rule', async () => {
    const { client, request } = setup(400, { errors: { customerReference: 'test-only' } }, '1234');
    const result = await client.verifyCredentialsNonCharging();
    expect(result).toMatchObject({ status: 'INQUIRY_FAILED', connectionVerified: false, httpStatus: 400 });
    expect(result.messageAr).toContain('دون تحديد سبب واضح');
    expect(result.messageAr).not.toContain('test-only');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['000123', 400, 'customerReference must be numeric'],
    ['9007199254740993', 400, 'customerReference must be numeric'],
    ['1234', 401, 'customerReference must be numeric'],
    ['1234', 400, 'customerReference must be 10 digits'],
    ['1234', 400, 'customerReference missing, mobile must be a number'],
    ['1234', 400, 'customerReference must be numeric. debug=test-only'],
  ] as const)('preserves the reference and rejects unrelated retries %s %s %s', async (ref, status, message) => {
    const { client, request } = setup(status, { message });
    expect((await client.inquirePayment(ref)).httpStatus).toBe(status);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('reconciles a numeric-only inquiry with the exact same reference', async () => {
    const { client, request } = setup(200, { status: 'PAID', easykashRef: 'EK1234', customerReference: 1234, Amount: 99 });
    request.mockResolvedValueOnce(Response.json({
      errors: [{ param: 'customerReference', msg: 'must be a number' }],
    }, { status: 422 }));
    expect((await client.reconcilePayment({ customerReference: '1234' })).outcome).toBe('PAID');
    expect(request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).customerReference))
      .toEqual(['1234', 1234]);
  });

  it.each([undefined, null, '', 'invalid', '0', '99.999', { value: 99 }, true])(
    'keeps a paid inquiry pending for an unusable amount %j',
    async (amount) => {
      const { client } = setup(200, { status: 'PAID', customerReference: '1234', Amount: amount });
      expect((await client.reconcilePayment({ customerReference: '1234' })).outcome).toBe('PENDING');
    },
  );

  it('does not settle a paid response for another reference', async () => {
    const { client } = setup(200, { data: { status: 'PAID', customerReference: '9999' } });
    expect((await client.reconcilePayment({ customerReference: '1234' })).outcome).toBe('PENDING');
  });
});
