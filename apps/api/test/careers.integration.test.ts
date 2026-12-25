import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as zlib from 'node:zlib';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma.service';
import { RedisService } from '../src/core/redis.service';
import { MediaStorageService } from '../src/modules/video/media-storage.service';
import { configureApp } from '../src/main';
import {
  applySqlMigrationsSafely,
  reserveIsolatedPort,
  teardownIsolatedTestEnv,
} from './isolated-pg.helper';

const execFileAsync = promisify(execFile);

function makeMinimalPdf(text = 'Dr Ahmed Veterinary CV'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\nstream\nBT (${text}) Tj ET\nendstream\n%%EOF\n`,
    'latin1',
  );
}

function buildMinimalZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const raw = Buffer.from(item.content, 'utf8');
    const comp = zlib.deflateRawSync(raw);
    const nameBuf = Buffer.from(item.name, 'utf8');

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(comp.byteLength, 18);
    lfh.writeUInt32LE(raw.byteLength, 22);
    lfh.writeUInt16LE(nameBuf.byteLength, 26);
    lfh.writeUInt16LE(0, 28);
    localParts.push(lfh, nameBuf, comp);

    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(20, 4);
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(0, 8);
    cdfh.writeUInt16LE(8, 10);
    cdfh.writeUInt32LE(comp.byteLength, 20);
    cdfh.writeUInt32LE(raw.byteLength, 24);
    cdfh.writeUInt16LE(nameBuf.byteLength, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt32LE(offset, 42);
    cdParts.push(cdfh, nameBuf);

    offset += lfh.byteLength + nameBuf.byteLength + comp.byteLength;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeMinimalValidDocx(): Buffer {
  return buildMinimalZip([
    {
      name: '[Content_Types].xml',
      content:
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '</Types>',
    },
    {
      name: 'word/document.xml',
      content:
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Veterinary Field Lead Resume</w:t></w:r></w:p></w:body></w:document>',
    },
  ]);
}

function makeMacroDocx(): Buffer {
  return buildMinimalZip([
    {
      name: '[Content_Types].xml',
      content: '<Types><Override PartName="/word/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>',
    },
    { name: 'word/document.xml', content: '<w:document/>' },
    { name: 'word/vbaProject.bin', content: 'VBA-MACRO-PAYLOAD' },
  ]);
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

async function startMockSmtpServer(): Promise<{
  port: number;
  received: string[];
  close: () => Promise<void>;
}> {
  const received: string[] = [];
  const server = net.createServer((socket) => {
    let readingData = false;
    let buf = '';
    socket.write('220 localhost mock SMTP\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (readingData) {
        if (buf.includes('\r\n.\r\n')) {
          received.push(buf);
          readingData = false;
          buf = '';
          socket.write('250 2.0.0 Ok queued\r\n');
        }
        return;
      }
      const lines = buf.split('\r\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const upper = line.trim().toUpperCase();
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('AUTH')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (
          upper.startsWith('MAIL FROM') ||
          upper.startsWith('RCPT TO') ||
          upper.startsWith('NOOP') ||
          upper.startsWith('RSET')
        ) {
          socket.write('250 2.1.0 Ok\r\n');
        } else if (upper === 'DATA') {
          readingData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 Ok\r\n');
        }
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as net.AddressInfo;
  return {
    port: addr.port,
    received,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

describe('BOSLA Careers System & Job Applications — Real PostgreSQL & NestJS Integration', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let mediaDir = '';
  let app: INestApplication;
  let prisma: PrismaService;
  let mockSmtp: Awaited<ReturnType<typeof startMockSmtpServer>>;
  let dbPort = 54395;

  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;
  let liveEditorOnlyUser: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54395);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-careers-int-'));
    const pgDir = path.join(tmpDir, 'pg-data');
    mediaDir = path.join(tmpDir, 'media');
    await fs.mkdir(mediaDir, { recursive: true });

    mockSmtp = await startMockSmtpServer();

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_careers',
      password: 'bosla_careers_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_careers_db');

    const dbUrl = `postgresql://bosla_careers:bosla_careers_password@127.0.0.1:${dbPort}/bosla_careers_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_careers_cookie_secret_64_characters_minimum_required_xx';
    process.env.SESSION_SECRET = 'bosla_careers_session_secret_64_characters_minimum_required_x';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_careers_recovery_pepper_64_chars_minimum_required_x';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_careers_playback_secret_64_chars_minimum_required_x';
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY = 'bosla_careers_aes_256_gcm_master_key_2026_integration';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000';
    process.env.MEDIA_ROOT = mediaDir;
    process.env.USE_NGINX_ACCEL = 'false';

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    const migrationsDir = path.join(repoRoot, 'packages/db/prisma/migrations');
    await applySqlMigrationsSafely(pg, 'bosla_careers_db', migrationsDir);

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

    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    admin = await loginPhone(app, '+201000000001', 'BoslaAdmin#2026');
    await prisma.user.update({
      where: { phoneE164: '+201000000201' },
      data: { status: 'ACTIVE', email: 'student.careers@boslaagri.com' },
    });
    student = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');

    // Create a user who holds ONLY settings.manage (Live Editor) on TRAINING_COORDINATOR, NEVER careers permissions
    const coordHash = await argon2.hash('BoslaCoord#2026', { type: argon2.argon2id });
    const coordUser = await prisma.user.create({
      data: {
        fullName: 'محرر محتوى دون توظيف',
        phoneE164: '+201000000599',
        email: 'live.editor.only@boslaagri.com',
        passwordHash: coordHash,
        role: 'TRAINING_COORDINATOR',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
      },
    });
    const settingsPerm = await prisma.permissionDefinition.upsert({
      where: { code: 'settings.manage' },
      update: {},
      create: {
        code: 'settings.manage',
        module: 'Platform',
        nameAr: 'إعدادات المنصة والمحرر الحي',
        descriptionAr: 'تعديل محتوى المحرر الحي',
      },
    });
    const coordRole = await prisma.roleDefinition.findUniqueOrThrow({
      where: { code: 'TRAINING_COORDINATOR' },
    });
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: coordRole.id, permissionId: settingsPerm.id } },
      update: {},
      create: { roleId: coordRole.id, permissionId: settingsPerm.id },
    });
    await prisma.userRoleAssignment.upsert({
      where: { userId_roleId: { userId: coordUser.id, roleId: coordRole.id } },
      update: {},
      create: { userId: coordUser.id, roleId: coordRole.id },
    });
    liveEditorOnlyUser = await loginPhone(app, '+201000000599', 'BoslaCoord#2026');
  }, 150_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ mockSmtp, app, prisma, pg, tmpDir });
  });

  let createdJobId = '';
  let createdJobSlug = '';
  let arAppId = '';
  let enAppId = '';
  let arAppPdfBytes: Buffer;

  it('1. Ships zero fake published jobs in seed and handles draft creation + independent AR/EN publishing + salary visibility', async () => {
    const emptyAr = await request(app.getHttpServer()).get('/api/v1/catalog/careers?locale=ar').expect(200);
    const emptyEn = await request(app.getHttpServer()).get('/api/v1/catalog/careers?locale=en').expect(200);
    expect(emptyAr.body).toEqual([]);
    expect(emptyEn.body).toEqual([]);

    const createdRes = await admin.agent
      .post('/api/v1/admin/careers')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        slug: 'poultry-nutrition-lead',
        titleAr: 'أخصائي تغذية الدواجن',
        titleEn: 'Poultry Nutrition Specialist',
        departmentAr: 'الأبحاث والاستشارات',
        departmentEn: 'Research & Advisory',
        locationAr: 'القاهرة - مدينة نصر',
        locationEn: 'Cairo - Nasr City',
        workMode: 'HYBRID',
        employmentTypeCode: 'FULL_TIME',
        summaryAr: 'الإشراف على تركيبات الأعلاف وبرامج الكفاءة الغذائية للمزارع.',
        summaryEn: 'Oversee poultry feed formulations and farm nutritional efficiency.',
        responsibilitiesAr: 'تحليل نسب البروتين والطاقة وإعداد تقارير المزارع',
        responsibilitiesEn: 'Analyze feed conversion ratios and farm nutrition audits',
        requirementsAr: 'بكالوريوس طب بيطري أو زراعة، خبرة 3 سنوات',
        requirementsEn: 'Veterinary or Agriculture degree with 3+ years experience',
        experienceRequiredAr: '3 إلى 5 سنوات',
        experienceRequiredEn: '3-5 years',
        salaryMin: 18000,
        salaryMax: 26000,
        salaryCurrency: 'EGP',
        salaryVisible: false,
        headcount: 2,
      })
      .expect(201);

    createdJobId = createdRes.body.id;
    createdJobSlug = createdRes.body.slug;
    expect(createdJobSlug).toBe('poultry-nutrition-lead');
    expect(createdRes.body.arPublished).toBe(false);
    expect(createdRes.body.enPublished).toBe(false);

    // Neither AR nor EN public route reveals draft
    await request(app.getHttpServer()).get(`/api/v1/catalog/careers/${createdJobSlug}?locale=ar`).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/catalog/careers/${createdJobSlug}?locale=en`).expect(404);

    // Publish AR only
    await admin.agent
      .patch(`/api/v1/admin/careers/${createdJobId}/publish-locale`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ locale: 'ar', published: true })
      .expect(200);

    const pubAr = await request(app.getHttpServer())
      .get(`/api/v1/catalog/careers/${createdJobSlug}?locale=ar`)
      .expect(200);
    expect(pubAr.body.title).toBe('أخصائي تغذية الدواجن');
    expect(pubAr.body.salaryVisible).toBe(false);
    expect(pubAr.body.salaryMin).toBeNull();
    expect(pubAr.body.salaryMax).toBeNull();

    // EN still unpublished -> 404 on EN view & 400 on EN submit
    await request(app.getHttpServer()).get(`/api/v1/catalog/careers/${createdJobSlug}?locale=en`).expect(404);

    const arList = await request(app.getHttpServer()).get('/api/v1/catalog/careers?locale=ar').expect(200);
    expect(arList.body.some((j: any) => j.id === createdJobId)).toBe(true);
    const enListBefore = await request(app.getHttpServer()).get('/api/v1/catalog/careers?locale=en').expect(200);
    expect(enListBefore.body.some((j: any) => j.id === createdJobId)).toBe(false);

    // Enable salary visibility + publish EN independently
    await admin.agent
      .post('/api/v1/admin/careers')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        id: createdJobId,
        slug: createdJobSlug,
        titleAr: 'أخصائي تغذية الدواجن',
        titleEn: 'Poultry Nutrition Specialist',
        summaryAr: 'الإشراف على تركيبات الأعلاف وبرامج الكفاءة الغذائية للمزارع.',
        summaryEn: 'Oversee poultry feed formulations and farm nutritional efficiency.',
        workMode: 'HYBRID',
        employmentTypeCode: 'FULL_TIME',
        salaryMin: 18000,
        salaryMax: 26000,
        salaryCurrency: 'EGP',
        salaryVisible: true,
        arPublished: true,
        enPublished: true,
      })
      .expect(201);

    const pubEn = await request(app.getHttpServer())
      .get(`/api/v1/catalog/careers/${createdJobSlug}?locale=en`)
      .expect(200);
    expect(pubEn.body.title).toBe('Poultry Nutrition Specialist');
    expect(pubEn.body.salaryVisible).toBe(true);
    expect(pubEn.body.salaryMin).toBe(18000);
    expect(pubEn.body.salaryMax).toBe(26000);
  });

  it('2. Accepts unauthenticated guest application (with non-fatal SMTP disabled warning), rejects malicious CVs, handles idempotency & duplicate 409', async () => {
    // Missing consent rejected
    arAppPdfBytes = makeMinimalPdf('Dr Ahmed Saleh Poultry CV');
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .field('applicantName', 'د. أحمد صالح')
      .field('applicantEmail', 'dr.ahmed.saleh@example.com')
      .field('phone', '+201001234567')
      .field('privacyConsentAccepted', 'false')
      .field('submissionLocale', 'ar')
      .attach('cvFile', arAppPdfBytes, { filename: 'ahmed.pdf', contentType: 'application/pdf' })
      .expect(400);

    // Disguised PE executable rejected
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .field('applicantName', 'Attacker')
      .field('applicantEmail', 'bad1@example.com')
      .field('phone', '+201001234568')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'ar')
      .attach('cvFile', Buffer.from('MZ\x90\x00\x03\x00fake-exe'), {
        filename: 'resume.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // Macro-enabled DOCX rejected
    await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .field('applicantName', 'Macro Sender')
      .field('applicantEmail', 'bad2@example.com')
      .field('phone', '+201001234569')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'en')
      .attach('cvFile', makeMacroDocx(), {
        filename: 'macro.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      .expect(400);

    // Valid unauthenticated AR submit when SMTP is still disabled -> 201 OK + DB persisted + non-fatal warning
    const idemKey = 'idem_key_guest_ar_1';
    const okRes = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .set('X-Idempotency-Key', idemKey)
      .field('applicantName', 'د. أحمد صالح')
      .field('applicantEmail', 'dr.ahmed.saleh@example.com')
      .field('phone', '+201001234567')
      .field('portfolioUrl', 'https://linkedin.com/in/ahmed-vet')
      .field('coverMessage', 'خبرة أربع سنوات في برامج تغذية الدواجن.')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'ar')
      .attach('cvFile', arAppPdfBytes, { filename: 'dr-ahmed-cv.pdf', contentType: 'application/pdf' })
      .expect(201);

    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.idempotentReplay).toBe(false);
    expect(okRes.body.referenceCode).toMatch(/^JOB-[0-9A-F]{12}$/);
    expect(okRes.body.mail.dispatched).toBe(false);
    expect(okRes.body.mail.warning).toBeTruthy();

    // Idempotent retry with identical X-Idempotency-Key returns same ref cleanly without creating duplicate DB row
    const replayRes = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .set('X-Idempotency-Key', idemKey)
      .field('applicantName', 'د. أحمد صالح')
      .field('applicantEmail', 'dr.ahmed.saleh@example.com')
      .field('phone', '+201001234567')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'ar')
      .attach('cvFile', arAppPdfBytes, { filename: 'dr-ahmed-cv.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(replayRes.body.referenceCode).toBe(okRes.body.referenceCode);

    // Different idempotencyKey + SAME email -> 409 Conflict anti-enumeration
    const dupRes = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .set('X-Idempotency-Key', 'idem_key_guest_ar_different')
      .field('applicantName', 'مكرر')
      .field('applicantEmail', 'DR.AHMED.SALEH@EXAMPLE.COM')
      .field('phone', '+201001234567')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'en')
      .attach('cvFile', arAppPdfBytes, { filename: 'dup.pdf', contentType: 'application/pdf' })
      .expect(409);
    expect(dupRes.body.code).toBe('CAREER_DUPLICATE_APPLICATION');

    // Verify private disk storage outside web/public image dirs
    const dbApp = await prisma.jobApplication.findUniqueOrThrow({
      where: { referenceCode: okRes.body.referenceCode },
    });
    arAppId = dbApp.id;
    const privPath = path.join(mediaDir, 'private-cvs', dbApp.cvStorageKey);
    const stat = await fs.stat(privPath);
    expect(stat.isFile()).toBe(true);
    await request(app.getHttpServer()).get(`/api/v1/media/images/${dbApp.cvStorageKey}`).expect(404);

    // Internal Admin Notification created for Super Admin / Admin
    const adminNotif = await prisma.notification.findFirst({
      where: { userId: admin.user.id, type: 'CAREER_APPLICATION_RECEIVED' },
    });
    expect(adminNotif).toBeTruthy();
    expect(adminNotif?.actionUrl).toBe('/admin/careers?tab=applications');
    expect(adminNotif?.titleEn).toContain('Poultry Nutrition Specialist');
  });

  it('3. Dispatches localized English receipt + Admin SMTP alert cleanly when SMTP & policy email are configured', async () => {
    await admin.agent
      .put('/api/v1/admin/integrations/mail')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        isEnabled: true,
        host: '127.0.0.1',
        port: mockSmtp.port,
        secure: false,
        username: 'careers-mailer',
        password: 'careers-smtp-password',
        fromName: 'BOSLA Recruitment',
        fromEmail: 'noreply@boslaagri.com',
      })
      .expect(200);

    const policySave = await admin.agent
      .put('/api/v1/admin/careers/policy')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        adminNotificationEmail: 'recruitment@boslaagri.com',
        retentionDays: 180,
        maxCvSizeMb: 5,
      })
      .expect(200);
    expect(policySave.body.smtpEnabled).toBe(true);
    expect(policySave.body.effectiveAdminEmail).toBe('recruitment@boslaagri.com');

    const enDocx = makeMinimalValidDocx();
    const resEn = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .set('X-Idempotency-Key', 'idem_guest_en_docx_1')
      .field('applicantName', 'Dr. Sara Ibrahim')
      .field('applicantEmail', 'sara.ibrahim@example.com')
      .field('phone', '+201099887766')
      .field('portfolioUrl', 'https://github.com/sara-poultry')
      .field('coverMessage', '5 years poultry feed optimization.')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'en')
      .attach('cvFile', enDocx, {
        filename: 'Sara_CV.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
      .expect(201);

    expect(resEn.body.mail.dispatched).toBe(true);
    expect(resEn.body.mail.warning).toBeNull();

    const dbEnApp = await prisma.jobApplication.findUniqueOrThrow({
      where: { referenceCode: resEn.body.referenceCode },
    });
    enAppId = dbEnApp.id;
    expect(dbEnApp.confirmationEmailSentAt).toBeTruthy();
    expect(dbEnApp.adminEmailSentAt).toBeTruthy();

    // Wait briefly if needed and check mockSmtp received both applicant EN receipt & admin AR alert
    expect(mockSmtp.received.length).toBeGreaterThanOrEqual(2);
    const joinedEmails = mockSmtp.received.join('\n---EMAIL---\n');
    expect(joinedEmails).toContain('sara.ibrahim@example.com');
    expect(joinedEmails).toContain('Application Received');
    expect(joinedEmails).toContain('recruitment@boslaagri.com');
  });

  it('4. Strictly isolates Live Editor (settings.manage) from Careers/CV endpoints and secures CV downloads + silent status transitions', async () => {
    // The live editor requires ExactSuperAdmin, even with settings.manage.
    await admin.agent.get('/api/v1/admin/live-editor/state?pageKey=careers&locale=ar').expect(200);
    await liveEditorOnlyUser.agent.get('/api/v1/admin/live-editor/state?pageKey=careers&locale=ar').expect(403);

    // LIVE_EDITOR_ONLY and STUDENT get 403 on all careers admin & CV endpoints
    for (const actor of [liveEditorOnlyUser, student]) {
      await actor.agent.get('/api/v1/admin/careers').expect(403);
      await actor.agent.get('/api/v1/admin/careers/applications').expect(403);
      await actor.agent.get(`/api/v1/admin/careers/applications/${arAppId}`).expect(403);
      await actor.agent
        .post(`/api/v1/admin/careers/applications/${arAppId}/cv-token`)
        .set('X-CSRF-Token', actor.csrf)
        .expect(403);
      await actor.agent.get(`/api/v1/admin/careers/applications/${arAppId}/cv`).expect(403);
    }

    // Bad/forged signed download token rejected
    await request(app.getHttpServer()).get('/api/v1/careers/cv-download?token=forged.bad').expect(400);

    // Admin issues 60s signed CV download token -> downloads exact file with sandbox + nosniff + attachment headers
    const tokRes = await admin.agent
      .post(`/api/v1/admin/careers/applications/${arAppId}/cv-token`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);
    expect(tokRes.body.expiresInSeconds).toBe(60);
    expect(tokRes.body.downloadUrl).toContain('/api/v1/careers/cv-download?token=');

    const dlRes = await request(app.getHttpServer())
      .get(`/api/v1/careers/cv-download?token=${encodeURIComponent(tokRes.body.token)}`)
      .expect(200);
    expect(dlRes.headers['content-disposition']).toContain('attachment;');
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(dlRes.headers['content-security-policy']).toBe('sandbox');
    expect(Buffer.compare(Buffer.from(dlRes.body), arAppPdfBytes)).toBe(0);

    // Direct admin authenticated CV download also works cleanly
    const directRes = await admin.agent
      .get(`/api/v1/admin/careers/applications/${arAppId}/cv`)
      .expect(200);
    expect(Buffer.compare(Buffer.from(directRes.body), arAppPdfBytes)).toBe(0);

    // Update status SHORTLISTED -> ACCEPTED + add internal note -> check zero emails sent automatically!
    const emailCountBeforeStatus = mockSmtp.received.length;
    await admin.agent
      .patch(`/api/v1/admin/careers/applications/${arAppId}/status`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ status: 'ACCEPTED', internalNote: 'مرشح قوي للتعيين' })
      .expect(200);

    await admin.agent
      .post(`/api/v1/admin/careers/applications/${arAppId}/notes`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ noteText: 'مراجعة ثانية ناجحة مع لجنة التقييم' })
      .expect(201);

    expect(mockSmtp.received.length).toBe(emailCountBeforeStatus);

    const detail = await admin.agent.get(`/api/v1/admin/careers/applications/${arAppId}`).expect(200);
    expect(detail.body.status).toBe('ACCEPTED');
    expect(detail.body.statusLogs.length).toBeGreaterThanOrEqual(1);
    expect(detail.body.notes.length).toBeGreaterThanOrEqual(2);
  });

  it('5. Enforces operational close, expired deadline block, delete protection, archiving preservation & manual purge', async () => {
    // Delete locked while applications exist
    await admin.agent
      .delete(`/api/v1/admin/careers/${createdJobId}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(409);

    // Operational Close
    await admin.agent
      .patch(`/api/v1/admin/careers/${createdJobId}/state`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ isClosed: true })
      .expect(200);

    // Hidden from open listing, visible on detail with canApply=false
    const arListClosed = await request(app.getHttpServer()).get('/api/v1/catalog/careers?locale=ar').expect(200);
    expect(arListClosed.body.some((j: any) => j.id === createdJobId)).toBe(false);

    const detailClosedEn = await request(app.getHttpServer())
      .get(`/api/v1/catalog/careers/${createdJobSlug}?locale=en`)
      .expect(200);
    expect(detailClosedEn.body.isClosed).toBe(true);
    expect(detailClosedEn.body.canApply).toBe(false);

    // Direct API submission blocked in BOTH AR and EN when closed
    for (const loc of ['ar', 'en'] as const) {
      const closedApply = await request(app.getHttpServer())
        .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
        .field('applicantName', 'Blocked Closed')
        .field('applicantEmail', `closed.${loc}@example.com`)
        .field('phone', '+201001122334')
        .field('privacyConsentAccepted', 'true')
        .field('submissionLocale', loc)
        .attach('cvFile', makeMinimalPdf(), { filename: 'cv.pdf', contentType: 'application/pdf' })
        .expect(400);
      expect(closedApply.body.code).toBe('CAREER_APPLICATIONS_CLOSED');
    }

    // Archive hides from public detail while keeping applications intact in Admin
    await admin.agent
      .patch(`/api/v1/admin/careers/${createdJobId}/state`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ isArchived: true })
      .expect(200);

    await request(app.getHttpServer()).get(`/api/v1/catalog/careers/${createdJobSlug}?locale=ar`).expect(404);
    const appsAfterArchive = await admin.agent
      .get('/api/v1/admin/careers/applications?includeArchived=true')
      .expect(200);
    expect(appsAfterArchive.body.some((a: any) => a.id === arAppId)).toBe(true);
    expect(appsAfterArchive.body.some((a: any) => a.id === enAppId)).toBe(true);

    // Expired deadline test when reopened
    await admin.agent
      .post('/api/v1/admin/careers')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        id: createdJobId,
        slug: createdJobSlug,
        titleAr: 'أخصائي تغذية الدواجن',
        titleEn: 'Poultry Nutrition Specialist',
        summaryAr: 'الإشراف على تركيبات الأعلاف وبرامج الكفاءة الغذائية للمزارع.',
        summaryEn: 'Oversee poultry feed formulations and farm nutritional efficiency.',
        applicationDeadline: '2020-01-01T00:00:00.000Z',
        arPublished: true,
        enPublished: true,
        isClosed: false,
        isArchived: false,
      })
      .expect(201);

    const expiredDetail = await request(app.getHttpServer())
      .get(`/api/v1/catalog/careers/${createdJobSlug}?locale=ar`)
      .expect(200);
    expect(expiredDetail.body.isDeadlinePassed).toBe(true);
    expect(expiredDetail.body.canApply).toBe(false);

    await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
      .field('applicantName', 'Expired')
      .field('applicantEmail', 'expired@example.com')
      .field('phone', '+201001122335')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'ar')
      .attach('cvFile', makeMinimalPdf(), { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(400);

    // Manual purge removes DB row + private CV file on disk
    const appRow = await prisma.jobApplication.findUniqueOrThrow({ where: { id: arAppId } });
    const cvDiskPath = path.join(mediaDir, 'private-cvs', appRow.cvStorageKey);
    await admin.agent
      .delete(`/api/v1/admin/careers/applications/${arAppId}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    await expect(fs.access(cvDiskPath)).rejects.toThrow();

    await admin.agent
      .delete(`/api/v1/admin/careers/applications/${enAppId}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
  });

  it('6. Rejects POST /apply on draft/unpublished locale, rejects expired CV token & storage paths, defeats concurrent duplicate race, and unlinks temp CV on DB failure', async () => {
    const storage = app.get(MediaStorageService);
    const redisSvc = app.get(RedisService) as any;
    const throttlerStore = app.get(ThrottlerStorage) as any;
    const clearRateLimits = () => {
      redisSvc.memoryCounters?.clear?.();
      throttlerStore?.storage?.clear?.();
    };
    clearRateLimits();

    // 1) Create completely unpublished draft job -> direct POST /apply rejected (400 CAREER_NOT_PUBLISHED)
    const draftJob = await admin.agent
      .post('/api/v1/admin/careers')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        slug: 'draft-only-role',
        titleAr: 'وظيفة مسودة',
        titleEn: 'Draft Role',
        summaryAr: 'ملخص وظيفة مسودة داخلية.',
        summaryEn: 'Draft summary.',
        arPublished: false,
        enPublished: false,
      })
      .expect(201);

    const draftApply = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${draftJob.body.slug}/apply`)
      .field('applicantName', 'Draft Applicant')
      .field('applicantEmail', 'draft.applicant@example.com')
      .field('phone', '+201001122390')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'ar')
      .attach('cvFile', makeMinimalPdf(), { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(400);
    expect(draftApply.body.code).toBe('CAREER_NOT_PUBLISHED');

    // Publish AR only -> direct EN submission rejected (400 CAREER_NOT_PUBLISHED)
    await admin.agent
      .patch(`/api/v1/admin/careers/${draftJob.body.id}/publish-locale`)
      .set('X-CSRF-Token', admin.csrf)
      .send({ locale: 'ar', published: true })
      .expect(200);

    const enUnpubApply = await request(app.getHttpServer())
      .post(`/api/v1/catalog/careers/${draftJob.body.slug}/apply`)
      .field('applicantName', 'English Applicant')
      .field('applicantEmail', 'en.unpub@example.com')
      .field('phone', '+201001122391')
      .field('privacyConsentAccepted', 'true')
      .field('submissionLocale', 'en')
      .attach('cvFile', makeMinimalPdf(), { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(400);
    expect(enUnpubApply.body.code).toBe('CAREER_NOT_PUBLISHED');

    // Clean up draft job
    await admin.agent
      .delete(`/api/v1/admin/careers/${draftJob.body.id}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);

    // 2) Concurrent duplicate POST /apply race -> 1 row in DB + 1 file in private-cvs
    // Re-publish main job with a future deadline
    await admin.agent
      .post('/api/v1/admin/careers')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        id: createdJobId,
        slug: createdJobSlug,
        titleAr: 'أخصائي تغذية الدواجن',
        titleEn: 'Poultry Nutrition Specialist',
        summaryAr: 'الإشراف على تركيبات الأعلاف وبرامج الكفاءة الغذائية للمزارع.',
        summaryEn: 'Oversee poultry feed formulations and farm nutritional efficiency.',
        applicationDeadline: '2030-01-01T00:00:00.000Z',
        arPublished: true,
        enPublished: true,
        isClosed: false,
        isArchived: false,
      })
      .expect(201);

    const filesBeforeRace = await fs.readdir(storage.privateCvsDir).catch(() => []);
    const [raceA, raceB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
        .set('X-Idempotency-Key', 'race_key_1')
        .field('applicantName', 'د. سباق أول')
        .field('applicantEmail', 'race.applicant@example.com')
        .field('phone', '+201001122401')
        .field('privacyConsentAccepted', 'true')
        .field('submissionLocale', 'ar')
        .attach('cvFile', makeMinimalPdf('Race CV A'), { filename: 'race-a.pdf', contentType: 'application/pdf' }),
      request(app.getHttpServer())
        .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
        .set('X-Idempotency-Key', 'race_key_2')
        .field('applicantName', 'د. سباق ثاني')
        .field('applicantEmail', 'RACE.APPLICANT@example.com')
        .field('phone', '+201001122402')
        .field('privacyConsentAccepted', 'true')
        .field('submissionLocale', 'ar')
        .attach('cvFile', makeMinimalPdf('Race CV B'), { filename: 'race-b.pdf', contentType: 'application/pdf' }),
    ]);

    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([201, 409]);

    const raceDbRows = await prisma.jobApplication.findMany({
      where: { jobId: createdJobId, emailNormalized: 'race.applicant@example.com' },
    });
    expect(raceDbRows.length).toBe(1);
    const raceApp = raceDbRows[0];

    const filesAfterRace = await fs.readdir(storage.privateCvsDir).catch(() => []);
    expect(filesAfterRace.length).toBe(filesBeforeRace.length + 1);
    expect(filesAfterRace).toContain(raceApp.cvStorageKey);

    // 3) Expired CV signed token -> 400 + direct storage paths blocked (400/404)
    const expiredToken = storage.signCvDownloadToken({
      applicationId: raceApp.id,
      actorId: admin.user.id,
      exp: Math.floor(Date.now() / 1000) - 30,
    });
    await request(app.getHttpServer())
      .get(`/api/v1/careers/cv-download?token=${encodeURIComponent(expiredToken)}`)
      .expect(400);

    await request(app.getHttpServer())
      .get(`/api/v1/media/images/${raceApp.cvStorageKey}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/uploads/${raceApp.cvStorageKey}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/media/images/..%2Fprivate-cvs%2F${raceApp.cvStorageKey}`)
      .expect((res) => expect([400, 404]).toContain(res.status));

    // 4) DB transaction failure unlinks uploaded CV file (zero orphan on disk)
    const txSpy = vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('Simulated DB failure'));
    try {
      const failRes = await request(app.getHttpServer())
        .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
        .set('X-Idempotency-Key', 'tx_fail_key_1')
        .field('applicantName', 'Failed TX')
        .field('applicantEmail', 'tx.fail@example.com')
        .field('phone', '+201001122405')
        .field('privacyConsentAccepted', 'true')
        .field('submissionLocale', 'en')
        .attach('cvFile', makeMinimalPdf('Should be unlinked'), { filename: 'fail.pdf', contentType: 'application/pdf' });
      expect(failRes.status).toBeGreaterThanOrEqual(500);
    } finally {
      txSpy.mockRestore();
    }
    const filesAfterFailure = await fs.readdir(storage.privateCvsDir).catch(() => []);
    expect(filesAfterFailure.length).toBe(filesAfterRace.length);

    // Purge race app & confirm file deleted
    await admin.agent
      .delete(`/api/v1/admin/careers/applications/${raceApp.id}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    const filesAfterPurge = await fs.readdir(storage.privateCvsDir).catch(() => []);
    expect(filesAfterPurge.length).toBe(filesBeforeRace.length);

    // 5) Rate limit enforcement & clean delete
    clearRateLimits();
    let gotRateLimited = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      const rlRes = await request(app.getHttpServer())
        .post(`/api/v1/catalog/careers/${createdJobSlug}/apply`)
        .field('applicantName', `Burst ${attempt}`)
        .field('applicantEmail', `burst.${attempt}@example.com`)
        .field('phone', '+201001122339')
        .field('privacyConsentAccepted', 'true')
        .field('submissionLocale', 'ar')
        .attach('cvFile', makeMinimalPdf(), { filename: 'cv.pdf', contentType: 'application/pdf' });
      if (rlRes.status === 429) {
        gotRateLimited = true;
        break;
      }
    }
    expect(gotRateLimited).toBe(true);

    // Purge applications created during burst before deleting empty job
    const remainingBurstApps = await prisma.jobApplication.findMany({
      where: { jobId: createdJobId },
      select: { id: true },
    });
    for (const appRow of remainingBurstApps) {
      await admin.agent
        .delete(`/api/v1/admin/careers/applications/${appRow.id}`)
        .set('X-CSRF-Token', admin.csrf)
        .expect(200);
    }

    // Now that zero applications remain, admin can delete empty job
    await admin.agent
      .delete(`/api/v1/admin/careers/${createdJobId}`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
  });
});
