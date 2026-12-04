'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  applyEditorialLinkDestination,
  buildCanonicalSectionsFromLayout,
  createNewSectionInstance,
  isSingletonSectionType,
  LIVE_CUSTOM_SECTION_TYPES,
  LIVE_EDITOR_TEXT_LIMITS,
  LIVE_SECTION_TEMPLATE_REGISTRY,
  resolveEditorialLinkState,
  restoreEditorialLinkDefault,
  seedCustomSectionLinkOrigins,
  type BoslaLocale,
  type LiveSectionInstance,
  type LiveSectionType,
} from '@bosla/shared';
import { LinkDestinationEditor } from './LinkDestinationEditor';

export interface EditorControlTheme {
  fieldCls: string;
  selectCls: string;
  cardCls: string;
  labelCls: string;
  mutedCls: string;
}

export const FLOATING_EDITOR_THEME: EditorControlTheme = {
  fieldCls:
    'w-full min-h-[38px] rounded-xl border border-white/15 bg-[#080F3A] px-3 py-2 text-xs text-[#EDEDFD] placeholder:text-[#9CA7D6] focus:border-[#D8CEFF] focus:outline-none',
  selectCls:
    'w-full min-h-[38px] rounded-xl border border-white/15 bg-[#080F3A] px-3 py-2 text-xs font-semibold text-[#EDEDFD] focus:border-[#D8CEFF] focus:outline-none',
  cardCls: 'rounded-xl border border-white/15 bg-[#142660] p-3',
  labelCls: 'text-[11px] font-bold text-[#C2C9EC]',
  mutedCls: 'text-[10px] text-[#9CA7D6]',
};

export const ADMIN_PANEL_THEME: EditorControlTheme = {
  fieldCls:
    'w-full min-h-[40px] rounded-xl border border-[var(--bosla-color-border-strong)] bg-[var(--bosla-color-surface)] px-3 py-2 text-xs text-[var(--bosla-color-white)] placeholder:text-[var(--bosla-color-ink-soft)] focus:border-[var(--bosla-color-purple-royal)] focus:outline-none',
  selectCls:
    'w-full min-h-[40px] rounded-xl border border-[var(--bosla-color-border-strong)] bg-[var(--bosla-color-surface)] px-3 py-2 text-xs font-semibold text-[var(--bosla-color-white)] focus:border-[var(--bosla-color-purple-royal)] focus:outline-none',
  cardCls:
    'rounded-xl border border-[var(--bosla-color-border-subtle)] bg-[var(--bosla-color-surface-elevated)] p-3',
  labelCls: 'text-[11px] font-bold text-[var(--bosla-color-ink)]',
  mutedCls: 'text-[10px] text-[var(--bosla-color-ink-muted)]',
};

