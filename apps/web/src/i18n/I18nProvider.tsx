'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  BOSLA_LOCALE_COOKIE,
  extractI18nPlaceholders,
  getBoslaDir,
  normalizeBoslaLocale,
  resolveLocalizedField,
  resolveLocalizedStringList,
  formatLocaleNumber,
  formatLocaleEgp,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleTimeOnly,
  resolveApiErrorText,
  type BoslaLocale,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { commonDictAr, commonDictEn } from './dictionaries/common';
import {
  formatTemplate,
  pickLocalizedRecordField,
  type BoslaDir,
  type DictionaryMap,
  type I18nScope,
} from './types';

type DirtyChecker = () => boolean;

export interface LivePageTextDescriptor {
  key: string;
  baselineText: string;
  activeText: string;
  placeholders: string[];
  isOverridden: boolean;
  usedOnPage: boolean;
}

interface I18nContextValue {
  locale: BoslaLocale;
  dir: BoslaDir;
  isEn: boolean;
  isRtl: boolean;
  loadedScopes: I18nScope[];
  ensureScopes: (scopes: readonly I18nScope[]) => Promise<void>;
  setLocale: (next: BoslaLocale, opts?: { skipDbSync?: boolean; force?: boolean }) => Promise<boolean>;
  registerDirtyChecker: (id: string, checker: DirtyChecker) => () => void;
  t: (
    key: string,
    vars?: Record<string, string | number | null | undefined>,
    fallback?: string,
  ) => string;
  tUi: (
    key: string,
    vars?: Record<string, string | number | null | undefined>,
    fallback?: string,
  ) => string;
  previewContentLocale: BoslaLocale | null;
  setPreviewContentLocale: (next: BoslaLocale | null) => void;
  setLivePublishedOverrides: (loc: BoslaLocale, overrides: Record<string, string> | null) => void;
  setLiveDraftOverrides: (loc: BoslaLocale, overrides: Record<string, string> | null) => void;
  resetTrackedPageKeys: () => void;
  getPageTextDescriptors: (targetLoc: BoslaLocale) => LivePageTextDescriptor[];
  resolveI18nKeyByDisplayText: (rawText: string, targetLoc: BoslaLocale) => LivePageTextDescriptor | null;
  getDictionaryBaseline: (key: string, targetLoc: BoslaLocale) => string;
  pick: (
    record: object | null | undefined,
    baseField: string,
    fallback?: string,
  ) => { text: string; isFallback: boolean };
  pickValue: (arValue: string | null | undefined, enValue: string | null | undefined, fallback?: string) => {
    text: string;
    isFallback: boolean;
  };
  pickList: (arList: unknown, enList: unknown) => { items: string[]; isFallback: boolean };
  formatNumber: (value: number | string | null | undefined) => string;
  formatEgp: (value: number | string | null | undefined, compactZeroToFree?: boolean) => string;
  formatDate: (value: Date | string | null | undefined, options?: Intl.DateTimeFormatOptions) => string;
  formatDateTime: (value: Date | string | null | undefined) => string;
  formatTime: (value: Date | string | null | undefined) => string;
  formatDuration: (minutes: number | null | undefined) => string;
  formatApiError: (code: string | null | undefined, fallbackMessage?: string | null) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

async function loadScopeModule(scope: I18nScope): Promise<{ ar: DictionaryMap; en: DictionaryMap }> {
  switch (scope) {
    case 'common':
      return { ar: commonDictAr, en: commonDictEn };
    case 'public': {
      const m = await import('./dictionaries/public');
      return { ar: m.publicDictAr, en: m.publicDictEn };
    }
    case 'auth': {
      const m = await import('./dictionaries/auth');
      return { ar: m.authDictAr, en: m.authDictEn };
    }
    case 'learning': {
      const m = await import('./dictionaries/learning');
      return { ar: m.learningDictAr, en: m.learningDictEn };
    }
    case 'dashboard': {
      const m = await import('./dictionaries/dashboard');
      return { ar: m.dashboardDictAr, en: m.dashboardDictEn };
    }
  }
}

export function writeLocaleCookie(locale: BoslaLocale) {
  if (typeof document === 'undefined') return;
  document.cookie = `${BOSLA_LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
}

export function readLocaleCookieFromDocument(): BoslaLocale | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${BOSLA_LOCALE_COOKIE}=`)) {
      const raw = trimmed.slice(BOSLA_LOCALE_COOKIE.length + 1);
      return normalizeBoslaLocale(raw);
    }
  }
  return null;
}

