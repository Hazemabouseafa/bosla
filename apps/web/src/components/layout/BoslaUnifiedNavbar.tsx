'use client';

import { m, useReducedMotion } from 'motion/react';
import { PublicModeToggle } from './PublicModeToggle';

import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  type BoslaLocale,
  type LiveHeaderNavGroup,
  type LiveHeaderNavItem,
  migrateOrNormalizeHeaderNavigation,
  resolveEditorialHref,
} from '@bosla/shared';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import {
  BoslaEditorialLink,
  resolveSiteHeaderEditorialHref,
} from '@/components/live-editor/BoslaEditorialLink';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { DashboardThemeToggle } from '@/components/layout/DashboardAccordionNav';
import { NotificationBell } from '@/components/community/NotificationBell';
import { Button } from '@/components/ui/primitives';

export interface BoslaUnifiedNavbarProps {
  /** Role portal mode (for legacy Role shells), false on public/storefront/auth/course pages */
  isRolePortal?: boolean;
  /** Homepage uses scroll-reactive backdrop translucency; public pages keep elevated sticky header */
  variant?: 'homepage' | 'page';
  /** Scrolled state for homepage scroll-reactive contrast */
  scrolled?: boolean;
  /** Optional smooth-scroll anchor handler used on homepage */
  onAnchorNavigate?: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
  /** Optional callback to open quick search modal */
  onOpenSearch?: () => void;
  /** Optional homepage reduce-motion toggle state */
  motionPaused?: boolean;
  /** Optional callback to toggle homepage reduce-motion */
  onToggleMotion?: () => void;
  /** Optional callback to sync homepage Lenis scroll lock when mobile drawer opens */
  onMobileOpenChange?: (open: boolean) => void;
}

