import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PublicCareersClient } from '@/components/careers/PublicCareersClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/careers',
    titleAr: 'الوظائف وفرص العمل — أكاديمية بوصلة',
    titleEn: 'Careers — BOSLA Academy',
    descriptionAr: 'فرص العمل والتدريس وإعداد المحتوى العلمي والتقني في أكاديمية بوصلة.',
    descriptionEn: 'Open teaching, curriculum design, and operational roles at BOSLA Academy.',
  });
}

export default async function CareersPage() {
  const [{ locale }, rawJobs] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<any[]>('/catalog/careers?locale=' + (await getRequestI18n()).locale),
  ]);
  const jobs = Array.isArray(rawJobs) ? rawJobs : [];

  return (
    <PublicPageLayout>
      <PublicCareersClient initialLocale={locale} initialJobs={jobs} />
    </PublicPageLayout>
  );
}
