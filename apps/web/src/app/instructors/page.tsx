import { IntroClip } from '@/components/instructor/TeachingDesk';
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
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

const STAGGER_CLASSES = [
  'scroll-stagger-1',
  'scroll-stagger-2',
  'scroll-stagger-3',
  'scroll-stagger-4',
];

export default async function InstructorsPage() {
  const [{ locale, isEn, t }, home] = await Promise.all([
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
              <Link href="/courses">
                <Button variant="primary">
                  <LiveI18nText k="courses.exploreAll" />
                </Button>
              </Link>
            }
          />
        ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {instructors.map((inst: any, idx: number) => (
            <Card
              key={inst.id}
              data-bosla-dynamic-source="instructors"
              data-bosla-dynamic-label={isEn ? 'Faculty & Instructors' : 'ملفات المدربين'}
              data-bosla-admin-href="/admin/users"
              className={`scroll-reveal-up ${STAGGER_CLASSES[idx % 4]} bosla-card-hover group p-6 flex flex-col justify-between`}
            >
              <div className="text-center">
                {inst.avatarUrl ? (
                  <img
                    src={inst.avatarUrl}
                    alt={inst.fullName}
                    className="mx-auto h-24 w-24 rounded-full border-2 border-[#8CA2FF]/50 object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#8CA2FF]/50 bg-[#142660] text-xl font-extrabold text-[#EEF0FF]"
                  >
                    {String(inst.fullName || 'B').slice(0, 2).toUpperCase()}
                  </div>
                )}
                <h2 className="mt-4 text-lg font-extrabold text-[#EEF0FF] group-hover:text-[#8CA2FF] transition-colors">
                  {inst.fullName}
                </h2>
                <p className="mt-1 text-sm font-bold text-[#8CA2FF]">
                  {(isEn ? inst.headlineEn || inst.headlineAr : inst.headlineAr) ||
                    (isEn ? 'Certified Expert at BOSLA Academy' : 'مدرب خبير في أكاديمية بوصلة')}
                </p>
                <p className="mt-3 text-sm leading-[1.7] text-[#A9B1E0]">
                  {(isEn ? inst.bioEn || inst.bioAr : inst.bioAr) ||
                    (isEn
                      ? 'Specialized field experience in production & operations.'
                      : 'خبرة ميدانية متخصصة في الإنتاج والتشغيل.')}
                </p>
              </div>
              <IntroClip id={inst.publicIntroId}/>
              <div className="mt-5 pt-4 border-t border-[#22307A] flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#EEF0FF]">
                  <BookOpen className="h-4 w-4 text-[#8CA2FF]" />
                  {t('trainers.publishedCourses', {
                    count: formatLocaleNumber(inst._count?.instructedCourses ?? 0, locale),
                  })}
                </span>
                <Link href="/courses">
                  <Button variant="ghost" size="sm">
                    {isEn ? 'Browse Courses' : 'تصفح الدروس'}
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
        )}

        <Card className="mt-10 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-[#22307A] bg-[#0B1440]">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#EEF0FF]">
              {isEn ? 'Share your field expertise with BOSLA trainees' : 'هل لديك خبرة ميدانية متخصصة؟'}
            </h2>
            <p className="text-sm text-[#A9B1E0]">
              {isEn
                ? 'Explore our 3-step Teach with BOSLA journey and submit your instructor application.'
                : 'تعرّف على رحلة الانضمام لهيئة التدريب وتابع خطوات تقديم طلبك معنا.'}
            </p>
          </div>
          <Link href="/teaching" className="shrink-0">
            <Button variant="primary" size="md">
              {isEn ? 'Teach with BOSLA' : 'درّب مع بوصلة'}
            </Button>
          </Link>
        </Card>
      </section>
    </PublicPageLayout>
  );
}
