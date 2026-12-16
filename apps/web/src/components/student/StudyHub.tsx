'use client';
import React, { useEffect, useState } from 'react';
import { Glossary } from '../learning/FieldGuide';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { normalizeSearch } from '@/lib/learning-navigation';

type Title = { titleAr: string; titleEn?: string | null };
type EventItem = Title & { courseSlug: string; startsAt?: string; dueAt?: string; submission?: unknown };
type Schedule = { sessions: EventItem[]; assignments: EventItem[] };
type Lesson = Title & {
  id: string;
  attachments: { id: string; titleAr: string }[];
  notes: { id: string; text: string; at: number }[];
};
type Study = {
  sessions: { startedAt: string; activeWatchSeconds: number }[];
  courses: (Title & { slug: string; lessons: Lesson[] })[];
};
const dateKey = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
function tasks(schedule?: Schedule) {
  return [
    ...(schedule?.sessions || []),
    ...(schedule?.assignments || []).filter((a) => !a.submission && a.dueAt),
  ]
    .map((item) => ({ ...item, when: new Date(item.startsAt || item.dueAt || '') }))
    .filter((item) => Number.isFinite(+item.when))
    .sort((a, b) => +a.when - +b.when);
}
function Events({ events }: { events: ReturnType<typeof tasks> }) {
  const { isEn } = useI18n();
  return (
    <ul className="divide-y divide-bosla-line">
      {events.map((e, i) => (
        <li key={i}>
          <Link
            className="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline"
            href={'/learn/' + e.courseSlug}
          >
            <span>
              {e.startsAt ? (isEn ? 'Class' : 'محاضرة') : isEn ? 'Due' : 'تسليم'} · {e.titleAr}
            </span>
            <time className="whitespace-nowrap text-bosla-tealText">
              {e.when.toLocaleTimeString(isEn ? 'en' : 'ar-EG', { hour: '2-digit', minute: '2-digit' })}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
export function Today({ schedule }: { schedule?: Schedule }) {
  const { isEn } = useI18n();
  const rows = tasks(schedule).filter((e) => dateKey(e.when) === dateKey(new Date()));
  return rows.length ? (
    <section className="rounded-xl border border-bosla-line p-5 text-sm">
      <h2 className="font-bold">{isEn ? 'Today' : 'مطلوب منك النهارده'}</h2>
      <Events events={rows} />
    </section>
  ) : null;
}

export function StudyHub({ schedule, completed }: { schedule?: Schedule; completed: string[] }) {
  const { isEn } = useI18n();
  const [data, setData] = useState<Study>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [selected, setDate] = useState(new Date());
  const [minutes, setMinutes] = useState(30);
  useEffect(() => {
    let live = true;
    setError(false);
    apiFetch<Study>('/learning/study-library')
      .then((d) => {
        if (live) setData(d);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [retry]);
  const y = selected.getFullYear(),
    m = selected.getMonth();
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => new Date(y, m, i + 1));
  const events = tasks(schedule);
  const lang = isEn ? 'en' : 'ar-EG';
  const dates = completed.map((v) => new Date(v));
  const count = dates.filter((d) => d.getMonth() === m && d.getFullYear() === y).length;
  const activity = new Map<number, number>();
  for (const session of data?.sessions || []) {
    const day = dateKey(new Date(session.startedAt));
    activity.set(day, (activity.get(day) || 0) + session.activeWatchSeconds);
  }
  const watch = days.reduce((total, d) => total + (activity.get(dateKey(d)) || 0), 0);
  const chosen = events.filter((e) => dateKey(e.when) === dateKey(selected));
  const title = (r: Title) => (isEn && r.titleEn) || r.titleAr;
  const search = normalizeSearch(query);
  const rows = data?.courses
    .flatMap((course) => course.lessons.map((lesson) => ({ course, lesson })))
    .filter(({ course, lesson }) =>
      normalizeSearch(
        [
          title(course),
          title(lesson),
          ...lesson.notes.map((n) => n.text),
          ...lesson.attachments.map((a) => a.titleAr),
        ].join(' '),
      ).includes(search),
    );
  const input = 'min-h-11 rounded-lg border border-bosla-line bg-bosla-surface px-3';
  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <section className="space-y-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <button className={input} onClick={() => setDate(new Date(y, m - 1, 1))}>
            {isEn ? 'Previous' : 'السابق'}
          </button>
          <strong>{selected.toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</strong>
          <button className={input} onClick={() => setDate(new Date(y, m + 1, 1))}>
            {isEn ? 'Next' : 'التالي'}
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="text-center text-xs text-bosla-muted">
              {new Date(2026, 1, 1 + i).toLocaleDateString(lang, { weekday: 'narrow' })}
            </span>
          ))}
          {days.map((d) => {
            const seconds = activity.get(dateKey(d)) || 0;
            const due = events.some((e) => dateKey(e.when) === dateKey(d));
            const label =
              d.toLocaleDateString(lang) +
              ' · ' +
              Math.round(seconds / 60) +
              (isEn ? ' min' : ' دقيقة') +
              (due ? (isEn ? ' · Scheduled' : ' · موعد') : '');
            return (
              <button
                type="button"
                key={+d}
                title={label}
                aria-label={label}
                aria-pressed={dateKey(d) === dateKey(selected)}
                style={{ gridColumnStart: d.getDate() === 1 ? d.getDay() + 1 : undefined }}
                className={
                  'min-h-10 rounded-md tabular-nums aria-pressed:ring-2 aria-pressed:ring-bosla-tealText ' +
                  (seconds >= 1800
                    ? 'bg-bosla-primary text-bosla-ctaInk'
                    : seconds
                      ? 'bg-bosla-primary/20'
                      : 'bg-bosla-surface')
                }
                onClick={() => setDate(d)}
              >
                {d.getDate()}
                {due ? ' •' : ''}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-bosla-muted">
          {isEn
            ? 'Color shows watch time over the last year. A dot marks an event.'
            : 'درجة اللون بتوضح وقت المشاهدة خلال آخر سنة. النقطة معناها إن فيه موعد.'}
        </p>
        <p>
          {selected.toLocaleDateString(lang)} · {Math.round((activity.get(dateKey(selected)) || 0) / 60)}{' '}
          {isEn ? 'min' : 'دقيقة'}
        </p>
        <Events events={chosen} />
        <h3 className="font-bold">{isEn ? 'Monthly report' : 'تقرير الشهر'}</h3>
        <p>
          {count} {isEn ? 'lessons completed' : 'دروس مكتملة'} · {(watch / 3600).toFixed(1)}{' '}
          {isEn ? 'watch hours' : 'ساعة مشاهدة'}
        </p>
        {count > 0 && (
          <strong className="text-bosla-tealText">
            {count >= 10
              ? isEn
                ? 'Milestone · 10 lessons'
                : 'إنجاز · ١٠ دروس في شهر'
              : isEn
                ? 'First completed lesson'
                : 'إنجاز · أول درس في الشهر'}
          </strong>
        )}
        <Glossary />
        <label className="block">
          {isEn ? 'Minutes per study day' : 'وقت المذاكرة اليومي بالدقائق'}{' '}
          <select className={input} value={minutes} onChange={(e) => setMinutes(+e.target.value)}>
            {[15, 30, 45, 60, 90].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <p>
          {isEn ? 'Five-day plan' : 'خطة خمسة أيام'} · {minutes * 4} {isEn ? 'min learning' : 'دقيقة تعلّم'} +{' '}
          {minutes} {isEn ? 'min review' : 'دقيقة مراجعة'}
        </p>
      </section>
      <section className="min-w-0 space-y-4">
        <h2 className="text-xl font-bold">
          {isEn ? 'Synced notes and files' : 'ملاحظاتي المتزامنة وملفاتي'}
        </h2>
        <input
          type="search"
          className={input + ' w-full'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={isEn ? 'Course, lesson, note or file' : 'كورس أو درس أو ملاحظة أو ملف'}
        />
        {error ? (
          <button className={input} onClick={() => setRetry((n) => n + 1)}>
            {isEn ? 'Retry' : 'إعادة المحاولة'}
          </button>
        ) : !data ? (
          <p role="status">{isEn ? 'Loading…' : 'جاري التحميل…'}</p>
        ) : !rows?.length ? (
          <p>{isEn ? 'No matching notes or files.' : 'مفيش ملاحظات أو ملفات مطابقة في كورساتك المتاحة.'}</p>
        ) : null}
        {rows?.map(({ course, lesson }) => (
          <details key={lesson.id} className="border-b border-bosla-line pb-3">
            <summary className="cursor-pointer py-2 font-semibold">
              {title(course)} · {title(lesson)}
            </summary>
            {lesson.notes.map((note) => (
              <Link
                className="block break-words py-2 text-sm hover:underline"
                key={note.id}
                href={'/learn/' + course.slug + '?lesson=' + lesson.id + '&t=' + note.at}
              >
                <bdi dir="ltr" className="me-3 font-bold text-bosla-tealText">
                  {Math.floor(note.at / 60)}:{String(note.at % 60).padStart(2, '0')}
                </bdi>
                {note.text || (isEn ? 'Bookmark' : 'علامة مرجعية')}
              </Link>
            ))}
            {lesson.attachments.map((file) => (
              <a
                className="block py-2 text-sm underline"
                key={file.id}
                href={'/api/v1/learning/attachments/' + file.id + '/download'}
              >
                {file.titleAr}
              </a>
            ))}
          </details>
        ))}
      </section>
    </div>
  );
}
