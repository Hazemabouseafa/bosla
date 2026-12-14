'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

const defaultLogo = '/images/brand/bosla-logo.webp';
const BrandContext = createContext(defaultLogo);

export function BoslaBrandProvider({ logoUrl, children }: { logoUrl?: string | null; children: ReactNode }) {
  return <BrandContext.Provider value={logoUrl || defaultLogo}>{children}</BrandContext.Provider>;
}

export function BoslaBrandLogo({
  className = 'h-11 w-auto max-w-32 object-contain',
  alt = 'BOSLA Academy',
  onDark = false,
}: {
  className?: string;
  alt?: string;
  onDark?: boolean;
}) {
  const logo = useContext(BrandContext);
  const [failedLogo, setFailedLogo] = useState<string>();
  const src = failedLogo === logo ? defaultLogo : logo;
  return (
    <img
      src={src}
      onError={() => setFailedLogo(logo)}
      alt={alt}
      className={
        'bosla-brand-logo ' +
        className +
        (src === defaultLogo ? ' bosla-default-brand-logo' : '') +
        (onDark ? ' bosla-brand-on-dark' : '')
      }
    />
  );
}

export function BoslaPreloader() {
  return (
    <div aria-hidden="true" className="bosla-preloader fixed inset-0 z-[10000] grid place-items-center bg-[var(--bosla-navy-deep,#080F3A)]"
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        document.documentElement.setAttribute('data-bosla-intro-seen', '');
        try { sessionStorage.setItem('bosla-intro-seen', '1'); } catch { /* Storage disabled. */ }
      }}>
      <BoslaBrandLogo onDark alt="" className="h-24 w-24 animate-[spin_2s_ease-in-out_1] object-contain" />
    </div>
  );
}
