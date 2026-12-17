'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { apiFetch } from '@/lib/api';

const stages = {
  NEW: ['تم الاستلام', 'Received'],
  CONTACTED: ['تم التواصل', 'Contacted'],
  QUALIFIED: ['مؤهل للتدريب', 'Qualified'],
  CLOSED: ['مغلق', 'Closed'],
};
type TrainingRequest = {
  id: string;
  companyName: string;
  teamSize: string | null;
  status: keyof typeof stages;
};

export function TrainingStatus({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const { isEn } = useI18n();
  const [result, setResult] = useState<{ owner: string; request: TrainingRequest | null | 'error' }>();
  const [attempt, retry] = useState(0);
  const owner = user?.id;
  useEffect(() => {
    if (!owner) return;
    let active = true;
    apiFetch<{ request: TrainingRequest | null }>('/catalog/business-requests/mine')
      .then(({ request }) => {
        if (active) setResult({ owner, request });
      })
      .catch(() => {
        if (active) setResult({ owner, request: 'error' });
      });
    return () => {
      active = false;
    };
  }, [owner, attempt]);
  if (isLoading || (owner && result?.owner !== owner))
    return <p role="status">{isEn ? 'Checking training requests…' : 'جارٍ مراجعة طلبات التدريب…'}</p>;
  if (!owner || !result?.request) return <>{children}</>;
  const { request } = result;
  if (request === 'error')
    return (
      <p role="alert">
        {isEn ? 'Unable to check your request.' : 'تعذر تحميل حالة الطلب.'}{' '}
        <button
          type="button"
          className="underline"
          onClick={() => {
            setResult(undefined);
            retry((n) => n + 1);
          }}
        >
          {isEn ? 'Retry' : 'إعادة المحاولة'}
        </button>
      </p>
    );
  return (
    <section className="space-y-3 break-words">
      <h2 className="text-xl font-bold">
        {isEn ? 'Team training' : 'تدريب فريق'} · <bdi>{request.companyName}</bdi>
      </h2>
      <p>
        {isEn ? 'Request status' : 'حالة الطلب'} —{' '}
        <strong>{stages[request.status]?.[isEn ? 1 : 0] ?? request.status}</strong>
        {request.teamSize && (
          <>
            {' '}
            · {isEn ? 'Team size' : 'عدد الأفراد'} {request.teamSize}
          </>
        )}
      </p>
      <p className="text-sm text-bosla-muted">
        {isEn ? 'Reference' : 'رقم الطلب'} <bdi>{request.id}</bdi>
      </p>
      <Link className="inline-block py-2 font-bold underline underline-offset-4" href="/contact">
        {isEn ? 'Contact us to amend your request' : 'تواصل معنا لتعديل الطلب'}
      </Link>
    </section>
  );
}

export function CompanyHub({ unlinked = false }: { unlinked?: boolean }) {
  const { user } = useAuth();
  const { isEn } = useI18n();
  function option(href: string, label: string, detail: string) {
    return (
      <Link href={href} className="group flex items-center justify-between gap-5 py-6">
        <div>
          <h2 className="text-xl font-bold group-hover:underline underline-offset-4">{label}</h2>
          <p className="mt-2 text-sm leading-7 text-bosla-muted">{detail}</p>
        </div>
        <ArrowLeft aria-hidden className="size-5 shrink-0 ltr:rotate-180" />
      </Link>
    );
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 text-bosla-ink md:py-20">
      <h1 className="text-3xl font-extrabold sm:text-4xl">
        {isEn ? 'Training and consulting for companies' : 'التدريب والاستشارات للشركات'}
      </h1>
      {unlinked && (
        <p className="mt-4 text-bosla-muted">
          {isEn ? 'This account does not manage a company yet.' : 'حسابك غير مرتبط بإدارة شركة حاليًا.'}
        </p>
      )}
      <div className="mt-9 divide-y divide-bosla-line border-y border-bosla-line">
        <div className="py-1 [&>section]:py-5 [&>p]:py-5">
          <TrainingStatus>
            {option(
              user ? '/business-training/company' : '/register?next=%2Fbusiness-training%2Fcompany',
              isEn ? 'Register a company for team training' : 'تسجيل شركة لتدريب الفريق',
              isEn
                ? 'Register the company contact and tell us about your team’s training needs.'
                : 'سجّل بيانات مسؤول التواصل والشركة وحدّد عدد أفراد الفريق واحتياجات التدريب.',
            )}
          </TrainingStatus>
        </div>
        {option(
          '/business-training/consultation',
          isEn ? 'Request a consultation' : 'طلب استشارة للشركة',
          isEn
            ? 'Talk to our team without creating an account.'
            : 'اشرح لنا احتياج شركتك وسنتواصل معك. لا يلزم إنشاء حساب.',
        )}
      </div>
      <p className="mt-7 leading-8">
        {unlinked
          ? isEn
            ? 'Already registered?'
            : 'شركتك مسجلة بالفعل؟'
          : isEn
            ? 'Already managing a company?'
            : 'مسؤول عن شركة مفعّلة؟'}{' '}
        <Link
          className="font-bold underline underline-offset-4"
          href={unlinked ? '/contact' : user ? '/org' : '/login?next=%2Forg'}
        >
          {unlinked
            ? isEn
              ? 'Contact support to link your account'
              : 'تواصل معنا لربط حسابك'
            : isEn
              ? 'Open company dashboard'
              : 'دخول لوحة الشركة'}
        </Link>
      </p>
    </main>
  );
}
