'use client';

import { SelectInput, TextInput } from '@/components/ui/FormControls';
import { applyEditorialLinkDestination, resolveEditorialHref } from '@bosla/shared';
import React, { useEffect, useState } from 'react';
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
  type BoslaLocale,
  type BoslaThemePresetId,
  type BoslaUploadedFontSpec,
  DEFAULT_BOSLA_TYPOGRAPHY,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { buildCustomFontFaceCss, getFontFamilyStackCss } from '@/lib/bosla-fonts';
import { BoslaCustomFontManager } from '@/components/live-editor/BoslaCustomFontManager';
import {
  Badge,
  Button,
  Card,
  Field,
} from '@/components/ui/primitives';

export function AdminAppearanceSettingsCard() {
  const { pushToast } = useAuth();
  const { locale, isEn, formatNumber, formatApiError } = useI18n();
  const { setPreviewAppearance, resetPreviewAppearance, reloadPublicLiveLayout } =
    useBoslaLiveTheme();
  const [targetLocale, setTargetLocale] = useState<BoslaLocale>(locale === 'en' ? 'en' : 'ar');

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
  const [customHeadingFont, setCustomHeadingFont] = useState<BoslaUploadedFontSpec | null>(null);
  const [customBodyFont, setCustomBodyFont] = useState<BoslaUploadedFontSpec | null>(null);
  const [headingScale, setHeadingScale] = useState<BoslaHeadingScale>(
    DEFAULT_BOSLA_TYPOGRAPHY.headingScale,
  );
  const [presetId, setPresetId] = useState<BoslaThemePresetId>('bosla-navy-royal');

  const [partnerCtaLabel, setPartnerCtaLabel] = useState('انضم كشريك نجاح');
  const [partnerCtaHref, setPartnerCtaHref] = useState('/partner-apply');

  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    const loadState = async () => {
      setLoadFailed(false);
      setLoading(true);
      try {
        const res = await apiFetch<any>(
          `/admin/live-editor/state?pageKey=home&locale=${targetLocale}`,
        );
        if (!current) return;
        const cfg = res?.draftConfig ?? res?.publishedConfig ?? {};
        setRawDraftConfig(cfg);
        setBaseVersion(res?.currentDraftVersion ?? res?.publishedVersion ?? 1);
        setHasDraftChanges(Boolean(res?.hasUnpublishedChanges));

        const typo = resolveBoslaTypographyConfig(cfg?.typography);
        const theme = resolveBoslaThemeConfig(cfg?.theme);
        setHeadingFont(typo.headingFont);
        setBodyFont(typo.bodyFont);
        setCustomHeadingFont(typo.customHeadingFont ?? null);
        setCustomBodyFont(typo.customBodyFont ?? null);
        setHeadingScale(typo.headingScale);
        setPresetId(theme.presetId);

        const partnersObj = !Array.isArray(cfg?.partners) ? cfg?.partners : null;
        setPartnerCtaLabel(
          targetLocale === 'en'
            ? partnersObj?.ctaLabelEn || partnersObj?.ctaLabelAr || 'Join as Partner'
            : partnersObj?.ctaLabelAr || 'انضم كشريك نجاح',
        );
        setPartnerCtaHref(resolveEditorialHref(cfg, 'footer.partnerApply', targetLocale, partnersObj?.ctaHref || '/partner-apply'));
      } catch {
        if (current) setLoadFailed(true);
      } finally {
        if (current) setLoading(false);
      }
    };
    void loadState();
    return () => { current = false; };
  }, [targetLocale, retry]);

  const unavailable = loading || loadFailed || busy !== null;

  const activeHeadingSpec = BOSLA_FONT_CATALOG[headingFont];
  const activeBodySpec = BOSLA_FONT_CATALOG[bodyFont];
  const activeThemeSpec = BOSLA_THEME_PRESETS[presetId];

  const buildNextConfig = (overrides?: {
    h?: BoslaFontKey;
    b?: BoslaFontKey;
    ch?: BoslaUploadedFontSpec | null;
    cb?: BoslaUploadedFontSpec | null;
    s?: BoslaHeadingScale;
    p?: BoslaThemePresetId;
    label?: string;
    href?: string;
  }) => {
    const h = overrides?.h ?? headingFont;
    const b = overrides?.b ?? bodyFont;
    const ch = overrides && 'ch' in overrides ? overrides.ch : customHeadingFont;
    const cb = overrides && 'cb' in overrides ? overrides.cb : customBodyFont;
    const s = overrides?.s ?? headingScale;
    const p = overrides?.p ?? presetId;
    const preset = BOSLA_THEME_PRESETS[p];
    const partnersObj = !Array.isArray(rawDraftConfig?.partners)
      ? rawDraftConfig?.partners || {}
      : {};
    const href = (overrides?.href ?? partnerCtaHref).trim() || '/partner-apply';
    const previousHref = resolveEditorialHref(rawDraftConfig, 'footer.partnerApply', targetLocale, '/partner-apply');
    const config = href === previousHref ? rawDraftConfig
      : applyEditorialLinkDestination(rawDraftConfig, 'footer.partnerApply', href, targetLocale);
    return {
      ...config,
      typography: {
        headingFont: h,
        bodyFont: b,
        headingScale: s,
        customHeadingFont: ch ?? null,
        customBodyFont: cb ?? null,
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
        ...partnersObj,
        visible: partnersObj.visible ?? true,
        ...(targetLocale === 'en'
          ? {
              ctaLabelEn: (overrides?.label ?? partnerCtaLabel).trim() || 'Join as Partner',
            }
          : {
              titleAr: partnersObj.titleAr || 'شركاؤنا في التدريب وقطاع الأعمال',
              subtitleAr:
                partnersObj.subtitleAr ||
                'مؤسسات وشركات رائدة تثق في مخرجات بوصلة التطبيقية.',
              ctaLabelAr: (overrides?.label ?? partnerCtaLabel).trim() || 'انضم كشريك نجاح',
            }),
        ctaHref: href,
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
          locale: targetLocale,
          baseVersion,
          syncSharedChrome: true,
          summaryAr: 'تحديث خطوط الهوية ومظهر الموقع وزر الشراكة (مسودة)',
          config: nextCfg,
        }),
      });
      setRawDraftConfig(res?.draft?.config ?? nextCfg);
      setBaseVersion(res?.currentDraftVersion ?? res?.draft?.versionNumber ?? baseVersion);
      setHasDraftChanges(true);
      setPreviewAppearance(nextCfg.typography, nextCfg.theme);
      pushToast(
        isEn
          ? 'Draft saved and ready to preview before publishing'
          : 'تم حفظ المسودة ويمكن معاينتها قبل النشر للزوار',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to save appearance draft' : 'تعذر حفظ مسودة المظهر والخطوط'),
        'error',
      );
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
          locale: targetLocale,
          baseVersion,
          syncSharedChrome: true,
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
          locale: targetLocale,
          baseVersion: currentVer,
          publishShared: true,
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
      await reloadPublicLiveLayout('home', targetLocale);
      pushToast(
        isEn
          ? 'Typography & brand settings published to visitors'
          : 'تم نشر إعدادات الخطوط والهوية للزوار بنجاح',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to publish appearance settings' : 'تعذر نشر إعدادات المظهر'),
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleResetDefaults = async () => {
    setHeadingFont('IBM_PLEX_SANS_ARABIC');
    setBodyFont('IBM_PLEX_SANS_ARABIC');
    setCustomHeadingFont(null);
    setCustomBodyFont(null);
    setHeadingScale('standard');
    setPresetId('bosla-navy-royal');
    setPartnerCtaLabel(targetLocale === 'en' ? 'Join as Partner' : 'انضم كشريك نجاح');
    setPartnerCtaHref('/partner-apply');
    setBusy('reset');
    try {
      const resetCfg = buildNextConfig({
        h: 'IBM_PLEX_SANS_ARABIC',
        b: 'IBM_PLEX_SANS_ARABIC',
        ch: null,
        cb: null,
        s: 'standard',
        p: 'bosla-navy-royal',
        label: targetLocale === 'en' ? 'Join as Partner' : 'انضم كشريك نجاح',
        href: '/partner-apply',
      });
      const draftRes = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          locale: targetLocale,
          baseVersion,
          syncSharedChrome: true,
          summaryAr: 'استعادة الخطوط والهوية الافتراضية (IBM Plex Sans Arabic)',
          config: resetCfg,
        }),
      });
      const ver = draftRes?.currentDraftVersion ?? baseVersion;
      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          locale: targetLocale,
          baseVersion: ver,
          publishShared: true,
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
      await reloadPublicLiveLayout('home', targetLocale);
      pushToast(
        isEn
          ? 'Restored default typography (IBM Plex Sans Arabic) & brand palette'
          : 'تمت استعادة الخط الافتراضي (IBM Plex Sans Arabic) والألوان الرسمية',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to restore defaults' : 'تعذر استعادة الإعدادات الافتراضية'),
        'error',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card
      data-testid="admin-appearance-typography-card"
      className="p-6 space-y-6 border-bosla-line"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-bosla-line pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-bosla-ink flex items-center gap-2">
              <Type className="h-5 w-5 text-[var(--bosla-accent)]" />
              {isEn
                ? 'Appearance, Typography & Partner CTA Destination'
                : 'المظهر، الخطوط المعتمدة، ووجهة الشراكة'}
            </h2>
            {hasDraftChanges ? (
              <Badge tone="warning">{isEn ? 'Unpublished Draft' : 'مسودة غير منشورة'}</Badge>
            ) : (
              <Badge tone="success">{isEn ? 'Synced & Live' : 'متزامن ومنشور'}</Badge>
            )}
          </div>
          <p className="text-xs text-bosla-muted">
            {isEn
              ? 'Only the selected font weights load for public visitors, while the admin dashboard preserves its dedicated operational typography.'
              : 'يتم تحميل أوزان الخط المختار فقط لزوار الموقع العام، بينما تحافظ لوحة الإدارة على خطها التشغيلي المستقل.'}
          </p>
        </div>

        <a
          href="/?liveEdit=1"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--bosla-accent)]/40 bg-[var(--bosla-brand-soft)] px-4 text-xs font-extrabold text-[var(--bosla-accent)] hover:bg-[#5E22DC] hover:text-white transition-colors"
        >
          <Sparkles className="h-4 w-4" />
          <span>{isEn ? 'Open Live Visual Site Editor' : 'فتح المحرر البصري فوق الموقع'}</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {loadFailed && <div role="alert" className="flex items-center gap-3 text-sm">
        {isEn ? 'Could not load appearance settings.' : 'تعذر تحميل إعدادات المظهر.'}
        <Button type="button" variant="outline" onClick={() => setRetry(n => n + 1)}>
          {isEn ? 'Retry' : 'إعادة المحاولة'}
        </Button>
      </div>}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] px-3 py-2">
            <span className="text-xs font-extrabold text-bosla-ink">
              {isEn ? 'Interface Language Target:' : 'لغة الواجهة المستهدفة:'}
            </span>
            <div className="inline-flex rounded-lg border border-bosla-line bg-[var(--bosla-bg-surface)] p-0.5 text-xs font-bold">
              <button
                type="button"
                data-testid="appearance-locale-ar-btn"
                disabled={busy !== null}
                onClick={() => {
                  if (targetLocale !== 'ar') {
                    setLoading(true);
                    setTargetLocale('ar');
                  }
                }}
                className={`rounded-md px-3 py-1 transition ${
                  targetLocale === 'ar'
                    ? 'bg-[#5E22DC] text-white'
                    : 'text-bosla-muted hover:text-bosla-ink'
                }`}
              >
                العربية (AR)
              </button>
              <button
                type="button"
                data-testid="appearance-locale-en-btn"
                disabled={busy !== null}
                onClick={() => {
                  if (targetLocale !== 'en') {
                    setLoading(true);
                    setTargetLocale('en');
                  }
                }}
                className={`rounded-md px-3 py-1 transition ${
                  targetLocale === 'en'
                    ? 'bg-[#5E22DC] text-white'
                    : 'text-bosla-muted hover:text-bosla-ink'
                }`}
              >
                English (EN)
              </button>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              id="app-heading-font"
              label={isEn ? 'Headings Font Family' : 'خط العناوين الرئيسية (Headings)'}
            >
              <SelectInput
                id="app-heading-font"
                data-testid="appearance-heading-font-select"
                value={headingFont}
                disabled={unavailable}
                onChange={(e) => { setHeadingFont(e.target.value as BoslaFontKey); setCustomHeadingFont(null); }}
              >
                {BOSLA_FONT_OPTIONS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {isEn ? f.familyName : f.labelAr}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field id="app-body-font" label={isEn ? 'Body Text Font Family' : 'خط النصوص والفقرات (Body)'}>
              <SelectInput
                id="app-body-font"
                data-testid="appearance-body-font-select"
                value={bodyFont}
                disabled={unavailable}
                onChange={(e) => { setBodyFont(e.target.value as BoslaFontKey); setCustomBodyFont(null); }}
              >
                {BOSLA_FONT_OPTIONS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {isEn ? f.familyName : f.labelAr}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field id="app-heading-scale" label={isEn ? 'Heading Size Scale' : 'مقياس حجم العناوين'}>
              <SelectInput
                id="app-heading-scale"
                value={headingScale}
                disabled={unavailable}
                onChange={(e) => setHeadingScale(e.target.value as BoslaHeadingScale)}
              >
                <option value="compact">
                  {isEn ? `Compact & Balanced (${formatNumber(93)}%)` : 'مكثّف ومتوازن (93%)'}
                </option>
                <option value="standard">
                  {isEn ? `Standard (${formatNumber(100)}%)` : 'قياسي معتمد (100%)'}
                </option>
                <option value="expressive">
                  {isEn ? `Bold & Expressive (${formatNumber(107)}%)` : 'بارز وعريض (107%)'}
                </option>
              </SelectInput>
            </Field>

            <Field
              id="app-theme-preset"
              label={isEn ? 'Public Brand Palette Preset' : 'لوحة ألوان الهوية الكحلية'}
            >
              <SelectInput
                id="app-theme-preset"
                value={presetId}
                disabled={unavailable}
                onChange={(e) => setPresetId(e.target.value as BoslaThemePresetId)}
              >
                {BOSLA_THEME_PRESET_IDS.map((pid) => (
                  <option key={pid} value={pid}>
                    {BOSLA_THEME_PRESETS[pid].labelAr}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          <BoslaCustomFontManager
            locale={locale}
            customHeadingFont={customHeadingFont}
            customBodyFont={customBodyFont}
            onSelectCustomFonts={(next) => {
              if ('customHeadingFont' in next) setCustomHeadingFont(next.customHeadingFont ?? null);
              if ('customBodyFont' in next) setCustomBodyFont(next.customBodyFont ?? null);
            }}
          />

          {/* Partner CTA quick configuration */}
          <div className="rounded-2xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 space-y-3">
            <p className="text-xs font-extrabold text-[var(--bosla-accent)] flex items-center gap-1.5">
              <Handshake className="h-4 w-4" />
              {isEn
                ? 'Homepage "Become a Success Partner" CTA Settings'
                : 'إعدادات زر «انضم كشريك نجاح» في الرئيسية'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="app-partner-label" label={isEn ? 'Button Label (AR)' : 'نص الزر'}>
                <TextInput
                  id="app-partner-label"
                  value={partnerCtaLabel}
                  onChange={(e) => setPartnerCtaLabel(e.target.value)}
                  placeholder="انضم كشريك نجاح"
                />
              </Field>
              <Field
                id="app-partner-href"
                label={isEn ? 'Destination URL or Path' : 'وجهة الزر (مسار داخلي أو رابط رسمي)'}
                hint={
                  isEn
                    ? 'Default: /partner-apply (or external URL / /contact / WhatsApp)'
                    : 'الافتراضي: /partner-apply (يمكن تعديله لرابط خارجي أو /contact أو واتساب)'
                }
              >
                <TextInput
                  id="app-partner-href"
                  dir="ltr"
                  value={partnerCtaHref}
                  onChange={(e) => setPartnerCtaHref(e.target.value)}
                  placeholder="/partner-apply"
                />
              </Field>
            </div>
            {(!partnerCtaHref.trim() || partnerCtaHref.trim() === '#') && (
              <p className="text-xs font-bold text-[var(--bosla-status-warning)]">
                {isEn
                  ? 'Notice: No valid destination is entered — fake # anchors are blocked. Enter a valid path or URL.'
                  : 'تنبيه: لم يتم تحديد وجهة رابط فعلية — لن يتم ربط الزر بـ # وهمية، أدخل مساراً أو رابطاً صالحاً.'}
              </p>
            )}
          </div>
        </div>

        {/* Live Bidirectional Ar/En Specimen Preview (Isolated Dark Public Storefront Palette) */}
        <div
          className="bosla-preserve-dark lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl border border-[#EDEDFD]/16 p-5"
          style={{
            backgroundColor: activeThemeSpec.deepNavy,
            color: activeThemeSpec.softWhite,
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-3">
              <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
                <Palette className="h-4 w-4" />
                {isEn ? 'Live Storefront Preview (AR / EN)' : 'معاينة حية (عربي / English)'}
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
              className="bosla-preserve-dark rounded-xl p-4 space-y-2.5 border border-white/12"
              style={{ backgroundColor: activeThemeSpec.surfaceNavy }}
            >
              {(customHeadingFont || customBodyFont) && (
                <style
                  dangerouslySetInnerHTML={{
                    __html: buildCustomFontFaceCss({
                      headingFont,
                      bodyFont,
                      headingScale,
                      customHeadingFont,
                      customBodyFont,
                    }),
                  }}
                />
              )}
              <p className="text-[11px] font-bold text-[#D8CEFF]">
                {isEn ? 'Headings: ' : 'العناوين: '}
                {customHeadingFont?.displayName || activeHeadingSpec.familyName} •{' '}
                {isEn ? 'Body: ' : 'النصوص: '}
                {customBodyFont?.displayName || activeBodySpec.familyName}
              </p>
              <h3
                className="text-lg sm:text-xl font-black text-white leading-snug"
                style={{ fontFamily: getFontFamilyStackCss(headingFont, customHeadingFont) }}
              >
                {activeHeadingSpec.sampleAr}
              </h3>
              <p
                dir="ltr"
                className="text-xs font-semibold text-[#D8CEFF]"
                style={{ fontFamily: getFontFamilyStackCss(headingFont, customHeadingFont) }}
              >
                {activeHeadingSpec.sampleEn}
              </p>
              <p
                className="text-xs leading-relaxed text-[#C2C9EC] pt-1"
                style={{ fontFamily: getFontFamilyStackCss(bodyFont, customBodyFont) }}
              >
                {activeBodySpec.descriptionAr}{' '}
                {isEn
                  ? 'Metrics: 100% — 24 Applied Courses.'
                  : 'أرقام قياس الأداء: 100% — 24 كورس تطبيقي.'}
              </p>
              <div className="pt-2">
                <span
                  className="inline-flex items-center rounded-lg px-3.5 py-1.5 text-xs font-extrabold text-white"
                  style={{
                    backgroundColor: activeThemeSpec.royalPurple,
                    fontFamily: getFontFamilyStackCss(bodyFont, customBodyFont),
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
              disabled={unavailable}
              onClick={() => void handleSaveDraft()}
              className="border-white/25 text-white hover:bg-white/10"
            >
              <Save className="h-3.5 w-3.5" />
              {busy === 'draft'
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : isEn
                  ? 'Save Draft'
                  : 'حفظ كمسودة'}
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="appearance-publish-btn"
              disabled={unavailable}
              onClick={() => void handlePublish()}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy === 'publish'
                ? isEn
                  ? 'Publishing...'
                  : 'جاري النشر...'
                : isEn
                  ? 'Publish Live'
                  : 'نشر للزوار'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="appearance-reset-btn"
              disabled={unavailable}
              onClick={() => void handleResetDefaults()}
              className="text-[#D8CEFF] hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? 'Reset Defaults' : 'استعادة الافتراضي'}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
