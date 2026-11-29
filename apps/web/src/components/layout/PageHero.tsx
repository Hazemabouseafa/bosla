import React from 'react';

export function PageHero({
  badge,
  title,
  highlight,
  subtitle,
  align = 'start',
}: {
  badge: string;
  title: string;
  highlight?: string;
  subtitle: string;
  align?: 'start' | 'center';
}) {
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
            {badge}
          </p>
          <h1 className="hero-seq-2 text-3xl font-bold leading-[1.42] text-bosla-ink sm:text-4xl lg:text-5xl bosla-display-font">
            {title}{' '}
            {highlight && (
              <span className="text-bosla-tealText">{highlight}</span>
            )}
          </h1>
          <p className="hero-seq-3 text-base leading-[1.75] text-bosla-muted">
            {subtitle}
          </p>
        </div>
      </div>
    </section>
  );
}
