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
  const [params, { isEn }, plans] = await Promise.all([
    searchParams,
    getRequestI18n(['common', 'public']),
    serverApiGet<PublicPlan[]>('/memberships/plans'),
  ]);

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Memberships & Plans' : 'العضويات والأسعار'}
        title={isEn ? 'Invest in Your Career' : 'استثمر في مستقبلك المهني'}
        highlight={isEn ? 'With Transparent Pricing' : 'بخطة عضوية واضحة'}
        subtitle={
          isEn
            ? 'Choose a flexible monthly membership or save with our annual plan to unlock applied courses, learning paths, and certificates.'
            : 'اختر العضوية الشهرية المرنة أو العضوية السنوية الموفرة لفتح مكتبة الكورسات والمسارات والشهادات داخل أكاديمية بوصلة.'
        }
        align="center"
      />
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <PricingClient plans={plans ?? []} highlightedSlug={params.plan} />
      </section>
    </PublicPageLayout>
  );
}
