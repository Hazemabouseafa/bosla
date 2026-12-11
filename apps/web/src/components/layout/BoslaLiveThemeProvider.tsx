'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import {
  BOSLA_THEME_PRESET_IDS,
  type BoslaThemePresetId,
  type BoslaLiveThemeConfig,
  type BoslaLocale,
  type BoslaTypographyConfig,
  normalizeLiveEditorPageKey,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';
import { API_BASE_URL } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import {
  BOSLA_FONT_VAR_CLASS_MAP,
  buildPublicThemeCssText,
} from '@/lib/bosla-fonts';

interface BoslaLiveThemeContextValue {
  typography: BoslaTypographyConfig;
  theme: BoslaLiveThemeConfig;
  visitorTheme: BoslaThemePresetId | null;
  setVisitorTheme: (value: BoslaThemePresetId | null) => void;
  liveConfig: any;
  sectionDataCounts: Record<string, number>;
  liveLayoutMeta: any;
  showHiddenInEditor: boolean;
  editorContentLocale: BoslaLocale | null;
  editorGuestPreview: boolean;
  setPreviewAppearance: (
    nextTypography?: Partial<BoslaTypographyConfig> | null,
    nextTheme?: Partial<BoslaLiveThemeConfig> | null,
  ) => void;
  setPreviewLiveConfig: (nextConfig: any | null) => void;
  setShowHiddenInEditor: (show: boolean) => void;
  setEditorContentLocale: (locale: BoslaLocale | null) => void;
  setEditorGuestPreview: (guest: boolean) => void;
  resetPreviewAppearance: () => void;
  reloadPublicLiveLayout: (overridePageKey?: string, overrideLocale?: BoslaLocale) => Promise<void>;
}

const BoslaLiveThemeContext = createContext<BoslaLiveThemeContextValue>({
  typography: resolveBoslaTypographyConfig(undefined),
  theme: resolveBoslaThemeConfig(undefined),
  visitorTheme: null,
  setVisitorTheme: () => {},
  liveConfig: null,
  sectionDataCounts: {},
  liveLayoutMeta: null,
  showHiddenInEditor: false,
  editorContentLocale: null,
  editorGuestPreview: false,
  setPreviewAppearance: () => {},
  setPreviewLiveConfig: () => {},
  setShowHiddenInEditor: () => {},
  setEditorContentLocale: () => {},
  setEditorGuestPreview: () => {},
  resetPreviewAppearance: () => {},
  reloadPublicLiveLayout: async () => {},
});

