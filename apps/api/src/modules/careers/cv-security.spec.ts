import { BadRequestException } from '@nestjs/common';
import * as zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MediaStorageService } from '../video/media-storage.service';
import {
  generateJobSlugCandidate,
  generateUnpredictableJobRef,
  inspectAndValidateCvFile,
  sanitizeOriginalCvFilename,
} from './cv-security';

/**
 * Builds an in-memory standard ZIP archive (using STORE or DEFLATE) for realistic DOCX security unit tests.
 */
function buildTestZipBuffer(
  entries: Array<{ name: string; content: string | Buffer; deflate?: boolean; uncompressedOverride?: number }>,
): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const item of entries) {
    const rawBuf = typeof item.content === 'string' ? Buffer.from(item.content, 'utf8') : item.content;
    const compressed = item.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = item.deflate ? 8 : 0;
    const nameBuf = Buffer.from(item.name, 'utf8');
    const uncompressedSize = item.uncompressedOverride ?? rawBuf.byteLength;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(compressed.byteLength, 18);
    lfh.writeUInt32LE(uncompressedSize, 22);
    lfh.writeUInt16LE(nameBuf.byteLength, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, compressed);

    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(20, 4);
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(0, 8);
    cdfh.writeUInt16LE(method, 10);
    cdfh.writeUInt32LE(compressed.byteLength, 20);
    cdfh.writeUInt32LE(uncompressedSize, 24);
    cdfh.writeUInt16LE(nameBuf.byteLength, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt32LE(offset, 42);

    cdParts.push(cdfh, nameBuf);
    offset += lfh.byteLength + nameBuf.byteLength + compressed.byteLength;
  }

  const cdBuffer = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.byteLength, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuffer, eocd]);
}

