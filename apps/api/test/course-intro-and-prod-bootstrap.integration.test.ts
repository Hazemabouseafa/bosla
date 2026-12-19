import { MockArabyBotGateway } from './mock-arabybot.helper';
import { ARABYBOT_HTTP_TRANSPORT } from '../src/modules/whatsapp-otp/otp-provider.interface';
import { vi } from 'vitest';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runProdCleanup } from '../../../infrastructure/scripts/prod-cleanup';
import { seedProductionDatabase } from '../../../packages/db/prisma/seed-production';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma.service';
import { configureApp } from '../src/main';
import {
  applySqlMigrationsSafely,
  reserveIsolatedPort,
  teardownIsolatedTestEnv,
} from './isolated-pg.helper';

const execFileAsync = promisify(execFile);

async function createReadyHlsAsset(params: {
  prisma: PrismaClient;
  mediaDir: string;
  instructorId: string;
  titleAr: string;
  suffix: string;
}) {
  const asset = await params.prisma.videoAsset.create({
    data: {
      instructorId: params.instructorId,
      titleAr: params.titleAr,
      originalFilename: `intro-${params.suffix}.mp4`,
      sourcePath: `intro-${params.suffix}.mp4`,
      status: 'READY',
      durationSeconds: 75,
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceSizeBytes: BigInt(1024 * 512),
      hlsTotalBytes: BigInt(1024 * 64),
      qualities: ['480p'],
      processingProgress: 100,
    },
  });

  const hlsAssetDir = path.join(params.mediaDir, 'hls', asset.id);
  const qDir = path.join(hlsAssetDir, '480p');
  await fs.mkdir(qDir, { recursive: true });
  await fs.writeFile(
    path.join(hlsAssetDir, 'master.m3u8'),
    '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=854x480\n480p/index.m3u8\n',
    'utf8',
  );
  await fs.writeFile(
    path.join(qDir, 'index.m3u8'),
    '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:10\n#EXTINF:10.0,\nseg_00000.ts\n#EXT-X-ENDLIST\n',
    'utf8',
  );
  await fs.writeFile(path.join(qDir, 'seg_00000.ts'), Buffer.alloc(512, 0x47));

  const updated = await params.prisma.videoAsset.update({
    where: { id: asset.id },
    data: { hlsMasterPath: `${asset.id}/master.m3u8` },
  });
  return updated;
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

describe('1. Clean Production Bootstrap, Demo Guards & Real Course E2E Lifecycle', () => {
  let pg: EmbeddedPostgres | null = null;
  let tmpDir = '';
  let mediaDir = '';
  let dbUrl = '';
  let directPrisma: PrismaClient | null = null;
  let app: INestApplication | null = null;
  let appPrisma: PrismaService | null = null;

  const gateway = new MockArabyBotGateway();
  beforeAll(async () => {
    vi.stubEnv('ARABYBOT_FORCE_ENV', 'true');
    vi.stubEnv('ARABYBOT_ENABLED', 'true');
    vi.stubEnv('ARABYBOT_PUBLIC_KEY', gateway.publicKey);
    vi.stubEnv('ARABYBOT_SECRET_KEY', gateway.secretKey);
    vi.stubEnv('ARABYBOT_HMAC_ENABLED', 'true');
    const dbPort = await reserveIsolatedPort(54397);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-prod-bootstrap-'));
    mediaDir = path.join(tmpDir, 'media');
    await fs.mkdir(mediaDir, { recursive: true });

    pg = new EmbeddedPostgres({
      databaseDir: path.join(tmpDir, 'pg-data'),
      user: 'bosla_prod',
      password: 'bosla_prod_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_prod_clean_db');

    dbUrl = `postgresql://bosla_prod:bosla_prod_password@127.0.0.1:${dbPort}/bosla_prod_clean_db?schema=public`;
    process.env.DATABASE_URL = dbUrl;
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    await applySqlMigrationsSafely(
      pg,
      'bosla_prod_clean_db',
      path.join(repoRoot, 'packages/db/prisma/migrations'),
    );

    directPrisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  }, 120_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    await directPrisma?.$disconnect().catch(() => {});
    await teardownIsolatedTestEnv({ app, prisma: appPrisma, pg, tmpDir });
  }, 60_000);

  it('refuses demo seed in NODE_ENV=production and validates BOSLA_OWNER_* env inputs strictly', async () => {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    const demoSeedPath = path.join(repoRoot, 'packages/db/prisma/seed.ts');
    const tsxBin = path.join(
      repoRoot,
      'node_modules/.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );

    // 1. seed.ts MUST fail immediately under NODE_ENV=production
    let demoSeedFailed = false;
    try {
      await execFileAsync(tsxBin, [demoSeedPath], {
        env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: dbUrl },
        shell: process.platform === 'win32',
      });
    } catch {
      demoSeedFailed = true;
    }
    expect(demoSeedFailed).toBe(true);
    expect(await directPrisma!.user.count()).toBe(0);

    // 2. seedProductionDatabase rejects missing owner vars, demo phones, demo domains, weak passwords
    await expect(
      seedProductionDatabase({ prisma: directPrisma!, env: {} }),
    ).rejects.toThrow(/Missing required owner/);

    await expect(
      seedProductionDatabase({
        prisma: directPrisma!,
        env: {
          BOSLA_OWNER_FULL_NAME: 'د. مالك المنصة',
          BOSLA_OWNER_PHONE: '+201000000001',
          BOSLA_OWNER_EMAIL: 'owner@livestockacademy.org',
          BOSLA_OWNER_PASSWORD: 'Str0ng!ProdOwner#2026',
        },
      }),
    ).rejects.toThrow(/demo\/reserved phone/);

    await expect(
      seedProductionDatabase({
        prisma: directPrisma!,
        env: {
          BOSLA_OWNER_FULL_NAME: 'د. مالك المنصة',
          BOSLA_OWNER_PHONE: '+201099887755',
          BOSLA_OWNER_EMAIL: 'admin@boslaagri.com',
          BOSLA_OWNER_PASSWORD: 'Str0ng!ProdOwner#2026',
        },
      }),
    ).rejects.toThrow(/placeholder or demo domain/);

    await expect(
      seedProductionDatabase({
        prisma: directPrisma!,
        env: {
          BOSLA_OWNER_FULL_NAME: 'د. مالك المنصة',
          BOSLA_OWNER_PHONE: '+201099887755',
          BOSLA_OWNER_EMAIL: 'owner@livestockacademy.org',
          BOSLA_OWNER_PASSWORD: 'BoslaAdmin#2026',
        },
      }),
    ).rejects.toThrow(/forbidden demo or weak password/);
  }, 30_000);

  it('bootstraps clean production DB idempotently without demo records and runs real owner+student course workflow', async () => {
    const ownerEnv = {
      BOSLA_OWNER_FULL_NAME: 'د. طارق عبد الله — المالك',
      BOSLA_OWNER_PHONE: '01099887755',
      BOSLA_OWNER_EMAIL: 'tariq.owner@livestockfield.org',
      BOSLA_OWNER_PASSWORD: 'R3al!OwnerPass#2026Secure',
    };

    const firstRun = await seedProductionDatabase({
      prisma: directPrisma!,
      env: ownerEnv,
    });
    expect(firstRun.ownerCreated).toBe(true);
    expect(firstRun.ownerPhoneE164).toBe('+201099887755');
    expect(firstRun.revisionsCreated).toBe(2);

    // Strictly 1 user (SUPER_ADMIN), ZERO demo content
    expect(await directPrisma!.user.count()).toBe(1);
    expect(await directPrisma!.course.count()).toBe(0);
    expect(await directPrisma!.category.count()).toBe(0);
    expect(await directPrisma!.cmsPartner.count()).toBe(0);
    expect(await directPrisma!.cmsTestimonial.count()).toBe(0);
    expect(await directPrisma!.careerOpportunity.count()).toBe(0);
    expect(await directPrisma!.leadSubmission.count()).toBe(0);

    // Ensure published AR & EN revisions exist cleanly with no fake contact fallbacks
    const revisions = await directPrisma!.siteLayoutRevision.findMany({
      where: { status: 'PUBLISHED' },
    });
    expect(revisions.length).toBe(2);
    for (const rev of revisions) {
      const serialized = JSON.stringify(rev.config);
      expect(serialized).not.toContain('201001226683');
      expect(serialized).not.toContain('support@boslaagri.com');
    }

    // Re-running seedProductionDatabase is idempotent and NEVER resets owner's custom passwordHash!
    const customHash = await argon2.hash('CustomRotated!Pass#2026', { type: argon2.argon2id });
    await directPrisma!.user.update({
      where: { id: firstRun.ownerId },
      data: { passwordHash: customHash },
    });
    const secondRun = await seedProductionDatabase({
      prisma: directPrisma!,
      env: ownerEnv,
    });
    expect(secondRun.ownerCreated).toBe(false);
    expect(secondRun.revisionsCreated).toBe(0);
    const ownerAfterSecond = await directPrisma!.user.findUniqueOrThrow({
      where: { id: firstRun.ownerId },
    });
    expect(ownerAfterSecond.passwordHash).toBe(customHash);

    // Restore owner password to ownerEnv value before booting HTTP API
    const restoredHash = await argon2.hash(ownerEnv.BOSLA_OWNER_PASSWORD, {
      type: argon2.argon2id,
    });
    await directPrisma!.user.update({
      where: { id: firstRun.ownerId },
      data: { passwordHash: restoredHash },
    });

    process.env.NODE_ENV = 'test';
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.SESSION_SECRET = 'bosla_prod_test_session_secret_64_characters_minimum_required';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_prod_test_recovery_pepper_64_characters_minimum_req';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_prod_test_playback_secret_64_characters_minimum_req';
    process.env.PAYMOB_MODE = 'sandbox';
    process.env.PAYMOB_HMAC_SECRET = 'bosla_prod_test_paymob_hmac';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.MEDIA_ROOT = mediaDir;
    process.env.USE_NGINX_ACCEL = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).overrideProvider(ARABYBOT_HTTP_TRANSPORT).useValue(gateway.transport).compile();
    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();
    appPrisma = app.get(PrismaService);

    // Public catalog is cleanly empty without fake data or leaked contacts
    const homeRes = await request(app.getHttpServer()).get('/api/v1/catalog/home').expect(200);
    expect(homeRes.body.courses || []).toEqual([]);
    const layoutRes = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    expect(layoutRes.body.config?.contact?.whatsapp || '').toBe('');
    expect(layoutRes.body.config?.contact?.email || '').toBe('');

    // Owner SUPER_ADMIN login works
    const ownerSession = await loginPhone(app, '+201099887755', ownerEnv.BOSLA_OWNER_PASSWORD);
    expect(ownerSession.user.role).toBe('SUPER_ADMIN');

    // Public /register/phone assigns STUDENT ONLY even if client tampers with role
    const challenge = await request(app.getHttpServer())
      .post('/api/v1/auth/register/phone')
      .send({
        fullName: 'متدرب إنتاجي أول',
        countryCode: '+20',
        phoneNumber: '01122334455',
        password: 'RealStudent#2026',
        confirmPassword: 'RealStudent#2026',
        acceptTerms: true,
        acceptPrivacy: true,
        role: 'ADMIN',
      })
      .expect(201);
    const stuRegisterRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register/phone/verify-otp')
      .send({
        registrationToken: challenge.body.registrationToken,
        challengeToken: challenge.body.challenge.challengeToken,
        code: gateway.latestCodeForPhone('+201122334455'),
      })
      .expect(201);

    expect(stuRegisterRes.body.user.role).toBe('STUDENT');

    // Activate student and have Owner create + publish a real course with intro video + lesson
    const studentUser = await appPrisma.user.update({
      where: { id: stuRegisterRes.body.user.id },
      data: { status: 'ACTIVE' },
    });
    const studentSession = await loginPhone(app, '+201122334455', 'RealStudent#2026');

    const introAsset = await createReadyHlsAsset({
      prisma: directPrisma!,
      mediaDir,
      instructorId: firstRun.ownerId,
      titleAr: 'مقدمة الكورس الإنتاجي الأول',
      suffix: 'real-1',
    });

    const cat = await directPrisma!.category.create({
      data: { slug: 'field-operations', nameAr: 'إدارة المزارع الفعلية', sortOrder: 1 },
    });

    const createdCourseRes = await ownerSession.agent
      .post('/api/v1/admin/courses')
      .set('X-CSRF-Token', ownerSession.csrf)
      .send({
        slug: 'real-production-course',
        instructorId: firstRun.ownerId,
        categoryId: cat.id,
        titleAr: 'البرنامج الإنتاجي المعتمد الأول',
        subtitleAr: 'برنامج واقعي بدون أي بيانات تجريبية',
        descriptionAr: 'برنامج متكامل أُنشئ من لوحة المالك على قاعدة إنتاجية نظيفة.',
        isFree: true,
        includedInMembership: false,
        allowIndividualPurchase: false,
        difficulty: 'INTERMEDIATE',
        deliveryMode: 'RECORDED',
        introVideoId: introAsset.id,
      })
      .expect(201);

    const courseId = createdCourseRes.body.id as string;
    const sec = await directPrisma!.courseSection.create({
      data: {
        courseVersionId: createdCourseRes.body.draftVersionId,
        titleAr: 'الوحدة الأولى',
        sortOrder: 1,
      },
    });
    const lesson = await directPrisma!.lesson.create({
      data: {
        sectionId: sec.id,
        stableKey: 'lesson-real-1',
        titleAr: 'الدرس التطبيقي الأول',
        type: 'ARTICLE',
        articleContentAr: 'محتوى الدرس الفعلي الأول.',
        durationSeconds: 300,
        sortOrder: 1,
      },
    });

    await ownerSession.agent
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('X-CSRF-Token', ownerSession.csrf)
      .expect(201);

    // Student enrolls, views/skips intro, finishes real lesson
    await studentSession.agent
      .post(`/api/v1/learning/courses/${courseId}/enroll`)
      .set('X-CSRF-Token', studentSession.csrf)
      .expect(201);

    const playerBefore = await studentSession.agent
      .get('/api/v1/learning/courses/real-production-course/player')
      .expect(200);
    expect(playerBefore.body.introVideo?.id).toBe(introAsset.id);
    expect(playerBefore.body.introState?.seenOrSkipped).toBe(false);

    const sync = (changes: object[]) => studentSession.agent
      .post(`/api/v1/learning/lessons/${lesson.id}/notes/sync`)
      .set('X-CSRF-Token', studentSession.csrf)
      .send({ changes }).expect(201);
    const note = { id: 'test-note', at: 12, text: 'مراجعة الدرس' };
    expect((await sync([note])).body).toEqual([note]);
    expect((await sync([])).body).toEqual([note]);
    const library=await studentSession.agent.get('/api/v1/learning/study-library').expect(200);
    expect(library.body.courses[0].lessons[0].notes[0]).toMatchObject(note);
    expect((await sync([{ ...note, removed: true }])).body).toEqual([]);
    expect((await sync([note])).body).toEqual([]);
    expect((await studentSession.agent.get('/api/v1/learning/dashboard').expect(200)).body.completedDates).toEqual([]);

    await studentSession.agent
      .post(`/api/v1/learning/courses/${courseId}/intro-state`)
      .set('X-CSRF-Token', studentSession.csrf)
      .send({ action: 'SKIPPED' })
      .expect(201);

    await studentSession.agent
      .post(`/api/v1/learning/lessons/${lesson.id}/progress`)
      .set('X-CSRF-Token', studentSession.csrf)
      .send({
        watchedSeconds: 300,
        durationSeconds: 300,
        progressPercent: 100,
        isCompleted: true,
        clientSequence: 1,
      })
      .expect(201);

    const enrollRow = await directPrisma!.courseEnrollment.findUnique({
      where: { userId_courseId: { userId: studentUser.id, courseId } },
    });
    expect(enrollRow).toBeTruthy();

    // prodCleanup dry-run reports 0 demo rows & protects real owner, student, course, enrollment
    const drySummary = await runProdCleanup({
      prisma: directPrisma!,
      mediaRoot: mediaDir,
      dryRun: true,
    });
    expect(drySummary.demoCounts.users).toBe(0);
    expect(drySummary.demoCounts.courses).toBe(0);
    expect(drySummary.protectedRealCounts.realUsers).toBe(1);
    expect(drySummary.protectedRealCounts.realCourses).toBe(1);
    expect(drySummary.protectedRealCounts.realEnrollments).toBe(1);

    // Without --force, --execute MUST abort when non-demo real users/enrollments exist
    await expect(
      runProdCleanup({
        prisma: directPrisma!,
        mediaRoot: mediaDir,
        dryRun: false,
        force: false,
      }),
    ).rejects.toThrow(/Safety stop/);
  }, 60_000);
});

