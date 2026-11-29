import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import {
  LearningPathCard,
  type LearningPathCardData,
} from '@/components/catalog/LearningPathCard';
import { Button, EmptyState } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/learning-paths',
    titleAr: 'المسارات التعليمية المهنية — أكاديمية بوصلة',
    titleEn: 'Learning Paths — BOSLA Academy',
    descriptionAr:
      'مسارات تعليمية متدرجة تجمع الكورسات التطبيقية في تسلسل عملي متكامل.',
    descriptionEn:
      'Structured career learning paths combining sequential practical courses without repetition.',
  });
}

export default async function LearningPathsPage() {
  const [{ locale, isEn }, paths] = await Promise.all([
    getRequestI18n(),
    serverApiGet<LearningPathCardData[]>('/catalog/learning-paths'),
  ]);

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Career Learning Paths' : 'المسارات التعليمية المهنية'}
        title={isEn ? 'Structured Maps From' : 'خرائط التعلم المتدرجة من'}
        highlight={isEn ? 'Foundations to Mastery' : 'التأسيس إلى الإتقان'}
        subtitle={
          isEn
            ? 'Guided multi-course sequences organized to build complete veterinary and agribusiness competencies step by step.'
            : 'تجمع المسارات التعليمية كورسات الأكاديمية الموجودة في تسلسل منطقي منظم لبناء مهارة مهنية متكاملة بدون تكرار.'
        }
      />

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
        {!paths || paths.length === 0 ? (
          <EmptyState
            title={isEn ? 'No published learning paths yet' : 'لا توجد مسارات منشورة حالياً'}
            description={
              isEn
                ? 'Our team is preparing upcoming structured tracks.'
                : 'تعمل الإدارة على نشر مسارات جديدة قريباً.'
            }
            action={
              <Link href="/courses">
                <Button variant="primary">{isEn ? 'Browse Courses' : 'تصفح الكورسات'}</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-8 lg:grid-cols-2">
            {paths.map((path, idx) => (
              <LearningPathCard
                key={path.id}
                path={path}
                index={idx}
                locale={locale}
                headingLevel="h2"
                className={idx % 2 === 0 ? 'scroll-reveal-start' : 'scroll-reveal-end'}
              />
            ))}
          </div>
        )}
      </section>
    </PublicPageLayout>
  );
}
