'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { IconButton } from '@/components/ui/primitives';
import {
  BookOpen,
  ExternalLink,
  LogOut,
  Menu,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { NotificationBell } from '@/components/community/NotificationBell';
import { useAuth } from '@/lib/auth-context';
import { usePathname } from 'next/navigation';
import { normalizeLiveEditorPageKey } from '@bosla/shared';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { BoslaSiteEditTrigger } from '@/components/live-editor/BoslaSiteEditTrigger';
import { BoslaBrandLogo } from './BoslaBrand';
import { LanguageSwitcher } from './LanguageSwitcher';
import { DashboardAccordionNav, DashboardThemeToggle } from './DashboardAccordionNav';

export interface DashboardNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: string | number;
  group?: string;
  children?: DashboardNavItem[];
}

/**
 * Full-Viewport Bento App Dashboard Shell (RTL Arabic):
 * - Start-side dedicated #0F1A4A sidebar (or flat administrative control rail in variant="admin")
 * - Integrated Workspace Header + clean mobile slide-over drawer with Escape key focus restoration
 */
export function DashboardShell({
  portalBadge,
  portalTitle,
  portalSubtitle,
  breadcrumbLabel,
  variant = 'default',
  navItems,
  headerActions,
  sidebarFooter,
  sidebarCtaLabel,
  sidebarCtaHref,
  onSidebarCtaClick,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  onSearchTrigger,
  children,
}: {
  portalBadge: string;
  portalTitle: React.ReactNode;
  portalSubtitle?: string;
  breadcrumbLabel?: string;
  variant?: 'default' | 'admin';
  navItems: DashboardNavItem[];
  headerActions?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  sidebarCtaLabel?: string;
  sidebarCtaHref?: string;
  onSidebarCtaClick?: () => void;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  onSearchTrigger?: () => void;
  children: React.ReactNode;
}) {
  const { t } = useI18nScopes(['learning', 'dashboard']);
  const { isEn } = useI18n();
  const isAdminVariant = variant === 'admin';
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [localSearch, setLocalSearch] = useState('');
  const sidebarCollapseKey = `bosla_sidebar_collapsed_${isAdminVariant ? 'admin' : 'portal'}`;
  const resolvedSearchPlaceholder = searchPlaceholder || t('nav.search');

  useEffect(() => {
    try {
      setDesktopCollapsed(localStorage.getItem(sidebarCollapseKey) === 'true');
    } catch {
      setDesktopCollapsed(false);
    }
  }, [sidebarCollapseKey]);

  const toggleDesktopCollapse = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(sidebarCollapseKey, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const handleResize = () => { if (desktop.matches) setMobileOpen(false); };
    desktop.addEventListener("change", handleResize);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        requestAnimationFrame(() => toggleBtnRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', handleResize);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  const closeDrawer = () => {
    setMobileOpen(false);
    requestAnimationFrame(() => toggleBtnRef.current?.focus());
  };

  const handleLogout = async () => {
    await logout();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSearchTrigger) {
      onSearchTrigger();
      return;
    }
    if (onSearchChange) return;
    const q = (searchValue ?? localSearch).trim();
    if (q) {
      router.push(`/courses?q=${encodeURIComponent(q)}`);
    }
  };

  const displayInitial = user?.fullName?.match(/\p{L}/u)?.[0] || 'ب';

  return (
    <div
      className={`bosla-dash-root min-h-dvh ${
        isAdminVariant ? 'bosla-admin-scope bg-bosla-abyss text-bosla-ink' : 'bg-bosla-void text-bosla-ink'
      }`}
    >
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={closeDrawer}
          className="fixed inset-0 z-40 bg-[#050A24]/75 backdrop-blur-md lg:hidden"
        />
      )}

      <div className="bosla-workspace-container mx-auto flex min-h-dvh">
        {!mobileOpen && (
          <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:bg-bosla-surface focus:p-3 focus:text-bosla-ink">
            {t('a11y.skipToContent')}
          </a>
        )}
        {/* Dedicated Full-Height Academy Sidebar (Start edge / Right in RTL) */}
        <aside
          id="dashboard-sidebar-nav"
          className={
            mobileOpen
              ? `bosla-dash-sidebar fixed inset-y-0 start-0 z-50 flex w-[min(86vw,276px)] flex-col justify-between overflow-y-auto border-e border-bosla-line bg-bosla-deep p-3.5 text-bosla-ink lg:sticky lg:top-0 lg:h-dvh ${
                  desktopCollapsed ? 'lg:w-[76px]' : 'lg:w-[276px]'
                } lg:shrink-0 lg:z-auto`
              : `bosla-dash-sidebar hidden lg:sticky lg:top-0 lg:flex lg:h-dvh ${
                  desktopCollapsed ? 'lg:w-[76px]' : 'lg:w-[276px]'
                } lg:shrink-0 lg:flex-col lg:justify-between lg:overflow-y-auto border-e border-bosla-line bg-bosla-deep p-3.5 text-bosla-ink transition-[width] duration-200`
          }
        >
          <div className="space-y-4">
            {/* Brand Lockup Header */}
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-bosla-line">
              <Link href="/" className={desktopCollapsed && !mobileOpen ? 'hidden' : 'flex items-center gap-2.5 min-w-0 group'}>
                <BoslaBrandLogo alt={t('brand.logoAlt')} className="h-8 w-8 shrink-0 object-contain" />
                {(!desktopCollapsed || mobileOpen) && (
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-bosla-ink group-hover:text-bosla-tealText transition-colors">
                      {t('brand.name')}
                    </p>
                    <p className="truncate text-[11px] font-medium text-bosla-muted">
                      {portalBadge}
                    </p>
                  </div>
                )}
              </Link>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleDesktopCollapse}
                  aria-label={desktopCollapsed ? t('dash.sidebarExpand') : t('dash.sidebarCollapse')}
                  title={desktopCollapsed ? t('dash.sidebarExpand') : t('dash.sidebarCollapse')}
                  className="hidden lg:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-bosla-line bg-bosla-surface text-bosla-muted hover:border-bosla-borderActive hover:text-bosla-ink cursor-pointer"
                >
                  {desktopCollapsed ? (
                    <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <PanelRightClose className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                <IconButton
                  ref={closeBtnRef}
                  type="button"
                  onClick={closeDrawer}
                  aria-label={t('dash.closeDrawer')}
                  className="lg:hidden"
                >
                  <X className="h-5 w-5" />
                </IconButton>
              </div>
            </div>

            {mobileOpen && <div className="mb-3 sm:hidden"><LanguageSwitcher variant="compact" /></div>}
            {/* Primary Collapsible 2-Level Accordion Sidebar Nav */}
            <DashboardAccordionNav
              portalBadge={portalBadge}
              storageKey={`bosla_sidebar_open_${isAdminVariant ? 'admin' : portalBadge}`}
              navItems={navItems}
              isAdminVariant={isAdminVariant}
              collapsed={desktopCollapsed && !mobileOpen}
              onSelectItem={() => setMobileOpen(false)}
            />

            {/* Utility Links: Return to Storefront + Sign Out */}
            <div className="border-t border-bosla-line pt-3 space-y-1 text-xs">
              <Link
                href="/"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink transition-colors"
              >
                <ExternalLink className="h-4 w-4 text-bosla-tealText" />
                <span className={desktopCollapsed && !mobileOpen ? 'sr-only' : undefined}>{t('nav.mainSite')}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 font-semibold text-bosla-danger hover:bg-bosla-surfaceHover transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span className={desktopCollapsed && !mobileOpen ? 'sr-only' : undefined}>{t('nav.logout')}</span>
              </button>
            </div>
          </div>

          {/* Bottom Footer Info & Non-Admin Spotlight Promo */}
          <div className={desktopCollapsed && !mobileOpen ? 'hidden' : 'mt-5 space-y-3'}>
            {sidebarFooter && (
              <div className="rounded-xl border border-bosla-line bg-bosla-surface p-3 text-xs text-bosla-muted">
                {sidebarFooter}
              </div>
            )}

            {!isAdminVariant && (sidebarCtaLabel || sidebarCtaHref || onSidebarCtaClick) && (
              <div className="border-t border-bosla-line pt-4 space-y-3">
                <p className="text-xs font-medium leading-relaxed text-bosla-muted">
                  {user?.role === 'ADMIN'
                    ? t('dash.adminFooterHint')
                    : t('dash.studentFooterHint')}
                </p>
                {onSidebarCtaClick ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onSidebarCtaClick();
                    }}
                    className="w-full rounded-lg bg-bosla-primary px-3 py-2 text-xs font-semibold text-bosla-ctaInk transition-colors hover:bg-bosla-primaryHover cursor-pointer"
                  >
                    {sidebarCtaLabel || t('dash.quickAction')}
                  </button>
                ) : (
                  <Link
                    href={sidebarCtaHref || '/courses'}
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-bosla-primary px-3 py-2 text-xs font-semibold text-bosla-ctaInk transition-colors hover:bg-bosla-primaryHover"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span data-bosla-i18n-key={!sidebarCtaLabel ? 'dash.browseCourses' : undefined}>
                      {sidebarCtaLabel || t('dash.browseCourses')}
                    </span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Main Workspace Stage */}
        <div inert={mobileOpen} className="min-w-0 flex-1 flex flex-col">
          {/* Top Integrated Workspace Header */}
          <header
            className="bosla-dash-header relative lg:sticky top-0 z-30 border-b border-bosla-line bg-bosla-void bosla-layout-gutter py-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-3">
              {/* Page Context Title + Mobile Menu Trigger */}
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:basis-56 sm:gap-3">
                <IconButton
                  ref={toggleBtnRef}
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  aria-expanded={mobileOpen}
                  aria-controls="dashboard-sidebar-nav"
                  aria-label={t('dash.openDrawer')}
                  className="lg:hidden"
                >
                  <Menu className="h-5 w-5" />
                </IconButton>
                <div className="min-w-0 flex-1">
                  {breadcrumbLabel && (
                    <p className="hidden text-xs font-medium text-bosla-muted sm:block [overflow-wrap:anywhere]">
                      {typeof portalTitle === 'string' && breadcrumbLabel.endsWith(" / " + portalTitle) ? breadcrumbLabel.slice(0, -portalTitle.length - 3) : breadcrumbLabel}
                    </p>
                  )}
                  <h1 className="bosla-title-workspace text-bosla-ink leading-snug [overflow-wrap:anywhere]">
                    {portalTitle}
                  </h1>
                  {portalSubtitle && (
                    <p className="hidden sm:block text-xs text-bosla-muted leading-relaxed mt-0.5">{portalSubtitle}</p>
                  )}
                </div>
              </div>

              {/* Search Input + Portal Actions + Locale + Theme + Bell + User Avatar + Logout */}
              <div className="contents sm:flex sm:max-w-full sm:min-w-0 sm:flex-wrap sm:items-center sm:gap-2">
                {!onSearchTrigger && (
                  <form
                    onSubmit={handleSearchSubmit}
                    className="hidden 2xl:flex relative items-center"
                    role="search"
                    aria-label={t('dash.searchAria')}
                  >
                    <Search className="pointer-events-none absolute start-3 h-4 w-4 text-bosla-muted" />
                    <input
                      type="search"
                      value={searchValue ?? localSearch}
                      onChange={(e) => {
                        if (onSearchChange) onSearchChange(e.target.value);
                        else setLocalSearch(e.target.value);
                      }}
                      placeholder={resolvedSearchPlaceholder}
                      aria-label={resolvedSearchPlaceholder}
                      className="h-10 w-32 2xl:w-44 rounded-xl border border-bosla-line bg-bosla-surface ps-9 pe-3 text-xs font-medium text-bosla-ink placeholder:text-bosla-muted/75 focus:border-bosla-borderActive focus:outline-none"
                    />
                  </form>
                )}

                {headerActions && <div className="order-last flex min-w-0 max-w-full basis-full flex-wrap items-center gap-2 pt-1 max-sm:[&>*]:grow max-sm:[&>*]:justify-center sm:order-none sm:basis-auto sm:pt-0">{headerActions}</div>}

                <div className="hidden sm:block"><LanguageSwitcher variant="compact" /></div>

                <DashboardThemeToggle />

                <NotificationBell />

                <DropdownMenu.Root dir={isEn ? 'ltr' : 'rtl'}>
                  <DropdownMenu.Trigger asChild>
                <button type="button"
                  data-bosla-tour={pathname?.startsWith('/instructor') ? 'instructor-profile' : undefined}
                  aria-label={t('dash.profileTooltip')}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-bosla-borderActive/50 bg-bosla-surfaceHover text-sm font-semibold text-bosla-ink hover:border-bosla-borderActive transition-colors"
                >
                  {user?.avatarUrl
                    ? <img src={user.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
                    : displayInitial}
                </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content align="end" sideOffset={8} collisionPadding={12}
                      className="z-[1000] min-w-52 rounded-xl border border-bosla-line bg-bosla-surface p-1.5 text-sm text-bosla-ink shadow-xl">
                      <DropdownMenu.Item asChild>
                        <Link href={pathname?.startsWith('/instructor') ? '/instructor/profile' : isAdminVariant ? '/admin/settings' : '/student/settings'}
                          className="block rounded-lg p-3 data-[highlighted]:bg-bosla-surfaceHover">{t('dash.profileTooltip')}</Link>
                      </DropdownMenu.Item>
                      <DropdownMenu.Item asChild>
                        <Link href="/security/password" className="block rounded-lg p-3 data-[highlighted]:bg-bosla-surfaceHover">
                          {isEn ? 'Change password' : 'تغيير كلمة المرور'}
                        </Link>
                      </DropdownMenu.Item>
                      <DropdownMenu.Separator className="my-1 h-px bg-bosla-line" />
                      <DropdownMenu.Item onSelect={() => void handleLogout()} className="flex cursor-pointer items-center gap-2 rounded-lg p-3 text-bosla-danger data-[highlighted]:bg-bosla-surfaceHover">
                        <LogOut className="h-4 w-4" />{t('nav.logout')}
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              </div>
            </div>
          </header>

          {/* Main Dashboard Content Area */}
          <main id="main-content" tabIndex={-1} className="min-w-0 w-full flex-1 overflow-x-clip bosla-layout-gutter py-4 sm:py-6 md:py-8">
            {children}
          </main>
        </div>
      </div>

      {!isAdminVariant && <BoslaSiteEditTrigger pageKey={normalizeLiveEditorPageKey(pathname)} />}
    </div>
  );
}
