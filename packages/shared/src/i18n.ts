import { CAIRO_TIMEZONE } from './cairo-time';

export const BOSLA_SUPPORTED_LOCALES = ['ar', 'en'] as const;
export type BoslaLocale = (typeof BOSLA_SUPPORTED_LOCALES)[number];

export const DEFAULT_BOSLA_LOCALE: BoslaLocale = 'ar';
export const BOSLA_LOCALE_COOKIE = 'bosla_locale';
export const BOSLA_LOCALE_STORAGE_KEY = 'bosla_locale';

export const BOSLA_DASH_THEMES = ['light', 'dark'] as const;
export type BoslaDashTheme = (typeof BOSLA_DASH_THEMES)[number];

export function normalizeBoslaDashTheme(raw: unknown): BoslaDashTheme {
  return raw === 'dark' ? 'dark' : 'light';
}

export type I18nOverrideScope = 'page' | 'template' | 'shared';

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}|\{\s*([a-zA-Z0-9_.-]+)\s*\}/g;

/** Extracts normalized template placeholder variable names (e.g. `{count}` or `{{name}}`). */
export function extractI18nPlaceholders(text: string): string[] {
  if (typeof text !== 'string' || !text) return [];
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  const rx = new RegExp(PLACEHOLDER_REGEX.source, 'g');
  while ((match = rx.exec(text)) !== null) {
    const key = (match[1] || match[2] || '').trim();
    if (key) found.add(key);
  }
  return Array.from(found).sort();
}

export function validateI18nOverridePlaceholders(
  overrideText: string,
  baselineText: string,
): { valid: boolean; missing: string[]; extra: string[] } {
  const expected = extractI18nPlaceholders(baselineText);
  const actual = extractI18nPlaceholders(overrideText);
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const missing = expected.filter((k) => !actualSet.has(k));
  const extra = actual.filter((k) => !expectedSet.has(k));
  return {
    valid: missing.length === 0 && extra.length === 0,
    missing,
    extra,
  };
}

export function sanitizeI18nOverrideText(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\bon\w+\s*=\s*(['"][^'"]*['"]|[^\s>]+)/gi, '')
    .replace(/(javascript|data|vbscript)\s*:/gi, '')
    .trim();
}

export const BOSLA_I18N_REQUIRED_PLACEHOLDERS: Readonly<Record<string, readonly string[]>> = {
  'brand.footerCopyright': ['year'],
  'nav.myLearning': ['firstName'],
  'learn.progressLabel': ['percent'],
  'courses.lessonsCount': ['count'],
  'courses.durationMinutes': ['count'],
  'courses.byInstructor': ['name'],
  'pricing.includedPrograms': ['courses', 'diplomas', 'paths'],
  'trainers.publishedCourses': ['count'],
  'events.seatsLeft': ['count'],
  'paths.coursesCount': ['count'],
  'diplomas.hoursCount': ['count'],
  'live.dynamicSummary': ['count'],
  'live.remainingCount': ['remaining'],
};

export function validateI18nOverrideMap(
  overrides: Record<string, string> | undefined | null,
): { sanitized: Record<string, string>; errors: Array<{ key: string; missing: string[]; extra: string[] }> } {
  const sanitized: Record<string, string> = {};
  const errors: Array<{ key: string; missing: string[]; extra: string[] }> = [];
  if (!overrides || typeof overrides !== 'object') return { sanitized, errors };

  for (const [rawKey, rawVal] of Object.entries(overrides)) {
    const key = String(rawKey || '').trim();
    if (!key || typeof rawVal !== 'string') continue;
    const cleanVal = sanitizeI18nOverrideText(rawVal);
    if (!cleanVal) continue;
    const req = BOSLA_I18N_REQUIRED_PLACEHOLDERS[key];
    if (req && req.length > 0) {
      const actual = extractI18nPlaceholders(cleanVal);
      const actualSet = new Set(actual);
      const reqSet = new Set(req);
      const missing = req.filter((p) => !actualSet.has(p));
      const extra = actual.filter((p) => !reqSet.has(p));
      if (missing.length > 0 || extra.length > 0) {
        errors.push({ key, missing, extra });
        continue;
      }
    }
    sanitized[key] = cleanVal.slice(0, 3000);
  }
  return { sanitized, errors };
}

