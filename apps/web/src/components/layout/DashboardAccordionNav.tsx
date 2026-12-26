'use client';

import { normalizeSearch } from '@/lib/learning-navigation';
import { m, useReducedMotion } from 'motion/react';
import React, { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Moon, Sun, Search, X } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { DashboardNavItem } from './DashboardShell';

export interface DashboardAccordionGroup {
  id: string;
  label: string;
  items: DashboardNavItem[];
}

export function DashboardThemeToggle() {
  const { t } = useI18n();
  const { user, refreshSession } = useAuth();
  const [theme, setTheme] = useState<'dark' | 'light'>('light');

  useEffect(() => {
    const syncFromDomOrStorage = (explicit?: 'dark' | 'light') => {
      try {
        const stored =
          explicit ||
          (user?.preferredTheme === 'dark' || user?.preferredTheme === 'light'
            ? user.preferredTheme
            : localStorage.getItem('bosla_dashboard_theme'));
        const next = stored === 'dark' ? 'dark' : 'light';
        setTheme(next);
        document.documentElement.dataset.boslaDashTheme = next;
      } catch {
        setTheme('light');
      }
    };
    syncFromDomOrStorage();

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'bosla_dashboard_theme') syncFromDomOrStorage();
    };
    const onThemeEvent = (e: Event) => {
      const custom = e as CustomEvent<'dark' | 'light'>;
      if (custom.detail === 'dark' || custom.detail === 'light') {
        syncFromDomOrStorage(custom.detail);
      } else {
        syncFromDomOrStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('bosla-dash-theme-changed', onThemeEvent);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('bosla-dash-theme-changed', onThemeEvent);
    };
  }, [user?.preferredTheme]);

  const [savingTheme, setSavingTheme] = useState(false);
  const toggle = async () => {
    if (!user || savingTheme) return;
    const next: 'dark' | 'light' = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    try {
      localStorage.setItem('bosla_dashboard_theme', next);
    } catch {
      // Ignore storage quota / privacy mode error
    }
    document.documentElement.dataset.boslaDashTheme = next;
    window.dispatchEvent(new CustomEvent('bosla-dash-theme-changed', { detail: next }));
    if (user) {
      setSavingTheme(true);
      try {
        await apiFetch('/auth/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredTheme: next }),
        });
        await refreshSession();
      } catch {
        // Keep the local choice when preferences cannot be saved.
      } finally {
        setSavingTheme(false);
      }
    }
  };

  return (
    <button
      type="button"
      data-testid="dashboard-theme-toggle"
      disabled={!user || savingTheme}
      aria-busy={savingTheme}
      onClick={toggle}
      aria-pressed={theme === 'light'}
      aria-label={theme === 'light' ? t('dash.themeAriaDark') : t('dash.themeAriaLight')}
      title={theme === 'light' ? t('dash.themeToDark') : t('dash.themeToLight')}
      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-bosla-line bg-bosla-surface px-3 text-xs font-semibold text-bosla-ink hover:border-bosla-borderActive transition-colors cursor-pointer"
    >
      {theme === 'light' ? (
        <>
          <Moon className="h-4 w-4 text-bosla-primary" aria-hidden="true" />
          <span className="hidden sm:inline">{t('dash.themeDarkLabel')}</span>
        </>
      ) : (
        <>
          <Sun className="h-4 w-4 text-bosla-warning" aria-hidden="true" />
          <span className="hidden sm:inline">{t('dash.themeLightLabel')}</span>
        </>
      )}
    </button>
  );
}

