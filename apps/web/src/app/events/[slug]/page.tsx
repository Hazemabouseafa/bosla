import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { resolveLocalizedField } from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import {
  EventDetailClient,
  type EventDetailData,
} from '@/components/events/EventDetailClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [{ locale }, event] = await Promise.all([
    getRequestI18n(),
    serverApiGet<EventDetailData>(`/events/${encodeURIComponent(slug)}`).catch(() => null),
  ]);

  if (!event) {
    return buildLocalizedPageMetadata({
      locale,
      pathname: `/events/${slug}`,
      titleAr: 'الفعالية غير موجودة | بوصلة',
      titleEn: 'Event Not Found | BOSLA',
      descriptionAr: 'الفعالية المطلوبة غير متوفرة حالياً.',
      descriptionEn: 'The requested offline event is not currently available.',
    });
  }

  return buildLocalizedPageMetadata({
    locale,
    pathname: `/events/${event.slug}`,
    titleAr: `${event.titleAr} | فعاليات بوصلة`,
    titleEn: `${resolveLocalizedField(event.titleAr, event.titleEn, 'en').value} | BOSLA Events`,
    descriptionAr: event.subtitleAr || event.descriptionAr.slice(0, 160),
    descriptionEn:
      event.subtitleEn ||
      resolveLocalizedField(event.descriptionAr, event.descriptionEn, 'en').value.slice(0, 160),
  });
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const event = await serverApiGet<EventDetailData>(
    `/events/${encodeURIComponent(slug)}`,
  );

  if (!event) {
    notFound();
  }

  return (
    <PublicPageLayout>
      <EventDetailClient initialEvent={event} />
    </PublicPageLayout>
  );
}
