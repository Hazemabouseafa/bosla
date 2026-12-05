import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import type { HomeBundle } from '@/components/home/HomeExperience';
import {
  TeachWithBoslaClient,
  type TeachPageInstructorPreview,
} from '@/components/teaching/TeachWithBoslaClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  const liveLayout = await serverApiGet<any>(`/catalog/live-layout?pageKey=teaching&locale=${locale}`);
  const seo = liveLayout?.layout?.seo;
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/teaching',
    titleAr: seo?.titleAr || 'درّب مع بوصلة — انضم لهيئة التدريب',
    titleEn: seo?.titleEn || 'Teach with BOSLA — Share Your Field Expertise',
    descriptionAr:
      seo?.descriptionAr ||
      'شارك خبرتك في الطب البيطري أو الإنتاج الحيواني أو الأجريبيزنس وقدّم كمدرب في أكاديمية بوصلة.',
    descriptionEn:
      seo?.descriptionEn ||
      'Turn your real-world expertise in veterinary medicine, livestock production, or agribusiness into applied courses on BOSLA.',
  });
}

export default async function TeachingLandingPage() {
  const { locale } = await getRequestI18n(['common', 'public']);
  const [liveLayout, home] = await Promise.all([
    serverApiGet<any>(`/catalog/live-layout?pageKey=teaching&locale=${locale}`),
    serverApiGet<HomeBundle>('/catalog/home'),
  ]);

  const rawInstructors = Array.isArray(home?.instructors) ? home.instructors : [];
  const rawCourses = Array.isArray(home?.courses) ? home.courses : [];
  const rawCategories = Array.isArray(home?.categories) ? home.categories : [];

  const featuredInstructors: TeachPageInstructorPreview[] = rawInstructors
    .slice(0, 4)
    .map((inst: any) => ({
      id: String(inst.id),
      fullName: String(inst.fullName || ''),
      avatarUrl: inst.avatarUrl ? String(inst.avatarUrl) : null,
      headlineAr: inst.headlineAr ? String(inst.headlineAr) : null,
      headlineEn: inst.headlineEn ? String(inst.headlineEn) : null,
      publishedCoursesCount: Number(inst._count?.instructedCourses ?? 0),
    }));

  return (
    <TeachWithBoslaClient
      initialPageHero={liveLayout?.layout?.pageHero ?? null}
      initialTextOverrides={liveLayout?.i18nOverrides ?? null}
      stats={{
        instructorsCount: rawInstructors.length,
        coursesCount: rawCourses.length,
        categoriesCount: rawCategories.length,
      }}
      featuredInstructors={featuredInstructors}
    />
  );
}
