'use client';
import { TextInput } from '@/components/ui/FormControls';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Button, Field, inputClassName } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

import { TrainingStatus } from './CompanyHub';

function RequestGate({ team, children }: { team: boolean; children: React.ReactNode }) {
  return team ? <TrainingStatus>{children}</TrainingStatus> : <>{children}</>;
}

export function CompanyIntake({ mode }: { mode: 'consultation' | 'team' }) {
  const team = mode === 'team';
  const { user, isLoading } = useAuth();
  const { isEn, formatApiError } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [reference, setReference] = useState('');
  const pending = useRef(false);
  const confirmation = useRef<HTMLDivElement>(null);

  const send = useCallback(
    async (data: Record<string, unknown>) => {
      if (pending.current) return;
      pending.current = true;
      setBusy(true);
      setFailure('');
      try {
        const res = await apiFetch<{ id: string }>(
          team ? '/catalog/business-requests' : '/catalog/company-consultations',
          {
            method: 'POST',
            skipCsrf: !team,
            body: JSON.stringify({ ...data, service: team ? 'TEAM_TRAINING' : 'CONSULTATION' }),
          },
        );
        setReference(res.id);
      } catch (err: any) {
        setFailure(
          formatApiError(err?.code, err?.message) ||
            (isEn ? 'Could not submit the request.' : 'تعذر إرسال الطلب.'),
        );
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [formatApiError, isEn, team],
  );

  useEffect(() => {
    if (reference) confirmation.current?.focus();
  }, [reference]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(
      Array.from(new FormData(event.currentTarget), ([key, value]) => [key, String(value)]),
    );
    if (team && !user) return;
    if (Object.values(data).some((value) => !value.trim())) {
      setFailure(isEn ? 'Complete all required fields.' : 'أكمل كل الحقول المطلوبة.');
      return;
    }
    void send(data);
  }

  return (
    <PublicPageLayout>
      <main className="mx-auto max-w-2xl space-y-6 px-5 py-12">
        <Link href="/business-training" className="text-sm font-bold underline">
          {isEn ? 'Business training' : 'تدريب الشركات'}
        </Link>
        <h1 className="text-3xl font-extrabold">
          {team
            ? isEn
              ? 'Register your company'
              : 'تسجيل حساب شركة'
            : isEn
              ? 'Request a consultation'
              : 'طلب استشارة للشركة'}
        </h1>
        {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
        {reference ? (
          <div ref={confirmation} tabIndex={-1}>
            <AlertBanner tone="success">
              {isEn ? 'Request received. Reference:' : 'تم استلام الطلب. رقم الطلب'} <bdi>{reference}</bdi>
            </AlertBanner>
          </div>
        ) : (
          <RequestGate team={team}>
            {team && !user ? (
              <div className="space-y-6">
                <p className="leading-8">
                  {isEn
                    ? 'First, sign in as the company contact. Then add company details and submit the training request for review.'
                    : 'ابدأ بحساب مسؤول التواصل. بعدها هتضيف بيانات الشركة وتبعت طلب التدريب للمراجعة.'}
                </p>
                <div className="flex flex-wrap items-center gap-6">
                  <Link
                    href="/register?next=%2Fbusiness-training%2Fcompany"
                    className="rounded-lg bg-bosla-primary px-6 py-3 font-bold text-bosla-ctaInk hover:bg-bosla-primaryHover"
                  >
                    {isEn ? 'Create company login' : 'إنشاء حساب الشركة'}
                  </Link>
                  <Link
                    href="/login?next=%2Fbusiness-training%2Fcompany"
                    className="font-bold underline underline-offset-4"
                  >
                    {isEn ? 'Sign in with an existing account' : 'الدخول بحساب موجود'}
                  </Link>
                </div>
              </div>
            ) : (
              <form method="post" onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
                {team && (
                  <p className="sm:col-span-2 text-bosla-muted">
                    {isEn
                      ? 'Our team will review your request before activating the company dashboard.'
                      : 'هنراجع طلبك ونتواصل معاك قبل تفعيل لوحة الشركة.'}
                  </p>
                )}
                <Field id="company" label={isEn ? 'Company name' : 'اسم الشركة'} required>
                  <TextInput id="company" name="companyName" minLength={2} maxLength={150} required />
                </Field>
                <Field id="representative" label={isEn ? 'Contact name' : 'اسم مسؤول التواصل'} required>
                  <TextInput
                    id="representative"
                    name="fullName"
                    defaultValue={user?.fullName ?? ''}
                    minLength={2}
                    maxLength={150}
                    required
                  />
                </Field>
                <Field id="company-email" label={isEn ? 'Work email' : 'بريد العمل'} required>
                  <TextInput
                    id="company-email"
                    name="email"
                    defaultValue={user?.email ?? ''}
                    type="email"
                    maxLength={150}
                    required
                  />
                </Field>
                <Field id="company-phone" label={isEn ? 'Contact phone' : 'رقم التواصل'} required>
                  <TextInput
                    id="company-phone"
                    name="phoneNumber"
                    defaultValue={user?.phoneE164 ?? ''}
                    type="tel"
                    dir="ltr"
                    minLength={8}
                    maxLength={25}
                    required
                  />
                </Field>
                {team && (
                  <Field id="company-team-size" label={isEn ? 'Team size' : 'عدد أفراد الفريق'} required>
                    <TextInput
                      id="company-team-size"
                      name="teamSize"
                      type="number"
                      min={1}
                      max={100000}
                      required
                    />
                  </Field>
                )}
                <div className="sm:col-span-2">
                  <Field id="company-needs" label={isEn ? 'What do you need?' : 'إيه احتياج شركتك؟'} required>
                    <textarea
                      id="company-needs"
                      name="notes"
                      maxLength={1000}
                      rows={4}
                      required
                      className={inputClassName}
                    />
                  </Field>
                </div>
                <Button type="submit" disabled={busy || isLoading}>
                  {busy
                    ? isEn
                      ? 'Sending…'
                      : 'جاري الإرسال…'
                    : team
                      ? isEn
                        ? 'Submit team training request'
                        : 'إرسال طلب تدريب الفريق'
                      : isEn
                        ? 'Send request'
                        : 'أرسل الطلب'}
                </Button>
              </form>
            )}
          </RequestGate>
        )}
      </main>
    </PublicPageLayout>
  );
}
