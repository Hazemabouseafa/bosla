'use client';

import { TextInput, TextArea, SelectInput } from '@/components/ui/FormControls';
import { LoadingIcon } from '@/components/ui/LoadingIcon';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

import React, { useCallback, useEffect, useState } from 'react';
import {
  History,
  Layout,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildCanonicalSectionsFromLayout,
  type BoslaLocale,
  type LiveSectionType,
} from '@bosla/shared';
import { apiFetch, API_BASE_URL, ensureCsrfToken } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  ADMIN_PANEL_THEME,
  CustomSectionInspector,
  ModularSectionsManager,
} from '@/components/live-editor/LiveEditorBilingualControls';
import { uploadLiveEditorImage } from '@/components/live-editor/BoslaLiveInspectorPanels';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
  textareaClassName,
} from '@/components/ui/primitives';

type EditorTargetArea =
  | 'sections'
  | 'section_item'
  | 'header'
  | 'hero'
  | 'courses'
  | 'trainers'
  | 'testimonials'
  | 'pricing'
  | 'partners'
  | 'careers'
  | 'faqs'
  | 'social'
  | 'contact'
  | 'footer'
  | 'history';

type ViewportSize = 'DESKTOP' | 'TABLET' | 'MOBILE';

export function AdminLiveSiteEditorPanel({
  onNavigateToPlansManagement,
}: {
  onNavigateToPlansManagement?: () => void;
}) {
  const { pushToast } = useAuth();
  const { isEn, formatEgp, formatNumber, formatDateTime } = useI18n();

  const [loading, setLoading] = useState(true);
  const [stateData, setStateData] = useState<any | null>(null);
  const [draftConfig, setDraftConfig] = useState<any | null>(null);
  const [baseVersion, setBaseVersion] = useState<number>(1);
  const [activeArea, setActiveArea] = useState<EditorTargetArea>('hero');
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>('hero');
  const [contentLocale, setContentLocale] = useState<BoslaLocale>('ar');
  const [viewport, setViewport] = useState<ViewportSize>('DESKTOP');

  const [savingDraft, setSavingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [publishSummary, setPublishSummary] = useState('');
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);
  const [copyingLocale, setCopyingLocale] = useState(false);
  const [newPartner, setNewPartner] = useState({ nameAr: '', websiteUrl: '', logoUrl: '' });
  const [savingNewPartner, setSavingNewPartner] = useState(false);

  const loadEditorState = useCallback(async () => {
    setLoading(true);
    setConflictError(null);
    try {
      const res = await apiFetch<any>(`/admin/live-editor/state?pageKey=home&locale=${contentLocale}`);
      setStateData(res);
      const rawCfg = res?.draft?.config ?? res?.draftConfig ?? res?.publishedConfig ?? {};
      const cfg = {
        ...rawCfg,
        sections: buildCanonicalSectionsFromLayout(rawCfg),
      };
      setDraftConfig(structuredClone(cfg));
      setBaseVersion(
        res?.draft?.versionNumber ??
          res?.currentDraftVersion ??
          res?.published?.versionNumber ??
          0,
      );
    } catch (err: any) {
      pushToast(err?.message || 'تعذر تحميل بيانات محرر الموقع المباشر', 'error');
    } finally {
      setLoading(false);
    }
  }, [contentLocale, pushToast]);

  useEffect(() => {
    void loadEditorState();
  }, [loadEditorState]);

  const handleSaveDraft = async () => {
    if (!draftConfig || savingDraft) return;
    setSavingDraft(true);
    setConflictError(null);
    try {
      const res = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          locale: contentLocale,
          baseVersion,
          summaryAr: publishSummary.trim() || `حفظ مسودة تخصيص الموقع (${contentLocale.toUpperCase()})`,
          config: draftConfig,
          textOverrides: draftConfig?.textOverrides,
          sharedTextOverrides: draftConfig?.sharedTextOverrides,
          syncSharedChrome: true,
        }),
      });
      const cfg = res?.draft?.config ?? res?.draftConfig ?? draftConfig;
      setDraftConfig(structuredClone(cfg));
      const nextVer =
        res?.draft?.versionNumber ?? res?.currentDraftVersion ?? baseVersion;
      setBaseVersion(nextVer);
      setStateData((prev: any) => ({
        ...prev,
        ...res,
        hasUnpublishedChanges: true,
      }));
      pushToast(`تم حفظ مسودة (${contentLocale.toUpperCase()}) بنجاح (لم تُنشر للزوار بعد)`, 'success');
    } catch (err: any) {
      if (err?.status === 409 || String(err?.message || '').includes('تعارض')) {
        setConflictError(
          err?.message ||
            'حدث تعارض في الإصدار لأن مسؤولاً آخر قام بتحديث الصفحة. يرجى تحديث الحالة.',
        );
      } else {
        pushToast(err?.message || 'تعذر حفظ المسودة', 'error');
      }
    } finally {
      setSavingDraft(false);
    }
  };

  const handlePublish = async () => {
    if (!draftConfig || publishing) return;
    setPublishing(true);
    setConflictError(null);
    try {
      // Save latest draft state first, then publish
      const draftRes = await apiFetch<any>('/admin/live-editor/draft', {
        method: 'PUT',
        body: JSON.stringify({
          pageKey: 'home',
          locale: contentLocale,
          baseVersion,
          summaryAr: publishSummary.trim() || `تحديث قبل النشر (${contentLocale.toUpperCase()})`,
          config: draftConfig,
          textOverrides: draftConfig?.textOverrides,
          sharedTextOverrides: draftConfig?.sharedTextOverrides,
          syncSharedChrome: true,
        }),
      });
      const currentBase =
        draftRes?.draft?.versionNumber ??
        draftRes?.currentDraftVersion ??
        baseVersion;

      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          locale: contentLocale,
          baseVersion: currentBase,
          publishShared: true,
          summaryAr:
            publishSummary.trim() || `نشر تعديلات واجهة الموقع (${contentLocale.toUpperCase()})`,
        }),
      });
      const nextBase =
        pubRes?.nextDraftVersion ??
        pubRes?.draft?.versionNumber ??
        pubRes?.published?.versionNumber ??
        currentBase + 1;
      setBaseVersion(nextBase);
      setStateData((prev: any) => ({
        ...prev,
        ...pubRes,
        hasUnpublishedChanges: false,
      }));
      setPublishSummary('');
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(
        () => {},
      );
      pushToast(`تم نشر تعديلات اللغة (${contentLocale.toUpperCase()}) للزوار بنجاح!`, 'success');
    } catch (err: any) {
      if (err?.status === 409 || String(err?.message || '').includes('تعارض')) {
        setConflictError(
          err?.message ||
            'حدث تعارض في الإصدار لأن مسؤولاً آخر قام بالنشر قبلك. يرجى تحديث الحالة.',
        );
      } else {
        pushToast(err?.message || 'تعذر نشر التعديلات', 'error');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (revisionId: string) => {
    if (rollingBackId) return;
    setRollingBackId(revisionId);
    try {
      await apiFetch<any>(
        `/admin/live-editor/rollback/${revisionId}?pageKey=home&locale=${contentLocale}`,
        { method: 'POST' },
      );
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(
        () => {},
      );
      await loadEditorState();
      pushToast('تمت استعادة الإصدار السابق ونشره للزوار فوراً', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر استعادة الإصدار السابق', 'error');
    } finally {
      setRollingBackId(null);
    }
  };

  const handleCopyFromOtherLocale = async () => {
    if (copyingLocale) return;
    setCopyingLocale(true);
    const fromLoc: BoslaLocale = contentLocale === 'en' ? 'ar' : 'en';
    try {
      await apiFetch<any>('/admin/live-editor/copy-locale', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          sourceLocale: fromLoc,
          targetLocale: contentLocale,
          includeSharedChrome: true,
        }),
      });
      await loadEditorState();
      pushToast(
        `تم نسخ تخطيط (${fromLoc.toUpperCase()}) إلى مسودة (${contentLocale.toUpperCase()})`,
        'success',
      );
    } catch (err: any) {
      pushToast(err?.message || 'تعذر النسخ من اللغة الأخرى', 'error');
    } finally {
      setCopyingLocale(false);
    }
  };

  const handleUploadMedia = async (
    file: File | null,
    targetKey: 'heroImage1Url' | 'heroImage2Url',
  ) => {
    if (!file) return;
    setUploadingImageKey(targetKey);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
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
      if (!res.ok) throw new Error('تعذر رفع الصورة');
      const json = await res.json();
      const url = json?.data?.url ?? json?.url;
      if (url) {
        setDraftConfig((prev: any) => ({
          ...prev,
          hero: {
            ...prev.hero,
            [targetKey]: url,
            ...(targetKey === 'heroImage1Url'
              ? { backgroundDesktopUrl: url }
              : { backgroundMobileUrl: url }),
          },
        }));
        pushToast('تم رفع الصورة عبر مكتبة الوسائط وتحديث المعاينة المباشرة', 'success');
      }
    } catch (err: any) {
      pushToast(err?.message || 'تعذر رفع الصورة', 'error');
    } finally {
      setUploadingImageKey(null);
    }
  };

  if (loading || !draftConfig) {
    return (
      <Card className="p-8 text-center">
        <LoadingIcon className="mx-auto h-7 w-7 text-indigo-400" />
        <p className="mt-2 text-sm font-semibold text-slate-300">
          جارٍ تحميل محرر واجهة الموقع المباشر (Live Editor)...
        </p>
      </Card>
    );
  }

  const availableCourses: any[] =
    stateData?.availableCourses ?? stateData?.availablePublishedCourses ?? [];
  const availablePlans: any[] = stateData?.availablePlans ?? [];
  const historyList: any[] = stateData?.revisions ?? stateData?.history ?? [];

  const AREA_TABS: Array<{ id: EditorTargetArea; label: string }> = [
    { id: 'hero', label: isEn ? 'Hero & Door Video' : 'الـ Hero والمشهد' },
    { id: 'sections', label: isEn ? 'Page Sections' : 'أقسام الصفحة' },
    { id: 'section_item', label: isEn ? 'Custom Block' : 'العنصر المخصص' },
    { id: 'header', label: isEn ? 'Header' : 'الهيدر والإعلان' },
    { id: 'courses', label: isEn ? 'Featured Courses' : 'الكورسات المميزة' },
    { id: 'trainers', label: isEn ? 'Instructors' : 'شريط المدربين' },
    { id: 'testimonials', label: isEn ? 'Testimonials' : 'آراء المتدربين' },
    { id: 'pricing', label: isEn ? 'Pricing & Plans' : 'الباقات والأسعار' },
    { id: 'partners', label: isEn ? 'Partners' : 'الشركاء' },
    { id: 'careers', label: isEn ? 'Careers' : 'الوظائف' },
    { id: 'faqs', label: isEn ? 'FAQs' : 'الأسئلة الشائعة' },
    { id: 'social', label: isEn ? 'Social' : 'التواصل الاجتماعي' },
    { id: 'contact', label: isEn ? 'Contact Info' : 'بيانات التواصل' },
    { id: 'footer', label: isEn ? 'Footer' : 'الفوتر والتحقق' },
    { id: 'history', label: `${isEn ? 'Revisions' : 'سجل الإصدارات'} (${formatNumber(historyList.length)})` },
  ];

  const handlePanelUploadImage = async (
    file: File | null,
    key: string,
    onDone: (url: string) => void,
  ) => {
    if (!file) return;
    setUploadingImageKey(key);
    try {
      const url = await uploadLiveEditorImage(file);
      onDone(url);
      pushToast(isEn ? 'Image uploaded successfully' : 'تم رفع الصورة وتحديث المعاينة الحية', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Image upload failed' : 'تعذر رفع الصورة'), 'error');
    } finally {
      setUploadingImageKey(null);
    }
  };

  const previewWidthClass =
    viewport === 'MOBILE'
      ? 'max-w-[375px] mx-auto'
      : viewport === 'TABLET'
      ? 'max-w-[768px] mx-auto'
      : 'w-full';

  return (
    <div className="space-y-5" data-testid="admin-live-site-editor">
      {/* Top Control Bar: Version Status, Viewport Switcher, Save Draft vs Publish */}
      <Card className="p-4 sm:p-5 border-indigo-500/25">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="purple">تخصيص الموقع (Live Editor)</Badge>
              <Badge tone="success">
                الإصدار المنشور للزوار: v{formatNumber(stateData?.published?.versionNumber ?? 1)}
              </Badge>
              {stateData?.hasUnpublishedChanges ? (
                <Badge tone="warning">يوجد تعديلات مسودة غير منشورة</Badge>
              ) : (
                <Badge tone="info">المسودة مطابقة للمنشور</Badge>
              )}
              <a
                href="/?liveEdit=1"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5E22DC] px-3 py-1 text-xs font-extrabold text-white hover:bg-[#3002A5] transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>فتح المحرر التفاعلي فوق الموقع (WYSIWYG)</span>
              </a>
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-[var(--bosla-color-white)]">
              {isEn
                ? 'Manage Homepage, Header, Footer & Plans With Live Preview'
                : 'إدارة الصفحة الرئيسية والهيدر والفوتر والباقات بمعاينة فورية'}
            </h2>
            <p className="text-xs text-[var(--bosla-color-ink-muted)]">
              {isEn
                ? 'Edit copy, assets, and section ordering in draft mode without affecting live visitors, then click Publish.'
                : 'عدّل النصوص والصور والأزرار وترتيب الأقسام في المسودة دون التأثير على الزوار، ثم اضغط «نشر التعديلات» عند الاعتماد.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Content Language Toggle (AR / EN) */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--bosla-color-border-subtle)] bg-[var(--bosla-color-surface)] p-1">
              <button
                type="button"
                data-testid="live-editor-content-locale-ar"
                onClick={() => setContentLocale('ar')}
                className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                  contentLocale === 'ar'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                    : 'text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                }`}
              >
                AR
              </button>
              <button
                type="button"
                data-testid="live-editor-content-locale-en"
                onClick={() => setContentLocale('en')}
                className={`rounded-lg px-2.5 py-1 text-xs font-extrabold cursor-pointer ${
                  contentLocale === 'en'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                    : 'text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                disabled={copyingLocale}
                onClick={() => void handleCopyFromOtherLocale()}
                className="rounded-lg border border-white/10 px-2 py-1 text-[11px] font-bold text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)] cursor-pointer disabled:opacity-40"
              >
                {copyingLocale
                  ? '...'
                  : isEn
                    ? `Copy ${contentLocale === 'en' ? 'AR' : 'EN'}`
                    : `نسخ من ${contentLocale === 'en' ? 'AR' : 'EN'}`}
              </button>
            </div>

            {/* Viewport Switcher: Desktop / Tablet / Mobile */}
            <div
              className="inline-flex rounded-xl border border-[var(--bosla-color-border-subtle)] bg-[var(--bosla-color-surface)] p-1"
              role="group"
              aria-label={isEn ? 'Preview Viewport' : 'حجم شاشة المعاينة'}
            >
              <button
                type="button"
                data-testid="live-editor-viewport-desktop"
                onClick={() => setViewport('DESKTOP')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  viewport === 'DESKTOP'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                    : 'text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>{isEn ? 'Desktop' : 'ديسكتوب'}</span>
              </button>
              <button
                type="button"
                data-testid="live-editor-viewport-tablet"
                onClick={() => setViewport('TABLET')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  viewport === 'TABLET'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                    : 'text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                }`}
              >
                <Tablet className="h-3.5 w-3.5" />
                <span>{isEn ? 'Tablet' : 'تابلت'}</span>
              </button>
              <button
                type="button"
                data-testid="live-editor-viewport-mobile"
                onClick={() => setViewport('MOBILE')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  viewport === 'MOBILE'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                    : 'text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>{isEn ? 'Mobile' : 'موبايل'}</span>
              </button>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="live-editor-save-draft-btn"
              disabled={savingDraft || publishing}
              onClick={() => void handleSaveDraft()}
            >
              {savingDraft ? (
                <LoadingIcon className="h-4 w-4" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              حفظ كمسودة
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="live-editor-publish-btn"
              disabled={publishing || savingDraft}
              onClick={() => void handlePublish()}
            >
              {publishing ? (
                <LoadingIcon className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              نشر التعديلات للزوار
            </Button>
          </div>
        </div>

        {conflictError && (
          <div className="mt-4" data-testid="live-editor-conflict-banner">
            <AlertBanner tone="danger" title="تعارض في إصدار التعديل (Optimistic Lock 409)">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{conflictError}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadEditorState()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  تحديث الحالة لأحدث إصدار
                </Button>
              </div>
            </AlertBanner>
          </div>
        )}
      </Card>

      {/* Main Split Workspace: Controls (5 cols) + Interactive Live Preview (7 cols) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Right/Start Column in RTL: Section Navigation + Active Section Form */}
        <div className="lg:col-span-5 space-y-4">
          <Card className="p-3">
            <div className="flex flex-wrap gap-1.5">
              {AREA_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`live-editor-tab-${t.id}`}
                  onClick={() => setActiveArea(t.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                    activeArea === t.id
                      ? 'bg-[var(--bosla-color-purple-royal)] text-white'
                      : 'bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink-muted)] hover:text-[var(--bosla-color-white)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            {/* 1. HERO SETTINGS */}
            {activeArea === 'hero' && (
              <div className="space-y-4" data-testid="live-editor-panel-hero">
                <h3 className="text-sm font-extrabold text-[var(--bosla-color-white)]">
                  {isEn ? 'Hero & Scroll-Door Settings' : 'تعديل قسم الـ Hero والمشهد الانتقالي'} (
                  {contentLocale.toUpperCase()})
                </h3>
                <Field label={contentLocale === 'en' ? 'Hero Badge (EN)' : 'الشارة العلوية (Badge)'}>
                  <TextInput
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    data-testid="live-editor-hero-badge"
                    value={
                      contentLocale === 'en'
                        ? draftConfig.hero?.badgeEn ?? ''
                        : draftConfig.hero?.badgeAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: {
                          ...draftConfig.hero,
                          ...(contentLocale === 'en'
                            ? { badgeEn: e.target.value }
                            : { badgeAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>
                <Field label={contentLocale === 'en' ? 'Hero Headline (EN)' : 'العنوان الرئيسي في الـ Hero'}>
                  <TextInput
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    data-testid="live-editor-hero-title"
                    value={
                      contentLocale === 'en'
                        ? draftConfig.hero?.titleEn ?? ''
                        : draftConfig.hero?.titleAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: {
                          ...draftConfig.hero,
                          ...(contentLocale === 'en'
                            ? { titleEn: e.target.value }
                            : { titleAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>
                <Field label={contentLocale === 'en' ? 'Hero Subtitle (EN)' : 'الوصف الفرعي في الـ Hero'}>
                  <TextArea
                    rows={3}
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    data-testid="live-editor-hero-subtitle"
                    value={
                      contentLocale === 'en'
                        ? draftConfig.hero?.subtitleEn ?? ''
                        : draftConfig.hero?.subtitleAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        hero: {
                          ...draftConfig.hero,
                          ...(contentLocale === 'en'
                            ? { subtitleEn: e.target.value }
                            : { subtitleAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="نص الزر الرئيسي">
                    <TextInput
                      value={draftConfig.hero?.primaryCtaLabelAr ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            primaryCtaLabelAr: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="رابط الزر الرئيسي">
                    <TextInput
                      dir="ltr"
                      value={draftConfig.hero?.primaryCtaHref ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            primaryCtaHref: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="نص الزر الثانوي">
                    <TextInput
                      value={draftConfig.hero?.secondaryCtaLabelAr ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            secondaryCtaLabelAr: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="رابط الزر الثانوي">
                    <TextInput
                      dir="ltr"
                      value={draftConfig.hero?.secondaryCtaHref ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            secondaryCtaHref: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                </div>

                {/* Hero Door Video & Poster Media Controls (Linked to Existing Media System) */}
                <div className="grid gap-3 sm:grid-cols-2 pt-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2">
                    <span className="text-xs font-extrabold text-slate-200">
                      صورة البداية / Poster للكمبيوتر
                    </span>
                    <input
                      dir="ltr"
                      data-testid="live-editor-hero-poster-desktop"
                      value={draftConfig.hero?.heroImage1Url ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            heroImage1Url: e.target.value,
                            backgroundDesktopUrl: e.target.value,
                          },
                        })
                      }
                      className={`${inputClassName} text-xs`}
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-800">
                      <Upload className="h-3 w-3" />
                      <span>
                        {uploadingImageKey === 'heroImage1Url'
                          ? 'جارٍ الرفع...'
                          : 'رفع Poster بديل'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadMedia(
                            e.target.files?.[0] ?? null,
                            'heroImage1Url',
                          )
                        }
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2">
                    <span className="text-xs font-extrabold text-slate-200">
                      صورة البداية / Poster للموبايل
                    </span>
                    <input
                      dir="ltr"
                      data-testid="live-editor-hero-poster-mobile"
                      value={draftConfig.hero?.heroImage2Url ?? draftConfig.hero?.backgroundMobileUrl ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: {
                            ...draftConfig.hero,
                            heroImage2Url: e.target.value,
                            backgroundMobileUrl: e.target.value,
                          },
                        })
                      }
                      className={`${inputClassName} text-xs`}
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-800">
                      <Upload className="h-3 w-3" />
                      <span>
                        {uploadingImageKey === 'heroImage2Url'
                          ? 'جارٍ الرفع...'
                          : 'رفع Poster للموبايل'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadMedia(
                            e.target.files?.[0] ?? null,
                            'heroImage2Url',
                          )
                        }
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-1.5">
                    <span className="text-xs font-extrabold text-slate-200">
                      مصدر فيديو الـ Hero للكمبيوتر (MP4)
                    </span>
                    <input
                      dir="ltr"
                      data-testid="live-editor-hero-video-desktop"
                      placeholder="/videos/bosla-door-hero-desktop.mp4?v=20261202"
                      value={draftConfig.hero?.heroVideoDesktopUrl ?? '/videos/bosla-door-hero-desktop.mp4?v=20261202'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, heroVideoDesktopUrl: e.target.value },
                        })
                      }
                      className={`${inputClassName} text-xs`}
                    />
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-1.5">
                    <span className="text-xs font-extrabold text-slate-200">
                      مصدر فيديو الـ Hero للموبايل (MP4)
                    </span>
                    <input
                      dir="ltr"
                      data-testid="live-editor-hero-video-mobile"
                      placeholder="/videos/bosla-door-hero-mobile.mp4?v=20261202"
                      value={draftConfig.hero?.heroVideoMobileUrl ?? '/videos/bosla-door-hero-mobile.mp4?v=20261202'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, heroVideoMobileUrl: e.target.value },
                        })
                      }
                      className={`${inputClassName} text-xs`}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>نقطة الارتكاز الأفقي لـ Hero ({draftConfig.hero?.focalX ?? 50}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftConfig.hero?.focalX ?? 50}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, focalX: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </label>
                  <label className="space-y-1 text-xs text-slate-300">
                    <span>نقطة الارتكاز الرأسي لـ Hero ({draftConfig.hero?.focalY ?? 8}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={draftConfig.hero?.focalY ?? 8}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          hero: { ...draftConfig.hero, focalY: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-indigo-500"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* 1.7 TRAINERS MARQUEE SETTINGS */}
            {activeArea === 'trainers' && (
              <div className="space-y-4" data-testid="live-editor-panel-trainers">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-100">
                    قسم المدربين والخبراء (Marquee)
                  </h3>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                    <input
                      type="checkbox"
                      checked={draftConfig.trainers?.visible !== false}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          trainers: { ...draftConfig.trainers, visible: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-indigo-600"
                    />
                    <span>ظاهر بالرئيسية</span>
                  </label>
                </div>
                <Field label="عنوان القسم">
                  <TextInput
                    value={draftConfig.trainers?.titleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        trainers: { ...draftConfig.trainers, titleAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="الوصف الفرعي">
                  <TextInput
                    value={draftConfig.trainers?.subtitleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        trainers: { ...draftConfig.trainers, subtitleAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label={`سرعة التمرير التلقائي (${draftConfig.trainers?.autoSpeedSeconds ?? 32} ثانية للدورة)`}>
                  <input
                    type="range"
                    min={15}
                    max={80}
                    value={draftConfig.trainers?.autoSpeedSeconds ?? 32}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        trainers: {
                          ...draftConfig.trainers,
                          autoSpeedSeconds: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-indigo-500"
                  />
                </Field>
                <AlertBanner tone="info" title="ترتيب وإظهار المدربين">
                  لترتيب المدربين وإظهارهم في الرئيسية، انتقل إلى قسم «الشركاء والآراء والوظائف والمدربون» من القائمة الجانبية.
                </AlertBanner>
              </div>
            )}

            {/* 1.8 TESTIMONIALS SETTINGS */}
            {activeArea === 'testimonials' && (
              <div className="space-y-4" data-testid="live-editor-panel-testimonials">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-100">
                    قسم آراء المتدربين (يُخفى عند عدم النشر)
                  </h3>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                    <input
                      type="checkbox"
                      checked={draftConfig.testimonials?.visible !== false}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          testimonials: { ...draftConfig.testimonials, visible: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-indigo-600"
                    />
                    <span>تفعيل العرض عند النشر</span>
                  </label>
                </div>
                <Field label="عنوان القسم">
                  <TextInput
                    value={draftConfig.testimonials?.titleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        testimonials: { ...draftConfig.testimonials, titleAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="الوصف المختصر">
                  <TextInput
                    value={draftConfig.testimonials?.subtitleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        testimonials: { ...draftConfig.testimonials, subtitleAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <AlertBanner tone="info" title="آراء حقيقية فقط">
                  تتم إضافة الآراء المعتمدة من صفحة إدارة المحتوى، ويُخفى هذا القسم تلقائياً إذا كان عدد الآراء المنشورة صفراً.
                </AlertBanner>
              </div>
            )}

            {/* 1.9 CAREERS SETTINGS */}
            {activeArea === 'careers' && (
              <div className="space-y-4" data-testid="live-editor-panel-careers">
                <Field label="عنوان صفحة الوظائف">
                  <TextInput
                    value={draftConfig.careers?.titleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        careers: { ...draftConfig.careers, titleAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="عنوان رابط الوظائف بالقائمة">
                  <TextInput
                    value={draftConfig.careers?.navLabelAr ?? 'الوظائف'}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        careers: { ...draftConfig.careers, navLabelAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="الوصف التعريفي">
                  <TextArea
                    rows={2}
                    value={draftConfig.careers?.subtitleAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        careers: { ...draftConfig.careers, subtitleAr: e.target.value },
                      })
                    }
                  />
                </Field>
              </div>
            )}

            {/* 1.95 SOCIAL MEDIA LINKS */}
            {activeArea === 'social' && (
              <div className="space-y-3" data-testid="live-editor-panel-social">
                <h3 className="text-sm font-extrabold text-slate-100">
                  روابط التواصل الاجتماعي الرسمية (تظهر عند إدخالها فقط)
                </h3>
                {[
                  { key: 'facebookUrl', label: 'فيسبوك (Facebook)' },
                  { key: 'youtubeUrl', label: 'يوتيوب (YouTube)' },
                  { key: 'linkedinUrl', label: 'لينكدإن (LinkedIn)' },
                  { key: 'instagramUrl', label: 'إنستجرام (Instagram)' },
                  { key: 'xUrl', label: 'منصة X' },
                ].map((s) => (
                  <Field key={s.key} label={s.label}>
                    <TextInput
                      dir="ltr"
                      placeholder="https://..."
                      value={draftConfig.social?.[s.key] ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          social: { ...draftConfig.social, [s.key]: e.target.value },
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
            )}

            {/* 2. SECTIONS ORDER, TEMPLATES & VISIBILITY */}
            {activeArea === 'sections' && (
              <div data-testid="live-editor-panel-sections">
                <ModularSectionsManager
                  draftConfig={draftConfig}
                  updateDraft={(updater) =>
                    setDraftConfig((prev: any) => (prev ? updater(prev) : prev))
                  }
                  selectedSectionId={selectedSectionId}
                  uiIsEn={isEn}
                  theme={ADMIN_PANEL_THEME}
                  testIdPrefix="live-editor"
                  onSelectSection={(secId, secType) => {
                    setSelectedSectionId(secId);
                    const builtinTabMap: Partial<Record<LiveSectionType, EditorTargetArea>> = {
                      hero: 'hero',
                      courses: 'courses',
                      trainers: 'trainers',
                      pricing: 'pricing',
                      partners: 'partners',
                      testimonials: 'testimonials',
                      faq: 'faqs',
                      contact: 'contact',
                    };
                    setActiveArea(
                      secId === secType && builtinTabMap[secType]
                        ? builtinTabMap[secType]!
                        : 'section_item',
                    );
                  }}
                />
              </div>
            )}

            {/* 2.5 CUSTOM SECTION ITEM INSPECTOR */}
            {activeArea === 'section_item' && (
              <CustomSectionInspector
                draftConfig={draftConfig}
                sectionId={selectedSectionId}
                contentLocale={contentLocale}
                updateDraft={(updater) =>
                  setDraftConfig((prev: any) => (prev ? updater(prev) : prev))
                }
                onUploadImage={handlePanelUploadImage}
                uploadingKey={uploadingImageKey}
                uiIsEn={isEn}
                theme={ADMIN_PANEL_THEME}
                onJumpToBuiltinTab={(tp) => {
                  const map: Record<string, EditorTargetArea> = {
                    hero: 'hero',
                    courses: 'courses',
                    trainers: 'trainers',
                    pricing: 'pricing',
                    partners: 'partners',
                    testimonials: 'testimonials',
                    faq: 'faqs',
                    contact: 'contact',
                  };
                  if (map[tp]) setActiveArea(map[tp]);
                }}
              />
            )}

            {/* 3. HEADER SETTINGS */}
            {activeArea === 'header' && (
              <div className="space-y-4" data-testid="live-editor-panel-header">
                <h3 className="text-sm font-extrabold text-slate-100">
                  إعدادات الهيدر وشريط الإعلان العلوي
                </h3>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <input
                    type="checkbox"
                    checked={Boolean(
                      draftConfig.header?.announcementEnabled ?? draftConfig.header?.showAnnouncement,
                    )}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        header: {
                          ...draftConfig.header,
                          showAnnouncement: e.target.checked,
                          announcementEnabled: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>
                    {contentLocale === 'en'
                      ? 'Show Top Announcement Bar (EN)'
                      : 'إظهار شريط الإعلان العلوي فوق الهيدر (AR)'}
                  </span>
                </label>

                <Field label={contentLocale === 'en' ? 'Announcement Text (EN)' : 'نص شريط الإعلان العلوي (AR)'}>
                  <TextInput
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    value={
                      contentLocale === 'en'
                        ? draftConfig.header?.announcementTextEn ?? draftConfig.header?.announcementEn ?? ''
                        : draftConfig.header?.announcementTextAr ?? draftConfig.header?.announcementAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        header: {
                          ...draftConfig.header,
                          ...(contentLocale === 'en'
                            ? { announcementTextEn: e.target.value, announcementEn: e.target.value }
                            : { announcementTextAr: e.target.value, announcementAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="نص زر الإجراء في الهيدر">
                    <TextInput
                      value={draftConfig.header?.ctaLabelAr ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          header: { ...draftConfig.header, ctaLabelAr: e.target.value },
                        })
                      }
                    />
                  </Field>
                  <Field label="رابط زر الهيدر">
                    <TextInput
                      dir="ltr"
                      value={draftConfig.header?.ctaHref ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          header: { ...draftConfig.header, ctaHref: e.target.value },
                        })
                      }
                    />
                  </Field>
                </div>
              </div>
            )}

            {/* 4. FEATURED COURSES PICKER */}
            {activeArea === 'courses' && (
              <div className="space-y-3" data-testid="live-editor-panel-courses">
                <h3 className="text-sm font-extrabold text-slate-100">
                  اختيار الكورسات المميزة في الصفحة الرئيسية
                </h3>
                <p className="text-xs text-slate-400">
                  تظهر الكورسات المنشورة فقط. الكورسات في حالة مسودة لا تظهر للزوار أبداً.
                </p>
                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {availableCourses.map((c) => {
                    const selectedIds: string[] =
                      draftConfig.featuredCourseIds ?? [];
                    const isChecked = selectedIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...selectedIds, c.id]
                                : selectedIds.filter((id) => id !== c.id);
                              setDraftConfig({
                                ...draftConfig,
                                featuredCourseIds: next,
                              });
                            }}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                          <span className="font-bold text-slate-100 truncate">
                            {c.titleAr}
                          </span>
                        </div>
                        <Badge tone={c.isFree ? 'success' : 'info'}>
                          {c.isFree ? 'مجاني' : formatEgp(c.priceCents)}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 5. PRICING SECTION SETTINGS */}
            {activeArea === 'pricing' && (
              <div className="space-y-4" data-testid="live-editor-panel-pricing">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-100">
                    إعدادات قسم الباقات والأسعار في الصفحة الرئيسية
                  </h3>
                  {onNavigateToPlansManagement && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={onNavigateToPlansManagement}
                    >
                      إدارة أسعار الباقات الفعلية ←
                    </Button>
                  )}
                </div>

                {availablePlans.filter((p) => p.isActive && p.isVisible).length === 0 && (
                  <div data-testid="live-editor-no-plans-warning">
                    <AlertBanner tone="warning" title="لا توجد باقات عضوية منشورة حالياً">
                      يتم إخفاء قسم الأسعار تلقائياً للزوار في الصفحة الرئيسية حتى يتم تفعيل ونشر باقة واحدة على الأقل.
                    </AlertBanner>
                  </div>
                )}

                <Field label={contentLocale === 'en' ? 'Pricing Heading (EN)' : 'عنوان قسم الأسعار'}>
                  <TextInput
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    data-testid="live-editor-pricing-title"
                    value={
                      contentLocale === 'en'
                        ? draftConfig.pricing?.titleEn ?? ''
                        : draftConfig.pricing?.titleAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: {
                          ...draftConfig.pricing,
                          ...(contentLocale === 'en'
                            ? { titleEn: e.target.value }
                            : { titleAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>

                <Field label={contentLocale === 'en' ? 'Pricing Subtitle (EN)' : 'الوصف الفرعي لقسم الأسعار'}>
                  <TextInput
                    dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
                    value={
                      contentLocale === 'en'
                        ? draftConfig.pricing?.subtitleEn ?? ''
                        : draftConfig.pricing?.subtitleAr ?? ''
                    }
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        pricing: {
                          ...draftConfig.pricing,
                          ...(contentLocale === 'en'
                            ? { subtitleEn: e.target.value }
                            : { subtitleAr: e.target.value }),
                        },
                      })
                    }
                  />
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="الباقة المميزة (Featured Plan)">
                    <SelectInput
                      data-testid="live-editor-featured-plan-select"
                      value={draftConfig.pricing?.featuredPlanId ?? ''}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          pricing: {
                            ...draftConfig.pricing,
                            featuredPlanId: e.target.value || null,
                          },
                        })
                      }
                    >
                      <option value="">— تلقائي (الباقة السنوية) —</option>
                      {availablePlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nameAr} ({formatEgp(p.priceCents)})
                        </option>
                      ))}
                    </SelectInput>
                  </Field>

                  <Field label="نص شارة الباقة المميزة">
                    <TextInput
                      value={draftConfig.pricing?.featuredBadgeAr ?? 'الأكثر اختياراً'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          pricing: {
                            ...draftConfig.pricing,
                            featuredBadgeAr: e.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-extrabold text-slate-200">
                    تحديد الباقات المعروضة وترتيبها:
                  </span>
                  {availablePlans.map((p) => {
                    const selectedIds: string[] =
                      draftConfig.pricing?.selectedPlanIds ?? [];
                    const isChecked =
                      selectedIds.length === 0 || selectedIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const current =
                                selectedIds.length === 0
                                  ? availablePlans.map((pl) => pl.id)
                                  : selectedIds;
                              const next = e.target.checked
                                ? [...current, p.id]
                                : current.filter((id) => id !== p.id);
                              setDraftConfig({
                                ...draftConfig,
                                pricing: {
                                  ...draftConfig.pricing,
                                  selectedPlanIds: next,
                                },
                              });
                            }}
                            className="h-4 w-4 rounded accent-indigo-600"
                          />
                          <span className="font-bold text-slate-100">{p.nameAr}</span>
                        </div>
                        <Badge tone="purple">{formatEgp(p.priceCents)}</Badge>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 6. PARTNERS EDITOR */}
            {activeArea === 'partners' && (
              <div className="space-y-4" data-testid="live-editor-panel-partners">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-100">
                    إدارة قسم الشركاء وزر الانضمام في الرئيسية
                  </h3>
                </div>
                {!Array.isArray(draftConfig.partners) ? (
                  <div className="space-y-3">
                    <Field label="عنوان قسم الشركاء">
                      <TextInput
                        value={draftConfig.partners?.titleAr ?? 'شركاؤنا في التدريب وقطاع الأعمال'}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            partners: { ...draftConfig.partners, titleAr: e.target.value },
                          })
                        }
                      />
                    </Field>
                    <Field label="الوصف المختصر">
                      <TextInput
                        value={draftConfig.partners?.subtitleAr ?? ''}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            partners: { ...draftConfig.partners, subtitleAr: e.target.value },
                          })
                        }
                      />
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="نص زر الانضمام كشريك">
                        <TextInput
                          value={draftConfig.partners?.ctaLabelAr ?? 'انضم كشريك نجاح'}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              partners: { ...draftConfig.partners, ctaLabelAr: e.target.value },
                            })
                          }
                        />
                      </Field>
                      <Field label="وجهة الزر (Href)">
                        <TextInput
                          dir="ltr"
                          value={draftConfig.partners?.ctaHref ?? '/partner-apply'}
                          onChange={(e) =>
                            setDraftConfig({
                              ...draftConfig,
                              partners: { ...draftConfig.partners, ctaHref: e.target.value },
                            })
                          }
                        />
                      </Field>
                    </div>

                    <div className="border-t border-slate-800 pt-4 space-y-3">
                      <p className="text-xs font-extrabold text-slate-200">
                        {isEn
                          ? `Partner Logos (${(stateData?.partners || []).length})`
                          : `لوجوهات الشركاء (${(stateData?.partners || []).length})`}
                      </p>
                      <div className="grid gap-2.5 sm:grid-cols-2 max-h-72 overflow-y-auto">
                        {(stateData?.partners || []).map((pt: any) => (
                          <div
                            key={pt.id}
                            className="rounded-xl border border-slate-800 bg-slate-900 p-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="h-10 w-14 shrink-0 rounded-lg border border-slate-700 bg-white p-1 flex items-center justify-center overflow-hidden">
                                {pt.logoUrl ? (
                                  <img
                                    src={pt.logoUrl}
                                    alt={pt.nameAr}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                ) : (
                                  <span className="text-[9px] font-bold text-slate-500">
                                    {isEn ? 'No logo' : 'بلا لوجو'}
                                  </span>
                                )}
                              </div>
                              <span className="font-bold text-slate-100 truncate">
                                {isEn ? pt.nameEn || pt.nameAr : pt.nameAr}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <label className="cursor-pointer rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#3002A5] inline-flex items-center gap-1">
                                <Upload className="h-3 w-3" />
                                {uploadingImageKey === `admin_partner_${pt.id}`
                                  ? '...'
                                  : isEn
                                    ? 'Upload'
                                    : 'رفع لوجو'}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!file) return;
                                    setUploadingImageKey(`admin_partner_${pt.id}`);
                                    try {
                                      const url = await uploadLiveEditorImage(file);
                                      await apiFetch('/admin/cms/partners', {
                                        method: 'POST',
                                        body: JSON.stringify({ id: pt.id, logoUrl: url }),
                                      });
                                      await loadEditorState();
                                      pushToast(
                                        isEn ? 'Partner logo uploaded' : 'تم رفع لوجو الشريك وحفظه بنجاح',
                                        'success',
                                      );
                                    } catch (err: any) {
                                      pushToast(
                                        err?.message || (isEn ? 'Upload failed' : 'تعذر رفع اللوجو'),
                                        'error',
                                      );
                                    } finally {
                                      setUploadingImageKey(null);
                                    }
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/admin/cms/partners/${pt.id}`, { method: 'DELETE' });
                                  await loadEditorState();
                                  pushToast(isEn ? 'Partner removed' : 'تم حذف الشريك', 'success');
                                }}
                                className="text-rose-400 p-1 hover:bg-slate-800 rounded cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
                        <p className="text-[11px] font-bold text-slate-200">
                          {isEn ? 'Add Partner with Logo' : 'إضافة شريك جديد مع رفع اللوجو'}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <TextInput
                            placeholder={isEn ? 'Partner name' : 'اسم الشريك أو الشركة'}
                            value={newPartner.nameAr}
                            onChange={(e) => setNewPartner((p) => ({ ...p, nameAr: e.target.value }))}
                          />
                          <div className="flex items-center gap-1.5">
                            <TextInput
                              dir="ltr"
                              placeholder={isEn ? 'Logo URL' : 'رابط اللوجو'}
                              value={newPartner.logoUrl}
                              onChange={(e) => setNewPartner((p) => ({ ...p, logoUrl: e.target.value }))}
                            />
                            <label className="shrink-0 cursor-pointer rounded-lg bg-[#5E22DC] px-2.5 py-2 text-[10px] font-bold text-white hover:bg-[#3002A5]">
                              {uploadingImageKey === 'admin_new_partner'
                                ? '...'
                                : isEn
                                  ? 'Upload'
                                  : 'رفع'}
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!file) return;
                                  setUploadingImageKey('admin_new_partner');
                                  try {
                                    const url = await uploadLiveEditorImage(file);
                                    setNewPartner((p) => ({ ...p, logoUrl: url }));
                                    pushToast(
                                      isEn ? 'Logo uploaded cleanly' : 'تم رفع اللوجو بنجاح',
                                      'success',
                                    );
                                  } catch (err: any) {
                                    pushToast(err?.message || 'تعذر رفع الصورة', 'error');
                                  } finally {
                                    setUploadingImageKey(null);
                                  }
                                }}
                              />
                            </label>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {newPartner.logoUrl && (
                            <div className="h-10 w-16 rounded-lg border border-slate-700 bg-white p-1 flex items-center justify-center overflow-hidden">
                              <img
                                src={newPartner.logoUrl}
                                alt="Logo preview"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                          )}
                          <TextInput
                            dir="ltr"
                            className="flex-1"
                            placeholder="https://partner-site.com (اختياري)"
                            value={newPartner.websiteUrl}
                            onChange={(e) => setNewPartner((p) => ({ ...p, websiteUrl: e.target.value }))}
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={!newPartner.nameAr.trim() || savingNewPartner}
                            onClick={async () => {
                              setSavingNewPartner(true);
                              try {
                                await apiFetch('/admin/cms/partners', {
                                  method: 'POST',
                                  body: JSON.stringify({ ...newPartner, isPublished: true }),
                                });
                                setNewPartner({ nameAr: '', websiteUrl: '', logoUrl: '' });
                                await loadEditorState();
                                pushToast(isEn ? 'Partner added' : 'تمت إضافة الشريك ولوجو العرض بنجاح', 'success');
                              } catch (err: any) {
                                pushToast(err?.message || 'تعذر إضافة الشريك', 'error');
                              } finally {
                                setSavingNewPartner(false);
                              }
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{isEn ? 'Add Partner' : 'إضافة الشريك'}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto">
                    {(draftConfig.partners ?? []).map((p: any, idx: number) => (
                      <div key={p.id || idx} className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2">
                        <input
                          value={p.nameAr ?? ''}
                          onChange={(e) => {
                            const next = [...draftConfig.partners];
                            next[idx] = { ...next[idx], nameAr: e.target.value };
                            setDraftConfig({ ...draftConfig, partners: next });
                          }}
                          className={`${inputClassName} h-8 text-xs`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 7. FAQS EDITOR */}
            {activeArea === 'faqs' && (
              <div className="space-y-3" data-testid="live-editor-panel-faqs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-100">
                    إدارة الأسئلة الشائعة في الصفحة الرئيسية
                  </h3>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setDraftConfig({
                        ...draftConfig,
                        faqs: [
                          ...(draftConfig.faqs ?? []),
                          {
                            id: `faq_${Date.now()}`,
                            questionAr: 'سؤال جديد؟',
                            answerAr: 'الإجابة التفصيلية هنا...',
                          },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    إضافة سؤال
                  </Button>
                </div>

                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {(draftConfig.faqs ?? []).map((f: any, idx: number) => (
                    <div
                      key={f.id || idx}
                      className="rounded-xl border border-slate-800 bg-slate-900 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          value={f.questionAr ?? ''}
                          onChange={(e) => {
                            const next = [...(draftConfig.faqs ?? [])];
                            next[idx] = { ...next[idx], questionAr: e.target.value };
                            setDraftConfig({ ...draftConfig, faqs: next });
                          }}
                          className={`${inputClassName} h-8 text-xs font-bold`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (draftConfig.faqs ?? []).filter(
                              (_: any, i: number) => i !== idx,
                            );
                            setDraftConfig({ ...draftConfig, faqs: next });
                          }}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={f.answerAr ?? ''}
                        onChange={(e) => {
                          const next = [...(draftConfig.faqs ?? [])];
                          next[idx] = { ...next[idx], answerAr: e.target.value };
                          setDraftConfig({ ...draftConfig, faqs: next });
                        }}
                        className={`${textareaClassName} text-xs`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 8. CONTACT DETAILS */}
            {activeArea === 'contact' && (
              <div className="space-y-3" data-testid="live-editor-panel-contact">
                <h3 className="text-sm font-extrabold text-slate-100">
                  تعديل بيانات التواصل المباشر
                </h3>
                <Field label="البريد الإلكتروني الرسمي">
                  <TextInput
                    dir="ltr"
                    value={draftConfig.contact?.email ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        contact: { ...draftConfig.contact, email: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="رقم الهاتف">
                  <TextInput
                    dir="ltr"
                    value={draftConfig.contact?.phone ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        contact: { ...draftConfig.contact, phone: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="رقم واتساب">
                  <TextInput
                    dir="ltr"
                    value={draftConfig.contact?.whatsapp ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        contact: { ...draftConfig.contact, whatsapp: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="العنوان الجغرافي بالعربية">
                  <TextInput
                    value={draftConfig.contact?.addressAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        contact: { ...draftConfig.contact, addressAr: e.target.value },
                      })
                    }
                  />
                </Field>
              </div>
            )}

            {/* 9. FOOTER SETTINGS */}
            {activeArea === 'footer' && (
              <div className="space-y-3" data-testid="live-editor-panel-footer">
                <h3 className="text-sm font-extrabold text-slate-100">
                  إعدادات الفوتر وروابط التحقق والوظائف
                </h3>
                <Field label="النص التعريفي في الفوتر (Tagline)">
                  <TextArea
                    rows={2}
                    value={draftConfig.footer?.taglineAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        footer: { ...draftConfig.footer, taglineAr: e.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="نص حقوق الملكية (Copyright)">
                  <TextInput
                    value={draftConfig.footer?.copyrightAr ?? draftConfig.footer?.copyrightTextAr ?? ''}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        footer: {
                          ...draftConfig.footer,
                          copyrightAr: e.target.value,
                          copyrightTextAr: e.target.value,
                        },
                      })
                    }
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="عنوان رابط التحقق من الشهادات">
                    <TextInput
                      value={draftConfig.footer?.verifyLabelAr ?? 'التحقق من الشهادات والتوصيات'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          footer: { ...draftConfig.footer, verifyLabelAr: e.target.value },
                        })
                      }
                    />
                  </Field>
                  <Field label="عنوان رابط الوظائف بالفوتر">
                    <TextInput
                      value={draftConfig.footer?.careersLabelAr ?? 'الوظائف والانضمام إلينا'}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          footer: { ...draftConfig.footer, careersLabelAr: e.target.value },
                        })
                      }
                    />
                  </Field>
                </div>
              </div>
            )}

            {/* 10. VERSION HISTORY & ROLLBACK */}
            {activeArea === 'history' && (
              <div className="space-y-3" data-testid="live-editor-panel-history">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-indigo-400" />
                  <h3 className="text-sm font-extrabold text-slate-100">
                    سجل الإصدارات المنشورة والرجوع لإصدار سابق (Rollback)
                  </h3>
                </div>
                <div className="space-y-2.5 max-h-80 overflow-y-auto">
                  {historyList.map((rev) => (
                    <div
                      key={rev.id}
                      data-testid={`live-editor-history-item-${rev.versionNumber}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge tone="purple">v{formatNumber(rev.versionNumber)}</Badge>
                          <span className="font-extrabold text-slate-100">
                            {rev.summaryAr || 'إصدار منشور'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--bosla-color-ink-muted)]">
                          {isEn ? 'Published by:' : 'نُشر بواسطة:'}{' '}
                          {rev.publishedBy?.fullName || (isEn ? 'System' : 'النظام')} •{' '}
                          {rev.publishedAt ? formatDateTime(rev.publishedAt) : ''}
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid={`live-editor-rollback-btn-${rev.id}`}
                        disabled={rollingBackId === rev.id}
                        onClick={() => void handleRollback(rev.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {rollingBackId === rev.id ? 'جارٍ الاستعادة...' : 'استعادة هذا الإصدار'}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Optional Publish Summary Note */}
            <div className="border-t border-slate-800 pt-3">
              <Field label="ملاحظة التعديل / الإصدار (تُحفظ في سجل التدقيق Audit Log)">
                <TextInput
                  data-testid="live-editor-summary-input"
                  value={publishSummary}
                  onChange={(e) => setPublishSummary(e.target.value)}
                  placeholder="مثال: تحديث عنوان الـ Hero وإبراز الباقة السنوية"
                />
              </Field>
            </div>
          </Card>
        </div>

        {/* Left/End Column in RTL: Interactive Live Preview Frame */}
        <div className="lg:col-span-7">
          <Card className="bosla-preserve-dark p-4 bg-[#070D2B] border-[#D8CEFF]/25">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Layout className="h-4 w-4 text-[#D8CEFF]" />
                <span className="font-extrabold text-[#EDEDFD]">
                  {isEn
                    ? `Live Preview (${contentLocale.toUpperCase()} — Click any section to edit)`
                    : `المعاينة الحية المباشرة (${contentLocale.toUpperCase()} — انقر على أي قسم لتعديله فوراً)`}
                </span>
              </div>
              <Badge tone="info">
                {viewport === 'DESKTOP'
                  ? isEn
                    ? 'Desktop (100%)'
                    : 'عرض ديسكتوب (100%)'
                  : viewport === 'TABLET'
                  ? isEn
                    ? 'Tablet (768px)'
                    : 'عرض تابلت (768px)'
                  : isEn
                  ? 'Mobile (375px)'
                  : 'عرض موبايل (375px)'}
              </Badge>
            </div>

            {/* Interactive Responsive Preview Container */}
            <div
              dir={contentLocale === 'en' ? 'ltr' : 'rtl'}
              data-testid="live-editor-preview-pane"
              className={`${previewWidthClass} overflow-hidden rounded-2xl border border-[#D8CEFF]/30 bg-[#080F3A] text-[#EDEDFD] shadow-2xl transition-all duration-200`}
            >
              {/* Preview Header & Announcement */}
              <div
                onClick={() => setActiveArea('header')}
                className={`cursor-pointer border-b border-white/15 transition-colors hover:ring-2 hover:ring-[#5E22DC] ${
                  activeArea === 'header' ? 'ring-2 ring-[#5E22DC]' : ''
                }`}
              >
                {draftConfig.header?.showAnnouncement &&
                  (contentLocale === 'en'
                    ? draftConfig.header?.announcementTextEn || draftConfig.header?.announcementTextAr
                    : draftConfig.header?.announcementTextAr) && (
                    <div className="bg-gradient-to-r from-[#5E22DC] to-[#3002A5] px-3 py-1.5 text-center text-[11px] font-extrabold text-white">
                      {contentLocale === 'en'
                        ? draftConfig.header?.announcementTextEn || draftConfig.header?.announcementTextAr
                        : draftConfig.header.announcementTextAr}
                    </div>
                  )}
                <div className="flex items-center justify-between bg-[#0C1444] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <BoslaBrandLogo onDark alt="BOSLA" className="h-6 w-auto object-contain" />
                    <span className="text-xs font-extrabold text-white">
                      {contentLocale === 'en'
                        ? draftConfig.header?.brandNameEn || draftConfig.header?.brandNameAr || 'BOSLA Academy'
                        : draftConfig.header?.brandNameAr || 'أكاديمية بوصلة'}
                    </span>
                  </div>
                  <span className="rounded-lg bg-[#5E22DC] px-3 py-1 text-xs font-bold text-white">
                    {contentLocale === 'en'
                      ? draftConfig.header?.ctaLabelEn || draftConfig.header?.ctaLabelAr || 'Start Now'
                      : draftConfig.header?.ctaLabelAr || draftConfig.header?.primaryCtaLabelAr || 'ابدأ التعلم الآن'}
                  </span>
                </div>
              </div>

              {/* Ordered Homepage Sections Preview (Schema v2 + Legacy Normalized) */}
              {buildCanonicalSectionsFromLayout(draftConfig).map((sec) => {
                if (!sec.visible) return null;
                const secKey = sec.id;
                const secType = sec.type;

                if (secType === 'hero') {
                  const previewPosterUrl =
                    draftConfig.hero?.heroImage1Url &&
                    draftConfig.hero.heroImage1Url !== '/images/homepage/bosla-light-hero-studio.webp' &&
                    draftConfig.hero.heroImage1Url !== '/images/homepage/bosla-door-poster-desktop.webp'
                      ? draftConfig.hero.heroImage1Url
                      : '/images/homepage/bosla-door-poster-desktop.webp?v=20261202';
                  const heroTitle =
                    contentLocale === 'en'
                      ? draftConfig.hero?.titleEn || draftConfig.hero?.titleAr
                      : draftConfig.hero?.titleAr;
                  const heroSubtitle =
                    contentLocale === 'en'
                      ? draftConfig.hero?.subtitleEn || draftConfig.hero?.subtitleAr
                      : draftConfig.hero?.subtitleAr;
                  const heroPrimary =
                    contentLocale === 'en'
                      ? draftConfig.hero?.primaryCtaLabelEn || draftConfig.hero?.primaryCtaLabelAr || 'Explore Courses'
                      : draftConfig.hero?.primaryCtaLabelAr || 'استكشف الكورسات';
                  const heroSecondary =
                    contentLocale === 'en'
                      ? draftConfig.hero?.secondaryCtaLabelEn || draftConfig.hero?.secondaryCtaLabelAr
                      : draftConfig.hero?.secondaryCtaLabelAr;
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('hero');
                      }}
                      style={{
                        backgroundImage: 'linear-gradient(180deg, #0C1444 0%, #080F3A 100%)',
                      }}
                      className={`relative cursor-pointer overflow-hidden p-5 sm:p-6 transition-all hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'hero' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <div className="mx-auto max-w-md overflow-hidden rounded-xl border border-[#D8CEFF]/25 bg-[#080F3A] shadow-sm">
                        <img
                          src={previewPosterUrl}
                          alt="Hero Door Preview"
                          className="aspect-video w-full object-cover"
                        />
                      </div>
                      <div className="mt-3 text-center space-y-2 max-w-xl mx-auto rounded-xl border border-[#D8CEFF]/25 bg-[#142660]/90 px-4 py-3">
                        <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                          {heroTitle}
                        </h3>
                        <p className="text-[11px] text-[#C2C9EC] leading-relaxed">
                          {heroSubtitle}
                        </p>
                        <div className="flex flex-wrap justify-center gap-2 pt-0.5">
                          <span className="rounded-lg bg-[#5E22DC] px-3 py-1 text-[11px] font-extrabold text-white">
                            {heroPrimary}
                          </span>
                          {heroSecondary && (
                            <span className="rounded-lg border border-white/25 bg-[#0C1444] px-3 py-1 text-[11px] font-bold text-[#EDEDFD]">
                              {heroSecondary}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                if (secType === 'trainers') {
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('trainers');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#0C1444] to-[#080F3A] p-5 text-xs space-y-1 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'trainers' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <h4 className="text-sm font-extrabold text-[#EDEDFD]">
                        {(contentLocale === 'en'
                          ? draftConfig.trainers?.titleEn || draftConfig.trainers?.titleAr
                          : draftConfig.trainers?.titleAr) ||
                          (contentLocale === 'en' ? 'Field Instructors' : 'نخبة المدربين وخبراء الميدان')}
                      </h4>
                      <p className="text-[#C2C9EC]">
                        Marquee • {draftConfig.trainers?.autoSpeedSeconds ?? 32}s
                      </p>
                    </div>
                  );
                }

                if (secType === 'partners') {
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('partners');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#080F3A] to-[#0C1444] p-5 text-xs flex items-center justify-between gap-2 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'partners' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <div>
                        <h4 className="text-sm font-extrabold text-[#EDEDFD]">
                          {(!Array.isArray(draftConfig.partners) &&
                            (contentLocale === 'en'
                              ? draftConfig.partners?.titleEn || draftConfig.partners?.titleAr
                              : draftConfig.partners?.titleAr)) ||
                            (contentLocale === 'en' ? 'Success Partners' : 'شركاؤنا')}
                        </h4>
                      </div>
                      <span className="rounded-lg bg-[#5E22DC] px-2.5 py-1 text-[11px] font-bold text-white">
                        {(!Array.isArray(draftConfig.partners) &&
                          (contentLocale === 'en'
                            ? draftConfig.partners?.ctaLabelEn || draftConfig.partners?.ctaLabelAr
                            : draftConfig.partners?.ctaLabelAr)) ||
                          (contentLocale === 'en' ? 'Become a Partner' : 'انضم كشريك نجاح')}
                      </span>
                    </div>
                  );
                }

                if (secType === 'courses') {
                  const chosenIds: string[] = draftConfig.featuredCourseIds ?? [];
                  const previewCourses =
                    chosenIds.length > 0
                      ? availableCourses.filter((c) => chosenIds.includes(c.id))
                      : availableCourses.slice(0, 3);
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('courses');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#080F3A] to-[#0C1444] p-5 space-y-3 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'courses' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-extrabold text-[#EDEDFD]">
                          {(contentLocale === 'en'
                            ? draftConfig.courses?.titleEn || draftConfig.courses?.titleAr
                            : draftConfig.courses?.titleAr) ||
                            (contentLocale === 'en' ? 'Courses & Diplomas' : 'الكورسات والمسارات والدبلومات')}{' '}
                          ({formatNumber(previewCourses.length)})
                        </h4>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {previewCourses.slice(0, 4).map((c) => (
                          <div
                            key={c.id}
                            className="rounded-xl border border-white/15 bg-[#142660] p-3 text-xs space-y-1"
                          >
                            <p className="font-extrabold text-[#EDEDFD] truncate">
                              {contentLocale === 'en' ? c.titleEn || c.titleAr : c.titleAr}
                            </p>
                            <p className="text-[11px] font-bold text-[#D8CEFF]">
                              {c.isFree ? (contentLocale === 'en' ? 'Free' : 'مجاني') : formatEgp(c.priceCents)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                }

                if (secType === 'pricing') {
                  const selectedIds: string[] =
                    draftConfig.pricing?.selectedPlanIds ?? [];
                  const activePlans = availablePlans.filter(
                    (p) =>
                      p.isActive &&
                      p.isVisible &&
                      (selectedIds.length === 0 || selectedIds.includes(p.id)),
                  );
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('pricing');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#0C1444] to-[#080F3A] p-5 space-y-3 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'pricing' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <div className="text-center space-y-1">
                        <h4 className="text-base font-extrabold text-[#EDEDFD]">
                          {(contentLocale === 'en'
                            ? draftConfig.pricing?.titleEn || draftConfig.pricing?.titleAr
                            : draftConfig.pricing?.titleAr) ||
                            (contentLocale === 'en' ? 'Plans & Pricing' : 'الباقات والأسعار')}
                        </h4>
                        <p className="text-xs text-[#C2C9EC]">
                          {contentLocale === 'en'
                            ? draftConfig.pricing?.subtitleEn || draftConfig.pricing?.subtitleAr
                            : draftConfig.pricing?.subtitleAr}
                        </p>
                      </div>
                      {activePlans.length === 0 ? (
                        <p className="text-center text-xs font-bold text-[#D8CEFF]">
                          (قسم الأسعار مخفي للزوار لعدم وجود باقات منشورة)
                        </p>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {activePlans.map((pl) => {
                            const isFeat =
                              draftConfig.pricing?.featuredPlanId
                                ? draftConfig.pricing.featuredPlanId === pl.id
                                : pl.interval === 'ANNUAL';
                            return (
                              <div
                                key={pl.id}
                                className={`rounded-2xl p-4 text-xs space-y-2 ${
                                  isFeat
                                    ? 'bg-gradient-to-br from-[#5E22DC] to-[#3002A5] text-white'
                                    : 'border border-white/15 bg-[#142660] text-[#EDEDFD]'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-extrabold">
                                    {contentLocale === 'en' ? pl.nameEn || pl.nameAr : pl.nameAr}
                                  </span>
                                  {isFeat && (
                                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#3002A5]">
                                      {(contentLocale === 'en'
                                        ? draftConfig.pricing?.featuredBadgeEn ||
                                          draftConfig.pricing?.featuredBadgeAr
                                        : draftConfig.pricing?.featuredBadgeAr) || 'الأكثر اختياراً'}
                                    </span>
                                  )}
                                </div>
                                <p className={`text-lg font-extrabold tabular-nums ${isFeat ? 'text-white' : 'text-[#D8CEFF]'}`}>
                                  {formatEgp(pl.priceCents)}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                if (secType === 'faq') {
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('faqs');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#080F3A] to-[#0C1444] p-5 space-y-2 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'faqs' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <h4 className="text-sm font-extrabold text-[#EDEDFD]">
                        {(contentLocale === 'en'
                          ? draftConfig.faq?.titleEn || draftConfig.faq?.titleAr
                          : draftConfig.faq?.titleAr) ||
                          (contentLocale === 'en' ? 'Frequently Asked Questions' : 'الأسئلة الشائعة')}{' '}
                        ({formatNumber((draftConfig.faqs ?? []).length)})
                      </h4>
                      {(draftConfig.faqs ?? []).slice(0, 2).map((f: any, i: number) => (
                        <div
                          key={f.id || i}
                          className="rounded-xl border border-white/15 bg-[#142660] p-2.5 text-xs"
                        >
                          <p className="font-bold text-[#EDEDFD]">
                            {contentLocale === 'en' ? f.questionEn || f.questionAr : f.questionAr}
                          </p>
                          <p className="text-[11px] text-[#C2C9EC] truncate">
                            {contentLocale === 'en' ? f.answerEn || f.answerAr : f.answerAr}
                          </p>
                        </div>
                      ))}
                    </div>
                  );
                }

                if (secType === 'contact') {
                  return (
                    <div
                      key={secKey}
                      onClick={() => {
                        setSelectedSectionId(secKey);
                        setActiveArea('contact');
                      }}
                      className={`cursor-pointer bg-gradient-to-b from-[#0C1444] to-[#080F3A] p-5 text-xs space-y-1 hover:ring-2 hover:ring-[#5E22DC] ${
                        activeArea === 'contact' ? 'ring-2 ring-[#5E22DC]' : ''
                      }`}
                    >
                      <h4 className="text-sm font-extrabold text-[#EDEDFD]">
                        {(contentLocale === 'en'
                          ? draftConfig.contact?.titleEn || draftConfig.contact?.titleAr
                          : draftConfig.contact?.titleAr) ||
                          (contentLocale === 'en' ? 'Contact Us' : 'التواصل المباشر')}
                      </h4>
                      <p className="text-[#C2C9EC]">
                        {draftConfig.contact?.email} • {draftConfig.contact?.phone} •{' '}
                        {contentLocale === 'en'
                          ? draftConfig.contact?.addressEn || draftConfig.contact?.addressAr
                          : draftConfig.contact?.addressAr}
                      </p>
                    </div>
                  );
                }

                // Custom Modular Sections Preview inside Admin Split Preview
                const d = (sec.data || {}) as Record<string, any>;
                const blockTitle =
                  (contentLocale === 'en' ? d.titleEn || d.titleAr : d.titleAr) || secType;
                const blockSub = contentLocale === 'en' ? d.subtitleEn || d.subtitleAr : d.subtitleAr;
                return (
                  <div
                    key={secKey}
                    onClick={() => {
                      setSelectedSectionId(sec.id);
                      setActiveArea('section_item');
                    }}
                    className={`cursor-pointer border-y border-white/10 bg-[#142660]/70 p-5 text-xs space-y-1.5 hover:ring-2 hover:ring-[#5E22DC] ${
                      activeArea === 'section_item' && selectedSectionId === sec.id
                        ? 'ring-2 ring-[#5E22DC]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-[#5E22DC] px-2 py-0.5 text-[10px] font-bold text-white">
                        {secType}
                      </span>
                      <span className="text-[10px] text-[#9CA7D6]" dir="ltr">
                        #{sec.id}
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-white">{blockTitle}</h4>
                    {blockSub && <p className="text-[#C2C9EC] line-clamp-2">{blockSub}</p>}
                  </div>
                );
              })}

              {/* Preview Footer */}
              <div
                onClick={() => setActiveArea('footer')}
                className={`cursor-pointer bg-[#080F3A] border-t border-white/15 px-5 py-4 text-center text-[11px] text-[#EDEDFD] space-y-1 hover:ring-2 hover:ring-[#5E22DC] ${
                  activeArea === 'footer' ? 'ring-2 ring-[#5E22DC]' : ''
                }`}
              >
                <p className="font-bold text-[#EDEDFD]">
                  {contentLocale === 'en'
                    ? draftConfig.footer?.taglineEn || draftConfig.footer?.taglineAr
                    : draftConfig.footer?.taglineAr}
                </p>
                <p className="text-[#C2C9EC]">
                  {contentLocale === 'en'
                    ? draftConfig.footer?.copyrightEn ||
                      draftConfig.footer?.copyrightTextAr ||
                      draftConfig.footer?.copyrightAr
                    : draftConfig.footer?.copyrightTextAr || draftConfig.footer?.copyrightAr}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
