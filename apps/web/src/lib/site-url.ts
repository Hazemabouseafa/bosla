/**
 * Resolves the canonical public origin for metadata, sitemaps, and robots.txt
 * without fabricating an unverified production domain when env vars are unset.
 */
export function resolvePublicSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_WEB_URL,
    process.env.WEB_PUBLIC_URL,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim().replace(/\/$/, '');
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return 'http://localhost:3000';
}
