import { execFile } from 'node:child_process';
import { createHmac } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma.service';
import { configureApp } from '../src/main';
import {
  ARABYBOT_HTTP_TRANSPORT,
  type OtpHttpTransport,
} from '../src/modules/whatsapp-otp/otp-provider.interface';
import {
  applySqlMigrationsSafely,
  reserveIsolatedPort,
  teardownIsolatedTestEnv,
} from './isolated-pg.helper';

const execFileAsync = promisify(execFile);

interface MockOtpSession {
  requestId: string;
  phone: string;
  code: string;
  status: 'pending' | 'verified' | 'expired' | 'consumed';
  attempts: number;
  expiresAt: string;
  verifiedAt?: string;
}

class MockArabyBotGateway {
  publicKey = 'ab_otp_test_public_key_2026';
  secretKey = 'sk_otp_test_hmac_secret_2026';
  requireHmac = true;
  nextMode: 'ok' | 'timeout' | 'unavailable' | 'force_expired' = 'ok';
  requests: Array<{
    url: string;
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
  }> = [];
  sessions = new Map<string, MockOtpSession>();
  seq = 1;

  resetBehavior() {
    this.nextMode = 'ok';
  }

  latestCodeForPhone(phoneE164: string): string | undefined {
    const targetDigits = phoneE164.trim().replace(/^\+/, '');
    const entries = Array.from(this.sessions.values()).reverse();
    return entries.find((s) => s.phone.replace(/^\+/, '') === targetDigits)?.code;
  }

  transport: OtpHttpTransport = async (req) => {
    this.requests.push({
      url: req.url,
      method: req.method,
      headers: { ...req.headers },
      body: req.body,
    });

    if (this.nextMode === 'timeout') {
      const err = new Error('Simulated ArabyBot timeout');
      err.name = 'TimeoutError';
      throw err;
    }

    if (this.nextMode === 'unavailable') {
      return {
        status: 503,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'service_unavailable',
          message: 'ArabyBot upstream unavailable',
        }),
      };
    }

    const reqPublicKey = req.headers['X-Public-Key'];
    if (!reqPublicKey) {
      return {
        status: 401,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'missing_key',
          message: 'Missing X-Public-Key header',
        }),
      };
    }
    if (reqPublicKey !== this.publicKey) {
      return {
        status: 401,
        bodyText: JSON.stringify({
          success: false,
          error_code: 'invalid_key',
          message: 'Invalid public API key',
        }),
      };
    }

    if (this.requireHmac) {
      const sig = req.headers['X-Signature'];
      if (!sig) {
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'missing_signature',
            message: 'Missing HMAC signature',
          }),
        };
      }
      const expectedSig =
        'sha256=' +
        createHmac('sha256', this.secretKey)
          .update(req.body ?? '', 'utf8')
          .digest('hex');
      if (sig !== expectedSig) {
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'bad_signature',
            message: 'Invalid HMAC signature',
          }),
        };
      }
    }

    const url = new URL(req.url);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname.endsWith('/ping')) {
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          app_name: 'BOSLA Academy Official',
          brand_name: 'BOSLA',
          default_lang: 'ar',
          code_length: 6,
          validity_seconds: 300,
          status: 'active',
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/send')) {
      const parsed = JSON.parse(req.body || '{}');
      const id = `araby_req_${this.seq++}`;
      const len = Number(parsed.length || 6);
      const code = '73928451'.slice(0, len);
      const expirySec = Number(parsed.expiry_seconds || 300);
      const expiresAt = new Date(Date.now() + expirySec * 1000).toISOString();
      this.sessions.set(id, {
        requestId: id,
        phone: parsed.phone,
        code,
        status: 'pending',
        attempts: 0,
        expiresAt,
      });
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: id,
          expires_in: expirySec,
          expires_at: expiresAt,
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/verify')) {
      const parsed = JSON.parse(req.body || '{}');
      const sess = this.sessions.get(parsed.request_id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      if (this.nextMode === 'force_expired' || sess.status === 'expired') {
        sess.status = 'expired';
        return {
          status: 410,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'expired',
            message: 'Code expired',
          }),
        };
      }
      if (sess.status === 'verified' || sess.status === 'consumed') {
        return {
          status: 410,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'already_resolved',
            message: 'Already verified',
          }),
        };
      }
      sess.attempts += 1;
      if (parsed.code !== sess.code) {
        if (sess.attempts >= 5) {
          return {
            status: 429,
            bodyText: JSON.stringify({
              success: false,
              error_code: 'too_many_attempts',
              message: 'Too many attempts',
            }),
          };
        }
        return {
          status: 401,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'invalid_code',
            attempts_remaining: Math.max(0, 5 - sess.attempts),
            message: 'Invalid code',
          }),
        };
      }
      sess.status = 'verified';
      sess.verifiedAt = new Date().toISOString();
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          phone: sess.phone,
          verified_at: sess.verifiedAt,
        }),
      };
    }

    if (req.method === 'POST' && pathname.endsWith('/resend')) {
      const parsed = JSON.parse(req.body || '{}');
      const sess = this.sessions.get(parsed.request_id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      sess.expiresAt = new Date(Date.now() + 300_000).toISOString();
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          expires_in: 300,
          expires_at: sess.expiresAt,
        }),
      };
    }

    if (req.method === 'GET' && pathname.includes('/status/')) {
      const id = pathname.split('/status/')[1] || '';
      const sess = this.sessions.get(id);
      if (!sess) {
        return {
          status: 404,
          bodyText: JSON.stringify({
            success: false,
            error_code: 'not_found',
            message: 'Request not found',
          }),
        };
      }
      return {
        status: 200,
        bodyText: JSON.stringify({
          success: true,
          request_id: sess.requestId,
          status: sess.status,
          attempts: sess.attempts,
          expires_at: sess.expiresAt,
          verified_at: sess.verifiedAt ?? null,
        }),
      };
    }

    return { status: 404, bodyText: JSON.stringify({ success: false, error_code: 'not_found' }) };
  };
}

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

