'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';

export type HeroCollectionTarget = 'ALL' | 'COURSES' | 'PATHS' | 'DIPLOMAS';

export interface HomeStoryCardItem {
  uid: string;
  kind: 'course' | 'path' | 'diploma';
  kindLabelAr: string;
  titleAr: string;
  href: string;
  thumbnailUrl: string;
  coverFocalX?: number | null;
  coverFocalY?: number | null;
  coverFitMode?: string | null;
  metaAr: string;
  priceLabelAr: string;
}

export interface BoslaHeroEditorialProps {
  badgeAr?: string | null;
  titleAr: string;
  subtitleAr: string;
  primaryCtaLabelAr: string;
  primaryCtaHref: string;
  secondaryCtaLabelAr: string;
  secondaryCtaHref: string;
  scrollHintAr?: string | null;
  motionPaused: boolean;
  storyItems?: HomeStoryCardItem[];
  heroVideoDesktopUrl?: string | null;
  heroVideoMobileUrl?: string | null;
  heroPosterDesktopUrl?: string | null;
  heroPosterMobileUrl?: string | null;
  posterAltAr?: string | null;
  focalX?: number | null;
  focalY?: number | null;
  fitMode?: 'cover' | 'contain' | string | null;
  onJumpToCatalog: (collection?: HeroCollectionTarget) => void;
  onSelectSectionInEditor?: () => void;
}

const HERO_ASSET_VERSION = '20261202';
const DEFAULT_VIDEO_DESKTOP = `/videos/bosla-door-hero-desktop.mp4?v=${HERO_ASSET_VERSION}`;
const DEFAULT_VIDEO_MOBILE = `/videos/bosla-door-hero-mobile.mp4?v=${HERO_ASSET_VERSION}`;
const DEFAULT_POSTER_DESKTOP = `/images/homepage/bosla-door-poster-desktop.webp?v=${HERO_ASSET_VERSION}`;
const DEFAULT_POSTER_MOBILE = `/images/homepage/bosla-door-poster-mobile.webp?v=${HERO_ASSET_VERSION}`;

const LEGACY_DEFAULT_HERO_PATHS = new Set([
  '/videos/bosla-door-hero-desktop.mp4',
  '/videos/bosla-door-hero-mobile.mp4',
  '/videos/bosla-hero-desktop.mp4',
  '/videos/bosla-hero-mobile.mp4',
  '/images/homepage/bosla-door-poster-desktop.webp',
  '/images/homepage/bosla-door-poster-mobile.webp',
  '/images/homepage/bosla-hero-poster-desktop.webp',
  '/images/homepage/bosla-hero-poster-mobile.webp',
  '/images/homepage/bosla-light-hero-studio.webp',
  '/images/homepage-threshold/hero-scene1-desktop.webp',
  '/images/homepage-threshold/hero-scene1-mobile.webp',
]);

function resolveCanonicalHeroUrl(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || LEGACY_DEFAULT_HERO_PATHS.has(trimmed)) {
    return fallback;
  }
  return trimmed;
}

/**
 * Maps normalized scroll progress (`0..1`) within the door-opening phase (`0..0.82`)
 * to exact video time so frame movement stays tightly locked to the physical door slide
 * (for the 7.92s BOSLA Business Academy entrance video, doors begin separating ~0.75s
 * and reach full open ~5.30s, then settle).
 */
