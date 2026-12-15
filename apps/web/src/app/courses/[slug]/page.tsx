import { getCourseMarket } from '@/lib/course-market';
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  FileDown,
  FileQuestion,
  GraduationCap,
  Layers,
  Lock,
  PlayCircle,
  Star,
} from 'lucide-react';
import {
  formatLocaleEgp,
  formatLocaleNumber,
  resolveLocalizedField,
  resolveLocalizedStringList,
} from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { getDifficultyLabel } from '@/lib/labels';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { SmartLearningCta } from '@/components/learning/SmartLearningCta';
import { AlertBanner, Badge, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [{ locale }, course] = await Promise.all([
    getRequestI18n(),
    serverApiGet<any>(`/catalog/courses/${encodeURIComponent(slug)}`).catch(() => null),
  ]);

  if (!course) {
    return buildLocalizedPageMetadata({
      locale,
      pathname: `/courses/${slug}`,
      titleAr: 'الكورس غير موجود | بوصلة',
      titleEn: 'Course Not Found | BOSLA',
      descriptionAr: 'الكورس المطلوب غير متوفر حالياً.',
      descriptionEn: 'The requested course is not currently available.',
    });
  }

  const version = course.publishedVersion;
  return buildLocalizedPageMetadata({
    locale,
    pathname: `/courses/${course.slug}`,
    titleAr: `${version?.titleAr || course.slug} | بوصلة`,
    titleEn: `${resolveLocalizedField(version?.titleAr || course.slug, version?.titleEn, 'en').value} | BOSLA Academy`,
    descriptionAr:
      version?.subtitleAr ||
      (version?.descriptionAr || '').slice(0, 160) ||
      'دورة تطبيقية متخصصة من أكاديمية بوصلة.',
    descriptionEn:
      version?.subtitleEn ||
      resolveLocalizedField(
        version?.descriptionAr || '',
        version?.descriptionEn,
        'en',
      ).value.slice(0, 160) ||
      'Applied technical training course from BOSLA Academy.',
  });
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [{ slug }, { locale, isEn, t }, market] = await Promise.all([
    params,
    getRequestI18n(['public']),
    getCourseMarket(),
  ]);
  const course = await serverApiGet<any>(`/catalog/courses/${encodeURIComponent(slug)}`);
  if (!course) {
    notFound();
  }

  const isInternational = market === 'international';
  const displayedPrice = isInternational ? course.internationalPriceCents : course.priceCents;
  const regionalPrice = isInternational && displayedPrice != null
    ? new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: displayedPrice % 100 === 0 ? 0 : 2,
        maximumFractionDigits: displayedPrice % 100 === 0 ? 0 : 2,
      }).format(displayedPrice / 100)
    : formatLocaleEgp(displayedPrice ?? 0, locale);

  const version = course.publishedVersion;
  const sections: any[] = version?.sections ?? [];
  const totalLessons = sections.reduce((acc, s) => acc + s.lessons.length, 0);
  const objectives = resolveLocalizedStringList(
    version?.learningObjectives,
    version?.learningObjectivesEn,
    locale,
  ).items;
  const requirements = resolveLocalizedStringList(
    version?.requirements,
    version?.requirementsEn,
    locale,
  ).items;

  const courseTitle = resolveLocalizedField(
    version?.titleAr || course.slug,
    version?.titleEn,
    locale,
  ).value;
  const courseSubtitleOrDesc = resolveLocalizedField(
    version?.subtitleAr || version?.descriptionAr || '',
    version?.subtitleEn || version?.descriptionEn,
    locale,
  ).value;
  const courseDesc = resolveLocalizedField(
    version?.descriptionAr || '',
    version?.descriptionEn,
    locale,
  ).value;
  const categoryName = resolveLocalizedField(
    course.category?.nameAr || '',
    course.category?.nameEn,
    locale,
  ).value;
  const instructorHeadline = resolveLocalizedField(
    course.instructor?.headlineAr || (isEn ? 'BOSLA Academy Expert' : 'خبير أكاديمية بوصلة'),
    course.instructor?.headlineEn,
    locale,
  ).value;
  const instructorBioOrHeadline = resolveLocalizedField(
    course.instructor?.bioAr || course.instructor?.headlineAr || '',
    course.instructor?.bioEn || course.instructor?.headlineEn,
    locale,
  ).value;

  const hasIncompleteEnCurriculum =
    isEn &&
    sections.some(
      (sec) =>
        !sec.titleEn ||
        (sec.lessons ?? []).some((lesson: any) => !lesson.titleEn),
    );

  return (
    <PublicPageLayout>
      {/* Top Royal Indigo Course Header Band */}
      <section className="relative overflow-hidden border-b border-[#8CA2FF]/16 bg-[#070D2B] text-[#EEF0FF] py-12 sm:py-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bosla-blueprint-grid opacity-35"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <nav aria-label={isEn ? 'Breadcrumb' : 'مسار التنقل'} className="text-sm text-[#A9B1E0]">
              <Link href="/courses" className="font-semibold text-bosla-tealText hover:underline">
                {isEn ? 'All courses' : 'كل الكورسات'}
              </Link>
              <span className="mx-2" aria-hidden="true">/</span>
              <span aria-current="page">{courseTitle}</span>
            </nav>
            <div className="hero-seq-1 flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-[#8CA2FF]">
                {categoryName}
              </span>
              {course.isFree ? (
                <Badge tone="success">
                  {isEn ? '100% Free Course' : 'كورس مجاني بالكامل'}
                </Badge>
              ) : (
                <>
                  <Badge tone={course.includedInMembership === false ? 'warning' : 'info'}>
                    {course.includedInMembership === false ? (
                      isEn ? 'Standalone / Outside Membership' : 'خارج العضوية / اشتراك منفرد'
                    ) : (
                      <span data-bosla-i18n-key="courses.membershipBadge">
                        {t('courses.membershipBadge')}
                      </span>
                    )}
                  </Badge>
                  {course.allowIndividualPurchase !== false && displayedPrice != null && Number(displayedPrice) > 0 && (
                    <span
                      data-bosla-dynamic-source="course.price"
                      data-bosla-dynamic-label={isEn ? 'Course Price (Catalog DB)' : 'سعر الكورس (من قاعدة بيانات الكورسات)'}
                      data-bosla-admin-href="/admin/courses"
                    >
                      <Badge tone="purple">
                        {isEn ? 'Single purchase: ' : 'شراء منفرد: '}
                        {regionalPrice}
                      </Badge>
                    </span>
                  )}
                </>
              )}
            </div>
            <h1
              data-bosla-dynamic-source="course.title"
              data-bosla-dynamic-label={isEn ? 'Course Title (Catalog DB)' : 'عنوان الكورس (يُدار من إدارة الكورسات)'}
              data-bosla-admin-href="/admin/courses"
              className="hero-seq-2 text-3xl font-extrabold leading-[1.38] text-[#EEF0FF] sm:text-4xl"
            >
              {courseTitle}
            </h1>
            <p
              data-bosla-dynamic-source="course.description"
              data-bosla-dynamic-label={isEn ? 'Course Description (Catalog DB)' : 'وصف الكورس (من إدارة الكورسات)'}
              data-bosla-admin-href="/admin/courses"
              className="hero-seq-3 text-base leading-[1.8] text-[#A9B1E0]"
            >
              {courseSubtitleOrDesc}
            </p>
            <div className="hero-seq-3 flex flex-wrap items-center gap-5 pt-1 text-sm font-semibold text-[#EEF0FF] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <PlayCircle className="h-4 w-4 text-[#8CA2FF]" />
                {t('courses.lessonsCount', { count: formatLocaleNumber(totalLessons, locale) })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#8CA2FF]" />
                {t('courses.durationMinutes', {
                  count: formatLocaleNumber(version?.durationMinutes ?? 0, locale),
                })}
              </span>
              <span>{getDifficultyLabel(course.difficulty, locale)}</span>
            </div>

            <div className="hero-seq-4 space-y-3">
              {!course.isFree && course.allowIndividualPurchase !== false && isInternational && displayedPrice == null && (
                <div className="flex flex-wrap gap-3 text-sm text-bosla-tealText font-semibold">
                  <Link href="/contact" className="underline underline-offset-4">
                    {isEn ? 'Contact us for purchase details' : 'تواصل معنا لمعرفة تفاصيل الاشتراك'}
                  </Link>
                </div>
              )}
              <SmartLearningCta
                kind="course"
                targetId={course.id}
                slug={course.slug}
                titleAr={version?.titleAr || course.slug}
                titleEn={version?.titleEn}
                thumbnailUrl={version?.thumbnailUrl}
                isFree={Boolean(course.isFree)}
                priceCents={Number(displayedPrice ?? 0)}
                market={market}
                compareAtPriceCents={isInternational ? undefined : course.compareAtPriceCents}
                includedInMembership={course.includedInMembership !== false}
                allowIndividualPurchase={(!isInternational || displayedPrice != null) && course.allowIndividualPurchase !== false}
                communityEnabled={course.communitySettings?.isEnabled !== false}
              />
            </div>
          </div>

          <div className="hero-seq-media lg:col-span-5">
            <div
              data-sc-spotlight=""
              className="bosla-liquid-glass-portal overflow-hidden rounded-3xl p-3"
            >
              <div className="relative bosla-image-frame aspect-[16/9] overflow-hidden rounded-2xl bg-[#0B1440]">
                <img
                  src={version?.thumbnailUrl || '/images/brand/course-biosecurity.webp'}
                  alt={courseTitle}
                  style={{
                    objectPosition: `${version?.coverFocalX ?? 50}% ${version?.coverFocalY ?? 50}%`,
                  }}
                  className={`h-full w-full ${
                    version?.coverFitMode === 'CONTAIN' ? 'object-contain p-2' : 'object-cover'
                  }`}
                />
                {version?.introVideo?.status === 'READY' && (
                  <Link href={`/learn/${course.slug}?intro=1`}
                    className="absolute inset-0 grid place-items-center bg-black/30 text-white hover:bg-black/45">
                    <span className="inline-flex items-center gap-2 rounded-full bg-slate-950/90 px-4 py-3 text-sm font-bold">
                      <PlayCircle className="h-5 w-5" aria-hidden="true" />
                      {isEn ? 'Watch the introduction' : 'شاهد الفيديو التعريفي'}
                    </span>
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-3 p-3.5 text-[#EEF0FF]">
                <img
                  src={course.instructor?.avatarUrl || '/images/brand/instructor-1.webp'}
                  alt={course.instructor?.fullName}
                  className="h-11 w-11 rounded-full border border-[#8CA2FF]/40 object-cover"
                />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#EEF0FF] truncate">
                    {course.instructor?.fullName}
                  </p>
                  <p className="text-xs sm:text-sm text-[#8CA2FF] truncate">
                    {instructorHeadline}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <nav aria-label={isEn ? 'Course sections' : 'أقسام الكورس'} className="bosla-site-container flex flex-wrap gap-x-6 gap-y-2 pt-5 text-sm font-semibold text-bosla-tealText">
        <a className="py-2 hover:underline" href="#course-overview">{isEn ? 'Overview' : 'عن الكورس'}</a>
        <a className="py-2 hover:underline" href="#course-curriculum">{isEn ? 'Curriculum' : 'محتوى الكورس'}</a>
      </nav>
      {/* Main Content */}
      <section className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          {hasIncompleteEnCurriculum && (
            <AlertBanner tone="info">
              {t('courses.courseTranslationNotice')}
            </AlertBanner>
          )}

          <Card id="course-overview" spotlight className="scroll-mt-24 p-6 sm:p-7">
            <h2 className="text-xl font-extrabold text-[#EEF0FF] mb-3">
              {isEn ? 'About This Course' : 'عن هذا الكورس'}
            </h2>
            <p className="text-sm sm:text-base leading-[1.8] text-[#A9B1E0] whitespace-pre-line">
              {courseDesc}
            </p>
          </Card>

          {objectives.length > 0 && (
            <Card spotlight className="p-6 sm:p-7">
              <h2 className="text-xl font-extrabold text-[#EEF0FF] mb-4">
                {t('courses.objectivesHeading')}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-[#EEF0FF]">
                    <CheckCircle2 className="h-4 w-4 text-[#77E2B5] shrink-0 mt-1" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Interactive Collapsible Curriculum Modules */}
          <Card id="course-curriculum" className="scroll-mt-24 p-6 sm:p-7">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-extrabold text-[#EEF0FF] tabular-nums">
                {isEn
                  ? `${t('courses.curriculumHeading')} (${formatLocaleNumber(sections.length, locale)} modules)`
                  : `المنهج الدراسي والمحاور (${formatLocaleNumber(sections.length, locale)} أقسام)`}
              </h2>
            </div>
            <div className="space-y-3.5">
              {sections.map((sec, sIdx) => (
                <details
                  key={sec.id}
                  open={sIdx === 0}
                  className="overflow-hidden rounded-2xl border border-[#8CA2FF]/18 bg-[#0B1440]/85"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[#18266E]/45">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChevronDown className="bosla-chevron h-4 w-4 text-[#8CA2FF] shrink-0" />
                      <h3 className="text-sm font-extrabold text-[#EEF0FF] truncate tabular-nums">
                        {formatLocaleNumber(sIdx + 1, locale)}.{' '}
                        {resolveLocalizedField(sec.titleAr, sec.titleEn, locale).value}
                      </h3>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-[#A9B1E0] tabular-nums">
                      {t('courses.lessonsCount', {
                        count: formatLocaleNumber(sec.lessons.length, locale),
                      })}
                    </span>
                  </summary>
                  <div className="divide-y divide-[#8CA2FF]/14 border-t border-[#8CA2FF]/14 bg-[#0F1A4A]/80">
                    {sec.lessons.map((lesson: any) => (
                      <div
                        key={lesson.id}
                        className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          {lesson.isFreePreview || course.isFree ? (
                            <PlayCircle className="h-4 w-4 text-[#8CA2FF] shrink-0" />
                          ) : (
                            <Lock className="h-4 w-4 text-[#A9B1E0] shrink-0" />
                          )}
                          {lesson.isFreePreview || course.isFree ? (
                            <Link href={`/learn/${course.slug}?lesson=${encodeURIComponent(lesson.id)}`}
                              className="font-bold text-bosla-tealText underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:underline">
                              {resolveLocalizedField(lesson.titleAr, lesson.titleEn, locale).value}
                            </Link>
                          ) : (
                            <span className="font-semibold text-[#EEF0FF]">{resolveLocalizedField(lesson.titleAr, lesson.titleEn, locale).value}</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#A9B1E0] tabular-nums">
                          {lesson.quizId && (
                            <Badge tone="purple">
                              <FileQuestion className="h-3 w-3" />
                              {isEn ? 'Quiz' : 'اختبار'}
                            </Badge>
                          )}
                          {lesson.attachments?.length > 0 && (
                            <Badge tone="info">
                              <FileDown className="h-3 w-3" />
                              {isEn
                                ? `${formatLocaleNumber(lesson.attachments.length, locale)} file(s)`
                                : `${formatLocaleNumber(lesson.attachments.length, locale)} مرفق`}
                            </Badge>
                          )}
                          {lesson.isFreePreview && (
                            <Badge tone="success">{t('courses.freePreviewTag')}</Badge>
                          )}
                          <span>
                            {formatLocaleNumber(
                              Math.max(1, Math.round((lesson.durationSeconds ?? 0) / 60)),
                              locale,
                            )}{' '}
                            {isEn ? 'min' : 'د'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </Card>

          {/* Reviews */}
          {course.reviews?.length > 0 && (
            <Card className="p-6 sm:p-7">
              <h2 className="text-xl font-extrabold text-[#EEF0FF] mb-4 tabular-nums">
                {isEn
                  ? `Trainee Ratings & Reviews (${formatLocaleNumber(course.reviews.length, locale)})`
                  : `آراء وتقييمات المتدربين (مرتبطة بالكورس والمدرب) (${formatLocaleNumber(course.reviews.length, locale)})`}
              </h2>
              <div className="space-y-4">
                {course.reviews.map((rev: any) => (
                  <div key={rev.id} className="rounded-xl border border-[#8CA2FF]/16 bg-[#0B1440]/85 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-[#EEF0FF]">
                          {rev.user?.fullName}
                        </p>
                        {rev.instructor?.fullName && (
                          <span className="text-xs font-semibold text-[#8CA2FF]">
                            {isEn ? 'Instructor review: ' : 'تقييم المدرب: '}
                            {rev.instructor.fullName}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-[#C084FC] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          {isEn ? 'Course:' : 'الكورس:'}
                          {Array.from({ length: rev.rating }).map((_, idx) => (
                            <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                          ))}
                        </span>
                        {rev.instructorRating && (
                          <span className="text-[#77E2B5]">
                            {isEn ? 'Instructor: ' : 'المدرب: '}
                            {formatLocaleNumber(rev.instructorRating, locale)}/
                            {formatLocaleNumber(5, locale)}
                          </span>
                        )}
                      </div>
                    </div>
                    {rev.commentAr && (
                      <p className="text-sm text-[#A9B1E0]">
                        <bdi>{rev.commentAr}</bdi>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          {course.instructorAssignments?.length > 0 && (
            <Card spotlight className="p-6 space-y-3">
              <h3 className="text-base font-extrabold text-[#EEF0FF] tabular-nums">
                {isEn
                  ? `Certified Training Team (${formatLocaleNumber(course.instructorAssignments.length, locale)})`
                  : `فريق التدريب المعتمد للبرنامج (${formatLocaleNumber(course.instructorAssignments.length, locale)})`}
              </h3>
              <div className="space-y-2.5">
                {course.instructorAssignments.map((a: any) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-3 rounded-xl border border-[#8CA2FF]/16 bg-[#0B1440]/85 p-3"
                  >
                    <img
                      src={a.instructor?.avatarUrl || '/images/brand/instructor-1.webp'}
                      alt={a.instructor?.fullName}
                      className="h-10 w-10 rounded-full object-cover border border-[#8CA2FF]/35 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#EEF0FF] truncate">
                        {a.instructor?.fullName}
                      </p>
                      <p className="text-xs text-[#8CA2FF] truncate">
                        {resolveLocalizedField(a.roleTitleAr || '', a.roleTitleEn, locale).value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {requirements.length > 0 && (
            <Card className="p-6">
              <h3 className="text-base font-extrabold text-[#EEF0FF] mb-3">
                {t('courses.requirementsHeading')}
              </h3>
              <ul className="space-y-2 text-sm text-[#A9B1E0]">
                {requirements.map((req, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-[#8CA2FF] font-extrabold">•</span>
                    <span>{req}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {(course.learningPathLinks?.length > 0 || course.diplomaLinks?.length > 0) && (
            <Card spotlight className="p-6 space-y-3">
              <h3 className="text-base font-extrabold text-[#EEF0FF]">
                {isEn ? 'This course is part of:' : 'هذا الكورس جزء من:'}
              </h3>
              {course.learningPathLinks?.map((linkItem: any) => (
                <Link
                  key={linkItem.learningPath.id}
                  href={`/learning-paths/${linkItem.learningPath.slug}`}
                  className="flex items-center gap-2 rounded-xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-3 transition-colors hover:border-[#8CA2FF]"
                >
                  <Layers className="h-4 w-4 text-[#8CA2FF] shrink-0" />
                  <span className="text-sm font-bold text-[#EEF0FF]">
                    {isEn ? 'Path: ' : 'مسار: '}
                    {
                      resolveLocalizedField(
                        linkItem.learningPath.titleAr,
                        linkItem.learningPath.titleEn,
                        locale,
                      ).value
                    }
                  </span>
                </Link>
              ))}
              {course.diplomaLinks?.map((linkItem: any) => (
                <Link
                  key={linkItem.diploma.id}
                  href={`/diplomas/${linkItem.diploma.slug}`}
                  className="flex items-center gap-2 rounded-xl border border-[#C084FC]/35 bg-[#6B21A8]/16 p-3 transition-colors hover:border-[#C084FC]"
                >
                  <GraduationCap className="h-4 w-4 text-[#C084FC] shrink-0" />
                  <span className="text-sm font-bold text-[#EEF0FF]">
                    {isEn ? 'Diploma: ' : 'دبلومة: '}
                    {
                      resolveLocalizedField(
                        linkItem.diploma.titleAr,
                        linkItem.diploma.titleEn,
                        locale,
                      ).value
                    }
                  </span>
                </Link>
              ))}
            </Card>
          )}

          <Card className="p-6 bg-[#0B1440]/95 text-[#EEF0FF] border-[#8CA2FF]/18 space-y-3">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn ? 'About the Instructor' : 'عن المدرب'}
            </h3>
            <p className="text-sm font-bold text-[#8CA2FF]">
              {course.instructor?.fullName}
            </p>
            <p className="text-sm leading-[1.8] text-[#A9B1E0]">
              {instructorBioOrHeadline}
            </p>
          </Card>
        </aside>
      </section>
    </PublicPageLayout>
  );
}
