'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner, Button, EmptyNotice } from '@/components/ui/primitives';

type Row = { id: string; companyName: string; fullName: string; email: string; phoneE164: string; notes: string; createdAt: string };
export default function CompanyConsultations() {
  const { isEn, formatDate, formatApiError } = useI18n();
  const title = isEn ? 'Company consultations' : 'طلبات استشارة الشركات';
  const [rows, setRows] = useState<Row[]>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    apiFetch<Row[]>('/admin/company-consultations')
      .then((result) => {
        if (!active) return;
        setRows(result);
        setFailure("");
      })
      .catch(error => { if (active) setFailure(formatApiError(error?.code, error?.message) || (isEn ? 'Could not load requests.' : 'تعذر تحميل الطلبات.')); });
    return () => { active = false; };
  }, [attempt, formatApiError, isEn]);
  return <DashboardShell variant="admin" portalBadge="BOSLA" portalTitle={title} navItems={[]}>
    <div className="mx-auto max-w-5xl space-y-5 p-5">
      <nav aria-label={isEn ? 'Related administration pages' : 'صفحات الإدارة المرتبطة'} className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
        <Link href="/admin" className="underline underline-offset-4">
          {isEn ? 'Admin dashboard' : 'لوحة الإدارة'}
        </Link>
        <Link href="/admin/crm" className="underline underline-offset-4">
          {isEn ? 'Open CRM' : 'افتح إدارة العملاء'}
        </Link>
      </nav>
      {failure ? (
        <AlertBanner tone="danger">
          <p>{failure}</p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => {
            setFailure('');
            setAttempt((previous) => previous + 1);
          }}>
            {isEn ? 'Try again' : 'إعادة المحاولة'}
          </Button>
        </AlertBanner>
      ) : !rows ? <p role="status">{isEn ? 'Loading requests…' : 'جاري تحميل الطلبات…'}</p>
        : rows.length === 0 ? <EmptyNotice>{isEn ? 'No consultations yet.' : 'لا توجد طلبات استشارة حتى الآن.'}</EmptyNotice>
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