export function normalizeBoslaLocale(raw: unknown): BoslaLocale {
  if (typeof raw !== 'string') return DEFAULT_BOSLA_LOCALE;
  const low = raw.trim().toLowerCase();
  if (low === 'en' || low.startsWith('en-')) return 'en';
  if (low === 'ar' || low.startsWith('ar-')) return 'ar';
  return DEFAULT_BOSLA_LOCALE;
}

export function getBoslaDir(locale: BoslaLocale): 'rtl' | 'ltr' {
  return locale === 'en' ? 'ltr' : 'rtl';
}

export function getBoslaIntlLocale(locale: BoslaLocale): string {
  return locale === 'en' ? 'en-US' : 'ar-EG';
}

export interface LocalizedValueResult {
  value: string;
  isFallback: boolean;
  resolvedLocale: BoslaLocale;
}

/**
 * Pick Arabic or English editorial content cleanly while reporting whether
 * an English request fell back to Arabic (never mislabeling fallback as complete).
 */
export function resolveLocalizedField(
  arValue: string | null | undefined,
  enValue: string | null | undefined,
  locale: BoslaLocale,
): LocalizedValueResult {
  const arClean = typeof arValue === 'string' ? arValue.trim() : '';
  const enClean = typeof enValue === 'string' ? enValue.trim() : '';

  if (locale === 'en') {
    if (enClean.length > 0) {
      return { value: enClean, isFallback: false, resolvedLocale: 'en' };
    }
    return { value: arClean, isFallback: arClean.length > 0, resolvedLocale: 'ar' };
  }

  if (arClean.length > 0) {
    return { value: arClean, isFallback: false, resolvedLocale: 'ar' };
  }
  return { value: enClean, isFallback: enClean.length > 0, resolvedLocale: 'en' };
}

export function resolveLocalizedStringList(
  arList: readonly string[] | null | undefined,
  enList: readonly string[] | null | undefined,
  locale: BoslaLocale,
): { items: string[]; isFallback: boolean } {
  const arClean = Array.isArray(arList) ? arList.filter((s) => typeof s === 'string' && s.trim()) : [];
  const enClean = Array.isArray(enList) ? enList.filter((s) => typeof s === 'string' && s.trim()) : [];
  if (locale === 'en') {
    if (enClean.length > 0) return { items: [...enClean], isFallback: false };
    return { items: [...arClean], isFallback: arClean.length > 0 };
  }
  if (arClean.length > 0) return { items: [...arClean], isFallback: false };
  return { items: [...enClean], isFallback: enClean.length > 0 };
}

export function formatLocaleNumber(value: number, locale: BoslaLocale = 'ar'): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(getBoslaIntlLocale(locale), {
    numberingSystem: 'latn',
  }).format(safe);
}

/** Currency remains EGP regardless of UI language; label localizes neatly. */
export function formatLocaleEgp(cents: number, locale: BoslaLocale = 'ar'): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  const egp = safeCents / 100;
  const formatted = new Intl.NumberFormat(getBoslaIntlLocale(locale), {
    numberingSystem: 'latn',
    minimumFractionDigits: egp % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(egp);
  return locale === 'en' ? `${formatted} EGP` : `${formatted} ج.م`;
}

export function formatLocaleEgpAmount(amountEgp: number, locale: BoslaLocale = 'ar'): string {
  const safe = Number.isFinite(amountEgp) ? amountEgp : 0;
  const formatted = new Intl.NumberFormat(getBoslaIntlLocale(locale), {
    numberingSystem: 'latn',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return locale === 'en' ? `${formatted} EGP` : `${formatted} ج.م`;
}

export function formatLocaleDate(
  isoOrDate: string | Date | null | undefined,
  locale: BoslaLocale = 'ar',
): string {
  if (!isoOrDate) return '—';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(getBoslaIntlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: CAIRO_TIMEZONE,
    numberingSystem: 'latn',
  }).format(d);
}

export function formatLocaleDateTime(
  isoOrDate: string | Date | null | undefined,
  locale: BoslaLocale = 'ar',
): string {
  if (!isoOrDate) return '—';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(getBoslaIntlLocale(locale), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CAIRO_TIMEZONE,
    numberingSystem: 'latn',
  }).format(d);
}

export function formatLocaleTimeOnly(
  isoOrDate: string | Date | null | undefined,
  locale: BoslaLocale = 'ar',
): string {
  if (!isoOrDate) return '—';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(getBoslaIntlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: CAIRO_TIMEZONE,
    numberingSystem: 'latn',
  }).format(d);
}

