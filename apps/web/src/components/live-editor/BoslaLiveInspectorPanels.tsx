'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  Users,
} from 'lucide-react';
import {
  applyEditorialLinkDestination,
  BOSLA_ALLOWED_ACCENTS,
  BOSLA_FONT_CATALOG,
  BOSLA_FONT_OPTIONS,
  BOSLA_THEME_PRESET_IDS,
  BOSLA_THEME_PRESETS,
  DEFAULT_MUSE_ASSISTANT_SETTINGS,
  DEFAULT_MUSE_ASSISTANT_URL,
  formatBoslaPolicyBody,
  getBoslaPolicySpec,
  isBoslaPolicySlug,
  LIVE_EDITOR_TEXT_LIMITS,
  LIVE_SECTION_TEMPLATE_REGISTRY,
  resolveEditorialLinkState,
  restoreEditorialLinkDefault,
  type BoslaFontKey,
  type BoslaHeadingScale,
  type BoslaLocale,
  type I18nOverrideScope,
  type LiveSectionType,
  validateMuseAssistantUrl,
} from '@bosla/shared';
import { apiFetch, API_BASE_URL, ensureCsrfToken } from '@/lib/api';
import { getFontFamilyStackCss } from '@/lib/bosla-fonts';
import { useI18n } from '@/i18n/I18nProvider';
import {
  BilingualTextField,
  CustomSectionInspector,
  ModularSectionsManager,
} from './LiveEditorBilingualControls';
import { LivePageTextsInspector } from './LivePageTextsInspector';
import { LinkDestinationEditor } from './LinkDestinationEditor';
import { BoslaCustomFontManager } from './BoslaCustomFontManager';
import { LiveHeaderNavManager } from './LiveHeaderNavManager';

export type InspectorAreaKey =
  | 'texts'
  | 'hero'
  | 'header'
  | 'sections'
  | 'section_item'
  | 'appearance'
  | 'courses'
  | 'trainers'
  | 'pricing'
  | 'testimonials'
  | 'partners'
  | 'faqs'
  | 'contact'
  | 'footer'
  | 'page'
  | 'history';

const fieldCls =
  'w-full min-h-[40px] rounded-xl border border-white/15 bg-[#080F3A] px-3 py-2 text-xs text-[#EDEDFD] placeholder:text-[#9CA7D6] focus:border-[#D8CEFF] focus:outline-none';

const selectCls =
  'w-full min-h-[40px] rounded-xl border border-white/15 bg-[#080F3A] px-3 py-2 text-xs font-semibold text-[#EDEDFD] focus:border-[#D8CEFF] focus:outline-none';

export async function uploadLiveEditorImage(file: File): Promise<string> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  const csrf = await ensureCsrfToken();
  const res = await fetch(`${API_BASE_URL}/instructor/media/images`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
    },
    body: JSON.stringify({
      filename: file.name,
      base64Data,
    }),
  });
  if (!res.ok) {
    throw new Error('تعذر رفع الصورة إلى الخادم');
  }
  const json = await res.json();
  const url = json?.data?.url ?? json?.url;
  if (!url) throw new Error('لم يُرجع الخادم رابط الصورة');
  return url;
}

