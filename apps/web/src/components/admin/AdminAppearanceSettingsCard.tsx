'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Handshake,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Type,
} from 'lucide-react';
import {
  BOSLA_FONT_CATALOG,
  BOSLA_FONT_OPTIONS,
  BOSLA_THEME_PRESET_IDS,
  BOSLA_THEME_PRESETS,
  type BoslaFontKey,
  type BoslaHeadingScale,
  type BoslaThemePresetId,
  DEFAULT_BOSLA_TYPOGRAPHY,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { getFontFamilyStackCss } from '@/lib/bosla-fonts';
import {
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
  selectClassName,
} from '@/components/ui/primitives';

export function AdminAppearanceSettingsCard() {
  const { pushToast } = useAuth();
  const { setPreviewAppearance, resetPreviewAppearance } = useBoslaLiveTheme();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'draft' | 'publish' | 'reset' | null>(null);
  const [baseVersion, setBaseVersion] = useState<number>(1);
  const [hasDraftChanges, setHasDraftChanges] = useState(false);
  const [rawDraftConfig, setRawDraftConfig] = useState<any>({});

  const [headingFont, setHeadingFont] = useState<BoslaFontKey>(
    DEFAULT_BOSLA_TYPOGRAPHY.headingFont,
  );
  const [bodyFont, setBodyFont] = useState<BoslaFontKey>(
    DEFAULT_BOSLA_TYPOGRAPHY.bodyFont,
  );
  const [headingScale, setHeadingScale] = useState<BoslaHeadingScale>(
    DEFAULT_BOSLA_TYPOGRAPHY.headingScale,
  );
  const [presetId, setPresetId] = useState<BoslaThemePresetId>('bosla-navy-royal');

  const [partnerCtaLabel, setPartnerCtaLabel] = useState('انضم كشريك نجاح');
  const [partnerCtaHref, setPartnerCtaHref] = useState('/partner-apply');

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/admin/live-editor/state?pageKey=home');
      const cfg = res?.draftConfig ?? res?.publishedConfig ?? {};
      setRawDraftConfig(cfg);
      setBaseVersion(res?.currentDraftVersion ?? res?.publishedVersion ?? 1);
      setHasDraftChanges(Boolean(res?.hasUnpublishedChanges));

      const typo = resolveBoslaTypographyConfig(cfg?.typography);
      const theme = resolveBoslaThemeConfig(cfg?.theme);
      setHeadingFont(typo.headingFont);
      setBodyFont(typo.bodyFont);
      setHeadingScale(typo.headingScale);
      setPresetId(theme.presetId);

      const partnersObj = !Array.isArray(cfg?.partners) ? cfg?.partners : null;
      setPartnerCtaLabel(partnersObj?.ctaLabelAr || 'انضم كشريك نجاح');
      setPartnerCtaHref(partnersObj?.ctaHref ?? '/partner-apply');
    } catch {
      // Keep safe defaults
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const activeHeadingSpec = BOSLA_FONT_CATALOG[headingFont];
  const activeBodySpec = BOSLA_FONT_CATALOG[bodyFont];
  const activeThemeSpec = BOSLA_THEME_PRESETS[presetId];

  const buildNextConfig = (overrides?: {
    h?: BoslaFontKey;
    b?: BoslaFontKey;
    s?: BoslaHeadingScale;
    p?: BoslaThemePresetId;
    label?: string;
    href?: string;
  }) => {
    const h = overrides?.h ?? headingFont;
    const b = overrides?.b ?? bodyFont;
    const s = overrides?.s ?? headingScale;
    const p = overrides?.p ?? presetId;
    const preset = BOSLA_THEME_PRESETS[p];
    const currentPartners = !Array.isArray(rawDraftConfig?.partners)
      ? rawDraftConfig?.partners || {}
      : {};

    return {
      ...rawDraftConfig,
      typography: {
        headingFont: h,
        bodyFont: b,
        headingScale: s,
      },
      theme: {
        presetId: p,
        primaryNavy: preset.primaryNavy,
        deepNavy: preset.deepNavy,
        surfaceNavy: preset.surfaceNavy,
        royalPurple: preset.royalPurple,
        deepPurple: preset.deepPurple,
        softWhite: preset.softWhite,
      },
      partners: {
        ...currentPartners,
        visible: currentPartners.visible ?? true,
        titleAr: currentPartners.titleAr || 'شركاؤنا في التدريب وقطاع الأعمال',
        subtitleAr:
          currentPartners.subtitleAr ||
          'مؤسسات وشركات رائدة تثق في مخرجات بوصلة التطبيقية.',
        ctaLabelAr: (overrides?.label ?? partnerCtaLabel).trim() || 'انضم كشريك نجاح',
        ctaHref: (overrides?.href ?? partnerCtaHref).trim(),
      },
    };
  };

  const handleSaveDraft = async () => {
    setBusy('draft');
    try {
      const nextCfg = buildNextConfig();
      const res = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion,
          summaryAr: 'تحديث خطوط الهوية ومظهر الموقع وزر الشراكة (مسودة)',
          config: nextCfg,
        }),
      });
      setRawDraftConfig(res?.draft?.config ?? nextCfg);
      setBaseVersion(res?.currentDraftVersion ?? res?.draft?.versionNumber ?? baseVersion);
      setHasDraftChanges(true);
      setPreviewAppearance(nextCfg.typography, nextCfg.theme);
      pushToast('تم حفظ المسودة ويمكن معاينتها قبل النشر للزوار', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر حفظ مسودة المظهر والخطوط', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handlePublish = async () => {
    setBusy('publish');
    try {
      const nextCfg = buildNextConfig();
      const draftRes = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion,
          summaryAr: 'تحديث المظهر والخطوط وزر الشراكة',
          config: nextCfg,
        }),
      });
      const currentVer =
        draftRes?.currentDraftVersion ?? draftRes?.draft?.versionNumber ?? baseVersion;
      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion: currentVer,
          summaryAr: 'اعتماد ونشر خطوط الموقع وهوية BOSLA الكحلية',
        }),
      });
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(
        () => {},
      );
      setRawDraftConfig(pubRes?.published?.config ?? nextCfg);
      setBaseVersion(pubRes?.nextDraftVersion ?? currentVer + 1);
      setHasDraftChanges(false);
      resetPreviewAppearance();
      pushToast('تم نشر إعدادات الخطوط والهوية للزوار بنجاح', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر نشر إعدادات المظهر', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleResetDefaults = async () => {
    setHeadingFont('IBM_PLEX_SANS_ARABIC');
    setBodyFont('IBM_PLEX_SANS_ARABIC');
    setHeadingScale('standard');
    setPresetId('bosla-navy-royal');
    setPartnerCtaLabel('انضم كشريك نجاح');
    setPartnerCtaHref('/partner-apply');
    setBusy('reset');
    try {
      const resetCfg = buildNextConfig({
        h: 'IBM_PLEX_SANS_ARABIC',
        b: 'IBM_PLEX_SANS_ARABIC',
        s: 'standard',
        p: 'bosla-navy-royal',
        label: 'انضم كشريك نجاح',
        href: '/partner-apply',
      });
      const draftRes = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion,
          summaryAr: 'استعادة الخطوط والهوية الافتراضية (IBM Plex Sans Arabic)',
          config: resetCfg,
        }),
      });
      const ver = draftRes?.currentDraftVersion ?? baseVersion;
      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion: ver,
          summaryAr: 'استعادة المظهر الافتراضي للموقع',
        }),
      });
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(
        () => {},
      );
      setRawDraftConfig(pubRes?.published?.config ?? resetCfg);
      setBaseVersion(pubRes?.nextDraftVersion ?? ver + 1);
      setHasDraftChanges(false);
      resetPreviewAppearance();
      pushToast('تمت استعادة الخط الافتراضي (IBM Plex Sans Arabic) والألوان الرسمية', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر استعادة الإعدادات الافتراضية', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      data-testid="admin-appearance-typography-card"
      className="p-6 space-y-6 border-[#8CA2FF]/22"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#8CA2FF]/15 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-[#EEF0FF] flex items-center gap-2">
              <Type className="h-5 w-5 text-[#C084FC]" />
              المظهر، الخطوط المعتمدة، ووجهة الشراكة
            </h2>
            {hasDraftChanges ? (
              <Badge tone="warning">مسودة غير منشورة</Badge>
            ) : (
              <Badge tone="success">متزامن ومنشور</Badge>
            )}
          </div>
          <p className="text-xs text-[#A9B1E0]">
            يتم تحميل أوزان الخط المختار فقط لزوار الموقع العام، بينما تحافظ لوحة الإدارة على خطها التشغيلي المستقل.
          </p>
        </div>

        <a
          href="/?liveEdit=1"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#C084FC]/45 bg-[#5E22DC]/20 px-4 text-xs font-extrabold text-[#E9D5FF] hover:bg-[#5E22DC] hover:text-white transition-colors"
        >
          <Sparkles className="h-4 w-4" />
          <span>فتح المحرر البصري فوق الموقع</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field id="app-heading-font" label="خط العناوين الرئيسية (Headings)">
              <select
                id="app-heading-font"
                data-testid="appearance-heading-font-select"
                className={selectClassName}
                value={headingFont}
                disabled={loading}
                onChange={(e) => setHeadingFont(e.target.value as BoslaFontKey)}
              >
                {BOSLA_FONT_OPTIONS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.labelAr}
                  </option>
                ))}
              </select>
            </Field>

            <Field id="app-body-font" label="خط النصوص والفقرات (Body)">
              <select
                id="app-body-font"
                data-testid="appearance-body-font-select"
                className={selectClassName}
                value={bodyFont}
                disabled={loading}
                onChange={(e) => setBodyFont(e.target.value as BoslaFontKey)}
              >
                {BOSLA_FONT_OPTIONS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.labelAr}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field id="app-heading-scale" label="مقياس حجم العناوين">
              <select
                id="app-heading-scale"
                className={selectClassName}
                value={headingScale}
                disabled={loading}
                onChange={(e) => setHeadingScale(e.target.value as BoslaHeadingScale)}
              >
                <option value="compact">مكثّف ومتوازن (93%)</option>
                <option value="standard">قياسي معتمد (100%)</option>
                <option value="expressive">بارز وعريض (107%)</option>
              </select>
            </Field>

            <Field id="app-theme-preset" label="لوحة ألوان الهوية الكحلية">
              <select
                id="app-theme-preset"
                className={selectClassName}
                value={presetId}
                disabled={loading}
                onChange={(e) => setPresetId(e.target.value as BoslaThemePresetId)}
              >
                {BOSLA_THEME_PRESET_IDS.map((pid) => (
                  <option key={pid} value={pid}>
                    {BOSLA_THEME_PRESETS[pid].labelAr}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {/* Partner CTA quick configuration */}
          <div className="rounded-2xl border border-[#8CA2FF]/16 bg-[#0B1440]/65 p-4 space-y-3">
            <p className="text-xs font-extrabold text-[#C084FC] flex items-center gap-1.5">
              <Handshake className="h-4 w-4" />
              إعدادات زر «انضم كشريك نجاح» في الرئيسية
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="app-partner-label" label="نص الزر">
                <input
                  id="app-partner-label"
                  className={inputClassName}
                  value={partnerCtaLabel}
                  onChange={(e) => setPartnerCtaLabel(e.target.value)}
                  placeholder="انضم كشريك نجاح"
                />
              </Field>
              <Field
                id="app-partner-href"
                label="وجهة الزر (مسار داخلي أو رابط رسمي)"
                hint="الافتراضي: /partner-apply (يمكن تعديله لرابط خارجي أو /contact أو واتساب)"
              >
                <input
                  id="app-partner-href"
                  dir="ltr"
                  className={inputClassName}
                  value={partnerCtaHref}
                  onChange={(e) => setPartnerCtaHref(e.target.value)}
                  placeholder="/partner-apply"
                />
              </Field>
            </div>
            {(!partnerCtaHref.trim() || partnerCtaHref.trim() === '#') && (
              <p className="text-xs font-bold text-[#F5B94A]">
                تنبيه: لم يتم تحديد وجهة رابط فعلية — لن يتم ربط الزر بـ # وهمية، أدخل مساراً أو رابطاً صالحاً.
              </p>
            )}
          </div>
        </div>

        {/* Live Bidirectional Ar/En Specimen Preview */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl border border-[#EDEDFD]/16 p-5"
          style={{
            backgroundColor: activeThemeSpec.deepNavy,
            color: activeThemeSpec.softWhite,
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-3">
              <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
                <Palette className="h-4 w-4" />
                معاينة حية (عربي / English)
              </span>
              <div className="flex items-center gap-1.5">
                {[
                  activeThemeSpec.primaryNavy,
                  activeThemeSpec.surfaceNavy,
                  activeThemeSpec.royalPurple,
                  activeThemeSpec.deepPurple,
                ].map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="h-4 w-4 rounded-full border border-white/25"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div
              data-testid="appearance-font-specimen-preview"
              className="rounded-xl p-4 space-y-2.5 border border-white/12"
              style={{ backgroundColor: activeThemeSpec.surfaceNavy }}
            >
              <p className="text-[11px] font-bold text-[#D8CEFF]">
                العناوين: {activeHeadingSpec.familyName} • النصوص: {activeBodySpec.familyName}
              </p>
              <h3
                className="text-lg sm:text-xl font-black text-white leading-snug"
                style={{ fontFamily: getFontFamilyStackCss(headingFont) }}
              >
                {activeHeadingSpec.sampleAr}
              </h3>
              <p
                dir="ltr"
                className="text-xs font-semibold text-[#D8CEFF]"
                style={{ fontFamily: getFontFamilyStackCss(headingFont) }}
              >
                {activeHeadingSpec.sampleEn}
              </p>
              <p
                className="text-xs leading-relaxed text-[#C2C9EC] pt-1"
                style={{ fontFamily: getFontFamilyStackCss(bodyFont) }}
              >
                {activeBodySpec.descriptionAr} أرقام قياس الأداء: 100% — 24 كورس تطبيقي.
              </p>
              <div className="pt-2">
                <span
                  className="inline-flex items-center rounded-lg px-3.5 py-1.5 text-xs font-extrabold text-white"
                  style={{
                    backgroundColor: activeThemeSpec.royalPurple,
                    fontFamily: getFontFamilyStackCss(bodyFont),
                  }}
                >
                  {partnerCtaLabel.trim() || 'انضم كشريك نجاح'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/12">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="appearance-save-draft-btn"
              disabled={busy !== null}
              onClick={() => void handleSaveDraft()}
            >
              <Save className="h-3.5 w-3.5" />
              {busy === 'draft' ? 'جاري الحفظ...' : 'حفظ كمسودة'}
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="appearance-publish-btn"
              disabled={busy !== null}
              onClick={() => void handlePublish()}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy === 'publish' ? 'جاري النشر...' : 'نشر للزوار'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="appearance-reset-btn"
              disabled={busy !== null}
              onClick={() => void handleResetDefaults()}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              استعادة الافتراضي
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
