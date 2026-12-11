import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { VideoController } from './video.controller';

afterEach(() => vi.unstubAllEnvs());

it('returns segment bytes through a direct API proxy and delegates delivery only to Nginx', async () => {
  vi.stubEnv('USE_NGINX_ACCEL', 'true');
  const directory = await mkdtemp(join(tmpdir(), 'bosla-hls-delivery-'));
  const segment = Buffer.alloc(188, 0xff);
  segment[0] = 0x47;
  const absFile = join(directory, 'seg_00000.ts');
  const internalAccelPath = '/_internal_hls/sample/480p/seg_00000.ts';

  try {
    await writeFile(absFile, segment);
    const authorizeAndResolveStream = vi.fn().mockResolvedValue({
      kind: 'segment',
      absFile,
      sizeBytes: segment.length,
      internalAccelPath,
    });
    const controller = new VideoController(
      { authorizeAndResolveStream } as unknown as ConstructorParameters<typeof VideoController>[0],
      {} as ConstructorParameters<typeof VideoController>[1],
    );
    const app = express();
    app.get('/segment', (req, res) =>
      controller.streamHls('sample', ['480p', 'seg_00000.ts'], 'signed-token', req, res),
    );

    const direct = await request(app)
      .get('/segment')
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
        res.on('error', callback);
      })
      .expect(200)
      .expect('Content-Type', 'video/mp2t')
      .expect('Content-Length', String(segment.length));
    expect(direct.body).toEqual(segment);
    expect(direct.headers['x-accel-redirect']).toBeUndefined();

    await request(app)
      .get('/segment')
      .set('X-Bosla-HLS-Accel', '1')
      .expect(200)
      .expect('X-Accel-Redirect', internalAccelPath);
    expect(authorizeAndResolveStream).toHaveBeenCalledTimes(2);
    expect(authorizeAndResolveStream).toHaveBeenCalledWith(expect.objectContaining({
      token: 'signed-token',
      assetPath: '480p/seg_00000.ts',
    }));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
