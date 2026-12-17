export class ApiError extends Error {
  status: number;
  code?: string;
  errors?: Array<{ path: string; message: string }>;
  retryAfterSeconds?: number;
  attemptsRemaining?: number;

  constructor(
    status: number,
    message: string,
    code?: string,
    errors?: Array<{ path: string; message: string }>,
    retryAfterSeconds?: number,
    attemptsRemaining?: number,
    readonly challenge?: unknown,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.errors = errors;
    this.retryAfterSeconds = retryAfterSeconds;
    this.attemptsRemaining = attemptsRemaining;
  }
}

let cachedCsrfToken: string | null = null;

export const API_BASE_URL = '/api/v1';

export function setClientCsrfToken(token: string | null) {
  cachedCsrfToken = token;
}

export function getClientCsrfToken(): string | null {
  return cachedCsrfToken;
}

export async function ensureCsrfToken(): Promise<string | null> {
  if (cachedCsrfToken) return cachedCsrfToken;
  try {
    const meRes = await fetch('/api/v1/auth/me', {
      credentials: 'include',
    });
    if (meRes.ok) {
      const meData = await meRes.json();
      const tok = meData?.data?.csrfToken ?? meData?.csrfToken ?? null;
      if (tok) {
        cachedCsrfToken = tok;
      }
    }
  } catch {
    // ignore
  }
  return cachedCsrfToken;
}

export function getServerApiBase(): string {
  return (
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://127.0.0.1:4000'
  ).replace(/\/$/, '');
}

export async function serverApiGet<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${getServerApiBase()}/api/v1${path}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipCsrf?: boolean; rawResponse?: boolean } = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isStateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(method);

  if (isStateChanging && !options.skipCsrf && !cachedCsrfToken) {
    try {
      const meRes = await fetch('/api/v1/auth/me', {
        credentials: 'include',
      });
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData?.csrfToken) {
          cachedCsrfToken = meData.csrfToken;
        }
      }
    } catch {
      // Proceed; server will respond with 401/403 if session/CSRF missing
    }
  }

  const headers = new Headers(options.headers || {});
  if (
    options.body &&
    typeof options.body === 'string' &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (isStateChanging && cachedCsrfToken && !headers.has('X-CSRF-Token')) {
    headers.set('X-CSRF-Token', cachedCsrfToken);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let payload: any = {};
    const isEnCookie =
      typeof document !== 'undefined' && document.cookie.includes('bosla_locale=en');
    try {
      payload = await res.json();
    } catch {
      payload = {
        message:
          res.statusText ||
          (isEnCookie ? 'Server connection error' : 'حدث خطأ في الاتصال بالخادم'),
      };
    }
    throw new ApiError(
      res.status,
      Array.isArray(payload?.message)
        ? payload.message[0]
        : payload?.message || (isEnCookie ? 'Request failed' : 'حدث خطأ في الطلب'),
      payload?.code,
      payload?.errors,
      typeof payload?.retryAfterSeconds === 'number' ? payload.retryAfterSeconds : undefined,
      typeof payload?.attemptsRemaining === 'number' ? payload.attemptsRemaining : undefined,
      payload?.code === 'STAFF_MFA_REQUIRED' ? payload.challenge : undefined,
    );
  }

  if (options.rawResponse) {
    return res as unknown as T;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json();
  if (data && typeof data === 'object' && typeof data.csrfToken === 'string') {
    cachedCsrfToken = data.csrfToken;
  }
  return data as T;
}

export async function uploadBinaryChunk(params: {
  sessionId: string;
  chunkIndex: number;
  chunk: Blob;
}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'X-Chunk-Index': String(params.chunkIndex),
  };
  if (cachedCsrfToken) {
    headers['X-CSRF-Token'] = cachedCsrfToken;
  }
  const res = await fetch(
    `/api/v1/instructor/videos/uploads/${params.sessionId}/chunk?chunkIndex=${params.chunkIndex}`,
    {
      method: 'POST',
      headers,
      body: params.chunk,
      credentials: 'include',
    },
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const isEnCookie =
      typeof document !== 'undefined' && document.cookie.includes('bosla_locale=en');
    throw new ApiError(
      res.status,
      err?.message || (isEnCookie ? 'Failed to upload video chunk' : 'فشل رفع جزء الفيديو'),
    );
  }
  return res.json();
}

export async function uploadCourseImage(file: File): Promise<{
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}> {
  if (!cachedCsrfToken) {
    try {
      const meRes = await fetch('/api/v1/auth/me', {
        credentials: 'include',
      });
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData?.csrfToken) {
          cachedCsrfToken = meData.csrfToken;
        }
      }
    } catch {
      // Proceed; server will respond if unauthorized
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': file.type || 'application/octet-stream',
    'X-File-Name': encodeURIComponent(file.name),
  };
  if (cachedCsrfToken) {
    headers['X-CSRF-Token'] = cachedCsrfToken;
  }

  const res = await fetch('/api/v1/instructor/media/images', {
    method: 'POST',
    headers,
    body: file,
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const isEnCookie =
      typeof document !== 'undefined' && document.cookie.includes('bosla_locale=en');
    throw new ApiError(
      res.status,
      err?.message || (isEnCookie ? 'Unable to upload image' : 'تعذر رفع الصورة'),
    );
  }
  return res.json();
}

import {
  type BoslaLocale,
  CAIRO_TIMEZONE,
  formatLocaleDateTime,
  formatLocaleNumber,
  formatLocaleTimeOnly,
} from '@bosla/shared';

