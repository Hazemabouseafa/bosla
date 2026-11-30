'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getLiveEditorPageLabel,
  sanitizeI18nOverrideText,
  validateI18nOverridePlaceholders,
  type BoslaLocale,
  type I18nOverrideScope,
} from '@bosla/shared';
import { useI18n, type LivePageTextDescriptor } from '@/i18n/I18nProvider';

export interface ActiveInlineEditTarget {
  kind: 'live-field' | 'i18n-key' | 'dynamic-readonly';
  /** Rect of clicked element on viewport */
  rect: { top: number; left: number; width: number; height: number };
  /** For kind === 'live-field', dot-path e.g. 'hero.title', 'header.primaryCtaLabel', 'footer.copyright' */
  fieldPath?: string;
  /** For kind === 'i18n-key', dictionary key e.g. 'pricing.subscribeCta' */
  i18nKey?: string;
  /** Human-readable label shown inside popover header */
  label: string;
  /** Baseline fallback for restore-default */
  baselineText?: string;
  /** Required placeholders e.g. ['count'] */
  placeholders?: string[];
  /** Current scope if i18n-key */
  initialScope?: I18nOverrideScope;
  /** Optional href property path if element is an editable CTA link */
  hrefPath?: string;
  /** For dynamic-readonly: descriptive source name and optional admin URL */
  dynamicSourceLabel?: string;
  dynamicAdminHref?: string;
}

export function resolveLiveFieldPair(
  draftConfig: any,
  fieldPath: string,
  contentLocale: BoslaLocale,
): { value: string; hrefValue?: string; hrefPath?: string; arKey: string; enKey: string } | null {
  const parts = fieldPath.split('.');
  if (parts.length !== 2) return null;
  const [sectionKey, prop] = parts;
  const obj = draftConfig?.[sectionKey];
  if (!obj || typeof obj !== 'object') return null;
  const arKey = `${prop}Ar`;
  const enKey = `${prop}En`;
  const val =
    contentLocale === 'en'
      ? String(obj[enKey] ?? obj[arKey] ?? '')
      : String(obj[arKey] ?? '');

  let hrefPath: string | undefined;
  let hrefValue: string | undefined;
  if (prop === 'primaryCtaLabel' && typeof obj.primaryCtaHref === 'string') {
    hrefPath = `${sectionKey}.primaryCtaHref`;
    hrefValue = obj.primaryCtaHref;
  } else if (prop === 'secondaryCtaLabel' && typeof obj.secondaryCtaHref === 'string') {
    hrefPath = `${sectionKey}.secondaryCtaHref`;
    hrefValue = obj.secondaryCtaHref;
  } else if (prop === 'ctaLabel' && typeof obj.ctaHref === 'string') {
    hrefPath = `${sectionKey}.ctaHref`;
    hrefValue = obj.ctaHref;
  }
  return { value: val, hrefValue, hrefPath, arKey, enKey };
}

