import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  const base = buildLocalizedPageMetadata({
    locale,
    pathname: '/register',
    titleAr: 'إنشاء حساب جديد | أكاديمية بوصلة',
    titleEn: 'Create Account | BOSLA Academy',
    descriptionAr: 'أنشئ حسابك المجاني في أكاديمية بوصلة للالتحاق بالكورسات والدبلومات البيطرية والزراعية.',
    descriptionEn: 'Create your BOSLA Academy account to join specialized veterinary and agricultural training.',
  });
  return { ...base, robots: { index: false, follow: false } };
}

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
