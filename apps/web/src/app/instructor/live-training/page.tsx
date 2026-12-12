'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Button, Field, inputClassName } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

type TaughtCourse = { id: string; slug: string; publishedVersion?: { titleAr: string }; draftVersion?: { titleAr: string } };
type Session = { id: string; courseId: string; titleAr: string; startsAt: string; endsAt: string; sessionType: string; manualMeetingUrl?: string };

export default function LiveTrainingPage() {
  const router = useRouter();
  const { isEn, formatDate, formatApiError } = useI18n();
  const [courses, setCourses] = useState<TaughtCourse[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([apiFetch<TaughtCourse[]>('/instructor/courses'), apiFetch<Session[]>('/lms/sessions')])
      .then(([rows, events]) => { if (active) { setCourses(rows); setSessions(events); } })
      .catch((err) => { if (active) setError(formatApiError(err?.code, err?.message)); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [formatApiError]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const instant = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'now';
    if (!String(data.titleAr).trim() || String(data.titleAr).trim().length < 3) {
      setError(isEn ? 'Enter a session name with at least three characters.' : 'اكتب اسم الجلسة من ثلاثة أحرف على الأقل.');
      return;
    }
    const now = Date.now();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const session = await apiFetch<Session>('/lms/instructor/live-sessions', {
        method: 'POST', body: JSON.stringify({
          ...data, startsAt: (instant ? new Date(now) : new Date(String(data.startsAt))).toISOString(),
          endsAt: (instant ? new Date(now + 60 * 60_000) : new Date(String(data.endsAt))).toISOString(),
        }),
      });
      setSessions((previous) => [...previous, session]);
      form.reset();
      setSaved(true);
      if (instant) router.push(`/live-training/${session.id}`);
    } catch (err: any) {
      setError(formatApiError(err?.code, err?.message) || (isEn ? 'Could not schedule the session.' : 'تعذرت جدولة الجلسة.'));
    } finally {
      setBusy(false);
    }
  }
  const owned = new Set(courses.map(({ id }) => id));
  const ownSessions = sessions.filter((item) => owned.has(item.courseId) && item.sessionType === 'ONLINE_LIVE');
  return (
    <PublicPageLayout isRolePortal>
      <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
        <h1 className="text-3xl font-extrabold text-bosla-ink">{isEn ? 'Live training' : 'التدريب المباشر'}</h1>
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}
        {saved && <AlertBanner tone="success">{isEn ? 'Session scheduled' : 'تمت جدولة الجلسة'}</AlertBanner>}
        {courses.length > 0 ? <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field id="live-course" label={isEn ? 'Course' : 'الكورس'} required><select id="live-course" name="courseId" required className={inputClassName}>{courses.map((course) => <option key={course.id} value={course.id}>{course.publishedVersion?.titleAr || course.draftVersion?.titleAr || course.slug}</option>)}</select></Field>
          <Field id="live-title" label={isEn ? 'Session name' : 'اسم الجلسة'} required><input id="live-title" name="titleAr" minLength={3} maxLength={200} required className={inputClassName} /></Field>
          <Field id="live-start" label={isEn ? 'Starts at' : 'موعد البداية'} required><input id="live-start" name="startsAt" type="datetime-local" required className={inputClassName} /></Field>
          <Field id="live-end" label={isEn ? 'Ends at' : 'موعد النهاية'} required><input id="live-end" name="endsAt" type="datetime-local" required className={inputClassName} /></Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" disabled={busy}>{isEn ? 'Schedule session' : 'جدولة الجلسة'}</Button>
            <Button type="submit" value="now" formNoValidate variant="secondary" disabled={busy}>
              {isEn ? 'Start a one-hour live session now' : 'ابدأ بث لمدة ساعة الآن'}
            </Button>
          </div>
        </form> : <p role="status">{busy ? (isEn ? 'Loading courses…' : 'جاري تحميل الكورسات…') : (isEn ? 'Create a course before scheduling training.' : 'أنشئ كورس أولًا قبل جدولة التدريب.')}</p>}
        <ul className="divide-y divide-[var(--bosla-border-subtle)]">
          {ownSessions.map((session) => <li key={session.id} className="flex flex-wrap justify-between gap-2 py-3"><strong>{session.titleAr}</strong><span>{formatDate(session.startsAt)}</span>
            {new Date(session.endsAt).getTime() > Date.now() && (
              <Link href={session.manualMeetingUrl || `/live-training/${session.id}`}
                className="font-bold text-[var(--bosla-accent)] hover:underline">
                {isEn ? 'Open room' : 'افتح غرفة البث'}
              </Link>
            )}
          </li>)}
        </ul>
      </main>
    </PublicPageLayout>
  );
}
