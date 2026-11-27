'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  type BoslaLiveThemeConfig,
  type BoslaTypographyConfig,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from '@bosla/shared';
import {
  BOSLA_FONT_VAR_CLASS_MAP,
  buildPublicThemeCssText,
} from '@/lib/bosla-fonts';

interface BoslaLiveThemeContextValue {
  typography: BoslaTypographyConfig;
  theme: BoslaLiveThemeConfig;
  liveConfig: any;
  setPreviewAppearance: (
    nextTypography?: Partial<BoslaTypographyConfig> | null,
    nextTheme?: Partial<BoslaLiveThemeConfig> | null,
  ) => void;
  setPreviewLiveConfig: (nextConfig: any | null) => void;
  resetPreviewAppearance: () => void;
}

const BoslaLiveThemeContext = createContext<BoslaLiveThemeContextValue>({
  typography: resolveBoslaTypographyConfig(undefined),
  theme: resolveBoslaThemeConfig(undefined),
  liveConfig: null,
  setPreviewAppearance: () => {},
  setPreviewLiveConfig: () => {},
  resetPreviewAppearance: () => {},
});

export function BoslaLiveThemeProvider({
  initialLiveLayout,
  children,
}: {
  initialLiveLayout?: any;
  children: React.ReactNode;
}) {
  const publishedConfig =
    initialLiveLayout?.layout ?? initialLiveLayout?.config ?? null;

  const [publishedTypography, setPublishedTypography] = useState<BoslaTypographyConfig>(
    () => resolveBoslaTypographyConfig(publishedConfig?.typography),
  );
  const [publishedTheme, setPublishedTheme] = useState<BoslaLiveThemeConfig>(() =>
    resolveBoslaThemeConfig(publishedConfig?.theme),
  );
  const [publishedLiveConfig, setPublishedLiveConfig] = useState<any>(publishedConfig);

  const [previewTypography, setPreviewTypography] =
    useState<BoslaTypographyConfig | null>(null);
  const [previewTheme, setPreviewTheme] =
    useState<BoslaLiveThemeConfig | null>(null);
  const [previewLiveConfig, setPreviewLiveConfig] = useState<any | null>(null);

  useEffect(() => {
    if (publishedConfig) {
      setPublishedLiveConfig(publishedConfig);
      setPublishedTypography(resolveBoslaTypographyConfig(publishedConfig?.typography));
      setPublishedTheme(resolveBoslaThemeConfig(publishedConfig?.theme));
    }
  }, [publishedConfig]);

  const activeTypography = previewTypography ?? publishedTypography;
  const activeTheme = previewTheme ?? publishedTheme;
  const activeLiveConfig = previewLiveConfig ?? publishedLiveConfig;

  const setPreviewAppearance = useCallback(
    (
      nextTypography?: Partial<BoslaTypographyConfig> | null,
      nextTheme?: Partial<BoslaLiveThemeConfig> | null,
    ) => {
      if (nextTypography) {
        setPreviewTypography((prev) =>
          resolveBoslaTypographyConfig({ ...(prev ?? publishedTypography), ...nextTypography }),
        );
      }
      if (nextTheme) {
        setPreviewTheme((prev) =>
          resolveBoslaThemeConfig({ ...(prev ?? publishedTheme), ...nextTheme }),
        );
      }
    },
    [publishedTheme, publishedTypography],
  );

  const resetPreviewAppearance = useCallback(() => {
    setPreviewTypography(null);
    setPreviewTheme(null);
    setPreviewLiveConfig(null);
  }, []);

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
      liveConfig: activeLiveConfig,
      setPreviewAppearance,
      setPreviewLiveConfig,
      resetPreviewAppearance,
    }),
    [
      activeLiveConfig,
      activeTheme,
      activeTypography,
      resetPreviewAppearance,
      setPreviewAppearance,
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
