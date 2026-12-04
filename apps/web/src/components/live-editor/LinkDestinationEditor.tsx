'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Link2,
  RotateCcw,
} from 'lucide-react';
import {
  BOSLA_INTERNAL_PAGE_OPTIONS,
  BOSLA_PAGE_SECTION_ANCHORS,
  type BoslaLocale,
  buildSharedLinkScopeWarningText,
  resolveEditorialLinkState,
  validateEditorialLinkDestination,
} from '@bosla/shared';

type LinkPickerMode = 'internal' | 'section' | 'external';

function inferPickerMode(val: string, supportsPickers: boolean): LinkPickerMode {
  if (!supportsPickers) return 'external';
  const trimmed = (val || '').trim();
  if (trimmed.startsWith('#')) return 'section';
  if (BOSLA_INTERNAL_PAGE_OPTIONS.some((o) => o.value === trimmed)) return 'internal';
  return 'external';
}

export interface LinkDestinationEditorProps {
  linkId: string;
  draftConfig: any;
  contentLocale: BoslaLocale;
  uiIsEn: boolean;
  dynamicLinkDefaults?: Record<string, string>;
  value: string;
  onChangeValue: (nextHref: string) => void;
  onRestoreDefault: (restoredHref: string) => void;
  externalError?: string | null;
  onErrorChange?: (err: string | null) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  inputTestId?: string;
  compact?: boolean;
  headingOverride?: string;
}

