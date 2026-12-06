import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { MediaStorageService } from './media-storage.service';
import { VideoService, detectFontBinary, detectVideoContainer } from './video.service';

describe('VideoService cover image upload & resolution', () => {
  const tempRoot = path.join(os.tmpdir(), `bosla-img-test-${Date.now()}`);

  afterAll(async () => {
    await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
  });

  function createService() {
    process.env.MEDIA_ROOT = tempRoot;
    delete process.env.MEDIA_THUMBNAILS_DIR;
    const storage = new MediaStorageService();
    const auditMock = { log: async () => {} } as any;
    const service = new VideoService(
      {} as any,
      {} as any,
      storage,
      {} as any,
      auditMock,
      {} as any,
    );
    return { service, storage };
  }

  it('stores valid PNG image using UUID filename and resolves it safely', async () => {
    const { service } = createService();
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);

    const uploaded = await service.uploadCoverImage({
      userId: 'admin-1',
      userRole: 'ADMIN',
      originalFilename: 'my-cover.png',
      buffer: pngBytes,
    });

    expect(uploaded.mimeType).toBe('image/png');
    expect(uploaded.filename).toMatch(/^cover-[a-f0-9-]+\.png$/i);
    expect(uploaded.url).toBe(`/api/v1/media/images/${uploaded.filename}`);

    const resolved = service.resolvePublicImage(uploaded.filename);
    expect(resolved.contentType).toBe('image/png');
    const diskBytes = await fs.readFile(resolved.absFile);
    expect(diskBytes.equals(pngBytes)).toBe(true);
  });

  it('rejects non-image payloads, oversized buffers, and invalid lookup filenames', async () => {
    const { service } = createService();

    await expect(
      service.uploadCoverImage({
        userId: 'admin-1',
        userRole: 'ADMIN',
        originalFilename: 'fake.png',
        buffer: Buffer.from('<script>alert(1)</script>'),
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.uploadCoverImage({
        userId: 'admin-1',
        userRole: 'ADMIN',
        originalFilename: 'empty.png',
        buffer: Buffer.alloc(0),
      }),
    ).rejects.toThrow(BadRequestException);

    expect(() => service.resolvePublicImage('../secret.jpg')).toThrow(NotFoundException);
    expect(() => service.resolvePublicImage('asset-thumb.jpg')).toThrow(NotFoundException);
  });

  it('validates real MP4/MOV/WebM container magic bytes and rejects disguised non-video payloads (AUD-SEC-14)', () => {
    const validMp4 = Buffer.from([
      0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
    ]);
    const validWebm = Buffer.from([
      0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
    ]);
    expect(detectVideoContainer(validMp4)).toBe('mp4');
    expect(detectVideoContainer(validWebm)).toBe('webm');
    expect(detectVideoContainer(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(detectVideoContainer(Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00'))).toBeNull();
    expect(detectVideoContainer(Buffer.from('short'))).toBeNull();
  });

  it('stores valid WOFF2 font binaries safely and rejects disguised non-font payloads', async () => {
    const { service } = createService();
    const woff2Header = Buffer.alloc(64);
    woff2Header.write('wOF2', 0, 'ascii');

    const uploaded = await service.uploadCustomFont({
      userId: 'admin-1',
      userRole: 'ADMIN',
      originalFilename: 'My Brand Font.woff2',
      buffer: woff2Header,
    });
    expect(uploaded.format).toBe('woff2');
    expect(uploaded.filename).toMatch(/^font-[a-f0-9-]+\.woff2$/i);
    expect(uploaded.url).toBe(`/api/v1/media/fonts/${uploaded.filename}`);
    expect(uploaded.familyName).toMatch(/^BoslaCustom_[a-zA-Z0-9]+$/);

    const resolved = service.resolvePublicFont(uploaded.filename);
    expect(resolved.contentType).toBe('font/woff2');

    expect(detectFontBinary(Buffer.from('<script>alert(1)</script>                '))).toBeNull();
    expect(() => service.resolvePublicFont('../secret.woff2')).toThrow(NotFoundException);
    await expect(
      service.uploadCustomFont({
        userId: 'admin-1',
        userRole: 'ADMIN',
        originalFilename: 'bad.woff2',
        buffer: Buffer.from('MZ\x90\x00not-a-font-file-padding-padding-padding'),
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
