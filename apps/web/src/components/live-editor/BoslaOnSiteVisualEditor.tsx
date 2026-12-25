'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Languages,
  Loader2,
  Monitor,
  Pencil,
  Redo2,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Undo2,
  X,
} from 'lucide-react';
import {
  applyEditorialLinkDestination,
  buildCanonicalSectionsFromLayout,
  extractI18nPlaceholders,
  getChangedSharedLinksReport,
  getEditorialLinkSpec,
  getLiveEditorPageLabel,
  getLiveEditorTemplatePageKey,
  getLiveLayoutTranslationReport,
  isBoslaPolicySlug,
  normalizeLiveEditorPageKey,
  resolveEditorialLinkState,
  restoreEditorialLinkDefault,
  sanitizeI18nOverrideText,
  validateLayoutEditorialLinks,
  type BoslaLocale,
  type I18nOverrideScope,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes, useUnsavedFormGuard } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { useHomeLenis } from '@/components/home/BoslaLenisProvider';
import {
  BoslaLiveInspectorPanels,
  type InspectorAreaKey,
} from './BoslaLiveInspectorPanels';
import {
  InlineTextPopover,
  resolveLiveFieldPair,
  type ActiveInlineEditTarget,
} from './LivePageTextsInspector';

type EditorMode = 'EDIT' | 'PREVIEW';
type PreviewViewport = 'DESKTOP' | 'TABLET' | 'MOBILE';
type SaveStatus = 'IDLE' | 'DIRTY' | 'SAVING' | 'SAVED' | 'CONFLICT' | 'ERROR';

const SESSION_EDITOR_LOCALE_KEY = 'bosla_onsite_editor_locale';

const SECTION_TO_TAB: Record<string, InspectorAreaKey> = {
  hero: 'hero',
  header: 'header',
  assistant: 'header',
  courses: 'courses',
  pricing: 'pricing',
  trainers: 'trainers',
  testimonials: 'testimonials',
  partners: 'partners',
  faqs: 'faqs',
  faq: 'faqs',
  contact: 'contact',
  footer: 'footer',
  partner_apply: 'sections',
  careers: 'sections',
};

function getQuickTabs(uiIsEn: boolean): Array<{ id: InspectorAreaKey; label: string }> {
  if (uiIsEn) {
    return [
      { id: 'texts', label: 'Page Texts' },
      { id: 'sections', label: 'Sections' },
      { id: 'section_item', label: 'Selected Block' },
      { id: 'hero', label: 'Hero' },
      { id: 'appearance', label: 'Fonts & Colors' },
      { id: 'header', label: 'Header' },
      { id: 'courses', label: 'Courses' },
      { id: 'trainers', label: 'Instructors' },
      { id: 'pricing', label: 'Pricing' },
      { id: 'partners', label: 'Partners' },
      { id: 'testimonials', label: 'Testimonials' },
      { id: 'faqs', label: 'FAQs' },
      { id: 'contact', label: 'Contact' },
      { id: 'footer', label: 'Footer' },
      { id: 'page', label: 'Current Page & SEO' },
      { id: 'history', label: 'Revisions' },
    ];
  }
  return [
    { id: 'texts', label: 'نصوص الصفحة' },
    { id: 'sections', label: 'أقسام الصفحة' },
    { id: 'section_item', label: 'العنصر المخصص' },
    { id: 'hero', label: 'Hero' },
    { id: 'appearance', label: 'الخطوط والألوان' },
    { id: 'header', label: 'الهيدر' },
    { id: 'courses', label: 'الكورسات' },
    { id: 'trainers', label: 'المدربون' },
    { id: 'pricing', label: 'الباقات' },
    { id: 'partners', label: 'الشركاء' },
    { id: 'testimonials', label: 'الآراء' },
    { id: 'faqs', label: 'الأسئلة' },
    { id: 'contact', label: 'التواصل' },
    { id: 'footer', label: 'الفوتر' },
    { id: 'page', label: 'الصفحة والـ SEO' },
    { id: 'history', label: 'الإصدارات' },
  ];
}

function getEditableRoutes(uiIsEn: boolean) {
  return [
    { label: uiIsEn ? 'Home /' : 'الرئيسية /', href: '/?liveEdit=1', key: 'home' },
    { label: uiIsEn ? 'Teach with BOSLA /teaching' : 'درّب مع بوصلة /teaching', href: '/teaching?liveEdit=1', key: 'teaching' },
    { label: uiIsEn ? 'Courses /courses' : 'الكورسات /courses', href: '/courses?liveEdit=1', key: 'courses' },
    { label: uiIsEn ? 'Pricing /pricing' : 'الباقات /pricing', href: '/pricing?liveEdit=1', key: 'pricing' },
    { label: uiIsEn ? 'Partner /partner-apply' : 'الشراكة /partner-apply', href: '/partner-apply?liveEdit=1', key: 'partner-apply' },
    { label: uiIsEn ? 'Contact /contact' : 'التواصل /contact', href: '/contact?liveEdit=1', key: 'contact' },
    { label: uiIsEn ? 'About /about' : 'عن بوصلة /about', href: '/about?liveEdit=1', key: 'about' },
    { label: uiIsEn ? 'Privacy Policy /privacy' : 'سياسة الخصوصية /privacy', href: '/privacy?liveEdit=1', key: 'privacy' },
    { label: uiIsEn ? 'Terms & Conditions /terms' : 'الشروط والأحكام /terms', href: '/terms?liveEdit=1', key: 'terms' },
    {
      label: uiIsEn
        ? 'Return & Refund /return-refund'
        : 'سياسة الاستبدال والاسترجاع /return-refund',
      href: '/return-refund?liveEdit=1',
      key: 'return-refund',
    },
    { label: uiIsEn ? 'Ask Sara /ask-sara' : 'اسأل سارة /ask-sara', href: '/ask-sara?liveEdit=1', key: 'ask-sara' },
    { label: uiIsEn ? 'Careers /careers' : 'التوظيف /careers', href: '/careers?liveEdit=1', key: 'careers' },
    { label: uiIsEn ? 'Community /community' : 'المجتمع /community', href: '/community?liveEdit=1', key: 'community' },
    { label: uiIsEn ? 'Certificates Verify /certificates/verify' : 'التحقق من الشهادة /certificates/verify', href: '/certificates/verify?liveEdit=1', key: 'certificates-verify' },
    { label: uiIsEn ? 'Cart /cart' : 'السلة /cart', href: '/cart?liveEdit=1', key: 'cart' },
    { label: uiIsEn ? 'Login /login' : 'تسجيل الدخول /login', href: '/login?liveEdit=1', key: 'login' },
    { label: uiIsEn ? 'Register /register' : 'إنشاء حساب /register', href: '/register?liveEdit=1', key: 'register' },
    { label: uiIsEn ? 'Student Portal /student' : 'بوابة الطالب /student', href: '/student?liveEdit=1', key: 'student' },
    { label: uiIsEn ? 'Instructor Portal /instructor' : 'بوابة المدرب /instructor', href: '/instructor?liveEdit=1', key: 'instructor' },
    { label: uiIsEn ? 'Seller Portal /seller' : 'بوابة البائع /seller', href: '/seller?liveEdit=1', key: 'seller' },
    { label: uiIsEn ? 'Org Portal /org' : 'بوابة المؤسسة /org', href: '/org?liveEdit=1', key: 'org' },
    { label: uiIsEn ? 'Support Portal /support' : 'بوابة الدعم /support', href: '/support?liveEdit=1', key: 'support' },
  ];
}