export function LinkDestinationEditor({
  linkId,
  draftConfig,
  contentLocale,
  uiIsEn,
  dynamicLinkDefaults,
  value,
  onChangeValue,
  onRestoreDefault,
  externalError,
  onErrorChange,
  inputRef,
  inputTestId = 'onsite-inline-href-input',
  compact = false,
  headingOverride,
}: LinkDestinationEditorProps) {
  const state = resolveEditorialLinkState(
    draftConfig,
    linkId,
    contentLocale,
    dynamicLinkDefaults,
  );
  const supportsPickers = state.fieldType === 'editorial_any';

  const [mode, setMode] = useState<LinkPickerMode>(() =>
    inferPickerMode(value, supportsPickers),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedInputRef = inputRef ?? fallbackInputRef;

  const baseId = useId();
  const pageSelectId = `${baseId}-page`;
  const anchorSelectId = `${baseId}-anchor`;
  const urlInputId = `${baseId}-url`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const statusId = `${baseId}-status`;

  useEffect(() => {
    setMode(inferPickerMode(value, supportsPickers));
  }, [linkId, supportsPickers, value]);

  const activeError = externalError ?? localError;
  const trimmedValue = (value || '').trim();

  const setError = (msg: string | null) => {
    setLocalError(msg);
    onErrorChange?.(msg);
  };

  const hintText = (() => {
    if (state.fieldType === 'external_https') {
      return uiIsEn
        ? 'Enter a secure https:// external URL (e.g. https://www.facebook.com/...).'
        : 'أدخل رابطاً خارجياً آمناً يبدأ بـ https:// (مثال: https://www.facebook.com/...).';
    }
    if (state.fieldType === 'email_mailto') {
      return uiIsEn
        ? 'Enter an email destination starting with mailto: (e.g. mailto:support@bosla.com).'
        : 'أدخل رابط بريد يبدأ بـ mailto: (مثال: mailto:support@bosla.com).';
    }
    if (state.fieldType === 'whatsapp_tel') {
      return uiIsEn
        ? 'Enter https://wa.me/... or tel:+20...'
        : 'أدخل رابط https://wa.me/... أو رقم يبدأ بـ tel:.';
    }
    return uiIsEn
      ? 'Supports internal BOSLA routes (/...), section anchors (#...), https://, mailto:, or tel:.'
      : 'يدعم الصفحات الداخلية (/...) أو أقسام الصفحة (#...) أو https:// أو mailto: أو tel:.';
  })();

  const validateCurrent = (candidate = value): boolean => {
    const check = validateEditorialLinkDestination(candidate, state.fieldType, {
      allowEmpty: state.allowEmpty,
    });
    if (!check.valid) {
      setError(uiIsEn ? check.errorEn || 'Invalid link' : check.errorAr || 'وجهة الرابط غير صالحة');
      return false;
    }
    setError(null);
    return true;
  };

  const handleOpenPreview = () => {
    if (!validateCurrent(value)) {
      resolvedInputRef.current?.focus();
      return;
    }
    if (!trimmedValue) {
      setError(uiIsEn ? 'Enter a link first to preview.' : 'أدخل وجهة رابط أولاً للمعاينة.');
      resolvedInputRef.current?.focus();
      return;
    }
    let previewUrl = trimmedValue;
    if (typeof window !== 'undefined') {
      if (trimmedValue.startsWith('#')) {
        const hasAnchorHere = Boolean(document.getElementById(trimmedValue.slice(1)));
        previewUrl = hasAnchorHere
          ? `${window.location.origin}${window.location.pathname}${trimmedValue}`
          : `${window.location.origin}/${trimmedValue}`;
      } else if (trimmedValue.startsWith('/')) {
        previewUrl = `${window.location.origin}${trimmedValue}`;
      }
      window.open(previewUrl, '_blank', 'noopener,noreferrer');
    }
    setStatusNote(
      uiIsEn
        ? `Opened destination preview: ${trimmedValue}`
        : `تم فتح المعاينة في نافذة جديدة للوجهة: ${trimmedValue}`,
    );
  };

  const handleRestoreClick = () => {
    if (state.originStatus === 'undocumented' || state.defaultHref === null) return;
    setError(null);
    onRestoreDefault(state.defaultHref);
    setStatusNote(
      uiIsEn
        ? `Restored default link (${state.defaultHref || 'empty'}) without altering label text.`
        : `تمت استعادة الرابط الافتراضي (${state.defaultHref || 'بدون رابط'}) مع الإبقاء على النص والتصميم.`,
    );
  };

  const isAlreadyAtDefault =
    state.originStatus !== 'undocumented' &&
    state.defaultHref !== null &&
    trimmedValue === state.defaultHref &&
    state.currentHref === state.defaultHref;

  const matchedInternalOption = BOSLA_INTERNAL_PAGE_OPTIONS.some((o) => o.value === trimmedValue)
    ? trimmedValue
    : '';
  const matchedSectionOption = BOSLA_PAGE_SECTION_ANCHORS.some((o) => o.value === trimmedValue)
    ? trimmedValue
    : '';

  return (
    <fieldset
      data-testid={`link-destination-editor-${linkId}`}
      className={`rounded-xl border border-[#D8CEFF]/25 bg-[#101D52] ${compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'}`}
    >
      <legend className="px-1.5 text-[11px] font-extrabold text-[#D8CEFF] inline-flex items-center gap-1">
        <Link2 className="h-3 w-3" aria-hidden="true" />
        <span>{headingOverride || (uiIsEn ? 'Link Destination' : 'وجهة الرابط')}</span>
      </legend>

      {state.scope === 'shared' && (
        <div
          data-testid="link-shared-scope-warning"
          className="flex items-start gap-2 rounded-lg border border-[#F5B94A]/45 bg-[#F5B94A]/14 p-2 text-[10px] leading-relaxed font-bold text-[#FDE68A]"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-[#F5B94A] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{buildSharedLinkScopeWarningText(linkId, contentLocale, uiIsEn)}</span>
        </div>
      )}

      {supportsPickers && (
        <div className="space-y-1.5">
          <div
            role="group"
            aria-label={uiIsEn ? 'Destination source type' : 'نوع مصدر الوجهة'}
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#080F3A] p-1 border border-white/10"
          >
            {(
              [
                ['internal', uiIsEn ? 'Internal Page' : 'صفحة داخلية'],
                ['section', uiIsEn ? 'Page Section' : 'قسم بالصفحة'],
                ['external', uiIsEn ? 'External / URL' : 'رابط خارجي'],
              ] as const
            ).map(([mKey, mLabel]) => (
              <button
                key={mKey}
                type="button"
                data-testid={`link-mode-${mKey}`}
                aria-pressed={mode === mKey}
                onClick={() => setMode(mKey)}
                className={`rounded-md px-1.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  mode === mKey
                    ? 'bg-[#5E22DC] text-white'
                    : 'text-[#C2C9EC] hover:text-white'
                }`}
              >
                {mLabel}
              </button>
            ))}
          </div>

          {mode === 'internal' && (
            <div className="space-y-1">
              <label htmlFor={pageSelectId} className="block text-[10px] font-bold text-[#C2C9EC]">
                {uiIsEn ? 'Select BOSLA Page' : 'اختر صفحة من صفحات بوصلة'}
              </label>
              <select
                id={pageSelectId}
                data-testid="link-internal-page-select"
                value={matchedInternalOption}
                onChange={(e) => {
                  const chosen = e.target.value;
                  if (!chosen) return;
                  setError(null);
                  setStatusNote(null);
                  onChangeValue(chosen);
                }}
                className="w-full rounded-lg border border-white/18 bg-[#0C1444] px-2.5 py-1.5 text-[11px] font-bold text-white focus:border-[#D8CEFF] focus:outline-none"
              >
                <option value="">
                  {uiIsEn ? '— Choose a BOSLA page —' : '— اختر صفحة داخلية —'}
                </option>
                {BOSLA_INTERNAL_PAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {uiIsEn ? `${opt.labelEn} (${opt.value})` : `${opt.labelAr} (${opt.value})`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'section' && (
            <div className="space-y-1">
              <label htmlFor={anchorSelectId} className="block text-[10px] font-bold text-[#C2C9EC]">
                {uiIsEn ? 'Select Section on Page' : 'اختر قسماً داخل الصفحة'}
              </label>
              <select
                id={anchorSelectId}
                data-testid="link-section-anchor-select"
                value={matchedSectionOption}
                onChange={(e) => {
                  const chosen = e.target.value;
                  if (!chosen) return;
                  setError(null);
                  setStatusNote(null);
                  onChangeValue(chosen);
                }}
                className="w-full rounded-lg border border-white/18 bg-[#0C1444] px-2.5 py-1.5 text-[11px] font-bold text-white focus:border-[#D8CEFF] focus:outline-none"
              >
                <option value="">
                  {uiIsEn ? '— Choose a page section —' : '— اختر قسماً في الصفحة —'}
                </option>
                {BOSLA_PAGE_SECTION_ANCHORS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {uiIsEn ? opt.labelEn : opt.labelAr}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="space-y-1">
        <label htmlFor={urlInputId} className="block text-[10px] font-bold text-[#D8CEFF]">
          {uiIsEn ? 'Target URL / Path' : 'الرابط المباشر لوجهة العنصر'}
        </label>
        <p id={hintId} className="text-[10px] leading-snug text-[#9CA7D6]">
          {hintText}
        </p>
        <input
          ref={resolvedInputRef}
          id={urlInputId}
          dir="ltr"
          data-testid={inputTestId}
          aria-invalid={Boolean(activeError)}
          aria-describedby={activeError ? `${hintId} ${errorId}` : hintId}
          value={value}
          onChange={(e) => {
            onChangeValue(e.target.value);
            if (activeError) setError(null);
            setStatusNote(null);
          }}
          onBlur={() => {
            if (trimmedValue || !state.allowEmpty) {
              validateCurrent(value);
            }
          }}
          placeholder={state.defaultHref || 'https://... or /courses'}
          className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-mono text-white bg-[#0C1444] focus:outline-none ${
            activeError
              ? 'border-[#FF9CAA] focus:border-[#FF9CAA]'
              : 'border-white/20 focus:border-[#D8CEFF]'
          }`}
        />
        {activeError && (
          <p
            id={errorId}
            role="alert"
            data-testid="link-validation-error"
            className="flex items-start gap-1 text-[10px] font-bold text-[#FF9CAA]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{activeError}</span>
          </p>
        )}
      </div>

      {/* Current vs Default Canonical Destination */}
      <div className="rounded-lg border border-white/12 bg-[#080F3A]/85 p-2 space-y-1 text-[10px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[#9CA7D6]">
            {uiIsEn ? 'Current destination:' : 'الوجهة الحالية:'}
          </span>
          <code
            dir="ltr"
            data-testid="link-current-destination"
            className="truncate max-w-[190px] rounded bg-[#142660] px-1.5 py-0.5 font-mono text-[#EDEDFD]"
            title={trimmedValue || '(empty)'}
          >
            {trimmedValue || (uiIsEn ? '(Empty)' : '(بدون رابط)')}
          </code>
        </div>

        {state.originStatus === 'undocumented' ? (
          <div
            data-testid="link-undocumented-origin"
            className="flex items-start gap-1.5 rounded border border-[#F5B94A]/40 bg-[#F5B94A]/12 p-1.5 text-[10px] font-bold text-[#FDE68A]"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-[#F5B94A] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {uiIsEn
                ? 'Legacy custom link with no documented origin recorded — no default URL will be guessed.'
                : 'لا يوجد أصل موثّق مسجّل لهذا الرابط المخصّص القديم — لن يتم تخمين وجهة افتراضية تلقائياً.'}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#9CA7D6]">
              {uiIsEn ? 'Default destination:' : 'الوجهة الافتراضية:'}
            </span>
            <code
              dir="ltr"
              data-testid="link-default-destination"
              className="truncate max-w-[190px] rounded bg-[#142660]/70 px-1.5 py-0.5 font-mono text-[#77E2B5]"
              title={state.defaultHref || '(empty)'}
            >
              {state.defaultHref || (uiIsEn ? '(None)' : '(بدون رابط)')}
            </code>
          </div>
        )}
      </div>

      {/* Preview & Restore Actions */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <button
          type="button"
          data-testid="link-preview-btn"
          onClick={handleOpenPreview}
          className="inline-flex items-center gap-1 rounded-lg border border-[#8CA2FF]/35 bg-[#142660] px-2.5 py-1 text-[10px] font-bold text-[#D8CEFF] hover:bg-[#1E3482] hover:text-white cursor-pointer"
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          <span>{uiIsEn ? 'Open to Preview' : 'فتح للمعاينة'}</span>
        </button>

        <button
          type="button"
          data-testid="link-restore-default-btn"
          disabled={state.originStatus === 'undocumented' || isAlreadyAtDefault}
          onClick={handleRestoreClick}
          className="inline-flex items-center gap-1 rounded-lg border border-[#77E2B5]/35 bg-[#082A24]/60 px-2.5 py-1 text-[10px] font-bold text-[#77E2B5] hover:bg-[#0D3C34] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>{uiIsEn ? 'Restore Default Link' : 'استعادة الرابط الافتراضي'}</span>
        </button>
      </div>

      <p
        id={statusId}
        role="status"
        aria-live="polite"
        className={statusNote ? 'text-[10px] font-bold text-[#77E2B5]' : 'sr-only'}
      >
        {statusNote || ''}
      </p>
    </fieldset>
  );
}
