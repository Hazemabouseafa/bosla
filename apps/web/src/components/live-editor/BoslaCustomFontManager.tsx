'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Type, Upload, Trash2, CheckCircle2, RotateCcw } from 'lucide-react';
import type { BoslaLocale, BoslaUploadedFontSpec } from '@bosla/shared';
import { API_BASE_URL, apiFetch, ensureCsrfToken } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { Button } from '@/components/ui/primitives';

export interface BoslaUploadedFontRecord extends BoslaUploadedFontSpec {
  filename: string;
  sizeBytes: number;
  inUse?: boolean;
  usedIn?: string[];
}

interface BoslaCustomFontManagerProps {
  locale?: BoslaLocale;
  darkSurface?: boolean;
  customHeadingFont?: BoslaUploadedFontSpec | null;
  customBodyFont?: BoslaUploadedFontSpec | null;
  onSelectCustomFonts: (next: {
    customHeadingFont?: BoslaUploadedFontSpec | null;
    customBodyFont?: BoslaUploadedFontSpec | null;
  }) => void;
}

export function BoslaCustomFontManager({
  locale = 'ar',
  darkSurface = false,
  customHeadingFont = null,
  customBodyFont = null,
  onSelectCustomFonts,
}: BoslaCustomFontManagerProps) {
  const { formatApiError } = useI18n();
  const isEn = locale === 'en';
  const [fonts, setFonts] = useState<BoslaUploadedFontRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [displayNameInput, setDisplayNameInput] = useState('');

  const loadFonts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<BoslaUploadedFontRecord[]>('/admin/media/fonts');
      setFonts(Array.isArray(list) ? list : []);
    } catch {
      setFonts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFonts();
  }, [loadFonts]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const csrf = await ensureCsrfToken();
      const form = new FormData();
      form.append('fontFile', file);
      if (displayNameInput.trim()) {
        form.append('displayName', displayNameInput.trim());
      }
      const res = await fetch(`${API_BASE_URL}/admin/media/fonts`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: form,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          (isEn ? 'Failed to upload custom font' : 'تعذر رفع ملف الخط المخصص');
        throw new Error(msg);
      }
      const uploaded = (json?.data ?? json) as BoslaUploadedFontRecord;
      setFonts((prev) => [uploaded, ...prev.filter((f) => f.id !== uploaded.id)]);
      setDisplayNameInput('');
      // Immediately select newly uploaded font for both heading & body preview
      onSelectCustomFonts({
        customHeadingFont: uploaded,
        customBodyFont: uploaded,
      });
      setStatusMsg(
        isEn
          ? `Uploaded "${uploaded.displayName}" and selected for preview.`
          : `تم رفع الخط «${uploaded.displayName}» وتطبيقه في المعاينة.`,
      );
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err, isEn ? 'Could not upload font file' : 'تعذر رفع ملف الخط المخصص'),
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFont = async (filename: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/admin/media/fonts/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      setFonts((prev) => prev.filter((f) => f.filename !== filename));
      if (customHeadingFont?.url?.endsWith(filename)) {
        onSelectCustomFonts({ customHeadingFont: null });
      }
      if (customBodyFont?.url?.endsWith(filename)) {
        onSelectCustomFonts({ customBodyFont: null });
      }
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err, isEn ? 'Cannot delete active font' : 'تعذر حذف ملف الخط'),
      );
    }
  };

  const containerCls = darkSurface
    ? 'rounded-2xl border border-white/15 bg-[#0A113B] p-3.5 space-y-3 text-[#EDEDFD]'
    : 'rounded-2xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 space-y-3';
  const subtleCls = darkSurface ? 'text-[#C2C9EC]' : 'text-[var(--bosla-text-secondary)]';
  const inputCls = darkSurface
    ? 'w-full min-h-[38px] rounded-xl border border-white/15 bg-[#080F3A] px-3 py-1.5 text-xs text-white focus:border-[#D8CEFF] focus:outline-none'
    : 'w-full min-h-[38px] rounded-xl border border-bosla-line bg-[var(--bosla-bg-surface)] px-3 py-1.5 text-xs text-[var(--bosla-text-primary)] focus:border-[var(--bosla-accent)] focus:outline-none';

  return (
    <div className={containerCls} data-testid="custom-font-manager">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold flex items-center gap-1.5">
          <Type className="h-4 w-4 text-[#5E22DC]" />
          {isEn
            ? 'Custom Uploaded Fonts (.woff2 / .ttf / .otf)'
            : 'خط مخصص مرفوع (.woff2 / .ttf / .otf)'}
        </p>
        {(customHeadingFont || customBodyFont) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="clear-custom-fonts-btn"
            onClick={() => onSelectCustomFonts({ customHeadingFont: null, customBodyFont: null })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isEn ? 'Use Built-in Font' : 'استخدام الخط المدمج'}
          </Button>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-12 items-center">
        <div className="sm:col-span-6">
          <input
            type="text"
            className={inputCls}
            value={displayNameInput}
            onChange={(e) => setDisplayNameInput(e.target.value)}
            placeholder={
              isEn ? 'Optional display name (e.g. Bosla Brand Sans)' : 'اسم تعريفي اختياري للخط'
            }
          />
        </div>
        <div className="sm:col-span-6">
          <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#5E22DC]/45 bg-[#5E22DC]/15 px-3 py-2 text-xs font-bold hover:bg-[#5E22DC]/25 transition">
            <Upload className="h-3.5 w-3.5 shrink-0" />
            <span>
              {uploading
                ? isEn
                  ? 'Uploading...'
                  : 'جاري رفع الخط...'
                : isEn
                  ? 'Upload Font File'
                  : 'رفع ملف خط مخصص'}
            </span>
            <input
              type="file"
              data-testid="custom-font-file-input"
              accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => void handleFileUpload(e)}
            />
          </label>
        </div>
      </div>

      {statusMsg && (
        <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{statusMsg}</span>
        </p>
      )}
      {errorMsg && <p className="text-xs font-bold text-rose-400">{errorMsg}</p>}

      {loading ? (
        <p className={`text-xs ${subtleCls}`}>
          {isEn ? 'Loading uploaded fonts...' : 'جاري تحميل الخطوط المرفوعة...'}
        </p>
      ) : fonts.length === 0 ? (
        <p className={`text-xs ${subtleCls}`}>
          {isEn
            ? 'No custom font files uploaded yet.'
            : 'لم يتم رفع ملفات خطوط مخصصة بعد.'}
        </p>
      ) : (
        <div className="space-y-2 max-h-44 overflow-y-auto pe-1">
          {fonts.map((font) => {
            const isHeadingActive = customHeadingFont?.id === font.id;
            const isBodyActive = customBodyFont?.id === font.id;
            return (
              <div
                key={font.id}
                data-testid={`custom-font-item-${font.id}`}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  darkSurface
                    ? 'border-white/12 bg-[#080F3A]'
                    : 'border-bosla-line bg-[var(--bosla-bg-surface)]'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">{font.displayName}</p>
                  <p className={`text-[11px] truncate ${subtleCls}`} dir="ltr">
                    {font.format.toUpperCase()} • {Math.max(1, Math.round(font.sizeBytes / 1024))} KB
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid={`apply-custom-heading-${font.id}`}
                    onClick={() =>
                      onSelectCustomFonts({
                        customHeadingFont: isHeadingActive ? null : font,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      isHeadingActive
                        ? 'bg-[#5E22DC] text-white'
                        : darkSurface
                          ? 'bg-white/10 text-[#EDEDFD] hover:bg-white/20'
                          : 'bg-[var(--bosla-surface-raised)] hover:bg-[#5E22DC]/15'
                    }`}
                  >
                    {isEn ? 'Headings' : 'للعناوين'}
                  </button>
                  <button
                    type="button"
                    data-testid={`apply-custom-body-${font.id}`}
                    onClick={() =>
                      onSelectCustomFonts({
                        customBodyFont: isBodyActive ? null : font,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      isBodyActive
                        ? 'bg-[#5E22DC] text-white'
                        : darkSurface
                          ? 'bg-white/10 text-[#EDEDFD] hover:bg-white/20'
                          : 'bg-[var(--bosla-surface-raised)] hover:bg-[#5E22DC]/15'
                    }`}
                  >
                    {isEn ? 'Body' : 'للنصوص'}
                  </button>
                  {!font.inUse && !isHeadingActive && !isBodyActive && (
                    <button
                      type="button"
                      aria-label={isEn ? 'Delete custom font' : 'حذف الخط'}
                      onClick={() => void handleDeleteFont(font.filename)}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
