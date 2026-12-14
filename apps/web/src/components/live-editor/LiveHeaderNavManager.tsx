'use client';

import React, { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  FolderPlus,
  Link2,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  type BoslaLocale,
  type LiveHeaderNavGroup,
  type LiveHeaderNavItem,
  buildDefaultHeaderNavigation,
  getEditorialLinkSpec,
  migrateOrNormalizeHeaderNavigation,
} from '@bosla/shared';

const COMMON_INTERNAL_DESTINATIONS = [
  { href: '/courses', labelAr: 'كل الكورسات (/courses)', labelEn: 'All Courses (/courses)' },
  {
    href: '/learning-paths',
    labelAr: 'مسارات التعلّم (/learning-paths)',
    labelEn: 'Learning Paths (/learning-paths)',
  },
  { href: '/diplomas', labelAr: 'الدبلومات (/diplomas)', labelEn: 'Diplomas (/diplomas)' },
  { href: '/about', labelAr: 'عن بوصلة (/about)', labelEn: 'About BOSLA (/about)' },
  {
    href: '/instructors',
    labelAr: 'المدربون (/instructors)',
    labelEn: 'Instructors (/instructors)',
  },
  { href: '/careers', labelAr: 'الوظائف (/careers)', labelEn: 'Careers (/careers)' },
  {
    href: '/teaching',
    labelAr: 'درّب مع بوصلة (/teaching)',
    labelEn: 'Teach with BOSLA (/teaching)',
  },
  { href: '/pricing', labelAr: 'الباقات والأسعار (/pricing)', labelEn: 'Pricing (/pricing)' },
  { href: '/contact', labelAr: 'تواصل معنا (/contact)', labelEn: 'Contact (/contact)' },
  { href: '/partner-apply', labelAr: 'طلب شراكة (/partner-apply)', labelEn: 'Partner Apply' },
  { href: '/assistant', labelAr: 'اسأل بوصلة (/assistant)', labelEn: 'Ask BOSLA (/assistant)' },
  { href: '/ask-sara', labelAr: 'اسأل سارة (/ask-sara)', labelEn: 'Ask Sara (/ask-sara)' },
];

interface LiveHeaderNavManagerProps {
  draftConfig: any;
  contentLocale: BoslaLocale;
  uiIsEn: boolean;
  updateDraft: (updater: (prev: any) => any) => void;
}