export function LivePageTextsInspector({
  pageKey,
  contentLocale,
  draftConfig,
  onSetOverride,
  onClearOverride,
}: {
  pageKey: string;
  contentLocale: BoslaLocale;
  draftConfig: any;
  onSetOverride: (key: string, value: string, scope: I18nOverrideScope) => void;
  onClearOverride: (key: string, scope: I18nOverrideScope | 'both') => void;
}) {
  const { locale: uiLocale, getPageTextDescriptors } = useI18n();
  const uiIsEn = uiLocale === 'en';
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'page' | 'overridden' | 'all'>('page');
  const [validationErrorByKey, setValidationErrorByKey] = useState<Record<string, string>>({});

  const pageOverrides: Record<string, string> = draftConfig?.textOverrides ?? {};
  const sharedOverrides: Record<string, string> = draftConfig?.sharedTextOverrides ?? {};

  const descriptors: LivePageTextDescriptor[] = useMemo(
    () => getPageTextDescriptors(contentLocale),
    [contentLocale, getPageTextDescriptors],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return descriptors.filter((item) => {
      const hasShared = Boolean(sharedOverrides[item.key]);
      const hasPage = Boolean(pageOverrides[item.key]);
      if (filterMode === 'page' && !item.usedOnPage && !hasPage && !hasShared) return false;
      if (filterMode === 'overridden' && !hasPage && !hasShared) return false;
      if (!q) return true;
      return (
        item.key.toLowerCase().includes(q) ||
        item.activeText.toLowerCase().includes(q) ||
        item.baselineText.toLowerCase().includes(q)
      );
    });
  }, [descriptors, filterMode, pageOverrides, search, sharedOverrides]);

  const handleChangeText = (
    item: LivePageTextDescriptor,
    rawNext: string,
    scope: I18nOverrideScope,
  ) => {
    const cleaned = sanitizeI18nOverrideText(rawNext);
    const check = validateI18nOverridePlaceholders(cleaned, item.baselineText);
    if (!check.valid) {
      setValidationErrorByKey((prev) => ({
        ...prev,
        [item.key]: uiIsEn
          ? `Required placeholder(s) missing or extra: ${[...check.missing, ...check.extra]
              .map((v) => `{${v}}`)
              .join(', ')}`
          : `يجب الحفاظ على متغيرات القالب كما هي: ${[...check.missing, ...check.extra]
              .map((v) => `{${v}}`)
              .join('، ')}`,
      }));
      return;
    }
    setValidationErrorByKey((prev) => {
      const next = { ...prev };
      delete next[item.key];
      return next;
    });
    if (!cleaned || cleaned === item.baselineText.trim()) {
      onClearOverride(item.key, scope);
      return;
    }
    onSetOverride(item.key, cleaned, scope);
  };

  return (
    <div className="space-y-3" data-testid="onsite-page-texts-panel">
      <div className="rounded-xl border border-[#D8CEFF]/25 bg-[#142660] p-2.5 text-[11px] space-y-1.5">
        <p className="font-extrabold text-white flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-[#D8CEFF]" />
          {uiIsEn
            ? `Editable UI Texts on "${getLiveEditorPageLabel(pageKey, 'en')}" (${contentLocale.toUpperCase()})`
            : `نصوص الصفحة (${getLiveEditorPageLabel(pageKey, 'ar')}) — ${
                contentLocale === 'en' ? 'الإنجليزية EN' : 'العربية AR'
              }`}
        </p>
        <p className="text-[10px] text-[#C2C9EC] leading-relaxed">
          {uiIsEn
            ? 'Includes headings, buttons, modals, dropdown labels, errors, and empty states. Choose "Page only" or "Shared sitewide" scope.'
            : 'يشمل العناوين والأزرار والنوافذ والقوائم وحالات الفراغ ورسائل الأخطاء. اختر نطاق التعديل: لهذه الصفحة فقط أو مشترك عبر كل الموقع لنفس اللغة.'}
        </p>
      </div>

      <div className="rounded-xl border border-[#F5B94A]/30 bg-[#F5B94A]/10 p-2.5 text-[10px] text-[#EDEDFD] flex items-start gap-2">
        <Lock className="h-3.5 w-3.5 text-[#F5B94A] shrink-0 mt-0.5" />
        <span>
          {uiIsEn
            ? 'Prices, order totals, student enrollment records, certificate verification records, and instructor UGC stay read-only from the database.'
            : 'البيانات المالية (الأسعار والفواتير) وسجلات المتدربين والشهادات ومحتوى الطلاب تبقى ديناميكية من قاعدة البيانات ولا تُعدّل كـ نص ثابت.'}
        </span>
      </div>

      <div className="relative">
        <input
          type="search"
          data-testid="onsite-texts-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={uiIsEn ? 'Search keys or copy...' : 'ابحث في نصوص الصفحة أو المفتاح...'}
          className="w-full min-h-[36px] rounded-xl border border-white/15 bg-[#080F3A] ps-8 pe-3 text-xs text-[#EDEDFD] placeholder:text-[#9CA7D6] focus:border-[#D8CEFF] focus:outline-none"
        />
        <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-[#9CA7D6]" />
      </div>

      <div className="flex flex-wrap gap-1">
        {(
          [
            { id: 'page', label: uiIsEn ? 'Rendered Here' : 'نصوص هذه الصفحة' },
            { id: 'overridden', label: uiIsEn ? 'Customized' : 'المعدّلة' },
            { id: 'all', label: uiIsEn ? 'All Loaded (Modals/Errors)' : 'كل النصوص والقوائم' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterMode(tab.id)}
            className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
              filterMode === tab.id
                ? 'bg-[#5E22DC] text-white'
                : 'bg-[#142660] text-[#C2C9EC] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-2 max-h-[380px] overflow-y-auto pe-1">
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-[11px] text-[#9CA7D6]">
            {uiIsEn ? 'No matching page texts found.' : 'لا توجد نصوص مطابقة للبحث.'}
          </p>
        ) : (
          filtered.slice(0, 80).map((item) => {
            const isShared = Boolean(sharedOverrides[item.key]);
            const isPage = Boolean(pageOverrides[item.key]);
            const currentScope: I18nOverrideScope = isShared ? 'shared' : 'page';
            const editedVal = isShared
              ? sharedOverrides[item.key]
              : isPage
                ? pageOverrides[item.key]
                : item.activeText;
            const err = validationErrorByKey[item.key];

            return (
              <div
                key={item.key}
                data-testid={`onsite-text-item-${item.key}`}
                className="rounded-xl border border-white/15 bg-[#142660] p-2.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <code dir="ltr" className="text-[10px] font-bold text-[#D8CEFF] truncate max-w-[190px]">
                    {item.key}
                  </code>
                  <div className="flex items-center gap-1">
                    {isShared && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#5E22DC]/35 px-1.5 py-0.5 text-[9px] font-bold text-[#D8CEFF]">
                        <Globe className="h-2.5 w-2.5" />
                        {uiIsEn ? 'Shared' : 'مشترك'}
                      </span>
                    )}
                    {isPage && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#77E2B5]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#77E2B5]">
                        <Layers className="h-2.5 w-2.5" />
                        {uiIsEn ? 'Page' : 'الصفحة'}
                      </span>
                    )}
                    {(isShared || isPage) && (
                      <button
                        type="button"
                        data-testid={`onsite-text-restore-${item.key}`}
                        title={uiIsEn ? 'Restore default text' : 'استعادة الافتراضي'}
                        onClick={() => onClearOverride(item.key, 'both')}
                        className="inline-flex items-center gap-0.5 rounded border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        {uiIsEn ? 'Reset' : 'افتراضي'}
                      </button>
                    )}
                  </div>
                </div>

                {item.placeholders.length > 0 && (
                  <p dir="ltr" className="text-[9px] font-bold text-[#F5B94A]">
                    Required vars: {item.placeholders.map((v) => `{${v}}`).join(' ')}
                  </p>
                )}

                <textarea
                  rows={editedVal.length > 70 ? 2 : 1}
                  dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                  defaultValue={editedVal}
                  key={`${contentLocale}:${item.key}:${isPage || isShared ? editedVal : 'base'}`}
                  onBlur={(e) => handleChangeText(item, e.target.value, currentScope)}
                  className="w-full rounded-lg border border-white/15 bg-[#080F3A] px-2.5 py-1.5 text-xs text-white focus:border-[#D8CEFF] focus:outline-none"
                />

                <div className="flex items-center justify-between gap-2 text-[9px] text-[#9CA7D6]">
                  <span>{uiIsEn ? 'Apply scope:' : 'نطاق التعديل:'}</span>
                  <div className="inline-flex gap-1">
                    <button
                      type="button"
                      onClick={() => handleChangeText(item, editedVal, 'page')}
                      className={`rounded px-1.5 py-0.5 font-bold cursor-pointer ${
                        currentScope === 'page' ? 'bg-[#5E22DC] text-white' : 'bg-[#080F3A]'
                      }`}
                    >
                      {uiIsEn ? 'This page' : 'الصفحة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeText(item, editedVal, 'shared')}
                      className={`rounded px-1.5 py-0.5 font-bold cursor-pointer ${
                        currentScope === 'shared' ? 'bg-[#5E22DC] text-white' : 'bg-[#080F3A]'
                      }`}
                    >
                      {uiIsEn ? 'Shared' : 'مشترك'}
                    </button>
                  </div>
                </div>

                {err && (
                  <p className="text-[10px] font-bold text-[#FF9CAA] flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span>{err}</span>
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function InlineTextPopover({
  target,
  pageKey,
  contentLocale,
  initialValue,
  initialHrefValue,
  onApplyLiveField,
  onApplyI18nOverride,
  onRestoreDefault,
  onSaveDraft,
  onClose,
}: {
  target: ActiveInlineEditTarget;
  pageKey: string;
  contentLocale: BoslaLocale;
  initialValue: string;
  initialHrefValue?: string;
  onApplyLiveField: (fieldPath: string, value: string, hrefPath?: string, hrefVal?: string) => void;
  onApplyI18nOverride: (key: string, value: string, scope: I18nOverrideScope) => void;
  onRestoreDefault: (target: ActiveInlineEditTarget, scope: I18nOverrideScope) => void;
  onSaveDraft: () => void;
  onClose: () => void;
}) {
  const { locale: uiLocale } = useI18n();
  const uiIsEn = uiLocale === 'en';
  const [textVal, setTextVal] = useState(initialValue);
  const [hrefVal, setHrefVal] = useState(initialHrefValue ?? '');
  const [scope, setScope] = useState<I18nOverrideScope>(target.initialScope ?? 'page');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(16, Math.min(viewportW - 376, target.rect.left));
  const estimatedHeight =
    target.kind === 'dynamic-readonly'
      ? 230
      : target.kind === 'i18n-key'
        ? 380
        : target.hrefPath
          ? 340
          : 280;
  const preferredTop =
    target.rect.top + target.rect.height + estimatedHeight + 16 < viewportH
      ? target.rect.top + target.rect.height + 8
      : target.rect.top - estimatedHeight - 8;
  const top = Math.max(96, Math.min(Math.max(96, viewportH - estimatedHeight - 16), preferredTop));

  if (target.kind === 'dynamic-readonly') {
    return (
      <div
        data-testid="onsite-inline-popover"
        data-bosla-editor-chrome="true"
        style={{ top: `${top}px`, left: `${left}px` }}
        className="fixed z-[98] max-h-[calc(100vh-112px)] overflow-y-auto w-[min(92vw,340px)] rounded-2xl border border-[#F5B94A]/45 bg-[#080F3A] p-3.5 text-xs text-[#EDEDFD] shadow-2xl space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-extrabold text-[#F5B94A]">
            <Database className="h-4 w-4" />
            {uiIsEn ? 'Dynamic Database Source' : 'بيانات ديناميكية من قاعدة البيانات'}
          </span>
          <button type="button" onClick={onClose} className="text-[#C2C9EC] hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-[11px] leading-relaxed text-[#C2C9EC]">
          {target.dynamicSourceLabel ||
            (uiIsEn
              ? 'This value is driven live by financial, enrollment, or catalog database records and cannot be edited as static copy.'
              : 'هذا العنصر يُجلب تلقائياً من قاعدة البيانات (الأسعار أو الاشتراكات أو بيانات المستخدمين) ولا يُعدّل كنص ثابت لحماية الدقة.')}
        </p>
        {target.dynamicAdminHref && (
          <a
            href={target.dynamicAdminHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#3002A5]"
          >
            <span>{uiIsEn ? 'Edit Source Record' : 'فتح صفحة إدارة المصدر'}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    );
  }

  const handleCommit = (andSave = false) => {
    const cleaned = sanitizeI18nOverrideText(textVal);
    if (!cleaned) {
      setErrorMsg(uiIsEn ? 'Text cannot be empty (use Restore Default instead).' : 'لا يمكن ترك النص فارغاً — استخدم استعادة الافتراضي عند الرغبة.');
      return;
    }
    if (target.kind === 'i18n-key' && target.i18nKey) {
      const check = validateI18nOverridePlaceholders(cleaned, target.baselineText ?? '');
      if (!check.valid) {
        setErrorMsg(
          uiIsEn
            ? `Missing or invalid template variable(s): ${[...check.missing, ...check.extra]
                .map((v) => `{${v}}`)
                .join(', ')}`
            : `يجب الحفاظ على متغيرات القالب ({...}): ${[...check.missing, ...check.extra]
                .map((v) => `{${v}}`)
                .join('، ')}`,
        );
        return;
      }
      onApplyI18nOverride(target.i18nKey, cleaned, scope);
    } else if (target.kind === 'live-field' && target.fieldPath) {
      onApplyLiveField(
        target.fieldPath,
        cleaned,
        target.hrefPath,
        target.hrefPath ? hrefVal : undefined,
      );
    }
    setErrorMsg(null);
    if (andSave) {
      onSaveDraft();
      onClose();
    }
  };

  return (
    <div
      data-testid="onsite-inline-popover"
      data-bosla-editor-chrome="true"
      style={{ top: `${top}px`, left: `${left}px` }}
      className="fixed z-[98] max-h-[calc(100vh-112px)] overflow-y-auto w-[min(94vw,360px)] rounded-2xl border border-[#D8CEFF]/45 bg-[#080F3A]/98 p-3.5 text-xs text-[#EDEDFD] shadow-2xl backdrop-blur-xl space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1 rounded bg-[#5E22DC] px-2 py-0.5 text-[10px] font-extrabold text-white">
            {contentLocale === 'en' ? 'Editing: EN' : 'تعديل: AR'}
          </span>
          <p className="mt-1 truncate text-[11px] font-bold text-[#D8CEFF]">{target.label}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={uiIsEn ? 'Close inline editor' : 'إغلاق المحرر الموضعي'}
          className="rounded-lg p-1 text-[#C2C9EC] hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {target.placeholders && target.placeholders.length > 0 && (
        <p dir="ltr" className="text-[10px] font-bold text-[#F5B94A]">
          Keep variables: {target.placeholders.map((v) => `{${v}}`).join(' ')}
        </p>
      )}

      <textarea
        data-testid="onsite-inline-textarea"
        rows={textVal.length > 80 ? 3 : 2}
        dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
        value={textVal}
        onChange={(e) => {
          setTextVal(e.target.value);
          setErrorMsg(null);
        }}
        className="w-full rounded-xl border border-white/20 bg-[#0C1444] px-3 py-2 text-xs text-white focus:border-[#D8CEFF] focus:outline-none"
      />

      {target.hrefPath && (
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-[#9CA7D6]">
            {uiIsEn ? 'Link URL' : 'رابط الزر'}
          </label>
          <input
            dir="ltr"
            data-testid="onsite-inline-href-input"
            value={hrefVal}
            onChange={(e) => setHrefVal(e.target.value)}
            className="w-full rounded-lg border border-white/15 bg-[#0C1444] px-2.5 py-1.5 text-[11px] text-white"
          />
        </div>
      )}

      {target.kind === 'i18n-key' && (
        <div className="space-y-1 rounded-xl border border-white/12 bg-[#142660] p-2">
          <span className="block text-[10px] font-bold text-[#C2C9EC]">
            {uiIsEn ? 'Edit Scope (same language):' : 'نطاق التعديل (لنفس اللغة فقط):'}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="onsite-inline-scope-page"
              onClick={() => setScope('page')}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                scope === 'page' ? 'bg-[#5E22DC] text-white' : 'bg-[#080F3A] text-[#C2C9EC]'
              }`}
            >
              {uiIsEn ? `This page (${pageKey})` : `هذه الصفحة (${pageKey})`}
            </button>
            <button
              type="button"
              data-testid="onsite-inline-scope-shared"
              onClick={() => setScope('shared')}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                scope === 'shared' ? 'bg-[#5E22DC] text-white' : 'bg-[#080F3A] text-[#C2C9EC]'
              }`}
            >
              {uiIsEn ? 'Shared sitewide' : 'مشترك بكل الموقع'}
            </button>
          </div>
          {scope === 'shared' && (
            <p className="text-[9px] text-[#F5B94A]">
              {uiIsEn
                ? 'Affects every page using this shared text in this language after publish.'
                : 'تعديل مشترك ينعكس في كافة الصفحات التي تستخدم هذا النص بعد النشر.'}
            </p>
          )}
        </div>
      )}

      {errorMsg && (
        <p data-testid="onsite-inline-error" className="text-[11px] font-bold text-[#FF9CAA]">
          {errorMsg}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
        <button
          type="button"
          data-testid="onsite-inline-restore-btn"
          onClick={() => {
            onRestoreDefault(target, scope);
            if (target.baselineText !== undefined) {
              setTextVal(target.baselineText);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[10px] font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          {uiIsEn ? 'Restore Default' : 'استعادة الافتراضي'}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="onsite-inline-apply-btn"
            onClick={() => handleCommit(false)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D8CEFF]/35 bg-[#142660] px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-[#1E3482] cursor-pointer"
          >
            <Check className="h-3 w-3" />
            {uiIsEn ? 'Preview' : 'تطبيق'}
          </button>
          <button
            type="button"
            data-testid="onsite-inline-save-btn"
            onClick={() => handleCommit(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-3 py-1.5 text-[10px] font-extrabold text-white hover:bg-[#3002A5] cursor-pointer"
          >
            <Save className="h-3 w-3" />
            {uiIsEn ? 'Save Draft' : 'حفظ مسودة'}
          </button>
        </div>
      </div>
    </div>
  );
}
