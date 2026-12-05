'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useMuseAssistant } from '@/lib/useMuseAssistant';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { BoslaSiteEditTrigger } from '@/components/live-editor/BoslaSiteEditTrigger';
import {
  BoslaEditorialLink,
  resolveEditorialHref,
} from '@/components/live-editor/BoslaEditorialLink';
import { useHomeLenis } from './BoslaLenisProvider';

export function HomepageShell({
  motionPaused,
  onToggleMotion,
  liveConfig,
  careersCount = 0,
  onEditorActiveChange,
  onSelectSectionInEditor,
  externalSelectedSection,
  children,
}: {
  motionPaused: boolean;
  onToggleMotion: () => void;
  liveConfig?: any;
  careersCount?: number;
  onEditorActiveChange?: (active: boolean) => void;
  onSelectSectionInEditor?: (sectionKey: string) => void;
  externalSelectedSection?: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user, requiresPasskeyEnrollment, logout } = useAuth();
  const { locale: uiLocale, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const assistant = useMuseAssistant();
  const activeLocale = editorContentLocale ?? uiLocale;
  const isEn = activeLocale === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const hCfg = liveConfig?.header ?? {};
  const fCfg = liveConfig?.footer ?? {};
  const HOME_ANCHORS = [
    {
      linkId: 'header.navCourses',
      href: resolveEditorialHref(liveConfig, 'header.navCourses', activeLocale, '#courses-showcase'),
      field: 'header.navCoursesLabel',
      label:
        (isEn
          ? hCfg.navCoursesLabelEn || hCfg.navCoursesLabelAr
          : hCfg.navCoursesLabelAr) || t('nav.courses'),
    },
    {
      linkId: 'header.navPricing',
      href: resolveEditorialHref(liveConfig, 'header.navPricing', activeLocale, '#pricing'),
      field: 'header.navPricingLabel',
      label:
        (isEn
          ? hCfg.navPricingLabelEn || hCfg.navPricingLabelAr
          : hCfg.navPricingLabelAr) || t('nav.pricing'),
    },
    {
      linkId: 'header.navTrainers',
      href: resolveEditorialHref(liveConfig, 'header.navTrainers', activeLocale, '#trainers'),
      field: 'header.navTrainersLabel',
      label:
        (isEn
          ? hCfg.navTrainersLabelEn || hCfg.navTrainersLabelAr
          : hCfg.navTrainersLabelAr) || t('trainers.badge'),
    },
    {
      linkId: 'header.navPartners',
      href: resolveEditorialHref(liveConfig, 'header.navPartners', activeLocale, '#partners'),
      field: 'header.navPartnersLabel',
      label:
        (isEn
          ? hCfg.navPartnersLabelEn || hCfg.navPartnersLabelAr
          : hCfg.navPartnersLabelAr) || (isEn ? 'Partners' : 'شركاؤنا'),
    },
    {
      linkId: 'header.navContact',
      href: resolveEditorialHref(liveConfig, 'header.navContact', activeLocale, '#contact'),
      field: 'header.navContactLabel',
      label:
        (isEn
          ? hCfg.navContactLabelEn || hCfg.navContactLabelAr
          : hCfg.navContactLabelAr) || t('nav.contact'),
    },
  ];
  const DRAWER_ANCHORS = HOME_ANCHORS;
  const FOOTER_ANCHORS = [
    {
      linkId: 'footer.coursesAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.coursesAnchor', activeLocale, '#courses-showcase'),
      label: HOME_ANCHORS[0].label,
    },
    {
      linkId: 'footer.pricingAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.pricingAnchor', activeLocale, '#pricing'),
      label: HOME_ANCHORS[1].label,
    },
    {
      linkId: 'footer.trainersAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.trainersAnchor', activeLocale, '#trainers'),
      label: HOME_ANCHORS[2].label,
    },
    {
      linkId: 'footer.partnersAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.partnersAnchor', activeLocale, '#partners'),
      label: HOME_ANCHORS[3].label,
    },
    {
      linkId: 'footer.contactAnchor',
      href: resolveEditorialHref(liveConfig, 'footer.contactAnchor', activeLocale, '#contact'),
      label: HOME_ANCHORS[4].label,
    },
  ];
  const lenisControl = useHomeLenis();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);
  const primaryDash = getDefaultDashboardForUser(user, activeLocale);

  const handleAnchorNav = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    closeDrawer = false,
  ) => {
    if (!href.startsWith('#')) return;
    const target = document.getElementById(href.slice(1));
    if (!target) return;
    e.preventDefault();
    if (closeDrawer) {
      setMobileOpen(false);
      lenisControl?.setScrollLocked(false);
    }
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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 28);
        ticking = false;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    lenisControl?.setScrollLocked(mobileOpen);
    if (!mobileOpen) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      lenisControl?.setScrollLocked(false);
    };
  }, [lenisControl, mobileOpen]);

  const closeMenu = () => {
    setMobileOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    router.refresh();
  };

  const announcementText = isEn
    ? hCfg.announcementEn || hCfg.announcementTextEn || hCfg.announcementAr || hCfg.announcementTextAr
    : hCfg.announcementAr || hCfg.announcementTextAr;
  const showAnnouncement = Boolean(
    (hCfg.announcementEnabled || hCfg.showAnnouncement) && announcementText,
  );
  const brandNameText = isEn
    ? hCfg.brandNameEn || hCfg.brandNameAr || t('brand.name')
    : hCfg.brandNameAr || t('brand.name');
  const headerLoginLabel = isEn
    ? hCfg.loginLabelEn || hCfg.loginLabelAr || t('nav.login')
    : hCfg.loginLabelAr || t('nav.login');
  const headerCtaLabel = isEn
    ? hCfg.ctaLabelEn || hCfg.primaryCtaLabelEn || hCfg.ctaLabelAr || hCfg.primaryCtaLabelAr || t('nav.register')
    : hCfg.ctaLabelAr || hCfg.primaryCtaLabelAr || t('nav.register');
  const headerCtaHref = resolveEditorialHref(
    liveConfig,
    'header.primaryCta',
    activeLocale,
    hCfg.ctaHref || hCfg.primaryCtaHref || '/register',
  );
  const headerLoginHref = resolveEditorialHref(
    liveConfig,
    'header.login',
    activeLocale,
    hCfg.loginHref || '/login',
  );
  const headerAllCoursesHref = resolveEditorialHref(
    liveConfig,
    'header.navAllCourses',
    activeLocale,
    '/courses',
  );
  const headerCareersHref = resolveEditorialHref(
    liveConfig,
    'header.navCareers',
    activeLocale,
    hCfg.navCareersHref || '/careers',
  );
  const brandLogoHref = resolveEditorialHref(
    liveConfig,
    'header.brandLogo',
    activeLocale,
    '/',
  );
  const careersVisible = liveConfig?.careers?.visible !== false && (careersCount ?? 0) >= 0;
  const careersLabel = isEn
    ? hCfg.navCareersLabelEn || liveConfig?.careers?.navLabelEn || hCfg.navCareersLabelAr || liveConfig?.careers?.navLabelAr || t('nav.careers')
    : hCfg.navCareersLabelAr || liveConfig?.careers?.navLabelAr || t('nav.careers');

  const whatsappRaw = liveConfig?.contact?.whatsapp || '';
  const whatsappClean = whatsappRaw.replace(/[^0-9]/g, '');
  const supportEmail = (liveConfig?.contact?.email || '').trim();
  const footerWhatsappHref = resolveEditorialHref(
    liveConfig,
    'footer.whatsapp',
    activeLocale,
    whatsappClean ? `https://wa.me/${whatsappClean}` : '',
  );
  const footerEmailHref = resolveEditorialHref(
    liveConfig,
    'footer.email',
    activeLocale,
    supportEmail ? `mailto:${supportEmail}` : '',
  );
  const configuredSocials = [
    {
      key: 'facebook',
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
      key: 'youtube',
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
      key: 'linkedin',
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
      key: 'instagram',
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
      key: 'x',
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

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      style={{ backgroundColor: 'var(--bosla-navy-deep)' }}
      className="bosla-public-scope bosla-home-scope flex min-h-screen flex-col text-[var(--bosla-color-ink)]"
    >
      <a
        href="#main-content"
        className="visually-hidden focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[90] focus:rounded-lg focus:bg-[var(--bosla-color-purple-royal)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-[var(--bosla-color-white)]"
      >
        {t('a11y.skipToContent')}
      </a>

      {/* Fixed BOSLA Navy Header Bar with Royal Purple Accents */}
      <header
        data-bosla-section="header"
        data-bosla-section-label={isEn ? 'Top Header & Navigation' : 'الشريط العلوي والقائمة'}
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled
            ? 'border-b border-[var(--bosla-home-border-strong)] bg-[rgba(8,15,58,0.94)] backdrop-blur-xl shadow-[0_14px_34px_-16px_rgba(4,8,28,0.78)]'
            : 'border-b border-[var(--bosla-home-border)] bg-[rgba(12,20,68,0.84)] backdrop-blur-md'
        }`}
      >
        {showAnnouncement && (
          <div
            data-bosla-live-field="header.announcement"
            className="bg-[image:var(--bosla-gradient-purple)] px-4 py-1.5 text-center text-xs font-bold text-[var(--bosla-color-white)]"
          >
            {announcementText}
          </div>
        )}

        <div className="mx-auto flex h-[68px] w-full max-w-[1360px] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8">
          <BoslaEditorialLink
            href={brandLogoHref}
            linkId="header.brandLogo"
            className="group inline-flex min-w-0 items-center gap-2 sm:gap-2.5 shrink"
          >
            <span className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-1.5 shadow-sm transition-transform group-hover:scale-[1.03]">
              <img
                src="/images/brand/bosla-logo.webp"
                alt={t('brand.logoAlt')}
                width={28}
                height={28}
                className="h-full w-full object-contain"
              />
            </span>
            <div className="flex min-w-0 items-center gap-2">
              <span
                data-bosla-live-field="header.brandName"
                className="truncate text-[0.95rem] sm:text-lg font-extrabold text-[var(--bosla-color-white)] transition-colors group-hover:text-[var(--bosla-color-purple-ink)] bosla-display-font whitespace-nowrap"
              >
                {brandNameText}
              </span>
              <small
                data-bosla-i18n-key="home.brand.shortSub"
                className="hidden 2xl:inline-block border-s border-[var(--bosla-home-divider)] ps-2.5 text-xs font-bold text-[var(--bosla-color-ink-muted)] whitespace-nowrap"
              >
                {t('home.brand.shortSub')}
              </small>
            </div>
          </BoslaEditorialLink>

          {/* Desktop Center Navigation Rail */}
          <nav
            aria-label={t('a11y.mainNav')}
            className="hidden lg:flex items-center gap-0.5 rounded-full border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)]/92 px-1.5 py-1 min-w-0 shadow-sm"
          >
            {HOME_ANCHORS.map((item) => (
              <BoslaEditorialLink
                key={item.linkId}
                href={item.href}
                liveField={item.field}
                linkId={item.linkId}
                onAnchorClick={(e, h) => handleAnchorNav(e, h)}
                className="rounded-full px-2 py-1.5 text-[0.75rem] xl:text-[0.8rem] font-bold text-[var(--bosla-color-ink)] transition-colors hover:bg-[var(--bosla-color-surface-elevated)] hover:text-white whitespace-nowrap"
              >
                {item.label}
              </BoslaEditorialLink>
            ))}
            <span className="mx-0.5 h-4 w-px bg-[var(--bosla-home-border)] shrink-0" aria-hidden="true" />
            <BoslaEditorialLink
              href={headerAllCoursesHref}
              i18nKey="home.nav.allCourses"
              linkId="header.navAllCourses"
              className="rounded-full px-2 py-1.5 text-[0.75rem] xl:text-[0.8rem] font-extrabold text-[var(--bosla-color-purple-ink)] transition-colors hover:bg-[var(--bosla-color-purple-soft)] whitespace-nowrap"
            >
              {t('home.nav.allCourses')}
            </BoslaEditorialLink>
            <BoslaEditorialLink
              href={resolveEditorialHref(liveConfig, 'header.navTeaching', activeLocale, '/teaching')}
              i18nKey="nav.teachWithBosla"
              linkId="header.navTeaching"
              data-testid="nav-teach-desktop"
              className="rounded-full px-2 py-1.5 text-[0.75rem] xl:text-[0.8rem] font-bold text-[var(--bosla-color-ink)] transition-colors hover:bg-[var(--bosla-color-surface-elevated)] hover:text-white whitespace-nowrap"
            >
              {t('nav.teachWithBosla')}
            </BoslaEditorialLink>
            {assistant.enabled &&
              (assistant.displayMode === 'EMBED' ? (
                <Link
                  href="/ask-sara"
                  data-bosla-live-field="assistant.buttonLabel"
                  data-testid="nav-ask-sara-desktop"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#C084FC]/45 bg-[#6B21A8]/25 px-2.5 xl:px-3 py-1.5 text-[0.76rem] xl:text-[0.84rem] font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#6B21A8]/45 hover:text-white whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{assistant.buttonLabel}</span>
                </Link>
              ) : (
                <a
                  href={assistant.museUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  data-bosla-live-field="assistant.buttonLabel"
                  data-testid="nav-ask-sara-desktop"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#C084FC]/45 bg-[#6B21A8]/25 px-2.5 xl:px-3 py-1.5 text-[0.76rem] xl:text-[0.84rem] font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#6B21A8]/45 hover:text-white whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{assistant.buttonLabel}</span>
                </a>
              ))}
            {careersVisible && (
              <BoslaEditorialLink
                href={headerCareersHref}
                liveField="header.navCareersLabel"
                linkId="header.navCareers"
                className="hidden xl:inline-block rounded-full px-2.5 py-1.5 text-[0.8rem] font-bold text-[var(--bosla-color-ink-muted)] transition-colors hover:bg-[var(--bosla-color-surface-elevated)] hover:text-white whitespace-nowrap"
              >
                {careersLabel}
              </BoslaEditorialLink>
            )}
          </nav>

          {/* Right Auth, Language & Accessibility Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher variant="compact" className="hidden sm:inline-flex" />

            <button
              type="button"
              onClick={onToggleMotion}
              aria-label={
                motionPaused
                  ? isEn
                    ? 'Resume Animations'
                    : 'تشغيل المؤثرات الحركية'
                  : isEn
                    ? 'Reduce Motion'
                    : 'تقليل المؤثرات الحركية'
              }
              title={
                motionPaused
                  ? isEn
                    ? 'Play Motion'
                    : 'تشغيل الحركة'
                  : isEn
                    ? 'Reduce Motion'
                    : 'تقليل الحركة'
              }
              className="hidden sm:inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)] transition-colors hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] hover:text-white cursor-pointer"
            >
              {motionPaused ? (
                <Play className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>

            {!user && (
              <>
                <BoslaEditorialLink
                  href={headerLoginHref}
                  liveField="header.loginLabel"
                  linkId="header.login"
                  className="hidden sm:inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] px-3.5 md:px-4 text-xs md:text-[0.875rem] font-extrabold text-[var(--bosla-color-ink)] transition-colors hover:border-[var(--bosla-color-purple-ink)] hover:bg-[var(--bosla-color-surface-elevated)] whitespace-nowrap"
                >
                  {headerLoginLabel}
                </BoslaEditorialLink>
                <BoslaEditorialLink
                  href={headerCtaHref}
                  liveField="header.primaryCtaLabel"
                  linkId="header.primaryCta"
                  className="inline-flex min-h-[42px] sm:min-h-[44px] items-center justify-center rounded-xl bg-[var(--bosla-color-purple-royal)] px-3 sm:px-3.5 md:px-4 text-xs md:text-[0.875rem] font-extrabold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] shadow-sm whitespace-nowrap"
                >
                  {headerCtaLabel}
                </BoslaEditorialLink>
              </>
            )}

            {user && requiresPasskeyEnrollment && (
              <Link
                href="/security/passkey-setup"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] px-3.5 md:px-4 text-xs md:text-sm font-bold text-[var(--bosla-color-purple-ink)] transition-colors hover:bg-[var(--bosla-color-purple-royal)] hover:text-[var(--bosla-color-white)] whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{t('nav.completeVerification')}</span>
              </Link>
            )}

            {isUnlocked && user && (
              <>
                <Link
                  href={primaryDash.href}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-3.5 md:px-4 text-xs md:text-sm font-bold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] shadow-sm whitespace-nowrap"
                >
                  <LayoutDashboard className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                  <span>{isEn ? 'Dashboard' : 'دخول البوابة'}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  aria-label={t('nav.logout')}
                  className="hidden sm:inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[rgba(255,156,170,0.35)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-danger-ink)] transition-colors hover:bg-[var(--bosla-color-danger-tint)] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                </button>
              </>
            )}

            <button
              ref={triggerRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="home-mobile-drawer"
              aria-label={t('nav.openMenu')}
              className="inline-flex lg:hidden h-11 w-11 items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)] cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            onClick={closeMenu}
            className="absolute inset-0 bg-[#050920]/75 backdrop-blur-sm"
          />
          <aside
            id="home-mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={t('a11y.mobileNav')}
            data-lenis-prevent
            className="relative flex h-full w-[min(86vw,340px)] flex-col justify-between overflow-y-auto overscroll-contain border-e border-[var(--bosla-home-border)] bg-[var(--bosla-navy-primary)] p-5 text-[var(--bosla-color-ink)]"
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--bosla-home-divider)] pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-1.5">
                    <img
                      src="/images/brand/bosla-logo.webp"
                      alt={t('brand.logoAlt')}
                      width={24}
                      height={24}
                      className="h-full w-full object-contain"
                    />
                  </span>
                  <span className="font-bold text-sm bosla-display-font text-[var(--bosla-color-white)]">
                    {brandNameText}
                  </span>
                </div>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={closeMenu}
                  aria-label={t('nav.closeMenu')}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3 py-2">
                <span className="text-xs font-bold text-[var(--bosla-color-ink-muted)]">
                  {t('common.language', undefined, isEn ? 'Language' : 'اللغة')}
                </span>
                <LanguageSwitcher variant="compact" />
              </div>

              <nav
                aria-label={t('a11y.mobileNav')}
                className="flex flex-col divide-y divide-[var(--bosla-home-divider)] border-y border-[var(--bosla-home-divider)]"
              >
                {DRAWER_ANCHORS.map((item) => (
                  <BoslaEditorialLink
                    key={`mob:${item.linkId}`}
                    href={item.href}
                    liveField={item.field}
                    linkId={item.linkId}
                    onAnchorClick={(e, h) => handleAnchorNav(e, h, true)}
                    onClick={() => {
                      if (!item.href.startsWith('#')) setMobileOpen(false);
                    }}
                    className="flex min-h-[48px] items-center justify-between px-2 text-sm font-bold text-[var(--bosla-color-ink)] hover:bg-[var(--bosla-color-surface)] hover:text-white"
                  >
                    <span>{item.label}</span>
                    <ArrowIcon className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
                  </BoslaEditorialLink>
                ))}
                <BoslaEditorialLink
                  href={headerAllCoursesHref}
                  linkId="header.navAllCourses"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between px-2 text-sm font-extrabold text-[var(--bosla-color-purple-ink)] hover:bg-[var(--bosla-color-surface)]"
                >
                  <span>{t('home.nav.fullCatalog')}</span>
                  <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                </BoslaEditorialLink>
                <BoslaEditorialLink
                  href={resolveEditorialHref(liveConfig, 'header.navTeaching', activeLocale, '/teaching')}
                  i18nKey="nav.teachWithBosla"
                  linkId="header.navTeaching"
                  data-testid="nav-teach-mobile"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between px-2 text-sm font-bold text-[var(--bosla-color-ink)] hover:bg-[var(--bosla-color-surface)] hover:text-white"
                >
                  <span>{t('nav.teachWithBosla')}</span>
                  <ArrowIcon className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                </BoslaEditorialLink>
                {assistant.enabled &&
                  (assistant.displayMode === 'EMBED' ? (
                    <Link
                      href="/ask-sara"
                      onClick={() => setMobileOpen(false)}
                      data-bosla-live-field="assistant.buttonLabel"
                      data-testid="nav-ask-sara-mobile"
                      className="flex min-h-[48px] items-center justify-between px-2 text-sm font-extrabold text-[#E9D5FF] bg-[#6B21A8]/18 hover:bg-[#6B21A8]/35"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                        <span>{assistant.buttonLabel}</span>
                      </span>
                      <ArrowIcon className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                    </Link>
                  ) : (
                    <a
                      href={assistant.museUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      referrerPolicy="no-referrer"
                      onClick={() => setMobileOpen(false)}
                      data-bosla-live-field="assistant.buttonLabel"
                      data-testid="nav-ask-sara-mobile"
                      className="flex min-h-[48px] items-center justify-between px-2 text-sm font-extrabold text-[#E9D5FF] bg-[#6B21A8]/18 hover:bg-[#6B21A8]/35"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                        <span>{assistant.buttonLabel}</span>
                      </span>
                      <ExternalLink className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                    </a>
                  ))}
                <BoslaEditorialLink
                  href={resolveEditorialHref(liveConfig, 'footer.partnerApply', activeLocale, '/partner-apply')}
                  linkId="footer.partnerApply"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between px-2 text-sm font-bold text-[var(--bosla-color-ink)] hover:bg-[var(--bosla-color-surface)] hover:text-white"
                >
                  <span>{t('nav.partnerApply')}</span>
                  <ArrowIcon className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                </BoslaEditorialLink>
                <BoslaEditorialLink
                  href={headerCareersHref}
                  linkId="header.navCareers"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between px-2 text-sm font-bold text-[var(--bosla-color-ink-muted)] hover:bg-[var(--bosla-color-surface)] hover:text-white"
                >
                  <span>{careersLabel}</span>
                  <ArrowIcon className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                </BoslaEditorialLink>
              </nav>

              <button
                type="button"
                onClick={() => {
                  onToggleMotion();
                  setMobileOpen(false);
                }}
                className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3.5 text-xs font-extrabold text-[var(--bosla-color-ink)]"
              >
                <span>
                  {motionPaused
                    ? isEn
                      ? 'Resume Motion Effects'
                      : 'تشغيل المؤثرات الحركية'
                    : isEn
                      ? 'Reduced Motion Mode'
                      : 'وضع تقليل الحركة'}
                </span>
                {motionPaused ? (
                  <Play className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                ) : (
                  <Pause className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="space-y-2.5 border-t border-[var(--bosla-home-divider)] pt-4">
              {!user ? (
                <>
                  <BoslaEditorialLink
                    href={headerCtaHref}
                    linkId="header.primaryCta"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--bosla-color-purple-royal)] px-4 text-sm font-extrabold text-[var(--bosla-color-white)]"
                  >
                    {headerCtaLabel}
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={headerLoginHref}
                    linkId="header.login"
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] px-4 text-sm font-bold text-[var(--bosla-color-ink)]"
                  >
                    {headerLoginLabel}
                  </BoslaEditorialLink>
                </>
              ) : requiresPasskeyEnrollment ? (
                <Link
                  href="/security/passkey-setup"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--bosla-color-purple-royal)] px-4 text-sm font-extrabold text-[var(--bosla-color-white)]"
                >
                  {t('nav.completeVerification')}
                </Link>
              ) : (
                <>
                  <Link
                    href={primaryDash.href}
                    onClick={() => setMobileOpen(false)}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--bosla-color-purple-royal)] px-4 text-sm font-extrabold text-[var(--bosla-color-white)]"
                  >
                    {t('home.nav.enterPortal')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[rgba(255,156,170,0.35)] bg-[var(--bosla-color-surface)] text-sm font-bold text-[var(--bosla-color-danger-ink)]"
                  >
                    {t('nav.logout')}
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>

      {/* BOSLA Deep Navy Architectural Footer */}
      <footer
        data-bosla-section="footer"
        data-bosla-section-label={isEn ? 'Site Footer' : 'تذييل الموقع (Footer)'}
        style={{
          backgroundColor: 'var(--bosla-navy-deep)',
          backgroundImage: 'var(--bosla-band-footer)',
        }}
        className="border-t border-[var(--bosla-home-border)] text-[var(--bosla-color-ink)]"
      >
        <div className="mx-auto max-w-[1320px] px-5 py-14 sm:px-9">
          <div className="grid gap-10 border-b border-[var(--bosla-home-divider)] pb-12 md:grid-cols-12">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-2 shadow-sm">
                  <img
                    src="/images/brand/bosla-logo.webp"
                    alt={t('brand.logoAlt')}
                    width={32}
                    height={32}
                    className="h-full w-full object-contain"
                  />
                </span>
                <div>
                  <p className="text-base font-extrabold text-[var(--bosla-color-white)] bosla-display-font">
                    {brandNameText}
                  </p>
                  <p className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
                    <bdi>BOSLA Academy</bdi> — {t('brand.footerTagline')}
                  </p>
                </div>
              </div>
              <p
                data-bosla-live-field="footer.tagline"
                className="max-w-md text-sm leading-[1.8] font-medium text-[var(--bosla-color-ink-muted)]"
              >
                {(isEn
                  ? fCfg.taglineEn || fCfg.taglineAr
                  : fCfg.taglineAr) || t('footer.intro')}
              </p>
              {configuredSocials.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-extrabold">
                  {configuredSocials.map((s) => (
                    <BoslaEditorialLink
                      key={s.linkId}
                      href={s.href}
                      linkId={s.linkId}
                      data-testid={`footer-social-${s.key}`}
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3.5 text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)] hover:text-white transition-colors"
                    >
                      {s.label}
                    </BoslaEditorialLink>
                  ))}
                </div>
              )}
            </div>

            <div className="md:col-span-3 space-y-3">
              <p
                data-bosla-live-field="footer.exploreLabel"
                className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {(isEn ? fCfg.exploreLabelEn || fCfg.exploreLabelAr : fCfg.exploreLabelAr) ||
                  t('footer.programsHeading')}
              </p>
              <ul className="space-y-1.5 text-sm">
                {FOOTER_ANCHORS.map((item) => (
                  <li key={item.linkId}>
                    <BoslaEditorialLink
                      href={item.href}
                      linkId={item.linkId}
                      onAnchorClick={(e, h) => handleAnchorNav(e, h)}
                      className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] transition-colors hover:text-[var(--bosla-color-purple-ink)]"
                    >
                      {item.label}
                    </BoslaEditorialLink>
                  </li>
                ))}
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.partnerApply',
                      activeLocale,
                      '/partner-apply',
                    )}
                    linkId="footer.partnerApply"
                    data-testid="footer-partner-apply-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                  >
                    {(isEn
                      ? liveConfig?.partners?.ctaLabelEn || liveConfig?.partners?.ctaLabelAr
                      : liveConfig?.partners?.ctaLabelAr) || t('nav.partnerApply')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.allCourses', activeLocale, '/courses')}
                    i18nKey="home.footer.allAccredited"
                    linkId="footer.allCourses"
                    className="inline-block py-1 font-extrabold text-[var(--bosla-color-purple-ink)] hover:underline"
                  >
                    {t('home.footer.allAccredited')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.teaching', activeLocale, '/teaching')}
                    i18nKey="nav.teachWithBosla"
                    linkId="footer.teaching"
                    data-testid="footer-teaching-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                  >
                    {t('nav.teachWithBosla')}
                  </BoslaEditorialLink>
                </li>
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.careers',
                      activeLocale,
                      fCfg.careersHref || '/careers',
                    )}
                    liveField="footer.careersLabel"
                    linkId="footer.careers"
                    data-testid="footer-careers-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink-muted)] hover:text-white"
                  >
                    {(isEn
                      ? fCfg.careersLabelEn || fCfg.careersLabelAr
                      : fCfg.careersLabelAr) || t('nav.careers')}
                  </BoslaEditorialLink>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3">
              <p
                data-bosla-live-field="footer.portalLabel"
                className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
              >
                {(isEn ? fCfg.portalLabelEn || fCfg.portalLabelAr : fCfg.portalLabelAr) ||
                  t('home.footer.portalsHeading')}
              </p>
              <ul className="space-y-1.5 text-sm">
                {!user ? (
                  <>
                    <li>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'footer.login', activeLocale, '/login')}
                        linkId="footer.login"
                        className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                      >
                        {headerLoginLabel}
                      </BoslaEditorialLink>
                    </li>
                    <li>
                      <BoslaEditorialLink
                        href={resolveEditorialHref(liveConfig, 'footer.register', activeLocale, '/register')}
                        linkId="footer.register"
                        className="inline-block py-1 font-extrabold text-[var(--bosla-color-purple-ink)] hover:underline"
                      >
                        {t('nav.register')}
                      </BoslaEditorialLink>
                    </li>
                  </>
                ) : (
                  <li>
                    <Link
                      href={primaryDash.href}
                      className="inline-block py-1 font-extrabold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                    >
                      {t('home.nav.learningPortal')}
                    </Link>
                  </li>
                )}
                <li>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.verify',
                      activeLocale,
                      fCfg.verifyHref || '/certificates/verify',
                    )}
                    liveField="footer.verifyLabel"
                    linkId="footer.verify"
                    data-testid="footer-verify-link"
                    className="inline-block py-1 font-bold text-[var(--bosla-color-ink-muted)] hover:text-white"
                  >
                    {(isEn
                      ? fCfg.verifyLabelEn || fCfg.verifyLabelAr
                      : fCfg.verifyLabelAr) || t('nav.verifyCert')}
                  </BoslaEditorialLink>
                </li>
                {(whatsappClean || footerWhatsappHref) && footerWhatsappHref && (
                  <li>
                    <BoslaEditorialLink
                      href={footerWhatsappHref}
                      linkId="footer.whatsapp"
                      className="inline-flex items-center gap-1.5 py-1 font-extrabold text-[var(--bosla-color-success-bg)] hover:underline"
                    >
                      <span data-bosla-i18n-key="home.footer.whatsappLabel">{t('home.footer.whatsappLabel')}</span>
                      {whatsappClean && (
                        <span dir="ltr" className="tabular-nums">
                          +{whatsappClean}
                        </span>
                      )}
                    </BoslaEditorialLink>
                  </li>
                )}
                {(supportEmail || footerEmailHref) && footerEmailHref && (
                  <li>
                    <BoslaEditorialLink
                      href={footerEmailHref}
                      linkId="footer.email"
                      className="inline-block py-1 font-bold text-[var(--bosla-color-ink)] hover:text-[var(--bosla-color-purple-ink)]"
                      dir="ltr"
                    >
                      {supportEmail || footerEmailHref.replace(/^mailto:/i, '')}
                    </BoslaEditorialLink>
                  </li>
                )}
                <li className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs font-bold text-[var(--bosla-color-ink-muted)]">
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.privacy', activeLocale, '/privacy')}
                    liveField="footer.privacyLabel"
                    linkId="footer.privacy"
                    data-testid="footer-privacy-link"
                    className="inline-flex min-h-[36px] items-center hover:text-white underline-offset-4 hover:underline"
                  >
                    {(isEn ? fCfg.privacyLabelEn || fCfg.privacyLabelAr : fCfg.privacyLabelAr) ||
                      t('nav.privacy')}
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(liveConfig, 'footer.terms', activeLocale, '/terms')}
                    liveField="footer.termsLabel"
                    linkId="footer.terms"
                    data-testid="footer-terms-link"
                    className="inline-flex min-h-[36px] items-center hover:text-white underline-offset-4 hover:underline"
                  >
                    {(isEn ? fCfg.termsLabelEn || fCfg.termsLabelAr : fCfg.termsLabelAr) ||
                      t('nav.terms')}
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={resolveEditorialHref(
                      liveConfig,
                      'footer.returnRefund',
                      activeLocale,
                      '/return-refund',
                    )}
                    liveField="footer.returnRefundLabel"
                    linkId="footer.returnRefund"
                    data-testid="footer-return-refund-link"
                    className="inline-flex min-h-[36px] items-center hover:text-white underline-offset-4 hover:underline"
                  >
                    {(isEn
                      ? fCfg.returnRefundLabelEn || fCfg.returnRefundLabelAr
                      : fCfg.returnRefundLabelAr) || t('nav.returnRefund')}
                  </BoslaEditorialLink>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-3 pt-6 text-xs font-bold text-[var(--bosla-color-ink-muted)] sm:flex-row sm:items-center">
            <p data-bosla-live-field="footer.copyright">
              {(isEn
                ? fCfg.copyrightEn || fCfg.copyrightTextAr || fCfg.copyrightAr
                : fCfg.copyrightTextAr || fCfg.copyrightAr) ||
                t('brand.footerCopyright', { year: new Date().getFullYear() })}
            </p>
            <p data-bosla-live-field="footer.bottomNote">
              {(isEn ? fCfg.bottomNoteEn || fCfg.bottomNoteAr : fCfg.bottomNoteAr) ||
                (isEn
                  ? liveConfig?.contact?.addressEn || liveConfig?.contact?.addressAr
                  : liveConfig?.contact?.addressAr) ||
                (isEn ? 'Cairo, Egypt' : 'القاهرة، جمهورية مصر العربية')}
            </p>
          </div>
        </div>
      </footer>

      <BoslaSiteEditTrigger
        pageKey="home"
        onEditingActiveChange={onEditorActiveChange}
        externalSelectedSection={externalSelectedSection}
        onSelectSectionExternal={onSelectSectionInEditor}
      />
    </div>
  );
}
