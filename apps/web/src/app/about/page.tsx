import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, Compass, ShieldCheck, Users } from 'lucide-react';
import { serverApiGet } from '@/lib/api';
import { extractCmsPageParagraphs } from '@/lib/cms-page';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { Button, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getRequestI18n();
  return buildLocalizedPageMetadata({
    locale,
    pathname: '/about',
    titleAr: 'عن أكاديمية بوصلة — BOSLA Academy',
    titleEn: 'About BOSLA Academy',
    descriptionAr:
      'جسر علمي وتطبيقي ينقل طلاب الطب البيطري والزراعة والخريجين إلى الاحتراف الميداني.',
    descriptionEn:
      'A practical training academy bridging veterinary and agricultural students toward field leadership.',
  });
}

export default async function AboutPage() {
  const [{ locale, isEn }, cmsPage] = await Promise.all([
    getRequestI18n(),
    serverApiGet<any>('/catalog/pages/about'),
  ]);
  const customParagraphs = extractCmsPageParagraphs(cmsPage, [], locale);

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'From Student to Field Leader' : 'من الطالب إلى المدير'}
        title={(isEn ? cmsPage?.titleEn || cmsPage?.titleAr : cmsPage?.titleAr) || (isEn ? 'About' : 'عن أكاديمية بوصلة —')}
        highlight="BOSLA Academy"
        subtitle={
          (isEn
            ? cmsPage?.seoDescriptionEn || cmsPage?.subtitleEn
            : cmsPage?.seoDescriptionAr || cmsPage?.subtitleAr) ||
          (isEn
            ? 'An applied scientific bridge equipping veterinary and agriculture graduates and engineers for practical field execution and management.'
            : 'جسر علمي وتطبيقي ينقل طلاب الطب البيطري والزراعة والخريجين والمهندسين إلى مستوى الاحتراف الميداني والقيادة الإدارية.')
        }
      />

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-8">
        {customParagraphs.length > 0 && (
          <Card className="p-6 sm:p-8 space-y-4 text-sm leading-relaxed text-bosla-ink">
            {customParagraphs.map((text, idx) => (
              <p key={idx}>{text}</p>
            ))}
          </Card>
        )}
        <div className="grid gap-6 sm:grid-cols-3">
          <Card className="scroll-reveal-up scroll-stagger-1 bosla-card-hover p-6 space-y-2.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#22307A] bg-[#0B1440] text-[#8CA2FF]">
              <Compass className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-[#EEF0FF]">
              {isEn ? 'Real Field Curriculum' : 'منهج تطبيقي حقيقي'}
            </h2>
            <p className="text-sm leading-[1.7] text-[#A9B1E0]">
              {isEn
                ? 'Lessons filmed inside real farms and feed mills with actionable checklists and feed-formulation sheets.'
                : 'دروس مصورة من داخل المزارع ومصانع الأعلاف مع ملفات تشغيلية وحسابات علائق حقيقية.'}
            </p>
          </Card>
          <Card className="scroll-reveal-up scroll-stagger-2 bosla-card-hover p-6 space-y-2.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#22307A] bg-[#0B1440] text-[#8CA2FF]">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-[#EEF0FF]">
              {isEn ? 'Modern Security & Continuity' : 'حماية وأمان حديث'}
            </h2>
            <p className="text-sm leading-[1.7] text-[#A9B1E0]">
              {isEn
                ? 'Fast device-passkey & OAuth login keeping your learning progress and verified credentials secure anytime.'
                : 'تسجيل دخول سريع وآمن لحسابك مع حفظ كامل لتقدمك التعليمي وشهاداتك المعتمدة في أي وقت.'}
            </p>
          </Card>
          <Card className="scroll-reveal-up scroll-stagger-3 bosla-card-hover p-6 space-y-2.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#22307A] bg-[#0B1440] text-[#77E2B5]">
              <Award className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-[#EEF0FF]">
              {isEn ? 'Verified Tracks & Credentials' : 'مسارات وشهادات موثقة'}
            </h2>
            <p className="text-sm leading-[1.7] text-[#A9B1E0]">
              {isEn
                ? 'Every issued certificate includes a public verification code for clinics, farms, and employers.'
                : 'كل شهادة تصدرها المنصة مزودة برمز تحقق علني للشركات وأصحاب الأعمال.'}
            </p>
          </Card>
        </div>

        <Card className="scroll-reveal-up p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4 border-[#8CA2FF]/40 bg-[#0B1440] text-[#EEF0FF]">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#22307A] bg-[#0F1A4A] text-[#8CA2FF]">
              <Users className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-[#EEF0FF]">
                {isEn
                  ? 'Connect with BOSLA’s Veterinary & Agribusiness Community'
                  : 'تواصل مع مجتمع الكوادر البيطرية والداجنة في بوصلة'}
              </h2>
              <p className="text-sm text-[#A9B1E0] mt-1">
                {isEn
                  ? 'Explore our specialized courses or select an all-access membership plan today.'
                  : 'ابدأ باستعراض الكورسات أو اختر باقة العضوية الشاملة اليوم.'}
              </p>
            </div>
          </div>
          <Link href="/courses">
            <Button variant="primary">{isEn ? 'Browse Courses' : 'تصفح الكورسات'}</Button>
          </Link>
        </Card>
      </section>
    </PublicPageLayout>
  );
}
