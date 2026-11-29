import { cookies, headers } from 'next/headers';
import type { Metadata } from 'next';
import {
  BOSLA_LOCALE_COOKIE,
  getBoslaDir,
  normalizeBoslaLocale,
  type BoslaLocale,
} from '@bosla/shared';
import { formatTemplate, type DictionaryMap, type I18nScope } from './types';
import { commonDictAr, commonDictEn } from './dictionaries/common';
import { publicDictAr, publicDictEn } from './dictionaries/public';
import { authDictAr, authDictEn } from './dictionaries/auth';
import { learningDictAr, learningDictEn } from './dictionaries/learning';
import { dashboardDictAr, dashboardDictEn } from './dictionaries/dashboard';

const SERVER_SCOPES: Record<I18nScope, { ar: DictionaryMap; en: DictionaryMap }> = {
  common: { ar: commonDictAr, en: commonDictEn },
  public: { ar: publicDictAr, en: publicDictEn },
  auth: { ar: authDictAr, en: authDictEn },
  learning: { ar: learningDictAr, en: learningDictEn },
  dashboard: { ar: dashboardDictAr, en: dashboardDictEn },
};

export async function getRequestLocale(): Promise<BoslaLocale> {
  const hdrs = await headers();
  const headerLocale = hdrs.get('x-bosla-locale');
  if (headerLocale === 'ar' || headerLocale === 'en') {
    return headerLocale;
  }
  const cookieStore = await cookies();
  return normalizeBoslaLocale(cookieStore.get(BOSLA_LOCALE_COOKIE)?.value);
}

export function getServerDictionaries(
  locale: BoslaLocale,
  scopes: readonly I18nScope[],
): DictionaryMap {
  const merged: DictionaryMap = {};
  for (const scope of scopes) {
    Object.assign(merged, SERVER_SCOPES[scope][locale]);
  }
  return merged;
}

export function createServerT(locale: BoslaLocale, scopes: readonly I18nScope[] = ['common', 'public']) {
  const dict = getServerDictionaries(locale, scopes);
  return function t(
    key: string,
    vars?: Record<string, string | number | null | undefined>,
    fallback?: string,
  ): string {
    const raw = dict[key] ?? SERVER_SCOPES.common.ar[key as keyof typeof commonDictAr] ?? fallback ?? key;
    return formatTemplate(raw, vars);
  };
}

export async function getRequestI18n(scopes: readonly I18nScope[] = ['common', 'public']) {
  const locale = await getRequestLocale();
  const dir = getBoslaDir(locale);
  const t = createServerT(locale, scopes);
  return { locale, dir, isEn: locale === 'en', t };
}

export function buildLocalizedPageMetadata(params: {
  locale: BoslaLocale;
  pathname: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  noIndex?: boolean;
}): Metadata {
  const baseUrl = (
    process.env.NEXT_PUBLIC_WEB_URL ||
    process.env.WEB_PUBLIC_URL ||
    'https://boslaacademy.com'
  ).replace(/\/$/, '');
  const normalizedPath = params.pathname.startsWith('/') ? params.pathname : `/${params.pathname}`;
  const isEn = params.locale === 'en';
  const arUrl = `${baseUrl}${normalizedPath}?lang=ar`;
  const enUrl = `${baseUrl}${normalizedPath}?lang=en`;
  const canonicalUrl = `${baseUrl}${normalizedPath}`;

  return {
    title: isEn ? params.titleEn : params.titleAr,
    description: isEn ? params.descriptionEn : params.descriptionAr,
    alternates: params.noIndex
      ? undefined
      : {
          canonical: isEn ? enUrl : canonicalUrl,
          languages: {
            ar: arUrl,
            en: enUrl,
            'x-default': canonicalUrl,
          },
        },
    robots: params.noIndex
      ? {
          index: false,
          follow: false,
          nocache: true,
          googleBot: { index: false, follow: false },
        }
      : undefined,
    openGraph: {
      locale: isEn ? 'en_US' : 'ar_EG',
      alternateLocale: isEn ? ['ar_EG'] : ['en_US'],
      title: isEn ? params.titleEn : params.titleAr,
      description: isEn ? params.descriptionEn : params.descriptionAr,
    },
  };
}
