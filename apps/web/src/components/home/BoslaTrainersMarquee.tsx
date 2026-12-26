'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Award, BookOpen, Pause, Play, Sparkles, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { NativeModal } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';
import { useBoslaLiveTheme } from '@/components/layout/BoslaLiveThemeProvider';

export interface HomepageTrainerCard {
  id: string;
  fullName: string;
  headlineAr?: string | null;
  headlineEn?: string | null;
  bioAr?: string | null;
  bioEn?: string | null;
  avatarUrl?: string | null;
  instructorProfile?: {
    specializations?: string[] | null;
    yearsExperience?: number | null;
    showOnHomepage?: boolean;
    homepageSortOrder?: number;
  } | null;
  _count?: { instructedCourses: number };
  instructedCourses?: Array<{
    id: string;
    slug: string;
    publishedVersion?: {
      titleAr: string;
      titleEn?: string | null;
      thumbnailUrl?: string | null;
    } | null;
  }>;
}

export function BoslaTrainersMarquee({
  trainers,
  badgeAr,
  titleAr,
  subtitleAr,
  autoSpeedSeconds = 36,
  editorActive = false,
  onSelectSectionInEditor,
}: {
  trainers: HomepageTrainerCard[];
  badgeAr?: string;
  titleAr?: string;
  subtitleAr?: string;
  autoSpeedSeconds?: number;
  editorActive?: boolean;
  onSelectSectionInEditor?: () => void;
}) {
  const { locale: uiLocale, formatNumber, t } = useI18n();
  const { editorContentLocale } = useBoslaLiveTheme();
  const isEn = (editorContentLocale ?? uiLocale) === 'en';
  const resolvedBadge = badgeAr?.trim() || t('trainers.badge');
  const resolvedTitle = titleAr?.trim() || t('trainers.title');
  const resolvedSubtitle = subtitleAr?.trim() || t('trainers.subtitle');
  const [motionPaused, setMotionPaused] = useState(false);
  const [selectedTrainer, setSelectedTrainer] = useState<HomepageTrainerCard | null>(null);
  const [trainerDetail, setTrainerDetail] = useState<HomepageTrainerCard | null>(null);
  const request = useRef(0);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) setMotionPaused(true);
  }, []);

  if (!trainers || trainers.length === 0) {
    if (!editorActive) return null;
    return (
      <section
        id="trainers"
        data-section-state="enabled-empty"
        onClick={() => onSelectSectionInEditor?.()}
        style={{ backgroundColor: 'var(--bosla-color-blue-light)' }}
        className="py-10 text-center text-[var(--bosla-color-ink)] border-y border-dashed border-[var(--bosla-home-border-strong)]"
      >
        <p className="text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
          {isEn
            ? 'Section Enabled — No Featured Instructors Published Yet'
            : 'هذا القسم مفعّل للعرض — لا يوجد مدربون مفعلون للعرض على الرئيسية حالياً'}
        </p>
      </section>
    );
  }

  const openTrainerProfile = async (trainer: HomepageTrainerCard) => {
    const current = ++request.current;
    setSelectedTrainer(trainer);
    setTrainerDetail(null);
    setDetailLoading(true);
    try {
      const res = await apiFetch<HomepageTrainerCard>(`/catalog/instructors/${encodeURIComponent(trainer.id)}`);
      if (current === request.current) setTrainerDetail(res);
    } catch {
      if (current === request.current) setTrainerDetail(trainer);
    } finally {
      if (current === request.current) setDetailLoading(false);
    }
  };

  const renderCard = (trainer: HomepageTrainerCard, isClone = false) => {
    const coursesCount = trainer._count?.instructedCourses ?? trainer.instructedCourses?.length ?? 0;
    const specs = Array.isArray(trainer.instructorProfile?.specializations)
      ? trainer.instructorProfile?.specializations.slice(0, 2)
      : [];

    const inner = (
      <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] transition-all hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] shadow-[0_16px_30px_-20px_rgba(4,8,28,0.72)]">
        <div className="relative aspect-square w-full overflow-hidden bg-[var(--bosla-navy-deep)]">
          <img
            src={trainer.avatarUrl || '/images/brand/bosla-logo.webp'}
            alt={isClone ? '' : trainer.fullName}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#080F3A]/80 via-[#080F3A]/20 to-transparent"
          />
          {coursesCount > 0 && (
            <span className="absolute bottom-2.5 start-2.5 inline-flex items-center gap-1 rounded-full bg-bosla-surface border border-bosla-line px-2 py-1 text-xs font-bold text-bosla-ink shadow-sm backdrop-blur-sm">
              <BookOpen className="h-3 w-3 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
              {formatNumber(coursesCount)} {isEn ? 'courses' : 'كورس'}
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between p-3 space-y-1.5 text-start">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--bosla-color-ink)] group-hover:text-[var(--bosla-color-purple-ink)] transition-colors line-clamp-1 bosla-display-font">
              {trainer.fullName}
            </h3>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--bosla-color-ink-muted)] line-clamp-1">
              {(isEn ? trainer.headlineEn || trainer.headlineAr : trainer.headlineAr) ||
                (isEn ? 'Certified Field Specialist at BOSLA Academy' : 'خبير ومدرب معتمد بأكاديمية بوصلة')}
            </p>
          </div>
          {specs.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {specs.slice(0, 2).map((sp) => (
                <span
                  key={sp}
                  className="rounded-md border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-purple-soft)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--bosla-color-purple-ink)] truncate max-w-[140px]"
                >
                  {sp}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );

    return (
      <button
        key={isClone ? 'copy-' + trainer.id : trainer.id}
        tabIndex={isClone ? -1 : undefined}
        aria-hidden={isClone || undefined}
        type="button"
        aria-haspopup="dialog"
        data-testid={isClone ? undefined : "trainer-profile-trigger"}
        onClick={() => void openTrainerProfile(trainer)}
        className="w-[176px] sm:w-[190px] shrink-0 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bosla-color-purple-ink)] rounded-2xl"
      >
        {inner}
      </button>
    );
  };

  const useMarquee = trainers.length >= 4;
  const durationSec = Math.max(12, Math.min(90, Number(autoSpeedSeconds) || 36));
  const detail = trainerDetail || selectedTrainer;

  return (
    <section
      id="trainers"
      onClick={() => onSelectSectionInEditor?.()}
      style={{
        backgroundColor: 'var(--bosla-color-blue-light)',
        backgroundImage: 'var(--bosla-band-trainers)',
      }}
      className="relative overflow-hidden py-12 sm:py-16 text-[var(--bosla-color-ink)]"
      aria-labelledby="trainers-heading"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-8 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-[58ch] space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
              <Users className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
              <span data-bosla-live-field="trainers.badge">{resolvedBadge}</span>
            </div>
            <h2
              id="trainers-heading"
              data-bosla-live-field="trainers.title"
              className="text-[clamp(1.8rem,3.1vw,2.6rem)] font-black leading-[1.28] text-[var(--bosla-color-ink)] bosla-display-font"
            >
              {resolvedTitle}
            </h2>
            <p
              data-bosla-live-field="trainers.subtitle"
              className="text-sm sm:text-base leading-[1.75] font-medium text-[var(--bosla-color-ink-muted)]"
            >
              {resolvedSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {useMarquee && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMotionPaused((p) => !p);
                }}
                aria-pressed={motionPaused}
                className="bosla-trainer-motion inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3.5 text-xs font-extrabold text-[var(--bosla-color-ink)] hover:border-[var(--bosla-home-border-strong)] hover:bg-[var(--bosla-color-surface-elevated)] cursor-pointer"
              >
                {motionPaused ? <Play className="h-3.5 w-3.5 text-[var(--bosla-color-purple-ink)]" /> : <Pause className="h-3.5 w-3.5 text-[var(--bosla-color-purple-ink)]" />}
                <span>
                  {motionPaused
                    ? t('home.trainers.resumeMarquee')
                    : t('home.trainers.pauseMarquee')}
                </span>
              </button>
            )}
            <Link
              href="/instructors"
              data-bosla-i18n-key="home.trainers.allBtn"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--bosla-color-purple-royal)] px-4 text-xs sm:text-sm font-extrabold text-[var(--bosla-color-white)] hover:bg-[var(--bosla-color-purple-support)] transition-colors shadow-sm"
            >
              {t('home.trainers.allBtn')}
            </Link>
          </div>
        </div>

        {!useMarquee ? (
          <div className="flex flex-wrap justify-center gap-4">
            {trainers.map((t) => renderCard(t, false))}
          </div>
        ) : (
          <div
            className="bosla-marquee-shell relative overflow-hidden py-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="bosla-marquee-track flex w-max gap-4"
              data-paused={motionPaused ? 'true' : 'false'}
              style={{
                ['--marquee-duration' as any]: `${durationSec}s`,
                animationPlayState: motionPaused ? 'paused' : undefined,
              }}
            >
              {trainers.map((t) => renderCard(t, false))}
              {trainers.map((t) => renderCard(t, true))}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Trainer Detail Modal */}
      <NativeModal
        open={Boolean(selectedTrainer)}
        onClose={() => {
          request.current++;
          setSelectedTrainer(null);
          setTrainerDetail(null);
        }}
        title={detail?.fullName || (isEn ? 'Instructor Profile' : 'ملف المدرب')}
      >
        {detail && (
          <div className="space-y-5 text-sm text-bosla-ink [overflow-wrap:anywhere]">
            <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
              <div className="w-24 aspect-square shrink-0 overflow-hidden rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)]">
                <img
                  src={detail.avatarUrl || '/images/brand/bosla-logo.webp'}
                  alt={detail.fullName}
                  className="h-full w-full object-cover object-top"
                />
              </div>
              <div className="min-w-0 space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full border border-[var(--bosla-home-border-strong)] bg-bosla-deep px-3 py-1 text-xs font-semibold text-bosla-tealText">
                    {isEn ? 'Verified Expert' : 'خبير معتمد'}
                  </span>
                  {detail.instructorProfile?.yearsExperience && (
                    <span className="inline-flex items-center rounded-full border border-[var(--bosla-home-border)] bg-[var(--bosla-color-surface)] px-3 py-0.5 text-xs font-extrabold text-[var(--bosla-color-ink)]">
                      {isEn
                        ? `${formatNumber(detail.instructorProfile.yearsExperience)} yrs experience`
                        : `خبرة ${formatNumber(detail.instructorProfile.yearsExperience)} سنة`}
                    </span>
                  )}
                </div>
                {(isEn ? detail.headlineEn || detail.headlineAr : detail.headlineAr) && (
                  <p className="font-extrabold text-[var(--bosla-color-purple-ink)]">
                    {isEn ? detail.headlineEn || detail.headlineAr : detail.headlineAr}
                  </p>
                )}
                <p className="text-xs leading-relaxed font-medium text-[var(--bosla-color-ink-muted)]">
                  {(isEn ? detail.bioEn || detail.bioAr : detail.bioAr) ||
                    (isEn
                      ? 'Field practitioner sharing applied workflows and real clinical/farm experience at BOSLA Academy.'
                      : 'مدرب وخبير متخصص يشارك خبرته العملية والميدانية عبر برامج وأنظمة أكاديمية بوصلة.')}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[var(--bosla-home-divider)] pt-4">
              <h4 className="text-xs font-extrabold text-[var(--bosla-color-ink)] flex items-center gap-1.5">
                <Award className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" aria-hidden="true" />
                {isEn
                  ? `Published Courses (${formatNumber(detail.instructedCourses?.length ?? 0)})`
                  : `الكورسات المنشورة للمدرب (${formatNumber(detail.instructedCourses?.length ?? 0)})`}
              </h4>
              {detailLoading ? (
                <p className="text-xs text-[var(--bosla-color-ink-muted)]">{t('common.loading')}</p>
              ) : !(detail.instructedCourses?.length) ? (
                <p className="text-xs text-[var(--bosla-color-ink-muted)]">
                  {isEn
                    ? 'Instructor courses will appear here once published.'
                    : 'سيتم إدراج كورسات المدرب فور نشرها.'}
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {detail.instructedCourses.map(c => (
                    <Link
                      key={c.id}
                      href={`/courses/${c.slug}`}
                      className="flex min-h-12 items-center gap-2.5 rounded-xl border border-bosla-line bg-bosla-deep p-3 transition-colors hover:border-bosla-borderActive hover:bg-bosla-surfaceHover"
                    >
                      <Sparkles className="h-4 w-4 text-[var(--bosla-color-purple-ink)] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-extrabold text-[var(--bosla-color-ink)] line-clamp-2">
                        {(isEn ? c.publishedVersion?.titleEn || c.publishedVersion?.titleAr : c.publishedVersion?.titleAr) || c.slug}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </NativeModal>
    </section>
  );
}
