'use client';

import React from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Handshake } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { BoslaEditorialLink, resolveEditorialHref } from '@/components/live-editor/BoslaEditorialLink';

export interface HomepagePartner {
  id: string;
  nameAr: string;
  nameEn?: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  descriptionAr: string | null;
  descriptionEn?: string | null;
}

export function BoslaPartnersSection({
  partners,
  badgeAr,
  titleAr,
  subtitleAr,
  ctaLabelAr,
  ctaHref = '/partner-apply',
  onSelectSectionInEditor,
}: {
  partners: HomepagePartner[];
  badgeAr?: string;
  titleAr?: string;
  subtitleAr?: string;
  ctaLabelAr?: string;
  ctaHref?: string | null;
  onSelectSectionInEditor?: () => void;
}) {
  const { locale: uiLocale, t } = useI18n();
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const resolvedBadge = badgeAr?.trim() || t('partners.badge');
  const resolvedTitle = titleAr?.trim() || t('partners.title');
  const resolvedSubtitle = subtitleAr?.trim() || t('partners.subtitle');
  const safeHref = (ctaHref ?? '').trim();
  const hasValidHref =
    Boolean(safeHref) &&
    safeHref !== '#' &&
    safeHref !== '#partner-apply' &&
    (/^(\/|https?:\/\/|mailto:|tel:|#[\w-]+)/i.test(safeHref));
  const isHttpsHref = /^https?:\/\//i.test(safeHref);
  const resolvedLabel = ctaLabelAr?.trim() || t('partners.ctaJoin');

  return (
    <section
      id="partners"
      onClick={() => onSelectSectionInEditor?.()}
      style={{
        backgroundColor: 'var(--bosla-navy-primary)',
        backgroundImage: 'var(--bosla-band-partners)',
      }}
      className="relative py-12 sm:py-16 text-[var(--bosla-color-ink)]"
      aria-labelledby="partners-heading"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-8 space-y-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-[58ch] space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
              <Handshake className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
              <span data-bosla-live-field="partners.badge">{resolvedBadge}</span>
            </div>
            <h2
              id="partners-heading"
              data-bosla-live-field="partners.title"
              className="text-[clamp(1.8rem,3.1vw,2.6rem)] font-black leading-[1.28] text-[var(--bosla-color-ink)] bosla-display-font"
            >
              {resolvedTitle}
            </h2>
            <p
              data-bosla-live-field="partners.subtitle"
              className="text-sm sm:text-base leading-[1.78] font-medium text-[var(--bosla-color-ink-muted)]"
            >
              {resolvedSubtitle}
            </p>
          </div>

          <div className="shrink-0">
            {hasValidHref ? (
              <BoslaEditorialLink
                href={safeHref}
                data-testid="partners-cta-btn"
                liveField="partners.ctaLabel"
                linkId="partners.cta"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-6 text-sm font-extrabold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] shadow-sm"
              >
                <span>{resolvedLabel}</span>
                {isHttpsHref ? (
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                )}
              </BoslaEditorialLink>
            ) : (
              <span
                data-testid="partners-cta-unconfigured"
                data-bosla-live-field="partners.ctaLabel"
                data-bosla-link-id="partners.cta"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-4 text-xs font-bold text-[var(--bosla-color-ink-muted)]"
              >
                {resolvedLabel} — {isEn ? 'Destination URL pending admin setup' : 'بانتظار تحديد وجهة الرابط من الإدارة'}
              </span>
            )}
          </div>
        </div>

        {partners && partners.length > 0 && (
          <div
            className={`grid gap-6 ${
              partners.length === 1
                ? 'max-w-xl'
                : partners.length === 2
                  ? 'md:grid-cols-2'
                  : 'md:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {partners.map((partner) => {
              const websiteLinkId = `partners.item.${partner.id}.website`;
              const logoLinkId = `partners.item.${partner.id}.logo`;
              const resolvedWebsite = resolveEditorialHref(
                liveConfig,
                websiteLinkId,
                activeLocale,
                partner.websiteUrl || '',
              );
              const resolvedLogoLink = resolveEditorialHref(
                liveConfig,
                logoLinkId,
                activeLocale,
                '',
              );
              const hasHref = Boolean(
                resolvedWebsite && /^(\/|https?:\/\/|mailto:|tel:|#[\w-]+)/i.test(resolvedWebsite),
              );
              return (
                <article
                  key={partner.id}
                  className="bosla-partner-reveal flex flex-col justify-between gap-5 rounded-3xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-6 transition-colors hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] shadow-[0_18px_36px_-22px_rgba(4,8,28,0.68)]"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                    {partner.logoUrl &&
                      (resolvedLogoLink ? (
                        <BoslaEditorialLink
                          href={resolvedLogoLink}
                          linkId={logoLinkId}
                          onClick={(e) => e.stopPropagation()}
                          className="flex h-20 w-32 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-[#EDEDFD] p-2.5 shadow-sm transition-transform hover:scale-[1.02]"
                        >
                          <img
                            src={partner.logoUrl}
                            alt={partner.nameAr}
                            width={128}
                            height={80}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain"
                          />
                        </BoslaEditorialLink>
                      ) : (
                        <div
                          data-bosla-link-id={logoLinkId}
                          className="flex h-20 w-32 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-[#EDEDFD] p-2.5 shadow-sm"
                        >
                          <img
                            src={partner.logoUrl}
                            alt={partner.nameAr}
                            width={128}
                            height={80}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ))}

                    <div className="space-y-1.5 min-w-0">
                      <h3 className="text-lg font-extrabold leading-[1.4] text-[var(--bosla-color-ink)] bosla-display-font">
                        <bdi>{isEn ? partner.nameEn || partner.nameAr : partner.nameAr}</bdi>
                      </h3>
                      {(isEn ? partner.descriptionEn || partner.descriptionAr : partner.descriptionAr) && (
                        <p className="text-sm leading-[1.7] font-medium text-[var(--bosla-color-ink-muted)]">
                          {isEn ? partner.descriptionEn || partner.descriptionAr : partner.descriptionAr}
                        </p>
                      )}
                    </div>
                  </div>

                  {hasHref && resolvedWebsite && (
                    <div className="border-t border-[var(--bosla-home-divider)] pt-4">
                      <BoslaEditorialLink
                        href={resolvedWebsite}
                        linkId={websiteLinkId}
                        data-testid={`partner-website-link-${partner.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 text-xs sm:text-sm font-extrabold text-[var(--bosla-color-purple-ink)] transition-colors hover:text-[var(--bosla-color-ink)] hover:underline"
                      >
                        <span>{isEn ? 'Visit Official Partner Website' : 'زيارة الموقع الرسمي للشريك'}</span>
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                      </BoslaEditorialLink>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
