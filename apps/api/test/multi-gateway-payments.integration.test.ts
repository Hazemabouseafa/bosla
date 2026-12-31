import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma.service';
import { configureApp } from '../src/main';
import { KashierClient } from '../src/modules/membership/kashier.client';
import {
  applySqlMigrationsSafely,
  reserveIsolatedPort,
  teardownIsolatedTestEnv,
} from './isolated-pg.helper';

const execFileAsync = promisify(execFile);

async function loginPhone(app: INestApplication, phoneNumber: string, password: string) {
  const agent = request.agent(app.getHttpServer());
  const res = await agent
    .post('/api/v1/auth/login/phone')
    .send({ phoneNumber, countryCode: '+20', password })
    .expect(201);
  return {
    agent,
    csrf: res.body.csrfToken as string,
    user: res.body.user as { id: string; role: string; fullName: string },
  };
}

describe('BOSLA Multi-Gateway Payments (Paymob + Kashier v3 + Sha7nawy v2) & Hero Cache Invalidation', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let app: INestApplication;
  let prisma: PrismaService;
  let dbPort = 54391;

  let kashierServer: http.Server;
  let sha7nawyServer: http.Server;
  let easykashServer: http.Server;
  const kashierState = {
    expectedTestSecret: 'ksk_test_mock_secret_9001',
    expectedTestApiKey: 'kap_test_mock_api_9001',
    expectedMerchantId: 'MID-BOSLA-9001',
    sessions: new Map<string, any>(),
    orders: new Map<string, any>(),
    sessionRequests: [] as any[],
  };
  const sha7nawyState = {
    unavailable: false,
    expectedPublicKey: 'sh7_pub_mock_9002',
    expectedSecretKey: 'sh7_sec_mock_9002',
    expectedAppName: 'BOSLA-Academy-Test',
    links: new Map<string, any>(),
    linkRequests: [] as any[],
    parallelDirectPaymentCalls: 0,
  };
  const easykashState = {
    expectedApiKey: 'ek_api_mock_9003',
    expectedHmacSecret: 'ek_hmac_mock_9003',
    transactions: new Map<string, any>(),
    payRequests: [] as any[],
    inquireRequests: [] as any[],
    inquiryFailure: false,
    rejectMobile: false,
    numericOnly: false,
  };

  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    // 1. Start mock Kashier HTTP v3 server
    kashierServer = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const bodyRaw = Buffer.concat(chunks).toString('utf8');
        const body = bodyRaw ? JSON.parse(bodyRaw) : {};
        const auth = req.headers.authorization || '';
        const apiKey = req.headers['api-key'] || '';

        if (auth !== kashierState.expectedTestSecret) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Invalid secret key' }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/v3/payment/sessions') {
          if (apiKey !== kashierState.expectedTestApiKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Invalid api-key' }));
            return;
          }
          kashierState.sessionRequests.push(body);
          const sessionId = `ks_sess_${Date.now()}_${kashierState.sessionRequests.length}`;
          const sessionUrl = `${url.origin}/pay/${sessionId}`;
          kashierState.sessions.set(sessionId, {
            sessionId,
            status: 'CREATED',
            merchantId: body.merchantId,
            merchantOrderId: body.order,
            amount: Number(body.amount),
            currency: body.currency,
            method: 'card',
            orderId: `ko_${body.order}`,
            history: [],
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              _id: sessionId,
              status: 'CREATED',
              merchantId: body.merchantId,
              sessionUrl,
              paymentParams: { order: body.order, amount: body.amount, currency: body.currency },
            }),
          );
          return;
        }

        if (req.method === 'GET' && url.pathname.startsWith('/v3/payment/sessions/') && url.pathname.endsWith('/payment')) {
          const sessionId = decodeURIComponent(url.pathname.split('/')[4] || '');
          const sess = kashierState.sessions.get(sessionId);
          if (!sess) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Not found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'success', data: sess }));
          return;
        }

        if (req.method === 'GET' && url.pathname === '/v3/orders') {
          const search = url.searchParams.get('search') || '';
          const found = kashierState.orders.get(search);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              status: 'SUCCESS',
              data: found ? [found] : [],
            }),
          );
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => kashierServer.listen(0, '127.0.0.1', resolve));
    const kashierPort = (kashierServer.address() as any).port;

    // 2. Start mock Sha7nawy HTTP v2 server
    sha7nawyServer = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const bodyRaw = Buffer.concat(chunks).toString('utf8');
        const body = bodyRaw ? JSON.parse(bodyRaw) : {};
        const auth = req.headers.authorization || '';

        if (url.pathname === '/api/v2/payment/create') {
          sha7nawyState.parallelDirectPaymentCalls += 1;
          res.writeHead(500);
          res.end(JSON.stringify({ error: 'Must NOT call /payment/create alongside payment-link' }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/v2/payment-link/create') {
          if (auth !== sha7nawyState.expectedPublicKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Unauthorized public key' }));
            return;
          }
          sha7nawyState.linkRequests.push({ headers: req.headers, body });
          const token = `sh7_tok_${Date.now()}_${sha7nawyState.linkRequests.length}`;
          const linkUrl = `${url.origin}/link/${token}`;
          const rec = {
            token,
            order_id: body.order_id,
            amount: body.amount,
            currency: 'EGP',
            status: 'pending',
            payment_url: linkUrl,
          };
          sha7nawyState.links.set(token, rec);
          sha7nawyState.links.set(String(body.order_id), rec);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, data: rec }));
          return;
        }

        if (req.method === 'GET' && url.pathname.startsWith('/api/v2/payment-link/info/')) {
          if (auth !== sha7nawyState.expectedSecretKey) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Unauthorized secret key' }));
            return;
          }
          const key = decodeURIComponent(url.pathname.replace('/api/v2/payment-link/info/', ''));
          if (sha7nawyState.unavailable) {
            res.writeHead(503);
            res.end();
            return;
          }
          const found = sha7nawyState.links.get(key);
          if (!found) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Link not found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, data: found }));
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => sha7nawyServer.listen(0, '127.0.0.1', resolve));
    const sha7nawyPort = (sha7nawyServer.address() as any).port;

    // 2b. Start mock EasyKash HTTP DirectPayV1 + Inquire server
    easykashServer = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const bodyRaw = Buffer.concat(chunks).toString('utf8');
        const body = bodyRaw ? JSON.parse(bodyRaw) : {};
        const auth = req.headers.authorization || '';

        if (auth !== easykashState.expectedApiKey) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Invalid EasyKash API Key' }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/directpayv1/pay') {
          if (easykashState.rejectMobile) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Invalid mobile PRIVATE_DATA' }));
            return;
          }
          easykashState.payRequests.push(body);
          const ref = String(body.customerReference || '');
          const token = `EK${Date.now()}${easykashState.payRequests.length}`;
          const rec = {
            ProductCode: 'BOSLA-DIRECT',
            Amount: String(body.amount),
            ProductType: 'Direct Pay',
            PaymentMethod: 'Credit Card',
            status: 'NEW',
            easykashRef: String(1000000 + easykashState.payRequests.length),
            customerReference: ref,
            redirectUrl: `https://www.easykash.net/directpayv1/${token}`,
          };
          easykashState.transactions.set(ref, rec);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ redirectUrl: rec.redirectUrl }));
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/cash-api/inquire') {
          easykashState.inquireRequests.push(body);
          const ref = String(body.customerReference || '');
          if (easykashState.inquiryFailure || (easykashState.numericOnly && typeof body.customerReference === 'string')) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'customerReference must be numeric', debug: auth }));
            return;
          }
          const found = easykashState.transactions.get(ref);
          if (!found) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ message: 'Reference not found', debug: auth }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(found));
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => easykashServer.listen(0, '127.0.0.1', resolve));
    const easykashPort = (easykashServer.address() as any).port;

    // 3. Boot isolated PostgreSQL + AppModule with rawBody enabled
    dbPort = await reserveIsolatedPort(54391);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-multi-gw-'));
    const pgDir = path.join(tmpDir, 'pg-data');

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_gw',
      password: 'bosla_gw_password',
      port: dbPort,
      persistent: false,
      postgresFlags: ['-c', 'shared_buffers=12MB', '-c', 'max_connections=30'],
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_multi_gw_db');

    const dbUrl = `postgresql://bosla_gw:bosla_gw_password@127.0.0.1:${dbPort}/bosla_multi_gw_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_gw_cookie_secret_64_characters_minimum_required_here';
    process.env.SESSION_SECRET = 'bosla_gw_session_secret_64_characters_minimum_required_here';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_gw_recovery_pepper_64_characters_minimum_required_here';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_gw_playback_secret_64_characters_minimum_required_here';
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = 'bosla_gw_master_aes_256_gcm_key_2026_test';
    process.env.PAYMOB_MODE = 'sandbox';
    process.env.PAYMOB_HMAC_SECRET = 'bosla_gw_paymob_hmac_secret';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.API_URL = 'http://127.0.0.1:4100';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000';
    process.env.MEDIA_ROOT = path.join(tmpDir, 'media');
    process.env.KASHIER_TEST_BASE_URL = `http://127.0.0.1:${kashierPort}`;
    process.env.KASHIER_LIVE_BASE_URL = `http://127.0.0.1:${kashierPort}`;
    process.env.SHA7NAWY_BASE_URL = `http://127.0.0.1:${sha7nawyPort}`;
    process.env.EASYKASH_BASE_URL = `http://127.0.0.1:${easykashPort}`;

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    await applySqlMigrationsSafely(
      pg,
      'bosla_multi_gw_db',
      path.join(repoRoot, 'packages/db/prisma/migrations'),
    );

    const seedPath = path.join(repoRoot, 'packages/db/prisma/seed.ts');
    const tsxBin = path.join(
      repoRoot,
      'node_modules/.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );
    await execFileAsync(tsxBin, [seedPath], {
      env: { ...process.env, DATABASE_URL: dbUrl },
      shell: process.platform === 'win32',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    admin = await loginPhone(app, '+201000000001', 'BoslaAdmin#2026');
    await prisma.user.update({
      where: { phoneE164: '+201000000201' },
      data: { status: 'ACTIVE' },
    });
    student = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');
  }, 150_000);

  afterAll(async () => {
    await new Promise<void>((r) => kashierServer?.close(() => r()));
    await new Promise<void>((r) => sha7nawyServer?.close(() => r()));
    await new Promise<void>((r) => easykashServer?.close(() => r()));
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  }, 60_000);

  it('keeps Kashier & Sha7nawy disabled by default, verifies AR/EN hero cache-busted defaults, enforces RBAC, encrypts & preserves secrets on blank save, and separates saved vs connection-verified', async () => {
    // Hero Live Editor AR & EN defaults both return versioned hero assets
    for (const loc of ['ar', 'en']) {
      const layoutRes = await request(app.getHttpServer())
        .get(`/api/v1/catalog/live-layout?pageKey=home&locale=${loc}`)
        .expect(200);
      expect(layoutRes.body.layout.hero.heroVideoDesktopUrl).toBe(
        '/videos/bosla-door-hero-desktop.mp4?v=20261202',
      );
      expect(layoutRes.body.layout.hero.heroVideoMobileUrl).toBe(
        '/videos/bosla-door-hero-mobile.mp4?v=20261202',
      );
      expect(layoutRes.body.layout.hero.heroImage1Url).toBe(
        '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
      );
    }

    // Student is rejected from admin payment gateways config
    await student.agent.get('/api/v1/admin/payments/gateways').expect(403);

    // Public checkout shows Paymob ONLY when Kashier & Sha7nawy are disabled
    const pubBefore = await request(app.getHttpServer()).get('/api/v1/payments/config').expect(200);
    expect(pubBefore.body.activeGateways.map((g: any) => g.id)).toEqual(['PAYMOB']);

    // Direct checkout targeting disabled Kashier gateway MUST fail cleanly
    const plan = await prisma.membershipPlan.findFirst({ where: { isActive: true } });
    expect(plan).toBeTruthy();
    await student.agent
      .post('/api/v1/memberships/checkout')
      .set('X-CSRF-Token', student.csrf)
      .send({ planId: plan!.id, gateway: 'KASHIER' })
      .expect(400);

    // Save wrong secret first -> saved (not verified), test connection reports AUTH_FAILED
    const badSave = await admin.agent
      .put('/api/v1/admin/payments/gateways/kashier')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: false,
        mode: 'TEST',
        currency: 'EGP',
        allowedMethods: 'card,wallet',
        testMerchantId: kashierState.expectedMerchantId,
        testApiKey: kashierState.expectedTestApiKey,
        testSecretKey: 'wrong_secret_should_401',
      })
      .expect(200);
    expect(badSave.body.lastVerifyStatus).toBe('SAVED_UNVERIFIED');
    expect(JSON.stringify(badSave.body)).not.toContain(kashierState.expectedTestApiKey);
    expect(JSON.stringify(badSave.body)).not.toContain('wrong_secret_should_401');

    const badVerify = await admin.agent
      .post('/api/v1/admin/payments/gateways/kashier/verify')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(badVerify.body.status).toBe('AUTH_FAILED');
    expect(badVerify.body.connectionVerified).toBe(false);

    // Save valid Kashier credentials + verify non-charging -> READY
    await admin.agent
      .put('/api/v1/admin/payments/gateways/kashier')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        mode: 'TEST',
        currency: 'EGP',
        allowedMethods: 'card,wallet',
        testMerchantId: kashierState.expectedMerchantId,
        testApiKey: kashierState.expectedTestApiKey,
        testSecretKey: kashierState.expectedTestSecret,
      })
      .expect(200);

    // Saving with EMPTY secret strings MUST preserve existing encrypted secrets
    const emptyResave = await admin.agent
      .put('/api/v1/admin/payments/gateways/kashier')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        mode: 'TEST',
        currency: 'EGP',
        allowedMethods: 'card',
        testMerchantId: kashierState.expectedMerchantId,
        testApiKey: '',
        testSecretKey: '',
      })
      .expect(200);
    expect(emptyResave.body.hasTestApiKey).toBe(true);
    expect(emptyResave.body.hasTestSecretKey).toBe(true);

    const kashierDb = await prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'KASHIER' },
    });
    expect(kashierDb!.testApiKeyEnc?.startsWith('enc:v1:')).toBe(true);
    expect(kashierDb!.testSecretKeyEnc?.startsWith('enc:v1:')).toBe(true);

    const kVerify = await admin.agent
      .post('/api/v1/admin/payments/gateways/kashier/verify')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(kVerify.body.status).toBe('READY');
    expect(kVerify.body.connectionVerified).toBe(true);

    // Save & verify Sha7nawy credentials (both Public Key & Secret Key encrypted in DB)
    const shaSave = await admin.agent
      .put('/api/v1/admin/payments/gateways/sha7nawy')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        mode: 'LIVE',
        currency: 'EGP',
        appName: sha7nawyState.expectedAppName,
        methods: ['vf_cash', 'or_cash'],
        publicKey: sha7nawyState.expectedPublicKey,
        secretKey: sha7nawyState.expectedSecretKey,
      })
      .expect(200);
    expect(shaSave.body.hasPublicKey).toBe(true);
    expect(shaSave.body.hasSecretKey).toBe(true);
    expect(JSON.stringify(shaSave.body)).not.toContain(sha7nawyState.expectedPublicKey);
    expect(JSON.stringify(shaSave.body)).not.toContain(sha7nawyState.expectedSecretKey);

    const shaDb = await prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'SHA7NAWY' },
    });
    expect(shaDb!.livePublicKey).toBeNull();
    expect(shaDb!.liveApiKeyEnc?.startsWith('enc:v1:')).toBe(true);
    expect(shaDb!.liveSecretKeyEnc?.startsWith('enc:v1:')).toBe(true);

    sha7nawyState.unavailable = true;
    const offline = await admin.agent.post('/api/v1/admin/payments/gateways/sha7nawy/verify')
      .set('X-CSRF-Token', admin.csrf).expect(201);
    expect(offline.body.connectionVerified).toBe(false);
    const unavailable = await request(app.getHttpServer()).get('/api/v1/payments/config').expect(200);
    expect(JSON.stringify(unavailable.body)).not.toContain('SHA7NAWY');
    sha7nawyState.unavailable = false;
    const shaVerify = await admin.agent
      .post('/api/v1/admin/payments/gateways/sha7nawy/verify')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(shaVerify.body.connectionVerified).toBe(true);

    // Now all 3 enabled & verified gateways appear in public config
    const pubAll = await request(app.getHttpServer()).get('/api/v1/payments/config').expect(200);
    expect(pubAll.body.activeGateways.map((g: any) => g.id)).toEqual([
      'PAYMOB',
      'KASHIER',
      'SHA7NAWY',
    ]);
  });

  it('completes Kashier Membership checkout via signed webhook, rejects tampered webhooks/amounts/merchants, deduplicates repeats, flags duplicate paid attempts without extending days, and supports browser-close reconciliation', async () => {
    const kashierHelper = new KashierClient();
    const plan = await prisma.membershipPlan.findFirst({ where: { isActive: true } });

    // 1. Initiate Kashier checkout -> creates session on mock Kashier API, tx stays PENDING
    const initRes = await student.agent
      .post('/api/v1/memberships/checkout')
      .set('X-CSRF-Token', student.csrf)
      .send({ planId: plan!.id, gateway: 'KASHIER', locale: 'ar' })
      .expect(201);
    expect(initRes.body.provider).toBe('KASHIER');
    expect(initRes.body.checkoutUrl).toContain('/pay/');
    const merchantOrderId = initRes.body.merchantOrderId;

    const txInit = await prisma.paymentTransaction.findUnique({ where: { merchantOrderId } });
    expect(txInit!.status).toBe('PENDING');
    expect(txInit!.provider).toBe('KASHIER');

    // Clear previous subscriptions for deterministic assertion on duration days
    await prisma.subscription.deleteMany({ where: { userId: student.user.id } });

    const baseData = {
      amount: (plan!.priceCents / 100).toFixed(2),
      currency: 'EGP',
      kashierOrderId: `ko_${merchantOrderId}`,
      merchantId: kashierState.expectedMerchantId,
      merchantOrderId,
      method: 'card',
      status: 'SUCCESS',
      transactionId: `ktx_1_${merchantOrderId}`,
      signatureKeys: ['amount', 'currency', 'kashierOrderId', 'merchantId', 'merchantOrderId', 'method', 'status', 'transactionId'],
    };

    // 2. Reject invalid HMAC signature
    await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', '0000000000000000')
      .send({ event: 'pay', data: baseData })
      .expect(401);

    // 3. Reject amount mismatch even if validly signed by forged amount
    const wrongAmtData = { ...baseData, amount: '1.00', transactionId: 'ktx_wrong_amt' };
    const wrongAmtSig = kashierHelper.computeWebhookSignature(
      wrongAmtData,
      kashierState.expectedTestApiKey,
    );
    await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', wrongAmtSig)
      .send({ event: 'pay', data: wrongAmtData })
      .expect(400);

    // 4. Reject merchantId mismatch
    const wrongMidData = {
      ...baseData,
      merchantId: 'MID-OTHER-999',
      transactionId: 'ktx_wrong_mid',
    };
    const wrongMidSig = kashierHelper.computeWebhookSignature(
      wrongMidData,
      kashierState.expectedTestApiKey,
    );
    await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', wrongMidSig)
      .send({ event: 'pay', data: wrongMidData })
      .expect(400);

    // 5. Deliver genuine signed Kashier webhook -> activates subscription ONCE
    const validSig = kashierHelper.computeWebhookSignature(
      baseData,
      kashierState.expectedTestApiKey,
    );
    const okHook = await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', validSig)
      .send({ event: 'pay', data: baseData })
      .expect(200);
    expect(okHook.body.status).toBe('PAID');

    const subCount1 = await prisma.subscription.count({ where: { userId: student.user.id } });
    expect(subCount1).toBe(1);

    // 6. Duplicate webhook delivery -> idempotent no-op
    const dupHook = await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', validSig)
      .send({ event: 'pay', data: baseData })
      .expect(200);
    expect(dupHook.body.deduplicated).toBe(true);
    expect(await prisma.subscription.count({ where: { userId: student.user.id } })).toBe(1);

    // 7. DIFFERENT paid attempt on same paid transaction -> flags duplicatePaymentDetected WITHOUT double grant!
    const secondAttemptData = {
      ...baseData,
      transactionId: `ktx_2_duplicate_${merchantOrderId}`,
    };
    const secondAttemptSig = kashierHelper.computeWebhookSignature(
      secondAttemptData,
      kashierState.expectedTestApiKey,
    );
    const secondHookRes = await request(app.getHttpServer())
      .post('/api/v1/payments/kashier/webhook')
      .set('x-kashier-signature', secondAttemptSig)
      .send({ event: 'pay', data: secondAttemptData })
      .expect(200);
    expect(secondHookRes.body.duplicatePaidAttemptFlagged).toBe(true);
    expect(await prisma.subscription.count({ where: { userId: student.user.id } })).toBe(1);

    const txAfterDup = await prisma.paymentTransaction.findUnique({ where: { merchantOrderId } });
    expect(txAfterDup!.duplicatePaymentDetected).toBe(true);

    // 8. Browser close recovery test: start second checkout, mark PAID on mock Kashier API WITHOUT sending webhook, poll status -> auto-settles!
    const init2 = await student.agent
      .post('/api/v1/memberships/checkout')
      .set('X-CSRF-Token', student.csrf)
      .send({ planId: plan!.id, gateway: 'KASHIER' })
      .expect(201);
    const tx2 = await prisma.paymentTransaction.findUnique({
      where: { merchantOrderId: init2.body.merchantOrderId },
    });
    const sessObj = kashierState.sessions.get(tx2!.providerSessionId!);
    sessObj.status = 'CAPTURED';
    sessObj.history = [{ transactionId: `ktx_reconcile_${init2.body.merchantOrderId}` }];

    const pollRes = await student.agent
      .get(`/api/v1/memberships/transactions/${init2.body.merchantOrderId}`)
      .expect(200);
    expect(pollRes.body.status).toBe('PAID');
  });

  it('completes Cart Multi-Course Order via Sha7nawy Payment Link v2, enforces raw-body HMAC & server lookup, avoids parallel payment/create, and still settles pending orders after disabling gateway', async () => {
    const course = await prisma.course.findFirst({
      where: { status: 'PUBLISHED', allowIndividualPurchase: true, priceCents: { gt: 0 } },
    });
    expect(course).toBeTruthy();

    await student.agent
      .post('/api/v1/commerce/cart/items')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: course!.id })
      .expect(201);

    const ordRes = await student.agent
      .post('/api/v1/commerce/orders')
      .set('X-CSRF-Token', student.csrf)
      .send({
        courseIds: [course!.id],
        paymentMethod: 'SHA7NAWY',
        gateway: 'SHA7NAWY',
      })
      .expect(201);
    const orderNumber = ordRes.body.order.orderNumber;
    expect(ordRes.body.checkoutUrl).toContain('/link/');
    expect(sha7nawyState.parallelDirectPaymentCalls).toBe(0);

    // Inspect created link payload: sent `methods` array, omitted `number`, included X-App-Name
    const lastLinkReq = sha7nawyState.linkRequests[sha7nawyState.linkRequests.length - 1];
    expect(lastLinkReq.headers['x-app-name']).toBe(sha7nawyState.expectedAppName);
    expect(lastLinkReq.body.methods).toEqual(['vf_cash', 'or_cash']);
    expect(lastLinkReq.body.number).toBeUndefined();

    // Admin DISABLES Sha7nawy right after student received checkout link:
    await admin.agent
      .put('/api/v1/admin/payments/gateways/sha7nawy')
      .set('X-CSRF-Token', admin.csrf)
      .send({ isEnabled: false })
      .expect(200);

    // New checkout using disabled Sha7nawy MUST fail cleanly
    await student.agent
      .post('/api/v1/commerce/cart/items')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: course!.id })
      .expect(201);
    await student.agent
      .post('/api/v1/commerce/orders')
      .set('X-CSRF-Token', student.csrf)
      .send({
        courseIds: [course!.id],
        paymentMethod: 'SHA7NAWY',
        gateway: 'SHA7NAWY',
      })
      .expect(400);

    // Tampered Sha7nawy webhook (invalid signature & pending on API) MUST be rejected
    const fakePayload = {
      event: 'transaction.completed',
      data: {
        order_id: orderNumber,
        status: 'completed',
        amount: Number(ordRes.body.order.totalAmount),
        currency: 'EGP',
        transaction_id: 'fake_sh_tx',
      },
    };
    await request(app.getHttpServer())
      .post('/api/v1/commerce/webhooks/sha7nawy')
      .set('X-Sha7nawy-Signature-256', 'deadbeef')
      .send(fakePayload)
      .expect(401);

    // Genuine raw-body HMAC signed webhook settles the pre-existing pending order EVEN THOUGH Sha7nawy was disabled!
    const validRawBody = JSON.stringify({
      event: 'transaction.completed',
      data: {
        order_id: orderNumber,
        status: 'completed',
        amount: Number(ordRes.body.order.totalAmount),
        currency: 'EGP',
        method: 'vf_cash',
        transaction_id: `sh_tx_${orderNumber}`,
      },
    });
    const validHmac = createHmac('sha256', sha7nawyState.expectedSecretKey)
      .update(Buffer.from(validRawBody, 'utf8'))
      .digest('hex');

    const hookSettle = await request(app.getHttpServer())
      .post('/api/v1/commerce/webhooks/sha7nawy')
      .set('Content-Type', 'application/json')
      .set('X-Sha7nawy-Signature-256', validHmac)
      .set('X-Sha7nawy-Event', 'transaction.completed')
      .set('X-Sha7nawy-Delivery', `deliv_${orderNumber}`)
      .send(validRawBody)
      .expect(200);
    expect(hookSettle.body.orderStatus).toBe('PAID');

    const enrollment = await prisma.courseEnrollment.findUnique({
      where: { userId_courseId: { userId: student.user.id, courseId: course!.id } },
    });
    expect(enrollment).toBeTruthy();
  });

  it('configures EasyKash with encrypted API Key + HMAC Secret, preserves secrets, runs DirectPayV1 checkout, rejects invalid HMAC/amount, settles idempotently, and reconciles via inquire', async () => {
    await student.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', student.csrf)
      .send({ isEnabled: true })
      .expect(403);

    // Without a real transaction the API cannot verify even a bad key.
    const badSave = await admin.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: false,
        currency: 'EGP',
        paymentOptions: [2, 3, 4],
        cashExpiry: 4,
        apiKey: 'wrong_ek_api_key',
        hmacSecret: easykashState.expectedHmacSecret,
      })
      .expect(200);
    expect(badSave.body.lastVerifyStatus).toBe('SAVED_UNVERIFIED');
    expect(JSON.stringify(badSave.body)).not.toContain('wrong_ek_api_key');
    expect(JSON.stringify(badSave.body)).not.toContain(easykashState.expectedHmacSecret);

    const badVerify = await admin.agent
      .post('/api/v1/admin/payments/gateways/easykash/verify')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(badVerify.body.status).toBe('NO_TRANSACTION');
    expect(badVerify.body.connectionVerified).toBe(false);

    // Save valid EasyKash credentials & enable
    await admin.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        currency: 'EGP',
        paymentOptions: [2, 3, 4, 5],
        cashExpiry: 5,
        apiKey: easykashState.expectedApiKey,
        hmacSecret: easykashState.expectedHmacSecret,
      })
      .expect(200);

    // Re-save with empty secret fields -> keeps saved encrypted secrets intact
    const blankPreserve = await admin.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        currency: 'EGP',
        paymentOptions: [2, 3, 4],
        cashExpiry: 6,
        apiKey: '',
        hmacSecret: '',
      })
      .expect(200);
    expect(blankPreserve.body.hasApiKey).toBe(true);
    expect(blankPreserve.body.hasHmacSecret).toBe(true);
    expect(blankPreserve.body.paymentOptions).toEqual([2, 3, 4]);
    expect(blankPreserve.body.cashExpiry).toBe(6);

    const goodVerify = await admin.agent
      .post('/api/v1/admin/payments/gateways/easykash/verify')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(goodVerify.body).toMatchObject({ status: 'NO_TRANSACTION', connectionVerified: false, referenceSource: 'none' });
    expect(JSON.stringify(goodVerify.body)).not.toContain(easykashState.expectedApiKey);
    expect(easykashState.inquireRequests).toHaveLength(0);
    expect(goodVerify.body.httpStatus).toBeUndefined();
    expect(easykashState.payRequests).toHaveLength(0);

    // Public checkout exposes EASYKASH now
    const pubCfg = await request(app.getHttpServer()).get('/api/v1/payments/config').expect(200);
    expect(pubCfg.body.activeGateways.some((g: any) => g.id === 'EASYKASH')).toBe(true);

    // Create course purchase order through Cart checkout via EasyKash DirectPayV1
    const otherCourse = await prisma.course.findFirst({
      where: {
        status: 'PUBLISHED',
        priceCents: { gt: 0 },
        enrollments: { none: { userId: student.user.id } },
      },
    });
    expect(otherCourse).toBeTruthy();
    await admin.agent.put(`/api/v1/admin/programs/COURSE/${otherCourse!.id}/instructors`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ assignments: [{ instructorId: otherCourse!.instructorId, roleTitleAr: 'مدرب رئيسي',
        revenueSharePercent: 17.25, isPrimary: true }] }).expect(200);

    await student.agent
      .post('/api/v1/commerce/cart/items')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: otherCourse!.id })
      .expect(201);

    easykashState.rejectMobile = true;
    const rejected = await student.agent.post('/api/v1/commerce/orders')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseIds: [otherCourse!.id], paymentMethod: 'EASYKASH', gateway: 'EASYKASH' })
      .expect(400);
    easykashState.rejectMobile = false;
    expect(rejected.text).toContain('mobile');
    expect(rejected.text).not.toContain('PRIVATE_DATA');
    const diagnosis = await admin.agent.post('/api/v1/admin/payments/gateways/easykash/verify')
      .set('X-CSRF-Token', admin.csrf).expect(201);
    expect(diagnosis.body.connectionVerified).toBe(false);
    expect(diagnosis.body.messageAr).toContain('mobile');
    expect(diagnosis.text).not.toContain('PRIVATE_DATA');
    expect(await prisma.cartItem.count({
      where: { userId: student.user.id, courseId: otherCourse!.id },
    })).toBe(1);
    expect(await prisma.orderPayment.findFirst({
      where: { provider: 'EASYKASH', status: 'FAILED', order: { userId: student.user.id, status: 'CANCELLED' } },
    })).toBeTruthy();

    const ordRes = await student.agent
      .post('/api/v1/commerce/orders')
      .set('X-CSRF-Token', student.csrf)
      .send({
        courseIds: [otherCourse!.id],
        paymentMethod: 'EASYKASH',
        gateway: 'EASYKASH',
        locale: 'en',
      })
      .expect(201);

    expect(ordRes.body.order.orderNumber).toBeTruthy();
    expect(ordRes.body.checkoutUrl).toContain('https://www.easykash.net/directpayv1/');
    const lastPayReq = easykashState.payRequests[easykashState.payRequests.length - 1];
    expect(lastPayReq.paymentOptions).toEqual([2, 3, 4]);
    expect(lastPayReq.cashExpiry).toBe(6);
    const custRef = String(lastPayReq.customerReference);
    expect(custRef).toMatch(/^\d{14}$/);

    const beforeCheck = await prisma.paymentGatewayConfig.findUniqueOrThrow({ where: { providerKey: 'EASYKASH' } });
    const verified = await admin.agent.post('/api/v1/admin/payments/gateways/easykash/verify')
      .set('X-CSRF-Token', admin.csrf).expect(201);
    expect(verified.body).toMatchObject({ status: 'READY', connectionVerified: true, referenceSource: 'transaction' });
    expect(easykashState.inquireRequests.at(-1).customerReference).toBe(custRef);
    expect(easykashState.payRequests).toHaveLength(1);
    const original = easykashState.transactions.get(custRef);
    easykashState.transactions.set(custRef, { ...original, customerReference: '999' });
    const verifyAgain = () => admin.agent.post('/api/v1/admin/payments/gateways/easykash/verify')
      .set('X-CSRF-Token', admin.csrf).expect(201);
    expect((await verifyAgain()).body).toMatchObject({ status: 'REFERENCE_MISMATCH', connectionVerified: false });
    const mockKey = easykashState.expectedApiKey;
    try {
      easykashState.expectedApiKey = 'test-rejected-key';
      expect((await verifyAgain()).body).toMatchObject({ status: 'AUTH_FAILED', connectionVerified: false, httpStatus: 401 });
    } finally {
      easykashState.expectedApiKey = mockKey;
    }
    easykashState.inquiryFailure = true;
    const invalidReference = await verifyAgain();
    expect(invalidReference.body).toMatchObject({ status: 'INQUIRY_FAILED', connectionVerified: false, httpStatus: 400 });
    expect(invalidReference.body.messageAr).toContain('رقميًا');
    expect(JSON.stringify(invalidReference.body)).not.toContain(easykashState.expectedApiKey);
    easykashState.inquiryFailure = false;
    easykashState.numericOnly = true;
    easykashState.transactions.set(custRef, original);
    const recovered = await verifyAgain();
    expect(recovered.body).toMatchObject({ status: 'READY', connectionVerified: true });
    expect(recovered.body.messageAr).toContain('customerReference must be numeric');
    expect(JSON.stringify(recovered.body)).not.toContain(easykashState.expectedApiKey);
    expect(easykashState.inquireRequests.slice(-2)).toEqual([
      { customerReference: custRef }, { customerReference: Number(custRef) },
    ]);
    expect(easykashState.payRequests).toHaveLength(1);
    easykashState.numericOnly = false;
    easykashState.transactions.set(custRef, { ...original, customerReference: undefined });
    expect((await verifyAgain()).body.connectionVerified).toBe(true);
    easykashState.transactions.set(custRef, original);
    const afterCheck = await prisma.paymentGatewayConfig.findUniqueOrThrow({ where: { providerKey: 'EASYKASH' } });
    expect(afterCheck.liveApiKeyEnc).toBe(beforeCheck.liveApiKeyEnc);
    expect(afterCheck.liveHmacSecretEnc).toBe(beforeCheck.liveHmacSecretEnc);

    // Disable EasyKash -> blocks NEW checkouts, but pre-existing pending order still settles cleanly
    await admin.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', admin.csrf)
      .send({ isEnabled: false })
      .expect(200);

    await student.agent
      .post('/api/v1/commerce/cart/items')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseId: otherCourse!.id })
      .expect(201);
    await student.agent
      .post('/api/v1/commerce/orders')
      .set('X-CSRF-Token', student.csrf)
      .send({ courseIds: [otherCourse!.id], paymentMethod: 'EASYKASH', gateway: 'EASYKASH' })
      .expect(400);

    const amountStr = String(Number(ordRes.body.order.totalAmount));
    const ekRef = `ek_tx_${Date.now()}`;
    const validPayload = {
      ProductCode: 'BOSLA-DIRECT',
      Amount: amountStr,
      ProductType: 'Direct Pay',
      PaymentMethod: 'Credit Card',
      status: 'PAID',
      easykashRef: ekRef,
      customerReference: custRef,
      signatureHash: createHmac('sha512', easykashState.expectedHmacSecret)
        .update(`BOSLA-DIRECT${amountStr}Direct PayCredit CardPAID${ekRef}${custRef}`)
        .digest('hex'),
    };

    const callback = '/api/v1/payments/easykash/webhook';
    const http = request(app.getHttpServer());
    await http.get(callback).expect('Cache-Control', /no-store/).expect(200, { ok: true });
    await http.get(callback).query({ status: 'PAID', customerReference: custRef }).expect(401);
    await http.get(callback).query({ ...validPayload, Amount: '1.00' }).expect(401);
    await http.get(callback).query({ ...validPayload, Amount: ['1', '2'] }).expect(400);

    // Tampered HMAC rejected (401)
    await request(app.getHttpServer())
      .post('/api/v1/commerce/webhooks/easykash')
      .send({ ...validPayload, Amount: '1.00' })
      .expect(401);

    // A missing or zero amount must not consume the valid event that follows.
    const zeroAmount = {
      ...validPayload, Amount: '0',
      signatureHash: createHmac('sha512', easykashState.expectedHmacSecret)
        .update(`BOSLA-DIRECT0Direct PayCredit CardPAID${ekRef}${custRef}`)
        .digest('hex'),
    };
    await http.get(callback).query(zeroAmount).expect(400);
    // Only the signed top-level values can settle this order.
    await http.post(callback).send({ ...zeroAmount, data: validPayload }).expect(400);

    // Valid HMAC settles even while EasyKash is disabled for new checkouts
    await http.get(callback).query(validPayload).expect(200, { ok: true });
    await http.get('/api/v1/commerce/webhooks/easykash').query(validPayload).expect(200, { ok: true });

    // Duplicate delivery is deduplicated cleanly
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/commerce/webhooks/easykash')
      .send(validPayload)
      .expect(200);
    expect(dupRes.body.deduplicated).toBe(true);

    const enrollment = await prisma.courseEnrollment.findUnique({
      where: { userId_courseId: { userId: student.user.id, courseId: otherCourse!.id } },
    });
    expect(enrollment).toBeTruthy();
    const entries = await prisma.instructorStatementEntry.findMany({
      where: { orderItemId: ordRes.body.order.items[0].id },
    });
    expect(entries).toHaveLength(1);
    const gross = Math.round(Number(ordRes.body.order.totalAmount) * 100);
    expect(entries[0]).toMatchObject({ instructorId: otherCourse!.instructorId, sharePercent: 17.25,
      grossAmountCents: gross, netAmountCents: Math.round(gross * 1725 / 10000) });

    // Also verify non-webhook return reconciliation via POST /api/cash-api/inquire on a direct membership transaction
    await admin.agent
      .put('/api/v1/admin/payments/gateways/easykash')
      .set('X-CSRF-Token', admin.csrf)
      .send({ isEnabled: true })
      .expect(200);

    const plan = await prisma.membershipPlan.findFirst({ where: { isActive: true } });
    expect(plan).toBeTruthy();
    const memInit = await student.agent
      .post('/api/v1/memberships/checkout')
      .set('X-CSRF-Token', student.csrf)
      .send({ planId: plan!.id, gateway: 'EASYKASH', locale: 'ar' })
      .expect(201);
    expect(memInit.body.checkoutUrl).toContain('https://www.easykash.net/directpayv1/');

    const memPayReq = easykashState.payRequests[easykashState.payRequests.length - 1];
    const memCustRef = String(memPayReq.customerReference);
    const txRec = easykashState.transactions.get(memCustRef)!;
    const beforeReturn = await prisma.subscription.count({ where: { userId: student.user.id } });
    for (const state of ['NEW', 'DELIVERED', 'PENDING']) {
      txRec.status = state;
      const unpaid = await student.agent
        .get(`/api/v1/memberships/transactions/${encodeURIComponent(memInit.body.merchantOrderId)}?status=success`)
        .expect(200);
      expect(unpaid.body.status).toBe('PENDING');
      expect(await prisma.subscription.count({ where: { userId: student.user.id } })).toBe(beforeReturn);
    }
    txRec.status = 'PAID';

    const statusRes = await student.agent
      .get(`/api/v1/memberships/transactions/${encodeURIComponent(memInit.body.merchantOrderId)}`)
      .expect(200);
    expect(statusRes.body.status).toBe('PAID');
    expect(easykashState.inquireRequests.some((r) => r.customerReference === memCustRef)).toBe(true);
  });

  it('keeps an intentionally empty role empty, and restores explicitly granted access', async () => {
    const update = (permissions: string[]) => admin.agent.put('/api/v1/rbac/roles/STUDENT/permissions')
      .set('X-CSRF-Token', admin.csrf).send({ permissions }).expect(200);
    const before = await student.agent.get('/api/v1/rbac/me').expect(200);
    expect(before.body.permissions).toContain('learning.access');
    await update([]);
    const after = await student.agent.get('/api/v1/rbac/me').expect(200);
    expect(after.body.permissions).not.toContain('learning.access');
    await update(['learning.access']);
    const restored = await student.agent.get('/api/v1/rbac/me').expect(200);
    expect(restored.body.permissions).toContain('learning.access');
  });

  it('changes own password for both learner and admin and revokes active sessions', async () => {
    for (const [account, phone, old] of [
      [student, '+201000000201', 'BoslaStudent#2026'],
      [admin, '+201000000001', 'BoslaAdmin#2026'],
    ] as const) {
      const change = (currentPassword: string) => account.agent.post('/api/v1/auth/change-password')
        .set('X-CSRF-Token', account.csrf)
        .send({ currentPassword, newPassword: 'Changed#2678', confirmPassword: 'Changed#2678' });
      await change('Incorrect#1').expect(400);
      await change(old).expect(201);
      expect(await prisma.session.count({ where: { userId: account.user.id, revokedAt: null } })).toBe(0);
      expect((await loginPhone(app, phone, 'Changed#2678')).user.id).toBe(account.user.id);
    }
  });
});
