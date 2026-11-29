import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { extractCmsPageParagraphs } from '@/lib/cms-page';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { AlertBanner, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

const DEFAULT_TERMS_PARAGRAPHS_AR = [
  'الحساب الشخصي في أكاديمية بوصلة مخصص للاستخدام الفردي من قبل صاحب العضوية ولا يجوز مشاركة بيانات الدخول أو إعادة نشر الدروس المرئية أو المرفقات خارج المنصة.',
  'تُجدد العضويات الشهرية والسنوية أو تُدار وفق سياسة الدفع الإلكتروني المعتمدة على المنصة، وتظل الشهادات المصدرة سارية وقابلة للتحقق الرقمي طالما اكتملت متطلبات اجتياز الكورس أو الدبلومة.',
];

const DEFAULT_TERMS_PARAGRAPHS_EN = [
  'Your personal BOSLA Academy account is licensed strictly for individual trainee use. Account sharing, screen recording, or redistribution of course videos and downloadable materials outside the platform is prohibited.',
  'Monthly and annual memberships are managed under our verified digital billing policies. Issued certificates remain valid and publicly verifiable upon fulfilling all required course or diploma completion criteria.',
];

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/terms',
    titleAr: 'الشروط والأحكام — أكاديمية بوصلة',
    titleEn: 'Terms & Conditions — BOSLA Academy',
    descriptionAr: 'الضوابط المنظمة لاستخدام المنصة التعليمية وحقوق الملكية الفكرية.',
    descriptionEn: 'Platform terms of service, licensing, and educational intellectual property terms.',
  });
}

export default async function TermsPage() {
  const [{ locale, isEn, t }, cmsPage] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<any>('/catalog/pages/terms'),
  ]);
  const paragraphs = extractCmsPageParagraphs(
    cmsPage,
    isEn ? DEFAULT_TERMS_PARAGRAPHS_EN : DEFAULT_TERMS_PARAGRAPHS_AR,
    locale,
  );

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Legal Agreement' : 'الاتفاقية القانونية'}
        title={(isEn ? cmsPage?.titleEn || cmsPage?.titleAr : cmsPage?.titleAr) || t('nav.terms')}
        highlight="— BOSLA"
        subtitle={
          (isEn
            ? cmsPage?.seoDescriptionEn || cmsPage?.seoDescriptionAr
            : cmsPage?.seoDescriptionAr) ||
          (isEn
            ? 'Terms governing usage of the learning platform and veterinary curriculum intellectual property.'
            : 'الضوابط المنظمة لاستخدام المنصة التعليمية وحقوق الملكية الفكرية للمحتوى البيطري.')
        }
      />
      <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-6">
        {isEn && (
          <AlertBanner tone="warning" data-testid="legal-draft-translation-notice">
            {t('legal.draftTranslationNotice')}
          </AlertBanner>
        )}
        <Card className="p-6 sm:p-8 space-y-4 text-sm leading-relaxed text-bosla-ink">
          {paragraphs.map((text, idx) => (
            <p key={idx}>{text}</p>
          ))}
        </Card>
      </section>
    </PublicPageLayout>
  );
}
