'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ClipboardList,
  Clock3,
  GraduationCap,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { LiveI18nText } from '@/components/live-editor/LiveI18nText';
import { Badge, Card } from '@/components/ui/primitives';

export interface TeachJourneyStepItem {
  id: 'introduce' | 'track' | 'build';
  tabKey: string;
  badgeKey: string;
  titleKey: string;
  descKey: string;
  ctaHref: string;
  ctaLabel: string;
  ctaTestId: string;
  icon: 'introduce' | 'track' | 'build';
}

export function TeachStepsShowcase({
  ctaHref,
  ctaLabelKey,
  ctaFallback,
  resolveOverride,
}: {
  ctaHref: string;
  ctaLabelKey: string;
  ctaFallback?: string;
  resolveOverride: (key: string) => string | null;
}) {
  const { locale, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const activeLocale = editorContentLocale ?? locale;
  const isEn = activeLocale === 'en';
  const isRtl = activeLocale !== 'en';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;
  const headingId = useId();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelRefs = useRef<Array<HTMLDivElement | null>>([]);

  const steps: TeachJourneyStepItem[] = [
    {
      id: 'introduce',
      tabKey: 'teachingPage.step1Tab',
      badgeKey: 'teachingPage.step1Badge',
      titleKey: 'teachingPage.step1Title',
      descKey: 'teachingPage.step1Desc',
      ctaHref,
      ctaLabel: t(ctaLabelKey, undefined, ctaFallback),
      ctaTestId: 'teach-step1-cta',
      icon: 'introduce',
    },
    {
      id: 'track',
      tabKey: 'teachingPage.step2Tab',
      badgeKey: 'teachingPage.step2Badge',
      titleKey: 'teachingPage.step2Title',
      descKey: 'teachingPage.step2Desc',
      ctaHref,
      ctaLabel: t(ctaLabelKey, undefined, ctaFallback),
      ctaTestId: 'teach-step2-cta',
      icon: 'track',
    },
    {
      id: 'build',
      tabKey: 'teachingPage.step3Tab',
      badgeKey: 'teachingPage.step3Badge',
      titleKey: 'teachingPage.step3Title',
      descKey: 'teachingPage.step3Desc',
      ctaHref: ctaHref === '/instructor' ? '/instructor' : '/login?portal=instructor',
      ctaLabel:
        ctaHref === '/instructor'
          ? t('teachingPage.approvedCta')
          : t('teachingPage.heroSecondaryLogin'),
      ctaTestId: 'teach-step3-cta',
      icon: 'build',
    },
  ];

  // Sync tab selection when find-in-page reveals a collapsed tabpanel via beforematch
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    panelRefs.current.forEach((panelEl, idx) => {
      if (!panelEl) return;
      const onBeforeMatch = () => {
        setSelectedIndex(idx);
      };
      panelEl.addEventListener('beforematch', onBeforeMatch as EventListener);
      cleanups.push(() =>
        panelEl.removeEventListener('beforematch', onBeforeMatch as EventListener),
      );
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  const renderIcon = (kind: TeachJourneyStepItem['icon']) => {
    if (kind === 'introduce') return <ClipboardList className="h-5 w-5" aria-hidden="true" />;
    if (kind === 'track') return <Clock3 className="h-5 w-5" aria-hidden="true" />;
    return <GraduationCap className="h-5 w-5" aria-hidden="true" />;
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const nextDelta = isRtl ? -1 : 1;
    let targetIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      targetIdx = (idx + nextDelta + steps.length) % steps.length;
    } else if (e.key === 'ArrowLeft') {
      targetIdx = (idx - nextDelta + steps.length) % steps.length;
    } else if (e.key === 'Home') {
      targetIdx = 0;
    } else if (e.key === 'End') {
      targetIdx = steps.length - 1;
    }
    if (targetIdx !== null) {
      e.preventDefault();
      setSelectedIndex(targetIdx);
      tabRefs.current[targetIdx]?.focus();
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20"
      data-testid="teach-journey-section"
    >
      <div className="max-w-3xl space-y-3 mb-8 sm:mb-10">
        <Badge tone="purple">
          <LiveI18nText
            k="teachingPage.journeyBadge"
            overrideText={resolveOverride('teachingPage.journeyBadge')}
          />
        </Badge>
        <h2
          id={headingId}
          className="text-2xl sm:text-3xl font-bold text-[#EEF0FF] bosla-display-font"
        >
          <LiveI18nText
            k="teachingPage.journeyTitle"
            overrideText={resolveOverride('teachingPage.journeyTitle')}
          />
        </h2>
        <p className="text-sm sm:text-base leading-[1.75] text-[#C2C9EC]">
          <LiveI18nText
            k="teachingPage.journeySubtitle"
            overrideText={resolveOverride('teachingPage.journeySubtitle')}
          />
        </p>
      </div>

      {/* Desktop: Interactive Accessible Tablist + Tabpanels */}
      <div className="hidden md:block">
        <div
          role="tablist"
          aria-labelledby={headingId}
          className="flex flex-nowrap overflow-x-auto border-b border-[#22307A] gap-1"
        >
          {steps.map((step, idx) => {
            const isSelected = selectedIndex === idx;
            const tabId = `teach-step-tab-${step.id}`;
            return (
              <button
                key={step.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={tabId}
                type="button"
                role="tab"
                data-testid={`teach-desktop-tab-${step.id}`}
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setSelectedIndex(idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="bosla-teach-tab relative flex-none min-h-[48px] inline-flex items-center gap-2.5 px-5 py-3 text-sm font-bold text-bosla-muted aria-selected:text-bosla-ink hover:text-bosla-ink transition-colors duration-150 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold tabular-nums border ${
                    isSelected
                      ? 'border-[#8C68FF] bg-[#5E22DC] text-white'
                      : 'border-[#22307A] bg-[#0B1440] text-[#A9B1E0]'
                  }`}
                >
                  {idx + 1}
                </span>
                <LiveI18nText
                  k={step.tabKey}
                  overrideText={resolveOverride(step.tabKey)}
                />
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid">
          {steps.map((step, idx) => {
            const isSelected = selectedIndex === idx;
            return (
              <div
                key={step.id}
                ref={(el) => {
                  panelRefs.current[idx] = el;
                }}
                role="tabpanel"
                aria-labelledby={`teach-step-tab-${step.id}`}
                hidden={!isSelected}
                tabIndex={isSelected ? 0 : undefined}
                data-testid={`teach-desktop-panel-${step.id}`}
                className="col-start-1 row-start-1"
              >
                {/* All visual spacing, border & surface live on inner child wrapper so hidden state stays zero-footprint */}
                <Card className="p-6 sm:p-8 border-[#22307A] bg-[#0F1A4A] transition-opacity duration-200 motion-reduce:transition-none">
                  <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
                    <div className="lg:col-span-8 space-y-4">
                      <span className="inline-flex items-center gap-2 rounded-full border border-[#8CA2FF]/30 bg-[#0B1440] px-3 py-1 text-xs font-bold text-[#8CA2FF]">
                        {renderIcon(step.icon)}
                        <LiveI18nText
                          k={step.badgeKey}
                          overrideText={resolveOverride(step.badgeKey)}
                        />
                      </span>
                      <h3 className="text-xl sm:text-2xl font-bold text-bosla-ink leading-snug">
                        <LiveI18nText
                          k={step.titleKey}
                          overrideText={resolveOverride(step.titleKey)}
                        />
                      </h3>
                      <p className="text-sm sm:text-base leading-[1.8] text-[#C2C9EC]">
                        <LiveI18nText
                          k={step.descKey}
                          overrideText={resolveOverride(step.descKey)}
                        />
                      </p>
                      <div className="pt-1">
                        <Link
                          href={step.ctaHref}
                          data-testid={step.ctaTestId}
                          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#8CA2FF]/45 bg-[#0B1440] px-4 py-2 text-xs sm:text-sm font-semibold text-[#EEF0FF] hover:bg-[#18266E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C68FF]"
                        >
                          <span>{step.ctaLabel}</span>
                          <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                    <div className="lg:col-span-4 rounded-2xl border border-[#22307A] bg-[#0B1440] p-5 space-y-2.5">
                      <p className="text-xs font-bold text-[#8CA2FF]">
                        {isEn ? 'Governance & Quality Note' : 'ملاحظة الحوكمة والجودة'}
                      </p>
                      <p className="text-xs sm:text-sm leading-relaxed text-[#C2C9EC]">
                        {step.id === 'introduce'
                          ? isEn
                            ? 'Intent to apply as an instructor is preserved through registration, WhatsApp/Passkey verification, and Google Sign-In.'
                            : 'تُحفظ نية التقديم كمدرب تلقائيًا خلال التسجيل والتحقق المعتاد وحتى عند استخدام Google، وتعود للنموذج مباشرة.'
                          : step.id === 'track'
                            ? isEn
                              ? 'Instructor privileges stay disabled while pending; only SUPER_ADMIN approves or requests revisions.'
                              : 'صلاحية المدرب تُفعّل فقط بقرار المدير الأعلى (SUPER_ADMIN) مع بقاء حساب المتدرب واشتراكاته كما هي.'
                            : isEn
                              ? 'Course drafts undergo an independent editorial review queue before appearing in the public catalog.'
                              : 'بعد اعتمادك كمدرب، تمر كل دورة بمراجعة نشر تحريرية مستقلة قبل إتاحتها للدارسين.'}
                      </p>
                    </div>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile: Expandable native <details> accordion without headings inside <summary> */}
      <div className="space-y-3 md:hidden" data-testid="teach-mobile-accordion">
        {steps.map((step, idx) => (
          <details
            key={step.id}
            open={idx === 0}
            data-testid={`teach-mobile-step-${step.id}`}
            className="bosla-teach-details rounded-2xl border border-[#22307A] bg-[#0F1A4A] overflow-hidden"
          >
            <summary className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-3.5 text-sm font-bold text-bosla-ink cursor-pointer select-none hover:bg-bosla-surfaceHover">
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E22DC] text-xs font-extrabold tabular-nums text-white"
                >
                  {idx + 1}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="bosla-teach-chevron h-4 w-4 shrink-0 text-[#8CA2FF]"
                />
                <span className="truncate">
                  <LiveI18nText
                    k={step.tabKey}
                    overrideText={resolveOverride(step.tabKey)}
                  />
                </span>
              </span>
            </summary>
            <div className="border-t border-[#22307A]/80 px-4 py-4 space-y-3 bg-[#0B1440]/70">
              <p className="text-xs font-bold text-[#8CA2FF] flex items-center gap-1.5">
                {renderIcon(step.icon)}
                <LiveI18nText
                  k={step.badgeKey}
                  overrideText={resolveOverride(step.badgeKey)}
                />
              </p>
              <h3 className="text-base font-bold text-bosla-ink leading-snug">
                <LiveI18nText
                  k={step.titleKey}
                  overrideText={resolveOverride(step.titleKey)}
                />
              </h3>
              <p className="text-sm leading-[1.75] text-[#C2C9EC]">
                <LiveI18nText
                  k={step.descKey}
                  overrideText={resolveOverride(step.descKey)}
                />
              </p>
              <Link
                href={step.ctaHref}
                className="mt-1 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#8CA2FF]/45 bg-[#0F1A4A] px-3.5 py-2 text-xs font-semibold text-[#EEF0FF] hover:bg-[#18266E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C68FF]"
              >
                <span>{step.ctaLabel}</span>
                <ArrowIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
