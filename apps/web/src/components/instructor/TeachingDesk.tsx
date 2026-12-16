'use client';
import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { Button, Card, inputClassName } from '@/components/ui/primitives';
import { toast } from 'sonner';

type Report = {
  inactive: { name: string; last: string; course: string }[];
  sessions: { id: string; titleAr: string; startsAt: string; endsAt: string }[];
  months: { month: string; EGP: number; USD: number }[];
};
export function TeachingDesk() {
  const { isEn } = useI18n();
  const [data, setData] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState('');
  const lang = isEn ? 'en' : 'ar-EG';
  const monthKey = (value: string) => {
    const d = new Date(value);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  };
  const load = async () => {
    setFailed(false);
    try {
      setData(await apiFetch<Report>('/instructor/teaching-report'));
    } catch {
      setFailed(true);
    }
  };
  return (
    <details
      className="border-y border-bosla-line text-sm"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary className="cursor-pointer py-4 font-bold">
        {isEn ? 'Schedule, learner follow-up and shares' : 'جدول المحاضرات ومتابعة المتدربين والأرباح'}
      </summary>
      {failed ? (
        <Button onClick={() => void load()}>{isEn ? 'Retry' : 'إعادة المحاولة'}</Button>
      ) : !data ? (
        <p role="status">…</p>
      ) : (
        <div className="grid gap-6 pb-5 md:grid-cols-2">
          <section className="space-y-3">
            <h3 className="font-bold">{isEn ? 'Upcoming sessions' : 'المحاضرات القادمة'}</h3>
            {data.sessions.length === 0 ? (
              <p>{isEn ? 'No scheduled sessions' : 'مفيش محاضرات مجدولة حاليًا'}</p>
            ) : (
              <>
                <select
                  aria-label={isEn ? 'Month' : 'الشهر'}
                  className={inputClassName}
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  <option value="">{isEn ? 'All months' : 'كل الشهور'}</option>
                  {Array.from(new Set(data.sessions.map((s) => monthKey(s.startsAt)))).map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                {data.sessions
                  .filter((s) => !month || monthKey(s.startsAt) === month)
                  .map((s) => (
                    <p key={s.id}>
                      {s.titleAr} · {new Date(s.startsAt).toLocaleString(lang)}
                    </p>
                  ))}
              </>
            )}
            <details>
              <summary className="cursor-pointer py-3 font-semibold">
                {isEn ? 'Unfinished · inactive for 14 days' : 'لم يكملوا الكورس وغايبين من ١٤ يوم'} (
                {data.inactive.length})
              </summary>
              <ul className="max-h-72 divide-y divide-bosla-line overflow-auto">
                {data.inactive.map((r, i) => (
                  <li className="py-3" key={i}>
                    {r.name} · {r.course} · {new Date(r.last).toLocaleDateString(lang)}
                  </li>
                ))}
              </ul>
            </details>
          </section>
          <section className="space-y-3">
            <h3 className="font-bold">
              {isEn ? 'Monthly shares before refunds · UTC' : 'الحصص الشهرية قبل المرتجعات · UTC'}
            </h3>
            {(['EGP', 'USD'] as const).map((currency) => {
              const max = Math.max(...data.months.map((m) => m[currency]));
              return (
                max > 0 && (
                  <div key={currency}>
                    {data.months.map((m) => (
                      <div
                        dir="ltr"
                        className="flex items-center gap-2 py-1 text-xs tabular-nums"
                        key={m.month}
                      >
                        <span>{m.month}</span>
                        <meter min={0} max={max} value={m[currency]} className="h-4 min-w-0 flex-1" />
                        <span>
                          {(m[currency] / 100).toFixed(2)} {currency}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              );
            })}
            {data.months.every((m) => !m.EGP && !m.USD) && (
              <p>{isEn ? 'No shares recorded in six months' : 'لا توجد حصص مسجلة آخر ٦ شهور'}</p>
            )}
          </section>
        </div>
      )}
    </details>
  );
}

export function IntroClip({ id }: { id?: string | null }) {
  const { isEn } = useI18n();
  const [play, setPlay] = useState(false);
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;
  const title = isEn ? 'Meet your instructor' : 'اتعرف على المدرب بالفيديو';
  return play ? (
    <iframe
      className="aspect-video w-full rounded-xl"
      title={title}
      allowFullScreen
      src={'https://www.youtube-nocookie.com/embed/' + id}
    />
  ) : (
    <button
      type="button"
      className="min-h-11 text-sm font-semibold text-bosla-tealText underline"
      onClick={() => setPlay(true)}
    >
      {title} · YouTube
    </button>
  );
}
export function IntroEditor() {
  const { isEn } = useI18n();
  const [id, setId] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = () =>
    apiFetch<{ publicIntroId: string | null }>('/instructor/public-intro')
      .then((d) => setId(d.publicIntroId))
      .catch(() => setFailed(true));
  useEffect(() => {
    void load();
  }, []);
  return (
    <Card className="mt-6 space-y-4 p-5">
      <h2 className="font-bold">{isEn ? 'Public instructor introduction' : 'فيديو تعريفي عام للمدرب'}</h2>
      {id === undefined ? (
        failed ? (
          <Button onClick={() => void load()}>{isEn ? 'Retry' : 'إعادة المحاولة'}</Button>
        ) : (
          <p>…</p>
        )
      ) : (
        <>
          <IntroClip key={id} id={id} />
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const raw = String(new FormData(e.currentTarget).get('video') || '').trim();
              let videoId: string | null = null;
              if (raw) {
                try {
                  const url = new URL(raw);
                  const site = url.hostname.replace(/^(www|m)\./, '');
                  videoId =
                    site === 'youtu.be'
                      ? url.pathname.slice(1)
                      : site === 'youtube.com'
                        ? url.searchParams.get('v') || url.pathname.split('/')[2] || null
                        : null;
                  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) throw Error();
                } catch {
                  toast.error(isEn ? 'Enter a YouTube video link' : 'اكتب رابط فيديو يوتيوب صحيح');
                  return;
                }
              }
              setBusy(true);
              try {
                await apiFetch('/instructor/public-intro', {
                  method: 'POST',
                  body: JSON.stringify({ videoId }),
                });
                setId(videoId);
                toast.success(isEn ? 'Saved' : 'تم الحفظ');
              } catch {
                toast.error(isEn ? 'Could not save' : 'تعذر الحفظ');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="block text-sm">
              {isEn
                ? 'Public YouTube link. Clear to remove.'
                : 'رابط يوتيوب عام لصفحتك وكورساتك. امسح الرابط لإزالة الفيديو.'}
              <input
                type="url"
                key={id}
                name="video"
                dir="ltr"
                className={inputClassName}
                defaultValue={id ? 'https://youtu.be/' + id : ''}
              />
            </label>
            <Button type="submit" disabled={busy}>
              {isEn ? 'Save' : 'حفظ'}
            </Button>
          </form>
        </>
      )}
    </Card>
  );
}