export function BoslaOnSiteVisualEditor({
  pageKey = 'home',
  initialEditLocale,
  externalSelectedSection,
  onSelectSectionExternal,
  onEditModeActiveChange,
  onClose,
}: {
  pageKey?: string;
  initialEditLocale?: BoslaLocale | null;
  externalSelectedSection?: string | null;
  onSelectSectionExternal?: (sectionKey: string) => void;
  onEditModeActiveChange?: (isEditing: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const { pushToast } = useAuth();
  const {
    locale: uiLocale,
    tUi,
    formatNumber,
    resolveI18nKeyByDisplayText,
    getDictionaryBaseline,
  } = useI18n();
  const uiIsEn = uiLocale === 'en';
  useI18nScopes(['dashboard']);
  const homeLenis = useHomeLenis();
  const normalizedPageKey = useMemo(() => normalizeLiveEditorPageKey(pageKey), [pageKey]);
  const templateKey = useMemo(
    () => getLiveEditorTemplatePageKey(normalizedPageKey),
    [normalizedPageKey],
  );
  const isAuthPageKey =
    normalizedPageKey === 'login' ||
    normalizedPageKey === 'register' ||
    normalizedPageKey === 'recovery';
  const {
    showHiddenInEditor,
    editorGuestPreview,
    setPreviewAppearance,
    setPreviewLiveConfig,
    setShowHiddenInEditor,
    setEditorContentLocale,
    setEditorGuestPreview,
    resetPreviewAppearance,
    reloadPublicLiveLayout,
  } = useBoslaLiveTheme();

  useEffect(() => {
    setEditorGuestPreview(isAuthPageKey);
    return () => setEditorGuestPreview(false);
  }, [isAuthPageKey, setEditorGuestPreview]);

  const [mode, setMode] = useState<EditorMode>('EDIT');
  const [contentLocale, setContentLocale] = useState<BoslaLocale>(() => {
    if (initialEditLocale === 'ar' || initialEditLocale === 'en') {
      return initialEditLocale;
    }
    if (typeof window !== 'undefined') {
      const stored = window.sessionStorage.getItem(SESSION_EDITOR_LOCALE_KEY);
      if (stored === 'ar' || stored === 'en') return stored;
    }
    return uiLocale;
  });
  const [viewport, setViewport] = useState<PreviewViewport>('DESKTOP');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeArea, setActiveArea] = useState<InspectorAreaKey>(
    normalizedPageKey === 'home' ? 'hero' : isBoslaPolicySlug(normalizedPageKey) ? 'page' : 'texts',
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    normalizedPageKey === 'home' ? 'hero' : null,
  );

  const [loading, setLoading] = useState(true);
  const [stateData, setStateData] = useState<any>(null);
  const [draftConfig, setDraftConfig] = useState<any>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('IDLE');
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [localeSwitchConfirm, setLocaleSwitchConfirm] = useState<BoslaLocale | null>(null);
  const [copyConfirmOpen, setCopyConfirmOpen] = useState(false);
  const [sharedPublishConfirmOpen, setSharedPublishConfirmOpen] = useState(false);
  const [copyingLocale, setCopyingLocale] = useState(false);
  const [inlineTarget, setInlineTarget] = useState<ActiveInlineEditTarget | null>(null);

  // Admin real data sources
  const [trainersList, setTrainersList] = useState<any[]>([]);
  const [cmsPartners, setCmsPartners] = useState<any[]>([]);
  const [cmsTestimonials, setCmsTestimonials] = useState<any[]>([]);
  const [cmsFaqs, setCmsFaqs] = useState<any[]>([]);

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<any[]>([]);
  const [redoStack, setRedoStack] = useState<any[]>([]);

  // Hover & selection DOM rect tracking
  const [hoveredBox, setHoveredBox] = useState<{
    rect: { top: number; left: number; width: number; height: number };
    label: string;
    key: string;
  } | null>(null);
  const [selectedKey, setSelectedKey] = useState<string>(
    normalizedPageKey === 'home' ? 'hero' : normalizedPageKey,
  );

  const autoSaveTimerRef = useRef<number | null>(null);
  const draftRef = useRef<any>(null);
  const baseVersionRef = useRef<number>(1);
  const lastSavedJsonRef = useRef<string>('');
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const fetchSeqRef = useRef<number>(0);
  const loadedKeyLocaleRef = useRef<string | null>(null);

  const loadAdminSources = useCallback(async () => {
    try {
      const [tr, col] = await Promise.all([
        apiFetch<any[]>('/admin/trainers/homepage').catch(() => []),
        apiFetch<any>('/admin/cms/collections').catch(() => ({})),
      ]);
      setTrainersList(Array.isArray(tr) ? tr : []);
      setCmsPartners(Array.isArray(col?.partners) ? col.partners : []);
      setCmsTestimonials(Array.isArray(col?.testimonials) ? col.testimonials : []);
      setCmsFaqs(Array.isArray(col?.faqs) ? col.faqs : []);
    } catch {
      // Ignore partial load error
    }
  }, []);

  const loadEditorState = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setLoading(true);
    setInlineTarget(null);
    setSaveErrorMessage(null);
    try {
      const res = await apiFetch<any>(
        `/admin/live-editor/state?pageKey=${encodeURIComponent(normalizedPageKey)}&locale=${contentLocale}`,
      );
      if (seq !== fetchSeqRef.current) return;
      const rawCfg = res?.draftConfig ?? res?.publishedConfig ?? {};
      const canonicalSections = buildCanonicalSectionsFromLayout(rawCfg);
      const cfg = {
        ...rawCfg,
        sections: canonicalSections,
        textOverrides: rawCfg?.textOverrides ?? {},
        sharedTextOverrides: res?.sharedTextOverrides ?? rawCfg?.sharedTextOverrides ?? {},
      };
      const ver =
        res?.draft?.versionNumber ??
        res?.currentDraftVersion ??
        res?.publishedVersion ??
        1;
      setStateData(res);
      setDraftConfig(structuredClone(cfg));
      draftRef.current = structuredClone(cfg);
      loadedKeyLocaleRef.current = `${normalizedPageKey}:${contentLocale}`;
      lastSavedJsonRef.current = JSON.stringify(cfg);
      baseVersionRef.current = ver;
      setSaveStatus(res?.hasUnpublishedChanges ? 'SAVED' : 'IDLE');
      setUndoStack([]);
      setRedoStack([]);
      setPreviewLiveConfig(cfg);
      setPreviewAppearance(cfg?.typography, cfg?.theme);
      if (normalizedPageKey === 'home') {
        void loadAdminSources();
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      pushToast(
        err?.message || (uiIsEn ? 'Unable to open Live Site Editor' : 'تعذر فتح المحرر المباشر للموقع'),
        'error',
      );
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    contentLocale,
    loadAdminSources,
    normalizedPageKey,
    pushToast,
    setPreviewAppearance,
    setPreviewLiveConfig,
    uiIsEn,
  ]);

  useEffect(() => {
    setSelectedKey(normalizedPageKey === 'home' ? 'hero' : normalizedPageKey);
    setSelectedSectionId(normalizedPageKey === 'home' ? 'hero' : null);
    setActiveArea(
      normalizedPageKey === 'home' ? 'hero' : isBoslaPolicySlug(normalizedPageKey) ? 'page' : 'texts',
    );
    setInlineTarget(null);
  }, [normalizedPageKey]);

  const loadEditorStateRef = useRef(loadEditorState);
  loadEditorStateRef.current = loadEditorState;

  useEffect(() => {
    void loadEditorStateRef.current();
  }, [normalizedPageKey, contentLocale]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      resetPreviewAppearance();
    };
  }, [resetPreviewAppearance]);

  useEffect(() => {
    setEditorContentLocale(contentLocale);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(SESSION_EDITOR_LOCALE_KEY, contentLocale);
    }
  }, [contentLocale, setEditorContentLocale]);

  // Communicate active Edit Mode state cleanly so GSAP + Lenis pause in Edit Mode & run smoothly in Preview Mode
  useEffect(() => {
    const isEditing = mode === 'EDIT';
    onEditModeActiveChange?.(isEditing);
    if (!isEditing && showHiddenInEditor) {
      setShowHiddenInEditor(false);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.boslaEditing = isEditing ? 'edit' : 'preview';
      if (isEditing && sidebarOpen) {
        document.documentElement.dataset.boslaEditorSidebar = 'open';
      } else {
        delete document.documentElement.dataset.boslaEditorSidebar;
      }
    }
    window.requestAnimationFrame(() => {
      homeLenis?.refresh();
    });
    return () => {
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.boslaEditing;
        delete document.documentElement.dataset.boslaEditorSidebar;
      }
    };
  }, [homeLenis, mode, onEditModeActiveChange, setShowHiddenInEditor, showHiddenInEditor, sidebarOpen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.boslaEditorOpen = '1';
    const syncBarHeight = () => {
      const h = toolbarRef.current?.offsetHeight;
      if (h && h > 0) {
        root.style.setProperty('--bosla-editor-bar-h', `${Math.ceil(h)}px`);
      }
    };
    syncBarHeight();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && toolbarRef.current) {
      ro = new ResizeObserver(syncBarHeight);
      ro.observe(toolbarRef.current);
    }
    window.addEventListener('resize', syncBarHeight);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncBarHeight);
      delete root.dataset.boslaEditorOpen;
      root.style.removeProperty('--bosla-editor-bar-h');
    };
  }, []);

  const resolveSectionSelection = useCallback((key: string) => {
    const canonicalSecs: any[] = Array.isArray(draftRef.current?.sections)
      ? draftRef.current.sections
      : [];
    const matched = canonicalSecs.find((s) => s.id === key);
    if (matched) {
      setSelectedSectionId(matched.id);
      if (SECTION_TO_TAB[matched.id]) {
        setActiveArea(SECTION_TO_TAB[matched.id]);
      } else {
        setActiveArea('section_item');
      }
    } else {
      setSelectedSectionId(key);
      setActiveArea(SECTION_TO_TAB[key] ?? 'section_item');
    }
  }, []);

  // Respond to external click selection passed down from section elements
  useEffect(() => {
    if (!externalSelectedSection || mode !== 'EDIT') return;
    setSelectedKey(externalSelectedSection);
    resolveSectionSelection(externalSelectedSection);
    setSidebarOpen(true);
  }, [externalSelectedSection, mode, resolveSectionSelection]);

  // Sync live viewport preview width cleanly onto site stage without distorting editor chrome
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const main = document.getElementById('main-content');
    const html = document.documentElement;
    if (viewport === 'MOBILE') {
      html.dataset.boslaPreviewViewport = 'mobile';
      if (main) {
        main.style.maxWidth = '390px';
        main.style.marginInline = 'auto';
        main.style.boxShadow = '0 0 0 1px rgba(216,206,255,0.28), 0 28px 60px rgba(0,0,0,0.65)';
      }
    } else if (viewport === 'TABLET') {
      html.dataset.boslaPreviewViewport = 'tablet';
      if (main) {
        main.style.maxWidth = '768px';
        main.style.marginInline = 'auto';
        main.style.boxShadow = '0 0 0 1px rgba(216,206,255,0.28), 0 28px 60px rgba(0,0,0,0.65)';
      }
    } else {
      delete html.dataset.boslaPreviewViewport;
      if (main) {
        main.style.maxWidth = '';
        main.style.marginInline = '';
        main.style.boxShadow = '';
      }
    }
    return () => {
      delete html.dataset.boslaPreviewViewport;
      if (main) {
        main.style.maxWidth = '';
        main.style.marginInline = '';
        main.style.boxShadow = '';
      }
    };
  }, [viewport]);

  // Prevent leaving page with unsaved local edits
  const hasUnsavedLocal =
    saveStatus === 'DIRTY' || saveStatus === 'SAVING' || saveStatus === 'ERROR' || saveStatus === 'CONFLICT';

  useUnsavedFormGuard('onsite-live-editor', hasUnsavedLocal);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedLocal) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedLocal]);

  const scrollPreviewToSection = useCallback(
    (sectionId: string) => {
      if (typeof document === 'undefined') return;
      const el = document.querySelector(
        `[data-bosla-section="${CSS.escape(sectionId)}"]`,
      ) as HTMLElement | null;
      if (!el) return;
      if (homeLenis) {
        homeLenis.scrollToElement(el, { clearance: 72 });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [homeLenis],
  );

  const writeDraft = useCallback(
    async (configToSave: any, summary = 'تحديث تلقائي من المحرر المباشر') => {
      if (!configToSave) return null;
      setSaveStatus('SAVING');
      setSaveErrorMessage(null);
      try {
        const sharedDiffCount = getChangedSharedLinksReport(
          configToSave,
          stateData?.publishedConfig,
          contentLocale,
          stateData?.dynamicLinkDefaults,
        ).length;
        const sharedSectionsDirty =
          JSON.stringify(configToSave?.header ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.header ?? {}) ||
          JSON.stringify(configToSave?.footer ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.footer ?? {}) ||
          JSON.stringify(configToSave?.social ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.social ?? {}) ||
          JSON.stringify(configToSave?.typography ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.typography ?? {}) ||
          JSON.stringify(configToSave?.theme ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.theme ?? {});
        const templateDirty =
          Boolean(templateKey && templateKey !== normalizedPageKey) &&
          (JSON.stringify(configToSave?.templateTextOverrides ?? {}) !==
            JSON.stringify(stateData?.publishedConfig?.templateTextOverrides ?? {}) ||
            Object.keys(configToSave?.templateTextOverrides ?? {}).length > 0);

        const res = await apiFetch<any>('/admin/live-editor/draft', {
          method: 'PUT',
          body: JSON.stringify({
            pageKey: normalizedPageKey,
            locale: contentLocale,
            baseVersion: baseVersionRef.current,
            summaryAr: summary,
            config: configToSave,
            textOverrides: configToSave?.textOverrides ?? {},
            templateTextOverrides: configToSave?.templateTextOverrides ?? {},
            sharedTextOverrides: configToSave?.sharedTextOverrides ?? {},
            syncSharedChrome:
              normalizedPageKey === 'home' ||
              normalizedPageKey === 'ask-sara' ||
              Boolean(configToSave?.assistant) ||
              sharedDiffCount > 0 ||
              sharedSectionsDirty ||
              Object.keys(configToSave?.sharedTextOverrides ?? {}).length > 0,
            syncTemplateScope: templateDirty,
          }),
        });
        const nextVer =
          res?.draft?.versionNumber ??
          res?.currentDraftVersion ??
          baseVersionRef.current;
        const serverCfg = res?.draft?.config ?? configToSave;
        baseVersionRef.current = nextVer;
        lastSavedJsonRef.current = JSON.stringify(serverCfg);
        setStateData((prev: any) => ({
          ...prev,
          hasUnpublishedChanges: true,
        }));
        setSaveStatus(draftRef.current === configToSave ? 'SAVED' : 'DIRTY');
        return res;
      } catch (err: any) {
        if (err?.status === 409) {
          setSaveStatus('CONFLICT');
        } else {
          setSaveStatus('ERROR');
        }
        const msg =
          err?.message ||
          (uiIsEn ? 'Failed to save draft' : 'تعذر حفظ المسودة — تحقق من القيم');
        setSaveErrorMessage(msg);
        pushToast(msg, 'error');
        return null;
      }
    },
    [contentLocale, normalizedPageKey, pushToast, uiIsEn],
  );

  // Inline save, autosave and publish must advance the same revision in order.
  const pendingWrite = useRef<{ config: unknown; result: ReturnType<typeof writeDraft> } | null>(null);
  const persistDraftNow = useCallback((config: Parameters<typeof writeDraft>[0], summary?: string) => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const previous = pendingWrite.current;
    if (previous && previous.config === config) return previous.result;
    const result = previous
      ? previous.result.then(saved => saved ? writeDraft(config, summary) : null)
      : writeDraft(config, summary);
    const pending = { config, result };
    pendingWrite.current = pending;
    const clear = () => {
      if (pendingWrite.current === pending) pendingWrite.current = null;
    };
    void result.then(clear, clear);
    return result;
  }, [writeDraft]);

  const scheduleAutoSave = useCallback(
    (nextCfg: any) => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      autoSaveTimerRef.current = window.setTimeout(() => {
        if (JSON.stringify(nextCfg) !== lastSavedJsonRef.current) {
          void persistDraftNow(nextCfg);
        }
      }, 1100);
    },
    [persistDraftNow],
  );

  const applyNewDraftConfig = useCallback(
    (nextCfg: any, recordUndo = true) => {
      if (loadedKeyLocaleRef.current !== `${normalizedPageKey}:${contentLocale}`) {
        return;
      }
      if (recordUndo && draftRef.current) {
        setUndoStack((u) => [...u.slice(-24), structuredClone(draftRef.current)]);
        setRedoStack([]);
      }
      const cloned = structuredClone(nextCfg);
      draftRef.current = cloned;
      setDraftConfig(cloned);
      setPreviewLiveConfig(cloned);
      setPreviewAppearance(cloned?.typography, cloned?.theme);
      setSaveStatus('DIRTY');
      setSaveErrorMessage(null);
      scheduleAutoSave(cloned);
      window.requestAnimationFrame(() => {
        homeLenis?.refresh();
      });
    },
    [contentLocale, homeLenis, normalizedPageKey, scheduleAutoSave, setPreviewAppearance, setPreviewLiveConfig],
  );

  const updateDraft = useCallback(
    (updater: (prev: any) => any) => {
      if (!draftRef.current) return;
      const next = updater(structuredClone(draftRef.current));
      applyNewDraftConfig(next, true);
    },
    [applyNewDraftConfig],
  );

  const handleSetI18nOverride = useCallback(
    (key: string, rawVal: string, scope: I18nOverrideScope) => {
      const clean = sanitizeI18nOverrideText(rawVal);
      if (!clean) return;
      updateDraft((prev) => {
        const nextPageOverrides = { ...(prev?.textOverrides ?? {}) };
        const nextTemplateOverrides = { ...(prev?.templateTextOverrides ?? {}) };
        const nextSharedOverrides = { ...(prev?.sharedTextOverrides ?? {}) };
        if (scope === 'shared') {
          nextSharedOverrides[key] = clean;
          delete nextPageOverrides[key];
          delete nextTemplateOverrides[key];
        } else if (scope === 'template') {
          nextTemplateOverrides[key] = clean;
          delete nextPageOverrides[key];
        } else {
          nextPageOverrides[key] = clean;
        }
        return {
          ...prev,
          textOverrides: nextPageOverrides,
          templateTextOverrides: nextTemplateOverrides,
          sharedTextOverrides: nextSharedOverrides,
        };
      });
    },
    [updateDraft],
  );

  const handleClearI18nOverride = useCallback(
    (key: string, scope: I18nOverrideScope | 'both') => {
      updateDraft((prev) => {
        const nextPageOverrides = { ...(prev?.textOverrides ?? {}) };
        const nextTemplateOverrides = { ...(prev?.templateTextOverrides ?? {}) };
        const nextSharedOverrides = { ...(prev?.sharedTextOverrides ?? {}) };
        if (scope === 'page' || scope === 'both') {
          delete nextPageOverrides[key];
        }
        if (scope === 'template' || scope === 'both') {
          delete nextTemplateOverrides[key];
        }
        if (scope === 'shared' || scope === 'both') {
          delete nextSharedOverrides[key];
        }
        return {
          ...prev,
          textOverrides: nextPageOverrides,
          templateTextOverrides: nextTemplateOverrides,
          sharedTextOverrides: nextSharedOverrides,
        };
      });
    },
    [updateDraft],
  );

  const handleApplyLiveField = useCallback(
    (fieldPath: string, value: string, hrefPath?: string, hrefVal?: string) => {
      const parts = fieldPath.split('.');
      if (parts.length !== 2) return;
      const [secKey, prop] = parts;
      const clean = sanitizeI18nOverrideText(value);
      updateDraft((prev) => {
        const next = { ...prev };
        const secObj = { ...(next[secKey] ?? {}) };
        secObj[contentLocale === 'en' ? `${prop}En` : `${prop}Ar`] = clean;
        if (hrefPath && hrefVal !== undefined) {
          const hrefParts = hrefPath.split('.');
          if (hrefParts.length === 2 && hrefParts[0] === secKey) {
            secObj[hrefParts[1]] = hrefVal.trim();
          }
        }
        next[secKey] = secObj;
        return next;
      });
    },
    [contentLocale, updateDraft],
  );

  const handleRestoreInlineDefault = useCallback(
    (target: ActiveInlineEditTarget) => {
      if (target.kind === 'i18n-key' && target.i18nKey) {
        handleClearI18nOverride(target.i18nKey, 'both');
        return;
      }
      if (target.kind === 'link-only' && target.linkId) {
        updateDraft((prev) => {
          const res = restoreEditorialLinkDefault(
            prev,
            target.linkId!,
            contentLocale,
            stateData?.dynamicLinkDefaults,
          );
          return res.layout;
        });
        return;
      }
      if (target.kind === 'live-field' && target.fieldPath) {
        const parts = target.fieldPath.split('.');
        if (parts.length !== 2) return;
        const [secKey, prop] = parts;
        const propKey = contentLocale === 'en' ? `${prop}En` : `${prop}Ar`;
        const pubVal = stateData?.publishedConfig?.[secKey]?.[propKey];
        updateDraft((prev) => {
          const next = { ...prev };
          const secObj = { ...(next[secKey] ?? {}) };
          if (typeof pubVal === 'string' && (secKey === 'hero' || secKey === 'policyContent')) {
            secObj[propKey] = pubVal;
          } else {
            secObj[propKey] = '';
          }
          next[secKey] = secObj;
          return next;
        });
      }
    },
    [contentLocale, handleClearI18nOverride, stateData?.dynamicLinkDefaults, stateData?.publishedConfig, updateDraft],
  );

  const handleApplyEditorialLink = useCallback(
    (linkId: string, nextHref: string) => {
      updateDraft((prev) => {
        const updated = applyEditorialLinkDestination(
          prev,
          linkId,
          nextHref,
          contentLocale,
          stateData?.dynamicLinkDefaults,
        );
        if (Array.isArray(updated?.header?.navItems)) {
          updated.header = {
            ...updated.header,
            navItems: updated.header.navItems.map((it: any) =>
              it.linkId === linkId
                ? {
                    ...it,
                    ...(contentLocale === 'en' ? { hrefEn: nextHref } : { hrefAr: nextHref }),
                  }
                : it,
            ),
          };
        }
        return updated;
      });
    },
    [contentLocale, stateData?.dynamicLinkDefaults, updateDraft],
  );

  const handleRestoreEditorialLink = useCallback(
    (linkId: string) => {
      updateDraft((prev) => {
        const res = restoreEditorialLinkDefault(
          prev,
          linkId,
          contentLocale,
          stateData?.dynamicLinkDefaults,
        );
        return res.layout;
      });
    },
    [contentLocale, stateData?.dynamicLinkDefaults, updateDraft],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !draftRef.current) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, structuredClone(draftRef.current)]);
    applyNewDraftConfig(prevSnapshot, false);
  }, [applyNewDraftConfig, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || !draftRef.current) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, structuredClone(draftRef.current)]);
    applyNewDraftConfig(nextSnapshot, false);
  }, [applyNewDraftConfig, redoStack]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y in Edit mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        e.key.toLowerCase() === 'y' ||
        (e.key.toLowerCase() === 'z' && e.shiftKey)
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo]);

  // Edit Mode Hover Highlight, Direct Inline Text Click & Link Click Guard
  useEffect(() => {
    if (mode !== 'EDIT') {
      setHoveredBox(null);
      setInlineTarget(null);
      return;
    }

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-bosla-editor-chrome="true"]')) {
        setHoveredBox(null);
        return;
      }
      const dynEl = target.closest('[data-bosla-dynamic-source]') as HTMLElement | null;
      const pageHeroImgEl = target.closest('[data-bosla-page-hero-image]') as HTMLElement | null;
      const liveEl = target.closest('[data-bosla-live-field]') as HTMLElement | null;
      const linkEl = target.closest('[data-bosla-link-id]') as HTMLElement | null;
      const i18nEl = target.closest('[data-bosla-i18n-key]') as HTMLElement | null;
      const secEl = target.closest('[data-bosla-section]') as HTMLElement | null;

      const clickedImageInsideLink = Boolean(
        target.tagName === 'IMG' && linkEl && linkEl.contains(target),
      );
      const boxEl =
        dynEl ||
        pageHeroImgEl ||
        (clickedImageInsideLink ? linkEl : null) ||
        liveEl ||
        linkEl ||
        i18nEl ||
        secEl;
      if (!boxEl) {
        setHoveredBox(null);
        return;
      }
      const rect = boxEl.getBoundingClientRect();
      const linkSpec = linkEl?.dataset.boslaLinkId
        ? getEditorialLinkSpec(linkEl.dataset.boslaLinkId)
        : null;
      const label = dynEl
        ? uiIsEn
          ? `DB Dynamic: ${dynEl.dataset.boslaDynamicLabel || dynEl.dataset.boslaDynamicSource}`
          : `مصدر قاعدة البيانات: ${dynEl.dataset.boslaDynamicLabel || dynEl.dataset.boslaDynamicSource}`
        : pageHeroImgEl
          ? uiIsEn
            ? 'Edit Hero Photo & Focal Crop'
            : 'تعديل صورة الهيرو ونقطة القص'
        : clickedImageInsideLink && linkEl
          ? uiIsEn
            ? `Edit Image Link: ${linkSpec?.labelEn || linkEl.dataset.boslaLinkId}`
            : `تعديل رابط الصورة: ${linkSpec?.labelAr || linkEl.dataset.boslaLinkId}`
          : liveEl
            ? uiIsEn
              ? `Edit Field${linkEl ? ' & Link' : ''}: ${liveEl.dataset.boslaLiveField}`
              : `تعديل ${linkEl ? 'النص والرابط' : 'النص'}: ${liveEl.dataset.boslaLiveField}`
            : linkEl
              ? uiIsEn
                ? `Edit Link: ${linkSpec?.labelEn || linkEl.dataset.boslaLinkId}`
                : `تعديل وجهة الرابط: ${linkSpec?.labelAr || linkEl.dataset.boslaLinkId}`
              : i18nEl
                ? uiIsEn
                  ? `Edit Copy: ${i18nEl.dataset.boslaI18nKey}`
                  : `تعديل النص: ${i18nEl.dataset.boslaI18nKey}`
                : secEl?.dataset.boslaSectionLabel || secEl?.dataset.boslaSection || (uiIsEn ? 'Section' : 'قسم');

      setHoveredBox({
        rect: {
          top: Math.max(58, rect.top),
          left: rect.left,
          width: Math.max(36, rect.width),
          height: Math.min(Math.max(24, rect.height), window.innerHeight - 64),
        },
        label,
        key: secEl?.dataset.boslaSection || normalizedPageKey,
      });
    };

    const handleClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-bosla-editor-chrome="true"]')) {
        return;
      }
      const dynEl = target.closest('[data-bosla-dynamic-source]') as HTMLElement | null;
      const pageHeroImgEl = target.closest('[data-bosla-page-hero-image]') as HTMLElement | null;
      const liveEl = target.closest('[data-bosla-live-field]') as HTMLElement | null;
      const linkEl = target.closest('[data-bosla-link-id]') as HTMLElement | null;
      const i18nEl = target.closest('[data-bosla-i18n-key]') as HTMLElement | null;
      const secEl = target.closest('[data-bosla-section]') as HTMLElement | null;
      const clickable = target.closest('a[href], button');

      const attachSectionSelection = () => {
        if (secEl) {
          const secKey = secEl.dataset.boslaSection || 'hero';
          setSelectedKey(secKey);
          resolveSectionSelection(secKey);
          onSelectSectionExternal?.(secKey);
        }
      };

      if (dynEl) {
        e.preventDefault();
        e.stopPropagation();
        const r = dynEl.getBoundingClientRect();
        setInlineTarget({
          kind: 'dynamic-readonly',
          rect: { top: r.top, left: r.left, width: r.width, height: r.height },
          label: dynEl.dataset.boslaDynamicLabel || dynEl.dataset.boslaDynamicSource || 'DB',
          dynamicSourceLabel: dynEl.dataset.boslaDynamicLabel || dynEl.dataset.boslaDynamicSource,
          dynamicAdminHref: dynEl.dataset.boslaAdminHref,
        });
        return;
      }

      if (pageHeroImgEl) {
        e.preventDefault();
        e.stopPropagation();
        attachSectionSelection();
        setActiveArea('page');
        setSidebarOpen(true);
        return;
      }

      // Image directly inside an editable image/logo link opens link properties cleanly
      if (target.tagName === 'IMG' && linkEl && linkEl.contains(target)) {
        e.preventDefault();
        e.stopPropagation();
        const linkId = linkEl.dataset.boslaLinkId || '';
        const spec = getEditorialLinkSpec(linkId);
        const r = linkEl.getBoundingClientRect();
        attachSectionSelection();
        setInlineTarget({
          kind: 'link-only',
          linkId,
          isImageLink: true,
          label: (uiIsEn ? spec?.labelEn : spec?.labelAr) || linkId,
          rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        });
        return;
      }

      const attachedLinkForLive =
        liveEl?.dataset.boslaLinkId ||
        (liveEl && linkEl && (linkEl.contains(liveEl) || liveEl.contains(linkEl))
          ? linkEl.dataset.boslaLinkId
          : undefined);

      if (liveEl) {
        e.preventDefault();
        e.stopPropagation();
        const fieldPath = liveEl.dataset.boslaLiveField || '';
        const r = liveEl.getBoundingClientRect();
        const pair = resolveLiveFieldPair(draftRef.current, fieldPath, contentLocale);
        const pubPair = stateData?.publishedConfig
          ? resolveLiveFieldPair(stateData.publishedConfig, fieldPath, contentLocale)
          : null;
        attachSectionSelection();
        setInlineTarget({
          kind: 'live-field',
          fieldPath,
          linkId: attachedLinkForLive,
          label: fieldPath,
          baselineText: pubPair?.value ?? pair?.value ?? '',
          hrefPath: pair?.hrefPath,
          rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        });
        return;
      }

      const attachedLinkForI18n =
        i18nEl?.dataset.boslaLinkId ||
        (i18nEl && linkEl && (linkEl.contains(i18nEl) || i18nEl.contains(linkEl))
          ? linkEl.dataset.boslaLinkId
          : undefined);

      if (i18nEl) {
        e.preventDefault();
        e.stopPropagation();
        const key = i18nEl.dataset.boslaI18nKey || '';
        const r = i18nEl.getBoundingClientRect();
        const baseline = getDictionaryBaseline(key, contentLocale);
        const isPage = Boolean(draftRef.current?.textOverrides?.[key]);
        const isTemplate = Boolean(draftRef.current?.templateTextOverrides?.[key]);
        const isShared = Boolean(draftRef.current?.sharedTextOverrides?.[key]);
        const initialScope: I18nOverrideScope = isPage
          ? 'page'
          : isTemplate
            ? 'template'
            : isShared
              ? 'shared'
              : 'page';
        attachSectionSelection();
        setInlineTarget({
          kind: 'i18n-key',
          i18nKey: key,
          linkId: attachedLinkForI18n,
          label: key,
          baselineText: baseline,
          placeholders: extractI18nPlaceholders(baseline),
          initialScope,
          rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        });
        return;
      }

      if (linkEl) {
        e.preventDefault();
        e.stopPropagation();
        const linkId = linkEl.dataset.boslaLinkId || '';
        const spec = getEditorialLinkSpec(linkId);
        const r = linkEl.getBoundingClientRect();
        const rawText = (linkEl.innerText || linkEl.getAttribute('aria-label') || '').trim();
        const hasChildImg = Boolean(linkEl.querySelector('img'));
        attachSectionSelection();
        setInlineTarget({
          kind: 'link-only',
          linkId,
          isImageLink: hasChildImg && !rawText,
          readOnlyLabel: rawText || undefined,
          label: (uiIsEn ? spec?.labelEn : spec?.labelAr) || rawText || linkId,
          rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        });
        return;
      }

      const textLeaf = target.closest(
        'h1,h2,h3,h4,h5,h6,p,span,a,button,label,li,th,summary,small,strong',
      ) as HTMLElement | null;
      if (textLeaf && !textLeaf.closest('input, textarea, select, option')) {
        const rawText = (textLeaf.innerText || '').trim();
        if (rawText.length > 0 && rawText.length <= 220) {
          const matched = resolveI18nKeyByDisplayText(rawText, contentLocale);
          if (matched) {
            e.preventDefault();
            e.stopPropagation();
            const r = textLeaf.getBoundingClientRect();
            const isShared = Boolean(draftRef.current?.sharedTextOverrides?.[matched.key]);
            setInlineTarget({
              kind: 'i18n-key',
              i18nKey: matched.key,
              label: matched.key,
              baselineText: matched.baselineText,
              placeholders: matched.placeholders,
              initialScope: isShared ? 'shared' : 'page',
              rect: { top: r.top, left: r.left, width: r.width, height: r.height },
            });
            return;
          }
        }
      }

      if (clickable || secEl) {
        e.preventDefault();
        e.stopPropagation();
      }
      setInlineTarget(null);
      if (secEl) {
        const key = secEl.dataset.boslaSection || 'hero';
        setSelectedKey(key);
        resolveSectionSelection(key);
        setSidebarOpen(true);
        onSelectSectionExternal?.(key);
      }
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('click', handleClickCapture, true);
    return () => {
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('click', handleClickCapture, true);
    };
  }, [
    contentLocale,
    getDictionaryBaseline,
    mode,
    normalizedPageKey,
    onSelectSectionExternal,
    resolveI18nKeyByDisplayText,
    resolveSectionSelection,
    stateData?.publishedConfig,
    uiIsEn,
  ]);

  const pendingSharedLinkWarnings = useMemo(
    () =>
      getChangedSharedLinksReport(
        draftConfig,
        stateData?.publishedConfig,
        contentLocale,
        stateData?.dynamicLinkDefaults,
      ),
    [contentLocale, draftConfig, stateData?.dynamicLinkDefaults, stateData?.publishedConfig],
  );

  const requestPublishAll = () => {
    if (publishing || !draftRef.current) return;
    const check = validateLayoutEditorialLinks(draftRef.current, contentLocale);
    if (!check.valid) {
      const errTxt = uiIsEn
        ? check.errors[0]?.errorEn || 'Please fix invalid link URLs before publishing.'
        : check.errors[0]?.errorAr || 'يرجى تصحيح الروابط غير الصالحة قبل النشر.';
      setSaveErrorMessage(errTxt);
      pushToast(errTxt, 'error');
      return;
    }
    if (pendingSharedLinkWarnings.length > 0) {
      setSharedPublishConfirmOpen(true);
      return;
    }
    void handlePublishAll();
  };

  const handlePublishAll = async () => {
    if (publishing || !draftRef.current) return;
    setPublishing(true);
    try {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      const saved = await persistDraftNow(
        draftRef.current,
        `حفظ المسودة قبل النشر (${contentLocale.toUpperCase()})`,
      );
      if (!saved) return;
      const verToPublish =
        saved?.draft?.versionNumber ?? saved?.currentDraftVersion ?? baseVersionRef.current;

      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: normalizedPageKey,
          locale: contentLocale,
          baseVersion: verToPublish,
          summaryAr: `نشر تعديلات المحرر البصري (${contentLocale.toUpperCase()})`,
          publishShared: true,
          publishTemplate: true,
        }),
      });
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(() => {});

      const nextVer =
        pubRes?.nextDraftVersion ?? pubRes?.publishedVersion ?? verToPublish + 1;
      baseVersionRef.current = nextVer;
      lastSavedJsonRef.current = JSON.stringify(draftRef.current);
      setSaveStatus('IDLE');
      setStateData((prev: any) => ({
        ...prev,
        publishedVersion: pubRes?.publishedVersion ?? verToPublish,
        hasUnpublishedChanges: false,
      }));
      await reloadPublicLiveLayout(normalizedPageKey, contentLocale);
      await loadEditorState();
      router.refresh();
      pushToast(
        uiIsEn
          ? `Published ${contentLocale.toUpperCase()} live site updates to visitors!`
          : `تم نشر تعديلات الموقع (${contentLocale.toUpperCase()}) مباشرة للزوار بنجاح!`,
        'success',
      );
    } catch (err: any) {
      if (err?.status === 409) {
        setSaveStatus('CONFLICT');
        pushToast(err?.message || tUi('editor.conflictBanner'), 'error');
      } else {
        const msg =
          err?.message ||
          (uiIsEn ? 'Publish failed. Check permissions or refresh.' : 'تعذر نشر التعديلات، تحقق من الصلاحيات أو حدّث الصفحة');
        setSaveErrorMessage(msg);
        pushToast(msg, 'error');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleRollbackRevision = async (revisionId: string) => {
    if (rollingBackId) return;
    setRollingBackId(revisionId);
    try {
      await apiFetch<any>(
        `/admin/live-editor/rollback/${revisionId}?pageKey=${encodeURIComponent(normalizedPageKey)}&locale=${contentLocale}`,
        { method: 'POST' },
      );
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(() => {});
      await reloadPublicLiveLayout(normalizedPageKey, contentLocale);
      await loadEditorState();
      router.refresh();
      pushToast(
        uiIsEn
          ? `Restored & published ${contentLocale.toUpperCase()} revision`
          : `تمت استعادة إصدار (${contentLocale.toUpperCase()}) ونشره للزوار`,
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (uiIsEn ? 'Failed to restore revision' : 'تعذر استرجاع الإصدار'),
        'error',
      );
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
          pageKey: normalizedPageKey,
          sourceLocale: fromLoc,
          targetLocale: contentLocale,
          includeSharedChrome: normalizedPageKey === 'home',
        }),
      });
      setCopyConfirmOpen(false);
      await loadEditorState();
      await reloadPublicLiveLayout(normalizedPageKey, contentLocale);
      pushToast(
        uiIsEn
          ? `Copied ${fromLoc.toUpperCase()} structure into ${contentLocale.toUpperCase()} draft.`
          : `تم نسخ تخطيط ${fromLoc.toUpperCase()} إلى مسودة ${contentLocale.toUpperCase()} بنجاح.`,
        'success',
      );
    } catch (err: any) {
      pushToast(
        err?.message || (uiIsEn ? 'Copy failed' : 'تعذر النسخ من اللغة الأخرى'),
        'error',
      );
    } finally {
      setCopyingLocale(false);
    }
  };

  const pauseAutoSave = useCallback(() => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
  }, []);

  const switchContentLocaleImmediate = useCallback((targetLocale: BoslaLocale) => {
    pauseAutoSave();
    loadedKeyLocaleRef.current = null;
    setLoading(true);
    setInlineTarget(null);
    setContentLocale(targetLocale);
  }, [pauseAutoSave]);

  const handleRequestSwitchContentLocale = (targetLocale: BoslaLocale) => {
    if (targetLocale === contentLocale || loading || publishing || saveStatus === 'SAVING') return;
    if (hasUnsavedLocal) {
      pauseAutoSave();
      setLocaleSwitchConfirm(targetLocale);
      return;
    }
    switchContentLocaleImmediate(targetLocale);
  };

  const requestClose = () => {
    if (saveStatus === 'SAVING') return;
    if (hasUnsavedLocal) {
      pauseAutoSave();
      setExitConfirmOpen(true);
      return;
    }
    resetPreviewAppearance();
    onClose();
  };

  const translationReport = useMemo(
    () => (draftConfig ? getLiveLayoutTranslationReport(draftConfig) : null),
    [draftConfig],
  );
  const quickTabs = useMemo(() => getQuickTabs(uiIsEn), [uiIsEn]);
  const editableRoutes = useMemo(() => getEditableRoutes(uiIsEn), [uiIsEn]);

  const inlinePopoverState = useMemo(() => {
    if (!inlineTarget) return null;
    const resolvedLinkHref = inlineTarget.linkId
      ? resolveEditorialLinkState(
          draftConfig,
          inlineTarget.linkId,
          contentLocale,
          stateData?.dynamicLinkDefaults,
        ).currentHref
      : undefined;
    if (inlineTarget.kind === 'live-field' && inlineTarget.fieldPath) {
      const pair = resolveLiveFieldPair(draftConfig, inlineTarget.fieldPath, contentLocale);
      return {
        initialValue: pair?.value ?? inlineTarget.baselineText ?? '',
        initialHrefValue: resolvedLinkHref ?? pair?.hrefValue,
      };
    }
    if (inlineTarget.kind === 'i18n-key' && inlineTarget.i18nKey) {
      const key = inlineTarget.i18nKey;
      const val =
        draftConfig?.textOverrides?.[key] ??
        draftConfig?.templateTextOverrides?.[key] ??
        draftConfig?.sharedTextOverrides?.[key] ??
        inlineTarget.baselineText ??
        getDictionaryBaseline(key, contentLocale);
      return { initialValue: val, initialHrefValue: resolvedLinkHref };
    }
    if (inlineTarget.kind === 'link-only' && inlineTarget.linkId) {
      return {
        initialValue: inlineTarget.readOnlyLabel ?? '',
        initialHrefValue: resolvedLinkHref ?? '',
      };
    }
    return { initialValue: '', initialHrefValue: resolvedLinkHref };
  }, [contentLocale, draftConfig, getDictionaryBaseline, inlineTarget, stateData?.dynamicLinkDefaults]);

  const statusPill = useMemo(() => {
    if (saveStatus === 'SAVING') {
      return { text: tUi('editor.draftSaving'), tone: 'bg-[#F5B94A]/20 text-[#F5B94A]' };
    }
    if (saveStatus === 'CONFLICT') {
      return {
        text: uiIsEn ? 'Version conflict — Reload' : 'تعارض إصدار — يرجى التحديث',
        tone: 'bg-[#FF9CAA]/20 text-[#FF9CAA]',
      };
    }
    if (saveStatus === 'ERROR') {
      return {
        text: uiIsEn ? 'Save failed' : 'تعذر الحفظ',
        tone: 'bg-[#FF9CAA]/20 text-[#FF9CAA]',
      };
    }
    if (saveStatus === 'SAVED' || stateData?.hasUnpublishedChanges) {
      return {
        text: uiIsEn
          ? `Draft Saved (${contentLocale.toUpperCase()})`
          : `مسودة محفوظة (${contentLocale.toUpperCase()})`,
        tone: 'bg-[#77E2B5]/18 text-[#77E2B5]',
      };
    }
    if (saveStatus === 'DIRTY') {
      return {
        text: uiIsEn ? 'Pending changes...' : 'تغييرات معلّقة...',
        tone: 'bg-[#D8CEFF]/18 text-[#D8CEFF]',
      };
    }
    return {
      text: `${uiIsEn ? 'Published' : 'منشور'} (${contentLocale.toUpperCase()}) v${formatNumber(stateData?.publishedVersion ?? 1)}`,
      tone: 'bg-white/10 text-[#C2C9EC]',
    };
  }, [
    contentLocale,
    formatNumber,
    saveStatus,
    stateData?.hasUnpublishedChanges,
    stateData?.publishedVersion,
    tUi,
    uiIsEn,
  ]);

  return (
    <>
      {/* Live Section / Inline Element Hover Highlight Overlay (Edit Mode only) */}
      {mode === 'EDIT' && hoveredBox && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[80] rounded-lg border-2 border-[#D8CEFF] shadow-[0_0_0_9999px_rgba(4,8,28,0.12)] transition-all duration-75"
          style={{
            top: `${hoveredBox.rect.top}px`,
            left: `${hoveredBox.rect.left}px`,
            width: `${hoveredBox.rect.width}px`,
            height: `${hoveredBox.rect.height}px`,
          }}
        >
          <span className="inline-flex items-center gap-1 rounded-b-lg bg-[#5E22DC] px-2.5 py-1 text-[11px] font-extrabold text-white shadow-md">
            <Pencil className="h-3 w-3" />
            {hoveredBox.label}
          </span>
        </div>
      )}

      {/* Inline Click-to-Edit Text & Link Popover (Edit Mode only) */}
      {mode === 'EDIT' && inlineTarget && inlinePopoverState && (
        <InlineTextPopover
          key={`${inlineTarget.kind}:${inlineTarget.fieldPath ?? inlineTarget.i18nKey ?? inlineTarget.linkId ?? 'dyn'}:${inlineTarget.linkId ?? ''}:${contentLocale}`}
          target={inlineTarget}
          pageKey={normalizedPageKey}
          templateKey={templateKey}
          contentLocale={contentLocale}
          draftConfig={draftConfig}
          dynamicLinkDefaults={stateData?.dynamicLinkDefaults}
          initialValue={inlinePopoverState.initialValue}
          initialHrefValue={inlinePopoverState.initialHrefValue}
          onApplyLiveField={handleApplyLiveField}
          onApplyI18nOverride={handleSetI18nOverride}
          onApplyEditorialLink={handleApplyEditorialLink}
          onRestoreDefault={(target) => handleRestoreInlineDefault(target)}
          onRestoreEditorialLink={handleRestoreEditorialLink}
          onSaveDraft={() => {
            if (draftRef.current) {
              void persistDraftNow(draftRef.current, 'حفظ تعديل مباشر');
            }
          }}
          onClose={() => setInlineTarget(null)}
        />
      )}

      {/* Top Sticky Contextual Live Editor Bar */}
      <div
        ref={toolbarRef}
        data-testid="onsite-live-editor-toolbar"
        data-bosla-editor-chrome="true"
        className="bosla-admin-scope fixed inset-x-0 top-0 z-[95] flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CEFF]/25 bg-[#070D2B]/96 px-3 sm:px-5 py-2 text-[#EDEDFD] backdrop-blur-xl shadow-[0_12px_32px_rgba(4,8,28,0.75)]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-xs font-extrabold text-white">
            <Sparkles className="h-3.5 w-3.5" />
            {tUi('editor.headerTitle')}
          </span>

          <select
            aria-label={uiIsEn ? 'Switch Editable Route' : 'التنقل السريع بين صفحات التحرير'}
            data-testid="onsite-route-select"
            value={normalizedPageKey}
            onChange={async (e) => {
              const target = editableRoutes.find((r) => r.key === e.target.value);
              if (target) {
                if (hasUnsavedLocal && draftRef.current) {
                  const saved = await persistDraftNow(draftRef.current, 'حفظ تلقائي قبل الانتقال لصفحة أخرى');
                  if (!saved) return;
                }
                router.push(target.href);
              }
            }}
            className="h-8 rounded-lg border border-white/15 bg-[#0C1444] px-2 text-xs font-bold text-white"
          >
            {editableRoutes.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
            {!editableRoutes.some((r) => r.key === normalizedPageKey) && (
              <option value={normalizedPageKey}>
                {getLiveEditorPageLabel(normalizedPageKey, uiIsEn ? 'en' : 'ar')}
              </option>
            )}
          </select>

          <span
            data-testid="onsite-active-locale-banner"
            className="inline-flex items-center gap-1 rounded-lg border border-[#D8CEFF]/40 bg-[#3002A5]/75 px-2.5 py-1 text-[11px] font-extrabold text-white"
          >
            <Globe className="h-3.5 w-3.5 text-[#77E2B5]" />
            <span>
              {contentLocale === 'en'
                ? uiIsEn
                  ? 'You are editing: English'
                  : 'أنت تعدّل الآن: الإنجليزية (EN)'
                : uiIsEn
                  ? 'You are editing: Arabic'
                  : 'أنت تعدّل الآن: العربية (AR)'}
            </span>
          </span>

          <span
            data-testid="onsite-save-status"
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${statusPill.tone}`}
          >
            {statusPill.text}
          </span>

          {translationReport && normalizedPageKey === 'home' && (
            <span
              data-testid="onsite-translation-status"
              title={
                translationReport.missingFields.length > 0
                  ? translationReport.missingFields.map((m) => m.labelAr).join(' · ')
                  : undefined
              }
              className={`hidden xl:inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                translationReport.missingFields.length === 0
                  ? 'bg-[#77E2B5]/15 text-[#77E2B5]'
                  : 'bg-[#F5B94A]/18 text-[#F5B94A]'
              }`}
            >
              <Languages className="h-3 w-3" />
              <span>
                EN {formatNumber(translationReport.translatedFields)}/
                {formatNumber(translationReport.totalFields)}
              </span>
            </span>
          )}
        </div>

        {/* Center Mode, Content Language & Viewport Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-white/15 bg-[#0C1444] p-0.5">
            <button
              type="button"
              data-testid="onsite-mode-edit"
              onClick={() => setMode('EDIT')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold cursor-pointer ${
                mode === 'EDIT' ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              {tUi('editor.modeVisual')}
            </button>
            <button
              type="button"
              data-testid="onsite-mode-preview"
              onClick={() => {
                setMode('PREVIEW');
                setInlineTarget(null);
                setSidebarOpen(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold cursor-pointer ${
                mode === 'PREVIEW' ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {tUi('editor.modePreview')}
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-white/15 bg-[#0C1444] p-0.5">
            <button
              type="button"
              data-testid="onsite-content-locale-ar"
              disabled={loading || publishing || saveStatus === 'SAVING'}
              onClick={() => handleRequestSwitchContentLocale('ar')}
              className={`rounded-md px-2 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50 ${
                contentLocale === 'ar' ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
              }`}
            >
              AR
            </button>
            <button
              type="button"
              data-testid="onsite-content-locale-en"
              disabled={loading || publishing || saveStatus === 'SAVING'}
              onClick={() => handleRequestSwitchContentLocale('en')}
              className={`rounded-md px-2 py-1 text-[11px] font-extrabold cursor-pointer disabled:opacity-50 ${
                contentLocale === 'en' ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            data-testid="onsite-copy-locale-btn"
            title={
              uiIsEn
                ? `Copy layout & texts from ${contentLocale === 'en' ? 'AR' : 'EN'} to ${contentLocale.toUpperCase()}`
                : `نسخ التخطيط والنصوص من ${contentLocale === 'en' ? 'العربية AR' : 'الإنجليزية EN'} إلى ${contentLocale.toUpperCase()}`
            }
            disabled={loading || copyingLocale}
            onClick={() => setCopyConfirmOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0C1444] px-2 py-1 text-[11px] font-bold text-[#C2C9EC] hover:border-[#D8CEFF] hover:text-white disabled:opacity-45 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">
              {uiIsEn
                ? `Copy ${contentLocale === 'en' ? 'AR' : 'EN'} -> ${contentLocale.toUpperCase()}`
                : `نسخ من ${contentLocale === 'en' ? 'AR' : 'EN'}`}
            </span>
          </button>

          <button
            type="button"
            data-testid="onsite-guest-preview-toggle"
            title={
              uiIsEn
                ? 'Toggle visitor / guest navbar preview while preserving admin permissions'
                : 'معاينة الصفحة كزائر مع الحفاظ على جلسة وصلاحية المدير'
            }
            onClick={() => setEditorGuestPreview(!editorGuestPreview)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
              editorGuestPreview
                ? 'border-[#77E2B5]/60 bg-[#77E2B5]/20 text-[#77E2B5]'
                : 'border-white/15 bg-[#0C1444] text-[#C2C9EC] hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{uiIsEn ? 'Guest Preview' : 'معاينة كزائر'}</span>
          </button>

          {mode === 'EDIT' && normalizedPageKey === 'home' && (
            <button
              type="button"
              data-testid="onsite-toggle-show-hidden"
              title={tUi('editor.previewHiddenToggle')}
              onClick={() => setShowHiddenInEditor(!showHiddenInEditor)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                showHiddenInEditor
                  ? 'border-[#F5B94A]/50 bg-[#F5B94A]/20 text-[#F5B94A]'
                  : 'border-white/15 bg-[#0C1444] text-[#C2C9EC] hover:text-white'
              }`}
            >
              {showHiddenInEditor ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{uiIsEn ? 'Hidden' : 'المخفي'}</span>
            </button>
          )}

          <div className="hidden md:inline-flex rounded-lg border border-white/15 bg-[#0C1444] p-0.5">
            {[
              { id: 'DESKTOP' as PreviewViewport, Icon: Monitor, title: uiIsEn ? 'Desktop' : 'ديسكتوب' },
              { id: 'TABLET' as PreviewViewport, Icon: Tablet, title: uiIsEn ? 'Tablet 768px' : 'تابلت 768px' },
              { id: 'MOBILE' as PreviewViewport, Icon: Smartphone, title: uiIsEn ? 'Mobile 390px' : 'موبايل 390px' },
            ].map(({ id, Icon, title }) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => setViewport(id)}
                className={`rounded-md p-1.5 cursor-pointer ${
                  viewport === id ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <button
            type="button"
            title={`${tUi('editor.undoBtn')} (Ctrl+Z)`}
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="rounded-lg border border-white/15 bg-[#0C1444] p-1.5 text-[#C2C9EC] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={`${tUi('editor.redoBtn')} (Ctrl+Y)`}
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="rounded-lg border border-white/15 bg-[#0C1444] p-1.5 text-[#C2C9EC] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        {/* Right Actions: Save, Publish, Conflict Reload, Exit */}
        <div className="flex flex-wrap items-center gap-1.5">
          {saveStatus === 'CONFLICT' && (
            <button
              type="button"
              data-testid="onsite-conflict-reload-btn"
              onClick={() => void loadEditorState()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#FF9CAA]/20 px-2.5 py-1.5 text-xs font-bold text-[#FF9CAA] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {uiIsEn ? 'Reload Latest' : 'تحديث النسخة'}
            </button>
          )}

          <button
            type="button"
            data-testid="onsite-save-draft-btn"
            disabled={loading || saveStatus === 'SAVING' || publishing}
            onClick={() => void persistDraftNow(draftRef.current, 'حفظ مسودة يدوي')}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#142660] px-3 py-1.5 text-xs font-bold text-white hover:border-[#D8CEFF] disabled:opacity-45 cursor-pointer"
          >
            {saveStatus === 'SAVING' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{uiIsEn ? 'Save Draft' : 'حفظ مسودة'}</span>
          </button>

          <button
            type="button"
            data-testid="onsite-publish-btn"
            disabled={loading || publishing || saveStatus === 'SAVING'}
            onClick={requestPublishAll}
            className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#3002A5] disabled:opacity-45 cursor-pointer shadow-sm"
          >
            {publishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>
              {publishing
                ? tUi('editor.publishingBtn')
                : `${tUi('editor.publishBtn')} (${contentLocale.toUpperCase()})`}
            </span>
          </button>

          <button
            type="button"
            data-testid="onsite-sidebar-toggle"
            onClick={() => setSidebarOpen((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#0C1444] px-2.5 py-1.5 text-xs font-bold text-[#D8CEFF] cursor-pointer"
          >
            {sidebarOpen ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
            <span>{sidebarOpen ? (uiIsEn ? 'Collapse' : 'طي اللوحة') : (uiIsEn ? 'Tools' : 'الأدوات')}</span>
          </button>

          <button
            type="button"
            data-testid="onsite-exit-btn"
            disabled={saveStatus === 'SAVING' || publishing}
            onClick={requestClose}
            aria-label={uiIsEn ? 'Exit Editor' : 'خروج من المحرر'}
            className="inline-flex items-center gap-1 rounded-lg border border-[#FF9CAA]/35 bg-[#FF9CAA]/12 px-2.5 py-1.5 text-xs font-bold text-[#FF9CAA] hover:bg-[#FF9CAA]/25 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{uiIsEn ? 'Exit' : 'خروج'}</span>
          </button>
        </div>
      </div>

      {/* Contextual Side Inspector Drawer */}
      {sidebarOpen && (
        <aside
          data-testid="onsite-live-editor-sidebar"
          data-bosla-editor-chrome="true"
          data-lenis-prevent
          className="bosla-admin-scope fixed top-[52px] bottom-0 start-0 z-[92] flex w-[min(92vw,372px)] flex-col border-e border-[#D8CEFF]/20 bg-[#080F3A]/98 text-[#EDEDFD] backdrop-blur-xl shadow-2xl"
        >
          {/* Quick Tabs Grid */}
          <div className="border-b border-white/12 p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#C2C9EC]">
              <span>
                {uiIsEn ? 'Selected:' : 'العنصر المحدد:'}{' '}
                {quickTabs.find((tab) => tab.id === activeArea)?.label} (
                <bdi dir="ltr">{selectedKey}</bdi>)
              </span>
              <span className="text-[10px] text-[#9CA7D6]">
                {uiIsEn ? 'Click text or section' : 'انقر على أي نص أو قسم'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {quickTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`onsite-tab-${tab.id}`}
                  onClick={() => setActiveArea(tab.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    activeArea === tab.id
                      ? 'bg-[#5E22DC] text-white'
                      : 'bg-[#142660] text-[#C2C9EC] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contextual Controls Body */}
          <div className="flex-1 overflow-y-auto p-3.5">
            {saveStatus === 'CONFLICT' && (
              <div
                data-testid="onsite-conflict-banner"
                className="mb-3 rounded-xl border border-[#FF9CAA]/40 bg-[#FF9CAA]/12 p-3 text-xs text-[#FF9CAA] space-y-2"
              >
                <p className="font-bold">{tUi('editor.conflictBanner')}</p>
                <button
                  type="button"
                  onClick={() => void loadEditorState()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#FF9CAA]/20 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{uiIsEn ? 'Reload Latest Draft' : 'تحميل أحدث مسودة'}</span>
                </button>
              </div>
            )}

            {saveStatus === 'ERROR' && saveErrorMessage && (
              <div
                data-testid="onsite-error-banner"
                className="mb-3 rounded-xl border border-[#FF9CAA]/40 bg-[#FF9CAA]/12 p-3 text-xs text-[#FF9CAA]"
              >
                <p className="font-bold">{saveErrorMessage}</p>
              </div>
            )}

            {pendingSharedLinkWarnings.length > 0 && (
              <div
                data-testid="onsite-shared-link-banner"
                className="mb-3 rounded-xl border border-[#F5B94A]/45 bg-[#F5B94A]/14 p-3 text-[11px] text-[#FDE68A] space-y-1.5"
              >
                <p className="font-extrabold flex items-center gap-1.5 text-[#F5B94A]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {uiIsEn
                      ? `Pending shared link updates (${contentLocale.toUpperCase()}) before publish:`
                      : `تنبيه نطاق التغييرات المشتركة قبل النشر (${contentLocale.toUpperCase()}):`}
                  </span>
                </p>
                <ul className="list-disc ps-4 space-y-0.5 text-[10px]">
                  {pendingSharedLinkWarnings.map((w) => (
                    <li key={w.linkId}>{uiIsEn ? w.warningEn : w.warningAr}</li>
                  ))}
                </ul>
              </div>
            )}

            {(() => {
              const pub = stateData?.publishedConfig;
              const sharedChromeChanged =
                draftConfig &&
                pub &&
                (JSON.stringify(draftConfig.header ?? {}) !== JSON.stringify(pub.header ?? {}) ||
                  JSON.stringify(draftConfig.typography ?? {}) !==
                    JSON.stringify(pub.typography ?? {}) ||
                  JSON.stringify(draftConfig.theme ?? {}) !== JSON.stringify(pub.theme ?? {}) ||
                  Object.keys(draftConfig.sharedTextOverrides ?? {}).length > 0);
              const tmplChanged =
                Boolean(templateKey && templateKey !== normalizedPageKey) &&
                Object.keys(draftConfig?.templateTextOverrides ?? {}).length > 0;
              const pageChanged = Object.keys(draftConfig?.textOverrides ?? {}).length > 0;
              if (!sharedChromeChanged && !tmplChanged && !pageChanged) return null;
              return (
                <div
                  data-testid="onsite-change-impact-summary"
                  className="mb-3 rounded-xl border border-[#8CA2FF]/35 bg-[#142660]/90 p-2.5 text-[10px] text-[#EDEDFD] space-y-1"
                >
                  <p className="font-extrabold text-[#D8CEFF]">
                    {uiIsEn
                      ? `Change Impact Scope (${contentLocale.toUpperCase()}):`
                      : `نطاق تأثير التعديلات قبل النشر (${contentLocale.toUpperCase()}):`}
                  </p>
                  {sharedChromeChanged && (
                    <p>
                      •{' '}
                      {uiIsEn
                        ? 'Header / Fonts / Shared: affects all public, auth & catalog pages.'
                        : 'الهيدر / الخطوط / المشترك: سيُطبّق على كل صفحات الموقع العام وصفحات الدخول.'}
                    </p>
                  )}
                  {tmplChanged && templateKey && (
                    <p>
                      •{' '}
                      {uiIsEn
                        ? `Template (${templateKey}): affects all shared items.`
                        : `قالب مشترك (${templateKey}): يؤثر على كل الكورسات أو الدروس المشتركة.`}
                    </p>
                  )}
                  {pageChanged && (
                    <p>
                      •{' '}
                      {uiIsEn
                        ? `Page only (${normalizedPageKey}): affects this route alone.`
                        : `هذه الصفحة فقط (${normalizedPageKey}): يؤثر على هذا المسار فقط.`}
                    </p>
                  )}
                </div>
              );
            })()}

            {loading || !draftConfig ? (
              <div className="py-12 text-center space-y-2">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#D8CEFF]" />
                <p className="text-xs text-[#C2C9EC]">
                  {uiIsEn ? 'Loading live site editor state...' : 'جاري تحميل بيانات المحرر الحية...'}
                </p>
              </div>
            ) : (
              <fieldset disabled={loading || publishing} className="min-w-0 w-full border-0 p-0 m-0">
              <BoslaLiveInspectorPanels
                activeArea={activeArea}
                pageKey={normalizedPageKey}
                templateKey={templateKey}
                contentLocale={contentLocale}
                selectedSectionId={selectedSectionId}
                showHiddenInEditor={showHiddenInEditor}
                onToggleShowHiddenInEditor={setShowHiddenInEditor}
                onSelectSection={(secId, targetTab) => {
                  setSelectedSectionId(secId);
                  setSelectedKey(secId);
                  if (targetTab) {
                    setActiveArea(targetTab);
                  } else if (SECTION_TO_TAB[secId]) {
                    setActiveArea(SECTION_TO_TAB[secId]);
                  } else {
                    setActiveArea('section_item');
                  }
                  scrollPreviewToSection(secId);
                }}
                onScrollPreviewToSection={scrollPreviewToSection}
                draftConfig={draftConfig}
                updateDraft={updateDraft}
                stateData={stateData}
                trainersList={trainersList}
                cmsPartners={cmsPartners}
                cmsTestimonials={cmsTestimonials}
                cmsFaqs={cmsFaqs}
                onReloadAdminSources={loadAdminSources}
                onRollbackRevision={handleRollbackRevision}
                rollingBackId={rollingBackId}
                onSetI18nOverride={handleSetI18nOverride}
                onClearI18nOverride={handleClearI18nOverride}
                onRequestCopyFromOtherLocale={() => setCopyConfirmOpen(true)}
                copyingLocale={copyingLocale}
                pushToast={pushToast}
              />
              </fieldset>
            )}
          </div>
        </aside>
      )}

      {/* Unsaved Guard on Switching Editing Content Locale */}
      {localeSwitchConfirm && (
        <div
          data-bosla-editor-chrome="true"
          data-testid="onsite-locale-switch-modal"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#04081E]/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D8CEFF]/30 bg-[#0C1444] p-5 text-[#EDEDFD] shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[#F5B94A] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-white">
                  {uiIsEn
                    ? `Unsaved ${contentLocale.toUpperCase()} Changes`
                    : `تعديلات غير محفوظة في اللغة (${contentLocale.toUpperCase()})`}
                </h3>
                <p className="text-xs leading-relaxed text-[#C2C9EC]">
                  {uiIsEn
                    ? `Save your ${contentLocale.toUpperCase()} draft before switching editor content to ${localeSwitchConfirm.toUpperCase()}?`
                    : `هل ترغب في حفظ مسودة اللغة (${contentLocale.toUpperCase()}) قبل الانتقال لتحرير اللغة (${localeSwitchConfirm.toUpperCase()})؟`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid="onsite-locale-switch-cancel"
                onClick={() => {
                  setLocaleSwitchConfirm(null);
                  if (draftRef.current && saveStatus === 'DIRTY') scheduleAutoSave(draftRef.current);
                }}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
              >
                {uiIsEn ? 'Continue Editing' : 'إلغاء'}
              </button>
              <button
                type="button"
                data-testid="onsite-locale-switch-discard"
                onClick={() => {
                  const target = localeSwitchConfirm;
                  setLocaleSwitchConfirm(null);
                  switchContentLocaleImmediate(target);
                }}
                className="rounded-xl border border-[#FF9CAA]/35 bg-[#FF9CAA]/15 px-3.5 py-2 text-xs font-bold text-[#FF9CAA] cursor-pointer"
              >
                {uiIsEn ? 'Discard & Switch' : 'تجاهل والانتقال'}
              </button>
              <button
                type="button"
                data-testid="onsite-locale-switch-save"
                onClick={async () => {
                  const target = localeSwitchConfirm;
                  const saved = await persistDraftNow(draftRef.current, 'حفظ المسودة قبل تبديل لغة التحرير');
                  if (!saved) return;
                  setLocaleSwitchConfirm(null);
                  switchContentLocaleImmediate(target);
                }}
                className="rounded-xl bg-[#5E22DC] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#3002A5] cursor-pointer"
              >
                {uiIsEn ? 'Save Draft & Switch' : 'حفظ المسودة والانتقال'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Opt-in Confirmation Modal for Copy From Other Language */}
      {copyConfirmOpen && (
        <div
          data-bosla-editor-chrome="true"
          data-testid="onsite-copy-locale-modal"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#04081E]/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D8CEFF]/30 bg-[#0C1444] p-5 text-[#EDEDFD] shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <Copy className="h-5 w-5 text-[#D8CEFF] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-white">
                  {uiIsEn
                    ? `Copy from ${contentLocale === 'en' ? 'Arabic (AR)' : 'English (EN)'}?`
                    : `نسخ التخطيط من ${contentLocale === 'en' ? 'العربية (AR)' : 'الإنجليزية (EN)'}؟`}
                </h3>
                <p className="text-xs leading-relaxed text-[#C2C9EC]">
                  {uiIsEn
                    ? `This overwrites ONLY the ${contentLocale.toUpperCase()} draft sections and styling with the published/draft structure from ${contentLocale === 'en' ? 'AR' : 'EN'}. It will not publish automatically.`
                    : `سيتم استبدال مسودة (${contentLocale.toUpperCase()}) الحالية بنسخة من تخطيط (${contentLocale === 'en' ? 'AR' : 'EN'}) كمسودة قابلة للتعديل دون نشر تلقائي.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid="onsite-copy-locale-cancel"
                onClick={() => setCopyConfirmOpen(false)}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
              >
                {uiIsEn ? 'Cancel' : 'إلغاء'}
              </button>
              <button
                type="button"
                data-testid="onsite-copy-locale-confirm"
                disabled={copyingLocale}
                onClick={() => void handleCopyFromOtherLocale()}
                className="rounded-xl bg-[#5E22DC] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#3002A5] disabled:opacity-50 cursor-pointer"
              >
                {copyingLocale
                  ? uiIsEn
                    ? 'Copying...'
                    : 'جاري النسخ...'
                  : uiIsEn
                    ? 'Confirm Copy to Draft'
                    : 'تأكيد النسخ للمسودة'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shared Link Multi-Page Blast-Radius Pre-Publish Confirmation Modal */}
      {sharedPublishConfirmOpen && (
        <div
          data-bosla-editor-chrome="true"
          data-testid="onsite-shared-publish-confirm-modal"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#04081E]/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#F5B94A]/40 bg-[#0C1444] p-5 text-[#EDEDFD] shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[#F5B94A] shrink-0 mt-0.5" />
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-white">
                  {uiIsEn
                    ? `Publish Shared Link Changes (${contentLocale.toUpperCase()})?`
                    : `تأكيد نشر روابط مشتركة في النسخة (${contentLocale.toUpperCase()})`}
                </h3>
                <p className="text-xs leading-relaxed text-[#C2C9EC]">
                  {uiIsEn
                    ? 'The following shared links appear across multiple pages in this language after publishing:'
                    : 'الروابط التالية مشتركة بين عدة صفحات — نوضح لك نطاق تأثيرها قبل النشر:'}
                </p>
                <ul className="space-y-1.5 rounded-xl border border-white/15 bg-[#080F3A] p-2.5 text-[11px]">
                  {pendingSharedLinkWarnings.map((w) => (
                    <li key={w.linkId} className="space-y-0.5">
                      <p className="font-bold text-[#FDE68A]">
                        {uiIsEn ? w.warningEn : w.warningAr}
                      </p>
                      <p dir="ltr" className="text-[10px] font-mono text-[#9CA7D6] truncate">
                        {w.fromHref || '(none)'} → {w.toHref || '(none)'}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid="onsite-shared-publish-cancel-btn"
                onClick={() => setSharedPublishConfirmOpen(false)}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
              >
                {uiIsEn ? 'Review First' : 'مراجعة قبل النشر'}
              </button>
              <button
                type="button"
                data-testid="onsite-shared-publish-confirm-btn"
                disabled={publishing}
                onClick={() => {
                  setSharedPublishConfirmOpen(false);
                  void handlePublishAll();
                }}
                className="rounded-xl bg-[#5E22DC] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#3002A5] disabled:opacity-50 cursor-pointer"
              >
                {uiIsEn
                  ? `Publish to All ${contentLocale.toUpperCase()} Pages`
                  : `تأكيد النشر لكل الصفحات (${contentLocale.toUpperCase()})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal on Unsaved Changes */}
      {exitConfirmOpen && (
        <div
          data-bosla-editor-chrome="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#04081E]/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D8CEFF]/30 bg-[#0C1444] p-5 text-[#EDEDFD] shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-[#F5B94A] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-white">
                  {uiIsEn ? 'Unsaved Local Changes' : 'تغييرات محلية غير محفوظة'}
                </h3>
                <p className="text-xs leading-relaxed text-[#C2C9EC]">
                  {uiIsEn
                    ? 'You have recent local edits not yet saved to the server draft. Save before closing?'
                    : 'لديك تعديلات حديثة لم تُحفظ كمسودة على الخادم بعد. هل ترغب في حفظها كمسودة قبل الخروج؟'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setExitConfirmOpen(false);
                  if (draftRef.current && saveStatus === 'DIRTY') scheduleAutoSave(draftRef.current);
                }}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
              >
                {uiIsEn ? 'Continue Editing' : 'متابعة التحرير'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitConfirmOpen(false);
                  resetPreviewAppearance();
                  onClose();
                }}
                className="rounded-xl border border-[#FF9CAA]/35 bg-[#FF9CAA]/15 px-3.5 py-2 text-xs font-bold text-[#FF9CAA] cursor-pointer"
              >
                {uiIsEn ? 'Discard & Exit' : 'تجاهل والخروج'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const saved = await persistDraftNow(draftRef.current);
                  if (!saved) return;
                  setExitConfirmOpen(false);
                  resetPreviewAppearance();
                  onClose();
                }}
                className="rounded-xl bg-[#5E22DC] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#3002A5] cursor-pointer"
              >
                {uiIsEn ? 'Save Draft & Exit' : 'حفظ المسودة والخروج'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
