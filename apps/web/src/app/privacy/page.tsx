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
  return generateBoslaPolicyMetadata('privacy');
}

export default async function PrivacyPage() {
  const { cmsPage, liveLayout } = await loadBoslaPolicyPageData('privacy');

  return (
    <PublicPageLayout>
      <BoslaPolicyPageView
        key="privacy"
        slug="privacy"
        badgeKey="privacyPage.heroBadge"
        subtitleKey="privacyPage.heroSubtitle"
        initialCmsPage={cmsPage}
        initialLiveLayout={liveLayout}
      />
    </PublicPageLayout>
  );
}
