import { headers } from 'next/headers';
import ip3country from 'ip3country';

const COUNTRY_HEADER_NAMES = [
  'cf-ipcountry',
  'x-vercel-ip-country',
  'cloudfront-viewer-country',
  'fly-client-country',
  'x-country-code',
  'x-geo-country',
  'x-appengine-country',
] as const;

const IP_HEADER_NAMES = [
  'cf-connecting-ip',
  'true-client-ip',
  'x-client-ip',
  'x-forwarded-for',
  'x-real-ip',
] as const;

const IPV6_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const IPV6_CACHE_MAX_ENTRIES = 4096;
const ipv6MarketCache = new Map<string, { market: 'eg' | 'international'; expiresAt: number }>();

let ip3Initialized = false;

function ensureIp3Ready() {
  if (ip3Initialized) return;
  ip3country.init();
  ip3Initialized = true;
}

function normalizeCountryCode(raw: string | null | undefined): string | null {
  const code = raw?.trim().toUpperCase();
  if (!code || !/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'ZZ' || code === 'T1') {
    return null;
  }
  return code;
}

function normalizeIpCandidate(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate) return null;
  if (candidate.startsWith('[')) {
    const closeIdx = candidate.indexOf(']');
    if (closeIdx > 1) candidate = candidate.slice(1, closeIdx);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.split(':')[0]!;
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }
  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx !== -1) candidate = candidate.slice(0, zoneIdx);
  return candidate.toLowerCase();
}

function isNonPublicIp(ip: string): boolean {
  if (ip === '::1' || ip === '::' || ip === 'localhost') return true;
  if (ip.includes(':')) {
    // Unique local (fc00::/7) or link-local (fe80::/10)
    return /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f])(?::|$)/.test(ip);
  }
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function extractVisitorPublicIp(headerStore: Headers): string | null {
  for (const name of IP_HEADER_NAMES) {
    const val = headerStore.get(name);
    if (!val) continue;
    for (const part of val.split(',')) {
      const normalized = normalizeIpCandidate(part);
      if (normalized && !isNonPublicIp(normalized)) {
        return normalized;
      }
    }
  }
  return null;
}

async function resolveIpv6Market(ip: string): Promise<'eg' | 'international'> {
  const now = Date.now();
  const cached = ipv6MarketCache.get(ip);
  if (cached && cached.expiresAt > now) {
    return cached.market;
  }

  let resolved: 'eg' | 'international' = 'eg';
  try {
    const res = await fetch(`https://api.country.is/${encodeURIComponent(ip)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(900),
    });
    if (res.ok) {
      const payload = (await res.json()) as { country?: string };
      const code = normalizeCountryCode(payload?.country);
      if (code) {
        resolved = code === 'EG' ? 'eg' : 'international';
      }
    }
  } catch {
    // Fail-safe to 'eg' when IPv6 lookup times out or external lookup is blocked
    resolved = 'eg';
  }

  if (ipv6MarketCache.size >= IPV6_CACHE_MAX_ENTRIES) {
    ipv6MarketCache.clear();
  }
  ipv6MarketCache.set(ip, { market: resolved, expiresAt: now + IPV6_CACHE_TTL_MS });
  return resolved;
}

export async function getCourseMarket(): Promise<'eg' | 'international'> {
  // Region is a display hint only. Checkout amounts are determined by the API.
  const headerStore = await headers();

  for (const headerName of COUNTRY_HEADER_NAMES) {
    const code = normalizeCountryCode(headerStore.get(headerName));
    if (code) {
      return code === 'EG' ? 'eg' : 'international';
    }
  }

  const publicIp = extractVisitorPublicIp(headerStore);
  if (!publicIp) {
    return 'eg';
  }

  if (!publicIp.includes(':')) {
    ensureIp3Ready();
    const code = normalizeCountryCode(ip3country.lookupStr(publicIp));
    if (code) {
      return code === 'EG' ? 'eg' : 'international';
    }
    return 'eg';
  }

  return resolveIpv6Market(publicIp);
}

export function formatCourseUsdPrice(cents: number): string {
  const amount = cents / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(amount);
}
