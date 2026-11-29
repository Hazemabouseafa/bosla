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
  searchParams: Promise<{ category?: string; difficulty?: string; free?: string }>;
}) {
  const [params, { isEn }, courses, home] = await Promise.all([
    searchParams,
    getRequestI18n(['common', 'public']),
    serverApiGet<CatalogCourseCard[]>('/catalog/courses'),
    serverApiGet<HomeBundle>('/catalog/home'),
  ]);

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'BOSLA Academy Catalog' : 'كتالوج أكاديمية بوصلة'}
        title={isEn ? 'All Applied' : 'جميع الكورسات'}
        highlight={isEn ? 'Training Courses' : 'التدريبية التطبيقية'}
        subtitle={
          isEn
            ? 'An expanding library of practical courses covering poultry medicine, feed formulation, biosecurity, vet marketing, and farm management.'
            : 'مكتبة متجددة من الكورسات العملية في طب الدواجن، تركيب العلائق، الأمان الحيوي، التسويق البيطري، وإدارة المزارع.'
        }
      />
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <CourseCatalogClient
          courses={courses ?? []}
          categories={home?.categories ?? []}
          initialCategory={params.category || 'all'}
          initialDifficulty={params.difficulty || 'all'}
          initialFree={params.free === 'true'}
        />
      </section>
    </PublicPageLayout>
  );
}
