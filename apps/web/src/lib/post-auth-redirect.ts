const PENDING_POST_AUTH_NEXT_KEY = 'bosla_pending_post_auth_next';

export function sanitizeRelativeNextPath(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  return trimmed;
}

export function savePendingPostAuthNext(nextPath?: string | null): void {
  if (typeof window === 'undefined') return;
  const safe = sanitizeRelativeNextPath(nextPath);
  try {
    if (safe) {
      window.sessionStorage.setItem(PENDING_POST_AUTH_NEXT_KEY, safe);
    } else {
      window.sessionStorage.removeItem(PENDING_POST_AUTH_NEXT_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function readPendingPostAuthNext(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sanitizeRelativeNextPath(
      window.sessionStorage.getItem(PENDING_POST_AUTH_NEXT_KEY),
    );
  } catch {
    return null;
  }
}

export function clearPendingPostAuthNext(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_POST_AUTH_NEXT_KEY);
  } catch {
    // ignore
  }
}
