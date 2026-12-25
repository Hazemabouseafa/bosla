'use client';

import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

import React from 'react';
import styles from './AuthSplitLayout.module.css';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { SkeletonBlock } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';

export function AuthSplitLayout({
  title,
  titleKey,
  formTestId = 'auth-form-panel',
  visualTestId = 'auth-visual-panel',
  children,
}: {
  title: string;
  titleKey?: string;
  formTestId?: string;
  visualTestId?: string;
  children: React.ReactNode;
}) {
  const { dir, isEn, t } = useI18n();
  const { liveConfig } = useBoslaLiveTheme();
  const originalHero = '/images/homepage-threshold/hero-scene2-desktop.webp';
  const configuredHero = liveConfig?.pageHero?.imageUrl?.trim();
  const customHeroImage = visualTestId === 'login-visual-panel' && (!configuredHero || configuredHero === originalHero)
    ? '/images/brand/bosla-login-field.webp'
    : configuredHero || originalHero;
  const heroAlt =
    (isEn ? liveConfig?.pageHero?.altEn : liveConfig?.pageHero?.altAr) || t('auth.heroImgAlt');

  return (
    <PublicPageLayout>
      <section
        dir={dir}
        className="bosla-preserve-dark grid grid-cols-1 bg-[#0C1444] text-[#EDEDFD] lg:min-h-[calc(100dvh-4.25rem)] lg:grid-cols-[minmax(0,45%)_minmax(0,55%)]"
      >
        {/* Form workspace column (45% desktop on start edge: right in RTL, left in LTR) */}
        <div
          data-testid={formTestId}
          className={`order-2 flex flex-col justify-center bg-[#0C1444] px-5 py-6 sm:px-8 sm:py-9 lg:order-1 lg:px-10 lg:py-12 ${formTestId === 'login-form-panel' ? styles.compactLogin : ''}`}
        >
          <div className="mx-auto w-full max-w-[392px] space-y-5 sm:space-y-6">
            <div className="flex flex-col items-start gap-3">
              <BoslaBrandLogo alt={t('brand.logoAlt')} className="h-11 w-auto max-w-28 object-contain" />
              <h1
                data-bosla-i18n-key={titleKey}
                className="!text-2xl sm:!text-[1.75rem] font-bold text-white leading-snug tracking-normal"
              >
                {title}
              </h1>
            </div>

            {children}
          </div>
        </div>

        {/* Hero image column (55% desktop on end edge / compact top banner on mobile) */}
        <div
          data-testid={visualTestId}
          data-bosla-section="page"
          data-bosla-section-label={isEn ? 'Page Hero Artwork' : 'صورة الصفحة الجانبية'}
          className="order-1 relative overflow-clip bg-[#080F3A] h-36 min-h-[124px] max-h-[21dvh] sm:h-44 lg:order-2 lg:h-auto lg:max-h-none lg:min-h-full"
        >
          <img
            src={customHeroImage}
            alt={heroAlt}
            data-bosla-page-hero-image="true"
            width={2560}
            height={1440}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            className="h-full w-full object-cover object-[50%_20%] lg:object-[16%_24%]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[#0C1444] to-transparent lg:hidden"
          />
          <div
            aria-hidden="true"
            className={`pointer-events-none hidden lg:block absolute inset-y-0 start-0 w-24 ${
              isEn ? 'bg-gradient-to-r' : 'bg-gradient-to-l'
            } from-[#0C1444] via-[#0C1444]/40 to-transparent`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#080F3A]/80 to-transparent"
          />
        </div>
      </section>
    </PublicPageLayout>
  );
}

export function AuthSplitSkeleton() {
  const { dir } = useI18n();
  return (
    <PublicPageLayout>
      <div
        dir={dir}
        className="grid grid-cols-1 bg-[#0C1444] lg:min-h-[calc(100dvh-4.25rem)] lg:grid-cols-[minmax(0,45%)_minmax(0,55%)]"
      >
        <div className="order-2 flex items-center justify-center px-5 py-8 lg:order-1">
          <div className="w-full max-w-[392px] space-y-5">
            <SkeletonBlock className="h-10 w-10" />
            <SkeletonBlock className="h-9 w-40" />
            <SkeletonBlock className="h-11 w-full" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
            <SkeletonBlock className="h-12 w-full" />
          </div>
        </div>
        <SkeletonBlock className="order-1 h-36 sm:h-44 rounded-none lg:order-2 lg:h-auto lg:min-h-full" />
      </div>
    </PublicPageLayout>
  );
}
