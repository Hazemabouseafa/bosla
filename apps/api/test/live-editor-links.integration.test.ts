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
import {
  applyEditorialLinkDestination,
  createNewSectionInstance,
  resolveEditorialLinkState,
  restoreEditorialLinkDefault,
} from '@bosla/shared';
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
  };
}

describe('BOSLA Live Editor Editorial Links — API Security, Origins, Multi-Page Sync & AR/EN Isolation', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let dbPort = 54399;
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54399);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-links-int-'));
    const pgDir = path.join(tmpDir, 'pg-data');

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_links',
      password: 'bosla_links_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_links_db');

    const dbUrl = `postgresql://bosla_links:bosla_links_password@127.0.0.1:${dbPort}/bosla_links_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_links_cookie_secret_64_characters_minimum_required_here';
    process.env.SESSION_SECRET = 'bosla_links_session_secret_64_characters_minimum_required_here';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_links_recovery_pepper_64_characters_minimum_required';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_links_playback_secret_64_characters_minimum_required';
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY =
      'bosla_links_external_paymob_aes_256_gcm_master_key_2026';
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
      'bosla_links_db',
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
    admin = await loginPhone(app, '+201000000001', 'BoslaAdmin#2026');
    await prisma.user.update({
      where: { phoneE164: '+201000000201' },
      data: { status: 'ACTIVE' },
    });
    student = await loginPhone(app, '+201000000201', 'BoslaStudent#2026');
  }, 150_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  });

  it('initializes only one published revision for concurrent page reads', async () => {
    const where = { pageKey: 'careers', locale: 'en', status: 'PUBLISHED' } as const;
    await prisma.siteLayoutRevision.deleteMany({ where: { pageKey: 'careers', locale: 'en' } });
    await Promise.all(Array.from({ length: 5 }, () =>
      admin.agent.get('/api/v1/admin/live-editor/state?pageKey=careers&locale=en').expect(200),
    ));
    expect(await prisma.siteLayoutRevision.count({ where })).toBe(1);
  });

  it('accepts only one of two simultaneous saves based on the same revision', async () => {
    for (const phase of ['create', 'update']) {
      const response = await admin.agent
        .get('/api/v1/admin/live-editor/state?pageKey=careers&locale=en')
        .expect(200);
      const state = response.body.data ?? response.body;
      const attempts = await Promise.all(['first', 'second'].map(label =>
        admin.agent.put('/api/v1/admin/live-editor/draft')
          .set('X-CSRF-Token', admin.csrf)
          .send({
            pageKey: 'careers', locale: 'en', baseVersion: state.currentDraftVersion,
            config: state.draftConfig, summaryAr: phase + ' ' + label,
          }),
      ));
      expect(attempts.map(result => result.status).sort()).toEqual([200, 409]);
      expect(await prisma.siteLayoutRevision.count({
        where: { pageKey: 'careers', locale: 'en', status: 'DRAFT' },
      })).toBe(1);
    }
  });

  it('enforces RBAC & server-side URL validation across all supported editorial link protocols', async () => {
    const stateRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar')
      .expect(200);
    const stateData = stateRes.body.data ?? stateRes.body;
    const baseCfg = structuredClone(stateData.draftConfig);

    // 1. Non-admin cannot save draft or publish links
    await student.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', student.csrf)
      .send({
        pageKey: 'home',
        locale: 'ar',
        baseVersion: stateData.currentDraftVersion,
        config: baseCfg,
      })
      .expect(403);

    // 2. Reject dangerous / invalid links server-side
    const dangerousPayloads = [
      applyEditorialLinkDestination(baseCfg, 'partners.cta', 'javascript:alert(1)', 'ar'),
      applyEditorialLinkDestination(baseCfg, 'partners.cta', 'data:text/html,<script>', 'ar'),
      applyEditorialLinkDestination(baseCfg, 'partners.cta', '//evil.example.com', 'ar'),
      applyEditorialLinkDestination(baseCfg, 'partners.cta', 'http://insecure.example.com', 'ar'),
      applyEditorialLinkDestination(baseCfg, 'social.facebook', '/internal-not-allowed-here', 'ar'),
      applyEditorialLinkDestination(baseCfg, 'contact.email', 'https://wrong-protocol.com', 'ar'),
    ];

    for (const badCfg of dangerousPayloads) {
      await admin.agent
        .put('/api/v1/admin/live-editor/draft')
        .set('X-CSRF-Token', admin.csrf)
        .send({
          pageKey: 'home',
          locale: 'ar',
          baseVersion: stateData.currentDraftVersion,
          config: badCfg,
        })
        .expect(400);
    }
  });

  it('edits & restores "Join as Success Partner" across multiple edits while isolating EN and preserving visible text', async () => {
    // Seed EN baseline first so EN exists independently
    await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=en')
      .expect(200);

    const arStateRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar')
      .expect(200);
    const arData = arStateRes.body.data ?? arStateRes.body;
    let ver = arData.currentDraftVersion;

    // Edit 1 on partners.cta + also edit hero.primaryCta (to verify targeted restore later)
    let edited = applyEditorialLinkDestination(
      arData.draftConfig,
      'partners.cta',
      'https://partners.example.com/intro',
      'ar',
    );
    edited = applyEditorialLinkDestination(edited, 'hero.primaryCta', '/events', 'ar');

    const save1 = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, config: edited })
      .expect(200);
    ver = (save1.body.data ?? save1.body).currentDraftVersion;

    const pub1 = await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver })
      .expect(201);
    ver = (pub1.body.data ?? pub1.body).nextDraftVersion;

    // Edit 2 on partners.cta (ensure origin is NOT overwritten!)
    const edited2 = applyEditorialLinkDestination(edited, 'partners.cta', '/pricing', 'ar');
    const save2 = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, config: edited2 })
      .expect(200);
    ver = (save2.body.data ?? save2.body).currentDraftVersion;

    const pub2 = await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver })
      .expect(201);
    ver = (pub2.body.data ?? pub2.body).nextDraftVersion;

    const pubAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    const arLayout = (pubAr.body.data ?? pubAr.body).layout;
    expect(arLayout.partners.ctaHref).toBe('/pricing');
    expect(arLayout.partners.ctaLabelAr).toBe('انضم كشريك نجاح');

    const pubEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=en')
      .expect(200);
    const enLayout = (pubEn.body.data ?? pubEn.body).layout;
    expect(enLayout.partners.ctaHref).toBe('/partner-apply');
    expect(enLayout.hero.primaryCtaHref).toBe('#courses-showcase');

    // Restore default ONLY for partners.cta
    const restoreRes = restoreEditorialLinkDefault(arLayout, 'partners.cta', 'ar');
    expect(restoreRes.ok).toBe(true);
    expect(restoreRes.restoredHref).toBe('/partner-apply');

    const saveRestore = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, config: restoreRes.layout })
      .expect(200);
    ver = (saveRestore.body.data ?? saveRestore.body).currentDraftVersion;

    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver })
      .expect(201);

    const afterRestoreAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    const finalAr = (afterRestoreAr.body.data ?? afterRestoreAr.body).layout;
    expect(finalAr.partners.ctaHref).toBe('/partner-apply');
    expect(finalAr.partners.ctaLabelAr).toBe('انضم كشريك نجاح');
    // Unrelated edited link stayed at /events!
    expect(finalAr.hero.primaryCtaHref).toBe('/events');
  });

  it('tracks immutable origins for Admin-created custom sections and propagates shared Footer/Social links across AR pages while EN stays isolated', async () => {
    const arStateRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=home&locale=ar')
      .expect(200);
    const arData = arStateRes.body.data ?? arStateRes.body;
    let ver = arData.currentDraftVersion;

    // 1. Add a new Admin custom CTA section with initial href '/diplomas'
    const newSec = createNewSectionInstance('cta', arData.draftConfig.sections, 'linktest');
    expect(newSec).toBeTruthy();
    newSec!.data.primaryHref = '/diplomas';
    let withSec = {
      ...arData.draftConfig,
      sections: [...arData.draftConfig.sections, newSec!],
    };

    // Also update shared Facebook footer link on AR ONLY
    withSec = applyEditorialLinkDestination(
      withSec,
      'social.facebook',
      'https://www.facebook.com/BoslaArUpdated',
      'ar',
      arData.dynamicLinkDefaults,
    );

    const saveSec = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, config: withSec })
      .expect(200);
    const savedSecCfg = (saveSec.body.data ?? saveSec.body).draft.config;
    ver = (saveSec.body.data ?? saveSec.body).currentDraftVersion;

    // Canonical origin recorded on first save!
    expect(savedSecCfg.linkOrigins[`sections.${newSec!.id}.primaryCta`]).toBe('/diplomas');

    // Attempt to overwrite recorded origin on 2nd edit -> backend refuses tampering!
    const spoofedCfg = applyEditorialLinkDestination(
      {
        ...savedSecCfg,
        linkOrigins: {
          ...savedSecCfg.linkOrigins,
          [`sections.${newSec!.id}.primaryCta`]: 'https://tampered-origin.example.com',
        },
      },
      `sections.${newSec!.id}.primaryCta`,
      '/events',
      'ar',
    );

    const saveTamper = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, config: spoofedCfg })
      .expect(200);
    const savedTamperCfg = (saveTamper.body.data ?? saveTamper.body).draft.config;
    ver = (saveTamper.body.data ?? saveTamper.body).currentDraftVersion;

    expect(savedTamperCfg.linkOrigins[`sections.${newSec!.id}.primaryCta`]).toBe('/diplomas');
    const customState = resolveEditorialLinkState(
      savedTamperCfg,
      `sections.${newSec!.id}.primaryCta`,
      'ar',
    );
    expect(customState.originStatus).toBe('admin_created');
    expect(customState.defaultHref).toBe('/diplomas');

    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({ pageKey: 'home', locale: 'ar', baseVersion: ver, publishShared: true })
      .expect(201);

    // Verify shared Footer social.facebook propagated across AR pages (home AND courses)
    const arHome = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    const arCourses = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=courses&locale=ar')
      .expect(200);
    expect((arHome.body.data ?? arHome.body).layout.social.facebookUrl).toBe(
      'https://www.facebook.com/BoslaArUpdated',
    );
    expect((arCourses.body.data ?? arCourses.body).layout.social.facebookUrl).toBe(
      'https://www.facebook.com/BoslaArUpdated',
    );

    // EN pages MUST remain completely isolated
    const enCourses = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=courses&locale=en')
      .expect(200);
    expect((enCourses.body.data ?? enCourses.body).layout.social.facebookUrl).toBe(
      'https://www.facebook.com/BoslaAgri',
    );
  });
});
