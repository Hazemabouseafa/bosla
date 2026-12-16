import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, scale } from 'pdf-lib';
import fontkit, { type Font } from '@pdf-lib/fontkit';
import bwip from 'bwip-js';
import QRCode from 'qrcode';

type AttendanceFields = {
  locale: 'ar' | 'en';
  recipient: string;
  course: string;
  issuedAt: Date;
  code: string;
  verificationUrl: string;
};

const blue = rgb(0.025, 0.22, 0.62);
const navy = rgb(0.02, 0.16, 0.36);
const arabic = /\p{Script=Arabic}/u;

function clean(text: string) {
  return text
    .normalize('NFC')
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Shape Arabic as connected runs, preserving the order of Latin course codes and numbers.
function layout(text: string, fonts: { ar: Font; en: Font }, size: number) {
  const rtl = arabic.test(text.match(/\p{L}/u)?.[0] ?? '');
  const words = text.split(' ');
  const runs: Array<{ value: string; font: Font }> = [];
  for (const word of words) {
    const font = arabic.test(word) ? fonts.ar : fonts.en;
    const previous = runs.at(-1);
    if (previous?.font === font) previous.value += ' ' + word;
    else runs.push({ value: word, font });
  }
  if (rtl) runs.reverse();
  const space = size * 0.25;
  const shaped = runs.map(({ value, font }) => ({
    glyphRun: font.layout(value),
    unit: size / font.unitsPerEm,
  }));
  const width =
    shaped.reduce((sum, { glyphRun, unit }) => sum + glyphRun.advanceWidth * unit, 0) +
    (runs.length - 1) * space;
  return { shaped, space, width, rtl };
}

export async function renderAttendancePdf(fields: AttendanceFields): Promise<Buffer> {
  const [base, arabicData, latinData, barcode, qr] = await Promise.all([
    readFile(join(__dirname, '../../../assets', fields.locale === 'en' ? 'attendance-en.pdf' : 'attendance-ar.pdf')),
    readFile(require.resolve('@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-700-normal.woff')),
    readFile(require.resolve('@fontsource/noto-sans-arabic/files/noto-sans-arabic-latin-700-normal.woff')),
    bwip.toBuffer({
      bcid: 'code128',
      text: fields.code,
      scale: 3,
      height: 11,
      includetext: false,
      barcolor: '123989',
    }),
    QRCode.toBuffer(fields.verificationUrl, { margin: 2, width: 300, color: { dark: '#082d70' } }),
  ]);
  const doc = await PDFDocument.load(base);
  doc.setTitle('BOSLA Academy - ' + fields.code);
  doc.setSubject(fields.recipient + ' — ' + fields.course);
  doc.setAuthor('BOSLA Agribusiness Academy');
  doc.setCreationDate(fields.issuedAt);

  const page = doc.getPage(0);
  // The supplied Arabic page has a non-zero MediaBox origin.
  const height = page.getMediaBox().y + page.getHeight();
  const fonts = { ar: fontkit.create(arabicData), en: fontkit.create(latinData) };
  const en = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);

  function field(value: string, middle: number, maximum: number, start = 81, end = 511) {
    const text = clean(value);

    const available = end - start;
    let lines = [text];
    const measure = (line: string) => layout(line, fonts, 1).width;
    let width = measure(text);
    if (width * 14 > available) {
      const words = text.split(' ');
      const unbroken = words.length === 1;
      const units = unbroken ? Array.from(text) : words;
      const joiner = unbroken ? '' : ' ';
      let best = width;
      for (let i = 1; i < units.length; i++) {
        const pair = [units.slice(0, i).join(joiner), units.slice(i).join(joiner)];
        const max = Math.max(...pair.map(measure));
        if (max < best) {
          best = max;
          lines = pair;
        }
      }
      width = best;
    }
    const size = Math.min(lines.length > 1 ? 12.5 : maximum, available / Math.max(width, 1));
    lines.forEach((line, i) => {
      const { shaped, space, width, rtl } = layout(line, fonts, size);
      let x = rtl ? end - width : start;
      const y = height - middle - size * 0.29 + ((lines.length - 1) / 2 - i) * size * 1.35;
      // Outline shaped glyphs so every PDF viewer prints the same joined letters and marks.
      page.pushOperators(pushGraphicsState(), scale(1, -1));
      for (const { glyphRun, unit } of shaped) {
        glyphRun.glyphs.forEach((glyph, index) => {
          const pos = glyphRun.positions[index];
          const path = glyph.path.toSVG();
          if (path)
            page.drawSvgPath(path, {
              x: x + pos.xOffset * unit,
              y: -y - pos.yOffset * unit,
              scale: unit,
              color: blue,
            });
          x += pos.xAdvance * unit;
        });
        x += space;
      }
      page.pushOperators(popGraphicsState());
    });
  }

  if (fields.locale === 'ar') {
    field(fields.recipient, 300, 26, 65, 353);
    field(fields.course, 372, 20, 65, 378);
  } else {
    field(fields.recipient, 297, 24);
    field(fields.course, 366, 20);
  }
  page.drawImage(await doc.embedPng(barcode), { x: 302, y: height - 513, width: 172, height: 29 });
  page.drawImage(await doc.embedPng(qr), { x: 488, y: height - 529, width: 53, height: 53 });
  const number = 'Certificate No.  ' + fields.code;
  page.drawText(number, {
    x: 388 - en.widthOfTextAtSize(number, 9) / 2,
    y: height - 528,
    size: 9,
    font: en,
    color: navy,
  });
  const date = fields.issuedAt.toLocaleDateString('en-GB', {
    timeZone: 'Africa/Cairo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const issued = 'Date of Issue:  ' + date;
  page.drawText(issued, {
    x: 681 - regular.widthOfTextAtSize(issued, 10) / 2,
    y: height - 539,
    size: 10,
    font: regular,
    color: navy,
  });
  return Buffer.from(await doc.save());
}
