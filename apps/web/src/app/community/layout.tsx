import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/community',
    titleAr: 'مجتمع المتدربين والأسئلة العلمية | أكاديمية بوصلة',
    titleEn: 'Student Community & Scientific Q&A | BOSLA Academy',
    descriptionAr: 'تواصل مع المدربين وزملاء الدفعة، واطرح أسئلتك الميدانية داخل مجتمع بوصلة.',
    descriptionEn: 'Connect with instructors and peers and discuss field questions in the BOSLA community.',
  });
}

export default function CommunityLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
