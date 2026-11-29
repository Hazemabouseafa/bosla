import { BadRequestException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as path from 'node:path';
import * as zlib from 'node:zlib';

export interface UploadedCvInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedCvFile {
  ext: '.pdf' | '.docx';
  mimeType: string;
  storageKey: string;
  displayFilename: string;
  sizeBytes: number;
  sha256: string;
  buffer: Buffer;
}

const ALLOWED_CV_MIMES = new Map<string, '.pdf' | '.docx'>([
  ['.pdf', '.pdf'],
  ['.docx', '.docx'],
]);

const CANONICAL_MIME_BY_EXT: Record<'.pdf' | '.docx', string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.mjs',
  '.wsf',
  '.wsh',
  '.scr',
  '.msi',
  '.com',
  '.pif',
  '.hta',
  '.html',
  '.htm',
  '.svg',
  '.xhtml',
  '.xml',
  '.docm',
  '.dotm',
  '.xlsm',
  '.xltm',
  '.pptm',
  '.potm',
  '.bin',
  '.jar',
  '.apk',
]);

const DANGEROUS_ARCHIVE_ENTRY_EXTS = [
  '.bin',
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.wsh',
  '.scr',
  '.msi',
  '.hta',
  '.jar',
  '.com',
];

const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;

export function sanitizeOriginalCvFilename(rawName: string): string {
  const base = path.basename((rawName || 'resume.pdf').replace(/\\/g, '/'));
  const withoutControls = Array.from(base, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127 ? '_' : ch;
  }).join('');
  const clean = withoutControls
    .replace(/["<>|:*?\\/]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (clean || 'resume.pdf').slice(0, 120);
}

export function generateUnpredictableJobRef(): string {
  return `JOB-${randomBytes(6).toString('hex').toUpperCase()}`;
}

export function generateJobSlugCandidate(title: string): string {
  const ascii = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  const suffix = randomBytes(3).toString('hex');
  return ascii ? `${ascii}-${suffix}` : `vacancy-${suffix}`;
}

function isExecutableOrScriptPayload(buf: Buffer): boolean {
  if (buf.byteLength < 2) return true;
  // PE (MZ), ELF, Mach-O, Shebang
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  if (
    buf.byteLength >= 4 &&
    buf[0] === 0x7f &&
    buf[1] === 0x45 &&
    buf[2] === 0x4c &&
    buf[3] === 0x46
  ) {
    return true;
  }
  if (
    buf.byteLength >= 4 &&
    ((buf[0] === 0xfe && buf[1] === 0xed && buf[2] === 0xfa && buf[3] === 0xce) ||
      (buf[0] === 0xcf && buf[1] === 0xfa && buf[2] === 0xed && buf[3] === 0xfe))
  ) {
    return true;
  }
  if (buf[0] === 0x23 && buf[1] === 0x21) return true; // #!

  const head = buf.subarray(0, Math.min(buf.byteLength, 2048)).toString('utf8').toLowerCase();
  return /(<!doctype\s+html|<html\b|<script\b|<svg\b|<\?php|javascript:)/i.test(head);
}

function validatePdfSafety(buf: Buffer, msgEn: boolean): void {
  if (buf.byteLength < 8 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new BadRequestException(
      msgEn
        ? 'The uploaded PDF file signature is invalid or corrupted.'
        : 'محتوى ملف PDF لا يطابق الصيغة الحقيقية المعتمدة.',
    );
  }
  const pdfLatin1 = buf.toString('latin1');
  if (
    /\/(?:JavaScript|JS|OpenAction|Launch|EmbeddedFile|SubmitForm|ImportData)\b/i.test(
      pdfLatin1,
    )
  ) {
    throw new BadRequestException(
      msgEn
        ? 'PDF files containing embedded scripts, launch actions, or embedded attachments are not allowed.'
        : 'مرفوض: ملفات PDF المحتوية على نصوص برمجية أو إجراءات تشغيل أو مرفقات مدمجة غير مسموحة.',
    );
  }
}

interface ParsedZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(buf: Buffer, msgEn: boolean): ParsedZipEntry[] {
  if (
    buf.byteLength < 22 ||
    buf[0] !== 0x50 ||
    buf[1] !== 0x4b ||
    buf[2] !== 0x03 ||
    buf[3] !== 0x04
  ) {
    throw new BadRequestException(
      msgEn
        ? 'The uploaded DOCX file signature is invalid or corrupted.'
        : 'محتوى ملف DOCX لا يطابق الصيغة الحقيقية المعتمدة.',
    );
  }

  // Locate End of Central Directory (0x06054b50) within last 64KB + 22 bytes
  const searchStart = Math.max(0, buf.byteLength - 65_557);
  let eocdOffset = -1;
  for (let i = buf.byteLength - 22; i >= searchStart; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new BadRequestException(
      msgEn ? 'Corrupted DOCX archive structure.' : 'بنية ملف DOCX غير مكتملة أو تالفة.',
    );
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (
    totalEntries === 0 ||
    totalEntries > MAX_ZIP_ENTRIES ||
    cdOffset + cdSize > eocdOffset
  ) {
    throw new BadRequestException(
      msgEn ? 'Unsupported or oversized DOCX archive structure.' : 'بنية أرشيف DOCX غير مسموحة.',
    );
  }

  const entries: ParsedZipEntry[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > buf.byteLength || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new BadRequestException(
        msgEn ? 'Invalid DOCX central directory entry.' : 'فشل التحقق من محتويات ملف DOCX.',
      );
    }
    const compressionMethod = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const fileNameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const nameEnd = cursor + 46 + fileNameLen;
    if (nameEnd > buf.byteLength) {
      throw new BadRequestException(
        msgEn ? 'Corrupted DOCX entry header.' : 'رأس بيانات ملف DOCX غير صالح.',
      );
    }
    const name = buf.subarray(cursor + 46, nameEnd).toString('utf8');
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new BadRequestException(
        msgEn ? 'DOCX uncompressed payload exceeds safety limit.' : 'حجم محتوى DOCX المفكوك يتجاوز الحد الآمن.',
      );
    }

    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

function extractZipEntryText(buf: Buffer, entry: ParsedZipEntry): string | null {
  if (entry.localHeaderOffset + 30 > buf.byteLength) return null;
  if (buf.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) return null;
  const fnameLen = buf.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLen = buf.readUInt16LE(entry.localHeaderOffset + 28);
  const dataStart = entry.localHeaderOffset + 30 + fnameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.byteLength) return null;
  const slice = buf.subarray(dataStart, dataEnd);
  try {
    if (entry.compressionMethod === 0) {
      return slice.toString('utf8');
    }
    if (entry.compressionMethod === 8) {
      return zlib.inflateRawSync(slice, { maxOutputLength: 2 * 1024 * 1024 }).toString('utf8');
    }
    return null;
  } catch {
    return null;
  }
}

function validateDocxSafety(buf: Buffer, msgEn: boolean): void {
  const entries = readZipCentralDirectory(buf, msgEn);
  const lowerNames = entries.map((e) => e.name.replace(/\\/g, '/').toLowerCase());

  let hasContentTypes = false;
  let hasWordDocument = false;
  let contentTypesEntry: ParsedZipEntry | null = null;

  for (let i = 0; i < entries.length; i++) {
    const lname = lowerNames[i];
    if (lname === '[content_types].xml') {
      hasContentTypes = true;
      contentTypesEntry = entries[i];
    }
    if (lname === 'word/document.xml') {
      hasWordDocument = true;
    }

    if (
      lname.includes('vbaproject') ||
      lname.includes('vbadata') ||
      lname.startsWith('activex/') ||
      lname.includes('/activex/') ||
      lname.startsWith('embeddings/') ||
      lname.includes('/embeddings/') ||
      DANGEROUS_ARCHIVE_ENTRY_EXTS.some((badExt) => lname.endsWith(badExt))
    ) {
      throw new BadRequestException(
        msgEn
          ? 'Macros, VBA projects, ActiveX controls, or embedded executables inside DOCX are strictly rejected.'
          : 'مرفوض: يحتوي ملف DOCX على وحدات ماكرو (Macros) أو ملفات تنفيذية أو كائنات مضمنة غير مسموحة.',
      );
    }
  }

  if (!hasContentTypes || !hasWordDocument) {
    throw new BadRequestException(
      msgEn
        ? 'The uploaded file is not a valid Word (.docx) document.'
        : 'الملف المرفوع ليس مستند Word (.docx) صحيحًا.',
    );
  }

  if (contentTypesEntry) {
    const contentTypesXml = extractZipEntryText(buf, contentTypesEntry);
    if (
      contentTypesXml &&
      /macroEnabled|ms-office\.vbaProject|vbaProject/i.test(contentTypesXml)
    ) {
      throw new BadRequestException(
        msgEn
          ? 'Macro-enabled Word documents are not allowed.'
          : 'مرفوض: المستندات الداعمة لوحدات الماكرو (Macros) غير مسموحة.',
      );
    }
  }
}

export function inspectAndValidateCvFile(params: {
  file: UploadedCvInput | undefined;
  maxSizeMb: number;
  locale: 'ar' | 'en';
}): ValidatedCvFile {
  const msgEn = params.locale === 'en';
  const file = params.file;
  if (!file || !file.buffer || file.buffer.byteLength === 0) {
    throw new BadRequestException(
      msgEn ? 'Please attach your CV file (PDF or DOCX).' : 'يرجى إرفاق ملف السيرة الذاتية (PDF أو DOCX).',
    );
  }

  const maxBytes = Math.min(10, Math.max(1, Math.round(params.maxSizeMb || 5))) * 1024 * 1024;
  if (file.buffer.byteLength > maxBytes || file.size > maxBytes) {
    throw new BadRequestException(
      msgEn
        ? `CV file size exceeds the allowed limit (${Math.round(maxBytes / (1024 * 1024))} MB).`
        : `يتجاوز حجم السيرة الذاتية الحد الأقصى المسموح (${Math.round(maxBytes / (1024 * 1024))} ميجابايت).`,
    );
  }

  const displayFilename = sanitizeOriginalCvFilename(file.originalname);
  const rawExt = path.extname(displayFilename).toLowerCase();
  if (DANGEROUS_EXTENSIONS.has(rawExt)) {
    throw new BadRequestException(
      msgEn
        ? 'Executable, script, HTML, SVG, or macro-enabled file extensions are prohibited.'
        : 'مرفوض لأسباب أمنية: الملفات التنفيذية أو البرمجية أو الداعمة للماكرو غير مسموحة.',
    );
  }

  const allowedExt = ALLOWED_CV_MIMES.get(rawExt);
  if (!allowedExt) {
    throw new BadRequestException(
      msgEn
        ? 'Unsupported CV file format. Only PDF and DOCX files are accepted.'
        : 'نوع السيرة الذاتية غير مدعوم. يُسمح فقط بملفات PDF وDOCX.',
    );
  }

  const claimedMime = (file.mimetype || '').trim().toLowerCase();
  if (
    claimedMime === 'text/html' ||
    claimedMime === 'application/xhtml+xml' ||
    claimedMime === 'image/svg+xml' ||
    claimedMime.includes('x-msdownload') ||
    claimedMime.includes('x-executable') ||
    claimedMime.includes('macroenabled')
  ) {
    throw new BadRequestException(
      msgEn
        ? 'Unsupported or unsafe file MIME type.'
        : 'نوع الملف المرسل غير آمن أو غير مدعوم.',
    );
  }

  if (isExecutableOrScriptPayload(file.buffer)) {
    throw new BadRequestException(
      msgEn
        ? 'The uploaded file content appears to be executable or HTML/script code and was rejected.'
        : 'تم رفض الملف لاشتباه احتوائه على كود تنفيذي أو برمجي.',
    );
  }

  if (allowedExt === '.pdf') {
    validatePdfSafety(file.buffer, msgEn);
  } else {
    validateDocxSafety(file.buffer, msgEn);
  }

  const storageKey = `cv_${Date.now()}_${randomBytes(16).toString('hex')}${allowedExt}`;
  const sha256 = createHash('sha256').update(file.buffer).digest('hex');

  return {
    ext: allowedExt,
    mimeType: CANONICAL_MIME_BY_EXT[allowedExt],
    storageKey,
    displayFilename,
    sizeBytes: file.buffer.byteLength,
    sha256,
    buffer: file.buffer,
  };
}
