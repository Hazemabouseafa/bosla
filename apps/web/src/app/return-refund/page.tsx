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
  return generateBoslaPolicyMetadata('return-refund');
}

export default async function ReturnRefundPage() {
  const { cmsPage, liveLayout } = await loadBoslaPolicyPageData('return-refund');

  return (
    <PublicPageLayout>
      <BoslaPolicyPageView
        key="return-refund"
        slug="return-refund"
        badgeKey="returnRefundPage.heroBadge"
        subtitleKey="returnRefundPage.heroSubtitle"
        initialCmsPage={cmsPage}
        initialLiveLayout={liveLayout}
      />
    </PublicPageLayout>
  );
}
