import React from 'react';
import type { Metadata } from 'next';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaPolicyPageView } from '@/components/legal/BoslaPolicyPageView';
import {
  generateBoslaPolicyMetadata,
  loadBoslaPolicyPageData,
} from '@/lib/policy-page';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return generateBoslaPolicyMetadata('terms');
}

export default async function TermsPage() {
  const { cmsPage, liveLayout } = await loadBoslaPolicyPageData('terms');

  return (
    <PublicPageLayout>
      <BoslaPolicyPageView
        key="terms"
        slug="terms"
        badgeKey="termsPage.heroBadge"
        subtitleKey="termsPage.heroSubtitle"
        initialCmsPage={cmsPage}
        initialLiveLayout={liveLayout}
      />
    </PublicPageLayout>
  );
}