export function BoslaLiveThemeProvider({
  initialLiveLayout,
  children,
}: {
  initialLiveLayout?: any;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const {
    locale: uiLocale,
    setLivePublishedOverrides,
    setLiveDraftOverrides,
    setPreviewContentLocale,
    resetTrackedPageKeys,
  } = useI18n();
  const initialConfig =
    initialLiveLayout?.layout ?? initialLiveLayout?.config ?? null;

  const [publishedTypography, setPublishedTypography] = useState<BoslaTypographyConfig>(
    () => resolveBoslaTypographyConfig(initialConfig?.typography),
  );
  const [publishedTheme, setPublishedTheme] = useState<BoslaLiveThemeConfig>(() =>
    resolveBoslaThemeConfig(initialConfig?.theme),
  );
  const [visitorTheme, setVisitorThemeState] = useState<BoslaThemePresetId | null>(null);
  useEffect(() => {
    try {
      const stored = localStorage.getItem('bosla_public_theme');
      const preset = BOSLA_THEME_PRESET_IDS.find((id) => id === stored);
      if (preset) setVisitorThemeState(preset);
    } catch { /* Browser storage is optional. */ }
  }, []);
  const setVisitorTheme = useCallback((value: BoslaThemePresetId | null) => {
    setVisitorThemeState(value);
    try {
      if (value) localStorage.setItem('bosla_public_theme', value);
      else localStorage.removeItem('bosla_public_theme');
    } catch { /* Honor the choice for this visit. */ }
  }, []);
  const [publishedLiveConfig, setPublishedLiveConfig] = useState<any>(initialConfig);
  const [publishedDataCounts, setPublishedDataCounts] = useState<Record<string, number>>(
    () => initialLiveLayout?.sectionDataCounts ?? {},
  );
  const [liveLayoutMeta, setLiveLayoutMeta] = useState<any>(initialLiveLayout ?? null);

  const [previewTypography, setPreviewTypography] =
    useState<BoslaTypographyConfig | null>(null);
  const [previewTheme, setPreviewTheme] =
    useState<BoslaLiveThemeConfig | null>(null);
  const publishedTypographyRef = React.useRef(publishedTypography);
  publishedTypographyRef.current = publishedTypography;
  const publishedThemeRef = React.useRef(publishedTheme);
  publishedThemeRef.current = publishedTheme;
  const [previewLiveConfig, setPreviewLiveConfig] = useState<any | null>(null);
  const [showHiddenInEditor, setShowHiddenInEditor] = useState(false);
  const [editorContentLocale, setEditorContentLocaleState] = useState<BoslaLocale | null>(null);
  const [editorGuestPreview, setEditorGuestPreview] = useState(false);

  const effectiveLocale = editorContentLocale ?? uiLocale;

  const setEditorContentLocale = useCallback(
    (nextLoc: BoslaLocale | null) => {
      setEditorContentLocaleState(nextLoc);
      setPreviewContentLocale(nextLoc);
    },
    [setPreviewContentLocale],
  );

  useEffect(() => {
    if (initialConfig) {
      setPublishedLiveConfig(initialConfig);
      setPublishedTypography(resolveBoslaTypographyConfig(initialConfig?.typography));
      setPublishedTheme(resolveBoslaThemeConfig(initialConfig?.theme));
      if (initialLiveLayout?.sectionDataCounts) {
        setPublishedDataCounts(initialLiveLayout.sectionDataCounts);
      }
      if (initialLiveLayout?.i18nOverrides && typeof initialLiveLayout.i18nOverrides === 'object') {
        setLivePublishedOverrides(
          initialLiveLayout.locale === 'en' ? 'en' : 'ar',
          initialLiveLayout.i18nOverrides,
        );
      }
    }
  }, [initialConfig, initialLiveLayout, setLivePublishedOverrides]);

  const reloadPublicLiveLayout = useCallback(
    async (overridePageKey?: string, overrideLocale?: BoslaLocale) => {
      const targetPage = overridePageKey || normalizeLiveEditorPageKey(pathname);
      const targetLoc = overrideLocale || effectiveLocale;
      try {
        const res = await fetch(
          `${API_BASE_URL}/catalog/live-layout?pageKey=${encodeURIComponent(
            targetPage,
          )}&locale=${targetLoc}`,
          { cache: 'no-store' },
        );
        if (!res.ok) return;
        const json = await res.json();
        const data = json?.data ?? json;
        const cfg = data?.layout ?? data?.config ?? null;
        if (cfg) {
          setPublishedLiveConfig(cfg);
          setPublishedTypography(resolveBoslaTypographyConfig(cfg.typography));
          setPublishedTheme(resolveBoslaThemeConfig(cfg.theme));
        }
        if (data?.sectionDataCounts) {
          setPublishedDataCounts(data.sectionDataCounts);
        }
        setLiveLayoutMeta(data);
        if (data?.i18nOverrides && typeof data.i18nOverrides === 'object') {
          setLivePublishedOverrides(targetLoc, data.i18nOverrides);
        }
      } catch {
        // Silent network tolerance on auxiliary theme refresh
      }
    },
    [effectiveLocale, pathname, setLivePublishedOverrides],
  );

  // Sync per-page & per-locale published layout and i18nOverrides across route navigation & language changes
  useEffect(() => {
    resetTrackedPageKeys();
    void reloadPublicLiveLayout(normalizeLiveEditorPageKey(pathname), effectiveLocale);
  }, [effectiveLocale, pathname, reloadPublicLiveLayout, resetTrackedPageKeys]);

  // Also keep preview draft i18nOverrides synced into I18nProvider while Live Editor has draft edits
  useEffect(() => {
    if (!previewLiveConfig || !editorContentLocale) {
      setLiveDraftOverrides('ar', null);
      setLiveDraftOverrides('en', null);
      return;
    }
    const mergedDraftOverrides: Record<string, string> = {
      ...(previewLiveConfig.sharedTextOverrides || {}),
      ...(previewLiveConfig.templateTextOverrides || {}),
      ...(previewLiveConfig.textOverrides || {}),
    };
    setLiveDraftOverrides(editorContentLocale, mergedDraftOverrides);
  }, [editorContentLocale, previewLiveConfig, setLiveDraftOverrides]);

  const activeTypography = previewTypography ?? publishedTypography;
  const activeTheme = useMemo(
    () => previewTheme ?? (visitorTheme ? resolveBoslaThemeConfig({ presetId: visitorTheme }) : publishedTheme),
    [previewTheme, visitorTheme, publishedTheme],
  );
  const activeLiveConfig = previewLiveConfig ?? publishedLiveConfig;

  const setPreviewAppearance = useCallback(
    (
      nextTypography?: Partial<BoslaTypographyConfig> | null,
      nextTheme?: Partial<BoslaLiveThemeConfig> | null,
    ) => {
      if (nextTypography) {
        setPreviewTypography((prev) =>
          resolveBoslaTypographyConfig({ ...(prev ?? publishedTypographyRef.current), ...nextTypography }),
        );
      }
      if (nextTheme) {
        setPreviewTheme((prev) =>
          resolveBoslaThemeConfig({ ...(prev ?? publishedThemeRef.current), ...nextTheme }),
        );
      }
    },
    [],
  );

  const resetPreviewAppearance = useCallback(() => {
    setPreviewTypography(null);
    setPreviewTheme(null);
    setPreviewLiveConfig(null);
    setShowHiddenInEditor(false);
    setEditorGuestPreview(false);
    setEditorContentLocaleState(null);
    setPreviewContentLocale(null);
    setLiveDraftOverrides('ar', null);
    setLiveDraftOverrides('en', null);
  }, [setLiveDraftOverrides, setPreviewContentLocale]);

  // Ensure previewed fonts attach their CSS variable class to <html> cleanly on demand
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const hVar = BOSLA_FONT_VAR_CLASS_MAP[activeTypography.headingFont];
    const bVar = BOSLA_FONT_VAR_CLASS_MAP[activeTypography.bodyFont];
    for (const cls of [hVar, bVar]) {
      if (cls && !html.classList.contains(cls)) {
        html.classList.add(cls);
      }
    }

    let styleEl = document.getElementById('bosla-public-theme-tokens') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'bosla-public-theme-tokens';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildPublicThemeCssText(activeTypography, activeTheme);
  }, [activeTheme, activeTypography]);

  const ctxValue = useMemo(
    () => ({
      typography: activeTypography,
      theme: activeTheme,
      visitorTheme,
      setVisitorTheme,
      liveConfig: activeLiveConfig,
      sectionDataCounts: publishedDataCounts,
      liveLayoutMeta,
      showHiddenInEditor,
      editorContentLocale,
      editorGuestPreview,
      setPreviewAppearance,
      setPreviewLiveConfig,
      setShowHiddenInEditor,
      setEditorContentLocale,
      setEditorGuestPreview,
      resetPreviewAppearance,
      reloadPublicLiveLayout,
    }),
    [
      activeLiveConfig,
      activeTheme,
      activeTypography,
      visitorTheme,
      setVisitorTheme,
      editorContentLocale,
      editorGuestPreview,
      liveLayoutMeta,
      publishedDataCounts,
      reloadPublicLiveLayout,
      resetPreviewAppearance,
      setEditorContentLocale,
      setPreviewAppearance,
      showHiddenInEditor,
    ],
  );

  return (
    <BoslaLiveThemeContext.Provider value={ctxValue}>
      {children}
    </BoslaLiveThemeContext.Provider>
  );
}

export function useBoslaLiveTheme() {
  return useContext(BoslaLiveThemeContext);
}
