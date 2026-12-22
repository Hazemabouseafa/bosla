// From the checkout root: docker compose -f docker-compose.prod.yml exec -T api node - < infrastructure/scripts/check-easykash.cjs
// Read-only comparison for the existing API image as well as the updated one.
// Never print credentials, transaction references, buyer data, uncensored replies or exception text.
'use strict';
const { randomInt } = require('node:crypto');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

function summarize({ httpStatus, data }, reference) {
  const text = JSON.stringify([data?.message, data?.error, data?.errors, data?.code,
    data?.description, data?.data?.message, typeof data === 'string' ? data : null]).slice(0, 4096);
  const row = data?.data ?? data;
  let result = 'UNCLASSIFIED_RESPONSE';
  if ([401, 403].includes(httpStatus) || /unauthorized|invalid (?:easykash )?api key/i.test(text)) {
    result = 'AUTH_REJECTED';
  } else if (httpStatus === 429 || httpStatus >= 500) {
    result = 'PROVIDER_UNAVAILABLE';
  } else if (/not[_ -]?found|does not exist|no transaction/i.test(text)) {
    result = 'NOT_FOUND';
  } else if (/customer[_ -]?reference.{0,100}(?:numeric|number|digits)/i.test(text)) {
    result = 'NUMERIC_REFERENCE_REQUIRED';
  } else if (/customer[_ -]?reference/i.test(text)) {
    result = 'REFERENCE_REJECTED';
  } else if (httpStatus === 200 && !data?.error && data?.success !== false && row?.easykashRef &&
    /^(NEW|PAID|DELIVERED|EXPIRED|FAILED|CANCELED|REFUNDED)$/i.test(String(row.status))) {
    result = row.customerReference != null && String(row.customerReference) !== reference
      ? 'REFERENCE_MISMATCH' : 'TRANSACTION_RETURNED';
  }
  return { httpStatus, result };
}

async function check() {
  const fromRoot = createRequire(resolve('package.json'));
  const { PrismaClient } = fromRoot('@bosla/db');
  const { EasykashClient } = fromRoot('./apps/api/dist/modules/membership/easykash.client.js');
  const db = new PrismaClient({ log: [] });
  try {
    const client = new EasykashClient(db);
    if (client.getBaseUrl() !== 'https://back.easykash.net') throw Error();
    const creds = await client.resolveRuntimeCredentials();
    if (!client.isConfigured(creds)) {
      console.log('CONFIG_NOT_AVAILABLE_IN_THIS_RUNTIME');
      process.exitCode = 2;
      return;
    }
    const query = { where: { provider: 'EASYKASH', providerSessionId: { not: null } },
      orderBy: { createdAt: 'desc' }, select: { providerSessionId: true, createdAt: true } };
    const sessions = await Promise.all([db.paymentTransaction.findFirst(query), db.orderPayment.findFirst(query)]);
    const previous = sessions.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt)
      .find(item => /^\d{4,20}$/.test(item.providerSessionId))?.providerSessionId;
    const requests = [['previousProbe', 'BOSLA-HEALTHCHECK-PROBE-0000'],
      ['numericProbe', String(randomInt(10 ** 13, 10 ** 14))]];
    if (previous) requests.push(['existingPayment', previous]);
    const report = { enabled: creds.isEnabled, hasPreviousPayment: Boolean(previous) };
    for (const [name, reference] of requests) {
      const summary = summarize(await client.inquirePayment(reference), reference);
      report[name] = summary;
      if (['AUTH_REJECTED', 'PROVIDER_UNAVAILABLE'].includes(summary.result)) break;
    }
    console.log(JSON.stringify(report));
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module || !process.argv[1] || process.argv[1] === '-') {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_NOT_CONFIGURED');
    process.exitCode = 2;
  } else check().catch(() => { console.error('INQUIRY_UNAVAILABLE'); process.exitCode = 1; });
}
module.exports = { summarize };
