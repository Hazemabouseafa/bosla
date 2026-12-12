'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  EyeOff,
} from 'lucide-react';
import {
  buildCanonicalSectionsFromLayout,
  type BoslaLocale,
  type LiveSectionInstance,
} from '@bosla/shared';
import { useAuth } from '@/lib/auth-context';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import type { LearningPathCardData } from '@/components/catalog/LearningPathCard';
import {
  BoslaCoursesShowcase,
  type HomepageCoursesPayload,
  type HomepageDiplomaItem,
} from './BoslaCoursesShowcase';
import { BoslaHeroEditorial, type HeroCollectionTarget, type HomeStoryCardItem } from './BoslaHeroEditorial';
import { HomeQuickLinks } from './HomeQuickLinks';
import { BoslaPricingSection } from './BoslaPricingSection';
import { BoslaTestimonialsSection } from './BoslaTestimonialsSection';
import { BoslaTrainersMarquee } from './BoslaTrainersMarquee';
import { BoslaCustomSectionBlock } from './BoslaCustomSectionsRenderer';
import { BoslaLenisProvider, useHomeLenis } from './BoslaLenisProvider';
import { HomepageShell } from './HomepageShell';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { resolveSectionVisibility } from '@/lib/section-visibility';
import { BoslaEditorialLink, resolveEditorialHref } from '@/components/live-editor/BoslaEditorialLink';

export interface HomeIntroContent {
  titleAr?: string | null;
  titleEn?: string | null;
  sloganAr?: string | null;
  sloganEn?: string | null;
  subtitleAr?: string | null;
  subtitleEn?: string | null;
  whatsapp?: string | null;
  email?: string | null;
}

const REMOVED_SECTION_KEYS = new Set([
  'storytelling',
  'scene2',
  'pillars',
  'thesis',
  'elevation',
  'partner_apply',
]);

export interface BoslaIntroHomeProps {
  intro?: HomeIntroContent;
  coursesData: HomepageCoursesPayload | null;
  learningPaths?: LearningPathCardData[];
  diplomas?: HomepageDiplomaItem[];
  sectionVisibility?: Record<string, boolean> | null;
  coursesFetchFailed?: boolean;
  market?: 'eg' | 'international';
  liveLayout?: any;
  onSelectSectionInEditor?: (sectionKey: string) => void;
}

export function BoslaIntroHome(props: BoslaIntroHomeProps) {
  const [motionPaused, setMotionPaused] = useState(false);
  const [editorActive, setEditorActive] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setMotionPaused(true);
    }
    const onMqChange = (e: MediaQueryListEvent) => setMotionPaused(e.matches);
    mq?.addEventListener?.('change', onMqChange);
    return () => mq?.removeEventListener?.('change', onMqChange);
  }, []);

  const effectiveMotionPaused = motionPaused || editorActive;

  return (
    <BoslaLenisProvider motionPaused={effectiveMotionPaused}>
      <BoslaIntroHomeInner
        {...props}
        motionPaused={effectiveMotionPaused}
        editorActive={editorActive}
        onEditorActiveChange={setEditorActive}
        onToggleMotion={() => setMotionPaused((prev) => !prev)}
      />
    </BoslaLenisProvider>
  );
}

