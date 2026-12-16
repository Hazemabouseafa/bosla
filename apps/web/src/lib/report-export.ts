import { strToU8, zipSync } from 'fflate';

function xml(value: unknown) {
  // XML 1.0 excludes control codes other than tab, CR and LF.
  // eslint-disable-next-line no-control-regex
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function workbook(rows: unknown[][], rtl: boolean) {
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheet = rows.map(row => '<row>' + row.map(value =>
    typeof value === 'number' && Number.isFinite(value) ? '<c><v>' + value + '</v></c>' :
      '<c t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>'
  ).join('') + '</row>').join('');
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = (kind: string, target: string) => strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${office}/${kind}" Target="${target}"/></Relationships>`);
  return zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    '_rels/.rels': rel('officeDocument', 'xl/workbook.xml'),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><sheets><sheet name="Bosla" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': rel('worksheet', 'worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${spreadsheet}"><sheetViews><sheetView workbookViewId="0" rightToLeft="${rtl ? 1 : 0}"/></sheetViews><sheetFormatPr defaultColWidth="24" defaultRowHeight="18"/><sheetData>${sheet}</sheetData></worksheet>`),
  });
}

export function exportWorkbook(name: string, rows: unknown[][], rtl: boolean) {
  const file = new Blob([new Uint8Array(workbook(rows, rtl))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name + '.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