export function BilingualTextField({
  labelAr,
  labelEn,
  valueAr,
  valueEn,
  contentLocale,
  onChange,
  maxLength,
  multiline = false,
  rows = 3,
  placeholderAr,
  placeholderEn,
  dataTestId,
  theme = FLOATING_EDITOR_THEME,
  uiIsEn = false,
}: {
  labelAr: string;
  labelEn?: string;
  valueAr?: string | null;
  valueEn?: string | null;
  contentLocale: BoslaLocale;
  onChange: (nextValue: string, targetLocale: BoslaLocale) => void;
  maxLength?: number;
  multiline?: boolean;
  rows?: number;
  placeholderAr?: string;
  placeholderEn?: string;
  dataTestId?: string;
  theme?: EditorControlTheme;
  uiIsEn?: boolean;
}) {
  const isEditingEn = contentLocale === 'en';
  const activeValue = isEditingEn ? valueEn ?? '' : valueAr ?? '';
  const missingEn = !(valueEn ?? '').trim();
  const limitNear = Boolean(maxLength && activeValue.length >= maxLength * 0.9);
  const label = uiIsEn && labelEn ? labelEn : labelAr;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <label className={`${theme.labelCls} flex items-center gap-1.5`}>
          <span>{label}</span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
              isEditingEn
                ? 'bg-[#5E22DC] text-white'
                : 'bg-[#5E22DC]/20 text-[#D8CEFF] border border-[#5E22DC]/40'
            }`}
          >
            {isEditingEn ? 'EN' : 'AR'}
          </span>
        </label>

        <div className="flex items-center gap-1.5">
          {missingEn && !isEditingEn && (
            <span
              data-testid={dataTestId ? `${dataTestId}-missing-en` : undefined}
              className="rounded bg-[#F5B94A]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#F5B94A]"
            >
              {uiIsEn ? 'Missing EN' : 'بحاجة لـ EN'}
            </span>
          )}
          {maxLength && (
            <span
              className={`text-[10px] tabular-nums ${
                limitNear ? 'font-bold text-[#F5B94A]' : theme.mutedCls
              }`}
            >
              {activeValue.length}/{maxLength}
            </span>
          )}
        </div>
      </div>

      {isEditingEn && valueAr?.trim() ? (
        <p className="truncate rounded-lg bg-black/15 px-2 py-1 text-[10px] text-[#9CA7D6]">
          <span className="font-bold">AR:</span> {valueAr}
        </p>
      ) : null}

      {multiline ? (
        <textarea
          rows={rows}
          dir={isEditingEn ? 'ltr' : 'rtl'}
          data-testid={dataTestId}
          maxLength={maxLength}
          className={theme.fieldCls}
          placeholder={isEditingEn ? placeholderEn ?? labelEn ?? labelAr : placeholderAr ?? labelAr}
          value={activeValue}
          onChange={(e) => onChange(e.target.value, contentLocale)}
        />
      ) : (
        <input
          dir={isEditingEn ? 'ltr' : 'rtl'}
          data-testid={dataTestId}
          maxLength={maxLength}
          className={theme.fieldCls}
          placeholder={isEditingEn ? placeholderEn ?? labelEn ?? labelAr : placeholderAr ?? labelAr}
          value={activeValue}
          onChange={(e) => onChange(e.target.value, contentLocale)}
        />
      )}
    </div>
  );
}

export function getLocalizedSectionTitle(sec: LiveSectionInstance, locale: BoslaLocale): string {
  const tmpl = LIVE_SECTION_TEMPLATE_REGISTRY[sec.type];
  const customTitle =
    locale === 'en'
      ? (sec.data?.titleEn as string | undefined) || (sec.data?.titleAr as string | undefined)
      : (sec.data?.titleAr as string | undefined);
  if (customTitle && customTitle.trim()) {
    return `${tmpl ? (locale === 'en' ? tmpl.labelEn : tmpl.labelAr) : sec.type}: ${customTitle.trim()}`;
  }
  return tmpl ? (locale === 'en' ? tmpl.labelEn : tmpl.labelAr) : sec.id;
}

export function ModularSectionsManager({
  draftConfig,
  publishedConfig,
  sectionDataCounts,
  updateDraft,
  selectedSectionId,
  showHiddenInEditor = false,
  onToggleShowHiddenInEditor,
  onSelectSection,
  uiIsEn = false,
  theme = FLOATING_EDITOR_THEME,
  testIdPrefix = 'onsite',
}: {
  draftConfig: any;
  publishedConfig?: any;
  sectionDataCounts?: Record<string, number>;
  updateDraft: (updater: (prev: any) => any) => void;
  selectedSectionId?: string | null;
  showHiddenInEditor?: boolean;
  onToggleShowHiddenInEditor?: (next: boolean) => void;
  onSelectSection?: (sectionId: string, secType: LiveSectionType) => void;
  uiIsEn?: boolean;
  theme?: EditorControlTheme;
  testIdPrefix?: string;
}) {
  const [addDrawerOpen, setAddDrawerOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const canonicalSections = buildCanonicalSectionsFromLayout(draftConfig);
  const publishedVisMap = new Map<string, boolean>(
    publishedConfig
      ? buildCanonicalSectionsFromLayout(publishedConfig).map((s) => [s.id, s.visible !== false])
      : [],
  );
  const locale: BoslaLocale = uiIsEn ? 'en' : 'ar';

  const commitSections = (
    nextSections: LiveSectionInstance[],
    extraMutate?: (prev: any) => Record<string, unknown>,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      sections: nextSections,
      sectionOrder: nextSections.map((s) => s.id),
      ...(extraMutate ? extraMutate(prev) : {}),
    }));
  };

  const canMoveTo = (sections: LiveSectionInstance[], fromIdx: number, toIdx: number): boolean => {
    if (toIdx < 0 || toIdx >= sections.length || fromIdx === toIdx) return false;
    const moving = sections[fromIdx];
    const target = sections[toIdx];
    if (!moving || !target) return false;
    // Locked sections (e.g. hero) remain fixed at index 0
    if (moving.lockedOrder || moving.type === 'hero') return false;
    if (toIdx === 0 && (sections[0]?.lockedOrder || sections[0]?.type === 'hero')) return false;
    return true;
  };

  const moveByStep = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (!canMoveTo(canonicalSections, idx, targetIdx)) return;
    const next = [...canonicalSections];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    commitSections(next);
  };

  const handleDropOnRow = (targetIdx: number) => {
    if (!draggedId) return;
    const fromIdx = canonicalSections.findIndex((s) => s.id === draggedId);
    setDraggedId(null);
    if (fromIdx < 0 || !canMoveTo(canonicalSections, fromIdx, targetIdx)) return;
    const next = [...canonicalSections];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(targetIdx, 0, moved);
    commitSections(next);
  };

  const toggleVisibility = (sec: LiveSectionInstance) => {
    const spec = LIVE_SECTION_TEMPLATE_REGISTRY[sec.type];
    if (spec && !spec.canHide) return;
    const nextVisible = sec.visible === false;
    const nextSections = canonicalSections.map((item) =>
      item.id === sec.id ? { ...item, visible: nextVisible } : item,
    );
    commitSections(nextSections, (prev) => {
      if (sec.id === sec.type && prev?.[sec.type] && typeof prev[sec.type] === 'object') {
        return {
          [sec.type]: {
            ...prev[sec.type],
            visible: nextVisible,
          },
        };
      }
      return {};
    });
  };

  const handleAddTemplate = (type: LiveSectionType) => {
    const newInst = createNewSectionInstance(type, canonicalSections);
    if (!newInst) return;

    // Insert right before `contact` (or `faq` if near bottom) so footer flow stays coherent
    const contactIdx = canonicalSections.findIndex((s) => s.type === 'contact');
    const next = [...canonicalSections];
    if (contactIdx > 0) {
      next.splice(contactIdx, 0, newInst);
    } else {
      next.push(newInst);
    }

    commitSections(next, (prev) => {
      const deleted = Array.isArray(prev?.deletedSectionIds)
        ? prev.deletedSectionIds.filter((id: string) => id !== newInst.id)
        : [];
      const existingIds = new Set<string>(canonicalSections.map((s) => s.id));
      const seeded = seedCustomSectionLinkOrigins(
        {
          ...(prev || {}),
          sections: next,
        },
        existingIds,
      );
      return {
        deletedSectionIds: deleted,
        linkOrigins: seeded.linkOrigins,
      };
    });
    setAddDrawerOpen(false);
    onSelectSection?.(newInst.id, newInst.type);
  };

  const handleDeleteSection = (sec: LiveSectionInstance) => {
    if (sec.singleton || sec.lockedOrder || sec.type === 'hero') return;
    const next = canonicalSections.filter((s) => s.id !== sec.id);
    commitSections(next, (prev) => {
      const prevDeleted: string[] = Array.isArray(prev?.deletedSectionIds)
        ? prev.deletedSectionIds
        : [];
      return {
        deletedSectionIds: prevDeleted.includes(sec.id)
          ? prevDeleted
          : [...prevDeleted, sec.id],
      };
    });
  };

  const templateEntries = Object.values(LIVE_SECTION_TEMPLATE_REGISTRY);
  const customTemplates = templateEntries.filter((tmpl) => tmpl.canDeleteAdded);
  const builtInTemplates = templateEntries.filter((tmpl) => !tmpl.canDeleteAdded);

  return (
    <div className="space-y-3" data-testid={`${testIdPrefix}-modular-sections`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={theme.mutedCls}>
          {uiIsEn
            ? 'Drag, reorder, add modular blocks, or hide sections without losing their content.'
            : 'اسحب أو أعد ترتيب الأقسام، أو أضف قسماً جديداً، أو أخفه دون فقدان بياناته.'}
        </p>
        <button
          type="button"
          data-testid={`${testIdPrefix}-add-section-btn`}
          onClick={() => setAddDrawerOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#3002A5] cursor-pointer shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{uiIsEn ? 'Add Section' : 'إضافة قسم'}</span>
        </button>
      </div>

      {onToggleShowHiddenInEditor && (
        <label
          className={`${theme.cardCls} flex items-center justify-between gap-2 text-[11px] font-bold cursor-pointer`}
        >
          <span>
            {uiIsEn ? 'Preview hidden sections while editing' : 'معاينة الأقسام المخفية داخل المحرر'}
          </span>
          <input
            type="checkbox"
            data-testid={`${testIdPrefix}-preview-hidden-checkbox`}
            checked={showHiddenInEditor}
            onChange={(e) => onToggleShowHiddenInEditor(e.target.checked)}
            className="h-4 w-4 accent-[#5E22DC]"
          />
        </label>
      )}

      {addDrawerOpen && (
        <div
          data-testid={`${testIdPrefix}-add-section-drawer`}
          className="rounded-xl border border-[#D8CEFF]/35 bg-[#0C1444] p-3 space-y-2.5 text-[#EDEDFD]"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              {uiIsEn ? 'Modular Section Templates' : 'قوالب الأقسام المضافة الجاهزة'}
            </span>
            <button
              type="button"
              onClick={() => setAddDrawerOpen(false)}
              className="text-[10px] font-bold text-[#9CA7D6] hover:text-white cursor-pointer"
            >
              {uiIsEn ? 'Close' : 'إغلاق'}
            </button>
          </div>

          <div className="grid gap-1.5">
            {customTemplates.map((tmpl) => (
              <button
                key={tmpl.type}
                type="button"
                data-testid={`${testIdPrefix}-template-${tmpl.type}`}
                onClick={() => handleAddTemplate(tmpl.type)}
                className="flex flex-col items-start gap-0.5 rounded-lg border border-white/15 bg-[#142660] px-2.5 py-2 text-start hover:border-[#D8CEFF]/60 hover:bg-[#5E22DC]/25 transition-colors cursor-pointer"
              >
                <span className="text-[11px] font-extrabold text-white">
                  + {uiIsEn ? tmpl.labelEn : tmpl.labelAr}
                </span>
                <span className="text-[10px] text-[#C2C9EC]">
                  {uiIsEn ? tmpl.descriptionEn : tmpl.descriptionAr}
                </span>
              </button>
            ))}
          </div>

          <div className="border-t border-white/10 pt-2 space-y-1.5">
            <span className="text-[10px] font-bold text-[#9CA7D6]">
              {uiIsEn ? 'Core & Built-In Sections' : 'أقسام المنصة الأساسية'}
            </span>
            <div className="grid gap-1 sm:grid-cols-2">
              {builtInTemplates.map((tmpl) => {
                const exists = canonicalSections.some((s) => s.type === tmpl.type);
                const singletonBlocked = tmpl.singleton && exists;
                return (
                  <button
                    key={tmpl.type}
                    type="button"
                    data-testid={`${testIdPrefix}-template-${tmpl.type}`}
                    disabled={singletonBlocked}
                    onClick={() => handleAddTemplate(tmpl.type)}
                    className="flex items-center justify-between gap-1 rounded-lg border border-white/12 bg-[#080F3A] px-2 py-1.5 text-start text-[10px] font-bold text-[#C2C9EC] hover:border-[#D8CEFF]/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <span className="truncate">{uiIsEn ? tmpl.labelEn : tmpl.labelAr}</span>
                    {singletonBlocked && <Lock className="h-3 w-3 shrink-0 text-[#F5B94A]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        {canonicalSections.map((sec, idx) => {
          const isLocked = Boolean(sec.lockedOrder || sec.type === 'hero');
          const tmpl = LIVE_SECTION_TEMPLATE_REGISTRY[sec.type];
          const canHideSection = tmpl ? tmpl.canHide : true;
          const isVis = canHideSection ? sec.visible !== false : true;
          const hasPubState = publishedVisMap.has(sec.id);
          const pubVis = hasPubState ? publishedVisMap.get(sec.id) : isVis;
          const hasDraftVisDiff = hasPubState && pubVis !== isVis;
          const dbCountKey = sec.type === 'faq' ? 'faq' : sec.type;
          const dbCount =
            sectionDataCounts && typeof sectionDataCounts[dbCountKey] === 'number'
              ? sectionDataCounts[dbCountKey]
              : null;
          const isEnabledEmpty = isVis && dbCount === 0;
          const isSelected = selectedSectionId === sec.id;
          const isCustom =
            Boolean(tmpl?.canDeleteAdded) ||
            (LIVE_CUSTOM_SECTION_TYPES as readonly string[]).includes(sec.type) ||
            (sec.id !== sec.type && !isSingletonSectionType(sec.type));

          return (
            <div
              key={sec.id}
              draggable={!isLocked}
              onDragStart={() => !isLocked && setDraggedId(sec.id)}
              onDragOver={(e) => {
                if (!isLocked) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnRow(idx);
              }}
              data-testid={`${testIdPrefix}-section-row-${sec.id}`}
              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                isSelected
                  ? 'border-[#D8CEFF] bg-[#5E22DC]/20'
                  : 'border-white/15 bg-[#142660]'
              }`}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isLocked ? (
                    <span
                      title={
                        uiIsEn
                          ? tmpl?.lockedReasonEn || 'Singleton locked hero section (scroll door)'
                          : tmpl?.lockedReasonAr || 'عنصر فريد ومغلق الترتيب (البوابة المتحركة)'
                      }
                      className="p-1 text-[#F5B94A] shrink-0"
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <span
                      title={uiIsEn ? 'Drag to reorder' : 'اسحب لإعادة الترتيب'}
                      className="p-1 text-[#9CA7D6] cursor-grab shrink-0"
                    >
                      <GripVertical className="h-3.5 w-3.5" />
                    </span>
                  )}

                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-sec-${sec.id}`}
                    onClick={() => onSelectSection?.(sec.id, sec.type)}
                    className={`truncate text-start font-bold hover:underline cursor-pointer ${
                      isVis ? 'text-white' : 'text-white/45 line-through'
                    }`}
                  >
                    {getLocalizedSectionTitle(sec, locale)}
                  </button>
                </div>

                {(hasDraftVisDiff || isEnabledEmpty || !canHideSection) && (
                  <div className="flex flex-wrap items-center gap-1 ps-6">
                    {hasDraftVisDiff && (
                      <span className="rounded bg-[#F5B94A]/20 px-1.5 py-0.5 text-[9px] font-extrabold text-[#F5B94A]">
                        {uiIsEn ? 'Unpublished visibility' : 'تغيير غير منشور'}
                      </span>
                    )}
                    {isEnabledEmpty && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                        {uiIsEn ? 'Enabled — no DB items' : 'مفعّل — بدون بيانات'}
                      </span>
                    )}
                    {!canHideSection && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-[#C2C9EC]">
                        {uiIsEn ? 'Locked visible' : 'إلزامي'}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-move-up-${sec.id}`}
                  aria-label={uiIsEn ? 'Move Up' : 'تحريك للأعلى'}
                  disabled={!canMoveTo(canonicalSections, idx, idx - 1)}
                  onClick={() => moveByStep(idx, -1)}
                  className="rounded-lg p-1 text-[#C2C9EC] hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-move-down-${sec.id}`}
                  aria-label={uiIsEn ? 'Move Down' : 'تحريك للأسفل'}
                  disabled={!canMoveTo(canonicalSections, idx, idx + 1)}
                  onClick={() => moveByStep(idx, 1)}
                  className="rounded-lg p-1 text-[#C2C9EC] hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                {!canHideSection ? (
                  <span
                    data-testid={`${testIdPrefix}-locked-vis-${sec.id}`}
                    title={
                      uiIsEn
                        ? tmpl?.lockedReasonEn || 'Required section cannot be hidden'
                        : tmpl?.lockedReasonAr || 'قسم إلزامي لا يمكن إخفاؤه'
                    }
                    className="inline-flex items-center rounded-lg border border-white/15 bg-white/5 px-1.5 py-1 text-[#F5B94A]/90 cursor-not-allowed"
                  >
                    <Lock className="h-3 w-3" />
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-toggle-vis-${sec.id}`}
                    aria-label={
                      isVis
                        ? uiIsEn
                          ? 'Hide section'
                          : 'إخفاء القسم'
                        : uiIsEn
                          ? 'Show section'
                          : 'إظهار القسم'
                    }
                    onClick={() => toggleVisibility(sec)}
                    className={`rounded-lg p-1 cursor-pointer ${
                      isVis ? 'text-[#77E2B5] hover:bg-white/10' : 'text-[#FF9CAA] hover:bg-white/10'
                    }`}
                  >
                    {isVis ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  </button>
                )}
                {isCustom && !isLocked && (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-delete-sec-${sec.id}`}
                    aria-label={uiIsEn ? 'Delete custom section' : 'حذف القسم المخصص'}
                    onClick={() => handleDeleteSection(sec)}
                    className="rounded-lg p-1 text-[#FF9CAA] hover:bg-[#FF9CAA]/15 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CustomSectionInspector({
  draftConfig,
  dynamicLinkDefaults,
  sectionId,
  contentLocale,
  updateDraft,
  onUploadImage,
  uploadingKey,
  onJumpToBuiltinTab,
  uiIsEn = false,
  theme = FLOATING_EDITOR_THEME,
}: {
  draftConfig: any;
  dynamicLinkDefaults?: Record<string, string>;
  sectionId: string | null;
  contentLocale: BoslaLocale;
  updateDraft: (updater: (prev: any) => any) => void;
  onUploadImage: (file: File | null, key: string, onDone: (url: string) => void) => Promise<void>;
  uploadingKey: string | null;
  onJumpToBuiltinTab?: (type: string) => void;
  uiIsEn?: boolean;
  theme?: EditorControlTheme;
}) {
  const canonicalSections = buildCanonicalSectionsFromLayout(draftConfig);
  const customFirst = canonicalSections.find((s) =>
    (LIVE_CUSTOM_SECTION_TYPES as readonly string[]).includes(s.type),
  );
  const activeSection =
    canonicalSections.find((s) => s.id === sectionId) ?? customFirst ?? null;

  if (!activeSection) {
    return (
      <div className={`${theme.cardCls} space-y-2 text-xs`}>
        <p className="font-bold text-white">
          {uiIsEn
            ? 'No custom block selected yet. Add one from the "Page Sections" tab.'
            : 'لم يتم تحديد قسم مخصص بعد. يمكنك إضافة قسم جديد من تبويب «أقسام الصفحة».'}
        </p>
      </div>
    );
  }

  const updateSectionData = (patch: Record<string, unknown>) => {
    updateDraft((prev) => {
      const secs = buildCanonicalSectionsFromLayout(prev);
      const updated = secs.map((s) =>
        s.id === activeSection.id
          ? {
              ...s,
              data: {
                ...(s.data || {}),
                ...patch,
              },
            }
          : s,
      );
      return {
        ...prev,
        sections: updated,
      };
    });
  };

  const d = (activeSection.data || {}) as Record<string, any>;
  const tmpl = LIVE_SECTION_TEMPLATE_REGISTRY[activeSection.type];
  const isCustomType = (LIVE_CUSTOM_SECTION_TYPES as readonly string[]).includes(
    activeSection.type,
  );

  if (!isCustomType) {
    return (
      <div className="space-y-3">
        <div className={`${theme.cardCls} space-y-2`}>
          <p className="text-xs font-extrabold text-[#D8CEFF]">
            {uiIsEn ? tmpl?.labelEn : tmpl?.labelAr}
          </p>
          <p className={theme.mutedCls}>
            {uiIsEn
              ? 'This is a core platform section. Open its dedicated inspector tab to adjust all configuration and database selections.'
              : 'هذا قسم أساسي مرتبط بإعدادات المنصة. افتح التبويب المخصص له لضبط كامل الخصائص.'}
          </p>
          {onJumpToBuiltinTab && (
            <button
              type="button"
              onClick={() => onJumpToBuiltinTab(activeSection.type)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#3002A5] cursor-pointer"
            >
              <span>{uiIsEn ? 'Open Full Controls' : 'فتح الإعدادات الكاملة للقسم'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const galleryItems: Array<{ imageUrl: string; captionAr?: string; captionEn?: string }> =
    Array.isArray(d.items) ? d.items : [];

  return (
    <div className="space-y-3" data-testid={`custom-section-inspector-${activeSection.id}`}>
      <div className={`${theme.cardCls} flex items-center justify-between gap-2`}>
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-[#D8CEFF]">
            {uiIsEn ? tmpl?.labelEn : tmpl?.labelAr}
          </p>
          <p className="text-[10px] text-[#9CA7D6] truncate" dir="ltr">
            #{activeSection.id}
          </p>
        </div>
        <span
          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
            activeSection.visible
              ? 'bg-[#77E2B5]/18 text-[#77E2B5]'
              : 'bg-[#FF9CAA]/18 text-[#FF9CAA]'
          }`}
        >
          {activeSection.visible
            ? uiIsEn
              ? 'Visible'
              : 'ظاهر'
            : uiIsEn
              ? 'Hidden'
              : 'مخفي'}
        </span>
      </div>

      {activeSection.type === 'catalog_showcase' && (
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/12 p-2.5 text-[11px] text-[#EDEDFD]">
          <AlertTriangle className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              {uiIsEn
                ? 'Course prices, titles, and enrollments come directly from the database and cannot be spoofed here.'
                : 'بيانات الكورسات والأسعار تأتي مباشرة من قاعدة البيانات ولا يمكن تزييفها من هنا.'}
            </p>
            <a
              href="/admin?section=courses"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D8CEFF] hover:underline"
            >
              <span>{uiIsEn ? 'Open Course Manager' : 'فتح إدارة الكورسات'}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      <BilingualTextField
        labelAr="الشارة العلوية (Badge)"
        labelEn="Top Badge"
        valueAr={d.badgeAr}
        valueEn={d.badgeEn}
        contentLocale={contentLocale}
        maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
        theme={theme}
        uiIsEn={uiIsEn}
        dataTestId="custom-sec-badge-input"
        onChange={(val, loc) =>
          updateSectionData(loc === 'en' ? { badgeEn: val } : { badgeAr: val })
        }
      />

      <BilingualTextField
        labelAr="العنوان الرئيسي"
        labelEn="Section Heading"
        valueAr={d.titleAr}
        valueEn={d.titleEn}
        contentLocale={contentLocale}
        maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
        theme={theme}
        uiIsEn={uiIsEn}
        dataTestId="custom-sec-title-input"
        onChange={(val, loc) =>
          updateSectionData(loc === 'en' ? { titleEn: val } : { titleAr: val })
        }
      />

      <BilingualTextField
        labelAr="العنوان الفرعي / الوصف"
        labelEn="Subtitle / Lead"
        valueAr={d.subtitleAr}
        valueEn={d.subtitleEn}
        contentLocale={contentLocale}
        multiline
        rows={2}
        maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
        theme={theme}
        uiIsEn={uiIsEn}
        dataTestId="custom-sec-subtitle-input"
        onChange={(val, loc) =>
          updateSectionData(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val })
        }
      />

      {(activeSection.type === 'text_block' || activeSection.type === 'media_text') && (
        <BilingualTextField
          labelAr="النص التحريري التفصيلي"
          labelEn="Editorial Body Copy"
          valueAr={d.bodyAr}
          valueEn={d.bodyEn}
          contentLocale={contentLocale}
          multiline
          rows={4}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.body}
          theme={theme}
          uiIsEn={uiIsEn}
          dataTestId="custom-sec-body-input"
          onChange={(val, loc) =>
            updateSectionData(loc === 'en' ? { bodyEn: val } : { bodyAr: val })
          }
        />
      )}

      {activeSection.type === 'text_block' && (
        <div className="space-y-1">
          <label className={theme.labelCls}>
            {uiIsEn ? 'Text Alignment' : 'محاذاة النص'}
          </label>
          <select
            className={theme.selectCls}
            value={d.align === 'center' ? 'center' : 'start'}
            onChange={(e) => updateSectionData({ align: e.target.value })}
          >
            <option value="start">{uiIsEn ? 'Aligned Start (RTL/LTR)' : 'محاذاة للبداية'}</option>
            <option value="center">{uiIsEn ? 'Centered' : 'توسيط'}</option>
          </select>
        </div>
      )}

      {activeSection.type === 'media_text' && (
        <div className={`${theme.cardCls} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`${theme.labelCls} flex items-center gap-1`}>
              <ImageIcon className="h-3.5 w-3.5" />
              {uiIsEn ? 'Section Image' : 'صورة القسم'}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5]">
              {uploadingKey === `sec-img:${activeSection.id}` ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Upload className="h-3 w-3" />
              )}
              <span>{uiIsEn ? 'Upload' : 'رفع صورة'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) =>
                  void onUploadImage(
                    e.target.files?.[0] || null,
                    `sec-img:${activeSection.id}`,
                    (url) => updateSectionData({ imageUrl: url }),
                  )
                }
              />
            </label>
          </div>
          <input
            dir="ltr"
            className={theme.fieldCls}
            placeholder="/images/..."
            value={d.imageUrl ?? ''}
            onChange={(e) => updateSectionData({ imageUrl: e.target.value })}
          />
          <BilingualTextField
            labelAr="النص البديل للصورة (Alt)"
            labelEn="Image Alt Text"
            valueAr={d.altAr}
            valueEn={d.altEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            theme={theme}
            uiIsEn={uiIsEn}
            onChange={(val, loc) =>
              updateSectionData(loc === 'en' ? { altEn: val } : { altAr: val })
            }
          />
          <div className="space-y-1">
            <label className={theme.labelCls}>
              {uiIsEn ? 'Image Position' : 'موقع الصورة'}
            </label>
            <select
              className={theme.selectCls}
              value={d.imageSide === 'start' ? 'start' : 'end'}
              onChange={(e) => updateSectionData({ imageSide: e.target.value })}
            >
              <option value="end">{uiIsEn ? 'End Side' : 'الجانب المقابل للنص'}</option>
              <option value="start">{uiIsEn ? 'Start Side' : 'بداية الصف'}</option>
            </select>
          </div>
          {(() => {
            const imgLinkId = `sections.${activeSection.id}.imageLink`;
            const st = resolveEditorialLinkState(
              draftConfig,
              imgLinkId,
              contentLocale,
              dynamicLinkDefaults,
            );
            return (
              <LinkDestinationEditor
                linkId={imgLinkId}
                draftConfig={draftConfig}
                contentLocale={contentLocale}
                uiIsEn={uiIsEn}
                dynamicLinkDefaults={dynamicLinkDefaults}
                value={st.currentHref}
                inputTestId={`inspector-link-input-${imgLinkId}`}
                headingOverride={uiIsEn ? 'Image Click Destination (Optional)' : 'وجهة الضغط على الصورة (اختياري)'}
                onChangeValue={(nextHref) =>
                  updateDraft((prev) =>
                    applyEditorialLinkDestination(
                      prev,
                      imgLinkId,
                      nextHref,
                      contentLocale,
                      dynamicLinkDefaults,
                    ),
                  )
                }
                onRestoreDefault={() =>
                  updateDraft(
                    (prev) =>
                      restoreEditorialLinkDefault(
                        prev,
                        imgLinkId,
                        contentLocale,
                        dynamicLinkDefaults,
                      ).layout,
                  )
                }
                compact
              />
            );
          })()}
        </div>
      )}

      {activeSection.type === 'video' && (
        <div className={`${theme.cardCls} space-y-2`}>
          <div className="space-y-1">
            <label className={theme.labelCls}>
              {uiIsEn ? 'Video Source URL (MP4 / relative)' : 'رابط ملف الفيديو (MP4)'}
            </label>
            <input
              dir="ltr"
              className={theme.fieldCls}
              value={d.videoUrl ?? ''}
              onChange={(e) => updateSectionData({ videoUrl: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className={theme.labelCls}>
                {uiIsEn ? 'Poster Image URL' : 'صورة الغلاف (Poster)'}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#5E22DC] px-2 py-1 text-[10px] font-bold text-white">
                <Upload className="h-3 w-3" />
                <span>{uiIsEn ? 'Upload' : 'رفع'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    void onUploadImage(
                      e.target.files?.[0] || null,
                      `sec-poster:${activeSection.id}`,
                      (url) => updateSectionData({ posterUrl: url }),
                    )
                  }
                />
              </label>
            </div>
            <input
              dir="ltr"
              className={theme.fieldCls}
              value={d.posterUrl ?? ''}
              onChange={(e) => updateSectionData({ posterUrl: e.target.value })}
            />
          </div>
        </div>
      )}

      {activeSection.type === 'gallery' && (
        <div className={`${theme.cardCls} space-y-2.5`}>
          <div className="flex items-center justify-between">
            <span className={theme.labelCls}>
              {uiIsEn
                ? `Gallery Photos (${galleryItems.length})`
                : `صور المعرض (${galleryItems.length})`}
            </span>
            <button
              type="button"
              onClick={() =>
                updateSectionData({
                  items: [
                    ...galleryItems,
                    {
                      imageUrl: '/images/homepage-threshold/scene2-lab-core.webp',
                      captionAr: 'صورة تدريبية جديدة',
                      captionEn: 'Field Training Snapshot',
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>{uiIsEn ? 'Add Photo' : 'إضافة صورة'}</span>
            </button>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
            {galleryItems.map((item, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-white/12 bg-[#080F3A] p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-[#D8CEFF]">#{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSectionData({
                        items: galleryItems.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-[#FF9CAA] p-0.5 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    dir="ltr"
                    className={theme.fieldCls}
                    value={item.imageUrl ?? ''}
                    onChange={(e) => {
                      const next = [...galleryItems];
                      next[idx] = { ...next[idx], imageUrl: e.target.value };
                      updateSectionData({ items: next });
                    }}
                  />
                  <label className="shrink-0 cursor-pointer rounded-lg bg-[#5E22DC] px-2 py-1.5 text-[10px] font-bold text-white">
                    {uiIsEn ? 'Up' : 'رفع'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void onUploadImage(
                          e.target.files?.[0] || null,
                          `gal:${activeSection.id}:${idx}`,
                          (url) => {
                            const next = [...galleryItems];
                            next[idx] = { ...next[idx], imageUrl: url };
                            updateSectionData({ items: next });
                          },
                        )
                      }
                    />
                  </label>
                </div>
                <BilingualTextField
                  labelAr="التعليق التوضيحي"
                  labelEn="Caption"
                  valueAr={item.captionAr}
                  valueEn={item.captionEn}
                  contentLocale={contentLocale}
                  maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
                  theme={theme}
                  uiIsEn={uiIsEn}
                  onChange={(val, loc) => {
                    const next = [...galleryItems];
                    next[idx] = {
                      ...next[idx],
                      ...(loc === 'en' ? { captionEn: val } : { captionAr: val }),
                    };
                    updateSectionData({ items: next });
                  }}
                />
                {(() => {
                  const itemLinkId = `sections.${activeSection.id}.items.${idx}.link`;
                  const st = resolveEditorialLinkState(
                    draftConfig,
                    itemLinkId,
                    contentLocale,
                    dynamicLinkDefaults,
                  );
                  return (
                    <LinkDestinationEditor
                      linkId={itemLinkId}
                      draftConfig={draftConfig}
                      contentLocale={contentLocale}
                      uiIsEn={uiIsEn}
                      dynamicLinkDefaults={dynamicLinkDefaults}
                      value={st.currentHref}
                      inputTestId={`inspector-link-input-${itemLinkId}`}
                      headingOverride={uiIsEn ? `Photo #${idx + 1} Link` : `رابط الصورة #${idx + 1}`}
                      onChangeValue={(nextHref) =>
                        updateDraft((prev) =>
                          applyEditorialLinkDestination(
                            prev,
                            itemLinkId,
                            nextHref,
                            contentLocale,
                            dynamicLinkDefaults,
                          ),
                        )
                      }
                      onRestoreDefault={() =>
                        updateDraft(
                          (prev) =>
                            restoreEditorialLinkDefault(
                              prev,
                              itemLinkId,
                              contentLocale,
                              dynamicLinkDefaults,
                            ).layout,
                        )
                      }
                      compact
                    />
                  );
                })()}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSection.type === 'catalog_showcase' && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className={theme.labelCls}>
              {uiIsEn ? 'Program Source' : 'نوع البرامج المعروضة'}
            </label>
            <select
              className={theme.selectCls}
              value={d.sourceType ?? 'all'}
              onChange={(e) => updateSectionData({ sourceType: e.target.value })}
            >
              <option value="all">{uiIsEn ? 'All Published Programs' : 'مزيج الكورسات والمسارات'}</option>
              <option value="courses">{uiIsEn ? 'Courses Only' : 'الكورسات فقط'}</option>
              <option value="paths">{uiIsEn ? 'Learning Paths Only' : 'المسارات التعليمية'}</option>
              <option value="diplomas">{uiIsEn ? 'Diplomas Only' : 'الدبلومات المهنية'}</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className={theme.labelCls}>
              {uiIsEn ? 'Max Cards' : 'الحد الأقصى للبطاقات'}
            </label>
            <select
              className={theme.selectCls}
              value={String(d.maxItems ?? 6)}
              onChange={(e) => updateSectionData({ maxItems: Number(e.target.value) })}
            >
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="6">6</option>
            </select>
          </div>
        </div>
      )}

      {activeSection.type === 'cta' ? (
        <div className="space-y-2.5 border-t border-white/12 pt-2.5">
          <BilingualTextField
            labelAr="نص الزر الأساسي"
            labelEn="Primary CTA Label"
            valueAr={d.primaryLabelAr}
            valueEn={d.primaryLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            theme={theme}
            uiIsEn={uiIsEn}
            onChange={(val, loc) =>
              updateSectionData(loc === 'en' ? { primaryLabelEn: val } : { primaryLabelAr: val })
            }
          />
          {(() => {
            const pId = `sections.${activeSection.id}.primaryCta`;
            const st = resolveEditorialLinkState(draftConfig, pId, contentLocale, dynamicLinkDefaults);
            return (
              <LinkDestinationEditor
                linkId={pId}
                draftConfig={draftConfig}
                contentLocale={contentLocale}
                uiIsEn={uiIsEn}
                dynamicLinkDefaults={dynamicLinkDefaults}
                value={st.currentHref}
                inputTestId={`inspector-link-input-${pId}`}
                headingOverride={uiIsEn ? 'Primary CTA Destination' : 'وجهة الزر الأساسي'}
                onChangeValue={(nextHref) =>
                  updateDraft((prev) =>
                    applyEditorialLinkDestination(
                      prev,
                      pId,
                      nextHref,
                      contentLocale,
                      dynamicLinkDefaults,
                    ),
                  )
                }
                onRestoreDefault={() =>
                  updateDraft(
                    (prev) =>
                      restoreEditorialLinkDefault(prev, pId, contentLocale, dynamicLinkDefaults)
                        .layout,
                  )
                }
                compact
              />
            );
          })()}
          <BilingualTextField
            labelAr="نص الزر الثانوي"
            labelEn="Secondary CTA Label"
            valueAr={d.secondaryLabelAr}
            valueEn={d.secondaryLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            theme={theme}
            uiIsEn={uiIsEn}
            onChange={(val, loc) =>
              updateSectionData(
                loc === 'en' ? { secondaryLabelEn: val } : { secondaryLabelAr: val },
              )
            }
          />
          {(() => {
            const sId = `sections.${activeSection.id}.secondaryCta`;
            const st = resolveEditorialLinkState(draftConfig, sId, contentLocale, dynamicLinkDefaults);
            return (
              <LinkDestinationEditor
                linkId={sId}
                draftConfig={draftConfig}
                contentLocale={contentLocale}
                uiIsEn={uiIsEn}
                dynamicLinkDefaults={dynamicLinkDefaults}
                value={st.currentHref}
                inputTestId={`inspector-link-input-${sId}`}
                headingOverride={uiIsEn ? 'Secondary CTA Destination' : 'وجهة الزر الثانوي'}
                onChangeValue={(nextHref) =>
                  updateDraft((prev) =>
                    applyEditorialLinkDestination(
                      prev,
                      sId,
                      nextHref,
                      contentLocale,
                      dynamicLinkDefaults,
                    ),
                  )
                }
                onRestoreDefault={() =>
                  updateDraft(
                    (prev) =>
                      restoreEditorialLinkDefault(prev, sId, contentLocale, dynamicLinkDefaults)
                        .layout,
                  )
                }
                compact
              />
            );
          })()}
        </div>
      ) : (
        <div className="space-y-2 border-t border-white/12 pt-2.5">
          <BilingualTextField
            labelAr="نص زر الإجراء (اختياري)"
            labelEn="Optional CTA Label"
            valueAr={d.ctaLabelAr}
            valueEn={d.ctaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            theme={theme}
            uiIsEn={uiIsEn}
            onChange={(val, loc) =>
              updateSectionData(loc === 'en' ? { ctaLabelEn: val } : { ctaLabelAr: val })
            }
          />
          {(() => {
            const ctaId = `sections.${activeSection.id}.cta`;
            const st = resolveEditorialLinkState(
              draftConfig,
              ctaId,
              contentLocale,
              dynamicLinkDefaults,
            );
            return (
              <LinkDestinationEditor
                linkId={ctaId}
                draftConfig={draftConfig}
                contentLocale={contentLocale}
                uiIsEn={uiIsEn}
                dynamicLinkDefaults={dynamicLinkDefaults}
                value={st.currentHref}
                inputTestId={`inspector-link-input-${ctaId}`}
                headingOverride={uiIsEn ? 'Button Destination' : 'وجهة الزر'}
                onChangeValue={(nextHref) =>
                  updateDraft((prev) =>
                    applyEditorialLinkDestination(
                      prev,
                      ctaId,
                      nextHref,
                      contentLocale,
                      dynamicLinkDefaults,
                    ),
                  )
                }
                onRestoreDefault={() =>
                  updateDraft(
                    (prev) =>
                      restoreEditorialLinkDefault(prev, ctaId, contentLocale, dynamicLinkDefaults)
                        .layout,
                  )
                }
                compact
              />
            );
          })()}
        </div>
      )}
    </div>
  );
}
