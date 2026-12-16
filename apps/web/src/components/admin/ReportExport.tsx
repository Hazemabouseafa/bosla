'use client';

import React from 'react';
import { downloadCsv } from '@/lib/csv-export';
import { useI18n } from '@/i18n/I18nProvider';
import { toast } from 'sonner';

type Report = [string, string[], unknown[][]];

export function ReportExport({ report }: { report: () => Report }) {
  const { isEn } = useI18n();
  const exportData = async (kind: string) => {
    const [name, headers, rows] = report();
    if (kind === 'csv') return downloadCsv(name, headers, rows);
    if (kind === 'xlsx') {
      const { exportWorkbook } = await import('@/lib/report-export');
      exportWorkbook(name, [headers, ...rows], !isEn);
      return;
    }
    const preview = window.open('', '_blank');
    if (!preview) throw new Error('Print window unavailable');
    const doc = preview.document;
    doc.dir = isEn ? 'ltr' : 'rtl';
    doc.title = 'Bosla Academy · ' + name;
    const style = doc.createElement('style');
    style.textContent = '@page{size:landscape;margin:12mm}body{font:13px system-ui;color:#0c1444}table{width:100%;border-collapse:collapse}th,td{padding:7px;border:1px solid #ccd3e3;text-align:start;overflow-wrap:anywhere}tr{break-inside:avoid}th{background:#edf1fb}';
    doc.head.append(style);
    const title = doc.createElement('h1');
    title.textContent = doc.title;
    const table = doc.createElement('table');
    const head = table.createTHead().insertRow();
    headers.forEach(label => { const th = doc.createElement('th'); th.textContent = label; head.append(th); });
    const body = table.createTBody();
    rows.forEach(row => {
      const tr = body.insertRow();
      row.forEach(value => { tr.insertCell().textContent = String(value ?? ''); });
    });
    doc.body.append(title, table);
    preview.print();
  };
  const label = isEn ? 'Export report' : 'تصدير التقرير';
  return (
    <select aria-label={label} value="" className="min-h-11 rounded-lg border border-bosla-line bg-bosla-surface px-3 text-sm font-bold text-bosla-ink"
      onChange={event => void exportData(event.target.value).catch(() => toast.error(isEn ? 'Could not export report' : 'تعذر تصدير التقرير'))}>
      <option value="" disabled>{label}</option>
      <option value="csv">CSV</option>
      <option value="xlsx">Excel</option>
      <option value="print">{isEn ? 'Print / Save PDF' : 'طباعة أو حفظ PDF'}</option>
    </select>
  );
}