export function formatLocaleDuration(totalSeconds: number, locale: BoslaLocale = 'ar'): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (locale === 'en') {
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  }
  if (hrs > 0) return `${hrs} س ${mins} د`;
  if (mins > 0) return `${mins} د ${secs} ث`;
  return `${secs} ث`;
}

export const API_ERROR_CODE_MESSAGES: Readonly<
  Record<string, { ar: string; en: string }>
> = {
  PASSKEY_ENROLLMENT_REQUIRED: {
    ar: 'يجب تفعيل الدخول السريع ببصمة أو قفل الجهاز أولاً للمتابعة.',
    en: 'Device passkey setup is required before continuing.',
  },
  CSRF_INVALID: {
    ar: 'انتهت صلاحية جلسة الأمان. يرجى تحديث الصفحة والمحاولة مرة أخرى.',
    en: 'Security session token expired. Please refresh the page and retry.',
  },
  VALIDATION_ERROR: {
    ar: 'بعض الحقول غير صالحة أو غير مكتملة. يرجى المراجعة.',
    en: 'Some input fields are invalid or incomplete. Please check your entries.',
  },
  LIVE_EDITOR_VERSION_CONFLICT: {
    ar: 'تم تعديل مسودة الموقع من مدير آخر. حدّث المحرر لتفادي الكتابة فوق التغييرات الحديثة.',
    en: 'Another administrator updated this draft. Reload the editor before overwriting changes.',
  },
  COMMUNITY_DISABLED: {
    ar: 'المجتمع غير مفعّل لهذا الكورس حالياً.',
    en: 'Course community discussions are currently disabled.',
  },
  MODERATION_FORBIDDEN: {
    ar: 'ليست لديك صلاحية تنفيذ هذا الإجراء في المجتمع.',
    en: 'You do not have permission to perform this moderation action.',
  },
  COMMUNITY_RATE_LIMITED: {
    ar: 'تم تجاوز الحد المسموح للنشر حالياً. يرجى المحاولة بعد قليل.',
    en: 'Posting rate limit reached. Please try again shortly.',
  },
  COURSE_NOT_PUBLISHED: {
    ar: 'هذا الكورس غير منشور حالياً.',
    en: 'This course is not currently published.',
  },
  VIDEO_NOT_READY: {
    ar: 'الفيديو قيد المعالجة حالياً وسيصبح جاهزاً للتشغيل قريباً.',
    en: 'This video is still processing and will be available shortly.',
  },
  UNAUTHORIZED: {
    ar: 'يلزم تسجيل الدخول للوصول إلى هذا المورد.',
    en: 'Sign in is required to access this resource.',
  },
  FORBIDDEN: {
    ar: 'ليست لديك صلاحية تنفيذ هذا الإجراء.',
    en: 'You do not have permission to perform this action.',
  },
  TOO_MANY_REQUESTS: {
    ar: 'محاولات متكررة أكثر من المسموح. يرجى الانتظار قليلاً.',
    en: 'Too many requests. Please wait a moment before trying again.',
  },
};

export function resolveApiErrorText(
  err: { code?: string; message?: string; status?: number } | unknown,
  locale: BoslaLocale = 'ar',
  fallbackAr = 'تعذر إتمام الطلب، حاول مرة أخرى.',
  fallbackEn = 'Unable to complete the request. Please try again.',
): string {
  const e = (err && typeof err === 'object' ? err : {}) as {
    code?: string;
    message?: string;
    status?: number;
  };
  if (e.code && API_ERROR_CODE_MESSAGES[e.code]) {
    return API_ERROR_CODE_MESSAGES[e.code][locale];
  }
  if (e.status === 401) return API_ERROR_CODE_MESSAGES.UNAUTHORIZED[locale];
  if (e.status === 403) return API_ERROR_CODE_MESSAGES.FORBIDDEN[locale];
  if (e.status === 429) return API_ERROR_CODE_MESSAGES.TOO_MANY_REQUESTS[locale];
  if (locale === 'ar' && typeof e.message === 'string' && e.message.trim()) {
    return e.message;
  }
  if (locale === 'en' && typeof e.message === 'string' && e.message.trim()) {
    // If API returned purely ASCII English or error code, keep it; otherwise give friendly fallback
    const hasArabic = /[\u0600-\u06FF]/.test(e.message);
    return hasArabic ? fallbackEn : e.message;
  }
  return locale === 'en' ? fallbackEn : fallbackAr;
}