const latnArFmt = new Intl.NumberFormat('ar-EG', {
  numberingSystem: 'latn',
});
const latnEnFmt = new Intl.NumberFormat('en-US');

export function formatNumber(
  value: number | string | null | undefined,
  locale: BoslaLocale = 'ar',
): string {
  const num = Number(value ?? 0);
  if (locale === 'en') return formatLocaleNumber(Number.isFinite(num) ? num : 0, 'en');
  if (!Number.isFinite(num)) return '0';
  return latnArFmt.format(num);
}

export function formatEgp(cents: number, locale: BoslaLocale = 'ar'): string {
  const egp = Math.round((cents || 0) / 100);
  return locale === 'en' ? `${latnEnFmt.format(egp)} EGP` : `${formatNumber(egp, 'ar')} ج.م`;
}

export function formatEgpAmount(
  amountEgp: number | string | null | undefined,
  locale: BoslaLocale = 'ar',
): string {
  const num = Number(amountEgp ?? 0);
  if (!Number.isFinite(num)) return locale === 'en' ? '0 EGP' : '0 ج.م';
  const rounded = Math.round(num * 100) / 100;
  return locale === 'en'
    ? `${latnEnFmt.format(rounded)} EGP`
    : `${formatNumber(rounded, 'ar')} ج.م`;
}

export function formatDate(
  input: string | Date,
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' },
  locale: BoslaLocale = 'ar',
): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ar-EG', {
    numberingSystem: 'latn',
    timeZone: CAIRO_TIMEZONE,
    ...options,
  }).format(d);
}

export function formatDateTime(
  input: string | Date,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
  locale: BoslaLocale = 'ar',
): string {
  if (locale === 'en') {
    return formatLocaleDateTime(input, 'en');
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-EG', {
    numberingSystem: 'latn',
    timeZone: CAIRO_TIMEZONE,
    ...options,
  }).format(d);
}

export function formatTimeOnly(
  input: string | Date,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
  locale: BoslaLocale = 'ar',
): string {
  if (locale === 'en') {
    return formatLocaleTimeOnly(input, 'en');
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-EG', {
    numberingSystem: 'latn',
    timeZone: CAIRO_TIMEZONE,
    ...options,
  }).format(d);
}

export function formatDurationSeconds(totalSeconds: number, locale: BoslaLocale = 'ar'): string {
  if (!totalSeconds || totalSeconds <= 0) return '—';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (locale === 'en') {
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return `${mins}m ${secs > 0 ? `${secs}s` : ''}`.trim();
    return `${secs}s`;
  }
  if (hrs > 0) return `${hrs} س ${mins} د`;
  if (mins > 0) return `${mins} د ${secs > 0 ? `${secs} ث` : ''}`.trim();
  return `${secs} ث`;
}

export function difficultyLabelAr(level?: string | null, locale: BoslaLocale = 'ar'): string {
  if (locale === 'en') {
    switch (level) {
      case 'BEGINNER':
        return 'Beginner — Foundations';
      case 'INTERMEDIATE':
        return 'Intermediate — Field Practice';
      case 'ADVANCED':
        return 'Advanced — Operations & Management';
      default:
        return 'All Levels';
    }
  }
  switch (level) {
    case 'BEGINNER':
      return 'مبتدئ — مناسب للطلاب';
    case 'INTERMEDIATE':
      return 'متوسط — تطبيقي عملي';
    case 'ADVANCED':
      return 'متقدم — إداري وتشغيلي';
    default:
      return 'جميع المستويات';
  }
}

export function courseStatusLabelAr(status?: string | null, locale: BoslaLocale = 'ar'): string {
  return editorialStatusLabelAr(status, locale).label;
}

export function editorialStatusLabelAr(
  status?: string | null,
  locale: BoslaLocale = 'ar',
): {
  label: string;
  tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
} {
  if (locale === 'en') {
    switch (status) {
      case 'DRAFT':
        return { label: 'Draft', tone: 'neutral' };
      case 'SUBMITTED_FOR_REVIEW':
        return { label: 'Under Admin Review', tone: 'info' };
      case 'CHANGES_REQUESTED':
        return { label: 'Changes Requested', tone: 'warning' };
      case 'APPROVED':
        return { label: 'Approved for Publish', tone: 'success' };
      case 'PUBLISHED':
        return { label: 'Published', tone: 'success' };
      case 'UNPUBLISHED':
        return { label: 'Unpublished', tone: 'warning' };
      case 'ARCHIVED':
        return { label: 'Archived', tone: 'danger' };
      default:
        return { label: status || 'Unspecified', tone: 'neutral' };
    }
  }
  switch (status) {
    case 'DRAFT':
      return { label: 'مسودة', tone: 'neutral' };
    case 'SUBMITTED_FOR_REVIEW':
      return { label: 'قيد المراجعة الإدارية', tone: 'info' };
    case 'CHANGES_REQUESTED':
      return { label: 'مطلوب تعديلات', tone: 'warning' };
    case 'APPROVED':
      return { label: 'معتمد وجاهز للنشر', tone: 'success' };
    case 'PUBLISHED':
      return { label: 'منشور للطلاب', tone: 'success' };
    case 'UNPUBLISHED':
      return { label: 'غير منشور', tone: 'warning' };
    case 'ARCHIVED':
      return { label: 'مؤرشف', tone: 'danger' };
    default:
      return { label: status || 'غير محدد', tone: 'neutral' };
  }
}
