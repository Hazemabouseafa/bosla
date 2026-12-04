'use client';

import { useMemo } from 'react';
import {
  DEFAULT_MUSE_ASSISTANT_SETTINGS,
  DEFAULT_MUSE_ASSISTANT_URL,
  type MuseAssistantDisplayMode,
  validateMuseAssistantUrl,
} from '@bosla/shared';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';

export interface ResolvedMuseAssistantState {
  enabled: boolean;
  buttonLabel: string;
  pageTitle: string;
  museUrl: string;
  displayMode: MuseAssistantDisplayMode;
  locale: 'ar' | 'en';
}

export function useMuseAssistant(): ResolvedMuseAssistantState {
  const { locale: uiLocale, t } = useI18n();
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();
  const activeLocale: 'ar' | 'en' = (editorContentLocale ?? uiLocale) === 'en' ? 'en' : 'ar';

  return useMemo(() => {
    const fallback =
      activeLocale === 'en'
        ? DEFAULT_MUSE_ASSISTANT_SETTINGS.en
        : DEFAULT_MUSE_ASSISTANT_SETTINGS.ar;
    const raw = liveConfig?.assistant;
    const enabled = raw ? raw.enabled !== false : fallback.enabled;

    const rawLabel =
      activeLocale === 'en'
        ? raw?.buttonLabelEn || raw?.buttonLabelAr || ''
        : raw?.buttonLabelAr || '';
    const buttonLabel = rawLabel.trim() || t('nav.askSara', undefined, fallback.buttonLabel);

    const rawTitle =
      activeLocale === 'en'
        ? raw?.pageTitleEn || raw?.pageTitleAr || ''
        : raw?.pageTitleAr || '';
    const pageTitle = rawTitle.trim() || fallback.pageTitle;

    const urlCheck = validateMuseAssistantUrl(typeof raw?.museUrl === 'string' ? raw.museUrl : '');
    const museUrl =
      urlCheck.valid && urlCheck.normalizedUrl ? urlCheck.normalizedUrl : DEFAULT_MUSE_ASSISTANT_URL;

    const displayMode: MuseAssistantDisplayMode =
      raw?.displayMode === 'EMBED' || raw?.displayMode === 'NEW_TAB'
        ? raw.displayMode
        : fallback.displayMode;

    return {
      enabled,
      buttonLabel,
      pageTitle,
      museUrl,
      displayMode,
      locale: activeLocale,
    };
  }, [activeLocale, liveConfig?.assistant, t]);
}