export function LiveHeaderNavManager({
  draftConfig,
  contentLocale,
  uiIsEn,
  updateDraft,
}: LiveHeaderNavManagerProps) {
  const isEnContent = contentLocale === 'en';
  const navState = useMemo(
    () =>
      migrateOrNormalizeHeaderNavigation(draftConfig?.header, {
        links: draftConfig?.links,
        careersVisible: draftConfig?.careers?.visible !== false,
      }),
    [draftConfig?.careers?.visible, draftConfig?.header, draftConfig?.links],
  );

  const defaultNav = useMemo(() => buildDefaultHeaderNavigation(), []);

  const commitNavState = (
    nextGroups: LiveHeaderNavGroup[],
    nextItems: LiveHeaderNavItem[],
    extraLinks?: Record<string, string>,
  ) => {
    const orderedGroups = nextGroups.map((g, idx) => ({ ...g, order: idx }));
    const orderedItems = nextItems.map((it, idx) => ({ ...it, order: idx }));
    updateDraft((prev) => {
      const mergedLinks = { ...(prev?.links ?? {}), ...(extraLinks ?? {}) };
      for (const item of orderedItems) {
        if (item.linkId) {
          mergedLinks[item.linkId] = isEnContent
            ? item.hrefEn || item.hrefAr
            : item.hrefAr;
        }
      }
      return {
        ...prev,
        links: mergedLinks,
        header: {
          ...(prev?.header ?? {}),
          navInitialized: true,
          navGroups: orderedGroups,
          navItems: orderedItems,
        },
      };
    });
  };

  const addGroup = () => {
    const uid = `group_${Date.now().toString(36)}`;
    const nextGroup: LiveHeaderNavGroup = {
      id: uid,
      labelAr: 'مجموعة جديدة',
      labelEn: 'New Menu Group',
      visible: true,
      order: navState.navGroups.length,
    };
    commitNavState([...navState.navGroups, nextGroup], navState.navItems);
  };

  const addLinkItem = (groupId: string | null) => {
    const uid = `nav_${Date.now().toString(36)}`;
    const nextItem: LiveHeaderNavItem = {
      id: uid,
      groupId,
      labelAr: 'رابط جديد',
      labelEn: 'New Link',
      hrefAr: '/courses',
      hrefEn: '/courses',
      visible: true,
      order: navState.navItems.length,
    };
    commitNavState(navState.navGroups, [...navState.navItems, nextItem]);
  };

  const moveGroup = (groupId: string, dir: -1 | 1) => {
    const idx = navState.navGroups.findIndex((g) => g.id === groupId);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= navState.navGroups.length) return;
    const copy = [...navState.navGroups];
    [copy[idx], copy[swap]] = [copy[swap], copy[idx]];
    commitNavState(copy, navState.navItems);
  };

  const moveItem = (itemId: string, dir: -1 | 1) => {
    const idx = navState.navItems.findIndex((it) => it.id === itemId);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= navState.navItems.length) return;
    const copy = [...navState.navItems];
    [copy[idx], copy[swap]] = [copy[swap], copy[idx]];
    commitNavState(navState.navGroups, copy);
  };

  const updateGroup = (groupId: string, patch: Partial<LiveHeaderNavGroup>) => {
    commitNavState(
      navState.navGroups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
      navState.navItems,
    );
  };

  const updateItem = (itemId: string, patch: Partial<LiveHeaderNavItem>) => {
    commitNavState(
      navState.navGroups,
      navState.navItems.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    );
  };

  const restoreDefaultItem = (item: LiveHeaderNavItem) => {
    const defMatch = defaultNav.navItems.find((d) => d.id === item.id);
    const spec = item.linkId ? getEditorialLinkSpec(item.linkId) : undefined;
    const fallbackHrefAr = defMatch?.hrefAr ?? spec?.defaultHrefAr ?? '/courses';
    const fallbackHrefEn = defMatch?.hrefEn ?? spec?.defaultHrefEn ?? fallbackHrefAr;
    updateItem(item.id, {
      ...(isEnContent
        ? {
            labelEn: defMatch?.labelEn ?? item.labelEn,
            hrefEn: fallbackHrefEn,
          }
        : {
            labelAr: defMatch?.labelAr ?? item.labelAr,
            hrefAr: fallbackHrefAr,
          }),
    });
  };

  const hiddenGroups = navState.navGroups.filter((g) => g.visible === false);
  const hiddenItems = navState.navItems.filter((it) => it.visible === false);

  const inputCls =
    'w-full min-h-[34px] rounded-lg border border-white/15 bg-[#080F3A] px-2.5 py-1 text-[11px] font-semibold text-white focus:border-[#D8CEFF] focus:outline-none';
  const selectCls =
    'w-full min-h-[34px] rounded-lg border border-white/15 bg-[#080F3A] px-2 py-1 text-[11px] font-semibold text-[#EDEDFD] focus:border-[#D8CEFF] focus:outline-none';

  const renderItemCard = (item: LiveHeaderNavItem) => {
    const activeLabel = isEnContent ? item.labelEn : item.labelAr;
    const activeHref = isEnContent ? item.hrefEn || item.hrefAr : item.hrefAr;
    const parentGroupHidden =
      item.groupId && navState.navGroups.find((g) => g.id === item.groupId)?.visible === false;

    return (
      <div
        key={item.id}
        data-testid={`header-nav-editor-item-${item.id}`}
        className={`rounded-xl border p-2.5 space-y-2 ${
          item.visible === false || parentGroupHidden
            ? 'border-white/10 bg-[#080F3A]/50 opacity-75'
            : 'border-white/15 bg-[#0C1444]'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#D8CEFF] truncate">
            <Link2 className="h-3 w-3 shrink-0" />
            <span className="truncate">{activeLabel}</span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => moveItem(item.id, -1)}
              title={uiIsEn ? 'Move Up' : 'لأعلى'}
              className="rounded p-1 text-[#C2C9EC] hover:bg-white/10"
            >
              <ArrowUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => moveItem(item.id, 1)}
              title={uiIsEn ? 'Move Down' : 'لأسفل'}
              className="rounded p-1 text-[#C2C9EC] hover:bg-white/10"
            >
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              data-testid={`header-nav-toggle-item-${item.id}`}
              onClick={() => updateItem(item.id, { visible: item.visible === false })}
              title={item.visible === false ? (uiIsEn ? 'Show' : 'إظهار') : uiIsEn ? 'Hide' : 'إخفاء'}
              className={`rounded p-1 ${
                item.visible === false
                  ? 'bg-[#F5B94A]/20 text-[#F5B94A]'
                  : 'text-[#77E2B5] hover:bg-white/10'
              }`}
            >
              {item.visible === false ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="grid gap-1.5 sm:grid-cols-2">
          <div>
            <label className="block text-[10px] text-[#C2C9EC] mb-0.5">
              {uiIsEn ? 'Visible Label' : 'النص الظاهر'} ({contentLocale.toUpperCase()})
            </label>
            <input
              type="text"
              dir={isEnContent ? 'ltr' : 'rtl'}
              data-testid={`header-nav-label-${item.id}`}
              value={activeLabel}
              onChange={(e) =>
                updateItem(
                  item.id,
                  isEnContent ? { labelEn: e.target.value } : { labelAr: e.target.value },
                )
              }
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-[10px] text-[#C2C9EC] mb-0.5">
              {uiIsEn ? 'Group Assignment' : 'المجموعة'}
            </label>
            <select
              data-testid={`header-nav-group-select-${item.id}`}
              value={item.groupId ?? '__standalone__'}
              onChange={(e) =>
                updateItem(item.id, {
                  groupId: e.target.value === '__standalone__' ? null : e.target.value,
                })
              }
              className={selectCls}
            >
              <option value="__standalone__">
                {uiIsEn ? 'Direct Top-Level Link' : 'رابط مباشر خارج المجموعات'}
              </option>
              {navState.navGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {isEnContent ? g.labelEn : g.labelAr}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] text-[#C2C9EC]">
              {uiIsEn ? 'Destination URL / Path' : 'وجهة الرابط'}
            </label>
            <div className="flex items-center gap-1.5">
              {activeHref && (
                <a
                  href={activeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9CA7D6] hover:text-white"
                >
                  <span>{uiIsEn ? 'Open' : 'معاينة'}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
              <button
                type="button"
                data-testid={`header-nav-restore-${item.id}`}
                onClick={() => restoreDefaultItem(item)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#D8CEFF] hover:text-white"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>{uiIsEn ? 'Default' : 'افتراضي'}</span>
              </button>
            </div>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2">
            <input
              type="text"
              dir="ltr"
              data-testid={`header-nav-href-${item.id}`}
              value={activeHref}
              onChange={(e) =>
                updateItem(
                  item.id,
                  isEnContent ? { hrefEn: e.target.value } : { hrefAr: e.target.value },
                )
              }
              className={inputCls}
            />
            <select
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                updateItem(
                  item.id,
                  isEnContent ? { hrefEn: e.target.value } : { hrefAr: e.target.value },
                );
              }}
              className={selectCls}
            >
              <option value="">{uiIsEn ? 'Pick BOSLA page...' : 'اختر صفحة من بوصلة...'}</option>
              {COMMON_INTERNAL_DESTINATIONS.map((dest) => (
                <option key={dest.href} value={dest.href}>
                  {uiIsEn ? dest.labelEn : dest.labelAr}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="header-nav-structure-editor"
      className="border-t border-white/12 pt-3 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-white">
            {uiIsEn ? 'Dropdown Groups & Nav Tree' : 'مجموعات القائمة المنسدلة والروابط'}
          </p>
          <p className="text-[10px] text-[#C2C9EC]">
            {uiIsEn
              ? 'Reorder, move links between groups, hide items, or add new menus. Shared across all public pages.'
              : 'نظّم المجموعات، انقل الروابط بينها، أخفِ غير المطلوب — يُطبّق على كل صفحات الموقع.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="header-nav-add-group-btn"
            onClick={addGroup}
            className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#3002A5]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>{uiIsEn ? 'Add Group' : 'مجموعة جديدة'}</span>
          </button>
          <button
            type="button"
            data-testid="header-nav-add-link-btn"
            onClick={() => addLinkItem(null)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#142660] px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{uiIsEn ? 'Direct Link' : 'رابط مباشر'}</span>
          </button>
          <button
            type="button"
            data-testid="header-nav-reset-all-btn"
            onClick={() => {
              const def = buildDefaultHeaderNavigation();
              commitNavState(def.navGroups, def.navItems);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1.5 text-[10px] font-bold text-[#F5B94A] hover:bg-white/10"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{uiIsEn ? 'Reset Defaults' : 'استعادة الافتراضي'}</span>
          </button>
        </div>
      </div>

      {/* Groups List */}
      <div className="space-y-3">
        {navState.navGroups.map((group) => {
          const itemsInGroup = navState.navItems.filter((it) => it.groupId === group.id);
          const allHiddenInside =
            itemsInGroup.length === 0 || itemsInGroup.every((it) => it.visible === false);
          return (
            <div
              key={group.id}
              data-testid={`header-nav-editor-group-${group.id}`}
              className="rounded-xl border border-[#8CA2FF]/25 bg-[#142660]/85 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <label className="block text-[10px] font-bold text-[#D8CEFF] mb-0.5">
                    {uiIsEn ? 'Group Name' : 'اسم المجموعة'} ({contentLocale.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    dir={isEnContent ? 'ltr' : 'rtl'}
                    data-testid={`header-nav-group-label-${group.id}`}
                    value={isEnContent ? group.labelEn : group.labelAr}
                    onChange={(e) =>
                      updateGroup(
                        group.id,
                        isEnContent ? { labelEn: e.target.value } : { labelAr: e.target.value },
                      )
                    }
                    className={inputCls}
                  />
                </div>
                <div className="flex items-center gap-1 pt-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveGroup(group.id, -1)}
                    className="rounded p-1.5 text-[#C2C9EC] hover:bg-white/10"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveGroup(group.id, 1)}
                    className="rounded p-1.5 text-[#C2C9EC] hover:bg-white/10"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid={`header-nav-toggle-group-${group.id}`}
                    onClick={() => updateGroup(group.id, { visible: group.visible === false })}
                    className={`rounded p-1.5 ${
                      group.visible === false
                        ? 'bg-[#F5B94A]/20 text-[#F5B94A]'
                        : 'text-[#77E2B5] hover:bg-white/10'
                    }`}
                  >
                    {group.visible === false ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {(group.visible === false || allHiddenInside) && (
                <p className="text-[10px] font-bold text-[#F5B94A]">
                  {uiIsEn
                    ? 'Hidden from visitors because the group or all links inside it are hidden.'
                    : 'هذه المجموعة مخفية عن الزوار لعدم وجود روابط ظاهرة بداخلها.'}
                </p>
              )}

              <div className="space-y-2">{itemsInGroup.map((it) => renderItemCard(it))}</div>

              <button
                type="button"
                onClick={() => addLinkItem(group.id)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-white/20 py-1.5 text-[10px] font-bold text-[#D8CEFF] hover:bg-white/10"
              >
                <Plus className="h-3 w-3" />
                <span>{uiIsEn ? 'Add Link Inside Group' : 'إضافة رابط داخل هذه المجموعة'}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Standalone Direct Links */}
      <div className="space-y-2">
        <p className="text-[11px] font-extrabold text-[#D8CEFF]">
          {uiIsEn ? 'Direct Top-Level Links' : 'روابط مباشرة في الهيدر'}
        </p>
        {navState.navItems
          .filter((it) => it.groupId === null)
          .map((it) => renderItemCard(it))}
      </div>

      {/* Hidden Items Tray for Easy Re-activation */}
      {(hiddenGroups.length > 0 || hiddenItems.length > 0) && (
        <div
          data-testid="header-nav-hidden-tray"
          className="rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/10 p-2.5 space-y-2"
        >
          <p className="text-[11px] font-extrabold text-[#F5B94A]">
            {uiIsEn ? 'Hidden Items (Re-enable anytime)' : 'العناصر والمجموعات المخفية (لإعادة التفعيل)'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {hiddenGroups.map((g) => (
              <button
                key={g.id}
                type="button"
                data-testid={`header-nav-unhide-group-${g.id}`}
                onClick={() => updateGroup(g.id, { visible: true })}
                className="inline-flex items-center gap-1 rounded-lg border border-[#F5B94A]/40 bg-[#080F3A] px-2.5 py-1 text-[10px] font-bold text-[#EDEDFD] hover:bg-[#5E22DC]"
              >
                <Eye className="h-3 w-3 text-[#77E2B5]" />
                <span>
                  {uiIsEn ? 'Show Group: ' : 'إظهار مجموعة: '}
                  {isEnContent ? g.labelEn : g.labelAr}
                </span>
              </button>
            ))}
            {hiddenItems.map((it) => (
              <button
                key={it.id}
                type="button"
                data-testid={`header-nav-unhide-item-${it.id}`}
                onClick={() => updateItem(it.id, { visible: true })}
                className="inline-flex items-center gap-1 rounded-lg border border-[#F5B94A]/40 bg-[#080F3A] px-2.5 py-1 text-[10px] font-bold text-[#EDEDFD] hover:bg-[#5E22DC]"
              >
                <Eye className="h-3 w-3 text-[#77E2B5]" />
                <span>{isEnContent ? it.labelEn : it.labelAr}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
