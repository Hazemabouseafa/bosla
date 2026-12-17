import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import * as zlib from 'node:zlib';
import EmbeddedPostgres from 'embedded-postgres';

const execFileAsync = promisify(execFile);

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function listFilesRecursive(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

async function insertRowsSequential(client, tableName, rows) {
  for (const row of rows) {
    const cols = Object.keys(row);
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
    const values = cols.map((c) => row[c]);
    await client.query(
      `INSERT INTO "${tableName}" (${colList}) VALUES (${placeholders}) ON CONFLICT (id) DO NOTHING`,
      values,
    );
  }
}

async function main() {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(currentDir, '../..');
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-backup-verify-'));
  const pgDir = path.join(tmpDir, 'pg-data');
  const pgPort = 55000 + crypto.randomInt(8000);
  let pg = null;

  try {
    pg = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: 'bosla_verify',
      password: 'bosla_verify_password',
      port: pgPort,
      persistent: false,
      initdbFlags: ['--encoding=UTF8', '--no-locale'],
      onLog: () => {},
    });
    await pg.initialise();
    await pg.start();
    const setup = pg.getPgClient('postgres', '127.0.0.1');
    await setup.connect();
    try {
      await setup.query('CREATE DATABASE bosla_src');
      await setup.query('CREATE DATABASE bosla_dst');
    } finally {
      await setup.end();
    }

    const migrationsDir = path.join(repoRoot, 'packages/db/prisma/migrations');
    const migrationDirs = (await fs.readdir(migrationsDir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();

    const srcClient = pg.getPgClient('bosla_src', '127.0.0.1');
    const dstClient = pg.getPgClient('bosla_dst', '127.0.0.1');
    await srcClient.connect();
    await dstClient.connect();

    const tDb0 = performance.now();
    for (const dirName of migrationDirs) {
      const sql = await fs.readFile(path.join(migrationsDir, dirName, 'migration.sql'), 'utf8');
      await srcClient.query(sql);
      await dstClient.query(sql);
    }

    const seedPath = path.join(repoRoot, 'packages/db/prisma/seed.ts');
    const tsxBin = path.join(repoRoot, 'node_modules/tsx/dist/cli.mjs');
    const dbUrl = `postgresql://bosla_verify:bosla_verify_password@127.0.0.1:${pgPort}/bosla_src?schema=public`;
    await execFileAsync(process.execPath, [tsxBin, seedPath], {
      env: { ...process.env, DATABASE_URL: dbUrl },
      windowsHide: true,
    });

    const catsRes = await srcClient.query('SELECT * FROM "Category"');
    const usersRes = await srcClient.query('SELECT * FROM "User"');
    const coursesRes = await srcClient.query('SELECT * FROM "Course"');
    const versionsRes = await srcClient.query('SELECT * FROM "CourseVersion"');
    const plansRes = await srcClient.query('SELECT * FROM "MembershipPlan"');

    const snapshotPayload = Buffer.from(
      JSON.stringify({
        Category: catsRes.rows,
        User: usersRes.rows,
        Course: coursesRes.rows,
        CourseVersion: versionsRes.rows,
        MembershipPlan: plansRes.rows,
      }),
      'utf8',
    );
    const compressedDb = zlib.gzipSync(snapshotPayload, { level: 9 });
    const dbBackupFile = path.join(tmpDir, 'bosla_db_snapshot.json.gz');
    await fs.writeFile(dbBackupFile, compressedDb);
    const dbBackupSha = sha256(compressedDb);
    await fs.writeFile(`${dbBackupFile}.sha256`, `${dbBackupSha}  bosla_db_snapshot.json.gz\n`, 'utf8');

    const readGz = await fs.readFile(dbBackupFile);
    if (sha256(readGz) !== dbBackupSha) {
      throw new Error('DB backup SHA-256 verification failed');
    }
    const parsed = JSON.parse(zlib.gunzipSync(readGz).toString('utf8'));
    await insertRowsSequential(dstClient, 'Category', parsed.Category);
    await insertRowsSequential(dstClient, 'User', parsed.User);

    // Handle Course <-> CourseVersion circular FK cleanly
    const deferredCourses = parsed.Course.map((c) => ({
      ...c,
      draftVersionId: null,
      publishedVersionId: null,
    }));
    await insertRowsSequential(dstClient, 'Course', deferredCourses);
    await insertRowsSequential(dstClient, 'CourseVersion', parsed.CourseVersion);
    for (const c of parsed.Course) {
      if (c.draftVersionId || c.publishedVersionId) {
        await dstClient.query(
          'UPDATE "Course" SET "draftVersionId" = $1, "publishedVersionId" = $2 WHERE id = $3',
          [c.draftVersionId, c.publishedVersionId, c.id],
        );
      }
    }
    await insertRowsSequential(dstClient, 'MembershipPlan', parsed.MembershipPlan);

    const dstCats = await dstClient.query('SELECT COUNT(*)::int AS cnt FROM "Category"');
    const dstUsers = await dstClient.query('SELECT COUNT(*)::int AS cnt FROM "User"');
    const dstCourses = await dstClient.query('SELECT COUNT(*)::int AS cnt FROM "Course"');
    const dstPlans = await dstClient.query('SELECT COUNT(*)::int AS cnt FROM "MembershipPlan"');

    await srcClient.end();
    await dstClient.end();
    const dbElapsedMs = Math.round(performance.now() - tDb0);

    // 2. Isolated Media & HLS Archive Backup + Restore Verification
    const mediaSrc = path.join(tmpDir, 'media-src');
    const mediaRestore = path.join(tmpDir, 'media-restored');
    const assetHlsDir = path.join(mediaSrc, 'hls', 'asset-demo-01', '480p');
    const attDir = path.join(mediaSrc, 'attachments');
    const tmpUploadDir = path.join(mediaSrc, 'uploads-tmp');
    await fs.mkdir(assetHlsDir, { recursive: true });
    await fs.mkdir(attDir, { recursive: true });
    await fs.mkdir(tmpUploadDir, { recursive: true });
    await fs.mkdir(mediaRestore, { recursive: true });

    const masterContent = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n480p/index.m3u8\n';
    const playlistContent = '#EXTM3U\n#EXTINF:2.0,\nseg_00000.ts\n#EXT-X-ENDLIST\n';
    const fakeTsSegment = crypto.randomBytes(4096);
    const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n', 'utf8');

    await fs.writeFile(path.join(mediaSrc, 'hls', 'asset-demo-01', 'master.m3u8'), masterContent, 'utf8');
    await fs.writeFile(path.join(assetHlsDir, 'index.m3u8'), playlistContent, 'utf8');
    await fs.writeFile(path.join(assetHlsDir, 'seg_00000.ts'), fakeTsSegment);
    await fs.writeFile(path.join(attDir, 'guide.pdf'), samplePdf);
    await fs.writeFile(path.join(tmpUploadDir, 'partial.chunk'), Buffer.from('transient'));

    const mediaTar = path.join(tmpDir, 'bosla_media_verify.tar.gz');
    await execFileAsync('tar', ['--exclude=uploads-tmp', '-czf', mediaTar, '-C', mediaSrc, '.']);
    const mediaTarBuf = await fs.readFile(mediaTar);
    const mediaSha = sha256(mediaTarBuf);

    if (sha256(await fs.readFile(mediaTar)) !== mediaSha) {
      throw new Error('Media backup SHA-256 verification failed');
    }
    await execFileAsync('tar', ['-xzf', mediaTar, '-C', mediaRestore]);

    const restoredMaster = await fs.readFile(path.join(mediaRestore, 'hls', 'asset-demo-01', 'master.m3u8'), 'utf8');
    const restoredSegment = await fs.readFile(path.join(mediaRestore, 'hls', 'asset-demo-01', '480p', 'seg_00000.ts'));
    const restoredPdf = await fs.readFile(path.join(mediaRestore, 'attachments', 'guide.pdf'));
    const restoredFiles = await listFilesRecursive(mediaRestore);
    const tmpExcluded = restoredFiles.every((f) => !f.includes('uploads-tmp'));

    if (
      restoredMaster !== masterContent ||
      sha256(restoredSegment) !== sha256(fakeTsSegment) ||
      sha256(restoredPdf) !== sha256(samplePdf) ||
      !tmpExcluded
    ) {
      throw new Error('Media/HLS restore fidelity check failed');
    }

    const report = {
      verifiedAt: new Date().toISOString(),
      status: 'PASSED',
      database: {
        source: {
          users: parsed.User.length,
          courses: parsed.Course.length,
          membershipPlans: parsed.MembershipPlan.length,
          categories: parsed.Category.length,
        },
        restored: {
          users: dstUsers.rows[0].cnt,
          courses: dstCourses.rows[0].cnt,
          membershipPlans: dstPlans.rows[0].cnt,
          categories: dstCats.rows[0].cnt,
        },
        artifactBytes: compressedDb.byteLength,
        sha256: dbBackupSha,
        durationMs: dbElapsedMs,
      },
      mediaHls: {
        archiveBytes: mediaTarBuf.byteLength,
        sha256: mediaSha,
        restoredFileCount: restoredFiles.length,
        uploadsTmpExcluded: tmpExcluded,
        hlsMasterAndSegmentHashVerified: true,
        attachmentHashVerified: true,
      },
    };
    for (const [name, count] of Object.entries(report.database.source)) {
      if (count !== report.database.restored[name]) throw new Error('Restored count mismatch for ' + name);
    }
    await new Promise((resolve, reject) => {
      process.stdout.write(JSON.stringify(report, null, 2) + '\n', err => err ? reject(err) : resolve());
    });
  } catch (error) {
    console.error('Restore verification failed', error.message);
    process.exitCode = 1;
    throw error;
  } finally {
    if (pg) await pg.stop().catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch(() => {
  process.exitCode = 1;
});