function normalizePathOnly(href: string): string {
  return href.split(/[?#]/)[0].trim().replace(/\/+$/, '') || '/';
}

function isRouteMatch(pathname: string, href: string): boolean {
  if (!href || href.startsWith('#') || /^https?:\/\//i.test(href)) return false;
  const cleanPath = normalizePathOnly(pathname);
  const cleanHref = normalizePathOnly(href);
  if (cleanHref === '/') return cleanPath === '/';
  return cleanPath === cleanHref || cleanPath.startsWith(`${cleanHref}/`);
}

export function BoslaUnifiedNavbar({
  isRolePortal = false,
  variant = 'page',
  scrolled = true,
  onAnchorNavigate,
  onOpenSearch,
  motionPaused = false,
  onToggleMotion,
  onMobileOpenChange,
}: BoslaUnifiedNavbarProps) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { user, requiresPasskeyEnrollment, logout } = useAuth();
  const { locale, t } = useI18n();
  const reducedMotion = useReducedMotion();
  const { liveConfig, editorContentLocale, editorGuestPreview } = useBoslaLiveTheme();
  const whatsappNumber = String(liveConfig?.contact?.whatsapp || '').replace(/[^0-9]/g, '');
  const assistantHref = whatsappNumber ? 'https://wa.me/' + whatsappNumber : '/contact';
  const assistantLabel = locale === 'en' ? 'Ask BOSLA' : 'اسأل بوصلة';

  const activeLocale: BoslaLocale = editorContentLocale ?? (locale === 'en' ? 'en' : 'ar');
  const isEn = activeLocale === 'en';
  const effectiveUser = !isRolePortal && editorGuestPreview ? null : user;
  const isUnlocked = Boolean(effectiveUser && !requiresPasskeyEnrollment);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerTopPx, setDrawerTopPx] = useState(76);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [mobileExpandedGroups, setMobileExpandedGroups] = useState<Record<string, boolean>>({});
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Measure-based overflow collapse state (never wraps to 2 rows in AR or EN)
  const [isWide, setIsWide] = useState(true);
  const [hasMeasured, setHasMeasured] = useState(false);

  const headerRef = useRef<HTMLElement | null>(null);
  const headerInnerRef = useRef<HTMLDivElement | null>(null);
  const brandRef = useRef<HTMLDivElement | null>(null);
  const measureNavRef = useRef<HTMLDivElement | null>(null);
  const actionsMeasureRef = useRef<HTMLDivElement | null>(null);

  const groupBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const groupPanelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const accountBtnRef = useRef<HTMLButtonElement | null>(null);
  const accountPanelRef = useRef<HTMLDivElement | null>(null);
  const rafMeasurePending = useRef(false);

  const hCfg = liveConfig?.header || {};
  const brandName = isEn
    ? hCfg.brandNameEn || 'BOSLA'
    : hCfg.brandNameAr || 'بوصلة';
  const announcementEnabled = !isRolePortal && Boolean(hCfg.announcementEnabled);
  const announcementText = isEn
    ? hCfg.announcementEn || hCfg.announcementAr
    : hCfg.announcementAr;

  const headerLoginLabel = isEn
    ? hCfg.loginLabelEn || hCfg.loginLabelAr || t('nav.login')
    : hCfg.loginLabelAr || t('nav.login');
  const headerCtaLabel = isEn
    ? hCfg.primaryCtaLabelEn || hCfg.primaryCtaLabelAr || t('nav.startJourney')
    : hCfg.primaryCtaLabelAr || t('nav.startJourney');

  const headerLoginHref = resolveEditorialHref(liveConfig, 'header.login', activeLocale, '/login');
  const headerPrimaryCtaHref = resolveEditorialHref(
    liveConfig,
    'header.primaryCta',
    activeLocale,
    '/register',
  );

  const navModel = useMemo(
    () =>
      migrateOrNormalizeHeaderNavigation(hCfg, {
        links: liveConfig?.links,
        careersVisible: liveConfig?.careers?.visible !== false,
      }),
    [hCfg, liveConfig?.careers?.visible, liveConfig?.links],
  );

  const resolveNavItemHref = useCallback(
    (item: LiveHeaderNavItem): string => {
      const base = isEn ? item.hrefEn || item.hrefAr || '/' : item.hrefAr || '/';
      if (item.linkId && liveConfig?.links?.[item.linkId]) {
        const override = String(liveConfig.links[item.linkId]).trim();
        if (override) {
          return pathname !== '/' && override.startsWith('#') ? `/${override}` : override;
        }
      }
      if (item.linkId === 'header.navTeaching') {
        return pathname === '/'
          ? resolveEditorialHref(liveConfig, 'header.navTeaching', activeLocale, base)
          : resolveSiteHeaderEditorialHref(liveConfig, 'header.navTeaching', activeLocale, base);
      }
      return pathname !== '/' && base.startsWith('#') ? `/${base}` : base;
    },
    [activeLocale, isEn, liveConfig, pathname],
  );

  const { visibleGroups, visibleStandalone, groupItemsMap } = useMemo(() => {
    const itemsMap = new Map<string, Array<{ item: LiveHeaderNavItem; resolvedHref: string }>>();
    const standalone: Array<{ item: LiveHeaderNavItem; resolvedHref: string }> = [];

    for (const item of navModel.navItems) {
      if (item.visible === false) continue;
      const resolvedHref = resolveNavItemHref(item);
      if (normalizePathOnly(resolvedHref) === '/pricing') continue;
      if (item.groupId) {
        const list = itemsMap.get(item.groupId) ?? [];
        list.push({ item, resolvedHref });
        itemsMap.set(item.groupId, list);
      } else {
        standalone.push({ item, resolvedHref });
      }
    }

    const groups: LiveHeaderNavGroup[] = [];
    if (!isRolePortal) {
      for (const group of navModel.navGroups) {
        if (group.visible === false) continue;
        const children = itemsMap.get(group.id) ?? [];
        // Hide group from visitors when every link inside it is hidden
        if (children.length > 0) {
          groups.push(group);
        }
      }
    }

    return {
      visibleGroups: groups,
      visibleStandalone: isRolePortal ? [] : standalone,
      groupItemsMap: itemsMap,
    };
  }, [isRolePortal, navModel.navGroups, navModel.navItems, resolveNavItemHref]);

  const rolePortalItems = useMemo(() => {
    if (!isRolePortal || !user) return [];
    const items: Array<{ href: string; label: string }> = [];
    if (user.role === 'INSTRUCTOR' || (user.roles || []).includes('INSTRUCTOR')) {
      items.push({ href: '/instructor', label: t('nav.instructorPortal') });
      items.push({ href: '/instructor/courses', label: t('nav.myCourses') });
      items.push({ href: '/instructor/videos', label: t('nav.videoLibrary') });
      items.push({ href: '/instructor/profile', label: isEn ? 'Profile photo' : 'صورة البروفايل' });
      items.push({ href: '/instructor/live-training', label: isEn ? 'Live training' : 'التدريب المباشر' });
    }
    return items;
  }, [isRolePortal, isEn, t, user]);

  // Close popovers and drawer on route change
  useEffect(() => {
    setMobileOpen(false);
    setOpenGroupId(null);
    setAccountMenuOpen(false);
    for (const panel of Object.values(groupPanelRefs.current)) {
      if (panel && panel.matches(':popover-open')) {
        try {
          panel.hidePopover();
        } catch {
          // Ignore browsers during unmount
        }
      }
    }
    if (accountPanelRef.current && accountPanelRef.current.matches(':popover-open')) {
      try {
        accountPanelRef.current.hidePopover();
      } catch {
        // Ignore
      }
    }
  }, [pathname]);

  // Fallback viewport-safe positioning when CSS Anchor Positioning isn't supported
  const positionPopoverFallback = useCallback(
    (trigger: HTMLElement | null, panel: HTMLElement | null) => {
      if (!trigger || !panel) return;
      if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('position-area: block-end')) {
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const panelWidth = Math.max(panel.offsetWidth || 230, 220);
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const panelHeight = Math.min(panel.offsetHeight || 260, viewportH - 24);
      const preferredTop =
        rect.bottom + 8 + panelHeight <= viewportH
          ? rect.bottom + 8
          : Math.max(12, rect.top - panelHeight - 8);
      const alignedRight = isEn ? rect.left : rect.right - panelWidth;
      const clampedLeft = Math.max(12, Math.min(alignedRight, viewportW - panelWidth - 12));
      panel.style.top = `${Math.round(preferredTop)}px`;
      panel.style.left = `${Math.round(clampedLeft)}px`;
      panel.style.right = 'auto';
    },
    [isEn],
  );

  // Sync popover light-dismiss / Escape transitions back into React state
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (const group of visibleGroups) {
      const panel = groupPanelRefs.current[group.id];
      const trigger = groupBtnRefs.current[group.id];
      if (!panel) continue;
      const onToggle = (ev: Event) => {
        const nextOpen = (ev as any).newState === 'open' || panel.matches(':popover-open');
        if (nextOpen) {
          setOpenGroupId(group.id);
          requestAnimationFrame(() => positionPopoverFallback(trigger, panel));
        } else {
          setOpenGroupId((prev) => (prev === group.id ? null : prev));
        }
      };
      panel.addEventListener('toggle', onToggle);
      cleanups.push(() => panel.removeEventListener('toggle', onToggle));
    }

    const acctPanel = accountPanelRef.current;
    const acctBtn = accountBtnRef.current;
    if (acctPanel) {
      const onAcctToggle = (ev: Event) => {
        const nextOpen = (ev as any).newState === 'open' || acctPanel.matches(':popover-open');
        setAccountMenuOpen(nextOpen);
        if (nextOpen) {
          requestAnimationFrame(() => positionPopoverFallback(acctBtn, acctPanel));
        }
      };
      acctPanel.addEventListener('toggle', onAcctToggle);
      cleanups.push(() => acctPanel.removeEventListener('toggle', onAcctToggle));
    }
    return () => {
      for (const fn of cleanups) fn();
    };
  }, [positionPopoverFallback, visibleGroups, isUnlocked, effectiveUser]);

  // Measure whether wide inline bar fits on ONE single line; collapse cleanly to mobile drawer before wrapping
  const measureLayoutFit = useCallback(() => {
    if (rafMeasurePending.current) return;
    rafMeasurePending.current = true;
    requestAnimationFrame(() => {
      rafMeasurePending.current = false;
      const header = headerRef.current;
      const inner = headerInnerRef.current;
      const brand = brandRef.current;
      const measureNav = measureNavRef.current;
      const actions = actionsMeasureRef.current;
      if (!header || !inner || !brand || !measureNav || !actions) return;

      header.classList.add('is-measuring');
      try {
        const availableWidth = inner.clientWidth;
        if (window.innerWidth < 768 || availableWidth < 700) {
          setIsWide(false);
          setHasMeasured(true);
          return;
        }
        const neededWidth =
          brand.offsetWidth + measureNav.scrollWidth + actions.offsetWidth + 32;
        const wrapped = measureNav.offsetHeight > 54;
        setIsWide(!wrapped && neededWidth <= availableWidth);
        setHasMeasured(true);
      } finally {
        header.classList.remove('is-measuring');
      }
    });
  }, []);

  useEffect(() => {
    measureLayoutFit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureLayoutFit());
    if (headerInnerRef.current) ro.observe(headerInnerRef.current);
    if (measureNavRef.current) ro.observe(measureNavRef.current);
    window.addEventListener('resize', measureLayoutFit, { passive: true });
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => measureLayoutFit()).catch(() => {});
    }
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureLayoutFit);
    };
  }, [
    measureLayoutFit,
    activeLocale,
    visibleGroups,
    visibleStandalone,
    effectiveUser,
    requiresPasskeyEnrollment,
    brandName,
    headerLoginLabel,
    headerCtaLabel,
  ]);

  // Automatically close mobile drawer when bar transitions back to wide
  useEffect(() => {
    if (isWide && mobileOpen) setMobileOpen(false);
  }, [isWide, mobileOpen]);

  useEffect(() => {
    onMobileOpenChange?.(mobileOpen && !isWide);
    return () => onMobileOpenChange?.(false);
  }, [isWide, mobileOpen, onMobileOpenChange]);

  const toggleGroup = (groupId: string) => {
    const panel = groupPanelRefs.current[groupId];
    if (!panel) return;
    try {
      if (panel.matches(':popover-open')) {
        panel.hidePopover();
      } else {
        // Close any other open dropdown first
        for (const [otherId, otherPanel] of Object.entries(groupPanelRefs.current)) {
          if (otherId !== groupId && otherPanel?.matches(':popover-open')) {
            otherPanel.hidePopover();
          }
        }
        panel.showPopover();
      }
    } catch {
      setOpenGroupId((prev) => (prev === groupId ? null : groupId));
    }
  };

  const closeGroupAndFocusTrigger = (groupId: string) => {
    const panel = groupPanelRefs.current[groupId];
    if (panel?.matches(':popover-open')) {
      try {
        panel.hidePopover();
      } catch {
        setOpenGroupId(null);
      }
    } else {
      setOpenGroupId(null);
    }
    groupBtnRefs.current[groupId]?.focus();
  };

  const handleGroupTriggerKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    groupId: string,
  ) => {
    if (e.key === 'Escape') {
      closeGroupAndFocusTrigger(groupId);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const panel = groupPanelRefs.current[groupId];
      if (panel && !panel.matches(':popover-open')) {
        try {
          panel.showPopover();
        } catch {
          setOpenGroupId(groupId);
        }
      }
      requestAnimationFrame(() => {
        const firstInteractive = panel?.querySelector<HTMLElement>('a, button');
        firstInteractive?.focus();
      });
    }
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, groupId: string) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeGroupAndFocusTrigger(groupId);
    }
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
    await logout();
    router.push('/');
  };

  const firstName = (effectiveUser?.fullName || '').trim().split(/\s+/)[0] || '';

  const navLinkClass =
    'relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-bosla-muted hover:text-bosla-ink hover:bg-bosla-surfaceHover transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  const headerClasses =
    variant === 'homepage'
      ? `bosla-site-header fixed inset-x-0 top-0 border-b transition-[background-color,border-color,box-shadow] duration-300 ${
          mobileOpen
            ? 'z-[85] border-[#8CA2FF]/25 bg-bosla-deep shadow-2xl'
            : scrolled
              ? 'z-50 border-[#8CA2FF]/25 bg-bosla-deep/95 shadow-[0_14px_34px_-16px_rgba(4,8,28,0.78)] backdrop-blur-xl'
              : 'z-50 border-[#8CA2FF]/15 bg-bosla-deep/95 backdrop-blur-md'
        }`
      : isRolePortal
        ? `bosla-site-header sticky top-0 border-b border-bosla-line ${
            mobileOpen ? 'z-[85] bg-bosla-surface' : 'z-40 bg-bosla-surface/95 backdrop-blur-xl'
          }`
        : `bosla-site-header sticky top-0 border-b border-[#8CA2FF]/15 ${
            mobileOpen ? 'z-[85] bg-bosla-deep' : 'z-40 bg-bosla-deep/95 backdrop-blur-xl'
          }`;

  return (
    <header
      ref={headerRef}
      data-bosla-section="header"
      data-bosla-section-label={isEn ? 'Top Header & Navigation' : 'الشريط العلوي والقائمة'}
      data-bosla-live-section="header"
      data-testid="bosla-unified-header"
      data-nav-wide={isWide ? 'true' : 'false'}
      data-nav-measured={hasMeasured ? 'true' : 'false'}
      className={headerClasses}
    >
      <a
        href="#main-content"
        className="visually-hidden focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-[90] focus:rounded-lg focus:bg-[#5E22DC] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white"
      >
        {t('a11y.skipToContent')}
      </a>
      {announcementEnabled && announcementText && (
        <div
          data-bosla-live-field="header.announcement"
          className="border-b border-[#8CA2FF]/20 bg-[#5E22DC] px-4 py-1.5 text-center text-xs font-semibold text-white"
        >
          {announcementText}
        </div>
      )}

      {/* Off-screen measurement bar mirroring current labels/fonts/actions for dynamic overflow calculation */}
      <div
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 right-0 overflow-hidden h-0"
      >
        <div className="bosla-site-container flex items-center justify-between gap-4">
          <div ref={measureNavRef} className="flex items-center gap-1 whitespace-nowrap">
            {visibleGroups.map((g) => (
              <span key={g.id} className={navLinkClass}>
                <span>{isEn ? g.labelEn : g.labelAr}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </span>
            ))}
            {visibleStandalone.map(({ item }) => (
              <span key={item.id} className={navLinkClass}>
                <span>{isEn ? item.labelEn : item.labelAr}</span>
              </span>
            ))}
            {rolePortalItems.map((rp) => (
              <span key={rp.href} className={navLinkClass}>
                <span>{rp.label}</span>
              </span>
            ))}
            {!isRolePortal && (
                  <Link href="/pricing" aria-current={pathname === '/pricing' ? 'page' : undefined}
                    className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">
                    {isEn ? 'Pricing' : 'الأسعار'}
                  </Link>
                )}
                {!isRolePortal && (<Link href="/certificates/verify" className="rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">{t('nav.verifyCert')}</Link>)}
                {!isRolePortal && (
              <span className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold whitespace-nowrap">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{assistantLabel}</span>
              </span>
            )}
          </div>
          <div ref={actionsMeasureRef} className="flex items-center gap-2 whitespace-nowrap">
            {onOpenSearch && isUnlocked && <span className="h-10 w-10" />}
            <span className="inline-flex h-9 w-24" />
            {isRolePortal && <span className="inline-flex h-9 w-9" />}
            {!effectiveUser ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 text-sm font-medium whitespace-nowrap">
                  {headerLoginLabel}
                </span>
                <span className="inline-flex items-center rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap">
                  {headerCtaLabel}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-2 px-3 py-2 text-xs font-bold whitespace-nowrap">
                {t('nav.myLearning', { firstName })}
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        ref={headerInnerRef}
        className="bosla-site-container flex min-h-[76px] items-center justify-between gap-3 py-2"
      >
        {/* Brand Link */}
        <div ref={brandRef} className="flex shrink-0 items-center gap-2">
          <Link href="/" className="group flex items-center gap-3">
            <div className="flex h-12 shrink-0 items-center">
              <BoslaBrandLogo alt={brandName} className="h-11 w-auto max-w-28 object-contain" />
            </div>
            <div className="min-w-0 leading-tight">
              <span
                data-bosla-live-field="header.brandName"
                className={`block truncate text-lg font-black tracking-tight ${
                  isRolePortal ? 'text-bosla-ink' : 'text-[#EEF0FF]'
                }`}
              >
                {brandName}
              </span>
              <span
                className={`hidden sm:block text-[10px] font-bold tracking-widest uppercase whitespace-nowrap ${
                  isRolePortal ? 'text-bosla-muted' : 'text-bosla-muted'
                }`}
              >
                {t('brand.enSubtitle')}
              </span>
            </div>
          </Link>
          {!isRolePortal && <PublicModeToggle isEn={isEn} />}
        </div>

        {/* Single <nav> landmark wrapping both inline wide nav & narrow expandable mobile drawer */}
        <nav
          aria-label={isEn ? 'Primary navigation' : 'التنقل الرئيسي'}
          className="flex flex-1 items-center justify-between gap-2 min-w-0"
        >
          {/* Wide Inline Navigation Row */}
          {isWide && (
            <div className="bosla-nav-desktop-row flex items-center gap-1 min-w-0 flex-1 justify-center">
              {visibleGroups.map((group) => {
                const items = groupItemsMap.get(group.id) ?? [];
                const isOpen = openGroupId === group.id;
                const groupLabel = isEn ? group.labelEn || group.labelAr : group.labelAr;
                const groupHasActive = items.some(({ resolvedHref }) =>
                  isRouteMatch(pathname, resolvedHref),
                );
                const panelId = `nav-group-panel-${group.id}`;
                const triggerId = `nav-group-trigger-${group.id}`;

                return (
                  <div
                    key={group.id}
                    className="relative shrink-0"
                    data-nav-group-id={group.id}
                  >
                    <button
                      ref={(el) => {
                        groupBtnRefs.current[group.id] = el;
                      }}
                      id={triggerId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      data-testid={`nav-group-trigger-${group.id}`}
                      data-group-active={groupHasActive ? 'true' : 'false'}
                      data-bosla-nav-group-id={group.id}
                      style={{ anchorName: `--nav-anchor-${group.id}` } as React.CSSProperties}
                      onClick={() => toggleGroup(group.id)}
                      onKeyDown={(e) => handleGroupTriggerKeyDown(e, group.id)}
                      className={`${navLinkClass} ${
                        groupHasActive
                          ? 'bg-[#5E22DC]/20 text-bosla-ink font-bold border-b-2 border-[#A490FF]'
                          : ''
                      } ${isOpen ? 'bg-bosla-surfaceHover text-bosla-ink' : ''}`}
                    >
                      <span>{groupLabel}</span>
                      {groupHasActive && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[#A490FF]"
                        />
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180 text-[#D8CEFF]' : ''
                        }`}
                      />
                    </button>

                    <div
                      ref={(el) => {
                        groupPanelRefs.current[group.id] = el;
                      }}
                      id={panelId}
                      popover="auto"
                      role="region"
                      aria-labelledby={triggerId}
                      data-testid={`nav-group-panel-${group.id}`}
                      onKeyDown={(e) => handlePanelKeyDown(e, group.id)}
                      style={{ positionAnchor: `--nav-anchor-${group.id}` } as React.CSSProperties}
                      className="bosla-nav-panel z-50 min-w-[230px] rounded-2xl border border-[#8CA2FF]/25 bg-bosla-deep p-2 shadow-[0_18px_48px_rgba(4,7,29,0.75)] backdrop-blur-xl text-bosla-ink"
                    >
                      <div className="flex flex-col gap-1">
                        {items.map(({ item, resolvedHref }) => {
                          const label = isEn ? item.labelEn || item.labelAr : item.labelAr;
                          const itemActive = isRouteMatch(pathname, resolvedHref);
                          return (
                            <BoslaEditorialLink
                              key={item.id}
                              href={resolvedHref}
                              linkId={item.linkId}
                              data-testid={`nav-item-${item.id}`}
                              data-bosla-nav-item-id={item.id}
                              aria-current={itemActive ? 'page' : undefined}
                              onAnchorClick={onAnchorNavigate}
                              onClick={() => {
                                const panel = groupPanelRefs.current[group.id];
                                if (panel?.matches(':popover-open')) {
                                  try {
                                    panel.hidePopover();
                                  } catch {
                                    setOpenGroupId(null);
                                  }
                                }
                              }}
                              className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                                itemActive
                                  ? 'bg-[#5E22DC]/25 text-bosla-ink border-s-2 border-[#A490FF]'
                                  : 'text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink'
                              }`}
                            >
                              <span>{label}</span>
                              {itemActive && (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#A490FF] shrink-0" />
                              )}
                            </BoslaEditorialLink>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}

              {visibleStandalone.map(({ item, resolvedHref }) => {
                const label = isEn ? item.labelEn || item.labelAr : item.labelAr;
                const active = isRouteMatch(pathname, resolvedHref);
                const testId =
                  item.id === 'nav_teaching' || item.linkId === 'header.navTeaching'
                    ? 'nav-teach-desktop'
                    : `nav-standalone-${item.id}`;
                return (
                  <BoslaEditorialLink
                    key={item.id}
                    href={resolvedHref}
                    linkId={item.linkId}
                    data-testid={testId}
                    data-bosla-nav-item-id={item.id}
                    aria-current={active ? 'page' : undefined}
                    onAnchorClick={onAnchorNavigate}
                    className={`${navLinkClass} ${
                      active
                        ? 'bg-[#5E22DC]/20 text-bosla-ink font-bold border-b-2 border-[#A490FF]'
                        : ''
                    }`}
                  >
                    <span>{label}</span>
                  </BoslaEditorialLink>
                );
              })}

              {rolePortalItems.map((rp) => {
                const active = isRouteMatch(pathname, rp.href);
                return (
                  <Link
                    key={rp.href}
                    href={rp.href}
                    aria-current={active ? 'page' : undefined}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-bosla-brand-soft text-bosla-tealText border-b-2 border-bosla-accent'
                        : 'text-bosla-muted hover:text-bosla-ink hover:bg-bosla-surface-raised'
                    }`}
                  >
                    {rp.label}
                  </Link>
                );
              })}

              {!isRolePortal && (
                  <Link href="/pricing" aria-current={pathname === '/pricing' ? 'page' : undefined}
                    className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">
                    {isEn ? 'Pricing' : 'الأسعار'}
                  </Link>
                )}
                {!isRolePortal && (<Link href="/certificates/verify" className="rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">{t('nav.verifyCert')}</Link>)}
                {!isRolePortal && (
                <a
                    href={assistantHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="nav-ask-bosla-desktop"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#8CA2FF]/35 bg-[#5E22DC]/20 px-3 py-1.5 text-xs font-extrabold text-bosla-ink hover:bg-bosla-primary hover:text-bosla-ctaInk transition-all whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span data-bosla-live-field="assistant.buttonLabel">
                      {assistantLabel}
                    </span>
                  </a>
              )}
            </div>
          )}

          {/* Right/End Utility & Account Actions */}
          <div className="flex items-center gap-2 shrink-0 ms-auto">
            {isWide && (
              <div className="bosla-nav-desktop-row flex items-center gap-2 shrink-0">
                {onOpenSearch && isUnlocked && (
                  <button
                    type="button"
                    onClick={onOpenSearch}
                    aria-label={t('nav.quickSearchLabel')}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#8CA2FF]/20 bg-bosla-surface text-bosla-muted hover:border-[#8CA2FF]/45 hover:text-bosla-ink transition-colors"
                  >
                    <Search className="h-4 w-4" />
                  </button>
                )}

                <LanguageSwitcher variant={isRolePortal ? 'compact' : 'pill'} />
                {onToggleMotion && (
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
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#8CA2FF]/20 bg-bosla-surface text-bosla-muted hover:border-[#8CA2FF]/45 hover:text-bosla-ink transition-colors"
                  >
                    {motionPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  </button>
                )}
                {isRolePortal && <DashboardThemeToggle />}
              </div>
            )}

            {isWide && !effectiveUser && (
              <div className="bosla-nav-desktop-row flex items-center gap-2 shrink-0">
                <BoslaEditorialLink
                  href={headerLoginHref}
                  linkId={!isRolePortal ? 'header.login' : undefined}
                  liveField={!isRolePortal ? 'header.loginLabel' : undefined}
                  data-testid="nav-guest-login"
                  className="inline-flex min-h-[40px] items-center gap-1.5 px-3 text-sm font-medium text-bosla-muted transition-colors hover:text-bosla-ink whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5 text-[#8CA2FF]" />
                  <span data-bosla-i18n-key="nav.login">{headerLoginLabel}</span>
                </BoslaEditorialLink>
                <BoslaEditorialLink
                  href={headerPrimaryCtaHref}
                  linkId={!isRolePortal ? 'header.primaryCta' : undefined}
                  liveField={!isRolePortal ? 'header.primaryCtaLabel' : undefined}
                  data-testid="nav-guest-register"
                >
                  <Button variant="primary" size="sm" className="whitespace-nowrap">
                    <span data-bosla-i18n-key="nav.startJourney">{headerCtaLabel}</span>
                  </Button>
                </BoslaEditorialLink>
              </div>
            )}

            {isWide && effectiveUser && requiresPasskeyEnrollment && (
              <Link href="/security/passkey-setup" className="bosla-nav-desktop-row">
                <Button variant="gold" size="sm" className="whitespace-nowrap">
                  <ShieldCheck className="h-4 w-4" />
                  {t('nav.completeVerification')}
                </Button>
              </Link>
            )}

            {isWide && isUnlocked && effectiveUser && (
              <div className="bosla-nav-desktop-row flex items-center gap-2 shrink-0">
                {(() => {
                  const primaryDash = getDefaultDashboardForUser(effectiveUser, activeLocale);
                  const allRoles = new Set<string>([
                    effectiveUser.role,
                    ...(effectiveUser.roles || []),
                  ]);
                  return (
                    <>
                      <NotificationBell />
                      <div className="relative">
                        <button
                          ref={accountBtnRef}
                          type="button"
                          id="bosla-account-menu-trigger"
                          aria-expanded={accountMenuOpen}
                          aria-controls="bosla-account-menu-panel"
                          popoverTarget="bosla-account-menu-panel"
                          data-testid="nav-account-menu-trigger"
                          style={{ anchorName: '--nav-anchor-account' } as React.CSSProperties}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#8CA2FF]/30 bg-bosla-surface px-3 py-1.5 text-xs font-bold text-bosla-ink hover:bg-[#5E22DC]/35 transition-colors whitespace-nowrap"
                        >
                          <UserCheck className="h-4 w-4 text-[#A490FF] shrink-0" />
                          {effectiveUser?.avatarUrl && <img src={effectiveUser.avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />}
                          <span>{firstName || primaryDash.label}</span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${
                              accountMenuOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        <div
                          ref={accountPanelRef}
                          id="bosla-account-menu-panel"
                          popover="auto"
                          role="region"
                          aria-labelledby="bosla-account-menu-trigger"
                          data-testid="nav-account-menu-panel"
                          style={{ positionAnchor: '--nav-anchor-account' } as React.CSSProperties}
                          className="bosla-nav-panel z-50 min-w-[235px] rounded-2xl border border-[#8CA2FF]/25 bg-bosla-deep p-2 shadow-[0_18px_48px_rgba(4,7,29,0.75)] backdrop-blur-xl text-bosla-ink"
                        >
                          <div className="flex flex-col gap-1">
                            {primaryDash.href !== '/student' && (
                              <Link
                                href={primaryDash.href}
                                className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold text-[#F5D77F] hover:bg-bosla-surfaceHover"
                              >
                                <LayoutDashboard className="h-4 w-4 shrink-0" />
                                <span>{primaryDash.label}</span>
                              </Link>
                            )}
                            {allRoles.has('INSTRUCTOR') && primaryDash.href !== '/instructor' && (
                              <Link
                                href="/instructor"
                                className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-bosla-ink hover:bg-bosla-surfaceHover"
                              >
                                <BookOpen className="h-4 w-4 shrink-0" />
                                <span>{t('nav.instructorPortal')}</span>
                              </Link>
                            )}
                            {allRoles.has('AFFILIATE_SELLER') && primaryDash.href !== '/seller' && (
                              <Link
                                href="/seller"
                                className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-bosla-ink hover:bg-bosla-surfaceHover"
                              >
                                <LayoutDashboard className="h-4 w-4 shrink-0" />
                                <span>{t('nav.sellerPortal')}</span>
                              </Link>
                            )}
                            <Link
                              href="/student"
                              className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold text-bosla-ink bg-[#5E22DC]/25 hover:bg-[#5E22DC]/40"
                            >
                              <GraduationCap className="h-4 w-4 shrink-0" />
                              <span>{t('nav.myLearning', { firstName })}</span>
                            </Link>
                            <Link
                              href="/notifications"
                              className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink"
                            >
                              <span>{t('nav.notifications')}</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => void handleLogout()}
                              className="mt-1 flex items-center gap-2 rounded-xl border-t border-bosla-line px-3.5 py-2.5 text-xs font-bold text-bosla-danger hover:bg-[#FF9CAA]/10 text-start"
                            >
                              <LogOut className="h-4 w-4 shrink-0" />
                              <span>{t('nav.logout')}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Mobile Hamburger Toggle (shown cleanly when bar doesn't fit or on narrow screens) */}
            {(!isWide || !hasMeasured) && (
              <div className={`flex items-center gap-2 ${isWide ? 'md:hidden' : ''}`}>
                {!isRolePortal && (
                  <LanguageSwitcher variant="compact" className="hidden sm:inline-flex" />
                )}
                <button
                  type="button"
                  data-testid="nav-mobile-menu-toggle"
                  onClick={() => {
                    if (!mobileOpen && headerRef.current) {
                      setDrawerTopPx(Math.max(56, Math.round(headerRef.current.getBoundingClientRect().bottom)));
                    }
                    setMobileOpen((prev) => !prev);
                  }}
                  aria-expanded={mobileOpen}
                  aria-controls="bosla-mobile-nav-drawer"
                  aria-label={
                    mobileOpen
                      ? isEn
                        ? 'Close navigation menu'
                        : 'إغلاق القائمة'
                      : isEn
                        ? 'Open navigation menu'
                        : 'فتح القائمة'
                  }
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#8CA2FF]/25 bg-bosla-surface text-bosla-ink hover:border-[#8CA2FF]/55 cursor-pointer"
                >
                  {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            )}
          </div>

          {/* Mobile Expandable Drawer (shares identical data & <nav> landmark) */}
          {!isWide && mobileOpen && (
            <m.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              id="bosla-mobile-nav-drawer"
              data-testid="nav-mobile-drawer"
              style={{ top: `${drawerTopPx}px` }}
              className="fixed inset-x-0 bottom-0 z-[85] overflow-y-auto border-t border-[#8CA2FF]/20 bg-bosla-deep px-4 pb-8 pt-4 text-bosla-ink shadow-2xl"
            >
              <div className="mx-auto max-w-lg space-y-3">
                {visibleGroups.map((group) => {
                  const items = groupItemsMap.get(group.id) ?? [];
                  const expanded = mobileExpandedGroups[group.id] ?? true;
                  const groupLabel = isEn ? group.labelEn || group.labelAr : group.labelAr;
                  const groupHasActive = items.some(({ resolvedHref }) =>
                    isRouteMatch(pathname, resolvedHref),
                  );
                  return (
                    <div
                      key={group.id}
                      className="rounded-2xl border border-[#8CA2FF]/20 bg-bosla-surface/70 overflow-hidden"
                    >
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={`mobile-group-list-${group.id}`}
                        data-testid={`mobile-group-trigger-${group.id}`}
                        onClick={() =>
                          setMobileExpandedGroups((prev) => ({
                            ...prev,
                            [group.id]: !(prev[group.id] ?? true),
                          }))
                        }
                        className={`flex w-full items-center justify-between px-4 py-3 text-sm font-bold ${
                          groupHasActive ? 'text-bosla-ink bg-[#5E22DC]/20' : 'text-bosla-ink'
                        }`}
                      >
                        <span>{groupLabel}</span>
                        <ChevronDown
                          className={`h-4 w-4 transition-transform ${
                            expanded ? 'rotate-180 text-[#A490FF]' : ''
                          }`}
                        />
                      </button>
                      {expanded && (
                        <div
                          id={`mobile-group-list-${group.id}`}
                          className="border-t border-bosla-line p-2 space-y-1"
                        >
                          {items.map(({ item, resolvedHref }) => {
                            const label = isEn ? item.labelEn || item.labelAr : item.labelAr;
                            const itemActive = isRouteMatch(pathname, resolvedHref);
                            return (
                              <BoslaEditorialLink
                                key={item.id}
                                href={resolvedHref}
                                linkId={item.linkId}
                                data-testid={`mobile-nav-item-${item.id}`}
                                aria-current={itemActive ? 'page' : undefined}
                                onAnchorClick={onAnchorNavigate}
                                onClick={() => setMobileOpen(false)}
                                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                                  itemActive
                                    ? 'bg-[#5E22DC]/30 text-bosla-ink font-bold border-s-2 border-[#A490FF]'
                                    : 'text-bosla-muted hover:bg-white/[0.07] hover:text-bosla-ink'
                                }`}
                              >
                                <span>{label}</span>
                              </BoslaEditorialLink>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {visibleStandalone.map(({ item, resolvedHref }) => {
                  const label = isEn ? item.labelEn || item.labelAr : item.labelAr;
                  const active = isRouteMatch(pathname, resolvedHref);
                  const testId =
                    item.id === 'nav_teaching' || item.linkId === 'header.navTeaching'
                      ? 'nav-teach-mobile'
                      : `mobile-nav-standalone-${item.id}`;
                  return (
                    <BoslaEditorialLink
                      key={item.id}
                      href={resolvedHref}
                      linkId={item.linkId}
                      data-testid={testId}
                      aria-current={active ? 'page' : undefined}
                      onAnchorClick={onAnchorNavigate}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-bold ${
                        active
                          ? 'border-[#A490FF] bg-[#5E22DC]/25 text-bosla-ink'
                          : 'border-[#8CA2FF]/20 bg-bosla-surface/70 text-bosla-ink hover:bg-bosla-surface'
                      }`}
                    >
                      <span>{label}</span>
                    </BoslaEditorialLink>
                  );
                })}

                {!isRolePortal && (
                  <Link href="/pricing" aria-current={pathname === '/pricing' ? 'page' : undefined}
                    className="shrink-0 rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">
                    {isEn ? 'Pricing' : 'الأسعار'}
                  </Link>
                )}
                {!isRolePortal && (<Link href="/certificates/verify" className="rounded-lg px-3 py-2 text-sm font-bold text-bosla-ink hover:bg-bosla-surfaceHover">{t('nav.verifyCert')}</Link>)}
                {!isRolePortal && (
                  <a
                      href={assistantHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="nav-ask-bosla-mobile"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center justify-center gap-2 rounded-2xl border border-[#8CA2FF]/35 bg-[#5E22DC]/25 px-4 py-3 text-sm font-extrabold text-bosla-ink"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span data-bosla-live-field="assistant.buttonLabel">
                        {assistantLabel}
                      </span>
                    </a>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
                  <LanguageSwitcher variant="pill" />
                  {onToggleMotion && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onToggleMotion();
                        setMobileOpen(false);
                      }}
                    >
                      {motionPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                      <span>
                        {motionPaused
                          ? isEn
                            ? 'Play Motion'
                            : 'تشغيل الحركة'
                          : isEn
                            ? 'Reduce Motion'
                            : 'تقليل الحركة'}
                      </span>
                    </Button>
                  )}
                  {isRolePortal && <DashboardThemeToggle />}
                  {onOpenSearch && isUnlocked && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setMobileOpen(false);
                        onOpenSearch();
                      }}
                    >
                      <Search className="h-4 w-4" />
                      {t('nav.search')}
                    </Button>
                  )}
                </div>

                {!effectiveUser ? (
                  <div className="grid grid-cols-1 gap-2 pt-2">
                    <BoslaEditorialLink
                      href={headerLoginHref}
                      linkId={!isRolePortal ? 'header.login' : undefined}
                      liveField={!isRolePortal ? 'header.loginLabel' : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Button variant="outline" className="w-full">
                        {headerLoginLabel}
                      </Button>
                    </BoslaEditorialLink>
                    <BoslaEditorialLink
                      href={headerPrimaryCtaHref}
                      linkId={!isRolePortal ? 'header.primaryCta' : undefined}
                      liveField={!isRolePortal ? 'header.primaryCtaLabel' : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Button variant="primary" className="w-full">
                        {headerCtaLabel}
                      </Button>
                    </BoslaEditorialLink>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 pt-2">
                    {(() => {
                      const primaryDash = getDefaultDashboardForUser(effectiveUser, activeLocale);
                      const allRoles = new Set<string>([
                        effectiveUser.role,
                        ...(effectiveUser.roles || []),
                      ]);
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
                          <Button
                            type="button"
                            variant="ghost"
                            className="w-full"
                            onClick={() => void handleLogout()}
                          >
                            {t('nav.logout')}
                          </Button>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            </m.div>
          )}
        </nav>
      </div>
    </header>
  );
}
