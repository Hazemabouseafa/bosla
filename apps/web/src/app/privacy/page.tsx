import React from 'react';
import type { Metadata } from 'next';
import { serverApiGet } from '@/lib/api';
import { extractCmsPageParagraphs } from '@/lib/cms-page';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { AlertBanner, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

const DEFAULT_PRIVACY_PARAGRAPHS_AR = [
  'تلتزم أكاديمية بوصلة بحماية خصوصية بيانات المتدربين والمدربين وفق أعلى معايير الأمان. يتم حفظ كلمات المرور وبيانات الدخول بأحدث أساليب التشفير والحماية دون تخزين أي مفاتيح خاصة على الخادم.',
  'تُحفظ بيانات التقدم التعليمي والشهادات وسجلات الدفع الإلكتروني المشفرة لأغراض تأمين الحساب وتفعيل العضوية وإصدار الشهادات المعتمدة فقط.',
];

const DEFAULT_PRIVACY_PARAGRAPHS_EN = [
  'BOSLA Academy is committed to protecting trainee and instructor personal data under strict security controls. Passwords and authentication credentials are stored using modern hashing and device passkeys without keeping plaintext secrets on servers.',
  'Learning progress, certificate records, and encrypted payment metadata are retained solely for account security, membership provisioning, and issuing verifiable credentials.',
];

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/privacy',
    titleAr: 'سياسة الخصوصية — أكاديمية بوصلة',
    titleEn: 'Privacy Policy — BOSLA Academy',
    descriptionAr: 'التزامنا بأمان حسابات الطلاب والمدربين وحوكمة البيانات التعليمية.',
    descriptionEn: 'Our commitment to learner and instructor data privacy and security governance.',
  });
}

export default async function PrivacyPage() {
  const [{ locale, isEn, t }, cmsPage] = await Promise.all([
    getRequestI18n(['common', 'public']),
    serverApiGet<any>('/catalog/pages/privacy'),
  ]);
  const paragraphs = extractCmsPageParagraphs(
    cmsPage,
    isEn ? DEFAULT_PRIVACY_PARAGRAPHS_EN : DEFAULT_PRIVACY_PARAGRAPHS_AR,
    locale,
  );

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Policies & Privacy' : 'السياسات والخصوصية'}
        title={(isEn ? cmsPage?.titleEn || cmsPage?.titleAr : cmsPage?.titleAr) || t('nav.privacy')}
        highlight="— BOSLA"
        subtitle={
          (isEn
            ? cmsPage?.seoDescriptionEn || cmsPage?.seoDescriptionAr
            : cmsPage?.seoDescriptionAr) ||
          (isEn
            ? 'Our full commitment to protecting trainee and instructor account privacy and educational data.'
            : 'التزامنا الكامل بأمان حسابات الطلاب والمدربين وحوكمة البيانات التعليمية.')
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
