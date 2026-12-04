import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import EmbeddedPostgres from 'embedded-postgres';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/core/prisma.service';
import { configureApp } from '../src/main';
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
    user: res.body.user as any,
  };
}

describe('Instructor Applications — Onboarding, Super Admin RBAC, Concurrency & Session Promotion', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let dbPort = 54421;
  let app: INestApplication;
  let prisma: PrismaService;

  let superAdmin1: Awaited<ReturnType<typeof loginPhone>>;
  let superAdmin2: Awaited<ReturnType<typeof loginPhone>>;
  let plainAdmin: Awaited<ReturnType<typeof loginPhone>>;
  let academyManager: Awaited<ReturnType<typeof loginPhone>>;
  let studentWithCourse: Awaited<ReturnType<typeof loginPhone>>;
  let secondApplicant: Awaited<ReturnType<typeof loginPhone>>;

  let seededCourseId = '';

  const validAppPayload = {
    professionalBio:
      'استشاري طب بيطري وإدارة قطعان الدواجن بخبرة تتجاوز 11 عاماً في التغذية والتحصين والأمن الحيوي.',
    academicQualifications:
      'بكالوريوس الطب البيطري - جامعة القاهرة، وماجستير أمراض الدواجن - معهد بحوث صحة الحيوان.',
    trainingExperience:
      'قدمت أكثر من 35 ورشة ودورة تدريبية متخصصة للأطباء البيطريين ومهندسي الإنتاج الحيواني.',
    fieldExperience:
      'إدارة التشغيل الفني لعدة مجمعات مزارع تسمين وأمهات في الدلتا والصعيد ومشروعات تحول رقمي.',
  };

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54421);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-inst-apps-int-'));
    const pgDir = path.join(tmpDir, 'pg-data');

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_inst',
      password: 'bosla_inst_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_inst_apps_db');

    const dbUrl = `postgresql://bosla_inst:bosla_inst_password@127.0.0.1:${dbPort}/bosla_inst_apps_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET =
      'bosla_inst_cookie_secret_64_characters_minimum_required_here_1234';
    process.env.SESSION_SECRET =
      'bosla_inst_session_secret_64_characters_minimum_required_here_1234';
    process.env.RECOVERY_CODE_PEPPER =
      'bosla_inst_recovery_pepper_64_characters_minimum_required_123';
    process.env.PLAYBACK_TOKEN_SECRET =
      'bosla_inst_playback_secret_64_characters_minimum_required_123';
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY =
      'bosla_inst_external_paymob_aes_256_gcm_master_key_2026';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000';
    process.env.USE_NGINX_ACCEL = 'false';

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    await applySqlMigrationsSafely(
      pg,
      'bosla_inst_apps_db',
      path.join(repoRoot, 'packages/db/prisma/migrations'),
    );

    const tsxBin = path.join(
      repoRoot,
      'node_modules/.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );
    await execFileAsync(tsxBin, [path.join(repoRoot, 'packages/db/prisma/seed.ts')], {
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

    const pwHash = await argon2.hash('BoslaTest#2026', { type: argon2.argon2id });

    // Create plain ADMIN (explicitly NOT SUPER_ADMIN) and a second SUPER_ADMIN for concurrency test
    await prisma.user.create({
      data: {
        fullName: 'Plain Admin Without Super',
        phoneE164: '+201099000101',
        email: 'plain-admin@bosla-test.local',
        passwordHash: pwHash,
        role: 'ADMIN',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
      },
    });
    await prisma.user.create({
      data: {
        fullName: 'Second Super Admin',
        phoneE164: '+201099000102',
        email: 'super2@bosla-test.local',
        passwordHash: pwHash,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
      },
    });
    const student2 = await prisma.user.create({
      data: {
        fullName: 'Second Applicant Student',
        phoneE164: '+201099000103',
        email: 'applicant2@bosla-test.local',
        passwordHash: pwHash,
        role: 'STUDENT',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        termsAcceptedAt: new Date(),
        privacyAcceptedAt: new Date(),
      },
    });

    // Seed pre-existing course purchase + enrollment + lesson progress on demo student (+201000000201)
    const demoStudent = await prisma.user.findUniqueOrThrow({
      where: { phoneE164: '+201000000201' },
    });
    const publishedCourse = await prisma.course.findFirstOrThrow({
      where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
      include: {
        publishedVersion: {
          include: {
            sections: {
              include: { lessons: true },
            },
          },
        },
      },
    });
    seededCourseId = publishedCourse.id;

    const existingPurchase = await prisma.directPurchase.findFirst({
      where: { userId: demoStudent.id, courseId: publishedCourse.id },
    });
    if (!existingPurchase) {
      await prisma.directPurchase.create({
        data: {
          userId: demoStudent.id,
          targetType: 'COURSE',
          courseId: publishedCourse.id,
          amountCents: 45000,
          currency: 'EGP',
          status: 'ACTIVE',
        },
      });
    }
    await prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId: demoStudent.id, courseId: publishedCourse.id } },
      update: {},
      create: {
        userId: demoStudent.id,
        courseId: publishedCourse.id,
        source: 'PLAYER',
      },
    });
    const firstLesson = publishedCourse.publishedVersion?.sections?.[0]?.lessons?.[0];
    if (firstLesson) {
      await prisma.lessonProgress.upsert({
        where: {
          userId_courseId_lessonStableKey: {
            userId: demoStudent.id,
            courseId: publishedCourse.id,
            lessonStableKey: firstLesson.stableKey,
          },
        },
        update: {},
        create: {
          userId: demoStudent.id,
          courseId: publishedCourse.id,
          lessonStableKey: firstLesson.stableKey,
          watchedSeconds: 180,
          durationSeconds: 300,
          progressPercent: 100,
          isCompleted: true,
          completedAt: new Date(),
        },
      });
    }

    superAdmin1 = await loginPhone(app, '+201000000001', 'BoslaAdmin#2026');
    superAdmin2 = await loginPhone(app, '+201099000102', 'BoslaTest#2026');
    plainAdmin = await loginPhone(app, '+201099000101', 'BoslaTest#2026');
    academyManager = await loginPhone(app, '+201000000301', 'BoslaEnterprise#2026');
    studentWithCourse = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');
    secondApplicant = await loginPhone(app, student2.phoneE164!, 'BoslaTest#2026');
  }, 150_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  });

  it('validates fields, prevents duplicate pending submissions, notifies only SUPER_ADMIN, and blocks instructor APIs while pending', async () => {
    // Field-level validation check
    const badRes = await studentWithCourse.agent
      .post('/api/v1/instructor-applications')
      .set('X-CSRF-Token', studentWithCourse.csrf)
      .send({
        professionalBio: 'قصير',
        academicQualifications: validAppPayload.academicQualifications,
        trainingExperience: '',
        fieldExperience: validAppPayload.fieldExperience,
      })
      .expect(400);
    expect(badRes.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(badRes.body.errors)).toBe(true);
    const errPaths = badRes.body.errors.map((e: any) => e.path);
    expect(errPaths).toContain('professionalBio');
    expect(errPaths).toContain('trainingExperience');

    // Submit valid + simulate concurrent double-click race via Promise.all
    const [r1, r2] = await Promise.all([
      studentWithCourse.agent
        .post('/api/v1/instructor-applications')
        .set('X-CSRF-Token', studentWithCourse.csrf)
        .send(validAppPayload),
      studentWithCourse.agent
        .post('/api/v1/instructor-applications')
        .set('X-CSRF-Token', studentWithCourse.csrf)
        .send(validAppPayload),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Sequential duplicate check from same account
    const dupRes = await studentWithCourse.agent
      .post('/api/v1/instructor-applications')
      .set('X-CSRF-Token', studentWithCourse.csrf)
      .send(validAppPayload)
      .expect(409);
    expect(dupRes.body.code).toBe('INSTRUCTOR_APPLICATION_ALREADY_PENDING');

    // Persists across /me check and keeps existing student access while blocking /instructor/*
    const meApp = await studentWithCourse.agent
      .get('/api/v1/instructor-applications/me')
      .expect(200);
    expect(meApp.body.application.status).toBe('PENDING');
    expect(meApp.body.isAlreadyInstructor).toBe(false);
    expect(meApp.body.application.decisions).toHaveLength(1);
    expect(meApp.body.application.decisions[0].action).toBe('SUBMITTED');

    await studentWithCourse.agent.get('/api/v1/instructor/courses').expect(403);
    const dashRes = await studentWithCourse.agent.get('/api/v1/learning/dashboard').expect(200);
    expect(dashRes.body.enrolledCourses.some((c: any) => c.courseId === seededCourseId)).toBe(true);

    // SUPER_ADMIN receives notification linking directly to applicationId, plain ADMIN does NOT
    const [saNotifs, plainAdminNotifs] = await Promise.all([
      superAdmin1.agent.get('/api/v1/notifications?limit=20').expect(200),
      plainAdmin.agent.get('/api/v1/notifications?limit=20').expect(200),
    ]);
    const matchingSaNotif = saNotifs.body.items.find(
      (n: any) =>
        n.type === 'INSTRUCTOR_APPLICATION_RECEIVED' &&
        n.actionUrl === `/admin/instructors/applications?applicationId=${meApp.body.application.id}`,
    );
    expect(matchingSaNotif).toBeTruthy();
    expect(
      plainAdminNotifs.body.items.some((n: any) => n.type === 'INSTRUCTOR_APPLICATION_RECEIVED'),
    ).toBe(false);
  });

  it('enforces exact SUPER_ADMIN-only review, preserves rejection history + allows edit/resubmit, and activates INSTRUCTOR session on refresh while keeping student purchases', async () => {
    const mineBefore = await studentWithCourse.agent
      .get('/api/v1/instructor-applications/me')
      .expect(200);
    const appId = mineBefore.body.application.id as string;

    // Non-SUPER_ADMIN accounts (plain ADMIN, ACADEMY_MANAGER, STUDENT) MUST receive 403
    await plainAdmin.agent.get('/api/v1/admin/instructor-applications').expect(403);
    await plainAdmin.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', plainAdmin.csrf)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await academyManager.agent.get('/api/v1/admin/instructor-applications').expect(403);
    await academyManager.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', academyManager.csrf)
      .send({ decision: 'APPROVED' })
      .expect(403);

    await studentWithCourse.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', studentWithCourse.csrf)
      .send({ decision: 'APPROVED' })
      .expect(403);

    // REJECT requires non-empty reason
    await superAdmin1.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', superAdmin1.csrf)
      .send({ decision: 'REJECTED', rejectionReason: '  ' })
      .expect(400);

    // Reject with reason
    const rejectReason = 'يرجى إضافة تفاصيل مشروعاتك الميدانية وسنوات الخبرة العملية.';
    const rejectRes = await superAdmin1.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', superAdmin1.csrf)
      .send({ decision: 'REJECTED', rejectionReason: rejectReason })
      .expect(201);
    expect(rejectRes.body.application.status).toBe('REJECTED');
    expect(rejectRes.body.application.rejectionReason).toBe(rejectReason);

    // Applicant sees rejection reason + edits & resubmits
    const mineAfterReject = await studentWithCourse.agent
      .get('/api/v1/instructor-applications/me')
      .expect(200);
    expect(mineAfterReject.body.application.status).toBe('REJECTED');
    expect(mineAfterReject.body.application.rejectionReason).toBe(rejectReason);

    const resubRes = await studentWithCourse.agent
      .post('/api/v1/instructor-applications')
      .set('X-CSRF-Token', studentWithCourse.csrf)
      .send({
        ...validAppPayload,
        fieldExperience:
          'إدارة 14 مزرعة تسمين وأمهات منذ 2016 مع تدريب فرق الإشراف الميداني على التقارير اليومية.',
      })
      .expect(201);
    expect(resubRes.body.application.status).toBe('PENDING');
    expect(resubRes.body.application.revisionCount).toBe(2);
    expect(resubRes.body.application.decisions.map((d: any) => d.action)).toEqual([
      'RESUBMITTED',
      'REJECTED',
      'SUBMITTED',
    ]);

    // Super Admin approves resubmission using the same account & preserving active student session
    const approveRes = await superAdmin1.agent
      .post(`/api/v1/admin/instructor-applications/${appId}/review`)
      .set('X-CSRF-Token', superAdmin1.csrf)
      .send({ decision: 'APPROVED' })
      .expect(201);
    expect(approveRes.body.application.status).toBe('APPROVED');
    expect(approveRes.body.application.decisions.map((d: any) => d.action)).toEqual([
      'APPROVED',
      'RESUBMITTED',
      'REJECTED',
      'SUBMITTED',
    ]);

    // Applicant calls /auth/me WITHOUT re-logging in -> gets updated INSTRUCTOR + preserved STUDENT!
    const refreshedAuth = await studentWithCourse.agent.get('/api/v1/auth/me').expect(200);
    expect(refreshedAuth.body.user.role).toBe('STUDENT');
    expect(refreshedAuth.body.user.roles).toContain('STUDENT');
    expect(refreshedAuth.body.user.roles).toContain('INSTRUCTOR');

    // Approved notification points to /instructor
    const appNotifs = await studentWithCourse.agent.get('/api/v1/notifications?limit=10').expect(200);
    const approvalNotif = appNotifs.body.items.find(
      (n: any) => n.type === 'INSTRUCTOR_APPLICATION_APPROVED',
    );
    expect(approvalNotif).toBeTruthy();
    expect(approvalNotif.actionUrl).toBe('/instructor');

    // Can now use Instructor Portal endpoints (create draft course -> stays in instructor review workflow)
    const cats = await studentWithCourse.agent.get('/api/v1/catalog/categories').expect(200);
    const categoryId = cats.body[0]?.id;
    expect(categoryId).toBeTruthy();

    const createdCourse = await studentWithCourse.agent
      .post('/api/v1/instructor/courses')
      .set('X-CSRF-Token', refreshedAuth.body.csrfToken)
      .send({
        categoryId,
        slug: `inst-app-course-${Date.now()}`,
        titleAr: 'دورة تربية الدواجن الميدانية',
        titleEn: 'Field Poultry Management',
        shortDescAr: 'برنامج تطبيقي متكامل في إدارة المزارع الحديثة.',
        descriptionAr: 'تفاصيل الدورة التطبيقية المعتمدة من مدرب بوصلة الجديد.',
        difficulty: 'INTERMEDIATE',
        isFree: false,
        priceCents: 35000,
        currency: 'EGP',
      })
      .expect(201);
    expect(createdCourse.body.status).toBe('DRAFT');

    // Preserved previous student purchases, enrollment, and lesson progress!
    const dashAfter = await studentWithCourse.agent.get('/api/v1/learning/dashboard').expect(200);
    expect(dashAfter.body.enrolledCourses.some((c: any) => c.courseId === seededCourseId)).toBe(true);
    const memberships = await studentWithCourse.agent.get('/api/v1/memberships/me').expect(200);
    expect(
      memberships.body.directPurchases.some((p: any) => p.courseId === seededCourseId),
    ).toBe(true);
  });

  it('guarantees only one winner when two SUPER_ADMIN reviewers decide on the same application concurrently', async () => {
    const sub = await secondApplicant.agent
      .post('/api/v1/instructor-applications')
      .set('X-CSRF-Token', secondApplicant.csrf)
      .send(validAppPayload)
      .expect(201);
    const appId = sub.body.application.id as string;

    const [c1, c2] = await Promise.all([
      superAdmin1.agent
        .post(`/api/v1/admin/instructor-applications/${appId}/review`)
        .set('X-CSRF-Token', superAdmin1.csrf)
        .send({ decision: 'APPROVED' }),
      superAdmin2.agent
        .post(`/api/v1/admin/instructor-applications/${appId}/review`)
        .set('X-CSRF-Token', superAdmin2.csrf)
        .send({ decision: 'REJECTED', rejectionReason: 'سبب اختبار التزامن' }),
    ]);

    const codes = [c1.status, c2.status].sort();
    expect(codes).toEqual([201, 409]);

    const conflictResp = c1.status === 409 ? c1 : c2;
    expect(conflictResp.body.code).toBe('INSTRUCTOR_APPLICATION_ALREADY_REVIEWED');
  });
});
