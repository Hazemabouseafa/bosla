import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PageHero } from '@/components/layout/PageHero';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import {
  EventsCatalogClient,
  type PublicOfflineEvent,
} from '@/components/events/EventsCatalogClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/events',
    titleAr: 'الفعاليات وورش العمل الميدانية — أكاديمية بوصلة',
    titleEn: 'Workshops & In-Person Events — BOSLA Academy',
    descriptionAr:
      'احجز مقعدك في معسكرات التدريب الميداني والندوات وورش العمل التطبيقية.',
    descriptionEn:
      'Reserve seats for hands-on field bootcamps, reference lab sessions, and live workshops.',
  });
}

export default async function OfflineEventsPage() {
  const events = await serverApiGet<PublicOfflineEvent[]>('/events').then((res) => res || []);

  return (
    <PublicPageLayout>
      <PageHero
        badgeKey="events.badge"
        titleKey="eventsPage.heroTitle"
        highlightKey="eventsPage.heroHighlight"
        subtitleKey="eventsPage.heroSubtitle"
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <EventsCatalogClient initialEvents={events} />
      </section>
    </PublicPageLayout>
  );
}
