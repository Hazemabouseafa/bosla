import { contentCount } from '@/lib/content-count';
import { publishedCourseTitle } from '@/lib/course-title';
import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Layers } from 'lucide-react';
import { formatLocaleNumber, type BoslaLocale } from '@bosla/shared';
import { Button } from '@/components/ui/primitives';

export interface LearningPathCardData {
  id: string;
  slug: string;
  titleAr: string;
  titleEn?: string | null;
  subtitleAr: string | null;
  subtitleEn?: string | null;
  descriptionAr: string;
  descriptionEn?: string | null;
  thumbnailUrl: string | null;
  coverFocalX?: number | null;
  coverFocalY?: number | null;
  coverFitMode?: string | null;
  learningObjectives?: string[] | null;
  learningObjectivesEn?: string[] | null;
  courses: Array<{
    id: string;
    sortOrder?: number;
    course: {
      slug: string;
      listingTitle?: { titleAr: string; titleEn?: string | null } | null;
      publishedVersion: {
        titleAr: string;
        titleEn?: string | null;
        thumbnailUrl?: string | null;
        durationMinutes: number;
      } | null;
    };
  }>;
}

export function LearningPathCard({
  path,
  index,
  headingLevel = 'h3',
  className = '',
  locale = 'ar',
}: {
  path: LearningPathCardData;
  index: number;
  headingLevel?: 'h2' | 'h3';
  className?: string;
  locale?: BoslaLocale;
}) {
  const isEn = locale === 'en';
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const Heading = headingLevel;
  const totalMinutes = (path.courses ?? []).reduce(
    (sum, item) => sum + (item.course?.publishedVersion?.durationMinutes ?? 0),
    0,
  );
  const totalHours = Math.max(1, Math.round(totalMinutes / 60));
  const objectivesSrc = isEn
    ? Array.isArray(path.learningObjectivesEn) && path.learningObjectivesEn.length > 0
      ? path.learningObjectivesEn
      : path.learningObjectives
    : path.learningObjectives;
  const objectives = Array.isArray(objectivesSrc) ? objectivesSrc.slice(0, 3) : [];
  const stepLabel = String(index + 1).padStart(2, '0');
  const title = isEn ? path.titleEn || path.titleAr : path.titleAr;
  const subtitle = isEn ? path.subtitleEn || path.subtitleAr : path.subtitleAr;
  const description = isEn ? path.descriptionEn || path.descriptionAr : path.descriptionAr;

  return (
    <article
      className={`bosla-card-hover group flex h-full flex-col overflow-hidden rounded-2xl border border-[#22307A] bg-[#0F1A4A] text-[#EEF0FF] ${className}`}
    >
      {/* Visual Hero Banner */}
      <div className="relative aspect-[16/9] overflow-hidden bg-[#0B1440]">
        <img
          src={path.thumbnailUrl || '/images/brand/track-poultry.webp'}
          alt={title}
          style={{
            objectPosition: `${path.coverFocalX ?? 50}% ${path.coverFocalY ?? 50}%`,
          }}
          className={`bosla-card-media block h-full w-full ${
            path.coverFitMode === 'CONTAIN' ? 'object-contain p-2' : 'object-cover'
          }`}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1440]/85 via-transparent to-transparent"
        />
      </div>

      {/* Main Content */}
      <div className="flex flex-1 flex-col p-6 sm:p-8">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#22307A] bg-[#0B1440] px-3.5 py-1.5 text-xs font-bold text-[#EEF0FF] tabular-nums">
            <span className="h-2 w-2 rounded-full bg-[#C084FC]" />
            {isEn ? `Track #${stepLabel}` : `مسار مهني #${stepLabel}`}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-bosla-primary/35 bg-bosla-primary/15 px-3.5 py-1.5 text-xs font-bold text-bosla-tealText tabular-nums">
            <Layers className="h-3.5 w-3.5 shrink-0 text-[#C084FC]" />
            <span>
              {contentCount(path.courses.length, 'course', isEn, formatLocaleNumber(path.courses.length, locale))}
            </span>
          </span>
          {totalMinutes > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22307A] bg-[#0B1440] px-3.5 py-1.5 text-xs font-bold text-[#EEF0FF] tabular-nums">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[#C084FC]" />
            <span>
              {formatLocaleNumber(totalHours, locale)} {isEn ? 'hrs' : 'ساعة'}
            </span>
          </span>}
        </div>

        <header className="space-y-2">
          {subtitle && (
            <p className="text-sm font-bold text-[#C084FC]">
              {subtitle}
            </p>
          )}
          <Heading className="text-xl font-bold leading-snug text-[#EEF0FF] sm:text-2xl">
            <Link
              href={`/learning-paths/${path.slug}`}
              className="transition-colors hover:text-bosla-tealText focus-visible:rounded-md"
            >
              {title}
            </Link>
          </Heading>
        </header>

        <p className="mt-3 text-base leading-[1.7] text-[#A9B1E0]">
          {description}
        </p>

        {/* Clear Numbered Course Progression */}
        <div className="mt-6 rounded-xl border border-[#22307A] bg-[#0B1440] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-extrabold">
            <span className="inline-flex items-center gap-1.5 text-[#EEF0FF]">
              <Layers className="h-4 w-4 text-[#8CA2FF]" />
              {isEn ? 'Courses Inside This Path' : 'خطة الكورسات داخل المسار'}
            </span>
            {totalMinutes > 0 && <span className="text-[#8CA2FF]">
              {formatLocaleNumber(totalMinutes, locale)}{' '}
              {isEn ? 'training minutes' : 'دقيقة تدريبية'}
            </span>}
          </div>

          <ol className="mt-4 space-y-2.5">
            {path.courses.slice(0, 4).map((item, cIdx) => {
              const courseTitle = publishedCourseTitle(item.course, locale);
              if (!item.course.publishedVersion) {
                return (
                  <li key={item.id} className="flex items-center gap-3 rounded-xl border border-bosla-line px-3.5 py-3">
                    <span className="text-xs tabular-nums text-bosla-muted">{String(cIdx + 1).padStart(2, '0')}</span>
                    <bdi className="min-w-0 flex-1 break-words text-sm font-bold text-bosla-ink">{courseTitle}</bdi>
                    <span className="text-xs font-semibold text-bosla-muted">{isEn ? 'Coming soon' : 'قريبًا'}</span>
                  </li>
                );
              }
              const courseMins = item.course.publishedVersion?.durationMinutes ?? 0;
              return (
                <li key={item.id}>
                  <Link
                    href={`/courses/${item.course.slug}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#22307A] bg-[#0F1A4A] px-3.5 py-3 transition-colors hover:border-[#C084FC]/60 hover:bg-[#18266E]"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#C084FC]/35 bg-[#6B21A8]/20 text-xs font-bold text-[#E9D5FF] tabular-nums">
                        {String(cIdx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-bold leading-snug text-[#EEF0FF]">
                        <bdi>{courseTitle}</bdi>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs sm:text-sm font-bold text-[#A9B1E0] tabular-nums">
                      <span>
                        {formatLocaleNumber(courseMins, locale)} {isEn ? 'min' : 'د'}
                      </span>
                      <ArrowIcon className="h-3.5 w-3.5 text-[#C084FC]" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>

          {path.courses.length > 4 && (
            <p className="mt-3 text-xs sm:text-sm font-bold text-[#8CA2FF]">
              + {formatLocaleNumber(path.courses.length - 4, locale)}{' '}
              {isEn ? 'more courses in the full learning path' : 'كورسات إضافية داخل المسار الكامل'}
            </p>
          )}
        </div>

        {/* Key Career Outcomes */}
        {objectives.length > 0 && (
          <ul className="mt-5 space-y-2">
            {objectives.map((obj, oIdx) => (
              <li
                key={oIdx}
                className="flex items-start gap-2 text-sm leading-[1.6] text-[#A9B1E0]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#77E2B5]" />
                <span>{obj}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Prominent Footer CTA */}
      <footer className="mt-auto border-t border-[#22307A] bg-[#0B1440] px-6 py-5 sm:px-8">
        <Link href={`/learning-paths/${path.slug}`} className="block">
          <Button
            variant="primary"
            size="lg"
            className="w-full justify-between px-6 text-sm sm:text-base"
          >
            <span>{isEn ? 'Explore Full Path Plan' : 'استكشف خطة المسار الكاملة'}</span>
            <ArrowIcon className="h-5 w-5" />
          </Button>
        </Link>
      </footer>
    </article>
  );
}
