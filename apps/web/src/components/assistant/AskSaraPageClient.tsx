'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, ExternalLink, Lock, MessageCircle, Sparkles } from 'lucide-react';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { useMuseAssistant } from '@/lib/useMuseAssistant';
import { useI18n } from '@/i18n/I18nProvider';
import { Button } from '@/components/ui/primitives';

export function AskSaraPageClient({
  initialAssistant,
}: {
  initialAssistant?: {
    enabled?: boolean;
    buttonLabelAr?: string;
    buttonLabelEn?: string;
    pageTitleAr?: string;
    pageTitleEn?: string;
    museUrl?: string;
    displayMode?: 'NEW_TAB' | 'EMBED';
  } | null;
}) {
  const { locale, isEn, t } = useI18n();
  const live = useMuseAssistant();
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;

  const pageTitle =
    live.pageTitle ||
    (isEn
      ? initialAssistant?.pageTitleEn || initialAssistant?.pageTitleAr || 'Ask Sara'
      : initialAssistant?.pageTitleAr || 'اسأل سارة');
  const enabled = live.enabled;
  const museUrl = live.museUrl;
  const displayMode = live.displayMode;

  useEffect(() => {
    if (typeof document !== 'undefined' && pageTitle) {
      document.title = isEn
        ? `${pageTitle} | BOSLA Academy`
        : `${pageTitle} | أكاديمية بوصلة`;
    }
  }, [isEn, pageTitle]);

  return (
    <PublicPageLayout>
      <div
        data-bosla-section="assistant"
        data-bosla-section-label={isEn ? 'Ask Sara (Muse AI)' : 'مساعد اسأل سارة'}
        className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8"
      >
        {/* Minimal themed BOSLA header strip: Page title + permanent New Tab link */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#8CA2FF]/20 bg-[#0F1A4A]/90 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C084FC]/35 bg-[#6B21A8]/25 text-[#E9D5FF]"
              aria-hidden="true"
            >
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1
                data-testid="ask-sara-page-title"
                data-bosla-live-field="assistant.pageTitle"
                className="text-lg sm:text-2xl font-extrabold text-[#EEF0FF] tracking-tight"
              >
                {pageTitle}
              </h1>
              <p className="text-xs text-[#A9B1E0]">
                {locale === 'en' ? 'BOSLA Academy • Muse AI Assistant' : 'أكاديمية بوصلة • المساعد الذكي على Muse'}
              </p>
            </div>
          </div>

          {enabled && (
            <a
              href={museUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              data-testid="ask-sara-open-new-tab"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#6B21A8] px-4 py-2 text-xs sm:text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#7E22CE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C084FC]"
            >
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('assistant.openInNewTab')}</span>
            </a>
          )}
        </header>

        {/* Case A: Assistant disabled in active language -> NEVER mount iframe */}
        {!enabled && (
          <section
            data-testid="ask-sara-disabled-state"
            role="status"
            className="rounded-2xl border border-[#8CA2FF]/20 bg-[#0F1A4A]/85 p-6 sm:p-10 text-center space-y-4"
          >
            <span
              className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#8CA2FF]/25 bg-[#080F3A] text-[#A9B1E0]"
              aria-hidden="true"
            >
              <Lock className="h-6 w-6" />
            </span>
            <h2 className="text-lg font-extrabold text-[#EEF0FF]">
              {t('assistant.unavailableTitle')}
            </h2>
            <p className="mx-auto max-w-md text-sm text-[#A9B1E0]">
              {t('assistant.unavailableDesc')}
            </p>
            <div className="pt-2">
              <Link href="/">
                <Button variant="primary" size="md">
                  <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                  <span>{t('assistant.backHome')}</span>
                </Button>
              </Link>
            </div>
          </section>
        )}

        {/* Case B: Enabled + Embedded mode inside BOSLA page -> Lazy iframe only here */}
        {enabled && displayMode === 'EMBED' && (
          <section aria-label={pageTitle} className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-[#8CA2FF]/25 bg-[#0B1440] shadow-xl">
              <iframe
                data-testid="ask-sara-iframe"
                title={t('assistant.iframeTitle')}
                src={museUrl}
                referrerPolicy="no-referrer"
                allow="clipboard-read; clipboard-write"
                className="block w-full h-[calc(100dvh-15rem)] min-h-[460px] max-h-[820px] border-0 bg-[#0B1440]"
              />
            </div>
            <p className="text-xs text-[#A9B1E0] leading-relaxed">
              {t('assistant.embedBlockedHint')}
            </p>
          </section>
        )}

        {/* Case C: Enabled + Direct External Tab mode (default when Muse /s/ blocks framing) */}
        {enabled && displayMode === 'NEW_TAB' && (
          <section
            data-testid="ask-sara-direct-launch"
            className="rounded-2xl border border-[#8CA2FF]/20 bg-[#0F1A4A]/90 p-6 sm:p-10 text-center space-y-5"
          >
            <span
              className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C084FC]/35 bg-[#6B21A8]/25 text-[#E9D5FF]"
              aria-hidden="true"
            >
              <MessageCircle className="h-7 w-7" />
            </span>
            <div className="space-y-2">
              <h2 className="text-xl font-extrabold text-[#EEF0FF]">{pageTitle}</h2>
              <p className="mx-auto max-w-lg text-sm leading-relaxed text-[#A9B1E0]">
                {t('assistant.newTabSubtitle')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <a
                href={museUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#6B21A8] px-6 py-3 text-sm font-extrabold text-white shadow-md transition-colors hover:bg-[#7E22CE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C084FC]"
              >
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('assistant.openInNewTab')}</span>
              </a>
              <Link
                href="/courses"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#8CA2FF]/25 bg-[#080F3A] px-5 py-3 text-sm font-bold text-[#EEF0FF] transition-colors hover:border-[#C084FC]"
              >
                <span>{t('nav.courses')}</span>
              </Link>
            </div>
          </section>
        )}

        {/* Privacy transparency note */}
        <p className="text-center text-[11px] text-[#A9B1E0]/85 leading-relaxed">
          {t('assistant.privacyNote')}
        </p>
      </div>
    </PublicPageLayout>
  );
}