describe('2. Course Intro Video — Strict Authorization, Draft Isolation & Zero Progress Coupling', () => {
  let pg: EmbeddedPostgres | null = null;
  let tmpDir = '';
  let mediaDir = '';
  let app: INestApplication | null = null;
  let prisma: PrismaService | null = null;

  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let instructor: Awaited<ReturnType<typeof loginPhone>>;
  let enrolledStudent: Awaited<ReturnType<typeof loginPhone>>;
  let outsiderStudent: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    const dbPort = await reserveIsolatedPort(54399);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-intro-int-'));
    mediaDir = path.join(tmpDir, 'media');
    await fs.mkdir(mediaDir, { recursive: true });

    pg = new EmbeddedPostgres({
      databaseDir: path.join(tmpDir, 'pg-data'),
      user: 'bosla_intro',
      password: 'bosla_intro_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_intro_db');

    const dbUrl = `postgresql://bosla_intro:bosla_intro_password@127.0.0.1:${dbPort}/bosla_intro_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.SESSION_SECRET = 'bosla_intro_session_secret_64_characters_minimum_required_x';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_intro_recovery_pepper_64_characters_minimum_required';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_intro_playback_secret_64_characters_minimum_required';
    process.env.PAYMOB_MODE = 'sandbox';
    process.env.PAYMOB_HMAC_SECRET = 'bosla_intro_paymob_hmac';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.MEDIA_ROOT = mediaDir;
    process.env.USE_NGINX_ACCEL = 'false';

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    await applySqlMigrationsSafely(
      pg,
      'bosla_intro_db',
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
    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    admin = await loginPhone(app, '+201000000001', 'BoslaAdmin#2026');
    instructor = await loginPhone(app, '+201000000101', 'BoslaInstructor#2026');
    enrolledStudent = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');

    const outsiderHash = await argon2.hash('Outsider#2026', { type: argon2.argon2id });
    await prisma.user.create({
      data: {
        fullName: 'متدرب غير مشترك',
        phoneE164: '+201000000299',
        email: 'outsider@boslaagri.com',
        passwordHash: outsiderHash,
        role: 'STUDENT',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
      },
    });
    outsiderStudent = await loginPhone(app, '+201000000299', 'Outsider#2026');
  }, 150_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  }, 60_000);

  it('enforces draft isolation, strict course entitlement for intro HLS streaming, independent student watch/skip state & zero LessonProgress/certificate impact', async () => {
    const pubIntroAsset = await createReadyHlsAsset({
      prisma: prisma!,
      mediaDir,
      instructorId: instructor.user.id,
      titleAr: 'مقدمة الكورس المنشورة',
      suffix: 'pub',
    });
    const draftIntroAsset = await createReadyHlsAsset({
      prisma: prisma!,
      mediaDir,
      instructorId: instructor.user.id,
      titleAr: 'مقدمة الكورس المسودة',
      suffix: 'draft',
    });
    const processingIntroAsset = await prisma!.videoAsset.create({
      data: {
        instructorId: instructor.user.id,
        titleAr: 'مقدمة قيد المعالجة',
        originalFilename: 'proc.mp4',
        sourcePath: 'proc.mp4',
        status: 'PROCESSING',
        processingProgress: 45,
        sourceSizeBytes: BigInt(1024),
      },
    });
    const failedIntroAsset = await prisma!.videoAsset.create({
      data: {
        instructorId: instructor.user.id,
        titleAr: 'مقدمة فاشلة',
        originalFilename: 'fail.mp4',
        sourcePath: 'fail.mp4',
        status: 'FAILED',
        processingError: 'FFmpeg decode failure simulation',
        sourceSizeBytes: BigInt(1024),
      },
    });

    const cat = await prisma!.category.findFirstOrThrow();

    // Create course with PROCESSING intro first -> instructor replaces with FAILED -> then READY pubIntroAsset
    const createRes = await instructor.agent
      .post('/api/v1/instructor/courses')
      .set('X-CSRF-Token', instructor.csrf)
      .send({
        slug: 'intro-lifecycle-paid-course',
        categoryId: cat.id,
        titleAr: 'كورس مقدمة الفيديو المدفوع',
        titleEn: 'Paid Course Introduction',
        subtitleAr: 'اختبار كامل لدورة حياة مقدمة الكورس',
        descriptionAr: 'وصف تفصيلي لاختبار فصل المقدمة عن تقدم الدروس والشهادات.',
        isFree: false,
        priceCents: 45000,
        includedInMembership: false,
        allowIndividualPurchase: true,
        introVideoAssetId: processingIntroAsset.id,
      })
      .expect(201);
    const courseId = createRes.body.id as string;

    // Staff checks PROCESSING state cleanly
    const procReadiness = await instructor.agent
      .get(`/api/v1/learning/courses/${courseId}/intro/playback-readiness`)
      .expect(200);
    expect(procReadiness.body.status).toBe('PROCESSING');
    expect(procReadiness.body.readyForPlayback).toBe(false);

    // Update draft to FAILED -> status accurately reflects FAILED without crashing player
    await instructor.agent
      .put(`/api/v1/instructor/courses/${courseId}`)
      .set('X-CSRF-Token', instructor.csrf)
      .send({
        titleAr: 'كورس مقدمة الفيديو المدفوع',
        titleEn: 'Paid Course Introduction',
        descriptionAr: 'وصف تفصيلي لاختبار فصل المقدمة عن تقدم الدروس والشهادات.',
        introVideoId: failedIntroAsset.id,
      })
      .expect(200);

    const failReadiness = await instructor.agent
      .get(`/api/v1/learning/courses/${courseId}/intro/playback-readiness`)
      .expect(200);
    expect(failReadiness.body.status).toBe('FAILED');
    expect(failReadiness.body.processingError).toContain('FFmpeg');

    // Attach pubIntroAsset + 1 real published lesson, then publish course
    await instructor.agent
      .put(`/api/v1/instructor/courses/${courseId}`)
      .set('X-CSRF-Token', instructor.csrf)
      .send({
        titleAr: 'كورس مقدمة الفيديو المدفوع',
        titleEn: 'Paid Course Introduction',
        descriptionAr: 'وصف تفصيلي لاختبار فصل المقدمة عن تقدم الدروس والشهادات.',
        introVideoId: pubIntroAsset.id,
      })
      .expect(200);

    const sec = await prisma!.courseSection.create({
      data: {
        courseVersionId: createRes.body.draftVersionId,
        titleAr: 'الوحدة التطبيقية',
        sortOrder: 1,
      },
    });
    const realLesson = await prisma!.lesson.create({
      data: {
        sectionId: sec.id,
        stableKey: 'actual-lesson-1',
        titleAr: 'الدرس الفعلي الأول',
        type: 'ARTICLE',
        articleContentAr: 'شرح الدرس الفعلي الوحيد في هذا الكورس.',
        durationSeconds: 180,
        sortOrder: 1,
      },
    });

    await admin.agent
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);

    // Instructor creates newer draft version changing ONLY draftVersion.introVideoId to draftIntroAsset.id (NOT published!)
    await instructor.agent
      .patch(`/api/v1/instructor/courses/${courseId}/draft`)
      .set('X-CSRF-Token', instructor.csrf)
      .send({
        titleAr: 'كورس مقدمة الفيديو المدفوع',
        titleEn: 'Paid Course Introduction',
        descriptionAr: 'مسودة أحدث بمقدمة غير منشورة.',
        introVideoId: draftIntroAsset.id,
      })
      .expect(200);

    // Grant direct purchase ONLY to enrolledStudent (outsiderStudent remains unentitled!)
    await prisma!.directPurchase.create({
      data: {
        userId: enrolledStudent.user.id,
        courseId,
        amountCents: 45000,
      },
    });
    await prisma!.courseEnrollment.create({
      data: {
        userId: enrolledStudent.user.id,
        courseId,
        source: 'PURCHASE',
      },
    });

    const copied = await instructor.agent
      .post(`/api/v1/instructor/courses/${courseId}/copy`)
      .set('X-CSRF-Token', instructor.csrf)
      .expect(201);
    const draftCopy = await prisma!.course.findUniqueOrThrow({
      where: { id: copied.body.id },
      include: {
        draftVersion: { include: { sections: { include: { lessons: true } } } },
        _count: { select: { enrollments: true } },
      },
    });
    expect(draftCopy.id).not.toBe(courseId);
    expect(draftCopy.status).toBe('DRAFT');
    expect(draftCopy.publishedVersionId).toBeNull();
    expect(draftCopy._count.enrollments).toBe(0);
    expect(await prisma!.directPurchase.count({ where: { courseId: draftCopy.id } })).toBe(0);
    expect(draftCopy.draftVersion?.introVideoId).toBe(draftIntroAsset.id);
    const copiedLesson = draftCopy.draftVersion!.sections[0]!.lessons[0]!;
    expect(copiedLesson.stableKey).not.toBe(realLesson.stableKey);
    expect(copiedLesson.articleContentAr).toBe(realLesson.articleContentAr);

    const objectives = ['تنظيم مهام الفريق'];
    await prisma!.courseVersion.update({
      where: { id: draftCopy.draftVersion!.id }, data: { learningObjectives: objectives },
    });
    const editUrl = '/api/v1/instructor/courses/' + draftCopy.id;
    for (const actor of [admin, instructor]) {
      const name = actor === admin ? 'تعديل الإدارة' : 'تعديل المدرب';
      await actor.agent.patch(editUrl + '/draft').set('X-CSRF-Token', actor.csrf)
        .send({ titleAr: name }).expect(200);
      const changed = await actor.agent.put(editUrl + '/lessons/' + copiedLesson.id)
        .set('X-CSRF-Token', actor.csrf).send({ titleAr: name }).expect(200);
      expect(changed.body.draftVersion.titleAr).toBe(name);
      expect(changed.body.draftVersion.learningObjectives).toEqual(objectives);
      expect(changed.body.draftVersion.sections[0].lessons[0]).toMatchObject({
        titleAr: name, articleContentAr: copiedLesson.articleContentAr, stableKey: copiedLesson.stableKey,
      });
    }
    const requests = '/api/v1/catalog/business-requests';
    const company = { companyName: 'شركة الاختبار', fullName: 'مسؤول التدريب', teamSize: 15,
      phoneNumber: '01001234567', email: 'team@example.com', service: 'TEAM_TRAINING', notes: 'تدريب الفريق' };
    const submitTeam = (teamSize: number) => enrolledStudent.agent.post(requests)
      .set('X-CSRF-Token', enrolledStudent.csrf).send({ ...company, teamSize });
    const first = await submitTeam(15).expect(201);
    const notificationFilter = { where: { dedupKey: 'b2b:' + first.body.id } };
    const count = await prisma!.notification.count(notificationFilter);
    expect(count).toBeGreaterThan(0);
    expect((await submitTeam(15).expect(201)).body.id).toBe(first.body.id);
    expect(await prisma!.notification.count(notificationFilter)).toBe(count);
    await submitTeam(12).expect(400);
    expect((await enrolledStudent.agent.get(requests + '/mine').expect(200)).body.request.id).toBe(first.body.id);
    expect((await outsiderStudent.agent.get(requests + '/mine').expect(200)).body.request).toBeNull();

    const statements=await instructor.agent.get('/api/v1/instructor/teaching-report').expect(200);
    expect(statements.body.months).toHaveLength(6);
    await instructor.agent.post('/api/v1/instructor/public-intro').set('X-CSRF-Token',instructor.csrf)
      .send({videoId:'12345678901'}).expect(201);
    expect((await instructor.agent.get('/api/v1/instructor/public-intro')).body.publicIntroId).toBe('12345678901');
    await enrolledStudent.agent.post('/api/v1/learning/reviews').set('X-CSRF-Token',enrolledStudent.csrf)
      .send({courseId,rating:5,contentRating:4,practiceRating:3}).expect(201);
    expect(await prisma!.courseReview.findFirst({where:{courseId,userId:enrolledStudent.user.id}})).toMatchObject({contentRating:4,practiceRating:3});
    await prisma!.courseEnrollment.create({data:{courseId:draftCopy.id,userId:enrolledStudent.user.id}});
    await admin.agent.delete('/api/v1/admin/courses/'+draftCopy.id).set('X-CSRF-Token',admin.csrf)
      .send({courseId:draftCopy.id,slug:draftCopy.slug}).expect(200);
    const removed=await admin.agent.get('/api/v1/admin/removed-courses').expect(200);
    expect(removed.body).toContainEqual(expect.objectContaining({id:draftCopy.id}));
    await admin.agent.post('/api/v1/admin/removed-courses/'+draftCopy.id+'/restore').set('X-CSRF-Token',admin.csrf).expect(201);
    const restored=await prisma!.course.findUniqueOrThrow({where:{id:draftCopy.id},include:{_count:{select:{enrollments:true}}}});
    expect(restored).toMatchObject({status:'DRAFT',draftVersionId:draftCopy.draftVersionId,publishedVersionId:null,_count:{enrollments:1}});

    // Outsider student MUST receive 403 on intro readiness, session, state, and stream
    await outsiderStudent.agent
      .get(`/api/v1/learning/courses/${courseId}/intro/playback-readiness`)
      .expect(403);
    await outsiderStudent.agent
      .post(`/api/v1/learning/courses/${courseId}/intro/playback-session`)
      .set('X-CSRF-Token', outsiderStudent.csrf)
      .expect(403);
    await outsiderStudent.agent
      .post(`/api/v1/learning/courses/${courseId}/intro-state`)
      .set('X-CSRF-Token', outsiderStudent.csrf)
      .send({ action: 'SKIPPED' })
      .expect(403);

    const outsiderPlayer = await outsiderStudent.agent
      .get('/api/v1/learning/courses/intro-lifecycle-paid-course/player')
      .expect(200);
    expect(outsiderPlayer.body.access?.allowed).toBe(false);
    expect(outsiderPlayer.body.introVideo).toBeNull();

    // Enrolled student sees ONLY pubIntroAsset (NEVER draftIntroAsset!)
    const studentPlayer = await enrolledStudent.agent
      .get('/api/v1/learning/courses/intro-lifecycle-paid-course/player')
      .expect(200);
    expect(studentPlayer.body.access?.allowed).toBe(true);
    expect(studentPlayer.body.introVideo?.id).toBe(pubIntroAsset.id);
    expect(studentPlayer.body.introVideo?.singleLanguageOnly).toBe(true);
    expect(studentPlayer.body.introState?.seenOrSkipped).toBe(false);

    // Create intro playback session and verify HLS master, variant playlist & segment delivery
    const sessionRes = await enrolledStudent.agent
      .post(`/api/v1/learning/courses/${courseId}/intro/playback-session`)
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .expect(201);
    const introToken = sessionRes.body.token as string;
    const playbackSessionId = sessionRes.body.playbackSessionId as string;
    expect(introToken).toBeTruthy();

    // Trying to reuse intro token against draftIntroAsset MUST return 401/403
    const spoofRes = await request(app!.getHttpServer()).get(
      `/api/v1/videos/stream/${draftIntroAsset.id}/master.m3u8?token=${encodeURIComponent(introToken)}`,
    );
    expect([401, 403]).toContain(spoofRes.status);

    await request(app!.getHttpServer())
      .get(`/api/v1/videos/stream/${pubIntroAsset.id}/master.m3u8?token=${encodeURIComponent(introToken)}`)
      .expect(401);
    const masterRes = await enrolledStudent.agent
      .get(`/api/v1/videos/stream/${pubIntroAsset.id}/master.m3u8?token=${encodeURIComponent(introToken)}`)
      .expect(200);
    expect(masterRes.text).toContain('480p/index.m3u8?token=');

    await enrolledStudent.agent
      .get(`/api/v1/videos/stream/${pubIntroAsset.id}/480p/index.m3u8?token=${encodeURIComponent(introToken)}`)
      .expect(200);
    await enrolledStudent.agent
      .get(`/api/v1/videos/stream/${pubIntroAsset.id}/480p/seg_00000.ts?token=${encodeURIComponent(introToken)}`)
      .expect(200);

    // Intro heartbeat works without creating ANY LessonProgress row
    await enrolledStudent.agent
      .post(`/api/v1/learning/courses/${courseId}/intro/playback-heartbeat`)
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .send({
        playbackSessionId,
        positionSeconds: 18,
        activeDeltaSeconds: 10,
        durationSeconds: 75,
        isPaused: false,
        playbackRate: 1,
      })
      .expect(201);
    expect(
      await prisma!.lessonProgress.count({
        where: { userId: enrolledStudent.user.id, courseId },
      }),
    ).toBe(0);

    // Lesson heartbeat MUST reject synthetic 'intro' lesson ID
    await enrolledStudent.agent
      .post('/api/v1/lessons/intro/playback-heartbeat')
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .send({
        positionSeconds: 10,
        activeDeltaSeconds: 5,
        durationSeconds: 75,
      })
      .expect(400);

    // Mark intro WATCHED + SKIPPED independently per student; course progress must still equal 0%
    const watchedRes = await enrolledStudent.agent
      .post(`/api/v1/learning/courses/${courseId}/intro-state`)
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .send({ action: 'WATCHED', positionSeconds: 75 })
      .expect(201);
    expect(watchedRes.body.seenOrSkipped).toBe(true);
    expect(watchedRes.body.watchedAt).toBeTruthy();

    expect(
      await prisma!.lessonProgress.count({
        where: { userId: enrolledStudent.user.id, courseId },
      }),
    ).toBe(0);

    // Student completes ONLY the 1 real lesson -> progress reaches 100% cleanly & certificate is issued even if intro state were reset/unseen!
    await prisma!.courseIntroState.deleteMany({
      where: { userId: enrolledStudent.user.id, courseId },
    });
    await enrolledStudent.agent.patch('/api/v1/auth/profile').set('X-CSRF-Token', enrolledStudent.csrf)
      .send({ certificateNameAr: 'أحمد محمد علي', certificateNameEn: 'Ahmed Mohamed Ali' }).expect(200);
    const progressRes = await enrolledStudent.agent
      .post(`/api/v1/learning/lessons/${realLesson.id}/progress`)
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .send({
        watchedSeconds: 180,
        durationSeconds: 180,
        progressPercent: 100,
        isCompleted: true,
        clientSequence: 1,
      })
      .expect(201);
    expect(progressRes.body.progress?.isCompleted).toBe(true);
    const certCount = await prisma!.certificate.count({
      where: { userId: enrolledStudent.user.id, courseId },
    });
    expect(certCount).toBe(1);
    const cert = progressRes.body.issuedCertificate;
    const pdfUrl = '/api/v1/lms/certificates/' + cert.certificateCode + '/download.pdf';
    const pdf = await enrolledStudent.agent.get(pdfUrl).expect(200).expect('Content-Type', /application\/pdf/);
    const { PDFDocument } = await import('pdf-lib');
    const file = await PDFDocument.load(pdf.body);
    expect(file.getPageCount()).toBe(1);
    expect(file.getSubject()).toBe(cert.recipientNameAr + ' — ' + cert.titleAr.split(': ').slice(1).join(': '));
    expect(file.getTitle()).toContain(cert.certificateCode);
    expect(file.getSubject()).toBe('أحمد محمد علي — كورس مقدمة الفيديو المدفوع');
    const enPdf = await enrolledStudent.agent.get(pdfUrl+'?locale=en').expect(200);
    const enFile = await PDFDocument.load(enPdf.body);
    expect(enFile.getSubject()).toBe('Ahmed Mohamed Ali — Paid Course Introduction');
    expect(enFile.getTitle()).toBe(file.getTitle());
    const check = await enrolledStudent.agent.get('/api/v1/learning/credentials/verify/'+cert.certificateCode).expect(200);
    expect(check.body.attendanceOptions).toEqual({ar:'ready',en:'ready'});
    expect(check.body.holderNameEn).toBe('Ahmed Mohamed Ali');
    expect(await prisma!.notification.count({ where: { userId: enrolledStudent.user.id, dedupKey: 'attendance:' + cert.id } })).toBe(1);
    await admin.agent.post('/api/v1/lms/certificates/' + cert.id + '/revoke')
      .set('X-CSRF-Token', admin.csrf).send({ reasonAr: 'اختبار إلغاء الشهادة' }).expect(201);
    await enrolledStudent.agent.get(pdfUrl).expect(410);
    await enrolledStudent.agent.get(pdfUrl+'?locale=en').expect(410);
    await enrolledStudent.agent.post('/api/v1/learning/lessons/' + realLesson.id + '/progress')
      .set('X-CSRF-Token', enrolledStudent.csrf)
      .send({ watchedSeconds: 180, durationSeconds: 180, progressPercent: 100, isCompleted: true, clientSequence: 2 })
      .expect(201);
    expect(await prisma!.certificate.count({ where: { userId: enrolledStudent.user.id, courseId } })).toBe(1);

    // Now remove introVideoId cleanly on draft + republish -> introVideo disappears & old token fails!
    await instructor.agent
      .patch(`/api/v1/instructor/courses/${courseId}/draft`)
      .set('X-CSRF-Token', instructor.csrf)
      .send({
        titleAr: 'كورس مقدمة الفيديو المدفوع',
        titleEn: 'Paid Course Introduction',
        descriptionAr: 'تمت إزالة مقدمة الكورس.',
        introVideoId: null,
      })
      .expect(200);
    await admin.agent
      .post(`/api/v1/admin/courses/${courseId}/publish`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);

    const playerAfterRemoval = await enrolledStudent.agent
      .get('/api/v1/learning/courses/intro-lifecycle-paid-course/player')
      .expect(200);
    expect(playerAfterRemoval.body.introVideo).toBeNull();
    await enrolledStudent.agent
      .get(`/api/v1/videos/stream/${pubIntroAsset.id}/master.m3u8?token=${encodeURIComponent(introToken)}`)
      .expect(403);
  }, 60_000);
});
