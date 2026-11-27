'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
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
import { apiFetch, formatNumber } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import {
  BoslaLiveInspectorPanels,
  type InspectorAreaKey,
} from './BoslaLiveInspectorPanels';

type EditorMode = 'EDIT' | 'PREVIEW';
type PreviewViewport = 'DESKTOP' | 'TABLET' | 'MOBILE';
type SaveStatus = 'IDLE' | 'DIRTY' | 'SAVING' | 'SAVED' | 'CONFLICT' | 'ERROR';

const SECTION_TO_TAB: Record<string, InspectorAreaKey> = {
  hero: 'hero',
  header: 'header',
  courses: 'courses',
  pricing: 'pricing',
  trainers: 'trainers',
  testimonials: 'testimonials',
  partners: 'partners',
  faqs: 'faqs',
  faq: 'faqs',
  contact: 'contact',
  footer: 'footer',
};

const QUICK_TABS: Array<{ id: InspectorAreaKey; label: string }> = [
  { id: 'hero', label: 'Hero' },
  { id: 'appearance', label: 'الخطوط والألوان' },
  { id: 'sections', label: 'الأقسام' },
  { id: 'header', label: 'الهيدر' },
  { id: 'courses', label: 'الكورسات' },
  { id: 'trainers', label: 'المدربون' },
  { id: 'pricing', label: 'الباقات' },
  { id: 'partners', label: 'الشركاء' },
  { id: 'testimonials', label: 'الآراء' },
  { id: 'faqs', label: 'الأسئلة' },
  { id: 'contact', label: 'التواصل' },
  { id: 'footer', label: 'الفوتر' },
  { id: 'page', label: 'الصفحة الحالية' },
  { id: 'history', label: 'الإصدارات' },
];

const EDITABLE_ROUTES = [
  { label: 'الرئيسية /', href: '/?liveEdit=1', key: 'home' },
  { label: 'الكورسات /courses', href: '/courses?liveEdit=1', key: 'courses' },
  { label: 'الباقات /pricing', href: '/pricing?liveEdit=1', key: 'pricing' },
  { label: 'الشراكة /partner-apply', href: '/partner-apply?liveEdit=1', key: 'partner-apply' },
  { label: 'التواصل /contact', href: '/contact?liveEdit=1', key: 'contact' },
  { label: 'عن بوصلة /about', href: '/about?liveEdit=1', key: 'about' },
];

