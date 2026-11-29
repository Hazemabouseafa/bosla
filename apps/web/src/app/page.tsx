import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestLocale } from '@/i18n/server';
import { BoslaIntroHome } from '@/components/home/BoslaIntroHome';
import type { HomepageCoursesPayload } from '@/components/home/BoslaCoursesShowcase';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/',
    titleAr: 'أكاديمية بوصلة — للتدريب البيطري والزراعي التطبيقي',
    titleEn: 'BOSLA Academy — Applied Veterinary & Agricultural Field Training',
    descriptionAr:
      'منصة تدريب عملي وميداني متخصصة في المجالات البيطرية والزراعية، بكورسات مصورة ومسارات ودبلومات معتمدة.',
    descriptionEn:
      'Practical veterinary and agribusiness training combining field-grade video courses, structured paths, and accredited diplomas.',
  });
}

export default async function HomePage() {
  const locale = await getRequestLocale();
  const [homeBundle, coursesData, liveLayout] = await Promise.all([
    serverApiGet<any>(`/catalog/home?locale=${locale}`),
    serverApiGet<HomepageCoursesPayload>('/catalog/homepage-courses'),
    serverApiGet<any>(`/catalog/live-layout?pageKey=home&locale=${locale}`),
  ]);

  const heroCms = homeBundle?.cms?.home_hero;
  const liveCfg = liveLayout?.layout ?? liveLayout?.config;

  return (
    <BoslaIntroHome
      intro={{
        titleAr: liveCfg?.hero?.titleAr || heroCms?.titleAr,
        titleEn: liveCfg?.hero?.titleEn || heroCms?.titleEn,
        sloganAr: heroCms?.sloganAr,
        sloganEn: heroCms?.sloganEn,
        subtitleAr: liveCfg?.hero?.subtitleAr || heroCms?.subtitleAr,
        subtitleEn: liveCfg?.hero?.subtitleEn || heroCms?.subtitleEn,
        whatsapp: liveCfg?.contact?.whatsapp || heroCms?.whatsapp,
        email: liveCfg?.contact?.email || heroCms?.email,
      }}
      coursesData={coursesData}
      learningPaths={homeBundle?.learningPaths ?? []}
      diplomas={homeBundle?.diplomas ?? []}
      sectionVisibility={liveLayout?.sectionVisibility ?? homeBundle?.sectionVisibility ?? null}
      coursesFetchFailed={coursesData === null}
      liveLayout={liveLayout}
    />
  );
}