export function hasLocaleCookieInDocument(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split(';').some((p) => p.trim().startsWith(`${BOSLA_LOCALE_COOKIE}=`));
}

export function I18nProvider({
  initialLocale,
  initialScopes,
  initialEntries,
  initialI18nOverrides,
  children,
}: {
  initialLocale: BoslaLocale;
  initialScopes: I18nScope[];
  initialEntries: DictionaryMap;
  initialI18nOverrides?: Partial<Record<BoslaLocale, Record<string, string>>>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<BoslaLocale>(initialLocale);
  const [loadedScopes, setLoadedScopes] = useState<I18nScope[]>(initialScopes);
  const [entriesByLocale, setEntriesByLocale] = useState<{
    ar: DictionaryMap;
    en: DictionaryMap;
  }>(() => ({
    ar: initialLocale === 'ar' ? { ...commonDictAr, ...initialEntries } : { ...commonDictAr },
    en: initialLocale === 'en' ? { ...commonDictEn, ...initialEntries } : { ...commonDictEn },
  }));
  const [publishedOverridesByLocale, setPublishedOverridesByLocale] = useState<
    Partial<Record<BoslaLocale, Record<string, string>>>
  >(() => initialI18nOverrides ?? {});
  const [draftOverridesByLocale, setDraftOverridesByLocale] = useState<
    Partial<Record<BoslaLocale, Record<string, string>>>
  >({});
  const [previewContentLocale, setPreviewContentLocale] = useState<BoslaLocale | null>(null);

  const scopeCacheRef = useRef<Set<I18nScope>>(new Set(initialScopes));
  const dirtyCheckersRef = useRef<Map<string, DirtyChecker>>(new Map());
  const trackedPageKeysRef = useRef<Set<string>>(new Set());
  const entriesByLocaleRef = useRef(entriesByLocale);
  entriesByLocaleRef.current = entriesByLocale;

  const ensureScopes = useCallback(async (scopes: readonly I18nScope[]) => {
    const missing = scopes.filter((s) => !scopeCacheRef.current.has(s));
    if (missing.length === 0) return;

    const loadedPairs = await Promise.all(
      missing.map(async (s) => ({ scope: s, dict: await loadScopeModule(s) })),
    );

    const nextAr: DictionaryMap = {};
    const nextEn: DictionaryMap = {};
    for (const item of loadedPairs) {
      scopeCacheRef.current.add(item.scope);
      Object.assign(nextAr, item.dict.ar);
      Object.assign(nextEn, item.dict.en);
    }

    setEntriesByLocale((prev) => ({
      ar: { ...prev.ar, ...nextAr },
      en: { ...prev.en, ...nextEn },
    }));
    setLoadedScopes(Array.from(scopeCacheRef.current));
  }, []);

  // Ensure all active scopes exist for both AR and EN before switching cleanly
  const preloadLocaleBundle = useCallback(async () => {
    const active = Array.from(scopeCacheRef.current);
    const mods = await Promise.all(active.map((s) => loadScopeModule(s)));
    const nextAr: DictionaryMap = {};
    const nextEn: DictionaryMap = {};
    for (const m of mods) {
      Object.assign(nextAr, m.ar);
      Object.assign(nextEn, m.en);
    }
    setEntriesByLocale((prev) => ({
      ar: { ...prev.ar, ...nextAr },
      en: { ...prev.en, ...nextEn },
    }));
  }, []);

  useEffect(() => {
    // Sync document direction/lang on mount & locale updates cleanly
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = getBoslaDir(locale);
    }
  }, [locale]);

  const registerDirtyChecker = useCallback((id: string, checker: DirtyChecker) => {
    dirtyCheckersRef.current.set(id, checker);
    return () => {
      dirtyCheckersRef.current.delete(id);
    };
  }, []);

  const setLocale = useCallback(
    async (
      nextRaw: BoslaLocale,
      opts?: { skipDbSync?: boolean; force?: boolean },
    ): Promise<boolean> => {
      const next = normalizeBoslaLocale(nextRaw);
      if (next === locale) return true;

      if (!opts?.force && typeof window !== 'undefined') {
        const hasDirty = Array.from(dirtyCheckersRef.current.values()).some((fn) => {
          try {
            return Boolean(fn());
          } catch {
            return false;
          }
        });
        if (hasDirty) {
          const currentDict = entriesByLocaleRef.current[locale];
          const confirmMsg =
            currentDict['lang.confirmUnsaved'] || commonDictAr['lang.confirmUnsaved'];
          const proceed = window.confirm(confirmMsg);
          if (!proceed) return false;
        }
      }

      await preloadLocaleBundle();
      writeLocaleCookie(next);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next;
        document.documentElement.dir = getBoslaDir(next);
      }
      setLocaleState(next);

      if (!opts?.skipDbSync) {
        void apiFetch('/auth/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLocale: next }),
        }).catch(() => {
          // Guest or expired session: cookie already saved cleanly
        });
      }

      router.refresh();
      return true;
    },
    [locale, preloadLocaleBundle, router],
  );

  const setLivePublishedOverrides = useCallback(
    (loc: BoslaLocale, overrides: Record<string, string> | null) => {
      setPublishedOverridesByLocale((prev) => ({
        ...prev,
        [loc]: overrides ? { ...overrides } : {},
      }));
    },
    [],
  );

  const setLiveDraftOverrides = useCallback(
    (loc: BoslaLocale, overrides: Record<string, string> | null) => {
      setDraftOverridesByLocale((prev) => {
        const next = { ...prev };
        if (overrides === null) {
          delete next[loc];
        } else {
          next[loc] = { ...overrides };
        }
        return next;
      });
    },
    [],
  );

  const resetTrackedPageKeys = useCallback(() => {
    trackedPageKeysRef.current.clear();
  }, []);

  const effectiveLocale = previewContentLocale ?? locale;
  const dir = useMemo(() => getBoslaDir(effectiveLocale), [effectiveLocale]);
  const isEn = effectiveLocale === 'en';
  const isRtl = dir === 'rtl';

  useEffect(() => {
    if (previewContentLocale && previewContentLocale !== locale) {
      void preloadLocaleBundle();
    }
  }, [locale, preloadLocaleBundle, previewContentLocale]);

  const getDictionaryBaseline = useCallback(
    (key: string, targetLoc: BoslaLocale): string => {
      return (
        entriesByLocale[targetLoc]?.[key] ??
        entriesByLocale.ar[key] ??
        commonDictAr[key as keyof typeof commonDictAr] ??
        ''
      );
    },
    [entriesByLocale],
  );

  const activeOverridesFor = useCallback(
    (targetLoc: BoslaLocale): Record<string, string> => {
      return (
        draftOverridesByLocale[targetLoc] ??
        publishedOverridesByLocale[targetLoc] ??
        {}
      );
    },
    [draftOverridesByLocale, publishedOverridesByLocale],
  );

  const t = useCallback(
    (
      key: string,
      vars?: Record<string, string | number | null | undefined>,
      fallback?: string,
    ): string => {
      trackedPageKeysRef.current.add(key);
      const ov = activeOverridesFor(effectiveLocale)[key];
      const raw =
        (typeof ov === 'string' && ov.trim() ? ov : undefined) ??
        entriesByLocale[effectiveLocale]?.[key] ??
        entriesByLocale.ar[key] ??
        commonDictAr[key as keyof typeof commonDictAr] ??
        fallback ??
        key;
      return formatTemplate(raw, vars);
    },
    [activeOverridesFor, effectiveLocale, entriesByLocale],
  );

  const tUi = useCallback(
    (
      key: string,
      vars?: Record<string, string | number | null | undefined>,
      fallback?: string,
    ): string => {
      const raw =
        entriesByLocale[locale]?.[key] ??
        entriesByLocale.ar[key] ??
        commonDictAr[key as keyof typeof commonDictAr] ??
        fallback ??
        key;
      return formatTemplate(raw, vars);
    },
    [entriesByLocale, locale],
  );

  const getPageTextDescriptors = useCallback(
    (targetLoc: BoslaLocale): LivePageTextDescriptor[] => {
      const baseDict = entriesByLocale[targetLoc] ?? {};
      const overrides = activeOverridesFor(targetLoc);
      const tracked = trackedPageKeysRef.current;
      const allKeys = Array.from(
        new Set([...Array.from(tracked), ...Object.keys(baseDict), ...Object.keys(overrides)]),
      );
      return allKeys
        .map((key) => {
          const baseline = getDictionaryBaseline(key, targetLoc);
          if (!baseline) return null;
          const active = (overrides[key] ?? '').trim() || baseline;
          return {
            key,
            baselineText: baseline,
            activeText: active,
            placeholders: extractI18nPlaceholders(baseline),
            isOverridden: Boolean(overrides[key] && overrides[key].trim() && overrides[key] !== baseline),
            usedOnPage: tracked.has(key),
          };
        })
        .filter((item): item is LivePageTextDescriptor => item !== null)
        .sort((a, b) => {
          if (a.usedOnPage !== b.usedOnPage) return a.usedOnPage ? -1 : 1;
          return a.key.localeCompare(b.key);
        });
    },
    [activeOverridesFor, entriesByLocale, getDictionaryBaseline],
  );

  const resolveI18nKeyByDisplayText = useCallback(
    (rawText: string, targetLoc: BoslaLocale): LivePageTextDescriptor | null => {
      const norm = rawText.replace(/\s+/g, ' ').trim();
      if (!norm || norm.length > 260) return null;
      const list = getPageTextDescriptors(targetLoc);
      // Prefer exact match on rendered page keys first (no placeholders or clean string), then full dict
      const candidates = list.filter((item) => item.placeholders.length === 0);
      const exactPage = candidates.find(
        (d) => d.usedOnPage && (d.activeText.replace(/\s+/g, ' ').trim() === norm || d.baselineText.replace(/\s+/g, ' ').trim() === norm),
      );
      if (exactPage) return exactPage;
      const exactAny = candidates.find(
        (d) => d.activeText.replace(/\s+/g, ' ').trim() === norm || d.baselineText.replace(/\s+/g, ' ').trim() === norm,
      );
      if (exactAny) return exactAny;
      // Check keys with placeholders via prefix/pattern match cleanly
      const templatized = list.filter((d) => d.placeholders.length > 0 && d.usedOnPage);
      for (const item of templatized) {
        const pattern = item.activeText
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\\\{[a-zA-Z0-9_]+\\\}/g, '.+?');
        if (new RegExp(`^${pattern}$`).test(norm)) {
          return item;
        }
      }
      return null;
    },
    [getPageTextDescriptors],
  );

  const pick = useCallback(
    (record: object | null | undefined, baseField: string, fallback = '') =>
      pickLocalizedRecordField(
        locale,
        record as Record<string, unknown> | null | undefined,
        baseField,
        fallback,
      ),
    [locale],
  );

  const pickValue = useCallback(
    (arValue: string | null | undefined, enValue: string | null | undefined, fallback = '') => {
      const res = resolveLocalizedField(arValue, enValue, locale);
      return { text: res.value || fallback, isFallback: res.value ? res.isFallback : false };
    },
    [locale],
  );

  const pickList = useCallback(
    (arList: unknown, enList: unknown) =>
      resolveLocalizedStringList(
        Array.isArray(arList) ? (arList as readonly string[]) : null,
        Array.isArray(enList) ? (enList as readonly string[]) : null,
        locale,
      ),
    [locale],
  );

  const formatNumber = useCallback(
    (v: number | string | null | undefined) => {
      const num = Number(v ?? 0);
      return formatLocaleNumber(Number.isFinite(num) ? num : 0, effectiveLocale);
    },
    [effectiveLocale],
  );

  const formatEgp = useCallback(
    (v: number | string | null | undefined, freeLabel?: boolean) => {
      const cents = Number(v ?? 0);
      if (freeLabel && (!Number.isFinite(cents) || cents <= 0)) {
        return effectiveLocale === 'en' ? commonDictEn['common.free'] : commonDictAr['common.free'];
      }
      return formatLocaleEgp(Number.isFinite(cents) ? cents : 0, effectiveLocale);
    },
    [effectiveLocale],
  );

  const formatDate = useCallback(
    (v: string | Date | null | undefined, opts?: Intl.DateTimeFormatOptions) => {
      if (!v) return '—';
      if (opts) {
        const d = v instanceof Date ? v : new Date(v);
        if (Number.isNaN(d.getTime())) return '—';
        return new Intl.DateTimeFormat(effectiveLocale === 'en' ? 'en-US' : 'ar-EG', {
          numberingSystem: 'latn',
          timeZone: 'Africa/Cairo',
          ...opts,
        }).format(d);
      }
      return formatLocaleDate(v, effectiveLocale);
    },
    [effectiveLocale],
  );

  const formatDateTime = useCallback(
    (v: string | Date | null | undefined) => formatLocaleDateTime(v, effectiveLocale),
    [effectiveLocale],
  );

  const formatTime = useCallback(
    (v: string | Date | null | undefined) => formatLocaleTimeOnly(v, effectiveLocale),
    [effectiveLocale],
  );

  const formatDuration = useCallback(
    (m: number | null | undefined) => {
      const mins = Math.max(0, Math.round(Number(m ?? 0)));
      if (mins >= 60) {
        const hrs = Math.floor(mins / 60);
        const rem = mins % 60;
        if (effectiveLocale === 'en') {
          return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
        }
        return rem > 0
          ? `${formatLocaleNumber(hrs, 'ar')} س ${formatLocaleNumber(rem, 'ar')} د`
          : `${formatLocaleNumber(hrs, 'ar')} ساعة`;
      }
      return effectiveLocale === 'en'
        ? `${mins} min`
        : `${formatLocaleNumber(mins, 'ar')} دقيقة`;
    },
    [effectiveLocale],
  );

  const formatApiError = useCallback(
    (code: string | null | undefined, msg?: string | null) =>
      resolveApiErrorText(
        { code: code ?? undefined, message: msg ?? undefined },
        effectiveLocale,
      ),
    [effectiveLocale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir,
      isEn,
      isRtl,
      loadedScopes,
      ensureScopes,
      setLocale,
      registerDirtyChecker,
      t,
      tUi,
      previewContentLocale,
      setPreviewContentLocale,
      setLivePublishedOverrides,
      setLiveDraftOverrides,
      resetTrackedPageKeys,
      getPageTextDescriptors,
      resolveI18nKeyByDisplayText,
      getDictionaryBaseline,
      pick,
      pickValue,
      pickList,
      formatNumber,
      formatEgp,
      formatDate,
      formatDateTime,
      formatTime,
      formatDuration,
      formatApiError,
    }),
    [
      locale,
      dir,
      isEn,
      isRtl,
      loadedScopes,
      ensureScopes,
      setLocale,
      registerDirtyChecker,
      t,
      tUi,
      previewContentLocale,
      setLivePublishedOverrides,
      setLiveDraftOverrides,
      resetTrackedPageKeys,
      getPageTextDescriptors,
      resolveI18nKeyByDisplayText,
      getDictionaryBaseline,
      pick,
      pickValue,
      pickList,
      formatNumber,
      formatEgp,
      formatDate,
      formatDateTime,
      formatTime,
      formatDuration,
      formatApiError,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function I18nScopeLoader({ scopes }: { scopes: readonly I18nScope[] }) {
  const { ensureScopes } = useI18n();
  const key = scopes.join(',');
  useEffect(() => {
    void ensureScopes(key ? (key.split(',') as readonly I18nScope[]) : []);
  }, [key, ensureScopes]);
  return null;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}

export function useI18nScopes(scopes: readonly I18nScope[]) {
  const ctx = useI18n();
  const key = scopes.join(',');
  const ensureScopes = ctx.ensureScopes;
  useEffect(() => {
    void ensureScopes(key ? (key.split(',') as readonly I18nScope[]) : []);
  }, [key, ensureScopes]);
  return ctx;
}

export function useUnsavedFormGuard(id: string, isDirty: boolean) {
  const { registerDirtyChecker } = useI18n();
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    return registerDirtyChecker(id, () => dirtyRef.current);
  }, [id, registerDirtyChecker]);
}
