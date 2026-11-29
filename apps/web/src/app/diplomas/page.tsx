import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, GraduationCap } from 'lucide-react';
import { formatLocaleNumber } from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { Button, EmptyState } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/diplomas',
    titleAr: 'الدبلومات المهنية التطبيقية — أكاديمية بوصلة',
    titleEn: 'Applied Professional Diplomas — BOSLA Academy',
    descriptionAr:
      'دبلومات تدريبية متخصصة بشهادات معتمدة ومشاريع تخرج تطبيقية في الطب البيطري والإنتاج.',
    descriptionEn:
      'Intensive applied diplomas combining field training, core courses, and capstone verification.',
  });
}

export default async function DiplomasPage() {
  const [{ locale, isEn }, diplomas] = await Promise.all([
    getRequestI18n(),
    serverApiGet<any[]>('/catalog/diplomas'),
  ]);
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Applied Professional Diplomas' : 'الدبلومات المهنية التطبيقية'}
        title={isEn ? 'BOSLA Specialized Diplomas' : 'دبلومات بوصلة المتخصصة'}
        highlight={isEn ? '(Up to 140 Practical Hours)' : '(حتى 140 ساعة عملية)'}
        subtitle={
          isEn
            ? 'In-depth career preparation combining core video tracks, field simulation, and a graded capstone with accredited certification.'
            : 'تأهيل مهني عميق يجمع بين الكورسات الأساسية والمحاكاة الحقلية ومشروع التخرج المقيّم بشهادة معتمدة.'
        }
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {!diplomas || diplomas.length === 0 ? (
          <EmptyState
            title={isEn ? 'No published diplomas yet' : 'لا توجد دبلومات منشورة حالياً'}
            description={
              isEn
                ? 'Upcoming diplomas are currently under academic preparation.'
                : 'تعمل الإدارة على نشر الدبلومات الجديدة قريباً.'
            }
          />
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {diplomas.map((dip, idx) => {
              const title = isEn ? dip.titleEn || dip.titleAr : dip.titleAr;
              const desc = isEn ? dip.descriptionEn || dip.descriptionAr : dip.descriptionAr;
              return (
                <div
                  key={dip.id}
                  className={`${idx % 2 === 0 ? 'scroll-reveal-start' : 'scroll-reveal-end'} bosla-card-hover group overflow-hidden rounded-2xl border border-[#22307A] bg-[#0F1A4A] text-[#EEF0FF] flex flex-col justify-between`}
                >
                  <div>
                    <div className="relative aspect-[16/7] overflow-hidden bg-[#0B1440]">
                      <img
                        src={dip.thumbnailUrl || '/images/brand/course-farm-management.webp'}
                        alt={title}
                        className="bosla-card-media h-full w-full object-cover"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1A4A] via-transparent to-transparent"
                      />
                    </div>
                    <div className="p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C084FC]/35 bg-[#6B21A8]/18 px-3 py-1 text-xs sm:text-sm font-bold text-[#E9D5FF] tabular-nums">
                          <GraduationCap className="h-4 w-4 text-[#C084FC]" />
                          {formatLocaleNumber(dip.totalHours || 0, locale)}{' '}
                          {isEn ? 'hrs' : 'ساعة'}
                        </span>
                        <span className="text-sm font-bold text-[#C084FC] tabular-nums">
                          {formatLocaleNumber(dip.courses?.length ?? 0, locale)}{' '}
                          {isEn ? 'core courses' : 'كورسات أساسية'}
                        </span>
                      </div>
                      <h2 className="mt-3 text-xl font-extrabold text-[#EEF0FF]">{title}</h2>
                      <p className="mt-2 text-base leading-[1.7] text-[#A9B1E0]">{desc}</p>
                    </div>
                  </div>
                  <div className="px-6 pb-6">
                    <Link href={`/diplomas/${dip.slug}`}>
                      <Button variant="primary" className="w-full">
                        {isEn ? 'Details & Capstone Project' : 'التفاصيل والمشروع العملي'}
                        <ArrowIcon className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </PublicPageLayout>
  );
}
