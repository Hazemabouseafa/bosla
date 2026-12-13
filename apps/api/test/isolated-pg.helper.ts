import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import * as net from 'node:net';
import * as path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type EmbeddedPostgres from 'embedded-postgres';

/**
 * Checks whether a TCP port on 127.0.0.1 is free; if busy (e.g. OS TIME_WAIT), allocates an ephemeral free port.
 */
export async function reserveIsolatedPort(preferredPort: number): Promise<number> {
  const tryBind = (port: number) =>
    new Promise<number>((resolve, reject) => {
      const probe = net.createServer();
      probe.unref();
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', () => {
        const addr = probe.address() as net.AddressInfo | null;
        const boundPort = addr?.port ?? port;
        probe.close((err) => (err ? reject(err) : resolve(boundPort)));
      });
    });

  try {
    return await tryBind(preferredPort);
  } catch {
    return await tryBind(0);
  }
}

/**
 * Applies SQL migrations in lexicographical order using a dedicated PG client guaranteed to close on error.
 */
export async function applySqlMigrationsSafely(
  pg: EmbeddedPostgres,
  dbName: string,
  migrationsDir: string,
): Promise<void> {
  const migrationDirs = (await fs.readdir(migrationsDir, { withFileTypes: true }))
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const client = pg.getPgClient(dbName);
  await client.connect();
  try {
    for (const dirName of migrationDirs) {
      const sql = await fs.readFile(path.join(migrationsDir, dirName, 'migration.sql'), 'utf8');
      await client.query(sql);
    }
  } finally {
    await client.end().catch(() => {});
  }
}

/**
 * Deterministically releases test servers, Prisma pools, EmbeddedPostgres instances, and temp folders even after failures.
 */
export async function teardownIsolatedTestEnv(resources: {
  mockSmtp?: { close: () => Promise<void> } | null;
  app?: INestApplication | null;
  prisma?: { $disconnect: () => Promise<void> } | null;
  pg?: EmbeddedPostgres | null;
  tmpDir?: string;
}): Promise<void> {
  if (resources.mockSmtp) {
    await resources.mockSmtp.close().catch(() => {});
  }
  if (resources.app) {
    await resources.app.close().catch(() => {});
  }
  if (resources.prisma) {
    await resources.prisma.$disconnect().catch(() => {});
  }
  if (resources.pg) {
    const windowsPackage = '@embedded-postgres/windows-x64';
    const pgCtl = process.platform === 'win32' &&
      (process.env.TEST_PG_CTL || (await import(windowsPackage)).pg_ctl);
    const dataDir = resources.tmpDir && path.join(resources.tmpDir, 'pg-data');
    if (pgCtl && dataDir && await fs.stat(path.join(dataDir, 'postmaster.pid')).then(() => true, () => false)) {
      await promisify(execFile)(pgCtl, ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30']);
    } else {
      await resources.pg.stop();
    }
  }
  if (resources.tmpDir) {
    await fs.rm(resources.tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
