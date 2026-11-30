'use client';

import React from 'react';
import { useI18n } from '@/i18n/I18nProvider';

export function PageHero({
  badge,
  badgeKey,
  title,
  titleKey,
  highlight,
  highlightKey,
  subtitle,
  subtitleKey,
  align = 'start',
}: {
  badge?: React.ReactNode;
  badgeKey?: string;
  title?: React.ReactNode;
  titleKey?: string;
  highlight?: React.ReactNode;
  highlightKey?: string;
  subtitle?: React.ReactNode;
  subtitleKey?: string;
  align?: 'start' | 'center';
}) {
  const { t } = useI18n();
  const renderedBadge = badgeKey ? (
    <span data-bosla-i18n-key={badgeKey}>
      {t(badgeKey, undefined, typeof badge === 'string' ? badge : undefined)}
    </span>
  ) : (
    badge
  );
  const renderedTitle = titleKey ? (
    <span data-bosla-i18n-key={titleKey}>
      {t(titleKey, undefined, typeof title === 'string' ? title : undefined)}
    </span>
  ) : (
    title
  );
  const renderedHighlight = highlightKey ? (
    <span data-bosla-i18n-key={highlightKey} className="text-bosla-tealText">
      {t(highlightKey, undefined, typeof highlight === 'string' ? highlight : undefined)}
    </span>
  ) : highlight ? (
    <span className="text-bosla-tealText">{highlight}</span>
  ) : null;
  const renderedSubtitle = subtitleKey ? (
    <span data-bosla-i18n-key={subtitleKey}>
      {t(subtitleKey, undefined, typeof subtitle === 'string' ? subtitle : undefined)}
    </span>
  ) : (
    subtitle
  );

  return (
    <section className="relative overflow-hidden border-b border-bosla-line bg-bosla-deep py-12 text-bosla-ink sm:py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-bosla-purple"
      />
      <div
        className={`relative mx-auto max-w-7xl px-4 sm:px-6 ${
          align === 'center' ? 'text-center' : ''
        }`}
      >
        <div
          className="mx-auto max-w-3xl space-y-3"
          style={align === 'start' ? { marginInlineStart: 0 } : undefined}
        >
          <p className="hero-seq-1 text-xs sm:text-sm font-semibold text-bosla-tealText">
            {renderedBadge}
          </p>
          <h1 className="hero-seq-2 text-3xl font-bold leading-[1.42] text-bosla-ink sm:text-4xl lg:text-5xl bosla-display-font">
            {renderedTitle} {renderedHighlight}
          </h1>
          <p className="hero-seq-3 text-base leading-[1.75] text-bosla-muted">
            {renderedSubtitle}
          </p>
        </div>
      </div>
    </section>
  );
}
