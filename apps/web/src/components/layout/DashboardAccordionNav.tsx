'use client';

import { normalizeSearch } from '@/lib/learning-navigation';
import { m, useReducedMotion } from 'motion/react';
import React, { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Moon, Sun } from 'lucide-react';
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

  const toggle = async () => {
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
      try {
        await apiFetch('/auth/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredTheme: next }),
        });
        await refreshSession();
      } catch {
        // Keep local toggle responsive even if session refresh stalls
      }
    }
  };

  return (
    <button
      type="button"
      data-testid="dashboard-theme-toggle"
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

  const activeGroupIds = useMemo(
    () =>
      groupedStructure.groups
        .filter((g) => g.items.some((child) => Boolean(child.active)))
        .map((g) => g.id),
    [groupedStructure],
  );

  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);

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

    const merged = new Set<string>(
      saved ?? groupedStructure.groups.slice(0, isAdminVariant ? 1 : 2).map((g) => g.id),
    );
    for (const actId of activeGroupIds) {
      merged.add(actId);
    }

    setOpenGroups(Array.from(merged));
    setHydrated(true);
  }, [storageKey, groupedStructure.groups, activeGroupIds, isAdminVariant]);

  // Keep active parent group expanded whenever route/history transitions
  useEffect(() => {
    if (!hydrated || activeGroupIds.length === 0) return;
    setOpenGroups((prev) => {
      const missing = activeGroupIds.filter((id) => !prev.includes(id));
      if (missing.length === 0) return prev;
      const next = [...prev, ...missing];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [hydrated, activeGroupIds, storageKey]);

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
    const activeClass = isAdminVariant
      ? 'bg-bosla-primary/20 text-bosla-ink border-s-[3px] border-bosla-primary font-semibold'
      : 'bg-bosla-primary text-bosla-ctaInk font-semibold shadow-sm';

    const idleClass = isAdminVariant
      ? 'border-s-[3px] border-transparent font-medium text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink'
      : 'font-medium text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink';

    const classes = `group relative flex min-h-11 py-2 w-full items-center justify-between gap-2 ${
      isAdminVariant ? 'rounded-e-xl' : 'rounded-xl'
    } ${collapsed ? 'px-2 justify-center' : 'px-3'} text-xs sm:text-[13px] transition-[color,background-color,border-color] duration-150 cursor-pointer ${
      item.active ? activeClass : idleClass
    }`;

    const content = (
      <>
        <span className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
          <span
            className={`inline-flex w-4 shrink-0 items-center justify-center ${
              item.active
                ? isAdminVariant
                  ? 'text-bosla-tealText'
                  : 'text-bosla-ctaInk'
                : 'text-bosla-muted group-hover:text-bosla-tealText'
            }`}
          >
            {item.icon}
          </span>
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && item.badge !== undefined && (
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
              item.active
                ? isAdminVariant
                  ? 'bg-bosla-primary/25 text-bosla-ink'
                  : 'bg-black/15 text-bosla-ctaInk'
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
          onClick={() => onSelectItem?.()}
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

  const results = term ? [
    ...groupedStructure.ungrouped,
    ...groupedStructure.groups.flatMap(group => group.items),
  ].filter(item => {
    const text = normalizeSearch([item.group, item.label].join(' '));
    return term.split(' ').every(word => text.includes(word));
  }) : [];

  return (
    <nav aria-label={portalBadge} className="flex flex-col gap-1.5">
      {!collapsed && (
        <input type="search" value={query} aria-label={searchLabel} placeholder={searchLabel}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }}
          className="mb-2 min-h-11 w-full rounded-lg border border-bosla-line bg-bosla-surface px-3 text-sm text-bosla-ink placeholder:text-bosla-muted" />
      )}
      {term && (results.length ? results.map(renderLeafItem) : (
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
          <div key={grp.id} className="rounded-xl border border-bosla-line bg-bosla-deep/65 overflow-hidden">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggleGroup(grp.id)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                hasActiveChild
                  ? 'text-bosla-ink bg-bosla-primary/15'
                  : 'text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink'
              }`}
            >
              <span className="truncate">{grp.label}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                {!isAdminVariant && <span className="rounded bg-bosla-surface px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-bosla-tealText">{grp.items.length}</span>}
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
              className="px-1.5 pb-1.5 pt-0.5 space-y-0.5"
            >
              {grp.items.map(renderLeafItem)}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
