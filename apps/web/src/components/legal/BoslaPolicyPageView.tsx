'use client';

import React, { useMemo } from 'react';
import {
  formatBoslaPolicyBody,
  getBoslaPolicySpec,
  parseBoslaPolicyBody,
  type BoslaLocale,
  type BoslaPolicySlug,
} from '@bosla/shared';
import { PageHero } from '@/components/layout/PageHero';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { AlertBanner, Card } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';

interface PolicyPageViewProps {
  slug: BoslaPolicySlug;
  badgeKey: string;
  subtitleKey: string;
  initialCmsPage: any | null;
  initialLiveLayout: any | null;
}

export function BoslaPolicyPageView({
  slug,
  badgeKey,
  subtitleKey,
  initialCmsPage,
  initialLiveLayout,
}: PolicyPageViewProps) {
  const { locale, t } = useI18n();
  const { liveConfig, liveLayoutMeta, editorContentLocale } = useBoslaLiveTheme();

  const activeLocale: BoslaLocale = editorContentLocale ?? locale;
  const activeIsEn = activeLocale === 'en';
  const activeDir = activeIsEn ? 'ltr' : 'rtl';
  const spec = useMemo(() => getBoslaPolicySpec(slug), [slug]);

  const useClientLiveConfig = Boolean(
    editorContentLocale !== null || liveLayoutMeta?.pageKey === slug,
  );
  const resolvedPolicyConfig =
    (useClientLiveConfig ? liveConfig?.policyContent : null) ??
    initialLiveLayout?.layout?.policyContent ??
    initialLiveLayout?.config?.policyContent ??
    null;

  const cmsSec =
    initialCmsPage?.sections &&
    typeof initialCmsPage.sections === 'object' &&
    !Array.isArray(initialCmsPage.sections)
      ? (initialCmsPage.sections as Record<string, any>)
      : {};

  const resolvedTitle = activeIsEn
    ? String(resolvedPolicyConfig?.titleEn || initialCmsPage?.titleEn || spec.titleEn).trim()
    : String(resolvedPolicyConfig?.titleAr || initialCmsPage?.titleAr || spec.titleAr).trim();

  const resolvedBodyRaw = activeIsEn
    ? String(
        resolvedPolicyConfig?.bodyEn ||
          cmsSec.bodyEn ||
          formatBoslaPolicyBody(slug, 'en'),
      ).trim()
    : String(
        resolvedPolicyConfig?.bodyAr ||
          cmsSec.bodyAr ||
          formatBoslaPolicyBody(slug, 'ar'),
      ).trim();

  const enReviewStatus =
    resolvedPolicyConfig?.enReviewStatus === 'PUBLISHED' || cmsSec.enReviewStatus === 'PUBLISHED'
      ? 'PUBLISHED'
      : 'PENDING_REVIEW';

  const parsed = useMemo(() => parseBoslaPolicyBody(resolvedBodyRaw), [resolvedBodyRaw]);

  const subtitleOverride = activeIsEn
    ? initialCmsPage?.seoDescriptionEn
    : initialCmsPage?.seoDescriptionAr;

  const translatedNotice = t('legal.draftTranslationNotice');
  const enLegalNotice = /[\u0600-\u06FF]/.test(translatedNotice)
    ? 'Legal Notice: This English version is a draft convenience translation pending formal legal counsel review; the original Arabic version remains legally authoritative.'
    : translatedNotice;

  return (
    <div dir={activeDir} lang={activeLocale}>
      <PageHero
        badgeKey={badgeKey}
        title={resolvedTitle}
        titleLiveField="policyContent.title"
        subtitleKey={subtitleOverride ? undefined : subtitleKey}
        subtitle={subtitleOverride || undefined}
        instant
      />

      <section className="mx-auto max-w-4xl px-4 py-10 sm:py-12 sm:px-6 space-y-6">
        {activeIsEn && enReviewStatus !== 'PUBLISHED' && (
          <AlertBanner tone="warning" data-testid="legal-draft-translation-notice">
            {enLegalNotice}
          </AlertBanner>
        )}

        <Card
          data-testid={`policy-content-card-${slug}`}
          data-bosla-live-field="policyContent.body"
          className="p-6 sm:p-8 text-start text-bosla-ink border-[#8CA2FF]/20 bg-[#0B1440]/92"
        >
          <article className="max-w-[68ch] space-y-6">
            {parsed.clauses.length > 0 && (
              <ul
                data-testid={`policy-clauses-list-${slug}`}
                className="list-disc ps-6 space-y-3.5 text-sm sm:text-base leading-[1.85] text-[#EDEDFD] text-pretty [overflow-wrap:anywhere]"
              >
                {parsed.clauses.map((clause, idx) => (
                  <li key={`${idx}:${clause.slice(0, 24)}`}>{clause}</li>
                ))}
              </ul>
            )}

            {parsed.paragraphs.length > 0 && (
              <div
                data-testid={`policy-paragraphs-${slug}`}
                className="space-y-4 text-sm sm:text-base leading-[1.85] text-[#EDEDFD] text-pretty [overflow-wrap:anywhere]"
              >
                {parsed.paragraphs.map((paragraph, idx) => (
                  <p key={`${idx}:${paragraph.slice(0, 24)}`}>{paragraph}</p>
                ))}
              </div>
            )}

            {(parsed.metaHeading || parsed.metaLines.length > 0) && (
              <div
                data-testid={`policy-business-meta-${slug}`}
                className="mt-6 border-t border-[#8CA2FF]/20 pt-5 space-y-1.5 text-sm leading-[1.8] text-[#C2C9EC]"
              >
                {parsed.metaHeading && (
                  <p className="font-bold text-[#EDEDFD]">{parsed.metaHeading}</p>
                )}
                {parsed.metaLines.map((line, idx) => (
                  <p key={`${idx}:${line}`}>{line}</p>
                ))}
              </div>
            )}
          </article>
        </Card>
      </section>
    </div>
  );
}
