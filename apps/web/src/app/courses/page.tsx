import { getCourseMarket } from '@/lib/course-market';
import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import {
  CatalogCourseCard,
  CourseCatalogClient,
} from '@/components/catalog/CourseCatalogClient';
import { HomeBundle } from '@/components/home/HomeExperience';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/courses',
    titleAr: 'كتالوج الكورسات — أكاديمية بوصلة',
    titleEn: 'Course Catalog — BOSLA Academy',
    descriptionAr:
      'تصفح جميع الكورسات التطبيقية في الطب البيطري، تغذية الحيوان، الدواجن، الأمان الحيوي، وإدارة المزارع.',
    descriptionEn:
      'Browse applied training courses in veterinary medicine, animal nutrition, poultry production, biosecurity, and agribusiness.',
  });
}

export default async function CoursesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; difficulty?: string; free?: string; duration?: string; price?: string; q?: string }>;
}) {
  const [params, courses, home, market] = await Promise.all([
    searchParams,
    serverApiGet<CatalogCourseCard[]>('/catalog/courses'),
    serverApiGet<HomeBundle>('/catalog/home'),
    getCourseMarket(),
  ]);

  return (
    <PublicPageLayout>
      <PageHero
        badgeKey="coursesPage.heroBadge"
        titleKey="coursesPage.heroTitle"
        highlightKey="coursesPage.heroHighlight"
        subtitleKey="coursesPage.heroSubtitle"
      />
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <CourseCatalogClient
          courses={courses ?? []}
          categories={home?.categories ?? []}
          market={market}
          initialSearch={params.q?.slice(0, 100) ?? ''}
          initialCategory={params.category || 'all'}
          initialDifficulty={params.difficulty || 'all'}
          initialDuration={params.duration}
          initialPrice={params.price}
          initialFree={params.free === 'true'}
        />
      </section>
    </PublicPageLayout>
  );
}