export function DashboardAccordionNav({
  portalBadge,
  storageKey,
  navItems,
  isAdminVariant,
  collapsed = false,
  onSelectItem,
}: {
  portalBadge: string;
  storageKey: string;
  navItems: DashboardNavItem[];
  isAdminVariant: boolean;
  collapsed?: boolean;
  onSelectItem?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const baseId = useId();
  const { isEn } = useI18n();
  const [query, setQuery] = useState('');
  const term = collapsed ? '' : normalizeSearch(query);
  const searchLabel = isEn ? 'Find a dashboard page' : 'ابحث في لوحة التحكم';

  // Build ordered 2-level groups preserving item order
  const groupedStructure = useMemo(() => {
    const groups: DashboardAccordionGroup[] = [];
    const ungrouped: DashboardNavItem[] = [];
    const groupIndexByLabel = new Map<string, number>();

    for (const item of navItems) {
      if (item.children && item.children.length > 0) {
        groups.push({ id: item.id, label: item.label, items: item.children });
        continue;
      }
      if (item.group) {
        const existingIdx = groupIndexByLabel.get(item.group);
        if (existingIdx !== undefined) {
          groups[existingIdx]!.items.push(item);
        } else {
          groupIndexByLabel.set(item.group, groups.length);
          groups.push({ id: `grp-${item.group}`, label: item.group, items: [item] });
        }
      } else {
        ungrouped.push(item);
      }
    }

    return { groups, ungrouped };
  }, [navItems]);

  const initialIds = JSON.stringify(groupedStructure.groups.slice(0, isAdminVariant ? 1 : 2).map(group => group.id));
  const activeIds = JSON.stringify(groupedStructure.groups.flatMap(group =>
    group.items.filter(item => item.active).map(item => [group.id, item.id]),
  ));
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const searchInput = React.useRef<HTMLInputElement>(null);

  // Restore saved open groups + auto-open active parent on mount / navigation change
  useEffect(() => {
    let saved: string[] | undefined;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) saved = parsed.filter((x) => typeof x === 'string');
      }
    } catch {
      saved = undefined;
    }

    const merged = new Set<string>(saved ?? JSON.parse(initialIds));
    for (const [parent] of JSON.parse(activeIds) as [string, string][]) merged.add(parent);
    setOpenGroups(Array.from(merged));
  }, [storageKey, initialIds, activeIds]);

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => {
      const isOpen = prev.includes(groupId);
      const next = isOpen ? prev.filter((id) => id !== groupId) : [...prev, groupId];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const renderLeafItem = (item: DashboardNavItem) => {
    const activeClass = 'bg-bosla-surfaceHover text-bosla-ink border-s-[3px] border-bosla-borderActive font-bold';
    const idleClass = 'border-s-[3px] border-transparent font-medium text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink';

    const classes = `group relative flex min-h-11 py-2 w-full items-center justify-between gap-2 ${
      'rounded-md'
    } ${collapsed ? 'px-2 justify-center' : 'px-3'} text-xs sm:text-[13px] transition-[color,background-color,border-color] duration-150 cursor-pointer ${
      item.active ? activeClass : idleClass
    }`;

    const content = (
      <>
        <span className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
          <span
            className={`inline-flex w-4 shrink-0 items-center justify-center ${
              item.active
                ? 'text-bosla-tealText'
                : 'text-bosla-muted group-hover:text-bosla-tealText'
            }`}
          >
            {item.icon}
          </span>
          {!collapsed && <span className="min-w-0 text-start leading-5 [overflow-wrap:anywhere]">{item.label}</span>}
        </span>
        {!collapsed && item.badge !== undefined && (
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
              item.active
                ? isAdminVariant
                  ? 'bg-bosla-primary/25 text-bosla-ink'
                  : 'bg-bosla-deep text-bosla-ink'
                : 'border border-bosla-line bg-bosla-deep text-bosla-muted'
            }`}
          >
            {item.badge}
          </span>
        )}
      </>
    );

    if (item.href) {
      return (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          title={collapsed ? item.label : undefined}
          onClick={() => { setQuery(''); onSelectItem?.(); }}
          className={classes}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={item.id}
        type="button"
        aria-current={item.active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        onClick={() => {
          onSelectItem?.();
          item.onClick?.();
        }}
        className={classes}
      >
        {content}
      </button>
    );
  };

  const matches = term ? [
    ...groupedStructure.ungrouped,
    ...groupedStructure.groups.flatMap(group => group.items),
  ].filter(item => {
    const text = normalizeSearch([item.group, item.label].join(' '));
    return term.split(' ').every(word => text.includes(word));
  }) : [];

  const results = matches.sort((a, b) =>
    Number(normalizeSearch(b.label).includes(term)) - Number(normalizeSearch(a.label).includes(term)));

  return (
    <nav aria-label={portalBadge} className="flex flex-col gap-0.5">
      {!collapsed && (
        <div className="relative mb-3">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-3.5 size-4 text-bosla-muted"/>
          <input ref={searchInput} type="search" value={query} aria-label={searchLabel} placeholder={searchLabel}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape' && query) {
              event.stopPropagation();
              event.preventDefault();
              setQuery('');
            }
            if (event.key === 'ArrowDown' && results.length) {
              event.preventDefault();
              event.currentTarget.closest('nav')?.querySelector<HTMLElement>('[data-search-results] > :is(a,button)')?.focus();
            }
            if (event.key === 'Enter' && results.length === 1) {
              event.preventDefault();
              event.currentTarget.closest('nav')?.querySelector<HTMLElement>('[data-search-results] > :is(a,button)')?.click();
            }
          }}
          className="min-h-11 w-full rounded-lg border border-bosla-line bg-bosla-surface ps-9 pe-11 text-sm text-bosla-ink placeholder:text-bosla-muted [&::-webkit-search-cancel-button]:hidden" />
          {query && <button type="button" aria-label={isEn ? 'Clear search' : 'مسح البحث'}
            className="absolute end-0 top-0 grid size-11 place-items-center rounded-lg text-bosla-muted hover:text-bosla-ink"
            onClick={() => { setQuery(''); searchInput.current?.focus(); }}><X aria-hidden className="size-4" /></button>}
        </div>
      )}
      {term && (results.length ? (
        <div data-search-results className="flex flex-col gap-1" onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setQuery('');
            searchInput.current?.focus();
            return;
          }
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          const links = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(':scope > :is(a,button)'));
          const next = links.indexOf(event.target as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1);
          if (next < 0) searchInput.current?.focus();
          else links[next]?.focus();
        }}>
          <p role="status" className="px-3 pb-2 text-xs text-bosla-muted">
            {results.length === 1 ? (isEn ? 'Press Enter to open' : 'اضغط Enter للفتح') : (isEn ? 'Results' : 'النتائج') + ' · ' + results.length}
          </p>
          {results.map(renderLeafItem)}
        </div>
      ) : (
        <p role="status" className="p-3 text-sm text-bosla-muted">{isEn ? 'No matching pages' : 'لا توجد صفحات مطابقة'}</p>
      ))}
      {!term && groupedStructure.ungrouped.length > 0 && (
        <div className="space-y-1">{groupedStructure.ungrouped.map(renderLeafItem)}</div>
      )}

      {!term && groupedStructure.groups.map((grp, groupIndex) => {
        const isOpen = collapsed ? false : openGroups.includes(grp.id);
        const hasActiveChild = grp.items.some((c) => Boolean(c.active));
        const panelId = `${baseId}-${groupIndex}`;

        if (collapsed) {
          return (
            <div key={grp.id} className="space-y-1 border-t border-bosla-line pt-1.5">
              {grp.items.map(renderLeafItem)}
            </div>
          );
        }

        return (
          <div key={grp.id} className="border-t border-bosla-line">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggleGroup(grp.id)}
              className={`flex min-h-12 w-full items-center justify-between gap-2 px-2 py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                hasActiveChild
                  ? 'text-bosla-ink'
                  : 'text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink'
              }`}
            >
              <span className="truncate">{grp.label}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                <m.span
                  initial={false}
                  animate={{ rotate: isOpen ? 180 : 0 }}
                  transition={reducedMotion ? { duration: 0 } : undefined}
                  aria-hidden="true"
                >
                  <ChevronDown className="h-4 w-4 text-bosla-tealText" />
                </m.span>
              </span>
            </button>

            <div
              id={panelId}
              hidden={!isOpen}
              className="pb-3 space-y-0.5"
            >
              {grp.items.map(renderLeafItem)}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
