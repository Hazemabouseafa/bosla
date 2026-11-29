import React from 'react';
import type { Metadata } from 'next';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: `/courses/${slug}/community`,
    titleAr: 'مجتمع الكورس والمناقشات العلمية | أكاديمية بوصلة',
    titleEn: 'Course Community & Q&A | BOSLA Academy',
    descriptionAr: 'مناقشات وأسئلة مباشرة بين المتدربين ومدرب الكورس.',
    descriptionEn: 'Direct discussions and Q&A between students and the course instructor.',
  });
}

export default function CourseCommunityLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
