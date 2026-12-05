'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  ExternalLink,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useMuseAssistant } from '@/lib/useMuseAssistant';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n, I18nScopeLoader } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { NotificationBell } from '@/components/community/NotificationBell';
import { ScrollMotionSystem } from '@/components/motion/ScrollMotionSystem';
import { normalizeLiveEditorPageKey } from '@bosla/shared';
import { BoslaSiteEditTrigger } from '@/components/live-editor/BoslaSiteEditTrigger';
import {
  BoslaEditorialLink,
  normalizeFooterHref,
  resolveEditorialHref,
  resolveSiteHeaderEditorialHref,
} from '@/components/live-editor/BoslaEditorialLink';
import { Button, NativeModal, inputClassName } from '@/components/ui/primitives';
import { DashboardThemeToggle } from './DashboardAccordionNav';
import { LanguageSwitcher } from './LanguageSwitcher';

export function SiteHeader({ isRolePortal = false }: { isRolePortal?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, requiresPasskeyEnrollment, logout } = useAuth();
  const { locale, t } = useI18n();
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? locale;
  const hCfg = (!isRolePortal ? liveConfig?.header : undefined) ?? {};
  const assistant = useMuseAssistant();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);
  const brandLogoHref = !isRolePortal
    ? resolveEditorialHref(liveConfig, 'header.brandLogo', activeLocale, '/')
    : '/';
  const headerLoginLabel =
    (!isRolePortal
      ? activeLocale === 'en'
        ? hCfg.loginLabelEn || hCfg.loginLabelAr
        : hCfg.loginLabelAr
      : '') || t('nav.login');
  const headerCtaLabel =
    (!isRolePortal
      ? activeLocale === 'en'
        ? hCfg.primaryCtaLabelEn || hCfg.primaryCtaLabelAr
        : hCfg.primaryCtaLabelAr
      : '') || t('nav.startJourney');
  const headerLoginHref = !isRolePortal
    ? resolveEditorialHref(liveConfig, 'header.login', activeLocale, '/login')
    : '/login';
  const headerPrimaryCtaHref = !isRolePortal
    ? resolveEditorialHref(liveConfig, 'header.primaryCta', activeLocale, '/register')
    : '/register';

  const navLinks: Array<{ href: string; label: string; key: string; linkId?: string }> = isUnlocked
    ? [
        { href: '/', label: t('nav.home'), key: 'nav.home' },
        { href: '/student', label: t('dashRoute.STUDENT'), key: 'dashRoute.STUDENT' },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navAllCourses', activeLocale, '/courses')
            : '/courses',
          label: t('nav.courses'),
          key: 'nav.courses',
          linkId: !isRolePortal ? 'header.navAllCourses' : undefined,
        },
        { href: '/learning-paths', label: t('nav.learningPaths'), key: 'nav.learningPaths' },
        { href: '/diplomas', label: t('nav.diplomas'), key: 'nav.diplomas' },
        { href: '/events', label: t('nav.events'), key: 'nav.events' },
        { href: '/community', label: t('nav.community'), key: 'nav.community' },
        { href: '/instructors', label: t('nav.instructors'), key: 'nav.instructors' },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navTeaching', activeLocale, '/teaching')
            : '/teaching',
          label: t('nav.teachWithBosla'),
          key: 'nav.teachWithBosla',
          linkId: !isRolePortal ? 'header.navTeaching' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navCareers', activeLocale, '/careers')
            : '/careers',
          label: t('nav.careers'),
          key: 'nav.careers',
          linkId: !isRolePortal ? 'header.navCareers' : undefined,
        },
      ]
    : [
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navAllCourses', activeLocale, '/courses')
            : '/courses',
          label: t('nav.courses'),
          key: 'nav.courses',
          linkId: !isRolePortal ? 'header.navAllCourses' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveSiteHeaderEditorialHref(
                liveConfig,
                'header.navCourses',
                activeLocale,
                '/#courses-showcase',
              )
            : '/#courses-showcase',
          label: t('nav.programsAnchor'),
          key: 'nav.programsAnchor',
          linkId: !isRolePortal ? 'header.navCourses' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveSiteHeaderEditorialHref(
                liveConfig,
                'header.navTrainers',
                activeLocale,
                '/#trainers',
              )
            : '/#trainers',
          label: t('nav.instructors'),
          key: 'nav.instructors',
          linkId: !isRolePortal ? 'header.navTrainers' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navTeaching', activeLocale, '/teaching')
            : '/teaching',
          label: t('nav.teachWithBosla'),
          key: 'nav.teachWithBosla',
          linkId: !isRolePortal ? 'header.navTeaching' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveSiteHeaderEditorialHref(
                liveConfig,
                'header.navPartners',
                activeLocale,
                '/#partners',
              )
            : '/#partners',
          label: t('nav.partnersAnchor'),
          key: 'nav.partnersAnchor',
          linkId: !isRolePortal ? 'header.navPartners' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveSiteHeaderEditorialHref(
                liveConfig,
                'header.navPricing',
                activeLocale,
                '/pricing',
              )
            : '/pricing',
          label: t('nav.pricing'),
          key: 'nav.pricing',
          linkId: !isRolePortal ? 'header.navPricing' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navCareers', activeLocale, '/careers')
            : '/careers',
          label: t('nav.careers'),
          key: 'nav.careers',
          linkId: !isRolePortal ? 'header.navCareers' : undefined,
        },
        {
          href: !isRolePortal
            ? resolveEditorialHref(liveConfig, 'header.navAbout', activeLocale, '/about')
            : '/about',
          label: t('nav.about'),
          key: 'nav.about',
          linkId: !isRolePortal ? 'header.navAbout' : undefined,
        },
      ];

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLogout = async () => {
    await logout();
    window.location.assign('/');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    setSearchOpen(false);
    setMobileOpen(false);
    router.push(q ? `/courses?q=${encodeURIComponent(q)}` : '/courses');
  };

  const firstName = user?.fullName?.split(' ')[0] || '';

  return (
    <>
      <ScrollMotionSystem />
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md ${
          isRolePortal
            ? 'bosla-dash-header border-bosla-line bg-bosla-void/95 text-bosla-ink'
            : 'border-[#8CA2FF]/16 bg-[#070D2B]/90 text-[#EEF0FF]'
        }`}
      >
        <a
          href="#main-content"
          className={`visually-hidden focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:px-4 focus:py-2 focus:font-semibold ${
            isRolePortal ? 'focus:bg-bosla-primary focus:text-bosla-ctaInk' : 'focus:bg-[#6B21A8] focus:text-white'
          }`}
        >
          {t('a11y.skipToContent')}
        </a>

        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <BoslaEditorialLink
            href={brandLogoHref}
            linkId={!isRolePortal ? 'header.brandLogo' : undefined}
            className="flex items-center gap-2.5 shrink-0"
          >
            <img
              src="/images/brand/bosla-logo.webp"
              alt={t('brand.logoAlt')}
              width={36}
              height={36}
              className="h-9 w-9 object-contain"
            />
            <span className="flex flex-col leading-tight">
              <span
                data-bosla-i18n-key="brand.name"
                className={`text-sm font-semibold sm:text-base whitespace-nowrap ${
                  isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'
                }`}
              >
                {t('brand.name')}
              </span>
              <span
                dir="ltr"
                data-bosla-i18n-key="brand.enSubtitle"
                className={`text-[11px] font-medium whitespace-nowrap ${
                  isRolePortal ? 'text-bosla-muted' : 'text-[#A9B1E0]'
                }`}
              >
                {t('brand.enSubtitle')}
              </span>
            </span>
          </BoslaEditorialLink>

          <nav
            aria-label={t('a11y.mainNav')}
            className="hidden xl:flex items-center gap-2.5 2xl:gap-4"
          >
            {navLinks.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : !item.href.startsWith('/#') &&
                    !item.href.startsWith('#') &&
                    !item.href.startsWith('http') &&
                    pathname.startsWith(item.href);
              return (
                <BoslaEditorialLink
                  key={`${item.key}:${item.href}`}
                  href={item.href}
                  linkId={item.linkId}
                  data-testid={item.key === 'nav.teachWithBosla' ? 'nav-teach-desktop' : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`relative whitespace-nowrap py-2 text-xs 2xl:text-sm font-medium transition-colors duration-150 ${
                    active
                      ? isRolePortal
                        ? 'text-bosla-tealText font-semibold'
                        : 'text-[#C084FC] font-semibold'
                      : isRolePortal
                        ? 'text-bosla-muted hover:text-bosla-ink'
                        : 'text-[#A9B1E0] hover:text-[#EEF0FF]'
                  }`}
                >
                  {item.key ? (
                    <span data-bosla-i18n-key={item.key}>{item.label}</span>
                  ) : (
                    item.label
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full ${
                        isRolePortal ? 'bg-bosla-primary' : 'bg-[#6B21A8]'
                      }`}
                    />
                  )}
                </BoslaEditorialLink>
              );
            })}
            {!isRolePortal &&
              assistant.enabled &&
              (assistant.displayMode === 'EMBED' ? (
                <Link
                  href="/ask-sara"
                  aria-current={pathname.startsWith('/ask-sara') ? 'page' : undefined}
                  data-bosla-live-field="assistant.buttonLabel"
                  data-testid="nav-ask-sara-desktop"
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                    pathname.startsWith('/ask-sara')
                      ? 'border-[#C084FC] bg-[#6B21A8] text-white'
                      : 'border-[#C084FC]/45 bg-[#6B21A8]/25 text-[#E9D5FF] hover:bg-[#6B21A8]/45 hover:text-white'
                  }`}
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
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#C084FC]/45 bg-[#6B21A8]/25 px-3 py-1.5 text-xs font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#6B21A8]/45 hover:text-white"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{assistant.buttonLabel}</span>
                </a>
              ))}
          </nav>

          <div className="hidden md:flex items-center gap-2 shrink-0">
            {isUnlocked && (
              <>
                <form
                  onSubmit={handleSearchSubmit}
                  className="hidden 2xl:flex items-center relative"
                  role="search"
                  aria-label={t('nav.quickSearchLabel')}
                >
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t('nav.quickSearchPlaceholder')}
                    aria-label={t('nav.quickSearchPlaceholder')}
                    className={`h-10 w-40 rounded-lg border ps-9 pe-3 text-sm transition-[width,border-color] duration-150 focus:w-48 focus:outline-none ${
                      isRolePortal
                        ? 'border-bosla-line bg-bosla-surface text-bosla-ink placeholder:text-bosla-muted/70 focus:border-bosla-borderActive'
                        : 'border-[#8CA2FF]/20 bg-[#0F1A4A]/90 text-[#EEF0FF] placeholder:text-[#A9B1E0]/70 focus:border-[#8CA2FF]'
                    }`}
                  />
                  <Search
                    className={`pointer-events-none absolute start-3 h-4 w-4 ${
                      isRolePortal ? 'text-bosla-muted' : 'text-[#A9B1E0]'
                    }`}
                  />
                </form>

                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label={t('nav.search')}
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 2xl:hidden cursor-pointer ${
                    isRolePortal
                      ? 'border-bosla-line bg-bosla-surface text-bosla-muted hover:border-bosla-borderActive hover:text-bosla-ink'
                      : 'border-[#8CA2FF]/20 bg-[#0F1A4A]/90 text-[#A9B1E0] hover:border-[#8CA2FF] hover:text-[#8CA2FF]'
                  }`}
                >
                  <Search className="h-4 w-4" />
                </button>
              </>
            )}

            <LanguageSwitcher variant={isRolePortal ? 'compact' : 'pill'} />

            {isRolePortal && <DashboardThemeToggle />}

            {!user && (
              <>
                <BoslaEditorialLink
                  href={headerLoginHref}
                  linkId={!isRolePortal ? 'header.login' : undefined}
                  liveField={!isRolePortal ? 'header.loginLabel' : undefined}
                  className="inline-flex min-h-[40px] items-center gap-1.5 px-3 text-sm font-medium text-[#A9B1E0] transition-colors hover:text-[#EEF0FF] whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5 text-[#8CA2FF]" />
                  <span data-bosla-i18n-key="nav.login">{headerLoginLabel}</span>
                </BoslaEditorialLink>
                <BoslaEditorialLink
                  href={headerPrimaryCtaHref}
                  linkId={!isRolePortal ? 'header.primaryCta' : undefined}
                  liveField={!isRolePortal ? 'header.primaryCtaLabel' : undefined}
                >
                  <Button variant="primary" size="sm" className="whitespace-nowrap">
                    <span data-bosla-i18n-key="nav.startJourney">{headerCtaLabel}</span>
                  </Button>
                </BoslaEditorialLink>
              </>
            )}

            {user && requiresPasskeyEnrollment && (
              <Link href="/security/passkey-setup">
                <Button variant="gold" size="sm" className="whitespace-nowrap">
                  <ShieldCheck className="h-4 w-4" />
                  {t('nav.completeVerification')}
                </Button>
              </Link>
            )}

            {isUnlocked && user && (
              <>
                {(() => {
                  const primaryDash = getDefaultDashboardForUser(user, locale);
                  const allRoles = new Set<string>([user.role, ...(user.roles || [])]);
                  return (
                    <>
                      {primaryDash.href !== '/student' && (
                        <Link href={primaryDash.href}>
                          <Button
                            variant="outline"
                            size="sm"
                            className="whitespace-nowrap !px-2.5 xl:!px-3.5 !text-xs xl:!text-sm"
                          >
                            <LayoutDashboard className="h-4 w-4 shrink-0" />
                            {primaryDash.label}
                          </Button>
                        </Link>
                      )}
                      {allRoles.has('INSTRUCTOR') && primaryDash.href !== '/instructor' && (
                        <Link href="/instructor">
                          <Button variant="outline" size="sm" className="whitespace-nowrap !px-2.5">
                            <BookOpen className="h-4 w-4 shrink-0" />
                            {t('nav.instructorPortal')}
                          </Button>
                        </Link>
                      )}
                      {allRoles.has('AFFILIATE_SELLER') && primaryDash.href !== '/seller' && (
                        <Link href="/seller">
                          <Button variant="outline" size="sm" className="whitespace-nowrap !px-2.5">
                            {t('nav.sellerPortal')}
                          </Button>
                        </Link>
                      )}
                    </>
                  );
                })()}
                <Link href="/student">
                  <Button variant="primary" size="sm" className="whitespace-nowrap !px-3">
                    <GraduationCap className="h-4 w-4 shrink-0" />
                    {t('nav.myLearning', { firstName })}
                  </Button>
                </Link>
                <NotificationBell />
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label={t('nav.logout')}
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    isRolePortal
                      ? 'border-bosla-line bg-bosla-surface text-bosla-muted hover:border-bosla-danger/60 hover:text-bosla-danger'
                      : 'border-[#8CA2FF]/20 bg-[#0F1A4A] text-[#A9B1E0] hover:border-[#FF9CAA]/55 hover:text-[#FF9CAA]'
                  }`}
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 xl:hidden">
            <div className="md:hidden flex items-center gap-1.5">
              <LanguageSwitcher variant={isRolePortal ? 'compact' : 'pill'} />
              {isRolePortal && <DashboardThemeToggle />}
            </div>
            <button
              type="button"
              className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border cursor-pointer ${
                isRolePortal
                  ? 'border-bosla-line bg-bosla-surface text-bosla-ink hover:border-bosla-borderActive'
                  : 'border-[#8CA2FF]/20 bg-[#0F1A4A] text-[#EEF0FF] hover:border-[#8CA2FF]'
              }`}
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-label={t('nav.openMenu')}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div
            className={`border-t px-4 py-4 xl:hidden ${
              isRolePortal
                ? 'border-bosla-line bg-bosla-surface text-bosla-ink'
                : 'border-[#8CA2FF]/16 bg-[#070D2B] text-[#EEF0FF]'
            }`}
          >
            <nav aria-label={t('a11y.mobileNav')} className="flex flex-col gap-1.5 mb-4">
              {navLinks.map((item) => {
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : !item.href.startsWith('/#') &&
                      !item.href.startsWith('#') &&
                      !item.href.startsWith('http') &&
                      pathname.startsWith(item.href);
                return (
                  <BoslaEditorialLink
                    key={`mob:${item.key}:${item.href}`}
                    href={item.href}
                    linkId={item.linkId}
                    data-testid={item.key === 'nav.teachWithBosla' ? 'nav-teach-mobile' : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`min-h-[44px] flex items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? isRolePortal
                          ? 'bg-bosla-primary text-bosla-ctaInk font-semibold'
                          : 'bg-[#6B21A8] text-white font-semibold'
                        : isRolePortal
                          ? 'text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink'
                          : 'text-[#A9B1E0] hover:bg-[#0F1A4A] hover:text-[#EEF0FF]'
                    }`}
                  >
                    {item.key ? (
                      <span data-bosla-i18n-key={item.key}>{item.label}</span>
                    ) : (
                      item.label
                    )}
                  </BoslaEditorialLink>
                );
              })}
              {!isRolePortal &&
                assistant.enabled &&
                (assistant.displayMode === 'EMBED' ? (
                  <Link
                    href="/ask-sara"
                    aria-current={pathname.startsWith('/ask-sara') ? 'page' : undefined}
                    onClick={() => setMobileOpen(false)}
                    data-bosla-live-field="assistant.buttonLabel"
                    data-testid="nav-ask-sara-mobile"
                    className={`min-h-[44px] flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-extrabold transition-colors ${
                      pathname.startsWith('/ask-sara')
                        ? 'border-[#C084FC] bg-[#6B21A8] text-white'
                        : 'border-[#C084FC]/40 bg-[#6B21A8]/20 text-[#E9D5FF] hover:bg-[#6B21A8]/35'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                      <span>{assistant.buttonLabel}</span>
                    </span>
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
                    className="min-h-[44px] flex items-center justify-between rounded-xl border border-[#C084FC]/40 bg-[#6B21A8]/20 px-3.5 py-2.5 text-sm font-extrabold text-[#E9D5FF] transition-colors hover:bg-[#6B21A8]/35"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                      <span>{assistant.buttonLabel}</span>
                    </span>
                    <ExternalLink className="h-4 w-4 text-[#C084FC]" aria-hidden="true" />
                  </a>
                ))}
            </nav>
            <div
              className={`flex flex-col gap-2.5 border-t pt-3 ${
                isRolePortal ? 'border-bosla-line' : 'border-[#8CA2FF]/16'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-1">
                <LanguageSwitcher variant={isRolePortal ? 'compact' : 'pill'} />
                {isRolePortal && <DashboardThemeToggle />}
              </div>
              {isUnlocked && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setMobileOpen(false);
                    setSearchOpen(true);
                  }}
                >
                  <Search className="h-4 w-4" />
                  {t('nav.search')}
                </Button>
              )}
              {!user ? (
                <>
                  <BoslaEditorialLink
                    href={headerLoginHref}
                    linkId={!isRolePortal ? 'header.login' : undefined}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Button variant="outline" className="w-full">
                      {headerLoginLabel}
                    </Button>
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={headerPrimaryCtaHref}
                    linkId={!isRolePortal ? 'header.primaryCta' : undefined}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Button variant="primary" className="w-full">
                      {headerCtaLabel}
                    </Button>
                  </BoslaEditorialLink>
                </>
              ) : (
                <>
                  {(() => {
                    const primaryDash = getDefaultDashboardForUser(user, locale);
                    const allRoles = new Set<string>([user.role, ...(user.roles || [])]);
                    return (
                      <>
                        {primaryDash.href !== '/student' && (
                          <Link href={primaryDash.href} onClick={() => setMobileOpen(false)}>
                            <Button variant="gold" className="w-full">
                              {primaryDash.label}
                            </Button>
                          </Link>
                        )}
                        {allRoles.has('INSTRUCTOR') && primaryDash.href !== '/instructor' && (
                          <Link href="/instructor" onClick={() => setMobileOpen(false)}>
                            <Button variant="outline" className="w-full">
                              {t('nav.instructorPortal')}
                            </Button>
                          </Link>
                        )}
                        {allRoles.has('AFFILIATE_SELLER') && primaryDash.href !== '/seller' && (
                          <Link href="/seller" onClick={() => setMobileOpen(false)}>
                            <Button variant="outline" className="w-full">
                              {t('nav.sellerPortal')}
                            </Button>
                          </Link>
                        )}
                      </>
                    );
                  })()}
                  <Link
                    href={requiresPasskeyEnrollment ? '/security/passkey-setup' : '/student'}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Button variant="primary" className="w-full">
                      {requiresPasskeyEnrollment
                        ? t('nav.completeVerification')
                        : t('dashRoute.STUDENT')}
                    </Button>
                  </Link>
                  <Link href="/notifications" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">
                      {t('nav.notifications')}
                    </Button>
                  </Link>
                  <Button variant="ghost" onClick={handleLogout} className="w-full">
                    {t('nav.logout')}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {isUnlocked && (
        <NativeModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          title={t('nav.quickSearchLabel')}
        >
          <form onSubmit={handleSearchSubmit} className="space-y-4">
            <p className="text-sm text-bosla-muted">
              {t('nav.quickSearchModalPlaceholder')}
            </p>
            <div className="flex gap-2">
              <input
                type="search"
                className={inputClassName}
                placeholder={t('nav.quickSearchPlaceholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                autoFocus
              />
              <Button type="submit" variant="primary">
                {t('nav.search')}
              </Button>
            </div>
          </form>
        </NativeModal>
      )}
    </>
  );
}

export function SiteFooter({ isRolePortal = false }: { isRolePortal?: boolean }) {
  const { user, requiresPasskeyEnrollment } = useAuth();
  const { locale, t, pickValue } = useI18n();
  const { liveConfig, editorContentLocale, liveLayoutMeta } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? locale;
  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);
  const [showFooterCta, setShowFooterCta] = useState(true);
  const [fallbackLiveMeta, setFallbackLiveMeta] = useState<any | null>(null);

  useEffect(() => {
    if (liveLayoutMeta?.sectionVisibility) {
      setShowFooterCta(liveLayoutMeta.sectionVisibility.footerCta !== false);
    }
  }, [liveLayoutMeta]);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/catalog/section-visibility?locale=${locale}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((map) => {
        if (active && map) {
          setShowFooterCta(map.footerCta !== false);
        }
      })
      .catch(() => {});
    if (!liveConfig) {
      fetch(`/api/v1/catalog/live-layout?locale=${locale}`, { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((layoutRes) => {
          if (active && layoutRes?.layout) {
            setFallbackLiveMeta(layoutRes.layout);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [liveConfig, locale]);

  const liveMeta = liveConfig ?? fallbackLiveMeta;

  const configuredSocials = [
    {
      key: 'facebook',
      linkId: 'social.facebook',
      label: activeLocale === 'en' ? 'Facebook' : 'فيسبوك',
      href: resolveEditorialHref(
        liveMeta,
        'social.facebook',
        activeLocale,
        liveMeta?.social?.facebookUrl || '',
      ),
    },
    {
      key: 'youtube',
      linkId: 'social.youtube',
      label: activeLocale === 'en' ? 'YouTube' : 'يوتيوب',
      href: resolveEditorialHref(
        liveMeta,
        'social.youtube',
        activeLocale,
        liveMeta?.social?.youtubeUrl || '',
      ),
    },
    {
      key: 'linkedin',
      linkId: 'social.linkedin',
      label: activeLocale === 'en' ? 'LinkedIn' : 'لينكدإن',
      href: resolveEditorialHref(
        liveMeta,
        'social.linkedin',
        activeLocale,
        liveMeta?.social?.linkedinUrl || '',
      ),
    },
    {
      key: 'instagram',
      linkId: 'social.instagram',
      label: activeLocale === 'en' ? 'Instagram' : 'إنستجرام',
      href: resolveEditorialHref(
        liveMeta,
        'social.instagram',
        activeLocale,
        liveMeta?.social?.instagramUrl || '',
      ),
    },
    {
      key: 'x',
      linkId: 'social.x',
      label: 'X',
      href: resolveEditorialHref(
        liveMeta,
        'social.x',
        activeLocale,
        liveMeta?.social?.xUrl || '',
      ),
    },
  ].filter((item) => Boolean(item.href && /^https?:\/\//i.test(item.href)));

  const configuredWhatsapp = (liveMeta?.contact?.whatsapp || '').replace(/[^\d]/g, '');
  const footerWhatsappHref = resolveEditorialHref(
    liveMeta,
    'footer.whatsapp',
    activeLocale,
    configuredWhatsapp ? `https://wa.me/${configuredWhatsapp}` : '',
  );
  const fLink = (id: string, fallback: string) =>
    normalizeFooterHref(resolveEditorialHref(liveMeta, id, activeLocale, fallback), fallback, true);
  const footerTagline = pickValue(
    liveMeta?.footer?.taglineAr,
    liveMeta?.footer?.taglineEn,
    t('footer.intro'),
  ).text;
  const careersLinkText = pickValue(
    liveMeta?.footer?.careersLabelAr,
    liveMeta?.footer?.careersLabelEn,
    t('nav.careers'),
  ).text;
  const verifyLinkText = pickValue(
    liveMeta?.footer?.verifyLabelAr,
    liveMeta?.footer?.verifyLabelEn,
    t('nav.verifyCert'),
  ).text;
  const privacyLinkText = pickValue(
    liveMeta?.footer?.privacyLabelAr,
    liveMeta?.footer?.privacyLabelEn,
    t('nav.privacy'),
  ).text;
  const termsLinkText = pickValue(
    liveMeta?.footer?.termsLabelAr,
    liveMeta?.footer?.termsLabelEn,
    t('nav.terms'),
  ).text;
  const returnRefundLinkText = pickValue(
    liveMeta?.footer?.returnRefundLabelAr,
    liveMeta?.footer?.returnRefundLabelEn,
    t('nav.returnRefund'),
  ).text;

  return (
    <footer
      className={`relative mt-16 overflow-hidden border-t ${
        isRolePortal
          ? 'border-bosla-line bg-bosla-deep text-bosla-muted'
          : 'border-[#8CA2FF]/16 bg-[#070D2B] text-[#A9B1E0]'
      }`}
    >
      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {showFooterCta && (
          <div className="mb-10 flex flex-col gap-5 rounded-2xl bosla-liquid-glass p-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-4">
              <span
                className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${
                  isRolePortal
                    ? 'border-bosla-line bg-bosla-surface text-bosla-tealText'
                    : 'border-[#C084FC]/30 bg-[#6B21A8]/18 text-[#C084FC]'
                }`}
              >
                <Compass className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p
                  data-bosla-i18n-key="footer.bannerCtaTitle"
                  className={`text-base font-semibold sm:text-lg ${
                    isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'
                  }`}
                >
                  {t('footer.bannerCtaTitle')}
                </p>
                <p
                  data-bosla-i18n-key={isUnlocked ? 'footer.bannerCtaUserDesc' : 'footer.bannerCtaGuestDesc'}
                  className={`mt-1 text-sm ${isRolePortal ? 'text-bosla-muted' : 'text-[#A9B1E0]'}`}
                >
                  {isUnlocked ? t('footer.bannerCtaUserDesc') : t('footer.bannerCtaGuestDesc')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              {isUnlocked ? (
                <>
                  <Link href="/student">
                    <Button variant="primary" size="md">
                      {t('dashRoute.STUDENT')}
                    </Button>
                  </Link>
                  <Link href="/courses">
                    <Button variant="outline" size="md">
                      {t('courses.exploreAll')}
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  <BoslaEditorialLink
                    href={fLink('footer.register', '/register')}
                    linkId={!isRolePortal ? 'footer.register' : undefined}
                  >
                    <Button variant="primary" size="md">
                      {t('nav.startJourney')}
                    </Button>
                  </BoslaEditorialLink>
                  <BoslaEditorialLink
                    href={fLink('footer.login', '/login')}
                    linkId={!isRolePortal ? 'footer.login' : undefined}
                  >
                    <Button variant="outline" size="md">
                      {t('nav.login')}
                    </Button>
                  </BoslaEditorialLink>
                </>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/images/brand/bosla-logo.webp"
                alt={t('brand.logoAlt')}
                width={44}
                height={44}
                className="h-11 w-11 rounded-xl border border-bosla-line bg-bosla-surface p-1 object-contain"
              />
              <div className="mb-1">
                <p className={`text-base font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
                  {t('brand.name')} — {t('brand.shortName')}
                </p>
                <p
                  data-bosla-i18n-key="brand.tagline"
                  className={`text-xs font-medium ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`}
                >
                  {t('brand.tagline')}
                </p>
              </div>
            </div>
            <p data-bosla-i18n-key="footer.intro" className="max-w-md text-sm leading-[1.7]">{footerTagline}</p>
            {(configuredSocials.length > 0 || footerWhatsappHref) && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-medium">
                {configuredSocials.map((s) => (
                  <BoslaEditorialLink
                    key={s.linkId}
                    href={s.href}
                    linkId={!isRolePortal ? s.linkId : undefined}
                    data-testid={`footer-social-${s.key}`}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-line bg-bosla-surface px-3.5 text-bosla-ink hover:border-bosla-borderActive transition-colors"
                  >
                    {s.label}
                  </BoslaEditorialLink>
                ))}
                {footerWhatsappHref && (
                  <BoslaEditorialLink
                    href={footerWhatsappHref}
                    linkId={!isRolePortal ? 'footer.whatsapp' : undefined}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-success/40 bg-bosla-surface px-3.5 text-bosla-success hover:border-bosla-success transition-colors"
                  >
                    WhatsApp
                  </BoslaEditorialLink>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
              <BookOpen className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
              {t('footer.programsHeading')}
            </p>
            <ul className="space-y-1.5 text-sm">
              <li><BoslaEditorialLink href={fLink('footer.allCourses', '/courses')} linkId={!isRolePortal ? 'footer.allCourses' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.courses')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.learningPaths', '/learning-paths')} linkId={!isRolePortal ? 'footer.learningPaths' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.learningPaths')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.diplomas', '/diplomas')} linkId={!isRolePortal ? 'footer.diplomas' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.diplomas')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.events', '/events')} linkId={!isRolePortal ? 'footer.events' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.events')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.pricing', '/pricing')} linkId={!isRolePortal ? 'footer.pricing' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.pricing')}</BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.instructors', '/instructors')} linkId={!isRolePortal ? 'footer.instructors' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.instructors">{t('nav.instructors')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.teaching', '/teaching')} linkId={!isRolePortal ? 'footer.teaching' : undefined} data-testid="footer-teaching-link" className="inline-block py-1 text-bosla-tealText font-medium hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.teachWithBosla">{t('nav.teachWithBosla')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.applyInstructor', '/apply-instructor')} linkId={!isRolePortal ? 'footer.applyInstructor' : undefined} data-testid="footer-apply-instructor-link" className="inline-block py-1 text-bosla-tealText font-medium hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.applyInstructor">{t('nav.applyInstructor')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.careers', '/careers')} linkId={!isRolePortal ? 'footer.careers' : undefined} data-testid="footer-careers-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.careers" data-bosla-live-field="footer.careersLabel">{careersLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.verify', '/certificates/verify')} linkId={!isRolePortal ? 'footer.verify' : undefined} data-testid="footer-verify-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.verifyCert" data-bosla-live-field="footer.verifyLabel">{verifyLinkText}</span></BoslaEditorialLink></li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className={`flex items-center gap-1.5 text-sm font-semibold ${isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'}`}>
              <Award className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
              <span data-bosla-i18n-key="footer.supportHeading">{t('footer.supportHeading')}</span>
            </p>
            <ul className="space-y-1.5 text-sm">
              <li><Link href="/student" prefetch={false} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="dashRoute.STUDENT">{t('dashRoute.STUDENT')}</span></Link></li>
              <li><Link href="/org" prefetch={false} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.orgsB2b">{t('nav.orgsB2b')}</span></Link></li>
              <li><BoslaEditorialLink href={fLink('footer.support', '/support')} linkId={!isRolePortal ? 'footer.support' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="dashRoute.SUPPORT">{t('dashRoute.SUPPORT')}</span></BoslaEditorialLink></li>
              <li><Link href="/recovery" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('auth.recoveryTitle')}</Link></li>
              <li><BoslaEditorialLink href={fLink('footer.partnerApply', '/partner-apply')} linkId={!isRolePortal ? 'footer.partnerApply' : undefined} data-testid="footer-partner-apply-link" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.partnerApply">{t('nav.partnerApply')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.contact', '/contact')} linkId={!isRolePortal ? 'footer.contact' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.contact">{t('nav.contact')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.about', '/about')} linkId={!isRolePortal ? 'footer.about' : undefined} className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.about">{t('nav.about')}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.privacy', '/privacy')} linkId={!isRolePortal ? 'footer.privacy' : undefined} data-testid="footer-privacy-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.privacy" data-bosla-live-field="footer.privacyLabel">{privacyLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.terms', '/terms')} linkId={!isRolePortal ? 'footer.terms' : undefined} data-testid="footer-terms-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.terms" data-bosla-live-field="footer.termsLabel">{termsLinkText}</span></BoslaEditorialLink></li>
              <li><BoslaEditorialLink href={fLink('footer.returnRefund', '/return-refund')} linkId={!isRolePortal ? 'footer.returnRefund' : undefined} data-testid="footer-return-refund-link" className="inline-flex min-h-[36px] items-center py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.returnRefund" data-bosla-live-field="footer.returnRefundLabel">{returnRefundLinkText}</span></BoslaEditorialLink></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-bosla-line pt-6 text-xs sm:text-sm sm:flex-row">
          <p className="flex items-center gap-2">
            <UserCheck className={`h-4 w-4 ${isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]'}`} />
            <span>{t('brand.footerCopyright', { year: String(new Date().getFullYear()) })}</span>
          </p>
          <p className={isRolePortal ? 'text-bosla-tealText' : 'text-[#8CA2FF]/85'}>
            {t('brand.footerTagline')}
          </p>
        </div>
      </div>
    </footer>
  );
}

export function PublicPageLayout({
  children,
  isRolePortal = false,
}: {
  children: React.ReactNode;
  isRolePortal?: boolean;
}) {
  const pathname = usePathname();
  const { t, dir } = useI18n();
  const pageKey = normalizeLiveEditorPageKey(pathname);

  return (
    <div
      dir={dir}
      className={`flex min-h-screen flex-col ${
        isRolePortal
          ? 'bosla-dash-root bg-bosla-void text-bosla-ink'
          : 'bosla-public-scope bg-[#080F3A] text-[#EDEDFD]'
      }`}
    >
      {isRolePortal && <I18nScopeLoader scopes={['learning', 'dashboard']} />}
      <div data-bosla-section="header" data-bosla-section-label={t('nav.mainSite')}>
        <SiteHeader isRolePortal={isRolePortal} />
      </div>
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <div data-bosla-section="footer" data-bosla-section-label="Footer">
        <SiteFooter isRolePortal={isRolePortal} />
      </div>
      <BoslaSiteEditTrigger pageKey={pageKey} />
    </div>
  );
}

export function InstructorShell({ children }: { children: React.ReactNode }) {
  return (
    <PublicPageLayout isRolePortal>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</div>
    </PublicPageLayout>
  );
}