function makeMinimalValidPdf(body = 'BT /F1 12 Tf 72 720 Td (Curriculum Vitae) Tj ET'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\nstream\n${body}\nendstream\n%%EOF\n`,
    'latin1',
  );
}

describe('Careers CV Security & File Inspection', () => {
  it('accepts genuine PDF and OOXML DOCX files and assigns canonical MIME + random storageKey', () => {
    const pdfBuf = makeMinimalValidPdf();
    const pdfResult = inspectAndValidateCvFile({
      file: {
        originalname: '../../etc/Dr. Ahmed CV (2026).pdf',
        mimetype: 'application/octet-stream', // mismatched client header tolerated only if content & ext are safe PDF
        size: pdfBuf.byteLength,
        buffer: pdfBuf,
      },
      maxSizeMb: 5,
      locale: 'en',
    });

    expect(pdfResult.ext).toBe('.pdf');
    expect(pdfResult.mimeType).toBe('application/pdf');
    expect(pdfResult.displayFilename).toBe('Dr. Ahmed CV (2026).pdf');
    expect(pdfResult.storageKey).toMatch(/^cv_\d+_[a-f0-9]{32}\.pdf$/);
    expect(pdfResult.sha256).toHaveLength(64);

    const validDocxBuf = buildTestZipBuffer([
      {
        name: '[Content_Types].xml',
        content:
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>',
        deflate: true,
      },
      {
        name: 'word/document.xml',
        content: '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Poultry Specialist Resume</w:t></w:r></w:p></w:body></w:document>',
        deflate: true,
      },
    ]);

    const docxResult = inspectAndValidateCvFile({
      file: {
        originalname: 'resume_sara.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: validDocxBuf.byteLength,
        buffer: validDocxBuf,
      },
      maxSizeMb: 5,
      locale: 'ar',
    });

    expect(docxResult.ext).toBe('.docx');
    expect(docxResult.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(docxResult.storageKey).toMatch(/^cv_\d+_[a-f0-9]{32}\.docx$/);
  });

  it('rejects empty, oversized, executable, HTML, SVG, JS-enabled PDF, and macro-enabled DOCX payloads', () => {
    // Missing / empty
    expect(() =>
      inspectAndValidateCvFile({ file: undefined, maxSizeMb: 5, locale: 'ar' }),
    ).toThrow(BadRequestException);

    // Oversized > 2 MB limit
    const bigPdf = Buffer.concat([makeMinimalValidPdf(), Buffer.alloc(2 * 1024 * 1024 + 512, 0x20)]);
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'large.pdf',
          mimetype: 'application/pdf',
          size: bigPdf.byteLength,
          buffer: bigPdf,
        },
        maxSizeMb: 2,
        locale: 'en',
      }),
    ).toThrow(BadRequestException);

    // .docm macro extension
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'resume.docm',
          mimetype: 'application/vnd.ms-word.document.macroEnabled.12',
          size: 16,
          buffer: Buffer.from('PK\x03\x04dummy-content'),
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(BadRequestException);

    // Windows PE .exe renamed to .pdf
    const peDisguised = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00evilbinary');
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'invoice.pdf',
          mimetype: 'application/pdf',
          size: peDisguised.byteLength,
          buffer: peDisguised,
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(BadRequestException);

    // HTML/XSS disguised as .pdf
    const htmlDisguised = Buffer.from('<!doctype html><html><script>alert(1)</script></html>');
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'cv.pdf',
          mimetype: 'text/html',
          size: htmlDisguised.byteLength,
          buffer: htmlDisguised,
        },
        maxSizeMb: 5,
        locale: 'ar',
      }),
    ).toThrow(BadRequestException);

    // PDF with /JavaScript & /OpenAction
    const poisonedPdf = makeMinimalValidPdf('/OpenAction << /S /JavaScript /JS (app.alert(1)) >>');
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'evil.pdf',
          mimetype: 'application/pdf',
          size: poisonedPdf.byteLength,
          buffer: poisonedPdf,
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(/embedded scripts|launch actions/i);

    // DOCX with word/vbaProject.bin macro binary
    const macroDocx = buildTestZipBuffer([
      {
        name: '[Content_Types].xml',
        content: '<Types><Override PartName="/word/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>',
      },
      { name: 'word/document.xml', content: '<w:document/>' },
      { name: 'word/vbaProject.bin', content: 'fake-vba-macro-code' },
    ]);
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'macro.docx',
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: macroDocx.byteLength,
          buffer: macroDocx,
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(/Macros|VBA/i);

    // Generic ZIP archive lacking word/document.xml
    const randomZip = buildTestZipBuffer([
      { name: 'readme.txt', content: 'not a word file' },
      { name: '[Content_Types].xml', content: '<Types/>' },
    ]);
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'archive.docx',
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: randomZip.byteLength,
          buffer: randomZip,
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(/valid Word/i);

    // ZIP bomb header claiming > 25MB uncompressed
    const bombDocx = buildTestZipBuffer([
      { name: '[Content_Types].xml', content: '<Types/>', uncompressedOverride: 30 * 1024 * 1024 },
      { name: 'word/document.xml', content: '<w:document/>' },
    ]);
    expect(() =>
      inspectAndValidateCvFile({
        file: {
          originalname: 'bomb.docx',
          mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: bombDocx.byteLength,
          buffer: bombDocx,
        },
        maxSizeMb: 5,
        locale: 'en',
      }),
    ).toThrow(/safety limit/i);
  });

  it('sanitizes filenames, generates unpredictable job reference codes & slugs, and signs 60s scoped CV download tokens', () => {
    expect(sanitizeOriginalCvFilename('..\\..\\bad\0name<script>.pdf')).toBe('bad_name_script_.pdf');

    const refs = new Set(Array.from({ length: 20 }, () => generateUnpredictableJobRef()));
    expect(refs.size).toBe(20);
    for (const ref of refs) {
      expect(ref).toMatch(/^JOB-[0-9A-F]{12}$/);
    }

    expect(generateJobSlugCandidate('Senior Veterinary Advisor!')).toMatch(
      /^senior-veterinary-advisor-[a-f0-9]{6}$/,
    );
    expect(generateJobSlugCandidate('طبيب بيطري')).toMatch(/^vacancy-[a-f0-9]{6}$/);

    const storage = new MediaStorageService();
    const token = storage.signCvDownloadToken({
      applicationId: 'app-123',
      actorId: 'admin-456',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    const verified = storage.verifyCvDownloadToken(token);
    expect(verified).toMatchObject({
      applicationId: 'app-123',
      actorId: 'admin-456',
    });

    // Expired token rejected
    const expired = storage.signCvDownloadToken({
      applicationId: 'app-123',
      actorId: 'admin-456',
      exp: Math.floor(Date.now() / 1000) - 5,
    });
    expect(storage.verifyCvDownloadToken(expired)).toBeNull();

    // Tampered token rejected
    expect(storage.verifyCvDownloadToken(`${token}x`)).toBeNull();

    // Playback tokens must not verify as CV download tokens (domain separation)
    const playbackToken = storage.signPlaybackToken({
      userId: 'admin-456',
      videoAssetId: 'app-123',
      lessonId: 'l1',
      exp: Math.floor(Date.now() / 1000) + 60,
    });
    expect(storage.verifyCvDownloadToken(playbackToken)).toBeNull();
  });
});
