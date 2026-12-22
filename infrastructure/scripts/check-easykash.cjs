// From the checkout root: docker compose -f docker-compose.prod.yml exec -T api node - < infrastructure/scripts/check-easykash.cjs
// Run against the rebuilt API. Use the exact read-only probe from the admin panel.
// Never print credentials, transaction references, buyer data, uncensored replies or exception text.
'use strict';
const { createRequire } = require('node:module');
const { resolve } = require('node:path');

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
    const { status, connectionVerified, referenceSource, httpStatus, messageAr } =
      await client.verifyCredentialsNonCharging();
    console.log(JSON.stringify({ enabled: creds.isEnabled, status, connectionVerified,
      referenceSource, httpStatus, messageAr }));
    if (!connectionVerified) process.exitCode = 1;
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
