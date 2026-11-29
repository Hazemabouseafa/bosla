import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PublicCareerDetailClient } from '@/components/careers/PublicCareerDetailClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { locale } = await getRequestI18n();
  const job = await serverApiGet<any>(
    `/catalog/careers/${encodeURIComponent(slug)}?locale=${locale}`,
  );
  if (!job) {
    return buildLocalizedPageMetadata({
      locale,
      pathname: `/careers/${slug}`,
      titleAr: 'الوظيفة غير متاحة — أكاديمية بوصلة',
      titleEn: 'Vacancy Unavailable — BOSLA Academy',
      descriptionAr: 'هذه الوظيفة غير متاحة حالياً.',
      descriptionEn: 'This vacancy is currently unavailable.',
    });
  }
  return buildLocalizedPageMetadata({
    locale,
    pathname: `/careers/${job.slug || slug}`,
    titleAr: `${job.titleAr} — وظائف أكاديمية بوصلة`,
    titleEn: `${job.titleEn || job.titleAr} — BOSLA Academy Careers`,
    descriptionAr: (job.summaryAr || '').slice(0, 160),
    descriptionEn: (job.summaryEn || job.summaryAr || '').slice(0, 160),
  });
}

export default async function CareerDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { locale } = await getRequestI18n(['common', 'public']);
  const job = await serverApiGet<any>(
    `/catalog/careers/${encodeURIComponent(slug)}?locale=${locale}`,
  );

  if (!job) {
    notFound();
  }

  return (
    <PublicPageLayout>
      <PublicCareerDetailClient slug={slug} initialLocale={locale} initialJob={job} />
    </PublicPageLayout>
  );
}
