import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  const base = buildLocalizedPageMetadata({
    locale,
    pathname: '/cart',
    titleAr: 'سلة المشتريات وإتمام الطلب | أكاديمية بوصلة',
    titleEn: 'Shopping Cart & Checkout | BOSLA Academy',
    descriptionAr: 'راجع الدورات والدبلومات المختارة وأتمم عملية الدفع بأمان عبر بوصلة.',
    descriptionEn: 'Review your selected courses and diplomas and complete checkout securely.',
  });
  return { ...base, robots: { index: false, follow: false } };
}

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
