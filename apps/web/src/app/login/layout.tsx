import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  const base = buildLocalizedPageMetadata({
    locale,
    pathname: '/login',
    titleAr: 'تسجيل الدخول | أكاديمية بوصلة',
    titleEn: 'Sign In | BOSLA Academy',
    descriptionAr: 'سجّل الدخول إلى حسابك لمتابعة الكورسات والشهادات والباقات في أكاديمية بوصلة.',
    descriptionEn: 'Sign in to access your BOSLA Academy courses, certificates, and memberships.',
  });
  return { ...base, robots: { index: false, follow: false } };
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
