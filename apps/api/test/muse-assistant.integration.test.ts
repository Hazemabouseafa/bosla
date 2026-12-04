import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_MUSE_ASSISTANT_URL } from '@bosla/shared';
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
  };
}

describe('Muse AI Assistant (Ask Sara) API, Validation, Privacy & Live Editor Sync', () => {
  let pg: EmbeddedPostgres;
  let tmpDir = '';
  let app: INestApplication;
  let prisma: PrismaService;
  let dbPort = 54395;
  let admin: Awaited<ReturnType<typeof loginPhone>>;
  let student: Awaited<ReturnType<typeof loginPhone>>;

  beforeAll(async () => {
    dbPort = await reserveIsolatedPort(54395);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-muse-'));
    pg = new EmbeddedPostgres({
      databaseDir: path.join(tmpDir, 'pg-data'),
      user: 'bosla_muse',
      password: 'bosla_muse_password',
      port: dbPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bosla_muse_db');

    const dbUrl = `postgresql://bosla_muse:bosla_muse_password@127.0.0.1:${dbPort}/bosla_muse_db?schema=public`;
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = dbUrl;
    process.env.ALLOW_INMEMORY_REDIS = 'true';
    process.env.COOKIE_SECRET = 'bosla_muse_cookie_secret_64_characters_minimum_required_here';
    process.env.SESSION_SECRET = 'bosla_muse_session_secret_64_characters_minimum_required_here';
    process.env.RECOVERY_CODE_PEPPER = 'bosla_muse_recovery_pepper_64_characters_minimum_required_here';
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_muse_playback_secret_64_characters_minimum_required_here';
    process.env.WEBAUTHN_RP_NAME = 'BOSLA Academy';
    process.env.WEBAUTHN_RP_ID = 'localhost';
    process.env.WEBAUTHN_ORIGIN = 'http://localhost:3000';
    process.env.APP_URL = 'http://localhost:3000';
    process.env.API_URL = 'http://127.0.0.1:4100';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000';
    process.env.MEDIA_ROOT = path.join(tmpDir, 'media');

    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(currentDir, '../../..');
    await applySqlMigrationsSafely(
      pg,
      'bosla_muse_db',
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
  }, 180_000);

  afterAll(async () => {
    await teardownIsolatedTestEnv({ app, prisma, pg, tmpDir });
  });

  it('enforces RBAC, rejects non-HTTPS/non-muse.ai/HTML inputs, and returns default bilingual share URL cleanly', async () => {
    // Non-admin blocked
    await student.agent.get('/api/v1/admin/settings/assistant').expect(403);
    await student.agent
      .put('/api/v1/admin/settings/assistant')
      .set('X-CSRF-Token', student.csrf)
      .send({})
      .expect(403);

    // Admin reads defaults
    const getRes = await admin.agent.get('/api/v1/admin/settings/assistant').expect(200);
    expect(getRes.body.settings.ar.enabled).toBe(true);
    expect(getRes.body.settings.en.enabled).toBe(true);
    expect(getRes.body.settings.ar.buttonLabel).toBe('اسأل سارة');
    expect(getRes.body.settings.en.buttonLabel).toBe('Ask Sara');
    expect(getRes.body.settings.ar.museUrl).toBe(DEFAULT_MUSE_ASSISTANT_URL);
    expect(getRes.body.settings.en.museUrl).toBe(DEFAULT_MUSE_ASSISTANT_URL);

    // Reject HTTP, lookalike domains, and pasted HTML
    for (const badUrl of [
      'http://muse.ai/s/abc/def',
      'https://muse.ai.attacker.com/s/abc',
      '<iframe src="https://muse.ai/s/abc"></iframe>',
      'javascript:alert(1)',
    ]) {
      await admin.agent
        .put('/api/v1/admin/settings/assistant')
        .set('X-CSRF-Token', admin.csrf)
        .send({
          ar: { ...getRes.body.settings.ar, museUrl: badUrl },
          en: getRes.body.settings.en,
        })
        .expect(400);
    }
  });

  it('supports independent AR & EN visibility, URLs, display modes, and bidirectional Live Editor sync', async () => {
    // Public layout initial state contains Ask Sara defaults cleanly (with ZERO student data!)
    const pubAr0 = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=home&locale=ar')
      .expect(200);
    expect(pubAr0.body.layout.assistant.enabled).toBe(true);
    expect(pubAr0.body.layout.assistant.buttonLabelAr).toBe('اسأل سارة');
    expect(pubAr0.body.layout.assistant.museUrl).toBe(DEFAULT_MUSE_ASSISTANT_URL);

    // Update AR to EMBED with custom label while disabling EN completely
    const customEnUrl = 'https://embed.muse.ai/s/bosla/sara-en';
    await admin.agent
      .put('/api/v1/admin/settings/assistant')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        ar: {
          enabled: true,
          buttonLabel: 'استشارة سارة',
          pageTitle: 'بوابة سارة للتدريب',
          museUrl: DEFAULT_MUSE_ASSISTANT_URL,
          displayMode: 'EMBED',
        },
        en: {
          enabled: false,
          buttonLabel: 'Ask Sara EN',
          pageTitle: 'Ask Sara EN Page',
          museUrl: customEnUrl,
          displayMode: 'NEW_TAB',
        },
      })
      .expect(200);

    // Public AR reflects updated EMBED + labels on home & ask-sara
    const pubAskAr = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=ask-sara&locale=ar')
      .expect(200);
    expect(pubAskAr.body.layout.assistant.enabled).toBe(true);
    expect(pubAskAr.body.layout.assistant.displayMode).toBe('EMBED');
    expect(pubAskAr.body.layout.assistant.buttonLabelAr).toBe('استشارة سارة');
    expect(pubAskAr.body.layout.assistant.pageTitleAr).toBe('بوابة سارة للتدريب');

    // Public EN reflects independent disabled state while preserving EN custom URL
    const pubAskEn = await request(app.getHttpServer())
      .get('/api/v1/catalog/live-layout?pageKey=ask-sara&locale=en')
      .expect(200);
    expect(pubAskEn.body.layout.assistant.enabled).toBe(false);
    expect(pubAskEn.body.layout.assistant.museUrl).toBe(customEnUrl);
    expect(pubAskEn.body.layout.assistant.buttonLabelEn).toBe('Ask Sara EN');

    // Now simulate External Live Editor draft save & publish on AR ask-sara -> syncs back to Admin Settings
    const editorState = await admin.agent
      .get('/api/v1/admin/live-editor/state?pageKey=ask-sara&locale=ar')
      .expect(200);

    const saveDraft = await admin.agent
      .put('/api/v1/admin/live-editor/draft')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'ask-sara',
        locale: 'ar',
        baseVersion: editorState.body.currentDraftVersion,
        config: {
          ...editorState.body.draftConfig,
          assistant: {
            ...editorState.body.draftConfig.assistant,
            buttonLabelAr: 'اسأل سارة لايف',
            pageTitleAr: 'اسأل سارة — المباشر',
          },
        },
      })
      .expect(200);

    await admin.agent
      .post('/api/v1/admin/live-editor/publish')
      .set('X-CSRF-Token', admin.csrf)
      .send({
        pageKey: 'ask-sara',
        locale: 'ar',
        baseVersion: saveDraft.body.currentDraftVersion,
      })
      .expect(201);

    // Admin Settings reflects published AR edits while leaving EN completely intact!
    const afterLive = await admin.agent.get('/api/v1/admin/settings/assistant').expect(200);
    expect(afterLive.body.settings.ar.buttonLabel).toBe('اسأل سارة لايف');
    expect(afterLive.body.settings.ar.pageTitle).toBe('اسأل سارة — المباشر');
    expect(afterLive.body.settings.en.enabled).toBe(false);
    expect(afterLive.body.settings.en.museUrl).toBe(customEnUrl);
  });
});
