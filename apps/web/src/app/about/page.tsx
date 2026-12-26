import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, BookOpen, ShieldCheck, Users } from 'lucide-react';
import { serverApiGet } from '@/lib/api';
import { extractCmsPageParagraphs } from '@/lib/cms-page';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { LiveI18nText } from '@/components/live-editor/LiveI18nText';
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
        badgeKey="aboutPage.heroBadge"
        titleKey="aboutPage.heroTitle"
        title={isEn ? cmsPage?.titleEn || cmsPage?.titleAr : cmsPage?.titleAr}
        highlight="BOSLA Academy"
        subtitleKey="aboutPage.heroSubtitle"
        subtitle={
          isEn
            ? cmsPage?.seoDescriptionEn || cmsPage?.subtitleEn
            : cmsPage?.seoDescriptionAr || cmsPage?.subtitleAr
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
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-bosla-line bg-bosla-deep text-bosla-tealText">
              <BookOpen className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-bosla-ink">
              <LiveI18nText k="aboutPage.card1Title" />
            </h2>
            <p className="text-sm leading-[1.7] text-bosla-muted">
              <LiveI18nText k="aboutPage.card1Desc" />
            </p>
          </Card>
          <Card className="scroll-reveal-up scroll-stagger-2 bosla-card-hover p-6 space-y-2.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-bosla-line bg-bosla-deep text-bosla-tealText">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-bosla-ink">
              <LiveI18nText k="aboutPage.card2Title" />
            </h2>
            <p className="text-sm leading-[1.7] text-bosla-muted">
              <LiveI18nText k="aboutPage.card2Desc" />
            </p>
          </Card>
          <Card className="scroll-reveal-up scroll-stagger-3 bosla-card-hover p-6 space-y-2.5">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-bosla-line bg-bosla-deep text-bosla-success">
              <Award className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-bosla-ink">
              <LiveI18nText k="aboutPage.card3Title" />
            </h2>
            <p className="text-sm leading-[1.7] text-bosla-muted">
              <LiveI18nText k="aboutPage.card3Desc" />
            </p>
          </Card>
        </div>

        <Card className="scroll-reveal-up p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4 border-[#8CA2FF]/40 bg-bosla-deep text-bosla-ink">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-bosla-line bg-bosla-surface text-bosla-tealText">
              <Users className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-bosla-ink">
                <LiveI18nText k="aboutPage.ctaTitle" />
              </h2>
              <p className="text-sm text-bosla-muted mt-1">
                <LiveI18nText k="aboutPage.ctaSubtitle" />
              </p>
            </div>
          </div>
          <Link href="/courses">
            <Button variant="primary">
              <LiveI18nText k="courses.exploreAll" />
            </Button>
          </Link>
        </Card>
      </section>
    </PublicPageLayout>
  );
}
