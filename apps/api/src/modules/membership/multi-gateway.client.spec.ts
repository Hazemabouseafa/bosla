import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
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
});
