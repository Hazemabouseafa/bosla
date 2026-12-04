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
  BOSLA_CANONICAL_POLICIES,
  BOSLA_POLICY_IMPORT_VERSION,
  BOSLA_POLICY_SLUGS,
  formatBoslaPolicyBody,
} from '@bosla/shared';
import { AppModule } from '../src/app.module';
import { ensurePoliciesImportedNonDestructive } from '../src/core/policy-cms.helper';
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

describe('BOSLA Three Policies — CMS Import, Non-Destructive Re-Seed & Bilingual Live Editor', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let dbPort = 54409;
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54409);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-policies-int-'));
    const pgDir = path.join(tmpDir, 'pg-data');

    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_pol',
      password: 'bosla_pol_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_policies_db');

    const dbUrl = `postgresql://bosla_pol:bosla_pol_password@127.0.0.1:${dbPort}/bosla_policies_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_pol_cookie_secret_64_characters_minimum_required_here_1234';
    process.env.SESSION_SECRET = 'bosla_pol_session_secret_64_characters_minimum_required_here_1234';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_pol_recovery_pepper_64_characters_minimum_required_123';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_pol_playback_secret_64_characters_minimum_required_123';
    process.env.PAYMOB_CONFIG_ENCRYPTION_KEY =
      'bosla_pol_external_paymob_aes_256_gcm_master_key_2026';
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
      'bosla_policies_db',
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
  }, 150_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  });

  it('serves verbatim canonical Arabic policies & prepared EN review drafts across /privacy, /terms, and /return-refund', async () => {
    for (const slug of BOSLA_POLICY_SLUGS) {
      const spec = BOSLA_CANONICAL_POLICIES[slug];
      const pageRes = await request(app.getHttpServer())
        .get(`/api/v1/catalog/pages/${slug}`)
        .expect(200);
      const cms = pageRes.body.data ?? pageRes.body;

      expect(cms.titleAr).toBe(spec.titleAr);
      expect(cms.titleEn).toBe(spec.titleEn);
      expect(cms.sections.policyImportVersion).toBe(BOSLA_POLICY_IMPORT_VERSION);
      expect(cms.sections.enReviewStatus).toBe('PENDING_REVIEW');

      for (const clause of spec.clausesAr) {
        expect(cms.sections.bodyAr).toContain(clause);
      }
      expect(cms.sections.bodyAr).toContain('01001226683');
      expect(cms.sections.bodyAr).toContain('508726530');
      expect(cms.sections.bodyAr).toContain('Cairo, Egypt');
      if (slug === 'return-refund') {
        expect(cms.sections.bodyAr).toContain('5 أيام عمل');
      }

      // Live Editor EN state exposes the prepared EN draft waiting for Admin review before publishing
      const enEditorRes = await admin.agent
        .get(`/api/v1/admin/live-editor/state?pageKey=${slug}&locale=en`)
        .expect(200);
      const enState = enEditorRes.body.data ?? enEditorRes.body;
      expect(enState.hasUnpublishedChanges).toBe(true);
      expect(enState.draftConfig.policyContent.enReviewStatus).toBe('PENDING_REVIEW');
      expect(enState.draftConfig.policyContent.bodyEn).toContain('508726530');
    }
  });

  it('edits and publishes AR policy via Live Editor while keeping EN completely isolated and survives repeatable imports', async () => {
    const arStateRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=return-refund&locale=ar')
      .expect(200);
    const arState = arStateRes.body.data ?? arStateRes.body;

    const updatedArTitle = 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (نسخة معدلة من المدير)';
    const updatedArBody = `${formatBoslaPolicyBody('return-refund', 'ar')}\nبند إضافي من المدير للاختبار الآمن`;
    const nextCfg = structuredClone(arState.draftConfig);
    nextCfg.policyContent = {
      ...nextCfg.policyContent,
      titleAr: updatedArTitle,
      bodyAr: updatedArBody,
    };

    const draftSaveRes = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'return-refund',
        locale: 'ar',
        baseVersion: arState.currentDraftVersion,
        config: nextCfg,
      })
      .expect(200);
    const savedVer = (draftSaveRes.body.data ?? draftSaveRes.body).currentDraftVersion;

    // Public API before publish still shows canonical title
    const beforePubRes = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=return-refund&locale=ar')
      .expect(200);
    expect((beforePubRes.body.data ?? beforePubRes.body).layout.policyContent.titleAr).toBe(
      BOSLA_CANONICAL_POLICIES['return-refund'].titleAr,
    );

    // Publish AR edit
    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'return-refund',
        locale: 'ar',
        baseVersion: savedVer,
      })
      .expect(201);

    // Verify AR live layout & CmsPage reflect Admin edit, while EN stays 100% isolated
    const afterPubAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=return-refund&locale=ar')
      .expect(200);
    expect((afterPubAr.body.data ?? afterPubAr.body).layout.policyContent.titleAr).toBe(
      updatedArTitle,
    );
    expect((afterPubAr.body.data ?? afterPubAr.body).layout.policyContent.bodyAr).toContain(
      'بند إضافي من المدير للاختبار الآمن',
    );

    const afterPubEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=return-refund&locale=en')
      .expect(200);
    expect((afterPubEn.body.data ?? afterPubEn.body).layout.policyContent.titleEn).toBe(
      BOSLA_CANONICAL_POLICIES['return-refund'].titleEn,
    );

    // Re-running non-destructive import MUST NOT overwrite Admin edits!
    await ensurePoliciesImportedNonDestructive(prisma);
    const cmsAfterRepeatImport = await request(app.getHttpServer())
      .get('/api/v1/catalog/pages/return-refund')
      .expect(200);
    const cmsRow = cmsAfterRepeatImport.body.data ?? cmsAfterRepeatImport.body;
    expect(cmsRow.titleAr).toBe(updatedArTitle);
    expect(cmsRow.sections.bodyAr).toContain('بند إضافي من المدير للاختبار الآمن');
    expect(cmsRow.titleEn).toBe(BOSLA_CANONICAL_POLICIES['return-refund'].titleEn);

    // Now Admin reviews & publishes EN independently -> AR remains untouched, EN status becomes PUBLISHED
    const enStateRes = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=return-refund&locale=en')
      .expect(200);
    const enState = enStateRes.body.data ?? enStateRes.body;
    const enCfg = structuredClone(enState.draftConfig);
    enCfg.policyContent = {
      ...enCfg.policyContent,
      titleEn: 'Return & Refund Policy — BOSLA Academy (Reviewed)',
    };
    const saveEnRes = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'return-refund',
        locale: 'en',
        baseVersion: enState.currentDraftVersion,
        config: enCfg,
      })
      .expect(200);
    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'return-refund',
        locale: 'en',
        baseVersion: (saveEnRes.body.data ?? saveEnRes.body).currentDraftVersion,
      })
      .expect(201);

    const finalEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=return-refund&locale=en')
      .expect(200);
    const finalEnPolicy = (finalEn.body.data ?? finalEn.body).layout.policyContent;
    expect(finalEnPolicy.titleEn).toBe('Return & Refund Policy — BOSLA Academy (Reviewed)');
    expect(finalEnPolicy.enReviewStatus).toBe('PUBLISHED');

    const finalAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=return-refund&locale=ar')
      .expect(200);
    expect((finalAr.body.data ?? finalAr.body).layout.policyContent.titleAr).toBe(updatedArTitle);
  });
});
