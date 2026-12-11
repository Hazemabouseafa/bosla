'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { BOSLA_THEME_PRESET_IDS } from '@bosla/shared';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { Compass, Search, X } from 'lucide-react';

export function HomeQuickLinks({ isEn }: { isEn: boolean }) {
  const { visitorTheme, setVisitorTheme } = useBoslaLiveTheme();
  const tour = useRef<HTMLDialogElement>(null);
  const links = [
    ['/courses', isEn ? 'Explore courses' : 'استكشف الكورسات'],
    ['/events', isEn ? 'Explore upcoming events' : 'تصفّح الفعاليات القادمة'],
    ['/certificates/verify', isEn ? 'Verify a certificate' : 'تحقق من شهادة'],
    ['/business-training', isEn ? 'Request company training' : 'اطلب تدريب لشركتك'],
  ];
  return (
    <section className="border-y border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-card)] px-4 py-6 text-bosla-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4">
        <form action="/courses" role="search" className="flex min-w-0 flex-1 basis-64 items-center gap-2">
          <label htmlFor="home-course-search" className="sr-only">{isEn ? 'Search courses' : 'ابحث عن كورس'}</label>
          <input id="home-course-search" name="q" required maxLength={100} type="search"
            placeholder={isEn ? 'Search for a course' : 'ابحث باسم الكورس'}
            className="min-w-0 flex-1 rounded-lg border border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-raised)] px-3 py-2" />
          <button className="inline-flex items-center gap-2 rounded-lg bg-[#5E22DC] px-3 py-2 font-bold text-white">
            <Search className="h-4 w-4" aria-hidden="true" />{isEn ? 'Search' : 'بحث'}
          </button>
        </form>
        <button type="button" onClick={() => tour.current?.showModal()} className="inline-flex items-center gap-2 font-bold underline underline-offset-4">
          <Compass className="h-4 w-4" aria-hidden="true" />{isEn ? 'Start tour' : 'ابدأ جولة'}
        </button>
        <Link href="/business-training" className="font-bold underline underline-offset-4">
          {isEn ? 'Business training' : 'تدريب الشركات'}
        </Link>
        <label className="flex items-center gap-2 text-sm">
          <span>{isEn ? 'Theme' : 'الثيم'}</span>
          <select value={visitorTheme || ''} onChange={(event) => {
            setVisitorTheme(BOSLA_THEME_PRESET_IDS.find((value) => value === event.target.value) ?? null);
          }} className="rounded-lg border border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-raised)] px-2 py-1">
            <option value="">{isEn ? 'Site default' : 'افتراضي'}</option>
            <option value="bosla-navy-royal">{isEn ? 'Royal' : 'ملكي'}</option>
            <option value="bosla-navy-midnight">{isEn ? 'Midnight' : 'ليلي'}</option>
            <option value="bosla-navy-indigo">{isEn ? 'Indigo' : 'نيلي'}</option>
          </select>
        </label>
      </div>
      <dialog ref={tour} aria-labelledby="bosla-tour-title" className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-card)] p-6 text-bosla-ink backdrop:bg-slate-950/65">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="bosla-tour-title" className="text-2xl font-extrabold">{isEn ? 'Explore BOSLA' : 'جولة في بوصلة'}</h2>
          <form method="dialog"><button className="rounded-lg p-2" aria-label={isEn ? 'Close' : 'إغلاق'}><X className="h-5 w-5" /></button></form>
        </div>
        <ol className="space-y-4 ps-5 text-sm">
          {links.map(([href, label]) => <li className="list-decimal" key={href}><Link onClick={() => tour.current?.close()} href={href} className="font-bold underline underline-offset-4">{label}</Link></li>)}
        </ol>
      </dialog>
    </section>
  );
}
