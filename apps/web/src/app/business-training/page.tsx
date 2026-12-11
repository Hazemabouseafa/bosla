'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Button, Field, inputClassName } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

export default function BusinessTrainingPage() {
  const { user, isLoading } = useAuth();
  const { isEn, formatApiError } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ id: string }>('/catalog/business-requests', { method: 'POST', body: JSON.stringify(data) });
      setRequestId(result.id);
    } catch (err: any) {
      setError(formatApiError(err?.code, err?.message) || (isEn ? 'Could not send your request.' : 'تعذر إرسال الطلب.'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PublicPageLayout>
      <main className="mx-auto max-w-3xl space-y-6 px-5 py-14">
        <h1 className="text-3xl font-extrabold text-bosla-ink">{isEn ? 'Training and consulting for companies' : 'التدريب والاستشارات للشركات'}</h1>
        <p className="text-bosla-muted">{isEn ? 'Tell us whether you need a consultation or training for your team.' : 'قدّم طلب استشارة أو تدريب لفريق شركتك وسيتابع معك فريق بوصلة.'}</p>
        {isLoading ? <p role="status">{isEn ? 'Loading…' : 'جاري التحميل…'}</p> : !user ? (
          <div className="flex flex-wrap gap-4">
            <Link href="/login?next=%2Fbusiness-training" className="font-bold underline">{isEn ? 'Sign in' : 'سجّل الدخول'}</Link>
            <Link href="/register?next=%2Fbusiness-training" className="font-bold underline">{isEn ? 'Create an account' : 'أنشئ حسابًا'}</Link>
          </div>
        ) : requestId ? (
          <AlertBanner tone="success" title={isEn ? 'Request received' : 'تم استلام الطلب'}>{isEn ? 'Reference' : 'رقم الطلب'} <bdi>{requestId}</bdi></AlertBanner>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {error && <AlertBanner tone="danger">{error}</AlertBanner>}
            <Field id="business-company" label={isEn ? 'Company name' : 'اسم الشركة'} required><input name="companyName" id="business-company" required maxLength={150} minLength={2} className={inputClassName} /></Field>
            <Field id="business-phone" label={isEn ? 'Contact phone' : 'رقم التواصل'} required><input name="phoneNumber" id="business-phone" type="tel" dir="ltr" required minLength={8} maxLength={25} defaultValue={user.phoneE164 || ''} className={inputClassName} /></Field>
            <Field id="business-service" label={isEn ? 'Service' : 'الخدمة'} required><select id="business-service" name="service" required className={inputClassName}><option value="CONSULTATION">{isEn ? 'Consultation' : 'استشارة'}</option><option value="TEAM_TRAINING">{isEn ? 'Team training' : 'تأهيل وتدريب الفريق'}</option></select></Field>
            <Field id="business-notes" label={isEn ? 'What does your team need?' : 'إيه احتياج فريقك؟'}><textarea id="business-notes" name="notes" maxLength={1000} rows={4} className={inputClassName} /></Field>
            <Button type="submit" disabled={busy}>{busy ? (isEn ? 'Sending…' : 'جاري الإرسال…') : (isEn ? 'Send request' : 'إرسال الطلب')}</Button>
          </form>
        )}
      </main>
    </PublicPageLayout>
  );
}
