import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: `/r/${encodeURIComponent(code)}`,
    titleAr: 'دعوة ترشيح وتسجيل | أكاديمية بوصلة',
    titleEn: 'Partner Referral Invitation | BOSLA Academy',
    descriptionAr: 'سجّل عبر رابط التوصية الرسمي واستعرض المسارات والدورات المتخصصة في أكاديمية بوصلة.',
    descriptionEn: 'Join via an official referral link and explore specialized BOSLA Academy courses.',
  });
}

export default function ReferralLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
