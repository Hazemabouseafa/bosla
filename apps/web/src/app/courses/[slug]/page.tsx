import { publishedCourseTitle } from '@/lib/course-title';
import { CourseIntroPreview } from '@/components/player/CourseIntroPreview';
import { IntroClip } from '@/components/instructor/TeachingDesk';
import { CoursePlanner } from '@/components/catalog/CourseDiscovery';
import { getCourseMarket } from '@/lib/course-market';
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Check,
  Play,
  FileText,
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
import { CurriculumToggle } from '@/components/learning/CurriculumToggle';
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
    titleAr: `${publishedCourseTitle(course, 'ar')} | بوصلة`,
    titleEn: `${publishedCourseTitle(course, 'en')} | BOSLA Academy`,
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
  const lessonDurations = sections.flatMap((section) =>
    section.lessons.map((lesson: { durationSeconds?: number }) => lesson.durationSeconds ?? 0),
  );
  const durationMinutes = lessonDurations.length && lessonDurations.every((seconds) => seconds > 0)
    ? Math.ceil(lessonDurations.reduce((sum, seconds) => sum + seconds, 0) / 60)
    : version?.durationMinutes ?? 0;
  const previewLessons = sections.flatMap((section) => section.lessons)
    .filter(lesson => lesson.isFreePreview && lesson.videoAssetId)
    .map(lesson => ({
      id: lesson.id, videoAssetId: lesson.videoAssetId,
      title: resolveLocalizedField(lesson.titleAr, lesson.titleEn, locale).value,
      durationSeconds: lesson.durationSeconds ?? 0,
    }));
  const introPoster = version?.introVideo?.status === 'READY' ? version.introVideo.posterUrl : undefined;
  const reviews: { rating: number }[] = course.reviews ?? [];
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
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

  const courseTitle = publishedCourseTitle(course, locale);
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

  const lessons = sections.flatMap((section) => section.lessons);
  const videos = lessons.filter((lesson) => lesson.type === 'VIDEO').length;
  const files = lessons.reduce((count, lesson) => count + (lesson.attachments?.length ?? 0), 0);
  const quizzes = lessons.filter((lesson) => lesson.quizId || lesson.type === 'QUIZ').length;
  const summary = [
    isEn ? `${formatLocaleNumber(sections.length, locale)} sections` : `${formatLocaleNumber(sections.length, locale)} أقسام`,
    t('courses.lessonsCount', { count: formatLocaleNumber(totalLessons, locale) }),
    durationMinutes > 0 ? t('courses.durationMinutes', { count: formatLocaleNumber(durationMinutes, locale) }) : '',
  ].filter(Boolean).join(' · ');

  const hasIncompleteEnCurriculum =
    isEn &&
    sections.some(
      (sec) =>
        !sec.titleEn ||
        (sec.lessons ?? []).some((lesson: any) => !lesson.titleEn),
    );

  return (
    <PublicPageLayout>
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_355px] lg:grid-rows-[auto_1fr] lg:gap-x-12 xl:gap-x-16">
        <header className="relative isolate min-w-0 space-y-4 py-6 lg:col-start-1 lg:row-start-1 lg:py-10">
          <div aria-hidden="true" className="absolute inset-0 -z-10 hidden bg-bosla-surface lg:block [box-shadow:0_0_0_100vmax_rgb(var(--bosla-rgb-surface))] [clip-path:inset(0_-100vmax)]" />
          <nav aria-label={isEn ? 'Breadcrumb' : 'مسار التنقل'} className="flex items-center gap-2 text-sm font-semibold text-bosla-tealText">
            <Link className="hover:underline" href="/courses">{isEn ? 'All courses' : 'كل الكورسات'}</Link>
            {categoryName && <><span aria-hidden="true">/</span><span>{categoryName}</span></>}
          </nav>
            <h1
              data-bosla-dynamic-source="course.title"
              data-bosla-dynamic-label={isEn ? 'Course Title (Catalog DB)' : 'عنوان الكورس (يُدار من إدارة الكورسات)'}
              data-bosla-admin-href="/admin/courses"
              className="text-balance [overflow-wrap:anywhere] text-2xl font-extrabold leading-snug text-bosla-ink sm:text-4xl lg:text-[2.4rem] lg:leading-[1.35]"
            >
              {courseTitle}
            </h1>
            <p
              data-bosla-dynamic-source="course.description"
              data-bosla-dynamic-label={isEn ? 'Course Description (Catalog DB)' : 'وصف الكورس (من إدارة الكورسات)'}
              data-bosla-admin-href="/admin/courses"
              className="line-clamp-3 break-words text-base leading-7 text-bosla-muted sm:text-lg"
            >
              {courseSubtitleOrDesc}
            </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            {reviews.length > 0 && (
              <a href="#course-reviews" className="inline-flex items-center gap-1 hover:underline">
                <strong>{average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</strong>
                <span className="flex text-amber-500" aria-hidden="true">
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star key={index} className={`h-4 w-4 ${index < Math.round(average) ? 'fill-current' : ''}`} />
                  ))}
                </span>
                <span className="text-bosla-tealText">({formatLocaleNumber(reviews.length, locale)} {isEn ? 'reviews' : 'تقييم'})</span>
              </a>
            )}
            <span className="inline-flex items-center gap-1.5"><Layers className="h-4 w-4" />{getDifficultyLabel(course.difficulty, locale)}</span>
            <a href="#course-curriculum" className="hover:underline">{t('courses.lessonsCount', { count: formatLocaleNumber(totalLessons, locale) })}</a>
          </div>
          <a href="#course-instructor" className="inline-flex items-center gap-2 text-sm">
            <img src={course.instructor?.avatarUrl || '/images/brand/instructor-1.webp'} alt="" className="h-8 w-8 rounded-full object-cover" />
            {isEn ? 'Created by' : 'تقديم'} <span className="font-bold text-bosla-tealText underline underline-offset-4">{course.instructor?.fullName}</span>
          </a>
        </header>

        <aside aria-label={isEn ? 'Course preview and enrollment' : 'معاينة الكورس والاشتراك'}
          className="z-10 min-w-0 self-start lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:mt-8 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:rounded-xl lg:border lg:border-bosla-line lg:bg-bosla-void lg:shadow-xl">
          <CourseIntroPreview key={course.id} lessons={previewLessons} courseId={course.id} slug={course.slug}
            introId={version?.introVideo?.status === 'READY' ? version.introVideo.id : undefined}
            posterUrl={introPoster || version?.thumbnailUrl}>
              <div className="relative bosla-preserve-dark bosla-image-frame aspect-video overflow-hidden rounded-xl lg:rounded-b-none bg-[#0B1440]">
                <img
                  src={introPoster || version?.thumbnailUrl || '/images/brand/course-biosecurity.webp'}
                  alt={courseTitle}
                  style={{
                    objectPosition: `${version?.coverFocalX ?? 50}% ${version?.coverFocalY ?? 50}%`,
                  }}
                  className={`h-full w-full ${
                    (!introPoster && !version?.thumbnailUrl) || version?.coverFitMode === 'CONTAIN' ? 'object-contain' : 'object-cover'
                  }`}
                />
                {version?.introVideo?.status === 'READY' && (
                  <Link href={`/learn/${course.slug}?intro=1`}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/35 text-white transition-colors hover:bg-black/40">
                    <span className="flex flex-col items-center gap-3 text-sm font-bold text-white drop-shadow-lg">
                      <span className="grid h-14 w-14 place-items-center rounded-full bg-white text-slate-950 shadow-lg"><Play className="ms-1 h-6 w-6 fill-current" aria-hidden="true" /></span>
                      {isEn ? 'Watch the introduction' : 'شاهد الفيديو التعريفي'}
                    </span>
                  </Link>
                )}
              </div>
          </CourseIntroPreview>
          <div className="space-y-3 pt-4 lg:p-5">
              <div className="flex flex-wrap items-center gap-3">
                {course.isFree ? <strong className="text-xl text-bosla-success">{isEn ? 'Free course' : 'كورس مجاني'}</strong> : (
                  <>
                    {course.allowIndividualPurchase !== false && Number(displayedPrice) > 0 && (
                      <strong data-bosla-dynamic-source="course.price" data-bosla-admin-href="/admin/courses"
                        data-bosla-dynamic-label={isEn ? 'Course price' : 'سعر الكورس'}
                        className="text-3xl font-extrabold text-bosla-ink"><bdi>{regionalPrice}</bdi></strong>
                    )}
                    <Badge tone={course.includedInMembership === false ? 'warning' : 'info'}>
                      {course.includedInMembership === false
                        ? (isEn ? 'Standalone purchase' : 'غير مشمول في الاشتراك الشهري والسنوي')
                        : <span data-bosla-i18n-key="courses.membershipBadge">{t('courses.membershipBadge')}</span>}
                    </Badge>
                  </>
                )}
              </div>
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
                titleAr={publishedCourseTitle(course, 'ar')}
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
            <CoursePlanner minutes={durationMinutes} id={course.id} />
            {totalLessons > 0 && <div className="border-t border-bosla-line pt-4">
              <h2 className="mb-3 font-extrabold">{isEn ? 'This course includes' : 'ماذا يشمل الكورس؟'}</h2>
              <ul className="grid grid-cols-2 gap-3 text-sm text-bosla-muted lg:grid-cols-1">
                {durationMinutes > 0 && <li className="flex items-center gap-2"><Clock className="h-4 w-4" />{t('courses.durationMinutes', { count: formatLocaleNumber(durationMinutes, locale) })}</li>}
                {videos > 0 && <li className="flex items-center gap-2"><PlayCircle className="h-4 w-4" />{formatLocaleNumber(videos, locale)} {isEn ? 'video lessons' : 'درس فيديو'}</li>}
                {files > 0 && <li className="flex items-center gap-2"><FileText className="h-4 w-4" />{formatLocaleNumber(files, locale)} {isEn ? 'resources' : 'ملف مرفق'}</li>}
                {quizzes > 0 && <li className="flex items-center gap-2"><FileQuestion className="h-4 w-4" />{formatLocaleNumber(quizzes, locale)} {isEn ? 'quizzes' : 'اختبار'}</li>}
                {totalLessons > videos + quizzes && <li className="flex items-center gap-2"><FileText className="h-4 w-4" />{isEn ? 'Reading materials' : 'دروس نصية'}</li>}
              </ul>
            </div>}
          </div>
        </aside>

        <div className="min-w-0 space-y-8 py-7 lg:col-start-1 lg:row-start-2">
          {hasIncompleteEnCurriculum && (
            <AlertBanner tone="info">
              {t('courses.courseTranslationNotice')}
            </AlertBanner>
          )}
          {objectives.length > 0 && (
            <section className="rounded-xl border border-bosla-line p-5 sm:p-6">
              <h2 className="text-xl font-extrabold text-bosla-ink mb-4">
                {isEn?'What will you be able to do?':'بعد الكورس ده هتقدر تعمل إيه؟'}
              </h2>
              <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                {objectives.map((obj, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm leading-6 text-bosla-ink">
                    <Check className="h-4 w-4 text-bosla-success shrink-0 mt-1" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section id="course-curriculum" className="scroll-mt-28">
            <h2 className="text-2xl font-extrabold">{isEn ? 'Course content' : 'محتوى الكورس'}</h2>
            <div className="my-2 flex flex-wrap items-center justify-between gap-x-4">
              <p className="text-sm text-bosla-muted">{summary}</p>
              {sections.length > 1 && <CurriculumToggle isEn={isEn} />}
            </div>
            <div id="course-modules" className="divide-y divide-bosla-line overflow-hidden rounded-xl border border-bosla-line">
              {!sections.length && <p className="p-4 text-sm text-bosla-muted">{isEn ? 'No lessons published yet.' : 'لم تُنشر دروس لهذا الكورس بعد.'}</p>}
              {sections.map((sec, sIdx) => (
                <details
                  key={sec.id}
                  open={sIdx === 0}
                  className="overflow-hidden"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-bosla-surface px-4 py-4 transition-colors hover:bg-bosla-surfaceHover">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChevronDown className="bosla-chevron h-4 w-4 text-bosla-tealText shrink-0" />
                      <h3 className="text-sm font-extrabold text-bosla-ink [overflow-wrap:anywhere] tabular-nums">
                        {formatLocaleNumber(sIdx + 1, locale)}.{' '}
                        {resolveLocalizedField(sec.titleAr, sec.titleEn, locale).value}
                      </h3>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-bosla-muted tabular-nums">
                      {t('courses.lessonsCount', {
                        count: formatLocaleNumber(sec.lessons.length, locale),
                      })}
                    </span>
                  </summary>
                  <div className="divide-y divide-bosla-line border-t border-bosla-line">
                    {sec.lessons.map((lesson: any) => (
                      <div
                        key={lesson.id}
                        className="relative flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm [overflow-wrap:anywhere]"
                      >
                        <div className="flex items-center gap-2.5">
                          {lesson.isFreePreview || course.isFree ? (
                            <PlayCircle className="h-4 w-4 text-bosla-tealText shrink-0" />
                          ) : (
                            <Lock className="h-4 w-4 text-bosla-muted shrink-0" />
                          )}
                          {lesson.isFreePreview || course.isFree ? (
                            <Link href={`/learn/${course.slug}?lesson=${encodeURIComponent(lesson.id)}`}
                              className="font-bold text-bosla-tealText underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:underline">
                              {resolveLocalizedField(lesson.titleAr, lesson.titleEn, locale).value}
                            </Link>
                          ) : (
                            <span className="font-semibold text-bosla-ink">{resolveLocalizedField(lesson.titleAr, lesson.titleEn, locale).value}</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-bosla-muted tabular-nums">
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
                          {lesson.durationSeconds > 0 && (
                            <span dir="ltr" className="tabular-nums">
                              {Math.floor(lesson.durationSeconds / 60)}:{String(lesson.durationSeconds % 60).padStart(2, '0')}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </section>
          {requirements.length > 0 && (
            <section>
              <h3 className="text-xl font-extrabold text-bosla-ink mb-3">
                {t('courses.requirementsHeading')}
              </h3>
              <ul className="space-y-2 text-sm text-bosla-muted">
                {requirements.map((req, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-bosla-tealText font-extrabold">•</span>
                    <span>{req}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section id="course-overview" className="scroll-mt-28">
            <h2 className="text-xl font-extrabold text-bosla-ink mb-3">
              {isEn ? 'About This Course' : 'عن هذا الكورس'}
            </h2>
            <p className="text-sm sm:text-base leading-[1.8] text-bosla-muted whitespace-pre-line">
              {courseDesc}
            </p>
          </section>
          <section className="space-y-2 border-t border-bosla-line pt-5">
            <h2 className="mb-3 text-xl font-bold">{isEn?'Course questions':'أسئلة عن الكورس'}</h2>
            <details><summary className="cursor-pointer py-3 font-semibold">{isEn?'How do I get access?':'إزاي أبدأ الكورس؟'}</summary>
              <p>{course.isFree ? (isEn?'Sign in to enroll for free.':'سجّل دخولك للالتحاق مجانًا.') :
                [course.allowIndividualPurchase!==false && (isEn?'Individual purchase':'شراء الكورس بشكل منفرد'),course.includedInMembership!==false && (isEn?'A membership covering this course':'عضوية تشمل الكورس ده')].filter(Boolean).join(isEn?' or ':' أو ') || (isEn?'Contact the academy':'تواصل مع الأكاديمية')}</p>
            </details>
            <details><summary className="cursor-pointer py-3 font-semibold">{isEn?'Can I try a lesson?':'أقدر أجرب درس قبل الاشتراك؟'}</summary>
              {sections.some(sec=>sec.lessons.some((ls:{isFreePreview:boolean})=>ls.isFreePreview))||course.isFree ?
                <a className="underline" href="#course-curriculum">{isEn?'See available lessons':'شوف الدروس المتاحة في المحتوى'}</a> :
                (isEn?'No free lessons right now.':'مفيش درس مجاني متاح حاليًا.')}
            </details>
            <details>
              <summary className="cursor-pointer py-3 font-semibold">{isEn?'What does a certificate look like?':'شكل الشهادة بيكون إزاي؟'}</summary>
              <div className="mx-auto my-4 max-w-lg space-y-3 rounded-lg border-4 border-double border-bosla-line bg-bosla-surface p-6 text-center">
                <p className="text-sm font-bold text-bosla-tealText">BOSLA BUSINESS ACADEMY</p>
                <p className="text-xl font-bold">{isEn?'Sample completion certificate':'نموذج شهادة إتمام'}</p>
                <p>{isEn?'Learner name':'اسم المتدرب'}</p>
                <strong>{courseTitle}</strong>
                <p className="text-xs text-bosla-muted">{isEn?'Illustration only. Eligibility and final design depend on the program.':'نموذج توضيحي غير صالح للاعتماد. الشروط والتصميم النهائي حسب البرنامج.'}</p>
              </div>
            </details>
          </section>
          <section id="course-instructor" className="scroll-mt-28 space-y-4 border-t border-bosla-line pt-6">
            <h2 className="text-xl font-extrabold">{isEn ? 'Instructor' : 'عن المدرب'}</h2>
            <div className="flex items-center gap-4">
              <img src={course.instructor?.avatarUrl || '/images/brand/instructor-1.webp'} alt="" className="h-20 w-20 rounded-full object-cover" />
              <div>
                <h3 className="text-lg font-bold text-bosla-tealText">{course.instructor?.fullName}</h3>
                <p className="text-sm text-bosla-muted">{instructorHeadline}</p>
              </div>
            </div>
            <IntroClip id={course.instructor?.publicIntroId}/>
            {instructorBioOrHeadline !== instructorHeadline && <p className="leading-8 text-bosla-muted">{instructorBioOrHeadline}</p>}
          </section>
          {course.instructorAssignments?.length > 0 && (
            <Card className="p-6 space-y-3">
              <h3 className="text-base font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Certified Training Team (${formatLocaleNumber(course.instructorAssignments.length, locale)})`
                  : `فريق التدريب المعتمد للبرنامج (${formatLocaleNumber(course.instructorAssignments.length, locale)})`}
              </h3>
              <div className="space-y-2.5">
                {course.instructorAssignments.map((a: any) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-3 rounded-xl border border-[#8CA2FF]/16 bg-bosla-surface p-3"
                  >
                    <img
                      src={a.instructor?.avatarUrl || '/images/brand/instructor-1.webp'}
                      alt={a.instructor?.fullName}
                      className="h-10 w-10 rounded-full object-cover border border-[#8CA2FF]/35 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-bosla-ink truncate">
                        {a.instructor?.fullName}
                      </p>
                      <p className="text-xs text-bosla-tealText truncate">
                        {resolveLocalizedField(a.roleTitleAr || '', a.roleTitleEn, locale).value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
          {/* Reviews */}
          {course.reviews?.length > 0 && (
            <section id="course-reviews" className="scroll-mt-28 border-t border-bosla-line pt-6">
              <h2 className="text-xl font-extrabold text-bosla-ink mb-4 tabular-nums">
                {isEn
                  ? `Trainee Ratings & Reviews (${formatLocaleNumber(course.reviews.length, locale)})`
                  : `تقييمات المتدربين (${formatLocaleNumber(course.reviews.length, locale)})`}
              </h2>
              <div className="space-y-4">
                {course.reviews.map((rev: any) => (
                  <div key={rev.id} className="rounded-xl border border-[#8CA2FF]/16 bg-bosla-surface p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-bosla-ink">
                          {rev.user?.fullName}
                        </p>
                        {rev.instructor?.fullName && (
                          <span className="text-xs font-semibold text-bosla-tealText">
                            {isEn ? 'Instructor review: ' : 'تقييم المدرب: '}
                            {rev.instructor.fullName}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-bosla-tealText tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          {isEn ? 'Course:' : 'الكورس:'}
                          {Array.from({ length: rev.rating }).map((_, idx) => (
                            <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                          ))}
                        </span>
                        {(rev.contentRating||rev.practiceRating) && <p className="my-2 flex flex-wrap gap-4 text-sm text-bosla-muted">
                          {!!rev.contentRating && <span>{isEn?'Content':'المحتوى'} {rev.contentRating}/5</span>}
                          {!!rev.practiceRating && <span>{isEn?'Practice':'التطبيق العملي'} {rev.practiceRating}/5</span>}
                        </p>}
                        {rev.instructorRating && (
                          <span className="text-bosla-success">
                            {isEn ? 'Instructor: ' : 'المدرب: '}
                            {formatLocaleNumber(rev.instructorRating, locale)}/
                            {formatLocaleNumber(5, locale)}
                          </span>
                        )}
                      </div>
                    </div>
                    {rev.commentAr && (
                      <p className="text-sm text-bosla-muted">
                        <bdi>{rev.commentAr}</bdi>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
          {(course.learningPathLinks?.length > 0 || course.diplomaLinks?.length > 0) && (
            <Card className="p-6 space-y-3">
              <h3 className="text-base font-extrabold text-bosla-ink">
                {isEn ? 'This course is part of:' : 'هذا الكورس جزء من:'}
              </h3>
              {course.learningPathLinks?.map((linkItem: any) => (
                <Link
                  key={linkItem.learningPath.id}
                  href={`/learning-paths/${linkItem.learningPath.slug}`}
                  className="flex items-center gap-2 rounded-xl border border-[#8CA2FF]/18 bg-bosla-surface p-3 transition-colors hover:border-[#8CA2FF]"
                >
                  <Layers className="h-4 w-4 text-bosla-tealText shrink-0" />
                  <span className="text-sm font-bold text-bosla-ink">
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
                  <span className="text-sm font-bold text-bosla-ink">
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
        </div>
      </div>
    </PublicPageLayout>
  );
}
