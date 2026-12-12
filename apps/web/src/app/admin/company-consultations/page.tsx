'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner } from '@/components/ui/primitives';

type Row = { id: string; companyName: string; fullName: string; email: string; phoneE164: string; notes: string; createdAt: string };
export default function CompanyConsultations() {
  const { isEn, formatDate, formatApiError } = useI18n();
  const title = isEn ? 'Company consultations' : 'طلبات استشارة الشركات';
  const [rows, setRows] = useState<Row[]>();
  const [failure, setFailure] = useState('');
  useEffect(() => {
    let active = true;
    apiFetch<Row[]>('/admin/company-consultations')
      .then(result => { if (active) setRows(result); })
      .catch(error => { if (active) setFailure(formatApiError(error?.code, error?.message) || (isEn ? 'Could not load requests.' : 'تعذر تحميل الطلبات.')); });
    return () => { active = false; };
  }, [formatApiError, isEn]);
  return <DashboardShell variant="admin" portalBadge="BOSLA" portalTitle={title} navItems={[]}>
    <div className="mx-auto max-w-5xl space-y-5 p-5">
      <Link href="/admin/crm" className="font-bold underline">{isEn ? 'Open CRM' : 'افتح إدارة العملاء'}</Link>
      {failure ? <AlertBanner tone="danger">{failure}</AlertBanner> : !rows ? <p role="status">{isEn ? 'Loading requests…' : 'جاري تحميل الطلبات…'}</p>
        : rows.length === 0 ? <p>{isEn ? 'No consultations yet.' : 'لا توجد طلبات استشارة حتى الآن.'}</p>
        : <ul className="divide-y divide-[var(--bosla-border-subtle)]">
          {rows.map(row => <li key={row.id} className="space-y-2 py-5">
            <div className="flex flex-wrap items-baseline justify-between gap-1"><h2 className="font-bold">{row.companyName}</h2><time dateTime={row.createdAt} className="text-sm text-bosla-muted">{formatDate(row.createdAt)}</time></div>
            <p className="flex flex-wrap gap-3 text-sm"><span>{row.fullName}</span><a className="underline" href={'mailto:' + row.email}>{row.email}</a><a className="underline" href={'tel:' + row.phoneE164}><bdi>{row.phoneE164}</bdi></a></p>
            <p className="whitespace-pre-wrap break-words text-sm">{row.notes}</p>
          </li>)}
        </ul>}
    </div>
  </DashboardShell>;
}