function BoslaIntroHomeInner({
  intro,
  market = 'eg',
  coursesData,
  learningPaths = [],
  diplomas = [],
  sectionVisibility = null,
  coursesFetchFailed = false,
  liveLayout,
  onSelectSectionInEditor,
  motionPaused,
  editorActive,
  onEditorActiveChange,
  onToggleMotion,
}: BoslaIntroHomeProps & {
  motionPaused: boolean;
  editorActive: boolean;
  onEditorActiveChange: (active: boolean) => void;
  onToggleMotion: () => void;
}) {
  const { user, requiresPasskeyEnrollment } = useAuth();
  const { locale: uiLocale, formatEgp, t } = useI18n();
  const lenisControl = useHomeLenis();
  const {
    liveConfig: contextLiveConfig,
    liveLayoutMeta,
    showHiddenInEditor,
    editorContentLocale,
  } = useBoslaLiveTheme();
  const [externalSelectedSection, setExternalSelectedSection] = useState<string | null>(null);

  const activeLocale: BoslaLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const liveConfig = contextLiveConfig ?? liveLayout?.layout ?? liveLayout?.config;
  const secVis = resolveSectionVisibility(
    liveLayoutMeta?.sectionVisibility ?? liveLayout?.sectionVisibility ?? sectionVisibility,
  );

  const canonicalSections: LiveSectionInstance[] = useMemo(
    () => buildCanonicalSectionsFromLayout(liveConfig ?? {}),
    [liveConfig],
  );
  const sectionSignature = useMemo(
    () => canonicalSections.map((s) => `${s.id}:${s.visible ? '1' : '0'}`).join('|'),
    [canonicalSections],
  );

  const getSectionRenderState = (
    sec: LiveSectionInstance,
  ): 'visible' | 'hidden-preview' | 'omit' => {
    const key = sec.id;
    const tp = sec.type;
    if (REMOVED_SECTION_KEYS.has(key) || REMOVED_SECTION_KEYS.has(tp)) return 'omit';
    // Hero stage is mandatory & locked visible
    if (tp === 'hero') return 'visible';

    if (!editorActive) {
      if (tp === 'pricing' && !secVis.memberships) return 'omit';
      if (tp === 'trainers' && !secVis.instructors) return 'omit';
      if (tp === 'faq' && !secVis.faqs) return 'omit';
      if (tp === 'contact' && !secVis.footerCta) return 'omit';
      if ((tp === 'testimonials' || tp === 'partners') && !secVis[tp]) {
        return 'omit';
      }
      if (
        tp === 'courses' &&
        !secVis.courses &&
        !secVis.learningPaths &&
        !secVis.diplomas
      ) {
        return 'omit';
      }
    }

    const legacyObj =
      sec.id === sec.type
        ? liveConfig?.[sec.type === 'faq' && !liveConfig?.faq ? 'faqs' : sec.type]
        : null;
    const legacyHidden =
      Boolean(legacyObj && typeof legacyObj === 'object' && legacyObj.visible === false) ||
      (tp === 'faq' && liveConfig?.faqs?.visible === false);
    const isHidden = sec.visible === false || legacyHidden;

    if (isHidden) {
      return editorActive && showHiddenInEditor ? 'hidden-preview' : 'omit';
    }
    return 'visible';
  };

  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-home-motion', motionPaused ? 'reduce' : 'full');
    return () => {
      document.documentElement.removeAttribute('data-home-motion');
    };
  }, [motionPaused]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced =
      motionPaused || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

    if (prefersReduced) {
      window.requestAnimationFrame(() => lenisControl?.refresh());
      return;
    }

    gsap.registerPlugin(ScrollTrigger);
    let disposed = false;

    const ctx = gsap.context(() => {
      if (document.querySelector('.bosla-course-reveal')) {
        ScrollTrigger.batch('.bosla-course-reveal', {
          start: 'top 92%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { y: 18 },
              {
                y: 0,
                duration: 0.48,
                stagger: 0.06,
                ease: 'power2.out',
                clearProps: 'transform',
              },
            ),
        });
      }

      if (document.querySelector('.bosla-partner-reveal')) {
        ScrollTrigger.batch('.bosla-partner-reveal', {
          start: 'top 92%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { y: 16 },
              {
                y: 0,
                duration: 0.48,
                stagger: 0.07,
                ease: 'power2.out',
                clearProps: 'transform',
              },
            ),
        });
      }
    }, rootRef);

    document.fonts?.ready?.then(() => {
      if (!disposed) {
        lenisControl?.refresh();
      }
    });

    const rafId = window.requestAnimationFrame(() => {
      if (!disposed) {
        lenisControl?.refresh();
      }
    });

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ctx.revert();
    };
  }, [activeLocale, editorActive, lenisControl, motionPaused, sectionSignature, showHiddenInEditor]);

  const primaryDash = getDefaultDashboardForUser(user, activeLocale);

  const scrollToElementId = (elementId: string) => {
    const target = document.getElementById(elementId);
    if (!target) return;
    if (lenisControl) {
      lenisControl.scrollToElement(target, { clearance: 86, duration: 0.55 });
      return;
    }
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - 86);
    const dist = Math.abs(top - window.scrollY);
    const reduced =
      motionPaused || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    window.scrollTo({
      top,
      behavior: reduced || dist > window.innerHeight * 1.1 ? ('instant' as ScrollBehavior) : 'smooth',
    });
  };

  const handleJumpToCatalog = (_collection: HeroCollectionTarget = 'ALL') => {
    scrollToElementId('courses-showcase');
  };


  const sanitizeLegacyHeroTitle = (raw?: string | null) => {
    if (!raw) return 'معرفة تتحوّل إلى خبرة';
    const trimmed = raw.trim();
    if (
      !trimmed ||
      trimmed === 'أكاديمية بوصلة' ||
      trimmed === 'أكاديمية بوصلة | من الطالب إلى المدير' ||
      trimmed === 'التأهيل التطبيقي للطب البيطري والإنتاج الحيواني'
    ) {
      return 'معرفة تتحوّل إلى خبرة';
    }
    return trimmed;
  };

  const heroTitleAr = sanitizeLegacyHeroTitle(liveConfig?.hero?.titleAr || intro?.titleAr);
  const heroTitle = isEn
    ? (liveConfig?.hero?.titleEn || intro?.titleEn || heroTitleAr).trim()
    : heroTitleAr;
  const heroSubtitleAr =
    liveConfig?.hero?.subtitleAr ||
    intro?.subtitleAr ||
    'منصة تعليمية تطبيقية تجمع بين الكورسات المعتمدة، المسارات المتدرجة، والدبلومات المهنية في الدواجن والطب البيطري والتغذية وإدارة الأعمال.';
  const heroSubtitle = isEn
    ? liveConfig?.hero?.subtitleEn || intro?.subtitleEn || t('hero.subtitleFallback')
    : heroSubtitleAr;

  const resolvedPrimaryLabelAr = (() => {
    const raw = (liveConfig?.hero?.primaryCtaLabelAr || '').trim();
    if (!raw || raw === 'استكشف المحتوى') return 'استكشف الكورسات';
    return raw;
  })();
  const resolvedPrimaryLabel = isEn
    ? liveConfig?.hero?.primaryCtaLabelEn || t('hero.primaryCtaFallback')
    : resolvedPrimaryLabelAr;

  const resolveHeroAssetUrl = (raw: string | null | undefined, fallback: string) => {
    const trimmed = (raw || '').trim();
    if (
      !trimmed ||
      trimmed === '/videos/bosla-door-hero-desktop.mp4' ||
      trimmed === '/videos/bosla-door-hero-mobile.mp4' ||
      trimmed === '/videos/bosla-hero-desktop.mp4' ||
      trimmed === '/videos/bosla-hero-mobile.mp4' ||
      trimmed === '/images/homepage/bosla-door-poster-desktop.webp' ||
      trimmed === '/images/homepage/bosla-door-poster-mobile.webp' ||
      trimmed === '/images/homepage/bosla-hero-poster-desktop.webp' ||
      trimmed === '/images/homepage/bosla-hero-poster-mobile.webp' ||
      trimmed === '/images/homepage/bosla-light-hero-studio.webp' ||
      trimmed === '/images/homepage-threshold/hero-scene1-desktop.webp' ||
      trimmed === '/images/homepage-threshold/hero-scene1-mobile.webp'
    ) {
      return fallback;
    }
    return trimmed;
  };

  const storyItems = useMemo<HomeStoryCardItem[]>(() => {
    const items: HomeStoryCardItem[] = [];
    const seenSlugs = new Set<string>();
    const chosenIds: string[] =
      liveConfig?.featuredCourseIds ?? liveConfig?.courses?.selectedCourseIds ?? [];

    const rawCourses = [...(coursesData?.courses ?? [])].sort((a, b) => {
      const ia = chosenIds.indexOf(a.id);
      const ib = chosenIds.indexOf(b.id);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return 0;
    });

    for (const c of rawCourses) {
      if (items.length >= 12) break;
      if (!c.slug || seenSlugs.has(`course:${c.slug}`)) continue;
      seenSlugs.add(`course:${c.slug}`);
      items.push({
        uid: `course:${c.id}`,
        kind: 'course',
        kindLabelAr: c.category?.nameAr || 'كورس تطبيقي',
        titleAr: c.titleAr,
        href: `/courses/${c.slug}?market=${market}`,
        thumbnailUrl: c.thumbnailUrl || '/images/brand/course-biosecurity.webp',
        coverFocalX: (c as any).coverFocalX ?? 50,
        coverFocalY: (c as any).coverFocalY ?? 50,
        coverFitMode: (c as any).coverFitMode ?? 'COVER',
        metaAr:
          c.durationMinutes > 0
            ? `${Math.max(1, Math.round(c.durationMinutes / 60))} ساعات`
            : `${c.lessonCount} دروس`,
        priceLabelAr: c.isFree
          ? 'مجاني'
          : market === 'international' && c.allowIndividualPurchase !== false
            ? (c.internationalPriceCents == null
              ? (isEn ? 'Contact us for pricing' : 'تواصل معنا لمعرفة السعر')
              : new Intl.NumberFormat(isEn ? 'en' : 'ar', { style: 'currency', currency: 'USD' })
                .format(c.internationalPriceCents / 100))
            : c.priceCents > 0
              ? formatEgp(c.priceCents)
              : 'ضمن العضوية',
      });
    }

    for (const p of learningPaths) {
      if (items.length >= 12) break;
      if (!p.slug || seenSlugs.has(`path:${p.slug}`)) continue;
      seenSlugs.add(`path:${p.slug}`);
      items.push({
        uid: `path:${p.id}`,
        kind: 'path',
        kindLabelAr: 'مسار تعليمي',
        titleAr: p.titleAr,
        href: `/learning-paths/${p.slug}`,
        thumbnailUrl: p.thumbnailUrl || '/images/brand/track-poultry.webp',
        coverFocalX: p.coverFocalX ?? 50,
        coverFocalY: p.coverFocalY ?? 50,
        coverFitMode: p.coverFitMode ?? 'COVER',
        metaAr: `${p.courses?.length ?? 0} كورسات`,
        priceLabelAr: 'مسار متدرج',
      });
    }

    if (secVis.diplomas) {
      for (const d of diplomas) {
        if (items.length >= 12) break;
        if (!d.slug || seenSlugs.has(`diploma:${d.slug}`)) continue;
        seenSlugs.add(`diploma:${d.slug}`);
        items.push({
          uid: `diploma:${d.id}`,
          kind: 'diploma',
          kindLabelAr: 'دبلومة مهنية',
          titleAr: d.titleAr,
          href: `/diplomas/${d.slug}`,
          thumbnailUrl: d.thumbnailUrl || '/images/brand/course-vet-marketing.webp',
          coverFocalX: d.coverFocalX ?? 50,
          coverFocalY: d.coverFocalY ?? 50,
          coverFitMode: d.coverFitMode ?? 'COVER',
          metaAr: `${d.totalHours || 0} ساعة`,
          priceLabelAr: 'شهادة معتمدة',
        });
      }
    }

    return items;
  }, [
    coursesData?.courses,
    diplomas,
    formatEgp,
    isEn,
    learningPaths,
    liveConfig?.courses?.selectedCourseIds,
    liveConfig?.featuredCourseIds,
    market,
    secVis.diplomas,
  ]);

  const faqList: Array<{
    id?: string;
    questionAr: string;
    questionEn?: string | null;
    answerAr: string;
    answerEn?: string | null;
  }> =
    Array.isArray(liveConfig?.faqs) && liveConfig.faqs.length > 0
      ? liveConfig.faqs
      : Array.isArray(liveLayout?.faqs) && liveLayout.faqs.length > 0
        ? liveLayout.faqs
        : [
            { questionAr: 'إزاي أبدأ على بوصلة؟', questionEn: 'How do I get started?',
              answerAr: 'أنشئ حسابًا وتصفّح الكورسات. شروط الوصول وطريقة الاشتراك موضحة في صفحة كل كورس.',
              answerEn: 'Create an account and browse courses. Each course page describes its access and enrollment options.' },
            { questionAr: 'إزاي أتحقق من شهادة؟', questionEn: 'How can I verify a certificate?',
              answerAr: 'افتح التحقق من الشهادات من شريط التنقل وأدخل رمز التحقق الموجود على الشهادة.',
              answerEn: 'Open Certificate Verification from the navigation and enter the code printed on the certificate.' },
            { questionAr: 'هل بوصلة بتقدّم تدريب للشركات؟', questionEn: 'Is training available for companies?',
              answerAr: 'تقدر تقدّم طلب استشارة أو تدريب لفريقك من صفحة تدريب الشركات.',
              answerEn: 'Submit a consultation or a team training request on the Business Training page.' },
          ];

  const partnersList =
    Array.isArray(liveConfig?.partners) && liveConfig.partners.length > 0
      ? liveConfig.partners.map((p: any, idx: number) => ({
          id: p.id || `lp_${idx}`,
          nameAr: p.nameAr,
          nameEn: p.nameEn || null,
          logoUrl: p.logoUrl || null,
          websiteUrl: p.websiteUrl || null,
          descriptionAr: p.descriptionAr || null,
          descriptionEn: p.descriptionEn || null,
        }))
      : (liveLayout?.partners?.length ? liveLayout.partners : coursesData?.partners) ?? [];

  const partnerLogos = partnersList.filter((partner: { logoUrl?: string | null }) => Boolean(partner.logoUrl));

  const selectSection = (sectionKey: string) => {
    if (onSelectSectionInEditor) {
      onSelectSectionInEditor(sectionKey);
    }
    if (editorActive) {
      setExternalSelectedSection(sectionKey);
    }
  };

  const wrapSectionVisibility = (
    sec: LiveSectionInstance,
    renderState: 'visible' | 'hidden-preview' | 'omit',
    content: React.ReactNode,
  ) => {
    if (renderState === 'omit' || !content) return null;
    if (renderState === 'hidden-preview') {
      return (
        <div
          key={sec.id}
          onClick={() => selectSection(sec.id)}
          className="relative opacity-55 outline-2 outline-dashed outline-[#F5B94A]/75 -outline-offset-4"
        >
          <div className="pointer-events-none sticky top-16 z-30 flex justify-center pt-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5B94A] px-3 py-1 text-[11px] font-extrabold text-[#080F3A] shadow-md">
              <EyeOff className="h-3.5 w-3.5" />
              {isEn ? 'Hidden from visitors' : 'قسم مخفي عن الزوار (معاينة المحرر فقط)'}
            </span>
          </div>
          {content}
        </div>
      );
    }
    return <React.Fragment key={sec.id}>{content}</React.Fragment>;
  };

  const renderSection = (sec: LiveSectionInstance) => {
    const renderState = getSectionRenderState(sec);
    if (renderState === 'omit') return null;

    if (
      sec.type === 'text_block' ||
      sec.type === 'media_text' ||
      sec.type === 'gallery' ||
      sec.type === 'video' ||
      sec.type === 'cta' ||
      sec.type === 'catalog_showcase'
    ) {
      return (
        <BoslaCustomSectionBlock
          key={sec.id}
          section={sec}
          courses={coursesData?.courses ?? []}
          learningPaths={learningPaths}
          diplomas={diplomas as any}
          editorActive={editorActive}
          isHiddenPreview={renderState === 'hidden-preview'}
          onEditorSelect={selectSection}
        />
      );
    }

    switch (sec.type) {
      case 'hero':
        return wrapSectionVisibility(
          sec,
          renderState,
          <div data-bosla-section="hero" data-bosla-section-label={isEn ? 'Hero Threshold' : 'المشهد الافتتاحي (Hero)'}>
            <BoslaHeroEditorial
              badgeAr={
                (isEn ? liveConfig?.hero?.badgeEn || liveConfig?.hero?.badgeAr : liveConfig?.hero?.badgeAr) ||
                t('hero.badgeFallback')
              }
              titleAr={heroTitle}
              subtitleAr={heroSubtitle}
              primaryCtaLabelAr={resolvedPrimaryLabel}
              primaryCtaHref={resolveEditorialHref(
                liveConfig,
                'hero.primaryCta',
                activeLocale,
                '#courses-showcase',
              )}
              secondaryCtaLabelAr={
                (isEn
                  ? liveConfig?.hero?.secondaryCtaLabelEn || liveConfig?.hero?.secondaryCtaLabelAr
                  : liveConfig?.hero?.secondaryCtaLabelAr) || t('hero.secondaryCtaFallback')
              }
              secondaryCtaHref={
                !user
                  ? resolveEditorialHref(liveConfig, 'hero.secondaryCta', activeLocale, '/register')
                  : requiresPasskeyEnrollment
                    ? '/security/passkey-setup'
                    : primaryDash.href
              }
              isSecondaryOperational={Boolean(user)}
              heroVideoDesktopUrl={resolveHeroAssetUrl(
                liveConfig?.hero?.heroVideoDesktopUrl,
                '/videos/bosla-door-hero-desktop.mp4?v=20261202',
              )}
              heroVideoMobileUrl={resolveHeroAssetUrl(
                liveConfig?.hero?.heroVideoMobileUrl,
                '/videos/bosla-door-hero-mobile.mp4?v=20261202',
              )}
              heroPosterDesktopUrl={resolveHeroAssetUrl(
                liveConfig?.hero?.heroImage1Url || liveConfig?.hero?.backgroundDesktopUrl,
                '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
              )}
              heroPosterMobileUrl={resolveHeroAssetUrl(
                liveConfig?.hero?.heroImage2Url || liveConfig?.hero?.backgroundMobileUrl,
                '/images/homepage/bosla-door-poster-mobile.webp?v=20261202',
              )}
              posterAltAr={
                isEn
                  ? liveConfig?.hero?.posterAltEn || liveConfig?.hero?.posterAltAr
                  : liveConfig?.hero?.posterAltAr
              }
              scrollHintAr={
                isEn
                  ? liveConfig?.hero?.scrollHintEn || liveConfig?.hero?.scrollHintAr
                  : liveConfig?.hero?.scrollHintAr
              }
              focalX={liveConfig?.hero?.focalX}
              focalY={liveConfig?.hero?.focalY}
              fitMode={liveConfig?.hero?.fitMode}
              motionPaused={motionPaused}
              storyItems={storyItems}
              onJumpToCatalog={handleJumpToCatalog}
              onSelectSectionInEditor={() => selectSection('hero')}
            />
          </div>,
        );

      case 'courses':
        return wrapSectionVisibility(
          sec,
          renderState,
          <div
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'Courses & Programs' : 'البرامج والكورسات التطبيقية'}
            onClick={() => selectSection(sec.id)}
          >
            <BoslaCoursesShowcase
              market={market}
              initialData={coursesData}
              initialFailed={coursesFetchFailed}
              learningPaths={secVis.learningPaths ? learningPaths : []}
              diplomas={secVis.diplomas ? diplomas : []}
              featuredCourseIds={
                liveConfig?.featuredCourseIds ?? liveConfig?.courses?.selectedCourseIds ?? []
              }
              badgeAr={
                isEn ? liveConfig?.courses?.badgeEn || liveConfig?.courses?.badgeAr : liveConfig?.courses?.badgeAr
              }
              titleAr={isEn ? liveConfig?.courses?.titleEn || liveConfig?.courses?.titleAr : liveConfig?.courses?.titleAr}
              subtitleAr={
                isEn ? liveConfig?.courses?.subtitleEn || liveConfig?.courses?.subtitleAr : liveConfig?.courses?.subtitleAr
              }
              ctaLabelAr={
                isEn
                  ? liveConfig?.courses?.ctaLabelEn || liveConfig?.courses?.ctaLabelAr
                  : liveConfig?.courses?.ctaLabelAr
              }
              coursesTabAr={
                isEn
                  ? liveConfig?.courses?.coursesTabEn || liveConfig?.courses?.coursesTabAr
                  : liveConfig?.courses?.coursesTabAr
              }
              pathsTabAr={
                isEn
                  ? liveConfig?.courses?.pathsTabEn || liveConfig?.courses?.pathsTabAr
                  : liveConfig?.courses?.pathsTabAr
              }
              diplomasTabAr={
                isEn
                  ? liveConfig?.courses?.diplomasTabEn || liveConfig?.courses?.diplomasTabAr
                  : liveConfig?.courses?.diplomasTabAr
              }
              editorActive={editorActive}
              motionPaused={motionPaused}
            />
          </div>,
        );

      case 'pricing':
        return wrapSectionVisibility(
          sec,
          renderState,
          <div
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'Pricing & Memberships' : 'الباقات والأسعار'}
          >
            <BoslaPricingSection
              plans={liveLayout?.pricingPlans ?? []}
              badgeAr={
                isEn ? liveConfig?.pricing?.badgeEn || liveConfig?.pricing?.badgeAr : liveConfig?.pricing?.badgeAr
              }
              titleAr={
                (isEn ? liveConfig?.pricing?.titleEn || liveConfig?.pricing?.titleAr : liveConfig?.pricing?.titleAr) ||
                t('pricing.title')
              }
              subtitleAr={
                (isEn
                  ? liveConfig?.pricing?.subtitleEn || liveConfig?.pricing?.subtitleAr
                  : liveConfig?.pricing?.subtitleAr) || t('pricing.subtitle')
              }
              featuredBadgeAr={
                isEn
                  ? liveConfig?.pricing?.featuredBadgeEn || liveConfig?.pricing?.featuredBadgeAr
                  : liveConfig?.pricing?.featuredBadgeAr
              }
              ctaLabelAr={
                isEn
                  ? liveConfig?.pricing?.ctaLabelEn || liveConfig?.pricing?.ctaLabelAr
                  : liveConfig?.pricing?.ctaLabelAr
              }
              editorActive={editorActive}
              onSelectSectionInEditor={() => selectSection(sec.id)}
            />
          </div>,
        );

      case 'trainers':
        if (!(liveLayout?.trainers?.length > 0) && !editorActive) return null;
        return wrapSectionVisibility(
          sec,
          renderState,
          <div
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'Instructors & Experts' : 'المدربون والخبراء'}
          >
            <BoslaTrainersMarquee
              trainers={liveLayout?.trainers ?? []}
              badgeAr={
                isEn ? liveConfig?.trainers?.badgeEn || liveConfig?.trainers?.badgeAr : liveConfig?.trainers?.badgeAr
              }
              titleAr={isEn ? liveConfig?.trainers?.titleEn || liveConfig?.trainers?.titleAr : liveConfig?.trainers?.titleAr}
              subtitleAr={
                isEn
                  ? liveConfig?.trainers?.subtitleEn || liveConfig?.trainers?.subtitleAr
                  : liveConfig?.trainers?.subtitleAr
              }
              autoSpeedSeconds={liveConfig?.trainers?.autoSpeedSeconds}
              editorActive={editorActive}
              onSelectSectionInEditor={() => selectSection(sec.id)}
            />
          </div>,
        );

      case 'testimonials':
        if (!(liveLayout?.testimonials?.length > 0) && !editorActive) return null;
        return wrapSectionVisibility(
          sec,
          renderState,
          <div
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'Trainee Testimonials' : 'تجارب المتدربين'}
          >
            <BoslaTestimonialsSection
              testimonials={liveLayout?.testimonials ?? []}
              badgeAr={
                isEn
                  ? liveConfig?.testimonials?.badgeEn || liveConfig?.testimonials?.badgeAr
                  : liveConfig?.testimonials?.badgeAr
              }
              titleAr={
                isEn
                  ? liveConfig?.testimonials?.titleEn || liveConfig?.testimonials?.titleAr
                  : liveConfig?.testimonials?.titleAr
              }
              subtitleAr={
                isEn
                  ? liveConfig?.testimonials?.subtitleEn || liveConfig?.testimonials?.subtitleAr
                  : liveConfig?.testimonials?.subtitleAr
              }
              editorActive={editorActive}
              onSelectSectionInEditor={() => selectSection(sec.id)}
            />
          </div>,
        );

      case 'partners':
      case 'contact':
        return null;

      case 'faq':
        if (faqList.length === 0 && !editorActive) return null;
        return wrapSectionVisibility(
          sec,
          renderState,
          <section
            id="faqs"
            data-testid="homepage-faqs-section"
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'FAQ' : 'الأسئلة الشائعة'}
            data-section-state={faqList.length === 0 ? 'enabled-empty' : undefined}
            onClick={() => selectSection(sec.id)}
            style={{
              backgroundColor: 'var(--bosla-navy-deep)',
              backgroundImage: 'var(--bosla-band-faq)',
            }}
            className="py-16 sm:py-20 text-[var(--bosla-color-ink)]"
          >
            <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">
              <div className="text-center space-y-2">
                <p
                  data-bosla-live-field="faq.badge"
                  className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
                >
                  {(isEn ? liveConfig?.faq?.badgeEn || liveConfig?.faq?.badgeAr : liveConfig?.faq?.badgeAr) ||
                    t('faq.badge')}
                </p>
                <h2
                  data-bosla-live-field="faq.title"
                  className="text-2xl sm:text-3xl font-black text-[var(--bosla-color-ink)] bosla-display-font"
                >
                  {(isEn
                    ? liveConfig?.faq?.titleEn || liveConfig?.faq?.titleAr
                    : liveConfig?.faq?.titleAr) || t('faq.title')}
                </h2>
                <p
                  data-bosla-live-field="faq.subtitle"
                  className="text-xs sm:text-sm font-medium text-[var(--bosla-color-ink-muted)]"
                >
                  {(isEn
                    ? liveConfig?.faq?.subtitleEn || liveConfig?.faq?.subtitleAr
                    : liveConfig?.faq?.subtitleAr) || t('faq.subtitle')}
                </p>
              </div>
              {faqList.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[var(--bosla-home-border-strong)] p-6 text-center text-xs font-extrabold text-[#F5B94A]">
                  {isEn
                    ? 'Section Enabled — Add FAQs in Live Editor > FAQs or CMS Settings'
                    : 'هذا القسم مفعّل للعرض — أضف أسئلة شائعة من محرر الأسئلة أو إدارة المحتوى لتظهر للزوار'}
                </p>
              ) : (
                <div className="space-y-3">
                  {faqList.map((faq, idx) => (
                    <details
                      key={faq.id || idx}
                      open={idx === 0}
                      className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-4 transition-colors open:border-[var(--bosla-home-border-strong)] open:bg-[var(--bosla-color-surface-elevated)]"
                    >
                      <summary className="cursor-pointer text-sm sm:text-base font-extrabold text-[var(--bosla-color-ink)]">
                        {isEn ? faq.questionEn || faq.questionAr : faq.questionAr}
                      </summary>
                      <p className="mt-2.5 text-xs sm:text-sm leading-relaxed font-medium text-[var(--bosla-color-ink-muted)]">
                        {isEn ? faq.answerEn || faq.answerAr : faq.answerAr}
                      </p>
                    </details>
                  ))}
                </div>
              )}
            </div>
          </section>,
        );

      default:
        return null;
    }
  };

  return (
    <HomepageShell
      motionPaused={motionPaused}
      onToggleMotion={onToggleMotion}
      liveConfig={liveConfig}
      contactFallback={intro}
      careersCount={liveLayout?.careersCount ?? 0}
      onEditorActiveChange={onEditorActiveChange}
      externalSelectedSection={externalSelectedSection}
      onSelectSectionInEditor={selectSection}
    >
      <div ref={rootRef} className="w-full overflow-x-clip">
        {canonicalSections.map((sec) => (
          <React.Fragment key={sec.id}>
            {renderSection(sec)}
            {sec.type === 'hero' && !editorActive && <HomeQuickLinks isEn={isEn} />}
          </React.Fragment>
        ))}
        <section id="partners" data-bosla-section="partners"
          className="bg-[var(--bosla-color-surface)] px-4 py-12 text-center sm:px-8 sm:py-16"
          aria-labelledby="home-partners-heading">
          <h2 id="home-partners-heading" className="text-2xl font-extrabold text-[var(--bosla-color-ink)]">
            {isEn ? 'Our partners' : 'شركاؤنا'}
          </h2>
          {partnerLogos.length > 0 ? (
            <ul className="mx-auto mt-7 flex max-w-5xl flex-wrap justify-center gap-x-8 gap-y-5">
              {partnerLogos.map((partner: { id: string; nameAr: string; nameEn?: string | null; logoUrl: string }) => (
                <li key={partner.id} className="grid h-20 w-36 place-items-center">
                  <img src={partner.logoUrl} alt={isEn ? partner.nameEn || partner.nameAr : partner.nameAr}
                    width={144} height={80} loading="lazy" decoding="async" className="h-20 w-36 object-contain" />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </HomepageShell>
  );
}
