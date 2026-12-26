import { IntroClip } from '@/components/instructor/TeachingDesk';
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, ChevronDown } from 'lucide-react';
import { formatLocaleNumber } from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { HomeBundle } from '@/components/home/HomeExperience';
import { LiveI18nText } from '@/components/live-editor/LiveI18nText';
import { Button, Card, EmptyState } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/instructors',
    titleAr: 'المدربون والخبراء — أكاديمية بوصلة',
    titleEn: 'Faculty & Field Instructors — BOSLA Academy',
    descriptionAr: 'نخبة من الأطباء البيطريين ومهندسي الإنتاج الحيواني والخبراء.',
    descriptionEn: 'Practicing veterinarians, livestock engineers, and field consultants teaching at BOSLA.',
  });
}

export default async function InstructorsPage() {
  const [{ locale, isEn }, home] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<HomeBundle>('/catalog/home'),
  ]);
  const instructors = home?.instructors ?? [];

  return (
    <PublicPageLayout>
      <PageHero
        badgeKey="trainers.badge"
        titleKey="instructorsPage.heroTitle"
        highlightKey="brand.name"
        subtitleKey="instructorsPage.heroSubtitle"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {instructors.length === 0 ? (
          <EmptyState
            title={<LiveI18nText k="instructorsPage.emptyTitle" /> as unknown as string}
            description={<LiveI18nText k="instructorsPage.emptyDesc" /> as unknown as string}
            action={
              <Button asChild variant="primary"><Link href="/courses">
                  <LiveI18nText k="courses.exploreAll" />
                </Link></Button>
            }
          />
        ) : (
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {instructors.map(inst => (
            <Card
              key={inst.id}
              data-bosla-dynamic-source="instructors"
              data-bosla-dynamic-label={isEn ? 'Faculty & Instructors' : 'ملفات المدربين'}
              data-bosla-admin-href="/admin/users"
              className="min-w-0 space-y-4 bg-bosla-surface p-5 text-bosla-ink [overflow-wrap:anywhere]"
            >
              <div className="flex items-center gap-4">
                {inst.avatarUrl ? (
                  <img src={inst.avatarUrl} alt="" loading="lazy"
                    className="h-20 w-20 shrink-0 rounded-full border border-bosla-line object-cover object-top" />
                ) : (
                  <div aria-hidden="true" className="grid h-20 w-20 shrink-0 place-items-center rounded-full bg-bosla-deep text-xl font-bold text-bosla-tealText">
                    {inst.fullName?.trim().slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-lg font-bold leading-relaxed">{inst.fullName}</h2>
                  <p className="mt-1 text-sm font-semibold text-bosla-tealText">
                    {(isEn ? inst.headlineEn || inst.headlineAr : inst.headlineAr) ||
                      (isEn ? 'BOSLA instructor' : 'مدرب في أكاديمية بوصلة')}
                  </p>
                </div>
              </div>
              {(inst.bioAr || (isEn && inst.bioEn)) && (
                <p className="text-sm leading-7 text-bosla-muted">{isEn ? inst.bioEn || inst.bioAr : inst.bioAr}</p>
              )}
              <IntroClip id={inst.publicIntroId} />
              {!!inst.instructedCourses?.length && (
                <details className="group border-t border-bosla-line pt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-bold text-bosla-tealText hover:underline">
                    <BookOpen aria-hidden className="size-4 shrink-0" />
                    {isEn ? 'View courses' : 'عرض الكورسات'} ({formatLocaleNumber(inst.instructedCourses.length, locale)})
                    <ChevronDown aria-hidden className="ms-auto size-4 group-open:rotate-180" />
                  </summary>
                  <ul className="divide-y divide-bosla-line">
                    {inst.instructedCourses.map(course => (
                      <li key={course.id}>
                        <Link className="flex min-h-11 items-center py-2 text-sm font-semibold hover:text-bosla-tealText hover:underline" href={'/courses/' + course.slug}>
                          {(isEn && course.publishedVersion?.titleEn) || course.publishedVersion?.titleAr || course.slug}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
          ))}
        </div>
        )}

        <Card className="mt-10 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-bosla-line bg-bosla-deep">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-bosla-ink">
              {isEn ? 'Share your field expertise with BOSLA trainees' : 'هل لديك خبرة ميدانية متخصصة؟'}
            </h2>
            <p className="text-sm text-bosla-muted">
              {isEn
                ? 'Explore our 3-step Teach with BOSLA journey and submit your instructor application.'
                : 'تعرّف على رحلة الانضمام لهيئة التدريب وتابع خطوات تقديم طلبك معنا.'}
            </p>
          </div>
          <Button asChild variant="primary" size="md"><Link href="/teaching">
              {isEn ? 'Teach with BOSLA' : 'درّب مع بوصلة'}
            </Link></Button>
        </Card>
      </section>
    </PublicPageLayout>
  );
}
