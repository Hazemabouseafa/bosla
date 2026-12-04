'use client';

import React from 'react';
import Link from 'next/link';
import {
  type BoslaLocale,
  resolveEditorialHref,
  resolveEditorialLinkState,
} from '@bosla/shared';

export function resolveSiteHeaderEditorialHref(
  liveConfig: any,
  linkId: string,
  locale: BoslaLocale,
  subpageDefaultHref: string,
): string {
  const state = resolveEditorialLinkState(liveConfig, linkId, locale);
  if (!state.isCustomized) {
    return subpageDefaultHref;
  }
  const href = state.currentHref.trim();
  if (!href) return subpageDefaultHref;
  if (href.startsWith('#')) return `/${href}`;
  return href;
}

export function normalizeFooterHref(raw: string, fallback: string, forSubpage = false): string {
  const s = (raw || '').trim();
  if (!s) return fallback;
  if (forSubpage && s.startsWith('#')) return `/${s}`;
  return s;
}

export interface BoslaEditorialLinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  linkId?: string;
  liveField?: string;
  i18nKey?: string;
  onAnchorClick?: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
  prefetch?: boolean;
}

/**
 * Shared editorial link renderer: automatically renders Next `<Link>` for internal paths,
 * `<a target="_blank" rel="noopener noreferrer">` for HTTPS external destinations,
 * and standard `<a>` for in-page `#anchors`, `mailto:`, and `tel:` destinations,
 * preserving identical styling, label text, and Live Editor link attributes.
 */
export function BoslaEditorialLink({
  href,
  linkId,
  liveField,
  i18nKey,
  onAnchorClick,
  onClick,
  prefetch,
  children,
  ...rest
}: BoslaEditorialLinkProps) {
  const cleanHref = (href || '/').trim() || '/';
  const isHttps = /^https?:\/\//i.test(cleanHref);
  const isMailOrTel = /^(mailto:|tel:)/i.test(cleanHref);
  const isAnchor = cleanHref.startsWith('#');

  const dataAttrs = {
    ...(linkId ? { 'data-bosla-link-id': linkId } : {}),
    ...(liveField ? { 'data-bosla-live-field': liveField } : {}),
    ...(i18nKey ? { 'data-bosla-i18n-key': i18nKey } : {}),
  };

  if (isHttps) {
    return (
      <a
        href={cleanHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onClick}
        {...dataAttrs}
        {...rest}
      >
        {children}
      </a>
    );
  }

  if (isMailOrTel) {
    return (
      <a href={cleanHref} onClick={onClick} {...dataAttrs} {...rest}>
        {children}
      </a>
    );
  }

  if (isAnchor) {
    return (
      <a
        href={cleanHref}
        onClick={(e) => {
          onAnchorClick?.(e, cleanHref);
          onClick?.(e);
        }}
        {...dataAttrs}
        {...rest}
      >
        {children}
      </a>
    );
  }

  return (
    <Link
      href={cleanHref}
      prefetch={prefetch}
      onClick={onClick}
      {...dataAttrs}
      {...rest}
    >
      {children}
    </Link>
  );
}

export { resolveEditorialHref };
