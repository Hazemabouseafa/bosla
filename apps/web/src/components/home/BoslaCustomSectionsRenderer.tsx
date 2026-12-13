'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, EyeOff, Film, Sparkles } from 'lucide-react';
import type { BoslaLocale, LiveSectionInstance } from '@bosla/shared';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { BoslaEditorialLink, resolveEditorialHref } from '@/components/live-editor/BoslaEditorialLink';
import type { HomepageShowcaseCourse } from './BoslaCoursesShowcase';
import type { LearningPathCardData } from '../catalog/LearningPathCard';

export interface CustomShowcaseDiploma {
  id: string;
  slug: string;
  titleAr: string;
  titleEn?: string | null;
  summaryAr?: string | null;
  summaryEn?: string | null;
  thumbnailUrl?: string | null;
  totalHours?: number;
  priceCents: number;
  isFree?: boolean;
}

function normalizeSafeHref(raw: unknown, fallback = '/courses'): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return fallback;
  if (s.startsWith('/') || s.startsWith('#')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function normalizeSafeMediaSrc(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return fallback;
  if (s.startsWith('/')) return s;
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function pickField(
  data: Record<string, any>,
  base: string,
  locale: BoslaLocale,
  fallback = '',
): string {
  const ar = typeof data[`${base}Ar`] === 'string' ? data[`${base}Ar`] : '';
  const en = typeof data[`${base}En`] === 'string' ? data[`${base}En`] : '';
  if (locale === 'en') return en.trim() || ar.trim() || fallback;
  return ar.trim() || fallback;
}

export function BoslaCustomSectionBlock({
  section,
  market = 'eg',
  courses = [],
  learningPaths = [],
  diplomas = [],
  onEditorSelect,
  editorActive = false,
  isHiddenPreview = false,
}: {
  section: LiveSectionInstance;
  market?: 'eg' | 'international';
  courses?: HomepageShowcaseCourse[];
  learningPaths?: LearningPathCardData[];
  diplomas?: CustomShowcaseDiploma[];
  onEditorSelect?: (sectionId: string) => void;
  editorActive?: boolean;
  isHiddenPreview?: boolean;
}) {
  const { locale: uiLocale, formatEgp } = useI18n();
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();
  const activeLocale: BoslaLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const d = (section.data || {}) as Record<string, any>;

  const badge = pickField(d, 'badge', activeLocale);
  const title = pickField(d, 'title', activeLocale);
  const subtitle = pickField(d, 'subtitle', activeLocale);
  const body = pickField(d, 'body', activeLocale);
  const ctaLabel = pickField(d, 'ctaLabel', activeLocale);
  const ctaLinkId = `sections.${section.id}.cta`;
  const ctaHref = resolveEditorialHref(
    liveConfig,
    ctaLinkId,
    activeLocale,
    normalizeSafeHref(d.ctaHref, '/courses'),
  );

  const wrapProps = {
    id: section.id,
    dir: isEn ? ('ltr' as const) : ('rtl' as const),
    'data-bosla-section': section.id,
    'data-bosla-section-label': title || section.id,
    'data-testid': `custom-section-${section.id}`,
    onClick: () => {
      if (editorActive) onEditorSelect?.(section.id);
    },
  };

  const renderCtaLink = (
    label: string,
    href: string,
    variant: 'primary' | 'secondary' = 'primary',
    linkId = ctaLinkId,
    liveField?: string,
  ) => {
    if (!label.trim()) return null;
    const cls =
      variant === 'primary'
        ? 'inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(94,34,220,0.7)] hover:bg-[var(--bosla-color-purple-deep)] transition-colors'
        : 'inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-navy-deep)] px-5 py-2.5 text-sm font-bold text-[var(--bosla-color-ink)] hover:border-[var(--bosla-color-purple-ink)] transition-colors';

    return (
      <BoslaEditorialLink
        href={href}
        linkId={linkId}
        liveField={liveField}
        className={cls}
      >
        <span>{label}</span>
        <ArrowIcon className="h-4 w-4" aria-hidden="true" />
      </BoslaEditorialLink>
    );
  };

  const renderInner = () => {
    if (section.type === 'text_block') {
      const centered = d.align === 'center';
      return (
        <div className="bosla-stage bosla-section-y">
          <div
            className={`mx-auto max-w-4xl rounded-3xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)]/90 p-7 sm:p-10 space-y-4 ${
              centered ? 'text-center items-center flex flex-col' : 'text-start'
            }`}
          >
            {badge && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bosla-color-purple-ink)]/35 bg-[var(--bosla-color-purple-royal)]/20 px-3 py-1 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {badge}
              </span>
            )}
            {title && (
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] leading-tight bosla-display-font">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-base sm:text-lg font-semibold text-[var(--bosla-color-ink)] leading-relaxed">
                {subtitle}
              </p>
            )}
            {body && (
              <p className="text-sm sm:text-base text-[var(--bosla-color-ink-muted)] leading-relaxed whitespace-pre-line">
                {body}
              </p>
            )}
            {ctaLabel && <div className="pt-2">{renderCtaLink(ctaLabel, ctaHref)}</div>}
          </div>
        </div>
      );
    }

    if (section.type === 'media_text') {
      const imgUrl = normalizeSafeMediaSrc(
        d.imageUrl,
        '/images/homepage-threshold/hero-scene1-desktop.webp',
      );
      const altText = pickField(d, 'alt', activeLocale, title || 'BOSLA Academy');
      const imgFirst = d.imageSide === 'start';
      const imageLinkId = `sections.${section.id}.imageLink`;
      const imageLinkHref = resolveEditorialHref(
        liveConfig,
        imageLinkId,
        activeLocale,
        typeof d.linkHref === 'string' ? d.linkHref.trim() : '',
      );
      const imgNode = (
        <img
          src={imgUrl}
          alt={altText}
          loading="lazy"
          className="aspect-[16/10] w-full object-cover"
        />
      );
      return (
        <div className="bosla-stage bosla-section-y">
          <div className="grid items-center gap-8 lg:grid-cols-12 rounded-3xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-6 sm:p-9">
            <div
              className={`lg:col-span-6 space-y-4 ${imgFirst ? 'lg:order-2' : 'lg:order-1'}`}
            >
              {badge && (
                <span className="inline-flex items-center rounded-full border border-[var(--bosla-color-purple-ink)]/35 bg-[var(--bosla-color-purple-royal)]/20 px-3 py-1 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                  {badge}
                </span>
              )}
              {title && (
                <h2 className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] leading-tight bosla-display-font">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-sm sm:text-base font-semibold text-[var(--bosla-color-ink)] leading-relaxed">
                  {subtitle}
                </p>
              )}
              {body && (
                <p className="text-sm text-[var(--bosla-color-ink-muted)] leading-relaxed whitespace-pre-line">
                  {body}
                </p>
              )}
              {ctaLabel && <div className="pt-1">{renderCtaLink(ctaLabel, ctaHref)}</div>}
            </div>
            <div
              className={`lg:col-span-6 ${imgFirst ? 'lg:order-1' : 'lg:order-2'}`}
            >
              {imageLinkHref ? (
                <BoslaEditorialLink
                  href={imageLinkHref}
                  linkId={imageLinkId}
                  className="block overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[#080F3A] transition-opacity hover:opacity-95"
                >
                  {imgNode}
                </BoslaEditorialLink>
              ) : (
                <div
                  data-bosla-link-id={imageLinkId}
                  className="overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[#080F3A]"
                >
                  {imgNode}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (section.type === 'gallery') {
      const items: Array<{ imageUrl?: string; captionAr?: string; captionEn?: string; linkHref?: string }> =
        Array.isArray(d.items) ? d.items : [];
      return (
        <div className="bosla-stage bosla-section-y space-y-6">
          <div className="max-w-2xl space-y-2">
            {badge && (
              <span className="inline-flex items-center rounded-full border border-[var(--bosla-color-purple-ink)]/35 bg-[var(--bosla-color-purple-royal)]/20 px-3 py-1 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                {badge}
              </span>
            )}
            {title && (
              <h2 className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] bosla-display-font">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-sm text-[var(--bosla-color-ink-muted)]">{subtitle}</p>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, idx) => {
              const src = normalizeSafeMediaSrc(
                item.imageUrl,
                '/images/homepage-threshold/scene2-lab-core.webp',
              );
              const caption = isEn
                ? item.captionEn || item.captionAr || ''
                : item.captionAr || '';
              const itemLinkId = `sections.${section.id}.items.${idx}.link`;
              const itemHref = resolveEditorialHref(
                liveConfig,
                itemLinkId,
                activeLocale,
                typeof item.linkHref === 'string' ? item.linkHref.trim() : '',
              );
              const cardContent = (
                <>
                  <img
                    src={src}
                    alt={caption || title || 'Gallery photo'}
                    loading="lazy"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  {caption && (
                    <figcaption className="px-4 py-3 text-xs font-bold text-[var(--bosla-color-ink)]">
                      {caption}
                    </figcaption>
                  )}
                </>
              );
              return (
                <figure
                  key={idx}
                  data-bosla-link-id={!itemHref ? itemLinkId : undefined}
                  className="overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)]"
                >
                  {itemHref ? (
                    <BoslaEditorialLink href={itemHref} linkId={itemLinkId} className="block">
                      {cardContent}
                    </BoslaEditorialLink>
                  ) : (
                    cardContent
                  )}
                </figure>
              );
            })}
          </div>
          {ctaLabel && <div>{renderCtaLink(ctaLabel, ctaHref)}</div>}
        </div>
      );
    }

    if (section.type === 'video') {
      const videoSrc = normalizeSafeMediaSrc(
        d.videoUrl,
        '/videos/bosla-door-hero-desktop.mp4?v=20261202',
      );
      const posterSrc = normalizeSafeMediaSrc(
        d.posterUrl,
        '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
      );
      return (
        <div className="bosla-stage bosla-section-y space-y-6">
          <div className="grid items-center gap-8 lg:grid-cols-12 rounded-3xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-6 sm:p-9">
            <div className="lg:col-span-5 space-y-3">
              {badge && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bosla-color-purple-ink)]/35 bg-[var(--bosla-color-purple-royal)]/20 px-3 py-1 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  {badge}
                </span>
              )}
              {title && (
                <h2 className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] bosla-display-font">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-sm text-[var(--bosla-color-ink-muted)] leading-relaxed">
                  {subtitle}
                </p>
              )}
              {ctaLabel && <div className="pt-2">{renderCtaLink(ctaLabel, ctaHref)}</div>}
            </div>
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[#050920]">
                <video
                  controls
                  playsInline
                  preload="metadata"
                  poster={posterSrc}
                  className="aspect-video w-full object-cover"
                >
                  <source src={videoSrc} type="video/mp4" />
                </video>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (section.type === 'cta') {
      const pLabel = pickField(d, 'primaryLabel', activeLocale, isEn ? 'Get Started' : 'إنشاء حساب');
      const pLinkId = `sections.${section.id}.primaryCta`;
      const pHref = resolveEditorialHref(
        liveConfig,
        pLinkId,
        activeLocale,
        normalizeSafeHref(d.primaryHref, '/register'),
      );
      const sLabel = pickField(d, 'secondaryLabel', activeLocale);
      const sLinkId = `sections.${section.id}.secondaryCta`;
      const sHref = resolveEditorialHref(
        liveConfig,
        sLinkId,
        activeLocale,
        normalizeSafeHref(d.secondaryHref, '/pricing'),
      );
      return (
        <div className="bosla-stage bosla-section-y">
          <div className="bosla-preserve-dark rounded-3xl border border-[var(--bosla-color-purple-ink)]/30 bg-gradient-to-br from-[#142660] via-[#0C1444] to-[#23076E] p-8 sm:p-12 text-center space-y-4 shadow-[0_24px_60px_-25px_rgba(94,34,220,0.55)]">
            {badge && (
              <span className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-3.5 py-1 text-xs font-extrabold text-[#D8CEFF]">
                {badge}
              </span>
            )}
            {title && (
              <h2 className="mx-auto max-w-2xl text-2xl sm:text-4xl font-black text-white bosla-display-font leading-tight">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mx-auto max-w-2xl text-sm sm:text-base text-[#C2C9EC] leading-relaxed">
                {subtitle}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {renderCtaLink(pLabel, pHref, 'primary', pLinkId)}
              {sLabel && renderCtaLink(sLabel, sHref, 'secondary', sLinkId)}
            </div>
          </div>
        </div>
      );
    }

    if (section.type === 'catalog_showcase') {
      const srcType = typeof d.sourceType === 'string' ? d.sourceType : 'all';
      const maxItems = Math.min(6, Math.max(1, Number(d.maxItems) || 6));

      type CardRow = {
        key: string;
        kindLabel: string;
        href: string;
        name: string;
        desc?: string | null;
        priceLabel: string;
        thumb?: string | null;
      };

      const cards: CardRow[] = [];
      if (srcType === 'all' || srcType === 'courses') {
        for (const c of courses) {
          let priceLabel = isEn ? 'Free' : 'مجاني';
          if (!c.isFree) {
            if (market === 'international') {
              priceLabel = c.internationalPriceCents != null && c.internationalPriceCents > 0
                ? new Intl.NumberFormat('en-US', {
                    style: 'currency',
                    currency: 'USD',
                    minimumFractionDigits: c.internationalPriceCents % 100 === 0 ? 0 : 2,
                    maximumFractionDigits: c.internationalPriceCents % 100 === 0 ? 0 : 2,
                  }).format(c.internationalPriceCents / 100)
                : isEn
                  ? 'Contact us'
                  : 'تواصل معنا';
            } else {
              priceLabel = formatEgp(c.priceCents);
            }
          }
          cards.push({
            key: `course:${c.id}`,
            kindLabel: isEn ? 'Course' : 'كورس تدريبي',
            href: `/courses/${c.slug}`,
            name: isEn ? c.titleEn || c.titleAr : c.titleAr,
            desc: c.category ? (isEn ? c.category.nameEn || c.category.nameAr : c.category.nameAr) : null,
            priceLabel,
            thumb: c.thumbnailUrl,
          });
        }
      }
      if (srcType === 'all' || srcType === 'paths') {
        for (const lp of learningPaths) {
          const lpAny = lp as any;
          cards.push({
            key: `path:${lp.id}`,
            kindLabel: isEn ? 'Learning Path' : 'مسار تعليمي',
            href: `/learning-paths/${lp.slug}`,
            name: isEn ? lpAny.titleEn || lp.titleAr : lp.titleAr,
            desc: isEn
              ? lpAny.subtitleEn || lpAny.descriptionEn || lp.subtitleAr || lp.descriptionAr
              : lp.subtitleAr || lp.descriptionAr,
            priceLabel: lpAny.isFree
              ? isEn
                ? 'Free'
                : 'مجاني'
              : Number(lpAny.priceCents) > 0
                ? formatEgp(Number(lpAny.priceCents))
                : isEn
                  ? 'Included'
                  : 'مسار متدرج',
            thumb: lp.thumbnailUrl,
          });
        }
      }
      if (srcType === 'all' || srcType === 'diplomas') {
        for (const dp of diplomas) {
          cards.push({
            key: `diploma:${dp.id}`,
            kindLabel: isEn ? 'Diploma' : 'دبلومة مهنية',
            href: `/diplomas/${dp.slug}`,
            name: isEn ? dp.titleEn || dp.titleAr : dp.titleAr,
            desc: isEn ? dp.summaryEn || dp.summaryAr : dp.summaryAr,
            priceLabel: dp.isFree ? (isEn ? 'Free' : 'مجاني') : formatEgp(dp.priceCents),
            thumb: dp.thumbnailUrl,
          });
        }
      }

      const displayed = cards.slice(0, maxItems);
      if (displayed.length === 0 && !editorActive) return null;

      return (
        <div className="bosla-stage bosla-section-y space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              {badge && (
                <span className="inline-flex items-center rounded-full border border-[var(--bosla-color-purple-ink)]/35 bg-[var(--bosla-color-purple-royal)]/20 px-3 py-1 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                  {badge}
                </span>
              )}
              {title && (
                <h2 className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] bosla-display-font">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="text-sm text-[var(--bosla-color-ink-muted)]">{subtitle}</p>
              )}
            </div>
            {ctaLabel && renderCtaLink(ctaLabel, ctaHref, 'secondary')}
          </div>

          <div className="flex flex-wrap items-stretch justify-center gap-5">
            {displayed.map((card) => (
              <Link
                key={card.key}
                href={card.href}
                className="group flex w-full sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)] overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] transition-colors hover:border-[var(--bosla-home-border-strong)] flex-col"
              >
                {card.thumb && (
                  <img
                    src={card.thumb}
                    alt={card.name}
                    loading="lazy"
                    className="aspect-[16/9] w-full object-cover"
                  />
                )}
                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <span className="inline-block rounded-full bg-[var(--bosla-color-purple-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--bosla-color-purple-ink)]">
                      {card.kindLabel}
                    </span>
                    <h3 className="text-base font-extrabold text-[var(--bosla-color-ink)] group-hover:text-[var(--bosla-color-purple-ink)] transition-colors">
                      {card.name}
                    </h3>
                    {card.desc && (
                      <p className="text-xs text-[var(--bosla-color-ink-muted)] line-clamp-2">
                        {card.desc}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--bosla-home-divider)] pt-2.5 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                    <span className="tabular-nums">{card.priceLabel}</span>
                    <span className="inline-flex items-center gap-1">
                      {isEn ? 'Details' : 'التفاصيل'}
                      <ArrowIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  const inner = renderInner();
  if (!inner) return null;

  return (
    <section
      {...wrapProps}
      className={`relative bosla-band-a border-t border-[var(--bosla-home-divider)] ${
        isHiddenPreview
          ? 'opacity-55 outline-2 outline-dashed outline-[#F5B94A]/70 -outline-offset-4'
          : ''
      } ${editorActive ? 'cursor-pointer' : ''}`}
    >
      {isHiddenPreview && (
        <div className="pointer-events-none sticky top-16 z-30 flex justify-center pt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B94A] px-3 py-1 text-[11px] font-extrabold text-[#080F3A] shadow-md">
            <EyeOff className="h-3.5 w-3.5" />
            {isEn ? 'Hidden from visitors' : 'قسم مخفي عن الزوار (معاينة المحرر فقط)'}
          </span>
        </div>
      )}
      {inner}
    </section>
  );
}