export function BoslaLiveInspectorPanels({
  activeArea,
  pageKey,
  contentLocale = 'ar',
  selectedSectionId = null,
  showHiddenInEditor = false,
  onToggleShowHiddenInEditor,
  onSelectSection,
  draftConfig,
  updateDraft,
  stateData,
  trainersList,
  cmsPartners,
  cmsTestimonials,
  cmsFaqs,
  onReloadAdminSources,
  onRollbackRevision,
  rollingBackId,
  onSetI18nOverride,
  onClearI18nOverride,
  templateKey = null,
  onRequestCopyFromOtherLocale,
  copyingLocale,
  pushToast,
}: {
  activeArea: InspectorAreaKey;
  pageKey: string;
  contentLocale?: BoslaLocale;
  selectedSectionId?: string | null;
  showHiddenInEditor?: boolean;
  onToggleShowHiddenInEditor?: (next: boolean) => void;
  onSelectSection?: (secId: string, targetTab?: InspectorAreaKey) => void;
  onScrollPreviewToSection?: (secId: string) => void;
  draftConfig: any;
  updateDraft: (updater: (prev: any) => any) => void;
  stateData: any;
  trainersList: any[];
  cmsPartners: any[];
  cmsTestimonials: any[];
  cmsFaqs: any[];
  onReloadAdminSources: () => Promise<void>;
  onRollbackRevision: (revisionId: string) => Promise<void>;
  rollingBackId: string | null;
  onSetI18nOverride?: (key: string, value: string, scope: I18nOverrideScope) => void;
  onClearI18nOverride?: (key: string, scope: I18nOverrideScope | 'both') => void;
  templateKey?: string | null;
  onRequestCopyFromOtherLocale?: () => void;
  copyingLocale?: boolean;
  pushToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const { locale: uiLocale, tUi, formatEgp, formatNumber } = useI18n();
  const isEn = uiLocale === 'en';
  const t = tUi;
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [savingSource, setSavingSource] = useState<string | null>(null);

  // Trainer source inline edit state
  const [editingTrainerId, setEditingTrainerId] = useState<string | null>(null);
  const [trainerDraft, setTrainerDraft] = useState<{
    fullName: string;
    headlineAr: string;
    bioAr: string;
    avatarUrl: string;
  }>({ fullName: '', headlineAr: '', bioAr: '', avatarUrl: '' });

  // Quick Add Partner / Testimonial / FAQ forms
  const [newPartner, setNewPartner] = useState({ nameAr: '', websiteUrl: '', logoUrl: '', descriptionAr: '' });
  const [newTestimonial, setNewTestimonial] = useState({ studentNameAr: '', roleTitleAr: '', quoteAr: '' });
  const [newFaq, setNewFaq] = useState({ questionAr: '', answerAr: '' });

  const handleImageUpload = async (
    file: File | null,
    key: string,
    onDone: (url: string) => Promise<void> | void,
  ) => {
    if (!file) return;
    setUploadingKey(key);
    try {
      const url = await uploadLiveEditorImage(file);
      await onDone(url);
      pushToast('تم رفع الصورة بنجاح وتحديث المعاينة الحية', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر رفع الصورة', 'error');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSaveTrainerRecord = async (userId: string) => {
    setSavingSource(`trainer:${userId}`);
    try {
      await apiFetch(`/admin/users/${userId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: trainerDraft.fullName.trim(),
          headlineAr: trainerDraft.headlineAr.trim() || null,
          bioAr: trainerDraft.bioAr.trim() || null,
          avatarUrl: trainerDraft.avatarUrl.trim() || null,
        }),
      });
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(() => {});
      await onReloadAdminSources();
      setEditingTrainerId(null);
      pushToast('تم تحديث بيانات المدرب مباشرة من مصدره الأساسي في قاعدة البيانات', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر حفظ بيانات المدرب', 'error');
    } finally {
      setSavingSource(null);
    }
  };

  const handleToggleTrainerHomepage = async (trainer: any) => {
    setSavingSource(`trainer-vis:${trainer.userId}`);
    try {
      const updated = trainersList.map((t, idx) => ({
        userId: t.userId,
        showOnHomepage:
          t.userId === trainer.userId ? !trainer.showOnHomepage : Boolean(t.showOnHomepage),
        homepageSortOrder: t.homepageSortOrder ?? idx + 1,
      }));
      await apiFetch('/admin/trainers/homepage', {
        method: 'PUT',
        body: JSON.stringify({ items: updated }),
      });
      await onReloadAdminSources();
      pushToast('تم تحديث ظهور وترتيب المدرب على الصفحة الرئيسية', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر تحديث ظهور المدرب', 'error');
    } finally {
      setSavingSource(null);
    }
  };

  const availableCourses: any[] = stateData?.availableCourses ?? [];
  const availablePlans: any[] = stateData?.availablePlans ?? [];
  const historyList: any[] = stateData?.history ?? [];

  const renderSidebarLink = (linkId: string, headingOverride?: string) => {
    const linkState = resolveEditorialLinkState(
      draftConfig,
      linkId,
      contentLocale,
      stateData?.dynamicLinkDefaults,
    );
    return (
      <LinkDestinationEditor
        key={linkId}
        linkId={linkId}
        draftConfig={draftConfig}
        contentLocale={contentLocale}
        uiIsEn={isEn}
        dynamicLinkDefaults={stateData?.dynamicLinkDefaults}
        value={linkState.currentHref}
        inputTestId={`inspector-link-input-${linkId}`}
        headingOverride={headingOverride}
        onChangeValue={(nextHref) =>
          updateDraft((prev) =>
            applyEditorialLinkDestination(
              prev,
              linkId,
              nextHref,
              contentLocale,
              stateData?.dynamicLinkDefaults,
            ),
          )
        }
        onRestoreDefault={() =>
          updateDraft(
            (prev) =>
              restoreEditorialLinkDefault(
                prev,
                linkId,
                contentLocale,
                stateData?.dynamicLinkDefaults,
              ).layout,
          )
        }
        compact
      />
    );
  };

  if (activeArea === 'texts') {
    return (
      <LivePageTextsInspector
        pageKey={pageKey}
        contentLocale={contentLocale}
        draftConfig={draftConfig}
        templateKey={templateKey}
        onSetOverride={(key, val, scope) => onSetI18nOverride?.(key, val, scope)}
        onClearOverride={(key, scope) => onClearI18nOverride?.(key, scope)}
      />
    );
  }

  if (activeArea === 'hero') {
    const hero = draftConfig?.hero ?? {};
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[#F5B94A]/30 bg-[#F5B94A]/10 px-3 py-2 text-[11px] font-bold text-[#F5B94A]">
          {t('editor.singletonLocked')}
        </div>

        <div
          data-testid="onsite-hero-locked-banner"
          className="flex items-start gap-2 rounded-xl border border-[#D8CEFF]/25 bg-[#142660] px-3 py-2.5 text-[11px] font-bold text-[#D8CEFF]"
        >
          <Lock className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-white">
              {isEn ? 'Hero Visibility Locked (Always Visible)' : 'ظهور الـ Hero مُثبّت (إلزامي)'}
            </p>
            <p className="text-[10px] font-normal text-[#C2C9EC]">
              {isEn
                ? LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonEn
                : LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonAr}
            </p>
          </div>
        </div>

        <BilingualTextField
          labelAr="الشارة العلوية (Badge)"
          labelEn="Hero Badge"
          valueAr={hero.badgeAr}
          valueEn={hero.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              hero: { ...prev.hero, ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="العنوان الرئيسي (H1)"
          labelEn="Main Headline (H1)"
          valueAr={hero.titleAr}
          valueEn={hero.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          dataTestId="onsite-hero-title-input"
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              hero: { ...prev.hero, ...(loc === 'en' ? { titleEn: val } : { titleAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="الوصف التوضيحي"
          labelEn="Hero Subtitle"
          valueAr={hero.subtitleAr}
          valueEn={hero.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={3}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              hero: { ...prev.hero, ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }) },
            }))
          }
        />

        <div className="grid gap-2.5 sm:grid-cols-2">
          <BilingualTextField
            labelAr="نص الزر الأساسي"
            labelEn="Primary CTA Label"
            valueAr={hero.primaryCtaLabelAr}
            valueEn={hero.primaryCtaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                hero: {
                  ...prev.hero,
                  ...(loc === 'en' ? { primaryCtaLabelEn: val } : { primaryCtaLabelAr: val }),
                },
              }))
            }
          />
          {renderSidebarLink('hero.primaryCta', isEn ? 'Primary CTA Destination' : 'وجهة الزر الأساسي')}
          <BilingualTextField
            labelAr="نص الزر الثانوي"
            labelEn="Secondary CTA Label"
            valueAr={hero.secondaryCtaLabelAr}
            valueEn={hero.secondaryCtaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                hero: {
                  ...prev.hero,
                  ...(loc === 'en' ? { secondaryCtaLabelEn: val } : { secondaryCtaLabelAr: val }),
                },
              }))
            }
          />
          {renderSidebarLink('hero.secondaryCta', isEn ? 'Secondary CTA Destination' : 'وجهة الزر الثانوي')}
        </div>

        <BilingualTextField
          labelAr="نص تلميح التمرير (أسفل الفيديو)"
          labelEn="Scroll Hint Copy"
          valueAr={hero.scrollHintAr}
          valueEn={hero.scrollHintEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              hero: {
                ...prev.hero,
                ...(loc === 'en' ? { scrollHintEn: val } : { scrollHintAr: val }),
              },
            }))
          }
        />

        <div className="rounded-xl border border-white/15 bg-[#142660]/75 p-3 space-y-3">
          <p className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
            <ImageIcon className="h-3.5 w-3.5" />
            الفيديو والـ Poster ونقطة الارتكاز (Focal Point)
          </p>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#C2C9EC]">فيديو الديسكتوب (MP4)</label>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.heroVideoDesktopUrl ?? '/videos/bosla-door-hero-desktop.mp4?v=20261202'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, heroVideoDesktopUrl: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#C2C9EC]">فيديو الموبايل (MP4)</label>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.heroVideoMobileUrl ?? '/videos/bosla-door-hero-mobile.mp4?v=20261202'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, heroVideoMobileUrl: e.target.value },
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-[#C2C9EC]">صورة Poster الديسكتوب</label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5]">
                {uploadingKey === 'posterD' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                <span>رفع صورة</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    void handleImageUpload(e.target.files?.[0] || null, 'posterD', (url) =>
                      updateDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, heroImage1Url: url, backgroundDesktopUrl: url },
                      })),
                    )
                  }
                />
              </label>
            </div>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.heroImage1Url ?? hero.backgroundDesktopUrl ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, heroImage1Url: e.target.value, backgroundDesktopUrl: e.target.value },
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-[#C2C9EC]">صورة Poster الموبايل</label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5]">
                {uploadingKey === 'posterM' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                <span>رفع صورة</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    void handleImageUpload(e.target.files?.[0] || null, 'posterM', (url) =>
                      updateDraft((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, heroImage2Url: url, backgroundMobileUrl: url },
                      })),
                    )
                  }
                />
              </label>
            </div>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.heroImage2Url ?? hero.backgroundMobileUrl ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, heroImage2Url: e.target.value, backgroundMobileUrl: e.target.value },
                }))
              }
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">النص البديل للصورة (Alt)</label>
            <input
              className={fieldCls}
              value={hero.posterAltAr ?? 'بوابة أكاديمية بوصلة للتأهيل التطبيقي'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, posterAltAr: e.target.value },
                }))
              }
            />
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#C2C9EC]">
                نقطة التركيز الأفقية ({hero.focalX ?? 50}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={hero.focalX ?? 50}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, focalX: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#5E22DC]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#C2C9EC]">
                نقطة التركيز الرأسية ({hero.focalY ?? 20}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={hero.focalY ?? 20}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, focalY: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#5E22DC]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نمط احتواء الشاشة على الديسكتوب</label>
            <select
              className={selectCls}
              value={hero.fitMode ?? 'cover'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, fitMode: e.target.value === 'contain' ? 'contain' : 'cover' },
                }))
              }
            >
              <option value="cover">ملء الإطار مع الحفاظ على البوابة (Cover)</option>
              <option value="contain">احتواء كامل المشهد (Contain)</option>
            </select>
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'appearance') {
    const typo = draftConfig?.typography ?? {
      headingFont: 'IBM_PLEX_SANS_ARABIC',
      bodyFont: 'IBM_PLEX_SANS_ARABIC',
      headingScale: 'standard',
    };
    const theme = draftConfig?.theme ?? BOSLA_THEME_PRESETS['bosla-navy-royal'];

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-white/15 bg-[#142660] p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
              <Type className="h-3.5 w-3.5" />
              خطوط الموقع العام (5 خطوط معتمدة)
            </span>
            <button
              type="button"
              onClick={() =>
                updateDraft((prev) => ({
                  ...prev,
                  typography: {
                    headingFont: 'IBM_PLEX_SANS_ARABIC',
                    bodyFont: 'IBM_PLEX_SANS_ARABIC',
                    headingScale: 'standard',
                    customHeadingFont: null,
                    customBodyFont: null,
                  },
                  theme: BOSLA_THEME_PRESETS['bosla-navy-royal'],
                }))
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/20 px-2 py-1 text-[10px] font-bold text-[#EDEDFD] hover:bg-white/10 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              الافتراضي
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">خط العناوين الرئيسية</label>
            <select
              data-testid="onsite-heading-font-select"
              className={selectCls}
              value={typo.headingFont ?? 'IBM_PLEX_SANS_ARABIC'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  typography: { ...prev.typography, headingFont: e.target.value as BoslaFontKey },
                }))
              }
            >
              {BOSLA_FONT_OPTIONS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.labelAr}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">خط النصوص والفقرات</label>
            <select
              data-testid="onsite-body-font-select"
              className={selectCls}
              value={typo.bodyFont ?? 'IBM_PLEX_SANS_ARABIC'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  typography: { ...prev.typography, bodyFont: e.target.value as BoslaFontKey },
                }))
              }
            >
              {BOSLA_FONT_OPTIONS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.labelAr}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">حجم وتناسب العناوين</label>
            <select
              className={selectCls}
              value={typo.headingScale ?? 'standard'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  typography: {
                    ...prev.typography,
                    headingScale: e.target.value as BoslaHeadingScale,
                  },
                }))
              }
            >
              <option value="compact">متراص (93%)</option>
              <option value="standard">قياسي معتمد (100%)</option>
              <option value="expressive">بارز (107%)</option>
            </select>
          </div>

          <div
            className="rounded-lg border border-white/15 bg-[#080F3A] p-2.5 space-y-1"
            style={{
              fontFamily: getFontFamilyStackCss(
                typo.headingFont || 'IBM_PLEX_SANS_ARABIC',
                typo.customHeadingFont,
              ),
            }}
          >
            <p className="text-xs font-black text-white">
              {BOSLA_FONT_CATALOG[(typo.headingFont || 'IBM_PLEX_SANS_ARABIC') as BoslaFontKey]?.sampleAr}
            </p>
            <p
              dir="ltr"
              className="text-[10px] text-[#C2C9EC]"
              style={{
                fontFamily: getFontFamilyStackCss(
                  typo.bodyFont || 'IBM_PLEX_SANS_ARABIC',
                  typo.customBodyFont,
                ),
              }}
            >
              {BOSLA_FONT_CATALOG[(typo.bodyFont || 'IBM_PLEX_SANS_ARABIC') as BoslaFontKey]?.sampleEn}
            </p>
          </div>
        </div>

        <BoslaCustomFontManager
          locale={isEn ? 'en' : 'ar'}
          darkSurface
          customHeadingFont={typo.customHeadingFont ?? null}
          customBodyFont={typo.customBodyFont ?? null}
          onSelectCustomFonts={(next) =>
            updateDraft((prev) => ({
              ...prev,
              typography: {
                ...(prev.typography ?? typo),
                ...next,
              },
            }))
          }
        />

        <div className="rounded-xl border border-white/15 bg-[#142660] p-3 space-y-3">
          <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5" />
            ألوان الهوية المعتمدة (Navy + Purple)
          </span>

          <div className="space-y-1.5">
            {BOSLA_THEME_PRESET_IDS.map((pid) => {
              const p = BOSLA_THEME_PRESETS[pid];
              const active = theme.presetId === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      theme: {
                        ...p,
                        presetId: p.id,
                      },
                    }))
                  }
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-xs transition-colors cursor-pointer ${
                    active
                      ? 'border-[#D8CEFF] bg-[#5E22DC]/25 text-white font-extrabold'
                      : 'border-white/12 bg-[#080F3A] text-[#C2C9EC] hover:border-white/30'
                  }`}
                >
                  <span>{p.labelAr}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ backgroundColor: p.primaryNavy }} />
                    <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ backgroundColor: p.surfaceNavy }} />
                    <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ backgroundColor: p.royalPurple }} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">درجة البنفسجي للأزرار (CTA)</label>
            <div className="flex flex-wrap gap-2">
              {Object.values(BOSLA_ALLOWED_ACCENTS).map((acc) => {
                const selected =
                  (theme.royalPurple || '#5E22DC').toUpperCase() === acc.royalPurple;
                return (
                  <button
                    key={acc.royalPurple}
                    type="button"
                    title={acc.labelAr}
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        theme: {
                          ...(prev.theme ?? BOSLA_THEME_PRESETS['bosla-navy-royal']),
                          royalPurple: acc.royalPurple,
                          deepPurple: acc.deepPurple,
                        },
                      }))
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                      selected
                        ? 'border-white bg-white/15 text-white'
                        : 'border-white/15 bg-[#080F3A] text-[#C2C9EC]'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: acc.royalPurple }}
                    />
                    <span dir="ltr">{acc.royalPurple}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'sections') {
    const tabMap: Partial<Record<LiveSectionType, InspectorAreaKey>> = {
      hero: 'hero',
      courses: 'courses',
      trainers: 'trainers',
      pricing: 'pricing',
      partners: 'partners',
      testimonials: 'testimonials',
      faq: 'faqs',
      contact: 'contact',
    };
    return (
      <ModularSectionsManager
        draftConfig={draftConfig}
        publishedConfig={stateData?.publishedConfig}
        sectionDataCounts={stateData?.sectionDataCounts}
        updateDraft={updateDraft}
        selectedSectionId={selectedSectionId}
        showHiddenInEditor={showHiddenInEditor}
        onToggleShowHiddenInEditor={onToggleShowHiddenInEditor}
        uiIsEn={isEn}
        testIdPrefix="onsite"
        onSelectSection={(secId, secType) => {
          const mapped = secId === secType ? tabMap[secType] : undefined;
          onSelectSection?.(secId, mapped ?? 'section_item');
        }}
      />
    );
  }

  if (activeArea === 'section_item') {
    const builtinMap: Record<string, InspectorAreaKey> = {
      hero: 'hero',
      courses: 'courses',
      trainers: 'trainers',
      pricing: 'pricing',
      partners: 'partners',
      testimonials: 'testimonials',
      faq: 'faqs',
      contact: 'contact',
    };
    return (
      <CustomSectionInspector
        draftConfig={draftConfig}
        dynamicLinkDefaults={stateData?.dynamicLinkDefaults}
        sectionId={selectedSectionId}
        contentLocale={contentLocale}
        updateDraft={updateDraft}
        onUploadImage={handleImageUpload}
        uploadingKey={uploadingKey}
        uiIsEn={isEn}
        onJumpToBuiltinTab={(tp) => {
          const target = builtinMap[tp];
          if (target) onSelectSection?.(tp, target);
        }}
      />
    );
  }

  if (activeArea === 'header') {
    const h = draftConfig?.header ?? {};
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/12 p-2.5 text-[11px] text-[#EDEDFD]">
          <AlertTriangle className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <span>{t('editor.sharedNotice')}</span>
        </div>

        <BilingualTextField
          labelAr="اسم العلامة التجارية في الهيدر"
          labelEn="Header Brand Title"
          valueAr={h.brandNameAr}
          valueEn={h.brandNameEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              header: { ...prev.header, ...(loc === 'en' ? { brandNameEn: val } : { brandNameAr: val }) },
            }))
          }
        />

        <div className="grid gap-2 sm:grid-cols-2">
          <BilingualTextField
            labelAr="نص زر التسجيل الرئيسي"
            labelEn="Primary Header CTA"
            valueAr={h.ctaLabelAr ?? h.primaryCtaLabelAr}
            valueEn={h.ctaLabelEn ?? h.primaryCtaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                header: {
                  ...prev.header,
                  ...(loc === 'en'
                    ? { ctaLabelEn: val, primaryCtaLabelEn: val }
                    : { ctaLabelAr: val, primaryCtaLabelAr: val }),
                },
              }))
            }
          />
          {renderSidebarLink('header.primaryCta', isEn ? 'Primary Header CTA URL' : 'وجهة الزر الرئيسي')}
        </div>

        <BilingualTextField
          labelAr="نص زر تسجيل الدخول"
          labelEn="Login Button Label"
          valueAr={h.loginLabelAr}
          valueEn={h.loginLabelEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              header: {
                ...prev.header,
                ...(loc === 'en' ? { loginLabelEn: val } : { loginLabelAr: val }),
              },
            }))
          }
        />
        {renderSidebarLink('header.login', isEn ? 'Header Login Destination' : 'وجهة زر تسجيل الدخول')}

        <LiveHeaderNavManager
          draftConfig={draftConfig}
          contentLocale={contentLocale}
          uiIsEn={isEn}
          updateDraft={updateDraft}
        />

        <div className="border-t border-white/12 pt-2.5 space-y-2">
          {renderSidebarLink('header.brandLogo', isEn ? 'Brand Logo Destination' : 'وجهة رابط شعار الهيدر')}
        </div>

        <label className="flex items-center justify-between rounded-xl border border-white/15 bg-[#142660] px-3 py-2 text-xs font-bold text-white cursor-pointer">
          <span>{isEn ? 'Show Top Announcement Bar' : 'إظهار شريط الإعلانات العلوي'}</span>
          <input
            type="checkbox"
            checked={Boolean(h.announcementEnabled ?? h.showAnnouncement)}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                header: {
                  ...prev.header,
                  showAnnouncement: e.target.checked,
                  announcementEnabled: e.target.checked,
                },
              }))
            }
          />
        </label>
        {(h.announcementEnabled ?? h.showAnnouncement) && (
          <BilingualTextField
            labelAr="نص شريط الإعلانات"
            labelEn="Announcement Text"
            valueAr={h.announcementAr ?? h.announcementTextAr}
            valueEn={h.announcementEn ?? h.announcementTextEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.tagline}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                header: {
                  ...prev.header,
                  ...(loc === 'en'
                    ? { announcementTextEn: val, announcementEn: val }
                    : { announcementTextAr: val, announcementAr: val }),
                },
              }))
            }
          />
        )}

        {(() => {
          const a = draftConfig?.assistant ?? {
            enabled: true,
            buttonLabelAr: DEFAULT_MUSE_ASSISTANT_SETTINGS.ar.buttonLabel,
            buttonLabelEn: DEFAULT_MUSE_ASSISTANT_SETTINGS.en.buttonLabel,
            pageTitleAr: DEFAULT_MUSE_ASSISTANT_SETTINGS.ar.pageTitle,
            pageTitleEn: DEFAULT_MUSE_ASSISTANT_SETTINGS.en.pageTitle,
            museUrl: DEFAULT_MUSE_ASSISTANT_URL,
            displayMode: 'NEW_TAB',
          };
          const urlCheck = validateMuseAssistantUrl(a.museUrl || '');
          return (
            <div className="border-t border-white/12 pt-3 space-y-2.5">
              <p className="text-[11px] font-extrabold text-[#D8CEFF]">
                {isEn ? 'Muse AI Assistant (Ask Sara)' : 'مساعد سارة الذكي (Muse AI)'}
              </p>
              <label className="flex items-center justify-between rounded-xl border border-white/15 bg-[#142660] px-3 py-2 text-xs font-bold text-white cursor-pointer">
                <span>{isEn ? 'Show Ask Sara in Navigation' : 'تفعيل وظهور «اسأل سارة» لهذه اللغة'}</span>
                <input
                  type="checkbox"
                  checked={a.enabled !== false}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      assistant: { ...a, ...(prev.assistant || {}), enabled: e.target.checked },
                    }))
                  }
                />
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                <BilingualTextField
                  labelAr="نص زر التنقل"
                  labelEn="Nav Button Label"
                  valueAr={a.buttonLabelAr}
                  valueEn={a.buttonLabelEn}
                  contentLocale={contentLocale}
                  maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
                  dataTestId="onsite-assistant-button-label-input"
                  uiIsEn={isEn}
                  onChange={(val, loc) =>
                    updateDraft((prev) => ({
                      ...prev,
                      assistant: {
                        ...a,
                        ...(prev.assistant || {}),
                        ...(loc === 'en' ? { buttonLabelEn: val } : { buttonLabelAr: val }),
                      },
                    }))
                  }
                />
                <BilingualTextField
                  labelAr="عنوان صفحة /ask-sara"
                  labelEn="/ask-sara Page Title"
                  valueAr={a.pageTitleAr}
                  valueEn={a.pageTitleEn}
                  contentLocale={contentLocale}
                  maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
                  dataTestId="onsite-assistant-page-title-input"
                  uiIsEn={isEn}
                  onChange={(val, loc) =>
                    updateDraft((prev) => ({
                      ...prev,
                      assistant: {
                        ...a,
                        ...(prev.assistant || {}),
                        ...(loc === 'en' ? { pageTitleEn: val } : { pageTitleAr: val }),
                      },
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#C2C9EC]">
                  {isEn ? 'Display Mode' : 'طريقة العرض'}
                </label>
                <select
                  className={selectCls}
                  value={a.displayMode === 'EMBED' ? 'EMBED' : 'NEW_TAB'}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      assistant: {
                        ...a,
                        ...(prev.assistant || {}),
                        displayMode: e.target.value === 'EMBED' ? 'EMBED' : 'NEW_TAB',
                      },
                    }))
                  }
                >
                  <option value="NEW_TAB">{isEn ? 'Open in new tab' : 'في نافذة جديدة'}</option>
                  <option value="EMBED">{isEn ? 'Inside BOSLA (/ask-sara)' : 'داخل صفحة بوصلة (/ask-sara)'}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#C2C9EC]">
                  {isEn ? 'Muse HTTPS URL (muse.ai only)' : 'رابط Muse (HTTPS من muse.ai)'}
                </label>
                <input
                  dir="ltr"
                  className={fieldCls}
                  value={a.museUrl || DEFAULT_MUSE_ASSISTANT_URL}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      assistant: { ...a, ...(prev.assistant || {}), museUrl: e.target.value },
                    }))
                  }
                />
                {!urlCheck.valid && (
                  <p className="text-[10px] text-[#FF9CAA]">
                    {isEn ? urlCheck.errorEn : urlCheck.errorAr}
                  </p>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  if (activeArea === 'courses') {
    const c = draftConfig?.courses ?? {};
    const selectedIds: string[] =
      draftConfig?.featuredCourseIds ?? c.selectedCourseIds ?? [];
    const toggleCourse = (id: string) => {
      const next = selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id];
      updateDraft((prev) => ({
        ...prev,
        featuredCourseIds: next,
        courses: { ...prev.courses, selectedCourseIds: next },
      }));
    };
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/12 p-2.5 text-[11px] text-[#EDEDFD]">
          <AlertTriangle className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{t('editor.dbProtectedNotice')}</p>
            <a
              href="/admin?section=courses"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D8CEFF] hover:underline"
            >
              <span>{t('editor.openDbEditorLink')}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <BilingualTextField
          labelAr="شارة القسم"
          labelEn="Courses Section Badge"
          valueAr={c.badgeAr}
          valueEn={c.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              courses: { ...prev.courses, ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="عنوان قسم الكورسات"
          labelEn="Courses Section Heading"
          valueAr={c.titleAr}
          valueEn={c.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              courses: { ...prev.courses, ...(loc === 'en' ? { titleEn: val } : { titleAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="الوصف"
          labelEn="Section Subtitle"
          valueAr={c.subtitleAr}
          valueEn={c.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              courses: {
                ...prev.courses,
                ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
              },
            }))
          }
        />

        <div className="grid gap-2 sm:grid-cols-2">
          <BilingualTextField
            labelAr="زر استعراض الكل"
            labelEn="Explore All CTA"
            valueAr={c.ctaLabelAr}
            valueEn={c.ctaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                courses: {
                  ...prev.courses,
                  ...(loc === 'en' ? { ctaLabelEn: val } : { ctaLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="تبويب المسارات"
            labelEn="Paths Tab Label"
            valueAr={c.pathsTabAr}
            valueEn={c.pathsTabEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                courses: {
                  ...prev.courses,
                  ...(loc === 'en' ? { pathsTabEn: val } : { pathsTabAr: val }),
                },
              }))
            }
          />
        </div>
        <BilingualTextField
          labelAr="تبويب الدبلومات"
          labelEn="Diplomas Tab Label"
          valueAr={c.diplomasTabAr}
          valueEn={c.diplomasTabEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              courses: {
                ...prev.courses,
                ...(loc === 'en' ? { diplomasTabEn: val } : { diplomasTabAr: val }),
              },
            }))
          }
        />

        <div className="space-y-2 border-t border-white/12 pt-2.5">
          {renderSidebarLink('courses.cta')}
          {renderSidebarLink('courses.pathsTab')}
          {renderSidebarLink('courses.diplomasTab')}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#D8CEFF]">
              {isEn ? 'Featured Courses in Showcase' : 'الكورسات البارزة في الشريط'}
            </span>
            <a
              href="/admin?section=courses"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D8CEFF] hover:underline"
            >
              {isEn ? 'Manage Curricula & Prices' : 'إدارة المناهج والأسعار'}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pe-1">
            {availableCourses.map((course) => {
              const checked = selectedIds.includes(course.id);
              return (
                <label
                  key={course.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                    checked
                      ? 'border-[#D8CEFF]/60 bg-[#5E22DC]/20 text-white'
                      : 'border-white/12 bg-[#080F3A] text-[#C2C9EC]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCourse(course.id)}
                    />
                    <span className="truncate font-semibold">
                      {isEn ? course.titleEn || course.titleAr : course.titleAr}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'trainers') {
    const tr = draftConfig?.trainers ?? {};
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <BilingualTextField
            labelAr="شارة قسم المدربين"
            labelEn="Instructors Badge"
            valueAr={tr.badgeAr}
            valueEn={tr.badgeEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                trainers: {
                  ...prev.trainers,
                  ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="عنوان قسم المدربين"
            labelEn="Instructors Heading"
            valueAr={tr.titleAr}
            valueEn={tr.titleEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                trainers: {
                  ...prev.trainers,
                  ...(loc === 'en' ? { titleEn: val } : { titleAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="الوصف الفرعي للمدربين"
            labelEn="Instructors Subtitle"
            valueAr={tr.subtitleAr}
            valueEn={tr.subtitleEn}
            contentLocale={contentLocale}
            multiline
            rows={2}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                trainers: {
                  ...prev.trainers,
                  ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
                },
              }))
            }
          />
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">
              {isEn
                ? `Marquee Speed (${tr.autoSpeedSeconds ?? 32} sec)`
                : `سرعة حركة الشريط (${tr.autoSpeedSeconds ?? 32} ثانية)`}
            </label>
            <input
              type="range"
              min={15}
              max={75}
              value={tr.autoSpeedSeconds ?? 32}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  trainers: { ...prev.trainers, autoSpeedSeconds: Number(e.target.value) },
                }))
              }
              className="w-full accent-[#5E22DC]"
            />
          </div>
        </div>

        <div className="border-t border-white/12 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#D8CEFF] flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              المدربون الفعليون (تعديل من المصدر مباشرة)
            </span>
            <a
              href="/admin/users"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-bold text-[#D8CEFF] hover:underline inline-flex items-center gap-1"
            >
              إدارة المستخدمين
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
            {trainersList.map((inst) => {
              const isEditing = editingTrainerId === inst.userId;
              return (
                <div
                  key={inst.userId}
                  className="rounded-xl border border-white/15 bg-[#142660] p-2.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={inst.avatarUrl || '/images/brand/instructor-1.webp'}
                        alt=""
                        className="h-8 w-8 rounded-full object-cover object-top shrink-0 border border-white/20"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{inst.fullName}</p>
                        <p className="text-[10px] text-[#C2C9EC] truncate">
                          {inst.headlineAr || 'مدرب بالأكاديمية'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={savingSource === `trainer-vis:${inst.userId}`}
                        onClick={() => void handleToggleTrainerHomepage(inst)}
                        title={inst.showOnHomepage ? 'ظاهر بالرئيسية' : 'مخفي من الرئيسية'}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold cursor-pointer ${
                          inst.showOnHomepage
                            ? 'bg-[#77E2B5]/15 text-[#77E2B5]'
                            : 'bg-white/10 text-[#C2C9EC]'
                        }`}
                      >
                        {inst.showOnHomepage ? 'ظاهر' : 'مخفي'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditing) {
                            setEditingTrainerId(null);
                          } else {
                            setEditingTrainerId(inst.userId);
                            setTrainerDraft({
                              fullName: inst.fullName || '',
                              headlineAr: inst.headlineAr || '',
                              bioAr: '',
                              avatarUrl: inst.avatarUrl || '',
                            });
                          }
                        }}
                        className="rounded-lg bg-[#5E22DC] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5] cursor-pointer"
                      >
                        {isEditing ? 'إلغاء' : 'تعديل'}
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="space-y-2 border-t border-white/12 pt-2">
                      <input
                        className={fieldCls}
                        placeholder="الاسم الكامل للمدرب"
                        value={trainerDraft.fullName}
                        onChange={(e) =>
                          setTrainerDraft((d) => ({ ...d, fullName: e.target.value }))
                        }
                      />
                      <input
                        className={fieldCls}
                        placeholder="المسمى المهني المختصر"
                        value={trainerDraft.headlineAr}
                        onChange={(e) =>
                          setTrainerDraft((d) => ({ ...d, headlineAr: e.target.value }))
                        }
                      />
                      <div className="flex items-center gap-2">
                        <input
                          dir="ltr"
                          className={fieldCls}
                          placeholder="رابط الصورة"
                          value={trainerDraft.avatarUrl}
                          onChange={(e) =>
                            setTrainerDraft((d) => ({ ...d, avatarUrl: e.target.value }))
                          }
                        />
                        <label className="shrink-0 cursor-pointer rounded-lg bg-[#5E22DC] px-2.5 py-2 text-[10px] font-bold text-white">
                          رفع
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              void handleImageUpload(
                                e.target.files?.[0] || null,
                                `tr:${inst.userId}`,
                                (url) => setTrainerDraft((d) => ({ ...d, avatarUrl: url })),
                              )
                            }
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        disabled={savingSource === `trainer:${inst.userId}`}
                        onClick={() => void handleSaveTrainerRecord(inst.userId)}
                        className="w-full min-h-[36px] rounded-xl bg-[#77E2B5] text-xs font-extrabold text-[#080F3A] cursor-pointer"
                      >
                        {savingSource === `trainer:${inst.userId}`
                          ? 'جاري التحديث...'
                          : 'حفظ بيانات المدرب في المصدر'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'pricing') {
    const p = draftConfig?.pricing ?? {};
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/12 p-2.5 text-[11px] text-[#EDEDFD]">
          <AlertTriangle className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>{t('editor.dbProtectedNotice')}</p>
            <a
              href="/admin?section=memberships"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D8CEFF] hover:underline"
            >
              <span>{isEn ? 'Manage Real Plan Prices' : 'إدارة أسعار الباقات الفعلية'}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <BilingualTextField
          labelAr="شارة القسم"
          labelEn="Pricing Badge"
          valueAr={p.badgeAr}
          valueEn={p.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              pricing: { ...prev.pricing, ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="عنوان قسم الباقات"
          labelEn="Pricing Section Heading"
          valueAr={p.titleAr}
          valueEn={p.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              pricing: { ...prev.pricing, ...(loc === 'en' ? { titleEn: val } : { titleAr: val }) },
            }))
          }
        />

        <BilingualTextField
          labelAr="الوصف"
          labelEn="Pricing Subtitle"
          valueAr={p.subtitleAr}
          valueEn={p.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              pricing: {
                ...prev.pricing,
                ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
              },
            }))
          }
        />

        <div className="grid gap-2 sm:grid-cols-2">
          <BilingualTextField
            labelAr="شارة الباقة المميزة"
            labelEn="Featured Plan Badge"
            valueAr={p.featuredBadgeAr ?? 'الأكثر اختياراً'}
            valueEn={p.featuredBadgeEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                pricing: {
                  ...prev.pricing,
                  ...(loc === 'en' ? { featuredBadgeEn: val } : { featuredBadgeAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="زر الاشتراك في الباقة"
            labelEn="Plan Subscribe CTA"
            valueAr={p.ctaLabelAr}
            valueEn={p.ctaLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                pricing: {
                  ...prev.pricing,
                  ...(loc === 'en' ? { ctaLabelEn: val } : { ctaLabelAr: val }),
                },
              }))
            }
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#D8CEFF]">
              {isEn ? 'Featured Plan Highlight' : 'الباقة المميزة «الأفضل قيمة»'}
            </span>
          </div>
          {availablePlans.map((pl) => {
            const isFeat = p.featuredPlanId === pl.id;
            return (
              <label
                key={pl.id}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs cursor-pointer ${
                  isFeat
                    ? 'border-[#D8CEFF]/60 bg-[#5E22DC]/20 text-white'
                    : 'border-white/12 bg-[#080F3A] text-[#C2C9EC]'
                }`}
              >
                <span className="flex items-center gap-2 font-bold">
                  <input
                    type="radio"
                    name="featuredPlan"
                    checked={isFeat}
                    onChange={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        pricing: { ...prev.pricing, featuredPlanId: pl.id },
                      }))
                    }
                  />
                  <span>{isEn ? pl.nameEn || pl.nameAr : pl.nameAr}</span>
                </span>
                <span className="tabular-nums text-[11px] font-bold text-[#D8CEFF]">
                  {formatEgp(pl.priceCents)}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  if (activeArea === 'partners') {
    const partnersCfg = !Array.isArray(draftConfig?.partners) ? draftConfig?.partners ?? {} : {};
    return (
      <div className="space-y-4">
        <div className="space-y-2.5">
          <BilingualTextField
            labelAr="شارة قسم الشركاء"
            labelEn="Partners Badge"
            valueAr={partnersCfg.badgeAr}
            valueEn={partnersCfg.badgeEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                partners: {
                  ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                  ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="عنوان قسم الشركاء"
            labelEn="Partners Heading"
            valueAr={partnersCfg.titleAr ?? 'شركاؤنا في التدريب وقطاع الأعمال'}
            valueEn={partnersCfg.titleEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                partners: {
                  ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                  ...(loc === 'en' ? { titleEn: val } : { titleAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="وصف القسم"
            labelEn="Partners Subtitle"
            valueAr={partnersCfg.subtitleAr ?? ''}
            valueEn={partnersCfg.subtitleEn}
            contentLocale={contentLocale}
            multiline
            rows={2}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                partners: {
                  ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                  ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
                },
              }))
            }
          />
          <div className="space-y-2">
            <BilingualTextField
              labelAr="نص زر الشراكة"
              labelEn="Partner CTA Label"
              valueAr={partnersCfg.ctaLabelAr ?? 'انضم كشريك نجاح'}
              valueEn={partnersCfg.ctaLabelEn}
              contentLocale={contentLocale}
              maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
              uiIsEn={isEn}
              onChange={(val, loc) =>
                updateDraft((prev) => ({
                  ...prev,
                  partners: {
                    ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                    ...(loc === 'en' ? { ctaLabelEn: val } : { ctaLabelAr: val }),
                  },
                }))
              }
            />
            {renderSidebarLink('partners.cta', isEn ? 'Partner CTA Destination' : 'وجهة زر انضم كشريك نجاح')}
          </div>
        </div>

        <div className="border-t border-white/12 pt-3 space-y-2.5">
          <p className="text-xs font-extrabold text-[#D8CEFF]">الشركاء المعتمدون ({cmsPartners.length})</p>
          <div className="space-y-2 max-h-72 overflow-y-auto pe-1">
            {cmsPartners.map((pt) => (
              <div
                key={pt.id}
                className="rounded-xl border border-white/12 bg-[#142660] p-2.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-9 w-12 shrink-0 rounded-lg border border-white/15 bg-white p-1 flex items-center justify-center overflow-hidden">
                      {pt.logoUrl ? (
                        <img
                          src={pt.logoUrl}
                          alt={pt.nameAr}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[9px] font-bold text-slate-500">
                          {isEn ? 'No logo' : 'بلا شعار'}
                        </span>
                      )}
                    </div>
                    <span className="font-bold text-white truncate">{pt.nameAr}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <label className="cursor-pointer rounded-lg bg-[#5E22DC] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5]">
                      {uploadingKey === `partner_${pt.id}`
                        ? isEn
                          ? '...'
                          : '...'
                        : pt.logoUrl
                          ? isEn
                            ? 'Logo'
                            : 'تغيير الشعار'
                          : isEn
                            ? 'Upload'
                            : 'رفع شعار'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          e.target.value = '';
                          void handleImageUpload(file, `partner_${pt.id}`, async (url) => {
                            await apiFetch('/admin/cms/partners', {
                              method: 'POST',
                              body: JSON.stringify({ id: pt.id, logoUrl: url }),
                            });
                            await onReloadAdminSources();
                          });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/admin/cms/partners/${pt.id}`, { method: 'DELETE' });
                        await onReloadAdminSources();
                        pushToast('تم حذف الشريك', 'success');
                      }}
                      className="text-[#FF9CAA] p-1 hover:bg-white/10 rounded cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {renderSidebarLink(
                  `partners.item.${pt.id}.website`,
                  isEn ? `${pt.nameEn || pt.nameAr} Website` : `رابط موقع: ${pt.nameAr}`,
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/15 bg-[#142660]/70 p-2.5 space-y-2">
            <p className="text-[11px] font-bold text-white">إضافة شريك سريع</p>
            <input
              className={fieldCls}
              placeholder="اسم الشريك أو المؤسسة"
              value={newPartner.nameAr}
              onChange={(e) => setNewPartner((p) => ({ ...p, nameAr: e.target.value }))}
            />
            <div className="flex items-center gap-1.5">
              <input
                dir="ltr"
                className={fieldCls}
                placeholder="رابط شعار الشريك"
                value={newPartner.logoUrl}
                onChange={(e) => setNewPartner((p) => ({ ...p, logoUrl: e.target.value }))}
              />
              <label className="shrink-0 cursor-pointer rounded-lg bg-[#5E22DC] px-2.5 py-2 text-[10px] font-bold text-white">
                {uploadingKey === 'newPartner' ? (isEn ? '...' : 'جاري الرفع') : isEn ? 'Upload' : 'رفع'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handleImageUpload(file, 'newPartner', (url) =>
                      setNewPartner((p) => ({ ...p, logoUrl: url })),
                    );
                  }}
                />
              </label>
            </div>
            {newPartner.logoUrl && (
              <div className="h-12 w-24 rounded-lg border border-white/15 bg-white p-1 flex items-center justify-center overflow-hidden">
                <img
                  src={newPartner.logoUrl}
                  alt="Partner logo preview"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            )}
            <input
              dir="ltr"
              className={fieldCls}
              placeholder="https://partner-site.com (اختياري)"
              value={newPartner.websiteUrl}
              onChange={(e) => setNewPartner((p) => ({ ...p, websiteUrl: e.target.value }))}
            />
            <button
              type="button"
              disabled={!newPartner.nameAr.trim()}
              onClick={async () => {
                await apiFetch('/admin/cms/partners', {
                  method: 'POST',
                  body: JSON.stringify({ ...newPartner, isPublished: true }),
                });
                setNewPartner({ nameAr: '', websiteUrl: '', logoUrl: '', descriptionAr: '' });
                await onReloadAdminSources();
                pushToast('تمت إضافة الشريك بنجاح', 'success');
              }}
              className="w-full min-h-[34px] rounded-lg bg-[#5E22DC] text-xs font-bold text-white hover:bg-[#3002A5] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              إضافة الشريك
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'testimonials') {
    const trm = draftConfig?.testimonials ?? {};
    return (
      <div className="space-y-3">
        <BilingualTextField
          labelAr="شارة تجارب المتدربين"
          labelEn="Testimonials Badge"
          valueAr={trm.badgeAr}
          valueEn={trm.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              testimonials: {
                ...prev.testimonials,
                ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }),
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="عنوان قسم تجارب المتدربين"
          labelEn="Testimonials Heading"
          valueAr={trm.titleAr}
          valueEn={trm.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              testimonials: {
                ...prev.testimonials,
                ...(loc === 'en' ? { titleEn: val } : { titleAr: val }),
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="الوصف الفرعي للتجارب"
          labelEn="Testimonials Subtitle"
          valueAr={trm.subtitleAr}
          valueEn={trm.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              testimonials: {
                ...prev.testimonials,
                ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
              },
            }))
          }
        />
        <div className="space-y-1.5 max-h-40 overflow-y-auto">
          {cmsTestimonials.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-white/12 bg-[#142660] p-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-white">{item.studentNameAr}</p>
                <p className="text-[10px] text-[#C2C9EC] line-clamp-2">{item.quoteAr}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/admin/cms/testimonials/${item.id}`, { method: 'DELETE' });
                  await onReloadAdminSources();
                }}
                className="text-[#FF9CAA] p-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-white/15 bg-[#142660]/70 p-2.5 space-y-2">
          <p className="text-[11px] font-bold text-white">إضافة رأي متدرب</p>
          <input
            className={fieldCls}
            placeholder="اسم المتدرب"
            value={newTestimonial.studentNameAr}
            onChange={(e) => setNewTestimonial((v) => ({ ...v, studentNameAr: e.target.value }))}
          />
          <input
            className={fieldCls}
            placeholder="التخصص / المسمى الوظيفي"
            value={newTestimonial.roleTitleAr}
            onChange={(e) => setNewTestimonial((v) => ({ ...v, roleTitleAr: e.target.value }))}
          />
          <textarea
            rows={2}
            className={fieldCls}
            placeholder="نص التجربة..."
            value={newTestimonial.quoteAr}
            onChange={(e) => setNewTestimonial((v) => ({ ...v, quoteAr: e.target.value }))}
          />
          <button
            type="button"
            disabled={!newTestimonial.studentNameAr.trim() || !newTestimonial.quoteAr.trim()}
            onClick={async () => {
              await apiFetch('/admin/cms/testimonials', {
                method: 'POST',
                body: JSON.stringify({ ...newTestimonial, rating: 5, isPublished: true }),
              });
              setNewTestimonial({ studentNameAr: '', roleTitleAr: '', quoteAr: '' });
              await onReloadAdminSources();
              pushToast('تمت إضافة الشهادة', 'success');
            }}
            className="w-full min-h-[34px] rounded-lg bg-[#5E22DC] text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
          >
            إضافة الشهادة للزوار
          </button>
        </div>
      </div>
    );
  }

  if (activeArea === 'faqs') {
    const fq = draftConfig?.faq ?? {};
    return (
      <div className="space-y-3">
        <BilingualTextField
          labelAr="شارة الأسئلة الشائعة"
          labelEn="FAQ Badge"
          valueAr={fq.badgeAr}
          valueEn={fq.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              faq: { ...prev.faq, ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }) },
            }))
          }
        />
        <BilingualTextField
          labelAr="عنوان قسم الأسئلة الشائعة"
          labelEn="FAQ Heading"
          valueAr={fq.titleAr}
          valueEn={fq.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              faq: { ...prev.faq, ...(loc === 'en' ? { titleEn: val } : { titleAr: val }) },
            }))
          }
        />
        <BilingualTextField
          labelAr="الوصف الفرعي للأسئلة"
          labelEn="FAQ Subtitle"
          valueAr={fq.subtitleAr}
          valueEn={fq.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              faq: { ...prev.faq, ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }) },
            }))
          }
        />
        <div className="space-y-1.5 max-h-44 overflow-y-auto">
          {cmsFaqs.map((f) => (
            <div
              key={f.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-white/12 bg-[#142660] p-2.5 text-xs"
            >
              <div className="min-w-0">
                <p className="font-bold text-white">{f.questionAr}</p>
                <p className="text-[10px] text-[#C2C9EC] line-clamp-2">{f.answerAr}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/admin/cms/faqs/${f.id}`, { method: 'DELETE' });
                  await onReloadAdminSources();
                }}
                className="text-[#FF9CAA] p-1 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-white/15 bg-[#142660]/70 p-2.5 space-y-2">
          <input
            className={fieldCls}
            placeholder="السؤال..."
            value={newFaq.questionAr}
            onChange={(e) => setNewFaq((v) => ({ ...v, questionAr: e.target.value }))}
          />
          <textarea
            rows={2}
            className={fieldCls}
            placeholder="الإجابة..."
            value={newFaq.answerAr}
            onChange={(e) => setNewFaq((v) => ({ ...v, answerAr: e.target.value }))}
          />
          <button
            type="button"
            disabled={!newFaq.questionAr.trim() || !newFaq.answerAr.trim()}
            onClick={async () => {
              await apiFetch('/admin/cms/faqs', {
                method: 'POST',
                body: JSON.stringify({ ...newFaq, isPublished: true }),
              });
              setNewFaq({ questionAr: '', answerAr: '' });
              await onReloadAdminSources();
              pushToast('تمت إضافة السؤال الشائع', 'success');
            }}
            className="w-full min-h-[34px] rounded-lg bg-[#5E22DC] text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
          >
            إضافة سؤال وإجابة
          </button>
        </div>
      </div>
    );
  }

  if (activeArea === 'contact') {
    const ct = draftConfig?.contact ?? {};
    return (
      <div className="space-y-3">
        <BilingualTextField
          labelAr="شارة قسم التواصل"
          labelEn="Contact Badge"
          valueAr={ct.badgeAr}
          valueEn={ct.badgeEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.badge}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: { ...prev.contact, ...(loc === 'en' ? { badgeEn: val } : { badgeAr: val }) },
            }))
          }
        />
        <BilingualTextField
          labelAr="عنوان قسم التواصل"
          labelEn="Contact Section Heading"
          valueAr={ct.titleAr}
          valueEn={ct.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: { ...prev.contact, ...(loc === 'en' ? { titleEn: val } : { titleAr: val }) },
            }))
          }
        />
        <BilingualTextField
          labelAr="الوصف التعريفي للتواصل"
          labelEn="Contact Subtitle"
          valueAr={ct.subtitleAr}
          valueEn={ct.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: {
                ...prev.contact,
                ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
              },
            }))
          }
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <BilingualTextField
            labelAr="تسمية بطاقة واتساب"
            labelEn="WhatsApp Card Label"
            valueAr={ct.whatsappLabelAr}
            valueEn={ct.whatsappLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                contact: {
                  ...prev.contact,
                  ...(loc === 'en' ? { whatsappLabelEn: val } : { whatsappLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="تسمية بطاقة البريد"
            labelEn="Email Card Label"
            valueAr={ct.emailLabelAr}
            valueEn={ct.emailLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                contact: {
                  ...prev.contact,
                  ...(loc === 'en' ? { emailLabelEn: val } : { emailLabelAr: val }),
                },
              }))
            }
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">
              {isEn ? 'Official WhatsApp' : 'واتساب الرسمي'}
            </label>
            <input
              dir="ltr"
              className={fieldCls}
              value={ct.whatsapp ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({ ...prev, contact: { ...prev.contact, whatsapp: e.target.value } }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">
              {isEn ? 'Official Email' : 'البريد الرسمي'}
            </label>
            <input
              dir="ltr"
              className={fieldCls}
              value={ct.email ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({ ...prev, contact: { ...prev.contact, email: e.target.value } }))
              }
            />
          </div>
        </div>
        <BilingualTextField
          labelAr="العنوان / المقر"
          labelEn="Physical Address"
          valueAr={ct.addressAr}
          valueEn={ct.addressEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: {
                ...prev.contact,
                ...(loc === 'en' ? { addressEn: val } : { addressAr: val }),
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="عنوان بطاقة دعوة التسجيل (البوابة)"
          labelEn="Portal CTA Card Title"
          valueAr={ct.portalCtaTitleAr}
          valueEn={ct.portalCtaTitleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: {
                ...prev.contact,
                ...(loc === 'en' ? { portalCtaTitleEn: val } : { portalCtaTitleAr: val }),
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="وصف بطاقة دعوة التسجيل"
          labelEn="Portal CTA Card Subtitle"
          valueAr={ct.portalCtaSubtitleAr}
          valueEn={ct.portalCtaSubtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: {
                ...prev.contact,
                ...(loc === 'en' ? { portalCtaSubtitleEn: val } : { portalCtaSubtitleAr: val }),
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="نص زر بطاقة الدعوة"
          labelEn="Portal CTA Button"
          valueAr={ct.portalCtaButtonAr}
          valueEn={ct.portalCtaButtonEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.ctaLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              contact: {
                ...prev.contact,
                ...(loc === 'en' ? { portalCtaButtonEn: val } : { portalCtaButtonAr: val }),
              },
            }))
          }
        />
        <div className="border-t border-white/12 pt-2.5 space-y-2.5">
          <p className="text-[11px] font-extrabold text-[#D8CEFF]">
            {isEn ? 'Social Media Links (Shared)' : 'روابط التواصل الاجتماعي (مشتركة بكل الصفحات)'}
          </p>
          {renderSidebarLink('social.facebook', isEn ? 'Facebook URL' : 'رابط فيسبوك')}
          {renderSidebarLink('social.youtube', isEn ? 'YouTube URL' : 'رابط يوتيوب')}
          {renderSidebarLink('social.linkedin', isEn ? 'LinkedIn URL' : 'رابط لينكدإن')}
          {renderSidebarLink('social.instagram', isEn ? 'Instagram URL' : 'رابط إنستجرام')}
          {renderSidebarLink('social.x', isEn ? 'X / Twitter URL' : 'رابط X')}
        </div>
        <div className="border-t border-white/12 pt-2.5 space-y-2.5">
          <p className="text-[11px] font-extrabold text-[#D8CEFF]">
            {isEn ? 'Contact Channel Card Links' : 'روابط بطاقات وقنوات قسم التواصل'}
          </p>
          {renderSidebarLink('contact.partnerCard')}
          {renderSidebarLink('contact.supportCard')}
          {renderSidebarLink('contact.verifyCard')}
          {renderSidebarLink('contact.careersCard')}
          {renderSidebarLink('contact.portalCourses')}
          {renderSidebarLink('contact.portalLogin')}
          {renderSidebarLink('contact.portalPrimaryCta')}
        </div>
      </div>
    );
  }

  if (activeArea === 'footer') {
    const f = draftConfig?.footer ?? {};
    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B94A]/35 bg-[#F5B94A]/12 p-2.5 text-[11px] text-[#EDEDFD]">
          <AlertTriangle className="h-4 w-4 text-[#F5B94A] shrink-0 mt-0.5" />
          <span>{t('editor.sharedNotice')}</span>
        </div>

        <BilingualTextField
          labelAr="الوصف التعريفي في الفوتر"
          labelEn="Footer Tagline"
          valueAr={f.taglineAr}
          valueEn={f.taglineEn}
          contentLocale={contentLocale}
          multiline
          rows={2}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              footer: { ...prev.footer, ...(loc === 'en' ? { taglineEn: val } : { taglineAr: val }) },
            }))
          }
        />
        <BilingualTextField
          labelAr="نص حقوق النشر"
          labelEn="Copyright Text"
          valueAr={f.copyrightAr ?? f.copyrightTextAr}
          valueEn={f.copyrightEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              footer: {
                ...prev.footer,
                ...(loc === 'en' ? { copyrightEn: val } : { copyrightAr: val, copyrightTextAr: val }),
              },
            }))
          }
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <BilingualTextField
            labelAr="نص رابط التحقق من الشهادات"
            labelEn="Certificate Verification Link"
            valueAr={f.verifyLabelAr}
            valueEn={f.verifyLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { verifyLabelEn: val } : { verifyLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="نص رابط الوظائف"
            labelEn="Careers Link Label"
            valueAr={f.careersLabelAr}
            valueEn={f.careersLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { careersLabelEn: val } : { careersLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="عنوان عمود الاستكشاف"
            labelEn="Explore Column Heading"
            valueAr={f.exploreLabelAr}
            valueEn={f.exploreLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { exploreLabelEn: val } : { exploreLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="عنوان عمود البوابة"
            labelEn="Portal Column Heading"
            valueAr={f.portalLabelAr}
            valueEn={f.portalLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { portalLabelEn: val } : { portalLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="نص رابط الشروط والأحكام"
            labelEn="Terms Link Label"
            valueAr={f.termsLabelAr}
            valueEn={f.termsLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { termsLabelEn: val } : { termsLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="نص رابط الخصوصية"
            labelEn="Privacy Link Label"
            valueAr={f.privacyLabelAr}
            valueEn={f.privacyLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en' ? { privacyLabelEn: val } : { privacyLabelAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="نص رابط الاستبدال والاسترجاع"
            labelEn="Return & Refund Link Label"
            valueAr={f.returnRefundLabelAr}
            valueEn={f.returnRefundLabelEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.shortLabel}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                footer: {
                  ...prev.footer,
                  ...(loc === 'en'
                    ? { returnRefundLabelEn: val }
                    : { returnRefundLabelAr: val }),
                },
              }))
            }
          />
        </div>
        <BilingualTextField
          labelAr="ملاحظة التذييل السفلية"
          labelEn="Footer Bottom Note"
          valueAr={f.bottomNoteAr}
          valueEn={f.bottomNoteEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              footer: {
                ...prev.footer,
                ...(loc === 'en' ? { bottomNoteEn: val } : { bottomNoteAr: val }),
              },
            }))
          }
        />

        <div className="border-t border-white/12 pt-2.5 space-y-2.5">
          <p className="text-[11px] font-extrabold text-[#D8CEFF]">
            {isEn ? 'Editorial Footer & Social Destinations (Shared)' : 'وجهات روابط الفوتر والسوشيال ميديا (مشتركة)'}
          </p>
          {renderSidebarLink('footer.verify')}
          {renderSidebarLink('footer.careers')}
          {renderSidebarLink('footer.partnerApply')}
          {renderSidebarLink('footer.allCourses')}
          {renderSidebarLink('footer.terms')}
          {renderSidebarLink('footer.privacy')}
          {renderSidebarLink('footer.returnRefund')}
          {renderSidebarLink('social.facebook', isEn ? 'Footer Facebook Link' : 'رابط فيسبوك في الفوتر')}
          {renderSidebarLink('social.youtube', isEn ? 'Footer YouTube Link' : 'رابط يوتيوب في الفوتر')}
          {renderSidebarLink('social.linkedin', isEn ? 'Footer LinkedIn Link' : 'رابط لينكدإن في الفوتر')}
          {renderSidebarLink('social.instagram', isEn ? 'Footer Instagram Link' : 'رابط إنستجرام في الفوتر')}
          {renderSidebarLink('social.x', isEn ? 'Footer X Link' : 'رابط X في الفوتر')}
        </div>
      </div>
    );
  }

  if (activeArea === 'page') {
    const override = draftConfig?.pageOverrides?.[pageKey] ?? {};
    const pageHeroCfg = draftConfig?.pageHero ?? {};
    const seo = draftConfig?.seo ?? {};
    const isTeachingPage = pageKey === 'teaching';
    const isPolicyPage = isBoslaPolicySlug(pageKey);
    const policySpec = isPolicyPage ? getBoslaPolicySpec(pageKey) : null;
    const pc = draftConfig?.policyContent ?? {};
    const activePolicyTitle =
      contentLocale === 'en'
        ? pc.titleEn ?? policySpec?.titleEn ?? ''
        : pc.titleAr ?? policySpec?.titleAr ?? '';
    const activePolicyBody =
      contentLocale === 'en'
        ? pc.bodyEn ?? (policySpec ? formatBoslaPolicyBody(policySpec.slug, 'en') : '')
        : pc.bodyAr ?? (policySpec ? formatBoslaPolicyBody(policySpec.slug, 'ar') : '');
    const isEnPendingReview = pc.enReviewStatus !== 'PUBLISHED';
    const defaultHeroImageForPage = isTeachingPage ? '/images/teaching/teach-hero-field.webp' : '';

    return (
      <div className="space-y-3">
        <p className="text-[11px] text-[#C2C9EC]">
          {isEn ? 'Customize current route' : 'تخصيص الصفحة الفرعية الحالية'} (
          <bdi dir="ltr">/{pageKey === 'home' ? '' : pageKey}</bdi>):
        </p>

        {(isTeachingPage || Boolean(pageHeroCfg.imageUrl)) && (
          <div
            data-testid="page-hero-inspector-card"
            className="rounded-xl border border-[#D8CEFF]/30 bg-[#142660]/85 p-3 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5 text-[#D8CEFF]" />
                {isEn ? 'Page Hero Photo & Crop' : 'صورة الهيرو ونقطة القص'}
              </p>
              <span className="rounded bg-[#5E22DC] px-2 py-0.5 text-[10px] font-extrabold text-white">
                {contentLocale.toUpperCase()}
              </span>
            </div>

            {isTeachingPage && (
              <p className="text-[10px] leading-relaxed text-[#C2C9EC]">
                {isEn
                  ? 'Edits apply independently for the active language (AR/EN). Apply CTA actions automatically keep using live server account state.'
                  : 'التعديلات هنا وفي «نصوص الصفحة» مستقلة لكل لغة (AR/EN)، وتظل أفعال أزرار التقديم مرتبطة تلقائيًا بحالة الحساب.'}
              </p>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#C2C9EC]">
                  {isEn ? 'Hero Image URL' : 'رابط صورة الهيرو'}
                </label>
                <div className="flex items-center gap-1.5">
                  {defaultHeroImageForPage && (
                    <button
                      type="button"
                      data-testid="page-hero-reset-image-btn"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          pageHero: {
                            ...(prev.pageHero || {}),
                            imageUrl: defaultHeroImageForPage,
                            focalX: 50,
                            focalY: 20,
                          },
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#080F3A] px-2 py-1 text-[10px] font-bold text-[#D8CEFF] hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{isEn ? 'Reset' : 'افتراضي'}</span>
                    </button>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5]">
                    {uploadingKey === 'pageHeroImg' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    <span>{isEn ? 'Upload' : 'رفع صورة'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handleImageUpload(e.target.files?.[0] || null, 'pageHeroImg', (url) =>
                          updateDraft((prev) => ({
                            ...prev,
                            pageHero: { ...(prev.pageHero || {}), imageUrl: url },
                          })),
                        )
                      }
                    />
                  </label>
                </div>
              </div>
              <input
                dir="ltr"
                data-testid="page-hero-image-url-input"
                className={fieldCls}
                value={pageHeroCfg.imageUrl ?? defaultHeroImageForPage}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    pageHero: { ...(prev.pageHero || {}), imageUrl: e.target.value },
                  }))
                }
              />
            </div>

            <BilingualTextField
              labelAr="النص البديل للصورة (Alt)"
              labelEn="Hero Image Alt Text"
              valueAr={pageHeroCfg.altAr}
              valueEn={pageHeroCfg.altEn}
              contentLocale={contentLocale}
              dataTestId="page-hero-alt-input"
              maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
              uiIsEn={isEn}
              onChange={(val, loc) =>
                updateDraft((prev) => ({
                  ...prev,
                  pageHero: {
                    ...(prev.pageHero || {}),
                    ...(loc === 'en' ? { altEn: val } : { altAr: val }),
                  },
                }))
              }
            />

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#C2C9EC]">
                  {isEn
                    ? `Horizontal Focal (${pageHeroCfg.focalX ?? 50}%)`
                    : `نقطة التركيز الأفقية (${pageHeroCfg.focalX ?? 50}%)`}
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  data-testid="page-hero-focal-x"
                  value={pageHeroCfg.focalX ?? 50}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      pageHero: { ...(prev.pageHero || {}), focalX: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#5E22DC]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#C2C9EC]">
                  {isEn
                    ? `Vertical Focal (${pageHeroCfg.focalY ?? 20}%)`
                    : `نقطة التركيز الرأسية (${pageHeroCfg.focalY ?? 20}%)`}
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  data-testid="page-hero-focal-y"
                  value={pageHeroCfg.focalY ?? 20}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      pageHero: { ...(prev.pageHero || {}), focalY: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#5E22DC]"
                />
              </div>
            </div>
          </div>
        )}

        {isPolicyPage && policySpec && (
          <div className="rounded-xl border border-[#D8CEFF]/30 bg-[#142660]/85 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-white">
                {isEn ? 'Policy Title & Full Content' : 'عنوان السياسة ونصها الكامل'}
              </p>
              <span className="rounded bg-[#5E22DC] px-2 py-0.5 text-[10px] font-extrabold text-white">
                {contentLocale.toUpperCase()}
              </span>
            </div>

            {isEnPendingReview && (
              <div
                data-testid="policy-en-review-banner"
                className="rounded-xl border border-[#F5B94A]/45 bg-[#F5B94A]/14 p-2.5 text-[11px] leading-relaxed text-[#FDE68A]"
              >
                {contentLocale === 'en'
                  ? isEn
                    ? 'A faithful English translation is ready below for your review before publishing. Any edits to EN remain isolated from Arabic.'
                    : 'الترجمة الإنجليزية الأمينة مجهزة أدناه للمراجعة قبل النشر. راجع العنوان والنص وعدّلهما بحرية ثم انقر «نشر التعديلات الآن (EN)» مع بقاء العربية مستقلة تمامًا.'
                  : isEn
                    ? 'An English draft translation is ready for review — switch to EN when ready to inspect and publish it independently.'
                    : 'توجد ترجمة إنجليزية أمينة مجهزة في الحقول المستقلة (EN) وبانتظار مراجعتك قبل النشر.'}
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="policy-editor-title-input"
                className="block text-[11px] font-bold text-[#D8CEFF]"
              >
                {isEn
                  ? `Policy Title (${contentLocale.toUpperCase()})`
                  : `عنوان السياسة (${contentLocale.toUpperCase()})`}
              </label>
              <input
                id="policy-editor-title-input"
                data-testid="policy-editor-title-input"
                dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                value={activePolicyTitle}
                maxLength={200}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  updateDraft((prev) => ({
                    ...prev,
                    policyContent: {
                      ...(prev.policyContent || {}),
                      ...(contentLocale === 'en' ? { titleEn: nextVal } : { titleAr: nextVal }),
                    },
                  }));
                }}
                className="w-full min-h-[38px] rounded-xl border border-white/20 bg-[#080F3A] px-3 py-1.5 text-xs text-white focus:border-[#D8CEFF] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="policy-editor-body-textarea"
                className="block text-[11px] font-bold text-[#D8CEFF]"
              >
                {isEn
                  ? `Policy Clauses & Business Details (${contentLocale.toUpperCase()})`
                  : `بنود السياسة وبيانات النشاط (${contentLocale.toUpperCase()})`}
              </label>
              <textarea
                id="policy-editor-body-textarea"
                data-testid="policy-editor-body-textarea"
                dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                rows={10}
                value={activePolicyBody}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  updateDraft((prev) => ({
                    ...prev,
                    policyContent: {
                      ...(prev.policyContent || {}),
                      ...(contentLocale === 'en' ? { bodyEn: nextVal } : { bodyAr: nextVal }),
                    },
                  }));
                }}
                className="w-full rounded-xl border border-white/20 bg-[#080F3A] px-3 py-2 text-xs leading-relaxed text-white focus:border-[#D8CEFF] focus:outline-none"
              />
              <p className="text-[10px] text-[#C2C9EC] leading-relaxed">
                {isEn
                  ? 'Put each clause on its own line; lines starting with Business Information: / بيانات النشاط: appear in the details section.'
                  : 'اكتب كل بند في سطر مستقل، وتظهر السطور بعد «بيانات النشاط:» في قسم بيانات النشاط أسفل السياسة.'}
              </p>
            </div>
          </div>
        )}
        <BilingualTextField
          labelAr="عنوان مقدمة الصفحة"
          labelEn="Page Intro Title"
          valueAr={override.titleAr}
          valueEn={override.titleEn}
          contentLocale={contentLocale}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              pageOverrides: {
                ...(prev.pageOverrides || {}),
                [pageKey]: {
                  ...(prev.pageOverrides?.[pageKey] || {}),
                  ...(loc === 'en' ? { titleEn: val } : { titleAr: val }),
                },
              },
            }))
          }
        />
        <BilingualTextField
          labelAr="وصف الصفحة"
          labelEn="Page Intro Subtitle"
          valueAr={override.subtitleAr}
          valueEn={override.subtitleEn}
          contentLocale={contentLocale}
          multiline
          rows={3}
          maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
          uiIsEn={isEn}
          onChange={(val, loc) =>
            updateDraft((prev) => ({
              ...prev,
              pageOverrides: {
                ...(prev.pageOverrides || {}),
                [pageKey]: {
                  ...(prev.pageOverrides?.[pageKey] || {}),
                  ...(loc === 'en' ? { subtitleEn: val } : { subtitleAr: val }),
                },
              },
            }))
          }
        />
        <div className="border-t border-white/12 pt-3 space-y-2.5">
          <p className="text-[11px] font-extrabold text-[#D8CEFF]">
            {isEn
              ? `SEO Metadata (${contentLocale.toUpperCase()})`
              : `إعدادات الـ SEO للغة (${contentLocale.toUpperCase()})`}
          </p>
          <BilingualTextField
            labelAr="عنوان محركات البحث (Meta Title)"
            labelEn="SEO Meta Title"
            valueAr={seo.metaTitleAr}
            valueEn={seo.metaTitleEn}
            contentLocale={contentLocale}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.title}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                seo: {
                  ...(prev.seo || {}),
                  ...(loc === 'en' ? { metaTitleEn: val } : { metaTitleAr: val }),
                },
              }))
            }
          />
          <BilingualTextField
            labelAr="وصف محركات البحث (Meta Description)"
            labelEn="SEO Meta Description"
            valueAr={seo.metaDescriptionAr}
            valueEn={seo.metaDescriptionEn}
            contentLocale={contentLocale}
            multiline
            rows={2}
            maxLength={LIVE_EDITOR_TEXT_LIMITS.subtitle}
            uiIsEn={isEn}
            onChange={(val, loc) =>
              updateDraft((prev) => ({
                ...prev,
                seo: {
                  ...(prev.seo || {}),
                  ...(loc === 'en' ? { metaDescriptionEn: val } : { metaDescriptionAr: val }),
                },
              }))
            }
          />
        </div>
      </div>
    );
  }

  // History, Cross-Locale Copy & Rollback
  return (
    <div className="space-y-3">
      {onRequestCopyFromOtherLocale && (
        <div className="rounded-xl border border-[#D8CEFF]/25 bg-[#142660] p-3 space-y-2">
          <p className="text-[11px] font-bold text-[#EDEDFD]">
            {isEn
              ? `Currently managing isolated ${contentLocale.toUpperCase()} revisions.`
              : `أنت تستعرض الآن سجل إصدارات اللغة (${contentLocale.toUpperCase()}) المنفصل تماماً.`}
          </p>
          <button
            type="button"
            data-testid="onsite-history-copy-locale-btn"
            disabled={copyingLocale}
            onClick={onRequestCopyFromOtherLocale}
            className="w-full min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D8CEFF]/35 bg-[#5E22DC]/25 px-3 text-[11px] font-extrabold text-white hover:bg-[#5E22DC] disabled:opacity-45 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>
              {isEn
                ? `Copy layout from ${contentLocale === 'en' ? 'Arabic (AR)' : 'English (EN)'}`
                : `نسخ التخطيط من ${contentLocale === 'en' ? 'العربية (AR)' : 'الإنجليزية (EN)'}`}
            </span>
          </button>
        </div>
      )}

      <div className="space-y-2.5 max-h-[380px] overflow-y-auto pe-1">
        {historyList.map((rev) => (
          <div
            key={rev.id}
            className="rounded-xl border border-white/12 bg-[#142660] p-3 text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-white">v{formatNumber(rev.versionNumber)}</span>
                <span className="rounded bg-[#080F3A] px-1.5 py-0.5 text-[9px] font-extrabold text-[#D8CEFF]">
                  {(rev.locale || contentLocale).toUpperCase()}
                </span>
              </div>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                  rev.status === 'PUBLISHED'
                    ? 'bg-[#77E2B5]/18 text-[#77E2B5]'
                    : rev.status === 'DRAFT'
                      ? 'bg-[#F5B94A]/18 text-[#F5B94A]'
                      : 'bg-white/10 text-[#C2C9EC]'
                }`}
              >
                {rev.status === 'PUBLISHED'
                  ? isEn
                    ? 'Published'
                    : 'منشور حالياً'
                  : rev.status === 'DRAFT'
                    ? isEn
                      ? 'Draft'
                      : 'مسودة'
                    : isEn
                      ? 'Archived'
                      : 'أرشيف'}
              </span>
            </div>
            {rev.summaryAr && <p className="text-[11px] text-[#C2C9EC]">{rev.summaryAr}</p>}
            <p className="text-[10px] text-[#9CA7D6]">
              {rev.publishedByName
                ? `${isEn ? 'Published by:' : 'نشره:'} ${rev.publishedByName}`
                : `${isEn ? 'Edited by:' : 'عدّله:'} ${rev.editedByName || (isEn ? 'System' : 'النظام')}`}
            </p>
            {rev.status !== 'PUBLISHED' && rev.status !== 'DRAFT' && (
              <button
                type="button"
                data-testid={`onsite-rollback-btn-${rev.id}`}
                disabled={rollingBackId === rev.id}
                onClick={() => void onRollbackRevision(rev.id)}
                className="w-full min-h-[32px] rounded-lg border border-[#D8CEFF]/35 bg-[#5E22DC]/20 text-[11px] font-bold text-[#EDEDFD] hover:bg-[#5E22DC] cursor-pointer"
              >
                {rollingBackId === rev.id
                  ? isEn
                    ? 'Restoring...'
                    : 'جاري الاستعادة...'
                  : isEn
                    ? 'Restore & Publish Revision'
                    : 'استرجاع ونشر هذا الإصدار'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
