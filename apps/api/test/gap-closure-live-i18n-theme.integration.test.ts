import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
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
    user: res.body.user as { id: string; role: string; fullName: string; preferredTheme?: string },
  };
}

describe('BOSLA Gap Closure — AR/EN Live Editor Independence, All-Page Text Overrides, Hero Lock, Section Visibility Truth, Theme DB Persistence & EN APIs', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let app: INestApplication;
  let prisma: PrismaService;
  const dbPort = 54383;

  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let instructor: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-gap-closure-'));
    const pgDir = path.join(tmpDir, 'pg-data');
    const mediaDir = path.join(tmpDir, 'media');
    await fs.mkdir(mediaDir, { recursive: true });

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_gap',
      password: 'bosla_gap_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_gap_db');

    const dbUrl = `postgresql://bosla_gap:bosla_gap_password@127.0.0.1:${dbPort}/bosla_gap_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_gap_cookie_secret_64_characters_minimum_required_val';
    process.env.SESSION_SECRET = 'bosla_gap_session_secret_64_characters_minimum_required_v';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_gap_recovery_pepper_64_characters_minimum_required';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_gap_playback_secret_64_characters_minimum_required_';
    process.env.PAYMOB_MODE = 'sandbox';
    process.env.PAYMOB_HMAC_SECRET = 'bosla_gap_paymob_hmac_secret_value';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.MEDIA_ROOT = mediaDir;
    process.env.USE_NGINX_ACCEL = 'false';

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    const migrationsDir = path.join(repoRoot, 'packages/db/prisma/migrations');
    const migrationDirs = (await fs.readdir(migrationsDir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    const client = pg.getPgClient('bosla_gap_db');
    await client.connect();
    for (const dirName of migrationDirs) {
      const sql = await fs.readFile(path.join(migrationsDir, dirName, 'migration.sql'), 'utf8');
      await client.query(sql);
    }
    await client.end();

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
    student = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');
  }, 150_000);

  afterAll(async () => {
    if (app) await app.close();
    if (pg) await pg.stop();
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }, 60_000);

  it('enforces strict ADMIN RBAC (403) on live-editor and section visibility endpoints for Student & Instructor', async () => {
    for (const actor of [student, instructor]) {
      await actor.agent.get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar').expect(403);
      await actor.agent
        .put('/api/v1/admin/live-editor/draft')
        .set('X-CSRF-Token', actor.csrf)
        .send({ pageKey: 'home', locale: 'en', config: {} })
        .expect(403);
      await actor.agent
        .post('/api/v1/admin/live-editor/copy-locale')
        .set('X-CSRF-Token', actor.csrf)
        .send({ pageKey: 'home', fromLocale: 'ar', toLocale: 'en' })
        .expect(403);
      await actor.agent
        .put('/api/v1/admin/settings/section_visibility')
        .set('X-CSRF-Token', actor.csrf)
        .send({ value: { pricing: false } })
        .expect(403);
    }
  });

  it('isolates AR and EN Live Editor drafts, published layouts, visibility, custom sections, 409 conflicts, rollbacks & explicit draft copy', async () => {
    const arInitRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar')
      .expect(200);
    const enInitRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=en')
      .expect(200);

    expect(arInitRes.body.locale).toBe('ar');
    expect(enInitRes.body.locale).toBe('en');
    expect(arInitRes.body.sectionDataCounts).toBeTruthy();

    const originalArTitle = arInitRes.body.publishedConfig.hero.titleAr;

    // 1. Edit ONLY EN draft: hide partners, add EN-only custom block, set EN hero title & textOverrides
    const enCustomId = 'sec-en-only-summit';
    const nextEnSections = [
      ...(enInitRes.body.draftConfig?.sections || []).map((s: any) =>
        s.id === 'partners' ? { ...s, visible: false } : s,
      ),
      {
        id: enCustomId,
        type: 'text_block',
        visible: true,
        order: 99,
        data: {
          titleEn: 'English International Cohort',
          titleAr: 'قسم إنجليزي مستقل',
          bodyEn: 'Strictly published in EN locale.',
        },
      },
    ];

    const saveEnDraft = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'en',
        baseVersion: enInitRes.body.currentDraftVersion,
        summaryAr: 'Isolated EN draft test',
        textOverrides: { 'hero.primaryCtaFallback': 'Explore EN Programs <script>x()</script>' },
        config: {
          ...enInitRes.body.draftConfig,
          hero: {
            ...enInitRes.body.draftConfig.hero,
            titleEn: 'EN Isolated Heading 2026',
          },
          sections: nextEnSections,
        },
      })
      .expect(200);

    // Unpublished EN draft must NOT leak publicly and AR state must remain untouched
    const prePubEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=en')
      .expect(200);
    expect(prePubEn.headers['cache-control']).toContain('no-store');
    expect(prePubEn.body.layout.hero.titleEn).not.toBe('EN Isolated Heading 2026');
    expect(prePubEn.body.layout.sections.some((s: any) => s.id === enCustomId)).toBe(false);

    // Publish EN -> verify EN updated while AR stays completely intact
    const pubEn = await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'en',
        baseVersion: saveEnDraft.body.draft.versionNumber,
        summaryAr: 'Publish isolated EN home v1',
      })
      .expect(201);

    const postPubEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=en')
      .expect(200);
    expect(postPubEn.body.layout.hero.titleEn).toBe('EN Isolated Heading 2026');
    expect(postPubEn.body.layout.sections.some((s: any) => s.id === enCustomId)).toBe(true);
    expect(postPubEn.body.layout.sections.find((s: any) => s.id === 'partners')?.visible).toBe(false);
    expect(postPubEn.body.i18nOverrides['hero.primaryCtaFallback']).toBe('Explore EN Programs');

    const postPubAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    expect(postPubAr.body.layout.hero.titleAr).toBe(originalArTitle);
    expect(postPubAr.body.layout.sections.some((s: any) => s.id === enCustomId)).toBe(false);
    expect(postPubAr.body.layout.sections.find((s: any) => s.id === 'partners')?.visible).toBe(true);

    // 2. Per-locale 409 Conflict check on stale EN version while AR save works seamlessly
    await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'en',
        baseVersion: 1, // guaranteed stale since EN is already published > v1
        config: postPubEn.body.layout,
      })
      .expect(409);

    const saveArOk = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'ar',
        baseVersion: arInitRes.body.currentDraftVersion,
        config: {
          ...arInitRes.body.draftConfig,
          hero: { ...arInitRes.body.draftConfig.hero, titleAr: `${originalArTitle} — محدث` },
        },
      })
      .expect(200);
    expect(saveArOk.body.draft.locale).toBe('ar');

    // 3. Publish second EN version so we have an archived EN revision to rollback without altering AR
    const enState2 = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=en')
      .expect(200);
    const saveEn2 = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'en',
        baseVersion: enState2.body.currentDraftVersion,
        config: {
          ...enState2.body.draftConfig,
          hero: { ...enState2.body.draftConfig.hero, titleEn: 'EN Temporary V2 Headline' },
        },
      })
      .expect(200);
    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        locale: 'en',
        baseVersion: saveEn2.body.draft.versionNumber,
        summaryAr: 'Publish EN v2',
      })
      .expect(201);

    const archivedEnId = pubEn.body.published.id;
    await admin.agent
      .post(`/api/v1/admin/live-editor/rollback/${archivedEnId}?pageKey=home&locale=en`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(201);

    const afterRollbackEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=en')
      .expect(200);
    expect(afterRollbackEn.body.layout.hero.titleEn).toBe('EN Isolated Heading 2026');

    // 4. Explicit opt-in Copy AR -> EN updates ONLY EN draft (does not auto-publish)
    await admin.agent
      .post('/api/v1/admin/live-editor/copy-locale')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'home',
        sourceLocale: 'ar',
        targetLocale: 'en',
        includeSharedChrome: false,
      })
      .expect(201);

    const enAfterCopyState = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=en')
      .expect(200);
    expect(enAfterCopyState.body.hasUnpublishedChanges).toBe(true);
    expect(enAfterCopyState.body.draftConfig.sections.some((s: any) => s.id === enCustomId)).toBe(false);

    // Public EN stays at its previously published version until explicit Publish
    const enPublicStillUnchanged = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=en')
      .expect(200);
    expect(enPublicStillUnchanged.body.layout.hero.titleEn).toBe('EN Isolated Heading 2026');
  });

  it('validates {var} placeholders strictly on server (400 I18N_PLACEHOLDER_MISMATCH) & supports non-home page + __shared__ overrides', async () => {
    const stState = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=student&locale=en')
      .expect(200);

    // Broken template placeholder must be rejected 400
    const badRes = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'student',
        locale: 'en',
        baseVersion: stState.body.currentDraftVersion,
        textOverrides: { 'courses.lessonsCount': 'Broken text missing required variable' },
        config: stState.body.draftConfig,
      })
      .expect(400);
    expect(JSON.stringify(badRes.body)).toContain('I18N_PLACEHOLDER_MISMATCH');

    // Valid page override + shared override
    const goodDraft = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'student',
        locale: 'en',
        baseVersion: stState.body.currentDraftVersion,
        textOverrides: { 'courses.lessonsCount': '{count} Guided Modules' },
        sharedTextOverrides: { 'common.supportCta': 'Contact BOSLA Support Team' },
        config: {
          ...stState.body.draftConfig,
          textOverrides: { 'courses.lessonsCount': '{count} Guided Modules' },
          sharedTextOverrides: { 'common.supportCta': 'Contact BOSLA Support Team' },
        },
      })
      .expect(200);

    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'student',
        locale: 'en',
        baseVersion: goodDraft.body.draft.versionNumber,
        publishShared: true,
        summaryAr: 'Publish student & shared overrides EN',
      })
      .expect(201);

    const studentLayout = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=student&locale=en')
      .expect(200);
    expect(studentLayout.body.i18nOverrides['courses.lessonsCount']).toBe('{count} Guided Modules');
    expect(studentLayout.body.i18nOverrides['common.supportCta']).toBe('Contact BOSLA Support Team');

    // Separate route receives shared override without leaking student-only override
    const pricingLayout = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=pricing&locale=en')
      .expect(200);
    expect(pricingLayout.body.i18nOverrides['common.supportCta']).toBe('Contact BOSLA Support Team');
    expect(pricingLayout.body.i18nOverrides['courses.lessonsCount']).toBeUndefined();
  });

  it('enforces non-hidable Hero invariant across Live Editor and Section Visibility Settings & eliminates split-brain', async () => {
    const arState = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar')
      .expect(200);

    // Attempt to set hero visible: false via section_visibility setting -> API keeps hero: true and syncs published AR layout
    await admin.agent
      .put('/api/v1/admin/settings/section_visibility')
      .set('X-CSRF-Token', admin.csrf)
      .send({ value: { hero: false, memberships: false } })
      .expect(200);

    const visRes = await request(app.getHttpServer())
      .get('/api/v1/catalog/section-visibility?locale=ar')
      .expect(200);
    expect(visRes.headers['cache-control']).toContain('no-store');
    expect(visRes.body.hero).toBe(true);
    expect(visRes.body.memberships).toBe(false);

    const syncedHome = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    expect(syncedHome.body.layout.hero.visible).toBe(true);
    expect(syncedHome.body.layout.sections.find((s: any) => s.id === 'pricing')?.visible).toBe(false);

    // Restore memberships: true cleanly
    await admin.agent
      .put('/api/v1/admin/settings/section_visibility')
      .set('X-CSRF-Token', admin.csrf)
      .send({ value: { ...visRes.body, memberships: true } })
      .expect(200);
    expect(arState.body.publishedVersion).toBeGreaterThanOrEqual(1);
  });

  it('persists User.preferredTheme (light/dark) across sessions & exposes localized EN certificate/home/notification payloads', async () => {
    // 1. Default preferredTheme is 'light'
    const me1 = await student.agent.get('/api/v1/auth/me').expect(200);
    expect(me1.body.user.preferredTheme).toBe('light');

    // Update to dark -> persists in DB across logout/re-login
    const patchDark = await student.agent
      .patch('/api/v1/auth/preferences')
      .set('X-CSRF-Token', student.csrf)
      .send({ preferredTheme: 'dark' })
      .expect(200);
    expect(patchDark.body.preferredTheme).toBe('dark');

    await student.agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', student.csrf)
      .expect((res) => {
        expect([200, 201]).toContain(res.status);
      });
    const relogin = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');
    expect(relogin.user.preferredTheme).toBe('dark');
    const me2 = await relogin.agent.get('/api/v1/auth/me').expect(200);
    expect(me2.body.user.preferredTheme).toBe('dark');

    // Revert back to light
    await relogin.agent
      .patch('/api/v1/auth/preferences')
      .set('X-CSRF-Token', relogin.csrf)
      .send({ preferredTheme: 'light' })
      .expect(200);

    // 2. Catalog /home EN returns no-store + courses array
    const homeEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/home?locale=en')
      .expect(200);
    expect(homeEn.headers['cache-control']).toContain('no-store');
    expect(Array.isArray(homeEn.body.courses)).toBe(true);

    // 3. Certificate verification exposes ?locale=ar and ?locale=en SVG URLs & download honors ?locale=en
    let cert = await prisma.certificate.findFirst({ select: { certificateCode: true } });
    if (!cert) {
      const course = await prisma.course.findFirstOrThrow({
        where: { status: 'PUBLISHED' },
        select: { id: true },
      });
      cert = await prisma.certificate.create({
        data: {
          certificateCode: `BOSLA-GAP-${Date.now()}`,
          userId: student.user.id,
          targetType: 'COURSE',
          courseId: course.id,
          recipientNameAr: 'طالب بوصلة التجريبي',
          titleAr: 'دورة بوصلة',
        },
        select: { certificateCode: true },
      });
    }
    const verifyRes = await request(app.getHttpServer())
      .get(`/api/v1/lms/certificates/${encodeURIComponent(cert.certificateCode)}/verify`)
      .expect(200);
    expect(verifyRes.body.downloadSvgUrl).toContain('locale=ar');
    expect(verifyRes.body.downloadSvgEnUrl).toContain('locale=en');

    const svgEnRes = await request(app.getHttpServer())
      .get(`/api/v1/lms/certificates/${encodeURIComponent(cert.certificateCode)}/download.svg?locale=en`)
      .buffer(true)
      .expect(200);
    const svgText = svgEnRes.text ?? Buffer.from(svgEnRes.body || '').toString('utf8');
    expect(svgText).toContain('direction="ltr"');
    expect(svgText).toContain('BOSLA Academy for Veterinary');
  });
});
