'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  Users,
} from 'lucide-react';
import {
  BOSLA_ALLOWED_ACCENTS,
  BOSLA_FONT_CATALOG,
  BOSLA_FONT_OPTIONS,
  BOSLA_THEME_PRESET_IDS,
  BOSLA_THEME_PRESETS,
  type BoslaFontKey,
  type BoslaHeadingScale,
} from '@bosla/shared';
import { apiFetch, API_BASE_URL, ensureCsrfToken, formatEgp, formatNumber } from '@/lib/api';
import { getFontFamilyStackCss } from '@/lib/bosla-fonts';

export type InspectorAreaKey =
  | 'hero'
  | 'header'
  | 'sections'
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

const SECTION_LABELS_AR: Record<string, string> = {
  hero: 'المشهد الافتتاحي (Hero)',
  courses: 'البرامج والكورسات التطبيقية',
  pricing: 'الباقات والأسعار',
  trainers: 'نخبة المدربين وخبراء الميدان',
  testimonials: 'تجارب وآراء المتدربين',
  partners: 'شركاؤنا وزر الشراكة',
  faq: 'الأسئلة الشائعة',
  careers: 'الوظائف وفرص الانضمام',
  contact: 'التواصل المباشر والحسابات',
};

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
  pushToast,
}: {
  activeArea: InspectorAreaKey;
  pageKey: string;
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
  pushToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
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
    onDone: (url: string) => void,
  ) => {
    if (!file) return;
    setUploadingKey(key);
    try {
      const url = await uploadLiveEditorImage(file);
      onDone(url);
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

  if (activeArea === 'hero') {
    const hero = draftConfig?.hero ?? {};
    return (
      <div className="space-y-4">
        <label className="flex items-center justify-between rounded-xl border border-white/15 bg-[#142660] px-3 py-2.5 text-xs font-bold text-white cursor-pointer">
          <span>إظهار قسم الـ Hero على الرئيسية</span>
          <input
            type="checkbox"
            checked={hero.visible !== false}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, hero: { ...prev.hero, visible: e.target.checked } }))
            }
          />
        </label>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-[#C2C9EC]">العنوان الرئيسي (H1)</label>
          <input
            data-testid="onsite-hero-title-input"
            className={fieldCls}
            value={hero.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, hero: { ...prev.hero, titleAr: e.target.value } }))
            }
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-[#C2C9EC]">الوصف التوضيحي</label>
          <textarea
            rows={3}
            className={fieldCls}
            value={hero.subtitleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, hero: { ...prev.hero, subtitleAr: e.target.value } }))
            }
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص الزر الأساسي</label>
            <input
              className={fieldCls}
              value={hero.primaryCtaLabelAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, primaryCtaLabelAr: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">رابط الزر الأساسي</label>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.primaryCtaHref ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, primaryCtaHref: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص الزر الثانوي</label>
            <input
              className={fieldCls}
              value={hero.secondaryCtaLabelAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, secondaryCtaLabelAr: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">رابط الزر الثانوي</label>
            <input
              dir="ltr"
              className={fieldCls}
              value={hero.secondaryCtaHref ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, secondaryCtaHref: e.target.value },
                }))
              }
            />
          </div>
        </div>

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
              value={hero.heroVideoDesktopUrl ?? '/videos/bosla-door-hero-desktop.mp4'}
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
              value={hero.heroVideoMobileUrl ?? '/videos/bosla-door-hero-mobile.mp4'}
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
              fontFamily: getFontFamilyStackCss(typo.headingFont || 'IBM_PLEX_SANS_ARABIC'),
            }}
          >
            <p className="text-xs font-black text-white">
              {BOSLA_FONT_CATALOG[(typo.headingFont || 'IBM_PLEX_SANS_ARABIC') as BoslaFontKey]?.sampleAr}
            </p>
            <p
              dir="ltr"
              className="text-[10px] text-[#C2C9EC]"
              style={{
                fontFamily: getFontFamilyStackCss(typo.bodyFont || 'IBM_PLEX_SANS_ARABIC'),
              }}
            >
              {BOSLA_FONT_CATALOG[(typo.bodyFont || 'IBM_PLEX_SANS_ARABIC') as BoslaFontKey]?.sampleEn}
            </p>
          </div>
        </div>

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
    const order: string[] = Array.isArray(draftConfig?.sectionOrder)
      ? draftConfig.sectionOrder
      : ['hero', 'courses', 'pricing', 'trainers', 'testimonials', 'partners', 'faq', 'careers', 'contact'];

    const move = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= order.length) return;
      const copy = [...order];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      updateDraft((prev) => ({ ...prev, sectionOrder: copy }));
    };

    const toggleSec = (secKey: string) => {
      const targetKey = secKey === 'faq' && !draftConfig?.faq && draftConfig?.faqs ? 'faqs' : secKey;
      updateDraft((prev) => ({
        ...prev,
        [targetKey]: {
          ...(prev[targetKey] || {}),
          visible: prev[targetKey]?.visible === false,
        },
      }));
    };

    return (
      <div className="space-y-2.5">
        <p className="text-[11px] text-[#C2C9EC]">
          أعد ترتيب أقسام الصفحة الرئيسية أو أظهر/أخفِ أي قسم بضغطة واحدة:
        </p>
        {order.map((secKey, idx) => {
          const isVis =
            secKey === 'faq'
              ? draftConfig?.faq?.visible !== false && draftConfig?.faqs?.visible !== false
              : draftConfig?.[secKey]?.visible !== false;
          return (
            <div
              key={secKey}
              className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#142660] px-3 py-2 text-xs"
            >
              <span className={`font-bold ${isVis ? 'text-white' : 'text-white/45 line-through'}`}>
                {SECTION_LABELS_AR[secKey] || secKey}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label="لأعلى"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  className="rounded-lg p-1.5 text-[#C2C9EC] hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="لأسفل"
                  disabled={idx === order.length - 1}
                  onClick={() => move(idx, 1)}
                  className="rounded-lg p-1.5 text-[#C2C9EC] hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={isVis ? 'إخفاء' : 'إظهار'}
                  onClick={() => toggleSec(secKey)}
                  className={`rounded-lg p-1.5 cursor-pointer ${
                    isVis ? 'text-[#77E2B5] hover:bg-white/10' : 'text-[#FF9CAA] hover:bg-white/10'
                  }`}
                >
                  {isVis ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (activeArea === 'header') {
    const h = draftConfig?.header ?? {};
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">اسم العلامة التجارية في الهيدر</label>
          <input
            className={fieldCls}
            value={h.brandNameAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, header: { ...prev.header, brandNameAr: e.target.value } }))
            }
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص زر التسجيل الرئيسي</label>
            <input
              className={fieldCls}
              value={h.ctaLabelAr ?? h.primaryCtaLabelAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  header: { ...prev.header, ctaLabelAr: e.target.value, primaryCtaLabelAr: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">رابط الزر</label>
            <input
              dir="ltr"
              className={fieldCls}
              value={h.ctaHref ?? h.primaryCtaHref ?? '/register'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  header: { ...prev.header, ctaHref: e.target.value, primaryCtaHref: e.target.value },
                }))
              }
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">نص زر تسجيل الدخول</label>
          <input
            className={fieldCls}
            value={h.loginLabelAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, header: { ...prev.header, loginLabelAr: e.target.value } }))
            }
          />
        </div>
        <label className="flex items-center justify-between rounded-xl border border-white/15 bg-[#142660] px-3 py-2 text-xs font-bold text-white cursor-pointer">
          <span>إظهار شريط الإعلانات العلوي</span>
          <input
            type="checkbox"
            checked={Boolean(h.showAnnouncement)}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                header: { ...prev.header, showAnnouncement: e.target.checked },
              }))
            }
          />
        </label>
        {h.showAnnouncement && (
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص شريط الإعلانات</label>
            <input
              className={fieldCls}
              value={h.announcementTextAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  header: { ...prev.header, announcementTextAr: e.target.value },
                }))
              }
            />
          </div>
        )}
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
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم الكورسات</label>
          <input
            className={fieldCls}
            value={c.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, courses: { ...prev.courses, titleAr: e.target.value } }))
            }
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">الوصف</label>
          <textarea
            rows={2}
            className={fieldCls}
            value={c.subtitleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, courses: { ...prev.courses, subtitleAr: e.target.value } }))
            }
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#D8CEFF]">الكورسات البارزة في الشريط</span>
            <a
              href="/admin/courses"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#D8CEFF] hover:underline"
            >
              إدارة المناهج والأسعار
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
                    <span className="truncate font-semibold">{course.titleAr}</span>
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
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم المدربين</label>
            <input
              className={fieldCls}
              value={tr.titleAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  trainers: { ...prev.trainers, titleAr: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">
              سرعة حركة الشريط ({tr.autoSpeedSeconds ?? 32} ثانية)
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
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم الباقات</label>
          <input
            className={fieldCls}
            value={p.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, pricing: { ...prev.pricing, titleAr: e.target.value } }))
            }
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">الوصف</label>
          <textarea
            rows={2}
            className={fieldCls}
            value={p.subtitleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                pricing: { ...prev.pricing, subtitleAr: e.target.value },
              }))
            }
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#D8CEFF]">الباقة المميزة «الأفضل قيمة»</span>
            <a
              href="/admin/memberships"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-bold text-[#D8CEFF] hover:underline inline-flex items-center gap-1"
            >
              إدارة الأسعار الفعلية
              <ExternalLink className="h-3 w-3" />
            </a>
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
                  <span>{pl.nameAr}</span>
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
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم الشركاء</label>
            <input
              className={fieldCls}
              value={partnersCfg.titleAr ?? 'شركاؤنا في التدريب وقطاع الأعمال'}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  partners: {
                    ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                    titleAr: e.target.value,
                  },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">وصف القسم</label>
            <textarea
              rows={2}
              className={fieldCls}
              value={partnersCfg.subtitleAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  partners: {
                    ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                    subtitleAr: e.target.value,
                  },
                }))
              }
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#C2C9EC]">نص زر الشراكة</label>
              <input
                className={fieldCls}
                value={partnersCfg.ctaLabelAr ?? 'انضم كشريك نجاح'}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    partners: {
                      ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                      ctaLabelAr: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#C2C9EC]">وجهة الزر</label>
              <input
                dir="ltr"
                className={fieldCls}
                value={partnersCfg.ctaHref ?? '/partner-apply'}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    partners: {
                      ...(!Array.isArray(prev.partners) ? prev.partners : {}),
                      ctaHref: e.target.value,
                    },
                  }))
                }
              />
            </div>
          </div>
        </div>

        <div className="border-t border-white/12 pt-3 space-y-2.5">
          <p className="text-xs font-extrabold text-[#D8CEFF]">الشركاء المعتمدون ({cmsPartners.length})</p>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {cmsPartners.map((pt) => (
              <div
                key={pt.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-[#142660] p-2 text-xs"
              >
                <span className="font-bold text-white truncate">{pt.nameAr}</span>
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
                رفع
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    void handleImageUpload(e.target.files?.[0] || null, 'newPartner', (url) =>
                      setNewPartner((p) => ({ ...p, logoUrl: url })),
                    )
                  }
                />
              </label>
            </div>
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
    const t = draftConfig?.testimonials ?? {};
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم تجارب المتدربين</label>
          <input
            className={fieldCls}
            value={t.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                testimonials: { ...prev.testimonials, titleAr: e.target.value },
              }))
            }
          />
        </div>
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
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم الأسئلة الشائعة</label>
          <input
            className={fieldCls}
            value={fq.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, faq: { ...prev.faq, titleAr: e.target.value } }))
            }
          />
        </div>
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
    const sc = draftConfig?.social ?? {};
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان قسم التواصل</label>
          <input
            className={fieldCls}
            value={ct.titleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, contact: { ...prev.contact, titleAr: e.target.value } }))
            }
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">واتساب الرسمي</label>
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
            <label className="text-[11px] font-bold text-[#C2C9EC]">البريد الرسمي</label>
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
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">العنوان / المقر</label>
          <input
            className={fieldCls}
            value={ct.addressAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, contact: { ...prev.contact, addressAr: e.target.value } }))
            }
          />
        </div>
        <div className="border-t border-white/12 pt-2.5 space-y-2">
          <p className="text-[11px] font-extrabold text-[#D8CEFF]">حسابات التواصل الاجتماعي</p>
          {[
            ['facebookUrl', 'Facebook'],
            ['youtubeUrl', 'YouTube'],
            ['linkedinUrl', 'LinkedIn'],
            ['instagramUrl', 'Instagram'],
            ['xUrl', 'X / Twitter'],
          ].map(([key, label]) => (
            <input
              key={key}
              dir="ltr"
              className={fieldCls}
              placeholder={`${label} URL`}
              value={sc[key] ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({ ...prev, social: { ...prev.social, [key]: e.target.value } }))
              }
            />
          ))}
        </div>
      </div>
    );
  }

  if (activeArea === 'footer') {
    const f = draftConfig?.footer ?? {};
    return (
      <div className="space-y-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">الوصف التعريفي في الفوتر</label>
          <textarea
            rows={2}
            className={fieldCls}
            value={f.taglineAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({ ...prev, footer: { ...prev.footer, taglineAr: e.target.value } }))
            }
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">نص حقوق النشر</label>
          <input
            className={fieldCls}
            value={f.copyrightAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                footer: { ...prev.footer, copyrightAr: e.target.value },
              }))
            }
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص رابط التحقق من الشهادات</label>
            <input
              className={fieldCls}
              value={f.verifyLabelAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  footer: { ...prev.footer, verifyLabelAr: e.target.value },
                }))
              }
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-[#C2C9EC]">نص رابط الوظائف</label>
            <input
              className={fieldCls}
              value={f.careersLabelAr ?? ''}
              onChange={(e) =>
                updateDraft((prev) => ({
                  ...prev,
                  footer: { ...prev.footer, careersLabelAr: e.target.value },
                }))
              }
            />
          </div>
        </div>
      </div>
    );
  }

  if (activeArea === 'page') {
    const override = draftConfig?.pageOverrides?.[pageKey] ?? {};
    return (
      <div className="space-y-3">
        <p className="text-[11px] text-[#C2C9EC]">
          تخصيص الصفحة الفرعية الحالية (<bdi dir="ltr">/{pageKey === 'home' ? '' : pageKey}</bdi>):
        </p>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">عنوان مقدمة الصفحة</label>
          <input
            className={fieldCls}
            value={override.titleAr ?? ''}
            placeholder="عنوان مخصص لهذه الصفحة"
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                pageOverrides: {
                  ...(prev.pageOverrides || {}),
                  [pageKey]: { ...(prev.pageOverrides?.[pageKey] || {}), titleAr: e.target.value },
                },
              }))
            }
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-[#C2C9EC]">وصف الصفحة</label>
          <textarea
            rows={3}
            className={fieldCls}
            placeholder="وصف مختصر يظهر أعلى الصفحة"
            value={override.subtitleAr ?? ''}
            onChange={(e) =>
              updateDraft((prev) => ({
                ...prev,
                pageOverrides: {
                  ...(prev.pageOverrides || {}),
                  [pageKey]: { ...(prev.pageOverrides?.[pageKey] || {}), subtitleAr: e.target.value },
                },
              }))
            }
          />
        </div>
      </div>
    );
  }

  // History & Rollback
  return (
    <div className="space-y-2.5 max-h-[420px] overflow-y-auto pe-1">
      {historyList.map((rev) => (
        <div
          key={rev.id}
          className="rounded-xl border border-white/12 bg-[#142660] p-3 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-white">v{formatNumber(rev.versionNumber)}</span>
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
                ? 'منشور حالياً'
                : rev.status === 'DRAFT'
                  ? 'مسودة'
                  : 'أرشيف'}
            </span>
          </div>
          {rev.summaryAr && <p className="text-[11px] text-[#C2C9EC]">{rev.summaryAr}</p>}
          <p className="text-[10px] text-[#9CA7D6]">
            {rev.publishedByName
              ? `نشره: ${rev.publishedByName}`
              : `عدّله: ${rev.editedByName || 'النظام'}`}
          </p>
          {rev.status !== 'PUBLISHED' && rev.status !== 'DRAFT' && (
            <button
              type="button"
              disabled={rollingBackId === rev.id}
              onClick={() => void onRollbackRevision(rev.id)}
              className="w-full min-h-[32px] rounded-lg border border-[#D8CEFF]/35 bg-[#5E22DC]/20 text-[11px] font-bold text-[#EDEDFD] hover:bg-[#5E22DC] cursor-pointer"
            >
              {rollingBackId === rev.id ? 'جاري الاستعادة...' : 'استرجاع ونشر هذا الإصدار'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
