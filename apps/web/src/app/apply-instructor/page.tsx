import React from 'react';
import type { Metadata } from 'next';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { InstructorApplicationPageClient } from '@/components/instructor/InstructorApplicationPageClient';
import { getRequestI18n } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { isEn } = await getRequestI18n();
  return {
    title: isEn ? 'Apply as Instructor' : 'التقديم كمدرب',
    description: isEn
      ? 'Apply to become an instructor at BOSLA Academy using your verified account.'
      : 'قدّم طلب الانضمام كمدرب في أكاديمية بوصلة وتابع حالة مراجعة طلبك.',
  };
}

export default function ApplyInstructorPage() {
  return (
    <PublicPageLayout>
      <InstructorApplicationPageClient />
    </PublicPageLayout>
  );
}