function resolveDoorScrubDesiredTime(
  scrollProgress: number,
  durationSeconds: number,
  activeSrc: string,
): number {
  const safeEnd = Math.max(0.1, durationSeconds - 0.04);
  const scrubT = clamp(scrollProgress / 0.82, 0, 1);
  if (scrubT <= 0) return 0;

  const isBoslaDoorAsset =
    activeSrc.includes('/videos/bosla-door-hero-') ||
    (durationSeconds >= 7.2 && durationSeconds <= 8.5);
  if (!isBoslaDoorAsset) {
    return scrubT * safeEnd;
  }

  const doorMoveStart = Math.min(0.75, safeEnd * 0.2);
  const doorMoveEnd = Math.min(5.3, safeEnd);
  if (scrubT <= 0.08) {
    return (scrubT / 0.08) * doorMoveStart;
  }
  const doorRatio = (scrubT - 0.08) / 0.92;
  return doorMoveStart + doorRatio * (doorMoveEnd - doorMoveStart);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function BoslaHeroEditorial({
  badgeAr,
  titleAr,
  subtitleAr,
  primaryCtaLabelAr,
  primaryCtaHref,
  secondaryCtaLabelAr,
  secondaryCtaHref,
  scrollHintAr,
  motionPaused,
  heroVideoDesktopUrl,
  heroVideoMobileUrl,
  heroPosterDesktopUrl,
  heroPosterMobileUrl,
  posterAltAr,
  focalX,
  focalY,
  fitMode,
  onJumpToCatalog,
  onSelectSectionInEditor,
}: BoslaHeroEditorialProps) {
  const { locale: uiLocale, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const isEn = (editorContentLocale ?? uiLocale) === 'en';
  const DirectionArrow = isEn ? ArrowRight : ArrowLeft;
  const rootSectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const heroCopyRef = useRef<HTMLDivElement>(null);
  const mediaWrapRef = useRef<HTMLDivElement>(null);
  const exitVeilRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState(false);
  const [saveData, setSaveData] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [videoErrored, setVideoErrored] = useState(false);
  const [heroCopyInactive, setHeroCopyInactive] = useState(false);

  const resolvedPosterDesktop = resolveCanonicalHeroUrl(heroPosterDesktopUrl, DEFAULT_POSTER_DESKTOP);
  const resolvedPosterMobile = resolveCanonicalHeroUrl(heroPosterMobileUrl, DEFAULT_POSTER_MOBILE);
  const resolvedVideoDesktop = resolveCanonicalHeroUrl(heroVideoDesktopUrl, DEFAULT_VIDEO_DESKTOP);
  const resolvedVideoMobile = resolveCanonicalHeroUrl(heroVideoMobileUrl, DEFAULT_VIDEO_MOBILE);

  const activePoster = isMobileViewport ? resolvedPosterMobile : resolvedPosterDesktop;
  const activeVideoSrc = isMobileViewport ? resolvedVideoMobile : resolvedVideoDesktop;
  const shouldReduceMotion = motionPaused || osReducedMotion;

  const isSecondaryAnchor = secondaryCtaHref.startsWith('#');
  const resolvedPrimaryLabel =
    primaryCtaLabelAr?.trim() || (isEn ? 'Explore Courses' : 'استكشف الكورسات');
  const primaryHrefTrimmed = (primaryCtaHref || '#courses-showcase').trim();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const navConn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;

    setIsMobileViewport(mobileMq.matches);
    setOsReducedMotion(reduceMq.matches);
    setSaveData(Boolean(navConn?.saveData));

    const onMobileChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    const onReduceChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);

    mobileMq.addEventListener?.('change', onMobileChange);
    reduceMq.addEventListener?.('change', onReduceChange);
    return () => {
      mobileMq.removeEventListener?.('change', onMobileChange);
      reduceMq.removeEventListener?.('change', onReduceChange);
    };
  }, []);

  useEffect(() => {
    setVideoReady(false);
    setVideoErrored(false);
  }, [activeVideoSrc]);

  const renderPrimaryCta = (inactive: boolean, compact: boolean) => {
    const cls = `inline-flex ${
      compact
        ? 'min-h-[44px] sm:min-h-[46px] px-5 sm:px-6 text-xs sm:text-sm'
        : 'min-h-[46px] px-6 text-sm'
    } items-center justify-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] font-extrabold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] cursor-pointer shadow-sm`;
    const IconComp = compact ? ArrowDown : DirectionArrow;
    const isCatalogAnchor =
      !primaryHrefTrimmed || primaryHrefTrimmed === '#courses-showcase' || primaryHrefTrimmed === '/';
    if (isCatalogAnchor) {
      return (
        <button
          id="hero-primary-cta"
          type="button"
          data-bosla-live-field="hero.primaryCtaLabel"
          tabIndex={inactive ? -1 : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onJumpToCatalog('ALL');
          }}
          className={cls}
        >
          <span>{resolvedPrimaryLabel}</span>
          <IconComp className="h-4 w-4" aria-hidden="true" />
        </button>
      );
    }
    if (primaryHrefTrimmed.startsWith('#')) {
      return (
        <a
          id="hero-primary-cta"
          href={primaryHrefTrimmed}
          data-bosla-live-field="hero.primaryCtaLabel"
          tabIndex={inactive ? -1 : undefined}
          onClick={(e) => e.stopPropagation()}
          className={cls}
        >
          <span>{resolvedPrimaryLabel}</span>
          <IconComp className="h-4 w-4" aria-hidden="true" />
        </a>
      );
    }
    return (
      <Link
        id="hero-primary-cta"
        href={primaryHrefTrimmed}
        data-bosla-live-field="hero.primaryCtaLabel"
        tabIndex={inactive ? -1 : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cls}
      >
        <span>{resolvedPrimaryLabel}</span>
        <IconComp className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  };

  const renderSecondaryCta = (inactive: boolean, compact: boolean) => {
    const cls = `inline-flex ${
      compact ? 'min-h-[44px] sm:min-h-[46px] px-4 sm:px-5 text-xs sm:text-sm' : 'min-h-[46px] px-5 text-sm'
    } items-center justify-center rounded-xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] font-extrabold text-[var(--bosla-color-ink)] transition-colors hover:border-[var(--bosla-color-purple-ink)] hover:bg-[var(--bosla-color-surface-elevated)] shadow-sm`;
    if (isSecondaryAnchor) {
      return (
        <a
          href={secondaryCtaHref}
          data-bosla-live-field="hero.secondaryCtaLabel"
          tabIndex={inactive ? -1 : undefined}
          onClick={(e) => e.stopPropagation()}
          className={cls}
        >
          {secondaryCtaLabelAr}
        </a>
      );
    }
    return (
      <Link
        href={secondaryCtaHref}
        data-bosla-live-field="hero.secondaryCtaLabel"
        tabIndex={inactive ? -1 : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cls}
      >
        {secondaryCtaLabelAr}
      </Link>
    );
  };

  // GSAP ScrollTrigger door-opening scrub + coalesced single-flight seek controller
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const triggerEl = rootSectionRef.current;
    const stageEl = stageRef.current;
    const videoEl = videoRef.current;
    if (!triggerEl || !stageEl) return;

    if (shouldReduceMotion) {
      setHeroCopyInactive(false);
      return;
    }

    setHeroCopyInactive(false);
    gsap.registerPlugin(ScrollTrigger);

    let disposed = false;
    let progress = 0;
    let duration = 4;
    let metadataReady = Boolean(videoEl && videoEl.readyState >= 1 && Number.isFinite(videoEl.duration));
    if (videoEl && metadataReady) {
      duration = Math.max(0.5, videoEl.duration);
    }

    let desiredTime = 0;
    let lastAppliedTime = -1;
    let isSeeking = false;
    let lastHeroInactive = false;
    let seekSafetyTimer: number | null = null;

    const clearSafetyTimer = () => {
      if (seekSafetyTimer !== null) {
        window.clearTimeout(seekSafetyTimer);
        seekSafetyTimer = null;
      }
    };

    const flushNextSeek = () => {
      if (disposed || !videoEl || !metadataReady || isSeeking) return;
      const safeEnd = Math.max(0.1, duration - 0.04);
      const targetTime = clamp(desiredTime, 0, safeEnd);
      const atBoundary =
        (targetTime === 0 && lastAppliedTime > 0) ||
        (targetTime >= safeEnd && lastAppliedTime < safeEnd);
      if (!atBoundary && Math.abs(targetTime - lastAppliedTime) < 0.008) return;

      isSeeking = true;
      lastAppliedTime = targetTime;
      clearSafetyTimer();
      seekSafetyTimer = window.setTimeout(() => {
        isSeeking = false;
      }, 180);

      try {
        videoEl.currentTime = targetTime;
      } catch {
        isSeeking = false;
        clearSafetyTimer();
      }
    };

    const onLoadedMetadata = () => {
      if (!videoEl || disposed) return;
      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        duration = videoEl.duration;
      }
      metadataReady = true;
      videoEl.pause();
      if (videoEl.readyState >= 2) {
        setVideoReady(true);
      }
      desiredTime = resolveDoorScrubDesiredTime(progress, duration, activeVideoSrc);
      flushNextSeek();
    };

    const onLoadedData = () => {
      if (!disposed) {
        setVideoReady(true);
        flushNextSeek();
      }
    };

    const onSeeked = () => {
      isSeeking = false;
      clearSafetyTimer();
      if (!disposed && videoEl && videoEl.readyState >= 2) {
        setVideoReady(true);
      }
      flushNextSeek();
    };

    const onVideoError = () => {
      if (!disposed) {
        setVideoErrored(true);
      }
    };

    if (videoEl) {
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.pause();
      videoEl.addEventListener('loadedmetadata', onLoadedMetadata);
      videoEl.addEventListener('loadeddata', onLoadedData);
      videoEl.addEventListener('seeked', onSeeked);
      videoEl.addEventListener('error', onVideoError);
      if (videoEl.readyState >= 1) onLoadedMetadata();
      if (videoEl.readyState >= 2) setVideoReady(true);
    }

    const applyStageTransforms = (p: number) => {
      // Phase 1 (0.00 -> 0.22): Headline, subtitle & CTA quietly vanish before doors expose interior
      const copyFadeT = clamp(p / 0.22, 0, 1);
      if (heroCopyRef.current) {
        const copyAlpha = 1 - easeInOutCubic(copyFadeT);
        const copyY = 14 * easeInOutCubic(copyFadeT);
        heroCopyRef.current.style.opacity = copyAlpha.toFixed(3);
        heroCopyRef.current.style.transform = `translate3d(0, ${copyY.toFixed(1)}px, 0)`;
        heroCopyRef.current.style.visibility = copyAlpha <= 0.02 ? 'hidden' : 'visible';
      }

      const nextInactive = p > 0.16;
      if (nextInactive !== lastHeroInactive) {
        lastHeroInactive = nextInactive;
        setHeroCopyInactive(nextInactive);
      }

      // Phase 2 & 3 (0.68 -> 1.00): Gentle doorway push-in + bottom-up Sky-Blue blend into #courses-showcase
      if (mediaWrapRef.current) {
        const pushT = easeInOutCubic(clamp((p - 0.68) / 0.32, 0, 1));
        const scale = 1 + pushT * 0.06;
        const fadeTail = 1 - easeInOutCubic(clamp((p - 0.86) / 0.14, 0, 1)) * 0.18;
        mediaWrapRef.current.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)})`;
        mediaWrapRef.current.style.opacity = fadeTail.toFixed(3);
      }

      if (exitVeilRef.current) {
        const veilT = easeInOutCubic(clamp((p - 0.82) / 0.18, 0, 1)) * 0.88;
        exitVeilRef.current.style.opacity = veilT.toFixed(3);
      }
    };

    const tickVideoSync = () => {
      if (!disposed) {
        flushNextSeek();
      }
    };

    const ctx = gsap.context(() => {
      applyStageTransforms(0);
      ScrollTrigger.create({
        trigger: triggerEl,
        start: 'top top',
        end: () => (window.innerWidth >= 1024 ? '+=78%' : '+=58%'),
        pin: stageEl,
        scrub: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          progress = clamp(self.progress, 0, 1);
          desiredTime = resolveDoorScrubDesiredTime(progress, duration, activeVideoSrc);
          applyStageTransforms(progress);
        },
      });
    }, rootSectionRef);

    gsap.ticker.add(tickVideoSync);

    const onResize = () => {
      ScrollTrigger.refresh();
    };
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      disposed = true;
      clearSafetyTimer();
      window.removeEventListener('resize', onResize);
      gsap.ticker.remove(tickVideoSync);
      if (videoEl) {
        videoEl.removeEventListener('loadedmetadata', onLoadedMetadata);
        videoEl.removeEventListener('loadeddata', onLoadedData);
        videoEl.removeEventListener('seeked', onSeeked);
        videoEl.removeEventListener('error', onVideoError);
      }
      ctx.revert();
    };
  }, [activeVideoSrc, shouldReduceMotion]);

  const resolvedAlt =
    posterAltAr?.trim() ||
    (isEn
      ? 'BOSLA Academy Applied Training Threshold'
      : 'بوابة أكاديمية بوصلة للتأهيل التطبيقي');
  const safeFocalX = clamp(Number.isFinite(Number(focalX)) ? Number(focalX) : 50, 0, 100);
  const rawFocalY = Number.isFinite(Number(focalY)) ? Number(focalY) : 8;
  const safeFocalY = clamp(rawFocalY === 20 ? 8 : rawFocalY, 0, 100);
  const mediaInlineStyle: React.CSSProperties = !isMobileViewport
    ? {
        ...(fitMode === 'contain' ? { objectFit: 'contain' as const } : {}),
        objectPosition: `${safeFocalX}% ${safeFocalY}%`,
        filter: 'none',
      }
    : {
        filter: 'none',
      };

  // Static accessible hero under OS Reduced Motion or user motion toggle
  if (shouldReduceMotion) {
    return (
      <section
        id="hero-stage"
        ref={rootSectionRef}
        onClick={() => onSelectSectionInEditor?.()}
        aria-label={isEn ? 'BOSLA Academy Main Threshold' : 'الواجهة الرئيسية واستعراض بوابة الأكاديمية'}
        style={{ backgroundColor: 'var(--bosla-navy-deep)' }}
        className="relative w-full bg-gradient-to-b from-[var(--bosla-navy-primary)] via-[var(--bosla-navy-deep)] to-[var(--bosla-navy-deep)] pt-[88px] pb-10 sm:pt-[100px] sm:pb-12 text-[var(--bosla-color-ink)]"
      >
        <div className="mx-auto max-w-[1200px] px-4 sm:px-8 space-y-6 sm:space-y-8">
          <div className="mx-auto max-w-3xl text-center space-y-3.5">
            {badgeAr && (
              <p
                data-bosla-live-field="hero.badge"
                className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {badgeAr}
              </p>
            )}
            <h1
              data-bosla-live-field="hero.title"
              className="bosla-display-font text-[clamp(1.9rem,4.2vw,3.35rem)] font-black leading-[1.18] text-[var(--bosla-color-white)]"
            >
              {titleAr || t('hero.titleFallback')}
            </h1>
            <p
              data-bosla-live-field="hero.subtitle"
              className="mx-auto max-w-[60ch] text-sm sm:text-base leading-[1.75] font-medium text-[var(--bosla-color-ink-muted)]"
            >
              {subtitleAr}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {renderPrimaryCta(false, false)}
              {renderSecondaryCta(false, false)}
            </div>
          </div>

          <div
            data-testid="hero-door-media-stage"
            className="mx-auto max-w-[980px] overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-primary)] shadow-[0_24px_56px_-26px_rgba(4,8,28,0.68)]"
          >
            <picture>
              <source media="(max-width: 767px)" srcSet={resolvedPosterMobile} />
              <img
                src={resolvedPosterDesktop}
                alt={resolvedAlt}
                width={1920}
                height={1080}
                fetchPriority="high"
                decoding="async"
                style={mediaInlineStyle}
                className="aspect-video w-full h-auto object-cover"
              />
            </picture>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="hero-stage"
      ref={rootSectionRef}
      onClick={() => onSelectSectionInEditor?.()}
      aria-label={isEn ? 'BOSLA Academy Main Threshold' : 'الواجهة الرئيسية واستعراض بوابة الأكاديمية'}
      style={{ backgroundColor: 'var(--bosla-navy-deep)' }}
      className="relative w-full text-[var(--bosla-color-ink)]"
    >
      <div
        ref={stageRef}
        className="bosla-door-hero-stage relative flex w-full flex-col justify-start gap-4 overflow-hidden pt-[80px] pb-8 lg:block lg:h-[100svh] lg:min-h-[600px] lg:pt-[68px] lg:pb-0"
      >
        {/* Door Video Stage: keeps original video colors with zero recoloring overlays */}
        <div
          data-testid="hero-door-media-stage"
          className="relative z-10 order-1 mx-auto w-[min(94vw,860px)] overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] shadow-[0_24px_54px_-26px_rgba(4,8,28,0.65)] aspect-video lg:mx-0 lg:w-full lg:max-w-none lg:h-full lg:aspect-auto lg:rounded-none lg:border-0 lg:shadow-none"
        >
          <div
            ref={mediaWrapRef}
            className="relative h-full w-full will-change-transform origin-[50%_54%]"
          >
            <img
              src={activePoster}
              alt={resolvedAlt}
              width={isMobileViewport ? 960 : 1920}
              height={isMobileViewport ? 540 : 1080}
              fetchPriority="high"
              decoding="async"
              data-testid="hero-door-poster"
              style={mediaInlineStyle}
              className="bosla-hero-door-media h-full w-full"
            />

            {/* Scrubbed MP4 sliding-doors video (NO autoPlay, NO loop, original colors) */}
            {!saveData && !videoErrored && (
              <video
                ref={videoRef}
                key={activeVideoSrc}
                src={activeVideoSrc}
                poster={activePoster}
                muted
                playsInline
                preload="auto"
                aria-hidden="true"
                data-testid="hero-door-video"
                width={isMobileViewport ? 960 : 1920}
                height={isMobileViewport ? 540 : 1080}
                style={mediaInlineStyle}
                className={`bosla-hero-door-media pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-200 ${
                  videoReady ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}
          </div>

          {/* Seamless Navy Atrium Transition synced into #courses-showcase (#080F3A) without color cast */}
          <div
            ref={exitVeilRef}
            aria-hidden="true"
            style={{
              opacity: 0,
              background:
                'linear-gradient(180deg, rgba(8, 15, 58, 0) 0%, rgba(12, 20, 68, 0.54) 60%, var(--bosla-navy-deep) 100%)',
            }}
            className="pointer-events-none absolute inset-0 z-10"
          />

          {/* Subtle bottom lip gradient matching #courses-showcase top #080F3A stop */}
          <div
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(180deg, rgba(8, 15, 58, 0) 0%, rgba(8, 15, 58, 0.72) 68%, var(--bosla-navy-deep) 100%)',
            }}
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-16 sm:h-24"
          />
        </div>

        {/* Editorial Title + CTA Card: below video portal on mobile (above fold!), bottom-center below BOSLA sign on desktop */}
        <div
          ref={heroCopyRef}
          aria-hidden={heroCopyInactive}
          className={`relative z-20 order-2 mx-auto w-full max-w-[680px] lg:max-w-[540px] px-4 text-center lg:absolute lg:bottom-4 lg:inset-x-0 lg:px-4 ${
            heroCopyInactive ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          <div className="mx-auto rounded-2xl border border-[var(--bosla-home-border-strong)] bg-[rgba(8,15,58,0.88)] px-4 py-3.5 sm:px-5 sm:py-4 backdrop-blur-md shadow-[0_24px_56px_-22px_rgba(4,8,28,0.82)] space-y-2 sm:space-y-2.5">
            {badgeAr && (
              <p
                data-bosla-live-field="hero.badge"
                className="text-[11px] font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {badgeAr}
              </p>
            )}
            <h1
              data-bosla-live-field="hero.title"
              className="bosla-display-font text-[clamp(1.7rem,3.6vw,3.1rem)] font-black leading-[1.18] text-[var(--bosla-color-white)]"
            >
              {titleAr || t('hero.titleFallback')}
            </h1>

            <p
              data-bosla-live-field="hero.subtitle"
              className="mx-auto max-w-[58ch] text-xs sm:text-[0.94rem] leading-[1.68] font-medium text-[var(--bosla-color-ink-muted)] line-clamp-2 sm:line-clamp-none"
            >
              {subtitleAr}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-0.5">
              {renderPrimaryCta(heroCopyInactive, true)}
              {renderSecondaryCta(heroCopyInactive, true)}
            </div>
          </div>
        </div>

        {/* Mobile quiet scroll prompt directly beneath uncropped architectural portal */}
        <p
          data-bosla-live-field="hero.scrollHint"
          className="relative z-10 order-3 text-center text-xs font-extrabold text-[var(--bosla-color-purple-ink)] lg:hidden"
        >
          {scrollHintAr?.trim() || t('hero.scrollPrompt')}
        </p>
      </div>
    </section>
  );
}