export function BoslaOnSiteVisualEditor({
  pageKey = 'home',
  externalSelectedSection,
  onSelectSectionExternal,
  onEditModeActiveChange,
  onClose,
}: {
  pageKey?: string;
  externalSelectedSection?: string | null;
  onSelectSectionExternal?: (sectionKey: string) => void;
  onEditModeActiveChange?: (isEditing: boolean) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const { pushToast } = useAuth();
  const {
    setPreviewAppearance,
    setPreviewLiveConfig,
    resetPreviewAppearance,
  } = useBoslaLiveTheme();

  const [mode, setMode] = useState<EditorMode>('EDIT');
  const [viewport, setViewport] = useState<PreviewViewport>('DESKTOP');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeArea, setActiveArea] = useState<InspectorAreaKey>(
    pageKey === 'home' ? 'hero' : 'page',
  );

  const [loading, setLoading] = useState(true);
  const [stateData, setStateData] = useState<any>(null);
  const [draftConfig, setDraftConfig] = useState<any>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('IDLE');
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);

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
    pageKey === 'home' ? 'hero' : 'page',
  );

  const autoSaveTimerRef = useRef<number | null>(null);
  const draftRef = useRef<any>(null);
  const baseVersionRef = useRef<number>(1);
  const lastSavedJsonRef = useRef<string>('');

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
    setLoading(true);
    try {
      const res = await apiFetch<any>('/admin/live-editor/state?pageKey=home');
      const cfg = res?.draftConfig ?? res?.publishedConfig ?? {};
      const ver =
        res?.draft?.versionNumber ??
        res?.currentDraftVersion ??
        res?.publishedVersion ??
        1;
      setStateData(res);
      setDraftConfig(structuredClone(cfg));
      draftRef.current = structuredClone(cfg);
      lastSavedJsonRef.current = JSON.stringify(cfg);
      baseVersionRef.current = ver;
      setSaveStatus(res?.hasUnpublishedChanges ? 'SAVED' : 'IDLE');
      setUndoStack([]);
      setRedoStack([]);
      setPreviewLiveConfig(cfg);
      setPreviewAppearance(cfg?.typography, cfg?.theme);
      await loadAdminSources();
    } catch (err: any) {
      pushToast(err?.message || 'تعذر فتح المحرر المباشر للموقع', 'error');
    } finally {
      setLoading(false);
    }
  }, [loadAdminSources, pushToast, setPreviewAppearance, setPreviewLiveConfig]);

  useEffect(() => {
    void loadEditorState();
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      resetPreviewAppearance();
    };
  }, [loadEditorState, resetPreviewAppearance]);

  // Communicate active Edit Mode state cleanly so GSAP + Lenis pause in Edit Mode & run smoothly in Preview Mode
  useEffect(() => {
    const isEditing = mode === 'EDIT';
    onEditModeActiveChange?.(isEditing);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.boslaEditing = isEditing ? 'edit' : 'preview';
    }
    return () => {
      if (typeof document !== 'undefined') {
        delete document.documentElement.dataset.boslaEditing;
      }
    };
  }, [mode, onEditModeActiveChange]);

  // Respond to external click selection passed down from section elements
  useEffect(() => {
    if (!externalSelectedSection || mode !== 'EDIT') return;
    const mapped = SECTION_TO_TAB[externalSelectedSection] ?? 'hero';
    setSelectedKey(externalSelectedSection);
    setActiveArea(mapped);
    setSidebarOpen(true);
  }, [externalSelectedSection, mode]);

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
    saveStatus === 'DIRTY' || saveStatus === 'SAVING' || saveStatus === 'ERROR';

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

  const persistDraftNow = useCallback(
    async (configToSave: any, summary = 'تحديث تلقائي من المحرر المباشر') => {
      if (!configToSave) return null;
      setSaveStatus('SAVING');
      try {
        const res = await apiFetch<any>('/admin/live-editor/draft', {
          method: 'PUT',
          body: JSON.stringify({
            pageKey: 'home',
            baseVersion: baseVersionRef.current,
            summaryAr: summary,
            config: configToSave,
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
        setSaveStatus('SAVED');
        return res;
      } catch (err: any) {
        if (err?.status === 409) {
          setSaveStatus('CONFLICT');
        } else {
          setSaveStatus('ERROR');
        }
        return null;
      }
    },
    [],
  );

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
      scheduleAutoSave(cloned);
    },
    [scheduleAutoSave, setPreviewAppearance, setPreviewLiveConfig],
  );

  const updateDraft = useCallback(
    (updater: (prev: any) => any) => {
      if (!draftRef.current) return;
      const next = updater(structuredClone(draftRef.current));
      applyNewDraftConfig(next, true);
    },
    [applyNewDraftConfig],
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

  // Edit Mode Hover Highlight & Link Click Guard
  useEffect(() => {
    if (mode !== 'EDIT') {
      setHoveredBox(null);
      return;
    }

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-bosla-editor-chrome="true"]')) {
        setHoveredBox(null);
        return;
      }
      const secEl = target.closest('[data-bosla-section]') as HTMLElement | null;
      if (!secEl) {
        setHoveredBox(null);
        return;
      }
      const rect = secEl.getBoundingClientRect();
      setHoveredBox({
        rect: {
          top: Math.max(58, rect.top),
          left: rect.left,
          width: rect.width,
          height: Math.min(rect.height, window.innerHeight - 64),
        },
        label: secEl.dataset.boslaSectionLabel || secEl.dataset.boslaSection || 'قسم',
        key: secEl.dataset.boslaSection || 'hero',
      });
    };

    const handleClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-bosla-editor-chrome="true"]')) {
        return;
      }
      const clickable = target.closest('a[href], button');
      const secEl = target.closest('[data-bosla-section]') as HTMLElement | null;
      if (clickable || secEl) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (secEl) {
        const key = secEl.dataset.boslaSection || 'hero';
        setSelectedKey(key);
        setActiveArea(SECTION_TO_TAB[key] ?? 'hero');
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
  }, [mode, onSelectSectionExternal]);

  const handlePublishAll = async () => {
    if (publishing || !draftRef.current) return;
    setPublishing(true);
    try {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      const saved = await persistDraftNow(draftRef.current, 'حفظ المسودة قبل النشر الفوري');
      const verToPublish =
        saved?.draft?.versionNumber ?? saved?.currentDraftVersion ?? baseVersionRef.current;

      const pubRes = await apiFetch<any>('/admin/live-editor/publish', {
        method: 'POST',
        body: JSON.stringify({
          pageKey: 'home',
          baseVersion: verToPublish,
          summaryAr: 'نشر تعديلات المحرر البصري المباشر على الموقع العام',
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
      await loadEditorState();
      router.refresh();
      pushToast('تم نشر تعديلات الموقع مباشرة للزوار بنجاح!', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر نشر التعديلات، تحقق من الصلاحيات أو حدّث الصفحة', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleRollbackRevision = async (revisionId: string) => {
    if (rollingBackId) return;
    setRollingBackId(revisionId);
    try {
      await apiFetch<any>(`/admin/live-editor/rollback/${revisionId}?pageKey=home`, {
        method: 'POST',
      });
      await fetch('/api/revalidate', { method: 'POST', credentials: 'include' }).catch(() => {});
      await loadEditorState();
      router.refresh();
      pushToast('تمت استعادة الإصدار السابق ونشره للزوار فوراً', 'success');
    } catch (err: any) {
      pushToast(err?.message || 'تعذر استرجاع الإصدار', 'error');
    } finally {
      setRollingBackId(null);
    }
  };

  const requestClose = () => {
    if (hasUnsavedLocal) {
      setExitConfirmOpen(true);
      return;
    }
    resetPreviewAppearance();
    onClose();
  };

  const statusPill = useMemo(() => {
    if (saveStatus === 'SAVING') {
      return { text: 'جارٍ الحفظ...', tone: 'bg-[#F5B94A]/20 text-[#F5B94A]' };
    }
    if (saveStatus === 'CONFLICT') {
      return { text: 'تعارض إصدار — يرجى التحديث', tone: 'bg-[#FF9CAA]/20 text-[#FF9CAA]' };
    }
    if (saveStatus === 'ERROR') {
      return { text: 'تعذر الحفظ التلقائي', tone: 'bg-[#FF9CAA]/20 text-[#FF9CAA]' };
    }
    if (saveStatus === 'SAVED' || stateData?.hasUnpublishedChanges) {
      return { text: 'مسودة محفوظة (غير منشورة)', tone: 'bg-[#77E2B5]/18 text-[#77E2B5]' };
    }
    if (saveStatus === 'DIRTY') {
      return { text: 'تغييرات معلّقة...', tone: 'bg-[#D8CEFF]/18 text-[#D8CEFF]' };
    }
    return {
      text: `منشور v${formatNumber(stateData?.publishedVersion ?? 1)}`,
      tone: 'bg-white/10 text-[#C2C9EC]',
    };
  }, [saveStatus, stateData?.hasUnpublishedChanges, stateData?.publishedVersion]);

  return (
    <>
      {/* Live Section Hover Highlight Overlay (Edit Mode only) */}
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

      {/* Top Sticky Contextual Live Editor Bar */}
      <div
        data-testid="onsite-live-editor-toolbar"
        data-bosla-editor-chrome="true"
        className="bosla-admin-scope fixed inset-x-0 top-0 z-[95] flex flex-wrap items-center justify-between gap-2 border-b border-[#D8CEFF]/25 bg-[#070D2B]/96 px-3 sm:px-5 py-2 text-[#EDEDFD] backdrop-blur-xl shadow-[0_12px_32px_rgba(4,8,28,0.75)]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#5E22DC] px-2.5 py-1 text-xs font-extrabold text-white">
            <Sparkles className="h-3.5 w-3.5" />
            المحرر المباشر
          </span>

          <select
            aria-label="التنقل السريع بين صفحات التحرير"
            value={pageKey}
            onChange={(e) => {
              const target = EDITABLE_ROUTES.find((r) => r.key === e.target.value);
              if (target) {
                router.push(target.href);
              }
            }}
            className="h-8 rounded-lg border border-white/15 bg-[#0C1444] px-2 text-xs font-bold text-white"
          >
            {EDITABLE_ROUTES.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>

          <span
            data-testid="onsite-save-status"
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${statusPill.tone}`}
          >
            {statusPill.text}
          </span>
        </div>

        {/* Center Mode & Viewport Controls */}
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
              تعديل
            </button>
            <button
              type="button"
              data-testid="onsite-mode-preview"
              onClick={() => {
                setMode('PREVIEW');
                setSidebarOpen(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold cursor-pointer ${
                mode === 'PREVIEW' ? 'bg-[#5E22DC] text-white' : 'text-[#C2C9EC] hover:text-white'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              معاينة
            </button>
          </div>

          <div className="hidden md:inline-flex rounded-lg border border-white/15 bg-[#0C1444] p-0.5">
            {[
              { id: 'DESKTOP' as PreviewViewport, Icon: Monitor, title: 'ديسكتوب' },
              { id: 'TABLET' as PreviewViewport, Icon: Tablet, title: 'تابلت 768px' },
              { id: 'MOBILE' as PreviewViewport, Icon: Smartphone, title: 'موبايل 390px' },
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
            title="تراجع (Ctrl+Z)"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="rounded-lg border border-white/15 bg-[#0C1444] p-1.5 text-[#C2C9EC] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="إعادة (Ctrl+Y)"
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
              onClick={() => void loadEditorState()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#FF9CAA]/20 px-2.5 py-1.5 text-xs font-bold text-[#FF9CAA] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              تحديث النسخة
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
            <span>حفظ مسودة</span>
          </button>

          <button
            type="button"
            data-testid="onsite-publish-btn"
            disabled={loading || publishing}
            onClick={() => void handlePublishAll()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#5E22DC] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#3002A5] disabled:opacity-45 cursor-pointer shadow-sm"
          >
            {publishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>نشر</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-[#0C1444] px-2.5 py-1.5 text-xs font-bold text-[#D8CEFF] cursor-pointer"
          >
            {sidebarOpen ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
            <span>{sidebarOpen ? 'طي اللوحة' : 'الأدوات'}</span>
          </button>

          <button
            type="button"
            data-testid="onsite-exit-btn"
            onClick={requestClose}
            aria-label="خروج من المحرر"
            className="inline-flex items-center gap-1 rounded-lg border border-[#FF9CAA]/35 bg-[#FF9CAA]/12 px-2.5 py-1.5 text-xs font-bold text-[#FF9CAA] hover:bg-[#FF9CAA]/25 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">خروج</span>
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
                العنصر المحدد: {QUICK_TABS.find((t) => t.id === activeArea)?.label} (
                <bdi dir="ltr">{selectedKey}</bdi>)
              </span>
              <span className="text-[10px] text-[#9CA7D6]">انقر على أي قسم للتحديد</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {QUICK_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`onsite-tab-${t.id}`}
                  onClick={() => setActiveArea(t.id)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    activeArea === t.id
                      ? 'bg-[#5E22DC] text-white'
                      : 'bg-[#142660] text-[#C2C9EC] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contextual Controls Body */}
          <div className="flex-1 overflow-y-auto p-3.5">
            {loading || !draftConfig ? (
              <div className="py-12 text-center space-y-2">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#D8CEFF]" />
                <p className="text-xs text-[#C2C9EC]">جاري تحميل بيانات المحرر الحية...</p>
              </div>
            ) : (
              <BoslaLiveInspectorPanels
                activeArea={activeArea}
                pageKey={pageKey}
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
                pushToast={pushToast}
              />
            )}
          </div>
        </aside>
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
                <h3 className="text-sm font-extrabold text-white">تغييرات محلية غير محفوظة</h3>
                <p className="text-xs leading-relaxed text-[#C2C9EC]">
                  لديك تعديلات حديثة لم تُحفظ كمسودة على الخادم بعد. هل ترغب في حفظها كمسودة قبل الخروج؟
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setExitConfirmOpen(false)}
                className="rounded-xl border border-white/20 px-3.5 py-2 text-xs font-bold text-[#C2C9EC] hover:text-white cursor-pointer"
              >
                متابعة التحرير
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
                تجاهل والخروج
              </button>
              <button
                type="button"
                onClick={async () => {
                  await persistDraftNow(draftRef.current);
                  setExitConfirmOpen(false);
                  resetPreviewAppearance();
                  onClose();
                }}
                className="rounded-xl bg-[#5E22DC] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#3002A5] cursor-pointer"
              >
                حفظ المسودة والخروج
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
