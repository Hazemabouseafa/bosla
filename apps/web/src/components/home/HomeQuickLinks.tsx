'use client';

import { useCourseProgress } from '@/components/learning/useCourseProgress';

import { useRef } from 'react';
import Link from 'next/link';
import { Award, BookOpen, Building2, CalendarDays, CreditCard, MessageSquare, Search, X } from 'lucide-react';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

export function HomeQuickLinks({ isEn }: { isEn: boolean }) {
  const resume = useCourseProgress().find(course => course.lastWatchedAt && course.progressPercent < 100);
  const tour = useRef<HTMLDialogElement>(null);
  const links = [
    { href: '/courses', label: isEn ? 'Courses' : 'الكورسات', Icon: BookOpen },
    { href: '/pricing', label: isEn ? 'Memberships' : 'العضويات', Icon: CreditCard },
    { href: '/events', label: isEn ? 'Events' : 'الفعاليات', Icon: CalendarDays },
    { href: '/certificates/verify', label: isEn ? 'Verify a certificate' : 'التحقق من الشهادات', Icon: Award },
    { href: '/business-training', label: isEn ? 'Business training' : 'تدريب الشركات', Icon: Building2 },
    { href: '/contact', label: isEn ? 'Contact' : 'تواصل معنا', Icon: MessageSquare },
  ];

  return (
    <section aria-labelledby="home-quick-heading" className="border-y border-bosla-line bg-bosla-surface py-6 text-bosla-ink">
      <div className="bosla-site-container space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="home-quick-heading" className="text-lg font-bold">{isEn ? 'Quick access' : 'وصول سريع'}</h2>
          <button type="button" onClick={() => tour.current?.showModal()} className="inline-flex min-h-10 items-center gap-2 font-semibold text-bosla-tealText underline underline-offset-4">
            <BoslaBrandLogo alt="" className="h-4 w-4 object-contain" />{isEn ? 'Start tour' : 'ابدأ جولة'}
          </button>
        </div>
        {resume && (
          <Link href={`/learn/${resume.slug}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-4 hover:border-bosla-tealText">
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-bosla-muted">{isEn ? 'Continue learning' : 'أكمل من حيث توقفت'}</span>
              <strong className="block truncate">{isEn && resume.titleEn || resume.titleAr}</strong>
            </span>
            <span className="font-bold text-bosla-tealText">{Math.round(resume.progressPercent)}% · {isEn ? 'Resume' : 'استكمل'}</span>
          </Link>
        )}
        <form action="/courses" role="search" className="flex items-center gap-2">
          <label htmlFor="home-course-search" className="sr-only">{isEn ? 'Search courses' : 'ابحث عن كورس'}</label>
          <input id="home-course-search" name="q" required maxLength={100} type="search"
            placeholder={isEn ? 'Search by course name' : 'ابحث باسم الكورس'}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-bosla-controlBorder bg-bosla-surface px-3 text-bosla-ink placeholder:text-bosla-muted" />
          <button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-bosla-primary px-4 font-semibold text-bosla-ctaInk hover:bg-bosla-primaryHover">
            <Search className="h-4 w-4" aria-hidden="true" />{isEn ? 'Search' : 'بحث'}
          </button>
        </form>
        <nav aria-label={isEn ? 'Quick access' : 'وصول سريع'} className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3 lg:grid-cols-6">
          {links.map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-bosla-ink hover:bg-bosla-surfaceHover">
              <Icon className="h-4 w-4 shrink-0 text-bosla-tealText" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <dialog ref={tour} aria-labelledby="bosla-tour-title" className="m-auto w-[min(92vw,32rem)] rounded-2xl border border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-card)] p-6 text-bosla-ink backdrop:bg-slate-950/65">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="bosla-tour-title" className="text-2xl font-extrabold">{isEn ? 'Explore BOSLA' : 'جولة في بوصلة'}</h2>
          <form method="dialog"><button className="rounded-lg p-2" aria-label={isEn ? 'Close' : 'إغلاق'}><X className="h-5 w-5" /></button></form>
        </div>
        <ol className="space-y-4 ps-5 text-sm">
          {links.map(({ href, label }) => <li className="list-decimal" key={href}><Link onClick={() => tour.current?.close()} href={href} className="font-bold underline underline-offset-4">{label}</Link></li>)}
        </ol>
      </dialog>
    </section>
  );
}
