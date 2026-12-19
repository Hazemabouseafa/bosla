'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  Layers,
  RefreshCw,
  Route,
} from 'lucide-react';
import { apiFetch, difficultyLabelAr } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { BoslaEditorialLink, resolveEditorialHref } from '@/components/live-editor/BoslaEditorialLink';
import type { LearningPathCardData } from '@/components/catalog/LearningPathCard';
import type { HomepagePartner } from './BoslaPartnersSection';
import type { HeroCollectionTarget } from './BoslaHeroEditorial';

export interface HomepageShowcaseCourse {
  id: string;
  slug: string;
  isFree: boolean;
  priceCents: number;
  internationalPriceCents?: number | null;
  currency: string;
  includedInMembership: boolean;
  allowIndividualPurchase: boolean;
  difficulty: string;
  deliveryMode: string;
  featuredOrder: number | null;
  publishedAt: string | null;
  coverFocalX?: number | null;
  coverFocalY?: number | null;
  coverFitMode?: string | null;
  category: { id: string; slug: string; nameAr: string; nameEn?: string | null } | null;
  instructor: {
    id: string;
    fullName: string;
    headlineAr: string | null;
    headlineEn?: string | null;
    avatarUrl: string | null;
  };
  titleAr: string;
  titleEn?: string | null;
  subtitleAr: string | null;
  subtitleEn?: string | null;
  thumbnailUrl: string | null;
  durationMinutes: number;
  lessonCount: number;
}

export interface HomepageDiplomaItem {
  id: string;
  slug: string;
  titleAr: string;
  titleEn?: string | null;
  descriptionAr: string;
  descriptionEn?: string | null;
  totalHours: number;
  thumbnailUrl: string | null;
  coverFocalX?: number | null;
  coverFocalY?: number | null;
  coverFitMode?: string | null;
  courses?: Array<{
    id: string;
    course?: {
      slug?: string;
      publishedVersion?: {
        titleAr: string;
        titleEn?: string | null;
      } | null;
    };
  }>;
}

export interface HomepageCoursesPayload {
  courses: HomepageShowcaseCourse[];
  categories: Array<{ id: string; slug: string; nameAr: string; nameEn?: string | null }>;
  partners?: HomepagePartner[];
  stats: {
    publishedCoursesCount: number;
    activeInstructorsCount: number;
  };
}

interface UnifiedMarqueeItem {
  uid: string;
  kind: 'course' | 'path' | 'diploma';
  href: string;
  titleAr: string;
  subtitleAr: string | null;
  thumbnailUrl: string;
  coverFocalX: number;
  coverFocalY: number;
  coverFitMode: string;
  primaryBadgeAr: string;
  accessLabelAr: string;
  accessTone: 'free' | 'membership' | 'paid' | 'program';
  durationLabelAr: string;
  secondaryMetaAr: string;
  footerNameAr: string;
  footerAvatarUrl: string | null;
}

