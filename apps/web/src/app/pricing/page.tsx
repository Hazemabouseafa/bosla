import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { PricingClient, PublicPlan } from '@/components/pricing/PricingClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/pricing',
    titleAr: 'العضويات والأسعار — أكاديمية بوصلة',
    titleEn: 'Pricing & Memberships — BOSLA Academy',
    descriptionAr:
      'اختر خطة العضوية المناسبة للوصول إلى مكتبة الكورسات والمسارات والشهادات المعتمدة في أكاديمية بوصلة.',
    descriptionEn:
      'Choose a monthly or annual membership plan to unlock accredited courses, learning paths, and verified credentials.',
  });
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const [params, plans] = await Promise.all([
    searchParams,
    serverApiGet<PublicPlan[]>('/memberships/plans'),
  ]);

  return (
    <PublicPageLayout>
      <PageHero
        badgeKey="pricingPage.heroBadge"
        titleKey="pricingPage.heroTitle"
        highlightKey="pricingPage.heroHighlight"
        subtitleKey="pricingPage.heroSubtitle"
        align="center"
      />
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <PricingClient plans={plans ?? []} highlightedSlug={params.plan} />
      </section>
    </PublicPageLayout>
  );
}
