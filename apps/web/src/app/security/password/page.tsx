'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { Button } from '@/components/ui/primitives';

export default function PasswordPage() {
  const { user, isLoading, refreshSession } = useAuth();
  const { locale, isEn } = useI18n();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const home = getDefaultDashboardForUser(user, locale);
  const title = isEn ? 'Change password' : 'تغيير كلمة المرور';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (data.newPassword !== data.confirmPassword) {
      setError(isEn ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify(data) });
      form.reset();
      setDone(true);
      await refreshSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? 'Please try again' : 'حاول مرة أخرى');
    } finally {
      setBusy(false);
    }
  }
  return <PublicPageLayout>
    <section className="mx-auto my-10 w-full max-w-md space-y-5 rounded-2xl border border-bosla-line bg-bosla-surface p-6 text-bosla-ink">
      <h1 className="text-xl font-bold">{title}</h1>
      {done ? <p role="status">{isEn ? 'Password changed. Sign in again.' : 'تم تغيير كلمة المرور وإنهاء الجلسات. سجّل الدخول من جديد.'}</p> : null}
      {done || !user ? (!isLoading && <Button asChild><a href={done ? '/login' : '/login?next=/security/password'}>{isEn ? 'Sign in' : 'تسجيل الدخول'}</a></Button>) :
      <form onSubmit={submit} className="space-y-5">
        <p className="text-sm text-bosla-muted">{isEn ? 'Use at least 8 characters including a letter and a number. All devices will be signed out.' : 'استخدم ٨ أحرف على الأقل تشمل حروفًا وأرقامًا. بعد الحفظ هتخرج من كل الأجهزة.'}</p>
        {([
          ['currentPassword', isEn ? 'Current password' : 'كلمة المرور الحالية'],
          ['newPassword', isEn ? 'New password' : 'كلمة المرور الجديدة'],
          ['confirmPassword', isEn ? 'Confirm new password' : 'تأكيد كلمة المرور الجديدة'],
        ] as const).map(([name, label]) => <label key={name} className="block text-sm font-semibold">{label}
          <input required type="password" name={name} minLength={name === 'currentPassword' ? 1 : 8} maxLength={128}
            autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
            className="mt-2 block w-full rounded-xl border border-bosla-borderActive bg-transparent p-3 text-bosla-ink focus:outline-bosla-tealText" />
        </label>)}
        {error && <p role="alert" className="text-sm text-bosla-danger">{error}</p>}
        <Button type="submit" loading={busy} className="w-full">{title}</Button>
        <div className="flex flex-wrap justify-between gap-3 text-sm text-bosla-tealText">
          <Link href="/recovery">{isEn ? 'Forgot password?' : 'نسيت كلمة المرور؟'}</Link>
          <Link href={home.href}>{home.label}</Link>
        </div>
      </form>}
    </section>
  </PublicPageLayout>;
}
