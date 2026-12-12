'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Button, Field, inputClassName } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

const draftKey = 'bosla-company-training-draft';

export function CompanyIntake({ mode }: { mode: 'consultation' | 'team' }) {
  const team = mode === 'team';
  const { user, isLoading } = useAuth();
  const { isEn, formatApiError } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [reference, setReference] = useState('');
  const [authStep, setAuthStep] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>();
  const pending = useRef(false);
  const confirmation = useRef<HTMLDivElement>(null);

  const send = useCallback(async (data: Record<string, unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure('');
    try {
      const res = await apiFetch<{ id: string }>(team ? '/catalog/business-requests' : '/catalog/company-consultations', {
        method: 'POST', skipCsrf: !team, body: JSON.stringify({ ...data, service: team ? 'TEAM_TRAINING' : 'CONSULTATION' }),
      });
      setReference(res.id);
      if (team) sessionStorage.removeItem(draftKey);
    } catch (err: any) {
      setFailure(formatApiError(err?.code, err?.message) || (isEn ? 'Could not submit the request.' : 'تعذر إرسال الطلب.'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [formatApiError, isEn, team]);

  useEffect(() => {
    if (!team) return;
    try {
      const value = sessionStorage.getItem(draftKey);
      if (value) setDraft(JSON.parse(value));
    } catch { /* An invalid local draft can be entered again. */ }
  }, [team]);

  useEffect(() => {
    if (team && user && draft && !isLoading && !reference && !failure) void send(draft);
  }, [draft, failure, isLoading, reference, send, team, user]);

  useEffect(() => {
    if (reference) confirmation.current?.focus();
  }, [reference]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(Array.from(new FormData(event.currentTarget), ([key, value]) => [key, String(value)]));
    if (team && !user) {
      try { sessionStorage.setItem(draftKey, JSON.stringify(data)); }
      catch { setFailure(isEn ? 'Enable browser storage to continue.' : 'فعّل تخزين المتصفح علشان تكمل التسجيل.'); return; }
      setDraft(data);
      setAuthStep(true);
      return;
    }
    void send(data);
  }

  return <PublicPageLayout><main className="mx-auto max-w-2xl space-y-6 px-5 py-12">
    <Link href="/business-training" className="text-sm font-bold underline">{isEn ? 'Business training' : 'تدريب الشركات'}</Link>
    <h1 className="text-3xl font-extrabold">{team ? (isEn ? 'Register your company' : 'تسجيل حساب شركة') : (isEn ? 'Request a consultation' : 'طلب استشارة للشركة')}</h1>
    {failure && <AlertBanner tone="danger">{failure}</AlertBanner>}
    {reference ? <div ref={confirmation} tabIndex={-1}><AlertBanner tone="success">{isEn ? 'Request received. Reference:' : 'تم استلام الطلب. رقم الطلب'} <bdi>{reference}</bdi></AlertBanner></div>
    : team && authStep && !user ? <div className="space-y-4">
      <p>{isEn ? 'Create your company login or sign in to send the team training request.' : 'أنشئ حساب الشركة أو سجّل الدخول لإرسال الطلب للإدارة.'}</p>
      <div className="flex flex-wrap gap-5">
        <Link href="/register?next=%2Fbusiness-training%2Fcompany" className="font-bold underline">{isEn ? 'Create company login' : 'إنشاء حساب الشركة'}</Link>
        <Link href="/login?next=%2Fbusiness-training%2Fcompany" className="font-bold underline">{isEn ? 'Sign in' : 'تسجيل الدخول'}</Link>
        <button type="button" onClick={() => setAuthStep(false)} className="underline">{isEn ? 'Edit details' : 'تعديل البيانات'}</button>
      </div>
    </div> : <form method="post" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field id="company" label={isEn ? 'Company name' : 'اسم الشركة'} required><input id="company" name="companyName" defaultValue={draft?.companyName} minLength={2} maxLength={150} required className={inputClassName} /></Field>
      <Field id="representative" label={isEn ? 'Contact name' : 'اسم مسؤول التواصل'} required><input id="representative" name="fullName" defaultValue={draft?.fullName ?? user?.fullName ?? ''} minLength={2} maxLength={150} required className={inputClassName} /></Field>
      <Field id="company-email" label={isEn ? 'Work email' : 'بريد العمل'} required><input id="company-email" name="email" defaultValue={draft?.email} type="email" maxLength={150} required className={inputClassName} /></Field>
      <Field id="company-phone" label={isEn ? 'Contact phone' : 'رقم التواصل'} required><input id="company-phone" name="phoneNumber" defaultValue={draft?.phoneNumber} type="tel" dir="ltr" minLength={8} maxLength={25} required className={inputClassName} /></Field>
      {team && <Field id="company-team-size" label={isEn ? 'Team size' : 'عدد أفراد الفريق'} required><input id="company-team-size" name="teamSize" defaultValue={draft?.teamSize} type="number" min={1} max={100000} required className={inputClassName} /></Field>}
      <div className="sm:col-span-2"><Field id="company-needs" label={isEn ? 'What do you need?' : 'إيه احتياج شركتك؟'} required>
        <textarea id="company-needs" name="notes" defaultValue={draft?.notes} maxLength={1000} rows={4} required className={inputClassName} />
      </Field></div>
      <Button type="submit" disabled={busy || isLoading}>{busy ? (isEn ? 'Sending…' : 'جاري الإرسال…') : team && !user ? (isEn ? 'Continue to company signup' : 'كمّل تسجيل حساب الشركة') : (isEn ? 'Send request' : 'أرسل الطلب')}</Button>
    </form>}
  </main></PublicPageLayout>;
}
