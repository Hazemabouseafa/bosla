import {
  BOSLA_LOCALE_COOKIE,
  getBoslaDir,
  normalizeBoslaLocale,
  resolveLocalizedField,
  resolveLocalizedStringList,
  formatLocaleNumber,
  formatLocaleEgp,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleTimeOnly,
  formatLocaleDuration,
  resolveApiErrorText,
  type BoslaLocale,
} from '@bosla/shared';

export type BoslaDir = 'rtl' | 'ltr';

export {
  BOSLA_LOCALE_COOKIE,
  getBoslaDir,
  normalizeBoslaLocale,
  resolveLocalizedField,
  resolveLocalizedStringList,
  formatLocaleNumber,
  formatLocaleEgp,
  formatLocaleDate,
  formatLocaleDateTime,
  formatLocaleTimeOnly,
  formatLocaleDuration,
  resolveApiErrorText,
};
export type { BoslaLocale };

export type I18nScope = 'common' | 'public' | 'auth' | 'learning' | 'dashboard';
export type DictionaryMap = Record<string, string>;

export function formatTemplate(
  template: string,
  vars?: Record<string, string | number | null | undefined>,
): string {
  if (!vars) return template;
  let out = template;
  for (const [key, val] of Object.entries(vars)) {
    const safe = val === null || val === undefined ? '' : String(val);
    out = out.replaceAll(`{${key}}`, safe);
  }
  return out;
}

export function pickLocalizedRecordField(
  locale: BoslaLocale,
  record: Record<string, unknown> | null | undefined,
  baseField: string,
  fallback = '',
): { text: string; isFallback: boolean } {
  if (!record) return { text: fallback, isFallback: false };
  const arVal = record[`${baseField}Ar`];
  const enVal = record[`${baseField}En`];
  const res = resolveLocalizedField(
    typeof arVal === 'string' ? arVal : null,
    typeof enVal === 'string' ? enVal : null,
    locale,
  );
  return {
    text: res.value || fallback,
    isFallback: res.value ? res.isFallback : false,
  };
}
