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
import { Button, NativeModal, inputClassName } from '@/components/ui/primitives';
import { DashboardThemeToggle } from './DashboardAccordionNav';
import { LanguageSwitcher } from './LanguageSwitcher';

export function SiteHeader({ isRolePortal = false }: { isRolePortal?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, requiresPasskeyEnrollment, logout } = useAuth();
  const { locale, t } = useI18n();
  const assistant = useMuseAssistant();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const isUnlocked = Boolean(user && !requiresPasskeyEnrollment);
  const navLinks = isUnlocked
    ? [
        { href: '/', label: t('nav.home'), key: 'nav.home' },
        { href: '/student', label: t('dashRoute.STUDENT'), key: 'dashRoute.STUDENT' },
        { href: '/courses', label: t('nav.courses'), key: 'nav.courses' },
        { href: '/learning-paths', label: t('nav.learningPaths'), key: 'nav.learningPaths' },
        { href: '/diplomas', label: t('nav.diplomas'), key: 'nav.diplomas' },
        { href: '/events', label: t('nav.events'), key: 'nav.events' },
        { href: '/community', label: t('nav.community'), key: 'nav.community' },
        { href: '/instructors', label: t('nav.instructors'), key: 'nav.instructors' },
        { href: '/careers', label: t('nav.careers'), key: 'nav.careers' },
      ]
    : [
        { href: '/courses', label: t('nav.courses'), key: 'nav.courses' },
        { href: '/#courses-showcase', label: t('nav.programsAnchor'), key: 'nav.programsAnchor' },
        { href: '/#trainers', label: t('nav.instructors'), key: 'nav.instructors' },
        { href: '/#partners', label: t('nav.partnersAnchor'), key: 'nav.partnersAnchor' },
        { href: '/pricing', label: t('nav.pricing'), key: 'nav.pricing' },
        { href: '/careers', label: t('nav.careers'), key: 'nav.careers' },
        { href: '/about', label: t('nav.about'), key: 'nav.about' },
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
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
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
          </Link>

          <nav
            aria-label={t('a11y.mainNav')}
            className="hidden xl:flex items-center gap-3 2xl:gap-4"
          >
            {navLinks.map((item) => {
              const active =
                item.href === '/'
                  ? pathname === '/'
                  : !item.href.startsWith('/#') && pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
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
                </Link>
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
                <Link
                  href="/login"
                  className="inline-flex min-h-[40px] items-center gap-1.5 px-3 text-sm font-medium text-[#A9B1E0] transition-colors hover:text-[#EEF0FF] whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5 text-[#8CA2FF]" />
                  <span data-bosla-i18n-key="nav.login">{t('nav.login')}</span>
                </Link>
                <Link href="/register">
                  <Button variant="primary" size="sm" className="whitespace-nowrap">
                    <span data-bosla-i18n-key="nav.startJourney">{t('nav.startJourney')}</span>
                  </Button>
                </Link>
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
                    : !item.href.startsWith('/#') && pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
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
                  </Link>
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
                  <Link href="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">
                      {t('nav.login')}
                    </Button>
                  </Link>
                  <Link href="/register" onClick={() => setMobileOpen(false)}>
                    <Button variant="primary" className="w-full">
                      {t('nav.startJourney')}
                    </Button>
                  </Link>
                </>
              ) : (
                <>
                  {(() => {
                    const primaryDash = getDefaultDashboardForUser(user, locale);
                    return (
                      primaryDash.href !== '/student' && (
                        <Link href={primaryDash.href} onClick={() => setMobileOpen(false)}>
                          <Button variant="gold" className="w-full">
                            {primaryDash.label}
                          </Button>
                        </Link>
                      )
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
  const { liveConfig, liveLayoutMeta } = useBoslaLiveTheme();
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
    { label: locale === 'en' ? 'Facebook' : 'فيسبوك', href: liveMeta?.social?.facebookUrl },
    { label: locale === 'en' ? 'YouTube' : 'يوتيوب', href: liveMeta?.social?.youtubeUrl },
    { label: locale === 'en' ? 'LinkedIn' : 'لينكدإن', href: liveMeta?.social?.linkedinUrl },
    { label: locale === 'en' ? 'Instagram' : 'إنستجرام', href: liveMeta?.social?.instagramUrl },
    { label: 'X', href: liveMeta?.social?.xUrl },
  ].filter((item) => Boolean(item.href && /^https?:\/\//i.test(item.href)));

  const configuredWhatsapp = (liveMeta?.contact?.whatsapp || '').replace(/[^\d]/g, '');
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
                  <Link href="/register">
                    <Button variant="primary" size="md">
                      {t('nav.startJourney')}
                    </Button>
                  </Link>
                  <Link href="/login">
                    <Button variant="outline" size="md">
                      {t('nav.login')}
                    </Button>
                  </Link>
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
            {(configuredSocials.length > 0 || configuredWhatsapp) && (
              <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs font-medium">
                {configuredSocials.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-line bg-bosla-surface px-3.5 text-bosla-ink hover:border-bosla-borderActive transition-colors"
                  >
                    {s.label}
                  </a>
                ))}
                {configuredWhatsapp && (
                  <a
                    href={`https://wa.me/${configuredWhatsapp}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-bosla-success/40 bg-bosla-surface px-3.5 text-bosla-success hover:border-bosla-success transition-colors"
                  >
                    WhatsApp
                  </a>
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
              <li><Link href="/courses" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.courses')}</Link></li>
              <li><Link href="/learning-paths" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.learningPaths')}</Link></li>
              <li><Link href="/diplomas" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.diplomas')}</Link></li>
              <li><Link href="/events" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.events')}</Link></li>
              <li><Link href="/pricing" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('nav.pricing')}</Link></li>
              <li><Link href="/instructors" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.instructors">{t('nav.instructors')}</span></Link></li>
              <li><Link href="/careers" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.careers">{careersLinkText}</span></Link></li>
              <li><Link href="/certificates/verify" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.verifyCert">{verifyLinkText}</span></Link></li>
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
              <li><Link href="/support" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="dashRoute.SUPPORT">{t('dashRoute.SUPPORT')}</span></Link></li>
              <li><Link href="/recovery" className="inline-block py-1 hover:text-bosla-tealText transition-colors">{t('auth.recoveryTitle')}</Link></li>
              <li><Link href="/partner-apply" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.partnerApply">{t('nav.partnerApply')}</span></Link></li>
              <li><Link href="/contact" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.contact">{t('nav.contact')}</span></Link></li>
              <li><Link href="/about" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.about">{t('nav.about')}</span></Link></li>
              <li><Link href="/privacy" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.privacy">{t('nav.privacy')}</span></Link></li>
              <li><Link href="/terms" className="inline-block py-1 hover:text-bosla-tealText transition-colors"><span data-bosla-i18n-key="nav.terms">{t('nav.terms')}</span></Link></li>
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
