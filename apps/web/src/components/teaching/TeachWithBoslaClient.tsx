'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { LiveI18nText } from '@/components/live-editor/LiveI18nText';
import { TeachStepsShowcase } from '@/components/teaching/TeachStepsShowcase';
import { Badge, Card } from '@/components/ui/primitives';

export interface TeachPageInstructorPreview {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  headlineAr: string | null;
  headlineEn: string | null;
  publishedCoursesCount: number;
}

export interface TeachPageHeroInitial {
  imageUrl?: string;
  altAr?: string;
  altEn?: string;
  focalX?: number;
  focalY?: number;
}

interface ApplicationStatusSummary {
  isAlreadyInstructor: boolean;
  application: {
    id: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    submittedAt: string;
    rejectionReason?: string | null;
    reviewedAt?: string | null;
  } | null;
}

const DEFAULT_TEACH_HERO_IMAGE = '/images/teaching/teach-hero-field.webp';

export function TeachWithBoslaClient({
  initialPageHero,
  initialTextOverrides,
  stats,
  featuredInstructors,
}: {
  initialPageHero: TeachPageHeroInitial | null;
  initialTextOverrides: Record<string, string> | null;
  stats: {
    instructorsCount: number;
    coursesCount: number;
    categoriesCount: number;
  };
  featuredInstructors: TeachPageInstructorPreview[];
}) {
  const { user, isLoading: authLoading, requiresPasskeyEnrollment } = useAuth();
  const { locale, t, formatNumber, formatDate } = useI18n();
  useI18nScopes(['public']);
  const { liveConfig, editorContentLocale } = useBoslaLiveTheme();

  const [serverAppState, setServerAppState] = useState<ApplicationStatusSummary | null>(null);
  const [appLoading, setAppLoading] = useState(false);

  const activeLocale = editorContentLocale ?? locale;
  const isEn = activeLocale === 'en';
  const isRtl = activeLocale !== 'en';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;
  const isSsrSameLocale = !editorContentLocale || editorContentLocale === locale;

  useEffect(() => {
    if (authLoading) return;
    if (!user || requiresPasskeyEnrollment) {
      setServerAppState(null);
      setAppLoading(false);
      return;
    }

    let cancelled = false;
    setAppLoading(true);
    apiFetch<ApplicationStatusSummary>('/instructor-applications/me')
      .then((res) => {
        if (!cancelled) {
          setServerAppState({
            isAlreadyInstructor: Boolean(res?.isAlreadyInstructor),
            application: res?.application ?? null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          const allRoles = new Set([user.role, ...(user.roles || [])]);
          setServerAppState({
            isAlreadyInstructor: allRoles.has('INSTRUCTOR'),
            application: null,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setAppLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, requiresPasskeyEnrollment]);

  const resolveOverride = (key: string): string | null => {
    if (liveConfig) {
      const fromLive = liveConfig.textOverrides?.[key] ?? liveConfig.sharedTextOverrides?.[key];
      if (typeof fromLive === 'string' && fromLive.trim()) return fromLive;
    }
    if (isSsrSameLocale) {
      const ssrVal = initialTextOverrides?.[key];
      return typeof ssrVal === 'string' && ssrVal.trim() ? ssrVal : null;
    }
    return null;
  };

  // Resolve Hero photograph & focal crop cleanly between published/SSR pageHero & active Live Editor preview
  const livePageHero = (
    liveConfig?.pageHero ?? (isSsrSameLocale ? initialPageHero : null) ?? {}
  ) as TeachPageHeroInitial;
  const heroImageUrl =
    (typeof livePageHero.imageUrl === 'string' && livePageHero.imageUrl.trim()) ||
    DEFAULT_TEACH_HERO_IMAGE;
  const heroImageAlt =
    (activeLocale === 'en'
      ? livePageHero.altEn || livePageHero.altAr
      : livePageHero.altAr || livePageHero.altEn) ||
    resolveOverride('teachingPage.heroImageAlt') ||
    t('teachingPage.heroImageAlt');
  const focalX =
    typeof livePageHero.focalX === 'number' && Number.isFinite(livePageHero.focalX)
      ? Math.max(0, Math.min(100, livePageHero.focalX))
      : 50;
  const focalY =
    typeof livePageHero.focalY === 'number' && Number.isFinite(livePageHero.focalY)
      ? Math.max(0, Math.min(100, livePageHero.focalY))
      : 20;

  // Compute server-backed action state (preserved even if button text is customized in Live Editor)
  const roleSet = user ? new Set([user.role, ...(user.roles || [])]) : new Set<string>();
  const isInstructorRole = Boolean(
    serverAppState?.isAlreadyInstructor || roleSet.has('INSTRUCTOR'),
  );
  const appStatus = serverAppState?.application?.status ?? null;

  let heroCtaHref = '/register?track=instructor';
  let heroCtaLabelKey = 'teachingPage.heroPrimaryCta';
  let closingCtaLabelKey = 'teachingPage.closingCta';
  let statusNotice: {
    tone: 'warning' | 'danger' | 'success';
    key: string;
    detail?: string | null;
  } | null = null;

  if (user && requiresPasskeyEnrollment) {
    heroCtaHref = '/security/passkey-setup?next=%2Fapply-instructor';
    heroCtaLabelKey = 'teachingPage.heroPrimaryCta';
    closingCtaLabelKey = 'teachingPage.closingCta';
  } else if (user) {
    if (isInstructorRole || appStatus === 'APPROVED') {
      heroCtaHref = '/instructor';
      heroCtaLabelKey = 'teachingPage.approvedCta';
      closingCtaLabelKey = 'teachingPage.approvedCta';
      statusNotice = { tone: 'success', key: 'teachingPage.approvedHint' };
    } else if (appStatus === 'PENDING') {
      heroCtaHref = '/apply-instructor';
      heroCtaLabelKey = 'teachingPage.pendingCta';
      closingCtaLabelKey = 'teachingPage.pendingCta';
      statusNotice = {
        tone: 'warning',
        key: 'teachingPage.pendingHint',
        detail: serverAppState?.application?.submittedAt
          ? `${t('instructorApply.submittedAtLabel')}: ${formatDate(serverAppState.application.submittedAt)}`
          : null,
      };
    } else if (appStatus === 'REJECTED') {
      heroCtaHref = '/apply-instructor';
      heroCtaLabelKey = 'teachingPage.rejectedCta';
      closingCtaLabelKey = 'teachingPage.rejectedCta';
      statusNotice = {
        tone: 'danger',
        key: 'teachingPage.rejectedHint',
        detail: serverAppState?.application?.rejectionReason || null,
      };
    } else {
      // Signed-in regular user with no instructor application yet opens form directly
      heroCtaHref = '/apply-instructor';
      heroCtaLabelKey = 'teachingPage.heroPrimaryCta';
      closingCtaLabelKey = 'teachingPage.closingCta';
    }
  }

  const topics = [
    {
      id: 'flock',
      titleKey: 'teachingPage.topic1Title',
      descKey: 'teachingPage.topic1Desc',
      icon: <BarChart3 className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'feed',
      titleKey: 'teachingPage.topic2Title',
      descKey: 'teachingPage.topic2Desc',
      icon: <ClipboardCheck className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'sales',
      titleKey: 'teachingPage.topic3Title',
      descKey: 'teachingPage.topic3Desc',
      icon: <Users className="h-5 w-5" aria-hidden="true" />,
    },
    {
      id: 'biosecurity',
      titleKey: 'teachingPage.topic4Title',
      descKey: 'teachingPage.topic4Desc',
      icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />,
    },
  ];

  const heroPrimaryText = resolveOverride(heroCtaLabelKey) ?? t(heroCtaLabelKey);
  const closingPrimaryText = resolveOverride(closingCtaLabelKey) ?? t(closingCtaLabelKey);

  return (
    <PublicPageLayout>
      <div dir={isRtl ? 'rtl' : 'ltr'} lang={activeLocale}>
      {/* 1. HERO: Text first in DOM (Right in AR RTL, Left in EN LTR, First on Mobile) + Wide Field Photo */}
      <section
        className="relative overflow-hidden border-b border-[#22307A] bg-[#0B1440]"
        data-testid="teach-hero-section"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#5E22DC]"
        />
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:py-20">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
            {/* Copy + State-Driven CTA Block */}
            <div className="lg:col-span-6 space-y-5">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#8CA2FF]/35 bg-[#142660] px-3.5 py-1 text-xs font-bold text-[#D8CEFF]">
                <LiveI18nText
                  k="teachingPage.heroBadge"
                  overrideText={resolveOverride('teachingPage.heroBadge')}
                />
              </p>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold leading-[1.35] text-bosla-ink bosla-display-font">
                <LiveI18nText
                  k="teachingPage.heroTitle"
                  overrideText={resolveOverride('teachingPage.heroTitle')}
                />
              </h1>

              <p className="text-base sm:text-lg leading-[1.8] text-[#C2C9EC] max-w-2xl">
                <LiveI18nText
                  k="teachingPage.heroSubtitle"
                  overrideText={resolveOverride('teachingPage.heroSubtitle')}
                />
              </p>

              {statusNotice && (
                <div
                  role="status"
                  data-testid="teach-account-status-banner"
                  className={`rounded-xl border px-4 py-3 text-xs sm:text-sm space-y-1 ${
                    statusNotice.tone === 'success'
                      ? 'border-[#77E2B5]/40 bg-[#77E2B5]/10 text-[#77E2B5]'
                      : statusNotice.tone === 'danger'
                        ? 'border-[#FF9CAA]/45 bg-[#FF9CAA]/12 text-[#FF9CAA]'
                        : 'border-bosla-warning/45 bg-bosla-warning/10 text-bosla-warning'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {statusNotice.tone === 'success' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : statusNotice.tone === 'danger' ? (
                      <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <LiveI18nText
                      k={statusNotice.key}
                      overrideText={resolveOverride(statusNotice.key)}
                    />
                  </div>
                  {statusNotice.detail && (
                    <p className="text-xs text-bosla-ink/90 leading-relaxed">
                      {statusNotice.detail}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  href={heroCtaHref}
                  data-testid="teach-hero-primary-cta"
                  data-state-href={heroCtaHref}
                  aria-busy={appLoading || undefined}
                  className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg bg-[#5E22DC] hover:bg-[#4A17B8] px-7 py-3 text-base font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_12px_28px_-10px_rgba(94,34,220,0.75)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C68FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1440]"
                >
                  <LiveI18nText
                    k={heroCtaLabelKey}
                    overrideText={heroPrimaryText}
                  />
                  <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                </Link>

                <Link
                  href={
                    isInstructorRole
                      ? '/instructor'
                      : user
                        ? '/apply-instructor'
                        : '/login?portal=instructor'
                  }
                  data-testid="teach-hero-secondary-login"
                  className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-[#D8CEFF] underline decoration-[#8CA2FF]/60 underline-offset-4 hover:text-bosla-ink transition-colors duration-150"
                >
                  <LiveI18nText
                    k="teachingPage.heroSecondaryLogin"
                    overrideText={resolveOverride('teachingPage.heroSecondaryLogin')}
                  />
                </Link>
              </div>
            </div>

            {/* Wide Documentary Field Training Photograph */}
            <div className="lg:col-span-6">
              <div
                data-bosla-page-hero-image="true"
                className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#8CA2FF]/25 bg-[#070D2B] shadow-[0_24px_56px_-18px_rgba(3,7,28,0.8)]"
              >
                <img
                  src={heroImageUrl}
                  alt={heroImageAlt}
                  width={1376}
                  height={768}
                  fetchPriority="high"
                  data-bosla-page-hero-image="true"
                  data-testid="teach-hero-photo"
                  className="h-full w-full object-cover"
                  style={{ objectPosition: `${focalX}% ${focalY}%` }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0B1440]/60 to-transparent"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. TOPIC INSPIRATION: "إيه اللي ممكن تدرّسه؟" */}
      <section
        aria-labelledby="teach-topics-heading"
        className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18 border-b border-[#22307A]/60"
        data-testid="teach-topics-section"
      >
        <div className="max-w-3xl space-y-3 mb-8 sm:mb-10">
          <Badge tone="info">
            <LiveI18nText
              k="teachingPage.topicsBadge"
              overrideText={resolveOverride('teachingPage.topicsBadge')}
            />
          </Badge>
          <h2
            id="teach-topics-heading"
            className="text-2xl sm:text-3xl font-bold text-[#EEF0FF] bosla-display-font"
          >
            <LiveI18nText
              k="teachingPage.topicsTitle"
              overrideText={resolveOverride('teachingPage.topicsTitle')}
            />
          </h2>
          <p className="text-sm sm:text-base leading-[1.75] text-[#C2C9EC]">
            <LiveI18nText
              k="teachingPage.topicsSubtitle"
              overrideText={resolveOverride('teachingPage.topicsSubtitle')}
            />
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {topics.map((topic) => (
            <Card
              key={topic.id}
              className="p-6 space-y-3 border-[#22307A] bg-[#0F1A4A] transition-colors duration-150 hover:border-[#8CA2FF]/45"
            >
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#22307A] bg-[#0B1440] text-[#D8CEFF]">
                {topic.icon}
              </div>
              <h3 className="text-base sm:text-lg font-bold text-bosla-ink leading-snug">
                <LiveI18nText
                  k={topic.titleKey}
                  overrideText={resolveOverride(topic.titleKey)}
                />
              </h3>
              <p className="text-sm leading-[1.7] text-[#C2C9EC]">
                <LiveI18nText
                  k={topic.descKey}
                  overrideText={resolveOverride(topic.descKey)}
                />
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* 3. INTERACTIVE 3 STEPS: Desktop Tabs / Mobile Accordions ("من خبرتك لأول كورس") */}
      <TeachStepsShowcase
        ctaHref={heroCtaHref}
        ctaLabelKey={heroCtaLabelKey}
        ctaFallback={heroPrimaryText}
        resolveOverride={resolveOverride}
      />

      {/* 4. REAL BOSLA NUMBERS & FACULTY (Strictly real DB records — zero fabricated claims) */}
      {(stats.instructorsCount > 0 || stats.coursesCount > 0) && (
        <section
          aria-labelledby="teach-proof-heading"
          className="border-y border-[#22307A]/60 bg-[#0B1440]/55"
          data-testid="teach-real-stats-section"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-bold text-[#8CA2FF]">
                  <LiveI18nText
                    k="teachingPage.proofBadge"
                    overrideText={resolveOverride('teachingPage.proofBadge')}
                  />
                </p>
                <h2
                  id="teach-proof-heading"
                  className="text-2xl sm:text-3xl font-bold text-bosla-ink bosla-display-font"
                >
                  <LiveI18nText
                    k="teachingPage.proofTitle"
                    overrideText={resolveOverride('teachingPage.proofTitle')}
                  />
                </h2>
                <p className="text-sm leading-relaxed text-[#C2C9EC]">
                  <LiveI18nText
                    k="teachingPage.proofSubtitle"
                    overrideText={resolveOverride('teachingPage.proofSubtitle')}
                  />
                </p>
              </div>
              <Link
                href="/instructors"
                className="shrink-0 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-bosla-line bg-bosla-surface px-3.5 py-2 text-xs sm:text-sm font-semibold text-bosla-ink hover:border-bosla-borderActive hover:bg-bosla-surfaceHover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C68FF]"
              >
                <span>{t('home.trainers.allBtn')}</span>
                <ArrowIcon className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Card
                data-bosla-dynamic-source="instructors"
                data-bosla-dynamic-label={isEn ? 'Approved Instructors Count' : 'عدد المدربين المعتمدين'}
                data-bosla-admin-href="/admin/users"
                className="p-5 flex items-center justify-between gap-4 border-[#22307A] bg-[#0F1A4A]"
              >
                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-bosla-ink tabular-nums">
                    {formatNumber(stats.instructorsCount)}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-[#C2C9EC]">
                    <LiveI18nText
                      k="teachingPage.statInstructors"
                      overrideText={resolveOverride('teachingPage.statInstructors')}
                    />
                  </p>
                </div>
                <Users className="h-6 w-6 text-[#8CA2FF] shrink-0" aria-hidden="true" />
              </Card>

              <Card
                data-bosla-dynamic-source="courses"
                data-bosla-dynamic-label={isEn ? 'Published Courses Count' : 'عدد الكورسات المنشورة'}
                data-bosla-admin-href="/admin/courses"
                className="p-5 flex items-center justify-between gap-4 border-[#22307A] bg-[#0F1A4A]"
              >
                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-bosla-ink tabular-nums">
                    {formatNumber(stats.coursesCount)}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-[#C2C9EC]">
                    <LiveI18nText
                      k="teachingPage.statCourses"
                      overrideText={resolveOverride('teachingPage.statCourses')}
                    />
                  </p>
                </div>
                <BookOpen className="h-6 w-6 text-[#8CA2FF] shrink-0" aria-hidden="true" />
              </Card>

              <Card
                data-bosla-dynamic-source="categories"
                data-bosla-dynamic-label={isEn ? 'Training Domains Count' : 'التخصصات التدريبية'}
                data-bosla-admin-href="/admin/courses"
                className="p-5 flex items-center justify-between gap-4 border-[#22307A] bg-[#0F1A4A]"
              >
                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-bosla-ink tabular-nums">
                    {formatNumber(stats.categoriesCount)}
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-[#C2C9EC]">
                    <LiveI18nText
                      k="teachingPage.statCategories"
                      overrideText={resolveOverride('teachingPage.statCategories')}
                    />
                  </p>
                </div>
                <Award className="h-6 w-6 text-[#77E2B5] shrink-0" aria-hidden="true" />
              </Card>
            </div>

            {featuredInstructors.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {featuredInstructors.map((inst) => (
                  <Card
                    key={inst.id}
                    data-bosla-dynamic-source="instructors"
                    data-bosla-dynamic-label={isEn ? 'Faculty Profile' : 'ملف المدرب من قاعدة البيانات'}
                    data-bosla-admin-href="/admin/users"
                    className="p-5 flex items-center gap-3.5 border-[#22307A] bg-[#0F1A4A]"
                  >
                    {inst.avatarUrl ? (
                      <img
                        src={inst.avatarUrl}
                        alt={inst.fullName}
                        width={52}
                        height={52}
                        loading="lazy"
                        className="h-13 w-13 shrink-0 rounded-full border border-[#8CA2FF]/40 object-cover object-top"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#8CA2FF]/40 bg-[#142660] text-sm font-bold text-bosla-ink"
                      >
                        {inst.fullName.slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-bosla-ink">
                        <bdi>{inst.fullName}</bdi>
                      </p>
                      <p className="truncate text-xs text-[#8CA2FF]">
                        {(isEn ? inst.headlineEn || inst.headlineAr : inst.headlineAr) ||
                          (isEn ? 'BOSLA Instructor' : 'مدرب في بوصلة')}
                      </p>
                      <p className="mt-0.5 text-[11px] tabular-nums text-[#C2C9EC]">
                        {t('trainers.publishedCourses', {
                          count: formatNumber(inst.publishedCoursesCount),
                        })}
                      </p>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 5. CLOSING CALL TO ACTION: "جاهز تشارك خبرتك؟" */}
      <section
        aria-labelledby="teach-closing-heading"
        className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20"
        data-testid="teach-closing-section"
      >
        <Card className="p-8 sm:p-12 text-center space-y-5 border-[#8CA2FF]/35 bg-[#0B1440]">
          <h2
            id="teach-closing-heading"
            className="text-2xl sm:text-3xl lg:text-4xl font-bold text-bosla-ink bosla-display-font"
          >
            <LiveI18nText
              k="teachingPage.closingTitle"
              overrideText={resolveOverride('teachingPage.closingTitle')}
            />
          </h2>
          <p className="mx-auto max-w-2xl text-sm sm:text-base leading-[1.8] text-[#C2C9EC]">
            <LiveI18nText
              k="teachingPage.closingSubtitle"
              overrideText={resolveOverride('teachingPage.closingSubtitle')}
            />
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              href={heroCtaHref}
              data-testid="teach-closing-primary-cta"
              data-state-href={heroCtaHref}
              aria-busy={appLoading || undefined}
              className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-lg bg-[#5E22DC] hover:bg-[#4A17B8] px-8 py-3 text-base font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_12px_28px_-10px_rgba(94,34,220,0.75)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C68FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1440]"
            >
              <LiveI18nText
                k={closingCtaLabelKey}
                overrideText={closingPrimaryText}
              />
              <ArrowIcon className="h-4 w-4" aria-hidden="true" />
            </Link>

            {!user && (
              <Link
                href="/login?portal=instructor"
                data-testid="teach-closing-login-link"
                className="inline-flex min-h-[44px] items-center px-3 text-sm font-semibold text-[#D8CEFF] underline decoration-[#8CA2FF]/60 underline-offset-4 hover:text-bosla-ink transition-colors duration-150"
              >
                <LiveI18nText
                  k="teachingPage.heroSecondaryLogin"
                  overrideText={resolveOverride('teachingPage.heroSecondaryLogin')}
                />
              </Link>
            )}
          </div>
          {!user && (
            <p className="text-xs text-[#A9B1E0]">
              <LiveI18nText
                k="teachingPage.existingLoginNote"
                overrideText={resolveOverride('teachingPage.existingLoginNote')}
              />
            </p>
          )}
        </Card>
      </section>
      </div>
    </PublicPageLayout>
  );
}