function formatUsdCoursePrice(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

function formatCourseAccessLabel(
  course: HomepageShowcaseCourse,
  isEn: boolean,
  fmtEgp: (cents: number) => string,
  market: 'eg' | 'international',
): {
  label: string;
  tone: 'free' | 'membership' | 'paid';
} {
  if (course.isFree) {
    return { label: isEn ? 'Free Access' : 'مجاني بالكامل', tone: 'free' };
  }
  const international = market === 'international';
  const activePrice = international ? course.internationalPriceCents : course.priceCents;
  const formattedPrice =
    activePrice != null && activePrice > 0
      ? international
        ? formatUsdCoursePrice(activePrice)
        : fmtEgp(activePrice)
      : null;

  if (course.includedInMembership === false) {
    if (formattedPrice) {
      return {
        label: `${isEn ? 'Standalone' : 'شراء منفرد'} · ${formattedPrice}`,
        tone: 'paid',
      };
    }
    return {
      label: international
        ? isEn
          ? 'Contact us for pricing'
          : 'تواصل معنا لمعرفة السعر'
        : isEn
          ? 'Not in Membership'
          : 'خارج العضوية',
      tone: 'paid',
    };
  }
  if (course.allowIndividualPurchase !== false && formattedPrice) {
    return {
      label: isEn
        ? `Membership or ${formattedPrice}`
        : `ضمن العضوية أو ${formattedPrice}`,
      tone: 'membership',
    };
  }
  return {
    label: isEn ? 'Included in Membership' : 'متاح ضمن العضوية',
    tone: 'membership',
  };
}

export function BoslaCoursesShowcase({
  market = 'eg',
  initialData,
  initialFailed,
  learningPaths = [],
  diplomas = [],
  featuredCourseIds = [],
  badgeAr,
  titleAr,
  subtitleAr,
  ctaLabelAr,
  coursesTabAr,
  pathsTabAr,
  diplomasTabAr,
  editorActive = false,
}: {
  market?: 'eg' | 'international';
  initialData: HomepageCoursesPayload | null;
  initialFailed: boolean;
  learningPaths?: LearningPathCardData[];
  diplomas?: HomepageDiplomaItem[];
  featuredCourseIds?: string[];
  badgeAr?: string | null;
  titleAr?: string | null;
  subtitleAr?: string | null;
  ctaLabelAr?: string | null;
  coursesTabAr?: string | null;
  pathsTabAr?: string | null;
  diplomasTabAr?: string | null;
  editorActive?: boolean;
  motionPaused?: boolean;
  collectionTab?: HeroCollectionTarget;
  onCollectionTabChange?: (tab: HeroCollectionTarget) => void;
}) {
  const { locale: uiLocale, formatEgp, formatNumber, formatDuration, t } = useI18n();
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const [data, setData] = useState<HomepageCoursesPayload | null>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialFailed && !initialData);

  const handleRetry = async () => {
    setLoading(true);
    setError(false);
    try {
      const fresh = await apiFetch<HomepageCoursesPayload>('/catalog/homepage-courses');
      setData(fresh);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const courses = useMemo(() => {
    const base = data?.courses ?? [];
    if (!featuredCourseIds || featuredCourseIds.length === 0) return base;
    return [...base].sort((a, b) => {
      const ia = featuredCourseIds.indexOf(a.id);
      const ib = featuredCourseIds.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });
  }, [data, featuredCourseIds]);

  // Unified slow-marquee items (real published Courses + Learning Paths + Diplomas — no category filtering!)
  const marqueeItems = useMemo<UnifiedMarqueeItem[]>(() => {
    const out: UnifiedMarqueeItem[] = [];
    const seen = new Set<string>();

    for (const c of courses) {
      if (!c.slug || seen.has(`course:${c.slug}`)) continue;
      seen.add(`course:${c.slug}`);
      const access = formatCourseAccessLabel(c, isEn, formatEgp, market);
      out.push({
        uid: `course:${c.id}`,
        kind: 'course',
        href: `/courses/${c.slug}`,
        titleAr: isEn ? c.titleEn || c.titleAr : c.titleAr,
        subtitleAr: isEn ? c.subtitleEn || c.subtitleAr : c.subtitleAr,
        thumbnailUrl: c.thumbnailUrl || '/images/brand/course-biosecurity.webp',
        coverFocalX: c.coverFocalX ?? 50,
        coverFocalY: c.coverFocalY ?? 50,
        coverFitMode: c.coverFitMode ?? 'COVER',
        primaryBadgeAr: c.category
          ? isEn
            ? c.category.nameEn || c.category.nameAr
            : c.category.nameAr
          : isEn
            ? 'Applied Course'
            : 'كورس تطبيقي',
        accessLabelAr: access.label,
        accessTone: access.tone,
        durationLabelAr: formatDuration(c.durationMinutes),
        secondaryMetaAr: `${formatNumber(c.lessonCount)} ${isEn ? 'lessons' : 'درس'}`,
        footerNameAr: c.instructor.fullName,
        footerAvatarUrl: c.instructor.avatarUrl || '/images/brand/instructor-1.webp',
      });
    }

    for (const p of learningPaths) {
      if (!p.slug || seen.has(`path:${p.slug}`)) continue;
      seen.add(`path:${p.slug}`);
      const totalMinutes = (p.courses ?? []).reduce(
        (sum, item) => sum + (item.course?.publishedVersion?.durationMinutes ?? 0),
        0,
      );
      const totalHours = Math.max(1, Math.round(totalMinutes / 60));
      out.push({
        uid: `path:${p.id}`,
        kind: 'path',
        href: `/learning-paths/${p.slug}`,
        titleAr: isEn ? (p as any).titleEn || p.titleAr : p.titleAr,
        subtitleAr: isEn
          ? (p as any).subtitleEn || (p as any).descriptionEn || p.subtitleAr || p.descriptionAr
          : p.subtitleAr || p.descriptionAr,
        thumbnailUrl: p.thumbnailUrl || '/images/brand/track-poultry.webp',
        coverFocalX: p.coverFocalX ?? 50,
        coverFocalY: p.coverFocalY ?? 50,
        coverFitMode: p.coverFitMode ?? 'COVER',
        primaryBadgeAr: isEn ? 'Learning Path' : 'مسار تعليمي',
        accessLabelAr: isEn ? 'Structured Path' : 'مسار متدرج',
        accessTone: 'program',
        durationLabelAr: `${formatNumber(totalHours)} ${t('common.hoursShort')}`,
        secondaryMetaAr: `${formatNumber(p.courses?.length ?? 0)} ${isEn ? 'courses' : 'كورسات'}`,
        footerNameAr: isEn ? 'BOSLA Applied Path' : 'مسار بوصلة التطبيقي',
        footerAvatarUrl: null,
      });
    }

    for (const d of diplomas) {
      if (!d.slug || seen.has(`diploma:${d.slug}`)) continue;
      seen.add(`diploma:${d.slug}`);
      out.push({
        uid: `diploma:${d.id}`,
        kind: 'diploma',
        href: `/diplomas/${d.slug}`,
        titleAr: isEn ? d.titleEn || d.titleAr : d.titleAr,
        subtitleAr: isEn ? d.descriptionEn || d.descriptionAr : d.descriptionAr,
        thumbnailUrl: d.thumbnailUrl || '/images/brand/course-vet-marketing.webp',
        coverFocalX: d.coverFocalX ?? 50,
        coverFocalY: d.coverFocalY ?? 50,
        coverFitMode: d.coverFitMode ?? 'COVER',
        primaryBadgeAr: isEn ? 'Professional Diploma' : 'دبلومة مهنية',
        accessLabelAr: isEn ? 'Accredited Certificate' : 'شهادة من أكاديمية بوصلة',
        accessTone: 'paid',
        durationLabelAr: `${formatNumber(d.totalHours || 0)} ${t('common.hoursShort')}`,
        secondaryMetaAr: Array.isArray(d.courses)
          ? `${formatNumber(d.courses.length)} ${isEn ? 'modules' : 'مقررات'}`
          : difficultyLabelAr('INTERMEDIATE', activeLocale).split('—')[0].trim(),
        footerNameAr: isEn ? 'BOSLA Professional Diploma' : 'دبلومة أكاديمية بوصلة',
        footerAvatarUrl: null,
      });
    }

    return out;
  }, [activeLocale, courses, diplomas, formatDuration, formatEgp, formatNumber, isEn, learningPaths, market, t]);

  const renderCard = (item: UnifiedMarqueeItem) => {
    const badgeClass =
      item.accessTone === 'free'
        ? 'bg-[#0F5C4E] text-[var(--bosla-color-white)] border border-[#77E2B5]/35'
        : item.accessTone === 'paid'
          ? 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)] border border-white/20'
          : item.accessTone === 'program'
            ? 'bg-[var(--bosla-color-purple-deep)] text-[var(--bosla-color-white)] border border-white/20'
            : 'bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)] border border-[var(--bosla-home-border-strong)]';

    const cardBody = (
      <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] transition-colors hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] shadow-[0_18px_36px_-22px_rgba(4,8,28,0.68)]">
        <div className="relative bg-[var(--bosla-navy-deep)] p-2.5">
          <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-primary)]">
            <img
              src={item.thumbnailUrl}
              alt={item.titleAr}
              width={640}
              height={400}
              loading="lazy"
              decoding="async"
              style={{
                objectPosition: `${item.coverFocalX}% ${item.coverFocalY}%`,
              }}
              className={`h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03] ${
                item.coverFitMode === 'CONTAIN' ? 'object-contain p-1.5 bg-[var(--bosla-navy-deep)]' : 'object-cover'
              }`}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
            <span className="inline-flex items-center gap-1 text-[var(--bosla-color-purple-ink)] truncate">
              {item.kind === 'path' ? (
                <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : item.kind === 'diploma' ? (
                <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{item.primaryBadgeAr}</span>
            </span>
            <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${badgeClass}`}>{item.accessLabelAr}</span>
          </div>

          <h3 className="mt-2 text-base sm:text-lg font-extrabold leading-[1.45] text-[var(--bosla-color-ink)] transition-colors group-hover:text-[var(--bosla-color-purple-ink)] line-clamp-2 bosla-display-font">
            <bdi>{item.titleAr}</bdi>
          </h3>

          {item.subtitleAr && (
            <p className="mt-2 text-xs leading-[1.7] font-medium text-[var(--bosla-color-ink-muted)] line-clamp-2">
              {item.subtitleAr}
            </p>
          )}

          <div className="mt-auto pt-4 space-y-3">
            <div className="flex items-center justify-between border-t border-[var(--bosla-home-divider)] pt-3 text-xs font-bold text-[var(--bosla-color-ink-muted)] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
                <span>{item.durationLabelAr}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
                <span>{item.secondaryMetaAr}</span>
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <div className="flex items-center gap-2 min-w-0">
                {item.footerAvatarUrl && (
                  <img
                    src={item.footerAvatarUrl}
                    alt=""
                    width={30}
                    height={30}
                    loading="lazy"
                    className="h-7 w-7 rounded-full object-cover ring-1 ring-[var(--bosla-home-border)] shrink-0"
                  />
                )}
                <span className="text-xs font-extrabold text-[var(--bosla-color-ink)] truncate">
                  <bdi>{item.footerNameAr}</bdi>
                </span>
              </div>

              <span className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--bosla-color-purple-royal)] px-3.5 text-xs font-extrabold text-[var(--bosla-color-white)] transition-colors group-hover:bg-[var(--bosla-color-purple-support)]">
                <span>{t('common.details')}</span>
                <ArrowIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    );

    return (
      <article
        key={item.uid}
        className="flex w-[86%] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/2)] lg:w-[calc((100%-3rem)/3)]"
      >
        <Link
          href={item.href}
          className="group flex w-full h-full flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bosla-color-purple-royal)]"
        >
          {cardBody}
        </Link>
      </article>
    );
  };

  return (
    <section
      id="courses-showcase"
      style={{
        backgroundColor: 'var(--bosla-color-blue-support)',
        backgroundImage: 'var(--bosla-band-courses)',
      }}
      className="relative py-14 sm:py-20 text-[var(--bosla-color-ink)]"
      aria-labelledby="courses-showcase-heading"
    >
      <div className="relative z-10 mx-auto max-w-[1320px] px-4 sm:px-8 space-y-10">
        {/* Clean Editorial Header + Direct Links + Slow Ribbon Pause Control (No Classification Tabs) */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-[66ch] space-y-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
              <BookOpen className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
              <span data-bosla-live-field="courses.badge">{badgeAr?.trim() || t('courses.badge')}</span>
            </div>
            <h2
              id="courses-showcase-heading"
              data-bosla-live-field="courses.title"
              className="text-[clamp(1.85rem,3.4vw,2.9rem)] font-black leading-[1.24] text-[var(--bosla-color-ink)] bosla-display-font"
            >
              {titleAr?.trim() || t('courses.title')}
            </h2>
            <p
              data-bosla-live-field="courses.subtitle"
              className="text-sm sm:text-base leading-[1.78] font-medium text-[var(--bosla-color-ink-muted)]"
            >
              {subtitleAr?.trim() || t('courses.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <BoslaEditorialLink
              href={resolveEditorialHref(liveConfig, 'courses.cta', activeLocale, '/courses')}
              liveField="courses.ctaLabel"
              linkId="courses.cta"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-5 text-sm font-extrabold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] shadow-sm"
            >
              <span>{ctaLabelAr?.trim() || coursesTabAr?.trim() || t('courses.exploreAll')}</span>
              {courses.length > 0 && (
                <span className="rounded-md bg-white/18 px-2 py-0.5 text-xs font-bold tabular-nums">
                  {formatNumber(courses.length)}
                </span>
              )}
              <ArrowIcon className="h-4 w-4" aria-hidden="true" />
            </BoslaEditorialLink>
            {learningPaths.length > 0 && (
              <BoslaEditorialLink
                href={resolveEditorialHref(
                  liveConfig,
                  'courses.pathsTab',
                  activeLocale,
                  '/learning-paths',
                )}
                liveField="courses.pathsTab"
                linkId="courses.pathsTab"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-4 text-xs sm:text-sm font-bold text-[var(--bosla-color-ink)] transition-colors hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)]"
              >
                {pathsTabAr?.trim() || t('nav.learningPaths')} ({formatNumber(learningPaths.length)})
              </BoslaEditorialLink>
            )}
            {diplomas.length > 0 && (
              <BoslaEditorialLink
                href={resolveEditorialHref(liveConfig, 'courses.diplomasTab', activeLocale, '/diplomas')}
                liveField="courses.diplomasTab"
                linkId="courses.diplomasTab"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-4 text-xs sm:text-sm font-bold text-[var(--bosla-color-ink)] transition-colors hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)]"
              >
                {diplomasTabAr?.trim() || t('nav.diplomas')} ({formatNumber(diplomas.length)})
              </BoslaEditorialLink>
            )}
          </div>
        </div>

        {/* Loading / Error / Empty Fallbacks */}
        {loading && (
          <div
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))' }}
            className="grid gap-6 py-2"
            aria-busy="true"
          >
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-4 space-y-4"
              >
                <div className="aspect-[16/10] w-full rounded-xl bg-[var(--bosla-navy-deep)]" />
                <div className="h-4 w-24 rounded bg-[var(--bosla-navy-deep)]" />
                <div className="h-6 w-4/5 rounded bg-[var(--bosla-navy-deep)]" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-8 text-center sm:flex-row sm:text-start"
          >
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-[var(--bosla-color-ink)] bosla-display-font">
                {t('home.courses.loadErrorTitle')}
              </h3>
              <p className="text-sm text-[var(--bosla-color-ink-muted)]">
                {t('home.courses.loadErrorDesc')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => void handleRetry()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-5 text-sm font-bold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                <span>{t('common.retry')}</span>
              </button>
              <Link
                href="/courses"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-5 text-sm font-bold text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)]"
              >
                {t('home.courses.openCatalog')}
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && marqueeItems.length === 0 && (
          <div
            data-section-state={editorActive ? 'enabled-empty' : undefined}
            className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-6 py-12 text-center space-y-4"
          >
            {editorActive && (
              <p className="text-xs font-extrabold text-[#F5B94A]">
                {isEn
                  ? 'Section Enabled — No Published Courses in DB Yet'
                  : 'هذا القسم مفعّل ومُظهر — لا توجد كورسات منشورة في قاعدة البيانات حالياً'}
              </p>
            )}
            <h3 className="text-xl font-bold text-[var(--bosla-color-ink)] bosla-display-font">
              {t('courses.noCourses')}
            </h3>
            <Link
              href="/courses"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-5 text-sm font-bold text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)]"
            >
              {t('courses.exploreAll')}
            </Link>
          </div>
        )}

        {/* Static Responsive Courses & Programs Layout (Centered Balanced Rows, Zero Marquee Motion) */}
        {!loading && !error && marqueeItems.length > 0 && (
          <div
            data-testid="courses-slow-marquee"
            className="flex snap-x snap-mandatory items-stretch gap-4 overflow-x-auto py-2 sm:flex-wrap sm:justify-center sm:gap-6 sm:overflow-visible"
          >
            {marqueeItems.map((item) => renderCard(item))}
          </div>
        )}
      </div>
    </section>
  );
}
