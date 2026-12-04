'use client';

import React, { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Loader2,
  Pencil,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  type BilingualMuseAssistantSettings,
  DEFAULT_MUSE_ASSISTANT_SETTINGS,
  DEFAULT_MUSE_ASSISTANT_URL,
  type MuseAssistantLocaleConfig,
  validateMuseAssistantUrl,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
} from '@/components/ui/primitives';

export function AdminMuseAssistantSettingsCard() {
  const uid = useId();
  const { pushToast } = useAuth();
  const { isEn } = useI18n();
  const { reloadPublicLiveLayout } = useBoslaLiveTheme();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'success' | 'danger' | 'info'>('info');
  const [settings, setSettings] = useState<BilingualMuseAssistantSettings>(
    DEFAULT_MUSE_ASSISTANT_SETTINGS,
  );
  const [noticeText, setNoticeText] = useState('');

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        settings?: BilingualMuseAssistantSettings;
        embedNoticeAr?: string;
        embedNoticeEn?: string;
      }>('/admin/settings/assistant');
      if (res?.settings) {
        setSettings(res.settings);
      }
      setNoticeText(
        isEn
          ? res?.embedNoticeEn || ''
          : res?.embedNoticeAr || '',
      );
    } catch {
      // Keep safe defaults on transient failure
    } finally {
      setLoading(false);
    }
  }, [isEn]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const updateLocaleField = <K extends keyof MuseAssistantLocaleConfig>(
    loc: 'ar' | 'en',
    field: K,
    val: MuseAssistantLocaleConfig[K],
  ) => {
    setSettings((prev) => ({
      ...prev,
      [loc]: {
        ...prev[loc],
        [field]: val,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    for (const loc of ['ar', 'en'] as const) {
      const urlCheck = validateMuseAssistantUrl(settings[loc].museUrl);
      if (!urlCheck.valid) {
        const msg =
          (loc === 'ar' ? (isEn ? '[Arabic] ' : '[العربية] ') : isEn ? '[English] ' : '[الإنجليزية] ') +
          (isEn ? urlCheck.errorEn : urlCheck.errorAr);
        setStatusTone('danger');
        setStatusMessage(msg);
        pushToast(msg, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await apiFetch<{ settings: BilingualMuseAssistantSettings }>(
        '/admin/settings/assistant',
        {
          method: 'PUT',
          body: JSON.stringify(settings),
        },
      );
      if (saved?.settings) {
        setSettings(saved.settings);
      }
      await reloadPublicLiveLayout().catch(() => {});
      const okMsg = isEn
        ? 'Ask Sara (Muse AI) settings saved for Arabic & English.'
        : 'تم حفظ إعدادات مساعد «اسأل سارة» للنسختين العربية والإنجليزية بنجاح.';
      setStatusTone('success');
      setStatusMessage(okMsg);
      pushToast(okMsg, 'success');
    } catch (err: any) {
      const errMsg =
        err?.message ||
        (isEn ? 'Failed to save assistant settings' : 'تعذر حفظ إعدادات المساعد');
      setStatusTone('danger');
      setStatusMessage(errMsg);
      pushToast(errMsg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderLocalePanel = (loc: 'ar' | 'en') => {
    const cfg = settings[loc];
    const urlCheck = validateMuseAssistantUrl(cfg.museUrl);
    const titleLabel =
      loc === 'ar'
        ? isEn
          ? 'Arabic Version (ar)'
          : 'إعدادات النسخة العربية (ar)'
        : isEn
          ? 'English Version (en)'
          : 'إعدادات النسخة الإنجليزية (en)';

    return (
      <fieldset
        key={loc}
        data-testid={`admin-muse-fieldset-${loc}`}
        className="space-y-4 rounded-2xl border border-bosla-line bg-bosla-abyss/40 p-4 sm:p-5"
      >
        <legend className="px-2 text-xs font-extrabold text-bosla-ink flex items-center gap-2">
          <span>{titleLabel}</span>
          <Badge tone={cfg.enabled ? 'success' : 'neutral'}>
            {cfg.enabled
              ? isEn
                ? 'Visible'
                : 'ظاهر'
              : isEn
                ? 'Hidden'
                : 'مخفي'}
          </Badge>
        </legend>

        <label className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-surface px-3.5 py-2.5 cursor-pointer">
          <div>
            <p className="text-xs font-extrabold text-bosla-ink">
              {loc === 'ar'
                ? isEn
                  ? 'Enable Assistant in Arabic'
                  : 'تفعيل المساعد في النسخة العربية'
                : isEn
                  ? 'Enable Assistant in English'
                  : 'تفعيل المساعد في النسخة الإنجليزية'}
            </p>
            <p className="text-[11px] text-bosla-muted">
              {isEn
                ? 'When off, hides header/mobile links and disables the /ask-sara frame in this language.'
                : 'عند الإيقاف يُخفى الزر ويُمنع تحميل الإطار في هذه اللغة عند زيارة /ask-sara.'}
            </p>
          </div>
          <input
            type="checkbox"
            data-testid={`muse-enable-${loc}`}
            checked={cfg.enabled}
            onChange={(e) => updateLocaleField(loc, 'enabled', e.target.checked)}
            className="h-4 w-4 accent-bosla-primary shrink-0"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id={`${uid}-${loc}-btn`}
            label={isEn ? 'Navigation Button Label' : 'نص الزر في التنقل والموبايل'}
          >
            <input
              id={`${uid}-${loc}-btn`}
              data-testid={`muse-button-label-${loc}`}
              dir={loc === 'en' ? 'ltr' : 'rtl'}
              maxLength={60}
              className={inputClassName}
              value={cfg.buttonLabel}
              onChange={(e) => updateLocaleField(loc, 'buttonLabel', e.target.value)}
              required
            />
          </Field>

          <Field
            id={`${uid}-${loc}-title`}
            label={isEn ? '/ask-sara Page Title' : 'عنوان صفحة \u2066/ask-sara\u2069'}
          >
            <input
              id={`${uid}-${loc}-title`}
              data-testid={`muse-page-title-${loc}`}
              dir={loc === 'en' ? 'ltr' : 'rtl'}
              maxLength={120}
              className={inputClassName}
              value={cfg.pageTitle}
              onChange={(e) => updateLocaleField(loc, 'pageTitle', e.target.value)}
              required
            />
          </Field>
        </div>

        <Field
          id={`${uid}-${loc}-url`}
          label={
            isEn
              ? 'Muse Assistant Share / Embed URL (HTTPS on muse.ai only)'
              : 'رابط مساعد Muse (HTTPS على نطاق muse.ai فقط — بدون HTML أو API Key)'
          }
          hint={
            urlCheck.valid
              ? isEn
                ? 'Valid HTTPS muse.ai URL.'
                : 'رابط HTTPS معتمد على نطاق muse.ai.'
              : isEn
                ? urlCheck.errorEn
                : urlCheck.errorAr
          }
        >
          <input
            id={`${uid}-${loc}-url`}
            data-testid={`muse-url-${loc}`}
            type="url"
            dir="ltr"
            spellCheck={false}
            placeholder={DEFAULT_MUSE_ASSISTANT_URL}
            className={`${inputClassName} font-mono text-xs ${
              urlCheck.valid ? '' : 'border-bosla-danger'
            }`}
            value={cfg.museUrl}
            onChange={(e) => updateLocaleField(loc, 'museUrl', e.target.value)}
            required
          />
        </Field>

        <fieldset className="rounded-xl border border-bosla-line bg-bosla-surface p-3 space-y-2">
          <legend className="px-1.5 text-[11px] font-bold text-bosla-muted">
            {isEn ? 'Display Mode' : 'طريقة العرض عند الضغط على الزر'}
          </legend>
          <div className="flex flex-col sm:flex-row gap-3">
            <label className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
              <input
                type="radio"
                name={`${uid}-${loc}-mode`}
                data-testid={`muse-mode-newtab-${loc}`}
                checked={cfg.displayMode === 'NEW_TAB'}
                onChange={() => updateLocaleField(loc, 'displayMode', 'NEW_TAB')}
                className="accent-bosla-primary"
              />
              <span>
                {isEn
                  ? 'Open directly in a new tab (recommended for /s/ links)'
                  : 'فتح في نافذة جديدة مباشرة (موصى به لرابط المشاركة)'}
              </span>
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
              <input
                type="radio"
                name={`${uid}-${loc}-mode`}
                data-testid={`muse-mode-embed-${loc}`}
                checked={cfg.displayMode === 'EMBED'}
                onChange={() => updateLocaleField(loc, 'displayMode', 'EMBED')}
                className="accent-bosla-primary"
              />
              <span>
                {isEn ? (
                  <>
                    Embed inside <bdi dir="ltr">/ask-sara</bdi> page (requires embeddable Muse URL)
                  </>
                ) : (
                  <>
                    عرض داخل صفحة بوصلة (<bdi dir="ltr">/ask-sara</bdi>)
                  </>
                )}
              </span>
            </label>
          </div>
        </fieldset>
      </fieldset>
    );
  };

  return (
    <Card
      id="muse-assistant"
      className="p-6 space-y-5"
      data-testid="admin-muse-assistant-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-bosla-primary" aria-hidden="true" />
            <span>
              {isEn
                ? 'Muse AI Assistant — Ask Sara (/ask-sara)'
                : 'مساعد Muse AI — «اسأل سارة» (/ask-sara)'}
            </span>
          </h2>
          <p className="text-xs text-bosla-muted">
            {isEn
              ? 'Manage the "Ask Sara" navigation entry, Muse HTTPS URL, display mode, and visibility independently for Arabic and English.'
              : 'تحكّم في تفعيل «اسأل سارة» ورابط Muse وطريقة العرض والنصوص بشكل مستقل للعربية والإنجليزية دون تعديل كود أو إعادة نشر.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/ask-sara"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-bosla-line bg-bosla-surface px-3 py-1.5 text-xs font-bold text-bosla-ink hover:border-bosla-primary"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? 'Open /ask-sara' : 'معاينة /ask-sara'}</span>
          </Link>
          <Link
            href="/ask-sara?liveEdit=1"
            className="inline-flex items-center gap-1.5 rounded-xl border border-bosla-line bg-bosla-surface px-3 py-1.5 text-xs font-bold text-bosla-ink hover:border-bosla-primary"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? 'Edit in Live Editor' : 'تحرير من المحرر المباشر'}</span>
          </Link>
        </div>
      </div>

      <AlertBanner tone="info">
        <div className="flex items-start gap-2 text-xs leading-relaxed">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p>
              {noticeText ||
                (isEn
                  ? 'Muse share URLs (/s/...) block cross-site iframes via frame-ancestors; direct new-tab launch works seamlessly. Internal embedding requires an official embeddable URL from Muse.'
                  : 'ملاحظة: رابط المشاركة الحالي على Muse يمنع التضمين داخل iframe عبر ترويسة frame-ancestors، بينما يعمل الفتح المباشر في نافذة جديدة بالكامل. كما لا يرسل بوصلة أي بيانات طالب أو بريد أو كورس إلى Muse.')}
            </p>
            <p className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Privacy: Subscriber-only restriction (if needed later) must be enabled inside Muse settings because share links are external URLs.'
                  : 'الخصوصية: في حال تقرر مستقبلاً قصر المحادثة على المشتركين فقط، يجب تفعيل التحكم بالوصول من داخل إعدادات Muse نفسها.'}
              </span>
            </p>
          </div>
        </div>
      </AlertBanner>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-bosla-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{isEn ? 'Loading assistant settings...' : 'جاري تحميل إعدادات المساعد...'}</span>
        </div>
      ) : (
        <form onSubmit={handleSave} noValidate className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            {renderLocalePanel('ar')}
            {renderLocalePanel('en')}
          </div>

          {statusMessage && (
            <div role="status" aria-live="polite" data-testid="muse-save-status">
              <AlertBanner tone={statusTone}>{statusMessage}</AlertBanner>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                disabled={saving}
                data-testid="muse-settings-save-btn"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isEn ? 'Save Assistant Settings' : 'حفظ إعدادات المساعد'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    en: {
                      ...prev.en,
                      museUrl: prev.ar.museUrl,
                      displayMode: prev.ar.displayMode,
                    },
                  }))
                }
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isEn ? 'Copy AR URL & mode to EN' : 'نسخ رابط وطريقة عرض العربية للإنجليزية'}
                </span>
              </Button>
            </div>
          </div>
        </form>
      )}
    </Card>
  );
}