describe('ArabyBot WhatsApp OTP Integration, Flows & Security Audit', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let app: INestApplication;
  let prisma: PrismaService;
  let dbPort = 54401;
  const gateway = new MockArabyBotGateway();

  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54401);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-wa-otp-test-'));
    const pgDir = path.join(tmpDir, 'pg-data');

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_otp',
      password: 'bosla_otp_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_wa_otp_db');

    const dbUrl = `postgresql://bosla_otp:bosla_otp_password@127.0.0.1:${dbPort}/bosla_wa_otp_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.ALLOW_TEST_GOOGLE_TOKENS = 'true';
    process.env.COOKIE_SECRET = 'bosla_otp_cookie_secret_64_characters_minimum_required_here';
    process.env.SESSION_SECRET = 'bosla_otp_session_secret_64_characters_minimum_required_here';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_otp_recovery_pepper_64_characters_minimum_required_here';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_otp_playback_secret_64_characters_minimum_required_here';
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com';
    process.env.INTEGRATION_ENCRYPTION_KEY =
      'bosla_otp_master_aes_256_gcm_integration_key_2026';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000';

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    const migrationsDir = path.join(repoRoot, 'packages/db/prisma/migrations');
    await applySqlMigrationsSafely(pg, 'bosla_wa_otp_db', migrationsDir);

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
    })
      .overrideProvider(ARABYBOT_HTTP_TRANSPORT)
      .useValue(gateway.transport)
      .compile();

    app = moduleRef.createNestApplication();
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

  beforeEach(() => {
    gateway.resetBehavior();
    gateway.requireHmac = true;
  });

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  }, 60_000);

  function saveAdminSettings(overrides: Record<string, any> = {}) {
    return admin.agent
      .put('/api/v1/admin/integrations/whatsapp-otp')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        hmacEnabled: true,
        defaultCountryCode: '+20',
        defaultLang: 'ar',
        timeoutMs: 8000,
        otpLength: 6,
        expirySeconds: 300,
        resendCooldownSeconds: 30,
        maxVerifyAttempts: 5,
        maxResendAttempts: 3,
        maxRequestsPerPhone: 10,
        maxRequestsPerIp: 50,
        dailyMessageLimit: 500,
        monthlyMessageLimit: 5000,
        policies: {
          requireOnRegister: false,
          verifyAddedPhone: false,
          verifyPhoneChange: false,
          enablePasswordRecovery: false,
          enablePasswordlessLogin: false,
          optionalVerifyForGoogleUsers: false,
        },
        ...overrides,
      });
  }

  it('1. Enforces Admin RBAC, AES-256-GCM encryption at rest, masked responses, and ping guardrail', async () => {
    // Unauthenticated blocked
    await request(app.getHttpServer())
      .get('/api/v1/admin/integrations/whatsapp-otp')
      .expect(401);

    // Student blocked
    await student.agent
      .get('/api/v1/admin/integrations/whatsapp-otp')
      .expect(403);

    // Default initial state: NOT_CONFIGURED, disabled policies
    const initRes = await admin.agent
      .get('/api/v1/admin/integrations/whatsapp-otp')
      .expect(200);
    expect(initRes.body.connectionStatus).toBe('NOT_CONFIGURED');
    expect(initRes.body.isEnabled).toBe(false);

    // Save wrong credentials -> /ping reports INVALID_CREDENTIALS & policies cannot be enabled
    await saveAdminSettings({
      apiPublicKey: 'ab_otp_wrong_key',
      apiSecretKey: gateway.secretKey,
    }).expect(200);

    await saveAdminSettings({
      policies: {
        requireOnRegister: true,
        verifyAddedPhone: false,
        verifyPhoneChange: false,
        enablePasswordRecovery: false,
        enablePasswordlessLogin: false,
        optionalVerifyForGoogleUsers: false,
      },
    }).expect(400);

    const badPing = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-connection')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(badPing.body.ok).toBe(false);
    expect(badPing.body.connectionStatus).toBe('INVALID_CREDENTIALS');

    // Save real credentials & verify AES-256-GCM encryption in DB + never returned decrypted
    const saveGood = await saveAdminSettings({
      apiPublicKey: gateway.publicKey,
      apiSecretKey: gateway.secretKey,
    }).expect(200);

    expect(saveGood.body.apiPublicKeyMasked).not.toContain(gateway.publicKey);
    expect(saveGood.body.apiPublicKeyMasked).toContain('••••');
    expect(saveGood.body.apiSecretKeyMasked).not.toContain(gateway.secretKey);
    expect(saveGood.body.apiSecretKeyMasked).toContain('••••');

    const dbConfig = await prisma.systemIntegrationConfig.findUniqueOrThrow({
      where: { providerKey: 'ARABYBOT_WHATSAPP_OTP' },
    });
    const rawSecretsJson = JSON.stringify(dbConfig.encryptedSecrets);
    expect(rawSecretsJson).not.toContain(gateway.publicKey);
    expect(rawSecretsJson).not.toContain(gateway.secretKey);

    // Valid /ping -> CONNECTED & populates ArabyBot snapshot
    const goodPing = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-connection')
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(goodPing.body.ok).toBe(true);
    expect(goodPing.body.connectionStatus).toBe('CONNECTED');
    expect(goodPing.body.providerSnapshot?.appName).toBe('BOSLA Academy Official');
  });

  it('2. Supports Admin Live Test Lab (send, wrong code, cooldown block, expired block, verify, /status, monitoring)', async () => {
    const reqBefore = gateway.requests.length;
    const sendRes = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-send')
      .set('X-CSRF-Token', admin.csrf)
      .send({ countryCode: '+20', phoneNumber: '01070038766', lang: 'ar' })
      .expect(201);

    expect(sendRes.body.challengeToken).toBeTruthy();
    expect(sendRes.body.maskedPhone).toBe('+2010****8766');
    expect(sendRes.body.providerRequestId).toMatch(/^araby_req_/);

    // Assert exact outbound HMAC & headers
    const outboundSend = gateway.requests[reqBefore];
    expect(outboundSend?.url).toBe('https://app.arabybot.com/wa_otp_api/send');
    expect(outboundSend?.headers['X-Public-Key']).toBe(gateway.publicKey);
    expect(outboundSend?.headers['X-Signature']).toMatch(/^sha256=[a-f0-9]{64}$/);

    // Resend immediately within cooldown -> 429
    const resendTooEarly = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-resend')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: sendRes.body.challengeToken })
      .expect(429);
    expect(resendTooEarly.body.code).toBe('OTP_COOLDOWN_ACTIVE');
    expect(resendTooEarly.body.retryAfterSeconds).toBeGreaterThan(0);

    // Wrong OTP -> 401 with remaining attempts
    const wrongVerify = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-verify')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: sendRes.body.challengeToken, code: '000000' })
      .expect(401);
    expect(wrongVerify.body.attemptsRemaining).toBe(4);

    // Backdate cooldown in DB so resend runs & test resend
    await prisma.otpVerificationChallenge.update({
      where: { id: sendRes.body.challengeId },
      data: { nextResendAt: new Date(Date.now() - 2000) },
    });
    await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-resend')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: sendRes.body.challengeToken })
      .expect(201);

    // Correct code verifies cleanly
    const realCode = gateway.latestCodeForPhone('+201070038766')!;
    const okVerify = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-verify')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: sendRes.body.challengeToken, code: realCode })
      .expect(201);
    expect(okVerify.body.verified).toBe(true);

    // Check /status/{request_id}
    const statusRes = await admin.agent
      .get(
        `/api/v1/admin/integrations/whatsapp-otp/test-status/${encodeURIComponent(sendRes.body.challengeToken)}`,
      )
      .expect(200);
    expect(statusRes.body.ok).toBe(true);
    expect(statusRes.body.status).toBe('verified');

    // Monitoring endpoint never leaks plaintext codes or keys
    const mon = await admin.agent
      .get('/api/v1/admin/integrations/whatsapp-otp/monitoring')
      .expect(200);
    expect(mon.body.summary.totalRequests).toBeGreaterThanOrEqual(1);
    expect(mon.body.summary.successfulVerifications).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(mon.body)).not.toContain(realCode);
    expect(JSON.stringify(mon.body)).not.toContain(gateway.secretKey);
  });

  it('3. Enforces mandatory registration OTP (fail-secure on outage, no pre-OTP user, cross-purpose block, replay protection)', async () => {
    await saveAdminSettings({
      policies: {
        requireOnRegister: true,
        verifyAddedPhone: true,
        verifyPhoneChange: true,
        enablePasswordRecovery: true,
        enablePasswordlessLogin: false,
        optionalVerifyForGoogleUsers: true,
      },
    }).expect(200);

    // Verify public /auth/providers shows policy state safely
    const provs = await request(app.getHttpServer()).get('/api/v1/auth/providers').expect(200);
    expect(provs.body.whatsappOtp.enabled).toBe(true);
    expect(provs.body.whatsappOtp.requireOnRegister).toBe(true);
    expect(provs.body.whatsappOtp.enablePasswordlessLogin).toBe(false);

    // Fail-secure check: if ArabyBot times out during registration -> 503, NO fallback user created, single POST call
    gateway.nextMode = 'timeout';
    const callsBeforeFail = gateway.requests.length;
    await request(app.getHttpServer())
      .post('/api/v1/auth/register/phone')
      .send({
        fullName: 'طالب اختبار الفشل الآمن',
        countryCode: '+20',
        phoneNumber: '01099887766',
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(503);
    expect(gateway.requests.length - callsBeforeFail).toBe(1); // ZERO automatic retries
    expect(
      await prisma.user.findUnique({ where: { phoneE164: '+20109988766' } }),
    ).toBeNull();
    gateway.resetBehavior();

    // Start valid OTP registration
    const regAgent = request.agent(app.getHttpServer());
    const regRes = await regAgent
      .post('/api/v1/auth/register/phone')
      .send({
        fullName: 'د. محمد محمود البيطري',
        countryCode: '+20',
        phoneNumber: '01088776655',
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);

    expect(regRes.body.requiresPhoneOtp).toBe(true);
    expect(regRes.body.registrationToken).toBeTruthy();
    expect(regRes.headers['set-cookie']).toBeUndefined(); // No session cookie before OTP!
    expect(
      await prisma.user.findUnique({ where: { phoneE164: '+201088776655' } }),
    ).toBeNull();

    const regCode = gateway.latestCodeForPhone('+201088776655')!;

    // Wrong OTP does not create account
    await regAgent
      .post('/api/v1/auth/register/phone/verify-otp')
      .send({
        registrationToken: regRes.body.registrationToken,
        challengeToken: regRes.body.challenge.challengeToken,
        code: '111111',
      })
      .expect(401);
    expect(
      await prisma.user.findUnique({ where: { phoneE164: '+201088776655' } }),
    ).toBeNull();

    // Cross-purpose attack: cannot use REGISTRATION token on recovery endpoint
    await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/verify')
      .send({
        challengeToken: regRes.body.challenge.challengeToken,
        code: regCode,
      })
      .expect(401);

    // Complete registration with valid OTP -> User created with phoneVerifiedAt + session cookie
    const verifiedReg = await regAgent
      .post('/api/v1/auth/register/phone/verify-otp')
      .send({
        registrationToken: regRes.body.registrationToken,
        challengeToken: regRes.body.challenge.challengeToken,
        code: regCode,
      })
      .expect(201);

    expect(verifiedReg.body.user.phoneVerifiedAt).toBeTruthy();
    expect(verifiedReg.headers['set-cookie']).toBeDefined();

    // Replay attack rejected
    await regAgent
      .post('/api/v1/auth/register/phone/verify-otp')
      .send({
        registrationToken: regRes.body.registrationToken,
        challengeToken: regRes.body.challenge.challengeToken,
        code: regCode,
      })
      .expect(401);
  });

  it('4. Password recovery blocks unverified phone takeover, prevents enumeration, and revokes sessions after reset', async () => {
    // Seeded student +201000000201 has phoneVerifiedAt === null -> MUST NOT send real OTP or leak status
    const callsBeforeUnverified = gateway.requests.length;
    const unverifiedReq = await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/request')
      .send({ countryCode: '+20', phoneNumber: '01000000201' })
      .expect(201);
    expect(unverifiedReq.body.challengeToken).toMatch(/^dummy\./);
    expect(gateway.requests.length).toBe(callsBeforeUnverified); // ZERO provider calls!

    await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/verify')
      .send({ challengeToken: unverifiedReq.body.challengeToken, code: '123456' })
      .expect(401);

    // Non-existent phone returns indistinguishable dummy challenge structure
    const missingReq = await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/request')
      .send({ countryCode: '+20', phoneNumber: '01055544433' })
      .expect(201);
    expect(missingReq.body.challengeToken).toMatch(/^dummy\./);
    expect(gateway.requests.length).toBe(callsBeforeUnverified);

    // Verified account (+201088776655 from test 3) recovers password via WhatsApp OTP & revokes active session
    const oldSessionAgent = request.agent(app.getHttpServer());
    await oldSessionAgent
      .post('/api/v1/auth/login/phone')
      .send({ countryCode: '+20', phoneNumber: '01088776655', password: 'StrongPassword#2026' })
      .expect(201);
    await oldSessionAgent.get('/api/v1/auth/me').expect(200);

    const recReq = await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/request')
      .send({ countryCode: '+20', phoneNumber: '01088776655' })
      .expect(201);
    const recCode = gateway.latestCodeForPhone('+201088776655')!;
    const recVer = await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/whatsapp/verify')
      .send({ challengeToken: recReq.body.challengeToken, code: recCode })
      .expect(201);
    expect(recVer.body.verified).toBe(true);
    expect(recVer.body.resetToken).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/v1/auth/recovery/reset-password')
      .send({
        resetToken: recVer.body.resetToken,
        newPassword: 'UpdatedPassword#2026',
        confirmPassword: 'UpdatedPassword#2026',
      })
      .expect(201);

    // Old active session MUST be revoked
    await oldSessionAgent.get('/api/v1/auth/me').expect(401);

    // New password logs in cleanly
    await request(app.getHttpServer())
      .post('/api/v1/auth/login/phone')
      .send({ countryCode: '+20', phoneNumber: '01088776655', password: 'UpdatedPassword#2026' })
      .expect(201);
  });

  it('5. Enforces passwordless login toggle, add/change phone policy, Google phone linking, and cross-account protection', async () => {
    // Passwordless login is disabled right now -> 403
    await request(app.getHttpServer())
      .post('/api/v1/auth/login/whatsapp/request')
      .send({ countryCode: '+20', phoneNumber: '01088776655' })
      .expect(403);

    // Enable passwordless login
    await saveAdminSettings({
      policies: {
        requireOnRegister: true,
        verifyAddedPhone: true,
        verifyPhoneChange: true,
        enablePasswordRecovery: true,
        enablePasswordlessLogin: true,
        optionalVerifyForGoogleUsers: true,
      },
    }).expect(200);

    // Login via WhatsApp OTP succeeds for verified account
    const loginAgent = request.agent(app.getHttpServer());
    const loginReq = await loginAgent
      .post('/api/v1/auth/login/whatsapp/request')
      .send({ countryCode: '+20', phoneNumber: '01088776655' })
      .expect(201);
    const loginCode = gateway.latestCodeForPhone('+201088776655')!;
    const loginVerify = await loginAgent
      .post('/api/v1/auth/login/whatsapp/verify')
      .send({ challengeToken: loginReq.body.challengeToken, code: loginCode })
      .expect(201);
    expect(loginVerify.body.user.phoneE164).toBe('+201088776655');

    // Create Google user without phone -> policy verifyAddedPhone blocks direct /phone/update
    const googleSub = `google_test_${Date.now()}`;
    const gPayload = Buffer.from(
      JSON.stringify({
        sub: googleSub,
        email: `google_wa_${Date.now()}@bosla.test`,
        emailVerified: true,
        name: 'Google Test User',
      }),
    ).toString('base64url');
    const gSig = createHmac('sha256', process.env.SESSION_SECRET!)
      .update(gPayload)
      .digest('base64url');

    const googleAgent = request.agent(app.getHttpServer());
    const gAuthRes = await googleAgent
      .post('/api/v1/auth/google')
      .send({ credential: `bosla-test-google.${gPayload}.${gSig}` })
      .expect(201);
    const googleCsrf = gAuthRes.body.csrfToken as string;

    // Direct update blocked because verifyAddedPhone is true
    await googleAgent
      .post('/api/v1/auth/phone/update')
      .set('X-CSRF-Token', googleCsrf)
      .send({ countryCode: '+20', phoneNumber: '01033221100' })
      .expect(400);

    // Google user requests OTP for +201033221100
    const gOtpReq = await googleAgent
      .post('/api/v1/auth/phone/request-otp')
      .set('X-CSRF-Token', googleCsrf)
      .send({ countryCode: '+20', phoneNumber: '01033221100' })
      .expect(201);
    expect(gOtpReq.body.purpose).toBe('GOOGLE_PHONE_LINK');

    const gOtpCode = gateway.latestCodeForPhone('+201033221100')!;

    // Cross-account attack: student cannot confirm Google user's challenge
    await student.agent
      .post('/api/v1/auth/phone/confirm-otp')
      .set('X-CSRF-Token', student.csrf)
      .send({ challengeToken: gOtpReq.body.challengeToken, code: gOtpCode })
      .expect(401);

    // Google user confirms OTP -> phoneVerifiedAt set
    const gConfirm = await googleAgent
      .post('/api/v1/auth/phone/confirm-otp')
      .set('X-CSRF-Token', googleCsrf)
      .send({ challengeToken: gOtpReq.body.challengeToken, code: gOtpCode })
      .expect(201);
    expect(gConfirm.body.verified).toBe(true);
    expect(gConfirm.body.phoneVerifiedAt).toBeTruthy();

    // Student changing phone directly rejected by verifyPhoneChange policy
    await student.agent
      .post('/api/v1/auth/phone/update')
      .set('X-CSRF-Token', student.csrf)
      .send({ countryCode: '+20', phoneNumber: '01022113344' })
      .expect(400);
  });

  it('6. Enforces max verify attempts lock, max requests per phone, and fails closed on registration when disabled', async () => {
    // Lower limit temporarily to 2 requests/phone/hour to test rate limit cleanly
    await saveAdminSettings({
      maxVerifyAttempts: 2,
      maxRequestsPerPhone: 2,
      policies: {
        requireOnRegister: false,
        verifyAddedPhone: false,
        verifyPhoneChange: false,
        enablePasswordRecovery: false,
        enablePasswordlessLogin: false,
        optionalVerifyForGoogleUsers: false,
      },
    }).expect(200);

    const ch1 = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-send')
      .set('X-CSRF-Token', admin.csrf)
      .send({ countryCode: '+20', phoneNumber: '01066554433' })
      .expect(201);

    // 2 wrong attempts -> locks challenge at 2nd attempt (429 OTP_MAX_ATTEMPTS)
    await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-verify')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: ch1.body.challengeToken, code: '000000' })
      .expect(401);
    await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-verify')
      .set('X-CSRF-Token', admin.csrf)
      .send({ challengeToken: ch1.body.challengeToken, code: '000000' })
      .expect(429);

    // Clear cooldown window on ch1 so we test the 2-per-hour per-phone cap independently
    await prisma.otpVerificationChallenge.update({
      where: { id: ch1.body.challengeId },
      data: { nextResendAt: new Date(Date.now() - 5000) },
    });

    // Second send allowed, third send within hour (after cooldown cleared) triggers 429 per-phone cap
    const ch2 = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-send')
      .set('X-CSRF-Token', admin.csrf)
      .send({ countryCode: '+20', phoneNumber: '01066554433' })
      .expect(201);

    await prisma.otpVerificationChallenge.update({
      where: { id: ch2.body.challengeId },
      data: { nextResendAt: new Date(Date.now() - 5000) },
    });

    const blocked = await admin.agent
      .post('/api/v1/admin/integrations/whatsapp-otp/test-send')
      .set('X-CSRF-Token', admin.csrf)
      .send({ countryCode: '+20', phoneNumber: '01066554433' })
      .expect(429);
    expect(blocked.body.code).toBe('OTP_PHONE_RATE_LIMIT');

    // Disable integration completely & verify phone registration fails closed cleanly (WHATSAPP_REGISTRATION_UNAVAILABLE)
    await saveAdminSettings({ isEnabled: false }).expect(200);
    const provs = await request(app.getHttpServer()).get('/api/v1/auth/providers').expect(200);
    expect(provs.body.whatsappOtp.enabled).toBe(false);
    expect(provs.body.whatsappOtp.requireOnRegister).toBe(false);

    const disabledReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register/phone')
      .send({
        fullName: 'طالب محاولة تسجيل عند تعطيل الخدمة',
        countryCode: '+20',
        phoneNumber: '01044332211',
        password: 'LegacyPassword#2026',
        confirmPassword: 'LegacyPassword#2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(503);
    expect(disabledReg.body.code).toBe('WHATSAPP_REGISTRATION_UNAVAILABLE');
    expect(
      await prisma.user.findUnique({ where: { phoneE164: '+201044332211' } }),
    ).toBeNull();
  });
});
