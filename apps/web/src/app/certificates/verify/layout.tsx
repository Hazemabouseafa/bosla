import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/certificates/verify',
    titleAr: 'التحقق من صحة الشهادات المعتمدة | أكاديمية بوصلة',
    titleEn: 'Verify Official Certificates | BOSLA Academy',
    descriptionAr: 'تحقق من صحة أي شهادة صادرة عن أكاديمية بوصلة باستخدام الرمز الرقمي.',
    descriptionEn: 'Verify the authenticity of any official BOSLA Academy certificate.',
  });
}

export default function VerifyCertificateLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
