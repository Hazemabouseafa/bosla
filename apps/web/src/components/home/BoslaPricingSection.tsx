'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';

export interface HomepagePricingPlanItem {
  id: string;
  code: string;
  nameAr: string;
  nameEn?: string | null;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  interval: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL' | string;
  priceCents: number;
  currency: string;
  features?: string[];
  featuresEn?: string[];
  isFeatured?: boolean;
  badgeLabelAr?: string | null;
  badgeLabelEn?: string | null;
  coursesCount?: number;
  pathsCount?: number;
  diplomasCount?: number;
  autoRenewSupported?: boolean;
}

export function BoslaPricingSection({
  plans,
  badgeAr,
  titleAr,
  subtitleAr,
  featuredBadgeAr,
  ctaLabelAr,
  editorActive = false,
  onSelectSectionInEditor,
}: {
  plans: HomepagePricingPlanItem[];
  badgeAr?: string;
  titleAr?: string;
  subtitleAr?: string;
  featuredBadgeAr?: string;
  ctaLabelAr?: string;
  editorActive?: boolean;
  onSelectSectionInEditor?: () => void;
}) {
  const { user } = useAuth();
  const { locale: uiLocale, t, formatEgp, formatNumber } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const isEn = (editorContentLocale ?? uiLocale) === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const resolvedBadge = badgeAr?.trim() || t('pricing.badge');
  const resolvedTitle = titleAr?.trim() || t('pricing.title');
  const resolvedSubtitle = subtitleAr?.trim() || t('pricing.subtitle');
  const [intervalFilter, setIntervalFilter] = useState<'ALL' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('ALL');

  const hasMonthly = useMemo(
    () => plans.some((p) => p.interval === 'MONTHLY'),
    [plans],
  );
  const hasAnnual = useMemo(
    () => plans.some((p) => p.interval === 'ANNUAL'),
    [plans],
  );
  const hasQuarterly = plans.some(p => p.interval === 'QUARTERLY');
  const hasBothIntervals = [hasMonthly, hasQuarterly, hasAnnual].filter(Boolean).length > 1;

  const visiblePlans = useMemo(() => {
    if (!hasBothIntervals || intervalFilter === 'ALL') return plans;
    return plans.filter((p) => p.interval === intervalFilter);
  }, [hasBothIntervals, intervalFilter, plans]);

  if (!plans || plans.length === 0) {
    if (!editorActive) return null;
    return (
      <section
        id="pricing"
        data-testid="homepage-pricing-section"
        data-section-state="enabled-empty"
        onClick={onSelectSectionInEditor}
        style={{ backgroundColor: 'var(--bosla-color-blue-primary)' }}
        className="py-12 text-center text-[var(--bosla-color-ink)] border-y border-dashed border-[var(--bosla-home-border-strong)]"
      >
        <div className="mx-auto max-w-xl px-4 space-y-2">
          <p className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
            {isEn ? 'Section Enabled — No DB Plans Yet' : 'قسم مفعّل للعرض — لا توجد باقات عضوية منشورة حالياً'}
          </p>
          <p className="text-sm font-bold text-[var(--bosla-color-ink-muted)]">
            {isEn
              ? 'Publish active Membership Plans in Admin Console > Memberships & Plans to display them here automatically.'
              : 'أضف أو فعّل باقات العضوية من لوحة الإدارة ليظهر هذا القسم بالأسعار الحقيقية.'}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      id="pricing"
      data-testid="homepage-pricing-section"
      onClick={onSelectSectionInEditor}
      style={{
        backgroundColor: 'var(--bosla-color-blue-primary)',
        backgroundImage: 'var(--bosla-band-pricing)',
      }}
      className="relative overflow-hidden py-16 sm:py-20 text-[var(--bosla-color-ink)]"
    >
      {/* Subtle geometric concentric ring watermark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 800"
        className="pointer-events-none absolute -top-40 end-[-120px] h-[540px] w-[540px] opacity-20"
        fill="none"
      >
        <circle cx="400" cy="400" r="320" stroke="#D8CEFF" strokeWidth="1.5" strokeDasharray="8 12" />
        <circle cx="400" cy="400" r="220" stroke="#5E22DC" strokeWidth="1.4" />
      </svg>

      <div className="relative z-10 mx-auto max-w-[1320px] px-4 sm:px-8">
        <div className="mx-auto max-w-3xl text-center space-y-3.5">
          <p
            data-bosla-live-field="pricing.badge"
            className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]"
          >
            {resolvedBadge}
          </p>

          <h2
            data-bosla-live-field="pricing.title"
            className="text-[clamp(1.8rem,3.1vw,2.65rem)] font-black leading-[1.26] text-[var(--bosla-color-ink)] bosla-display-font"
          >
            {resolvedTitle}
          </h2>
          <p
            data-bosla-live-field="pricing.subtitle"
            className="text-sm sm:text-base leading-relaxed font-medium text-[var(--bosla-color-ink-muted)]"
          >
            {resolvedSubtitle}
          </p>

          {hasBothIntervals && (
            <div
              data-testid="homepage-pricing-interval-switcher"
              className="inline-flex flex-wrap justify-center items-center rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] p-1.5 mt-2 shadow-sm"
              role="tablist"
              aria-label={isEn ? 'Filter plans by billing interval' : 'تصفية الباقات حسب مدة الاشتراك'}
            >
              <button
                type="button"
                role="tab"
                aria-selected={intervalFilter === 'ALL'}
                data-testid="pricing-filter-all"
                onClick={(e) => {
                  e.stopPropagation();
                  setIntervalFilter('ALL');
                }}
                className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  intervalFilter === 'ALL'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)]'
                    : 'text-[var(--bosla-color-ink-muted)] hover:bg-[var(--bosla-color-surface-elevated)] hover:text-[var(--bosla-color-ink)]'
                }`}
              >
                {isEn ? 'All Plans' : 'جميع الباقات'}
              </button>
              {hasMonthly && (<button
                type="button"
                role="tab"
                aria-selected={intervalFilter === 'MONTHLY'}
                data-testid="pricing-filter-monthly"
                onClick={(e) => {
                  e.stopPropagation();
                  setIntervalFilter('MONTHLY');
                }}
                className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  intervalFilter === 'MONTHLY'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)]'
                    : 'text-[var(--bosla-color-ink-muted)] hover:bg-[var(--bosla-color-surface-elevated)] hover:text-[var(--bosla-color-ink)]'
                }`}
              >
                {isEn ? 'Monthly' : 'اشتراك شهري'}
              </button>)}
              {hasQuarterly && (<button
                type="button"
                role="tab"
                aria-selected={intervalFilter === 'QUARTERLY'}
                data-testid="pricing-filter-quarterly"
                onClick={(e) => {
                  e.stopPropagation();
                  setIntervalFilter('QUARTERLY');
                }}
                className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  intervalFilter === 'QUARTERLY'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)]'
                    : 'text-[var(--bosla-color-ink-muted)] hover:bg-[var(--bosla-color-surface-elevated)] hover:text-[var(--bosla-color-ink)]'
                }`}
              >
                {isEn ? 'Quarterly' : 'ربع سنوي'}
              </button>)}
              {hasAnnual && (<button
                type="button"
                role="tab"
                aria-selected={intervalFilter === 'ANNUAL'}
                data-testid="pricing-filter-annual"
                onClick={(e) => {
                  e.stopPropagation();
                  setIntervalFilter('ANNUAL');
                }}
                className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  intervalFilter === 'ANNUAL'
                    ? 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)]'
                    : 'text-[var(--bosla-color-ink-muted)] hover:bg-[var(--bosla-color-surface-elevated)] hover:text-[var(--bosla-color-ink)]'
                }`}
              >
                {isEn ? 'Annual' : 'اشتراك سنوي'}
              </button>)}
            </div>
          )}
        </div>

        {/* Plans Grid */}
        <div
          className={`mt-10 grid gap-6 ${
            visiblePlans.length === 1
              ? 'max-w-lg mx-auto'
              : visiblePlans.length === 2
              ? 'md:grid-cols-2 max-w-4xl mx-auto'
              : 'md:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {visiblePlans.map((plan) => {
            const isFeatured = Boolean(plan.isFeatured);
            const intervalLabel =
              plan.interval === 'QUARTERLY' ? (isEn ? 'Quarterly' : 'كل ٣ أشهر') : plan.interval === 'ANNUAL' ? (isEn ? 'Annual' : 'سنوياً') : isEn ? 'Monthly' : 'شهرياً';
            const targetPricingPath = `/pricing?plan=${encodeURIComponent(plan.id)}`;
            const ctaHref = user
              ? targetPricingPath
              : `/login?next=${encodeURIComponent(targetPricingPath)}`;

            const builtFeatures: string[] = [];
            if ((plan.coursesCount ?? 0) > 0 || (plan.pathsCount ?? 0) > 0) {
              if (isEn) {
                builtFeatures.push(
                  `Unlocks ${formatNumber(plan.coursesCount ?? 0)} applied courses${
                    (plan.pathsCount ?? 0) > 0
                      ? `, ${formatNumber(plan.pathsCount ?? 0)} learning paths`
                      : ''
                  }${
                    (plan.diplomasCount ?? 0) > 0
                      ? `, and ${formatNumber(plan.diplomasCount ?? 0)} diplomas`
                      : ''
                  }`,
                );
              } else {
                builtFeatures.push(
                  `تفتح ${formatNumber(plan.coursesCount ?? 0)} كورس تطبيقي${
                    (plan.pathsCount ?? 0) > 0
                      ? ` و${formatNumber(plan.pathsCount ?? 0)} مسار تخصصي`
                      : ''
                  }${
                    (plan.diplomasCount ?? 0) > 0
                      ? ` و${formatNumber(plan.diplomasCount ?? 0)} دبلومة`
                      : ''
                  }`,
                );
              }
            } else {
              builtFeatures.push(
                isEn
                  ? 'Full access to all included courses and learning paths'
                  : 'وصول كامل لجميع الكورسات والمسارات المشمولة بالباقة',
              );
            }
            const rawFeatures = isEn
              ? (Array.isArray(plan.featuresEn) && plan.featuresEn.length > 0 ? plan.featuresEn : plan.features)
              : plan.features;
            if (Array.isArray(rawFeatures) && rawFeatures.length > 0) {
              for (const f of rawFeatures) {
                if (typeof f === 'string' && f.trim()) {
                  builtFeatures.push(f.trim());
                }
              }
            } else {
              builtFeatures.push(
                isEn
                  ? 'Downloadable field checklists & QR-verified completion certificates'
                  : 'تحميل المرفقات والملفات التشغيلية والشهادات المعتمدة برمز تحقق QR',
                isEn
                  ? 'Full access to subscriber Q&A community with instructors'
                  : 'وصول لمجتمع المشتركين والأسئلة المباشرة مع المدربين',
              );
            }

            const planTitle = isEn ? plan.nameEn || plan.nameAr : plan.nameAr;
            const planDesc = isEn ? plan.descriptionEn || plan.descriptionAr : plan.descriptionAr;
            const featuredBadgeText = isEn
              ? plan.badgeLabelEn || plan.badgeLabelAr || featuredBadgeAr?.trim() || t('pricing.featuredLabel')
              : plan.badgeLabelAr || featuredBadgeAr?.trim() || t('pricing.featuredLabel');

            return (
              <div
                key={plan.id}
                data-testid={`homepage-pricing-plan-${plan.id}`}
                data-featured={isFeatured ? 'true' : 'false'}
                className={`relative flex flex-col justify-between rounded-3xl p-7 transition-all duration-200 ${
                  isFeatured
                    ? 'bosla-preserve-dark border-2 border-[var(--bosla-home-border-strong)] bg-[image:var(--bosla-gradient-purple)] text-[var(--bosla-color-white)] shadow-[0_26px_54px_-20px_rgba(94,34,220,0.45)]'
                    : 'border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)] shadow-[0_14px_32px_-24px_rgba(4,8,28,0.62)]'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold ${
                        isFeatured
                          ? 'border border-white/25 bg-white/15 text-[var(--bosla-color-white)]'
                          : 'border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] text-[var(--bosla-color-ink)]'
                      }`}
                    >
                      {plan.interval === 'QUARTERLY' ? (isEn ? 'Quarterly Membership' : 'عضوية ربع سنوية') : plan.interval === 'ANNUAL'
                        ? isEn
                          ? 'Annual Membership'
                          : 'عضوية سنوية'
                        : isEn
                          ? 'Monthly Membership'
                          : 'عضوية شهرية'}
                    </span>

                    {isFeatured && featuredBadgeText && (
                      <span
                        data-testid={`homepage-pricing-featured-badge-${plan.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--bosla-color-white)] px-3 py-1 text-xs font-extrabold text-[#3002A5] shadow-sm"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        {featuredBadgeText}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3
                      className={`text-xl font-black bosla-display-font ${
                        isFeatured ? 'text-[var(--bosla-color-white)]' : 'text-[var(--bosla-color-ink)]'
                      }`}
                    >
                      {planTitle}
                    </h3>
                    {planDesc && (
                      <p
                        className={`mt-1.5 text-xs sm:text-sm font-medium leading-relaxed ${
                          isFeatured ? 'text-[#EDE9FE]' : 'text-[var(--bosla-color-ink-muted)]'
                        }`}
                      >
                        {planDesc}
                      </p>
                    )}
                  </div>

                  {/* Crisp High-Contrast Price Block */}
                  <div
                    className={`rounded-2xl p-4 shadow-sm ${
                      isFeatured
                        ? 'bg-[var(--bosla-color-white)] text-[#0C1444]'
                        : 'border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)]/78 text-[var(--bosla-color-ink)]'
                    }`}
                  >
                    <div className="flex items-baseline gap-2" data-bosla-dynamic-source="membership-plan-price">
                      <span
                        className={`text-3xl font-black tabular-nums ${
                          isFeatured ? 'text-[#5E22DC]' : 'text-[var(--bosla-color-purple-ink)]'
                        }`}
                      >
                        {formatEgp(plan.priceCents)}
                      </span>
                      <span
                        className={`text-xs font-extrabold ${
                          isFeatured ? 'text-[#334155]' : 'text-[var(--bosla-color-ink-muted)]'
                        }`}
                      >
                        / {intervalLabel}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] font-bold ${
                        isFeatured ? 'text-[#475569]' : 'text-[var(--bosla-color-ink-muted)]'
                      }`}
                    >
                      {plan.autoRenewSupported
                        ? isEn
                          ? 'Optional auto-renewal supported'
                          : 'يدعم التجديد التلقائي الاختياري'
                        : isEn
                          ? 'Fixed-term plan — no unexpected auto-charges'
                          : 'اشتراك محدد المدة بدون سحب أو تجديد تلقائي'}
                    </p>
                  </div>

                  {/* Features List */}
                  <ul
                    className={`space-y-2.5 text-xs sm:text-sm font-semibold ${
                      isFeatured ? 'text-[var(--bosla-color-white)]' : 'text-[var(--bosla-color-ink)]'
                    }`}
                  >
                    {builtFeatures.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            isFeatured ? 'text-[#EDE9FE]' : 'text-[var(--bosla-color-purple-ink)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div
                  className={`mt-7 pt-4 space-y-2.5 border-t ${
                    isFeatured ? 'border-white/20' : 'border-[var(--bosla-home-divider)]'
                  }`}
                >
                  <Link
                    href={ctaHref}
                    data-testid={`homepage-pricing-cta-${plan.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold transition-colors shadow-sm ${
                      isFeatured
                        ? 'bg-[var(--bosla-color-white)] text-[#3002A5] hover:bg-[#EDEDFD]'
                        : 'bg-[var(--bosla-color-purple-royal)] text-[var(--bosla-color-white)] hover:bg-[var(--bosla-color-purple-support)]'
                    }`}
                  >
                    <span data-bosla-live-field="pricing.ctaLabel">
                      {ctaLabelAr?.trim() || t('pricing.subscribeCta')}
                    </span>
                    <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <div
                    className={`flex items-center justify-center gap-1.5 text-[11px] font-bold ${
                      isFeatured ? 'text-[#EDE9FE]' : 'text-[var(--bosla-color-ink-muted)]'
                    }`}
                  >
                    <ShieldCheck
                      className={`h-3.5 w-3.5 ${
                        isFeatured ? 'text-[var(--bosla-color-white)]' : 'text-[var(--bosla-color-success-bg)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span data-bosla-i18n-key="home.pricing.checkoutNotice">
                      {t('home.pricing.checkoutNotice')}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
