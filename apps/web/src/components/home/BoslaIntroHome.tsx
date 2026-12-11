'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Award,
  Briefcase,
  Building2,
  EyeOff,
  LifeBuoy,
  Mail,
  MapPin,
  MessageCircle,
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
import { BoslaPartnersSection } from './BoslaPartnersSection';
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
  const whatsappClean = (liveConfig?.contact?.whatsapp || intro?.whatsapp || '').replace(/[^0-9]/g, '');
  const supportEmail = (liveConfig?.contact?.email || intro?.email || '').trim();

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

  const configuredSocials = [
    {
      linkId: 'social.facebook',
      label: isEn ? 'Facebook' : 'فيسبوك',
      href: resolveEditorialHref(
        liveConfig,
        'social.facebook',
        activeLocale,
        liveConfig?.social?.facebookUrl || '',
      ),
    },
    {
      linkId: 'social.youtube',
      label: isEn ? 'YouTube' : 'يوتيوب',
      href: resolveEditorialHref(
        liveConfig,
        'social.youtube',
        activeLocale,
        liveConfig?.social?.youtubeUrl || '',
      ),
    },
    {
      linkId: 'social.linkedin',
      label: isEn ? 'LinkedIn' : 'لينكدإن',
      href: resolveEditorialHref(
        liveConfig,
        'social.linkedin',
        activeLocale,
        liveConfig?.social?.linkedinUrl || '',
      ),
    },
    {
      linkId: 'social.instagram',
      label: isEn ? 'Instagram' : 'إنستجرام',
      href: resolveEditorialHref(
        liveConfig,
        'social.instagram',
        activeLocale,
        liveConfig?.social?.instagramUrl || '',
      ),
    },
    {
      linkId: 'social.x',
      label: 'X',
      href: resolveEditorialHref(
        liveConfig,
        'social.x',
        activeLocale,
        liveConfig?.social?.xUrl || '',
      ),
    },
  ].filter((item) => Boolean(item.href && /^https?:\/\//i.test(item.href)));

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

      case 'partners': {
        const partnersCfg = !Array.isArray(liveConfig?.partners) ? liveConfig?.partners : undefined;
        const resolvedPartnersHref = resolveEditorialHref(
          liveConfig,
          'partners.cta',
          activeLocale,
          '/partner-apply',
        );
        return wrapSectionVisibility(
          sec,
          renderState,
          <div
            data-bosla-section={sec.id}
            data-bosla-section-label={isEn ? 'Success Partners' : 'شركاؤنا وزر الشراكة'}
            onClick={() => selectSection(sec.id)}
          >
            <BoslaPartnersSection
              partners={partnersList}
              badgeAr={
                isEn
                  ? partnersCfg?.badgeEn || partnersCfg?.badgeAr || undefined
                  : partnersCfg?.badgeAr || undefined
              }
              titleAr={
                isEn
                  ? partnersCfg?.titleEn || partnersCfg?.titleAr || undefined
                  : partnersCfg?.titleAr || undefined
              }
              subtitleAr={
                isEn
                  ? partnersCfg?.subtitleEn || partnersCfg?.subtitleAr || undefined
                  : partnersCfg?.subtitleAr || undefined
              }
              ctaLabelAr={
                (isEn
                  ? partnersCfg?.ctaLabelEn || partnersCfg?.ctaLabelAr
                  : partnersCfg?.ctaLabelAr) || t('partners.ctaJoin')
              }
              ctaHref={resolvedPartnersHref}
            />
          </div>,
        );
      }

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

      case 'contact': {
        const partnersHrefForContact = resolveEditorialHref(
          liveConfig,
          'contact.partnerCard',
          activeLocale,
          '/partner-apply',
        );
        const contactWhatsappHref = resolveEditorialHref(
          liveConfig,
          'contact.whatsapp',
          activeLocale,
          whatsappClean ? `https://wa.me/${whatsappClean}` : '',
        );
        const contactEmailHref = resolveEditorialHref(
          liveConfig,
          'contact.email',
          activeLocale,
          supportEmail ? `mailto:${supportEmail}` : '',
        );
        const cCfg = liveConfig?.contact ?? {};
        return wrapSectionVisibility(
          sec,
          renderState,
          <section
            id="contact"
            data-bosla-section="contact"
            data-bosla-section-label={isEn ? 'Contact & Portal Access' : 'التواصل والقنوات الرسمية'}
            onClick={() => selectSection('contact')}
            style={{
              backgroundColor: 'var(--bosla-navy-primary)',
              backgroundImage: 'var(--bosla-band-contact)',
            }}
            className="relative overflow-hidden py-16 sm:py-20 text-[var(--bosla-color-ink)]"
            aria-label={isEn ? 'Direct contact & portal links' : 'التواصل المباشر وبوابة الدخول'}
          >
            <div className="mx-auto max-w-[1320px] px-4 sm:px-8 space-y-12">
              <div className="grid gap-10 lg:grid-cols-12 items-start">
                <div className="lg:col-span-5 space-y-6">
                  <div className="space-y-3">
                    <p
                      data-bosla-live-field="contact.badge"
                      className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
                    >
                      {(isEn ? cCfg.badgeEn || cCfg.badgeAr : cCfg.badgeAr) || t('contact.badge')}
                    </p>
                    <h2
                      data-bosla-live-field="contact.title"
                      className="text-[clamp(1.75rem,3vw,2.5rem)] font-black leading-[1.28] text-[var(--bosla-color-ink)] bosla-display-font"
                    >
                      {(isEn ? cCfg.titleEn || cCfg.titleAr : cCfg.titleAr) || t('contact.title')}
                    </h2>
                    <p
                      data-bosla-live-field="contact.subtitle"
                      className="text-sm sm:text-base leading-[1.75] font-medium text-[var(--bosla-color-ink-muted)]"
                    >
                      {(isEn ? cCfg.subtitleEn || cCfg.subtitleAr : cCfg.subtitleAr) || t('contact.subtitle')}
                    </p>
                  </div>

                  <div className="divide-y divide-[var(--bosla-home-divider)] border-y border-[var(--bosla-home-divider)]">
                    {(whatsappClean || contactWhatsappHref) && contactWhatsappHref && (
                      <BoslaEditorialLink
                        href={contactWhatsappHref}
                        linkId="contact.whatsapp"
                        onClick={(e) => e.stopPropagation()}
                        className="flex min-h-[48px] items-center justify-between py-2.5 text-sm font-extrabold text-[var(--bosla-color-ink)] transition-colors hover:text-[var(--bosla-color-success-bg)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <MessageCircle className="h-4 w-4 text-[var(--bosla-color-success-bg)]" strokeWidth={1.8} aria-hidden="true" />
                          <span data-bosla-live-field="contact.whatsappLabel">
                            {(isEn ? cCfg.whatsappLabelEn || cCfg.whatsappLabelAr : cCfg.whatsappLabelAr) ||
                              t('home.contact.whatsappLabel')}
                          </span>
                        </span>
                        {whatsappClean && (
                          <bdi dir="ltr" className="text-xs font-extrabold text-[var(--bosla-color-ink-muted)] tabular-nums">
                            +{whatsappClean}
                          </bdi>
                        )}
                      </BoslaEditorialLink>
                    )}
                    {(supportEmail || contactEmailHref) && contactEmailHref && (
                      <BoslaEditorialLink
                        href={contactEmailHref}
                        linkId="contact.email"
                        onClick={(e) => e.stopPropagation()}
                        className="flex min-h-[48px] items-center justify-between py-2.5 text-sm font-extrabold text-[var(--bosla-color-ink)] transition-colors hover:text-[var(--bosla-color-purple-ink)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Mail className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
                          <span data-bosla-live-field="contact.emailLabel">
                            {(isEn ? cCfg.emailLabelEn || cCfg.emailLabelAr : cCfg.emailLabelAr) ||
                              t('home.contact.emailLabel')}
                          </span>
                        </span>
                        {supportEmail && (
                          <bdi dir="ltr" className="text-xs font-extrabold text-[var(--bosla-color-ink-muted)]">
                            {supportEmail}
                          </bdi>
                        )}
                      </BoslaEditorialLink>
                    )}
                    <div className="flex min-h-[48px] items-center gap-2.5 py-2.5 text-xs font-extrabold text-[var(--bosla-color-ink-muted)]">
                      <MapPin className="h-4 w-4 text-[var(--bosla-color-purple-ink)] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span data-bosla-live-field="contact.address">
                        {(isEn ? cCfg.addressEn || cCfg.addressAr : cCfg.addressAr) ||
                          (isEn ? 'Cairo, Egypt' : 'القاهرة، جمهورية مصر العربية')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <div className="rounded-3xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] p-6 sm:p-8 space-y-6">
                    <div className="border-b border-[var(--bosla-home-divider)] pb-4 space-y-1.5">
                      <h3
                        data-bosla-i18n-key="home.contact.channelsTitle"
                        className="text-lg sm:text-xl font-black text-[var(--bosla-color-ink)] bosla-display-font"
                      >
                        {t('home.contact.channelsTitle')}
                      </h3>
                      <p
                        data-bosla-i18n-key="home.contact.channelsSubtitle"
                        className="text-xs sm:text-sm font-medium text-[var(--bosla-color-ink-muted)]"
                      >
                        {t('home.contact.channelsSubtitle')}
                      </p>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-2 text-xs sm:text-sm">
                      <BoslaEditorialLink
                        href={partnersHrefForContact}
                        linkId="contact.partnerCard"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-4 hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] transition-colors space-y-1.5 block"
                      >
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--bosla-color-ink)]">
                          <Building2 className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                          {t('nav.partnerApply')}
                        </span>
                        <p data-bosla-i18n-key="home.contact.partnerDesc" className="text-xs font-medium text-[var(--bosla-color-ink-muted)]">
                          {t('home.contact.partnerDesc')}
                        </p>
                      </BoslaEditorialLink>

                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'contact.supportCard', activeLocale, '/support')}
                        linkId="contact.supportCard"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-4 hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] transition-colors space-y-1.5 block"
                      >
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--bosla-color-ink)]">
                          <LifeBuoy className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                          <span data-bosla-i18n-key="home.contact.supportTitle">{t('home.contact.supportTitle')}</span>
                        </span>
                        <p data-bosla-i18n-key="home.contact.supportDesc" className="text-xs font-medium text-[var(--bosla-color-ink-muted)]">
                          {t('home.contact.supportDesc')}
                        </p>
                      </BoslaEditorialLink>

                      <BoslaEditorialLink
                        href={resolveEditorialHref(
                          liveConfig,
                          'contact.verifyCard',
                          activeLocale,
                          '/certificates/verify',
                        )}
                        linkId="contact.verifyCard"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-4 hover:border-[#77E2B5]/45 hover:bg-[var(--bosla-color-surface-elevated)] transition-colors space-y-1.5 block"
                      >
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--bosla-color-ink)]">
                          <Award className="h-4 w-4 text-[var(--bosla-color-success-bg)]" aria-hidden="true" />
                          {t('nav.verifyCert')}
                        </span>
                        <p data-bosla-i18n-key="home.contact.verifyDesc" className="text-xs font-medium text-[var(--bosla-color-ink-muted)]">
                          {t('home.contact.verifyDesc')}
                        </p>
                      </BoslaEditorialLink>

                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'contact.careersCard', activeLocale, '/careers')}
                        linkId="contact.careersCard"
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-4 hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] transition-colors space-y-1.5 block"
                      >
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--bosla-color-ink)]">
                          <Briefcase className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                          {t('nav.careers')}
                        </span>
                        <p data-bosla-i18n-key="home.contact.careersDesc" className="text-xs font-medium text-[var(--bosla-color-ink-muted)]">
                          {t('home.contact.careersDesc')}
                        </p>
                      </BoslaEditorialLink>
                    </div>

                    {configuredSocials.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--bosla-home-divider)] pt-4 text-xs">
                        <span className="font-extrabold text-[var(--bosla-color-ink-muted)] me-1">
                          {t('home.contact.socialsPrefix')}
                        </span>
                        {configuredSocials.map((s) => (
                          <BoslaEditorialLink
                            key={s.linkId}
                            href={s.href}
                            linkId={s.linkId}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3 py-1.5 font-extrabold text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)] hover:text-white"
                          >
                            {s.label}
                          </BoslaEditorialLink>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Grounded Royal-Purple Portal Bar */}
              <div className="rounded-3xl bg-[image:var(--bosla-gradient-purple)] p-6 sm:p-9 text-[var(--bosla-color-white)] flex flex-wrap items-center justify-between gap-6 shadow-[0_24px_48px_-24px_rgba(94,34,220,0.48)]">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 p-2">
                    <img
                      src="/images/brand/bosla-logo.webp"
                      alt={t('brand.shortName')}
                      width={34}
                      height={34}
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <div>
                    <h2
                      data-bosla-live-field="contact.portalCtaTitle"
                      className="text-[clamp(1.2rem,2vw,1.6rem)] font-black text-[var(--bosla-color-white)] mb-1 bosla-display-font"
                    >
                      {(isEn ? cCfg.portalCtaTitleEn || cCfg.portalCtaTitleAr : cCfg.portalCtaTitleAr) ||
                        (isEn ? 'BOSLA Academy for Livestock & Poultry Mastery' : 'بوصلة للإنتاج الحيواني والداجني')}
                    </h2>
                    <p
                      data-bosla-live-field="contact.portalCtaSubtitle"
                      className="text-xs sm:text-sm text-[#EDE9FE] font-semibold"
                    >
                      {(isEn ? cCfg.portalCtaSubtitleEn || cCfg.portalCtaSubtitleAr : cCfg.portalCtaSubtitleAr) ||
                        (isEn
                          ? 'Secure learning portal for trainees, instructors, and partner organizations'
                          : 'بوابة الدخول الآمن للمتدربين والمدربين والمؤسسات المسجلة')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'contact.portalCourses', activeLocale, '/courses')}
                    linkId="contact.portalCourses"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/35 bg-white/12 px-5 text-sm font-bold text-[var(--bosla-color-white)] transition-colors hover:bg-white/22"
                  >
                    {t('nav.courses')}
                  </BoslaEditorialLink>
                  {!user ? (
                    <>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'contact.portalLogin', activeLocale, '/login')}
                        linkId="contact.portalLogin"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/35 bg-transparent px-5 text-sm font-bold text-[var(--bosla-color-white)] transition-colors hover:bg-white/12"
                      >
                        {t('nav.login')}
                      </BoslaEditorialLink>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(
                          liveConfig,
                          'contact.portalPrimaryCta',
                          activeLocale,
                          '/register',
                        )}
                        liveField="contact.portalCtaButton"
                        linkId="contact.portalPrimaryCta"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--bosla-color-white)] px-5 text-sm font-extrabold text-[#3002A5] transition-colors hover:bg-[#EDEDFD]"
                      >
                        {(isEn ? cCfg.portalCtaButtonEn || cCfg.portalCtaButtonAr : cCfg.portalCtaButtonAr) ||
                          t('nav.register')}
                      </BoslaEditorialLink>
                    </>
                  ) : requiresPasskeyEnrollment ? (
                    <Link
                      href="/security/passkey-setup"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--bosla-color-white)] px-5 text-sm font-extrabold text-[#3002A5] transition-colors hover:bg-[#EDEDFD]"
                    >
                      {t('nav.completeVerification')}
                    </Link>
                  ) : (
                    <Link
                      href={primaryDash.href}
                      data-bosla-live-field="contact.portalCtaButton"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--bosla-color-white)] px-5 text-sm font-extrabold text-[#3002A5] transition-colors hover:bg-[#EDEDFD]"
                    >
                      {(isEn ? cCfg.portalCtaButtonEn || cCfg.portalCtaButtonAr : cCfg.portalCtaButtonAr) ||
                        t('home.nav.dashboard')}
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </section>,
        );
      }

      default:
        return null;
    }
  };

  return (
    <HomepageShell
      motionPaused={motionPaused}
      onToggleMotion={onToggleMotion}
      liveConfig={liveConfig}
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
      </div>
    </HomepageShell>
  );
}
