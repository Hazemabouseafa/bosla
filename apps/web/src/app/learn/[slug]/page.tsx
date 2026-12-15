'use client';

import { chooseLesson, normalizeSearch } from '@/lib/learning-navigation';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileDown,
  FileQuestion,
  Lock,
  PlayCircle,
  Send,
  Star,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { CourseCommunityPanel } from '@/components/community/CourseCommunityPanel';
import { LessonQaSection } from '@/components/community/LessonQaSection';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaHlsPlayer } from '@/components/player/BoslaHlsPlayer';
import { ProgressRingSvg } from '@/components/svg/ProgressRingSvg';
import {
  PaymentGatewaySelector,
  useAvailablePaymentGateways,
} from '@/components/checkout/PaymentGatewaySelector';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  SkeletonDashboardGrid,
  inputClassName,
} from '@/components/ui/primitives';

export default function CoursePlayerPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { user, isLoading: authLoading, pushToast } = useAuth();
  const { isEn, isRtl, t, pick, formatNumber, formatEgp, formatApiError } = useI18n();
  useI18nScopes(['learning', 'public']);

  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  // Community & Video Timestamp Integration state
  const [activeTab, setActiveTab] = useState<'lesson' | 'community'>('lesson');
  const [seekToSeconds, setSeekToSeconds] = useState<number | null>(null);
  const [seekTriggerKey, setSeekTriggerKey] = useState<number>(0);
  const [deepLinkQuestionId, setDeepLinkQuestionId] = useState<string | null>(null);
  const livePlaybackSecondsRef = useRef<number>(0);
  const livePlaybackDurationRef = useRef<number>(0);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const autoEnrolledCourseRef = useRef<string | null>(null);
  const introInitCourseRef = useRef<string | null>(null);
  const [introViewActive, setIntroViewActive] = useState(false);
  const [introPlaying, setIntroPlaying] = useState(false);
  const [returnQuery, setReturnQuery] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [lessonSearch, setLessonSearch] = useState('');
  const [introActionBusy, setIntroActionBusy] = useState(false);

  // Quiz state
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizResult, setQuizResult] = useState<any | null>(null);

  // Competency Request + Direct Purchase + Dual Program/Instructor Review state
  const [compNotes, setCompNotes] = useState('');
  const [compEvidenceUrl, setCompEvidenceUrl] = useState('');
  const [compBusy, setCompBusy] = useState(false);
  const [buyBusy, setBuyBusy] = useState(false);
  const {
    loading: gatewaysLoading,
    gateways: activeGateways,
    selectedGateway,
    setSelectedGateway,
    hasNoneAvailable,
  } = useAvailablePaymentGateways();

  const [revCourseRating, setRevCourseRating] = useState(5);
  const [revInstructorRating, setRevInstructorRating] = useState(5);
  const [revInstructorId, setRevInstructorId] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    setReturnQuery(window.location.search);
    const lessonParam = sp.get('lesson');
    const tParam = sp.get('t');
    const questionParam = sp.get('question');
    const tabParam = sp.get('tab');

    if (tabParam === 'community') {
      setActiveTab('community');
    }
    if (lessonParam) {
      setSelectedLessonId(lessonParam);
      setActiveTab('lesson');
    }
    if (tParam !== null && !Number.isNaN(Number(tParam))) {
      setSeekToSeconds(Math.max(0, Math.floor(Number(tParam))));
      setSeekTriggerKey((k) => k + 1);
    }
    if (questionParam) {
      setDeepLinkQuestionId(questionParam);
    }
  }, []);

  const playerI18nRef = useRef({ isEn, formatApiError });
  playerI18nRef.current = { isEn, formatApiError };

  const loadPlayer = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!slug) return;
      if (!opts?.silent) {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await apiFetch<any>(
          `/learning/courses/${encodeURIComponent(slug)}/player`,
        );
        if (
          user &&
          res?.access?.allowed &&
          !res?.hasStartedCourse &&
          user.role === 'STUDENT' &&
          autoEnrolledCourseRef.current !== res.course?.id
        ) {
          autoEnrolledCourseRef.current = res.course.id;
          try {
            await apiFetch(`/learning/courses/${res.course.id}/enroll`, {
              method: 'POST',
            });
          } catch {
            // Non-fatal fallback: community UI still offers manual enroll button
          }
        }
        setData(res);
        if (
          res?.course?.id &&
          introInitCourseRef.current !== res.course.id
        ) {
          introInitCourseRef.current = res.course.id;
          const search = new URLSearchParams(window.location.search);
          const shouldAutoShowIntro = Boolean(
            res?.access?.allowed &&
              res?.introVideo?.status === 'READY' &&
              (search.get('intro') === '1' || (!search.has('lesson') && !search.has('tab') && !res?.progress?.length && !res?.introState?.seenOrSkipped)),
          );
          setIntroViewActive(shouldAutoShowIntro);
        }
        if (res?.course?.instructor?.id) {
          setRevInstructorId((prev) => prev || res.course.instructor.id);
        }
        if (res?.myReview) {
          setRevCourseRating(res.myReview.rating ?? 5);
          setRevInstructorRating(res.myReview.instructorRating ?? res.myReview.rating ?? 5);
          if (res.myReview.instructorId) setRevInstructorId(res.myReview.instructorId);
          setRevComment(res.myReview.commentAr || '');
        }
        setSelectedLessonId((prev) => {
          const all = (res.sections ?? []).flatMap((s: any) => s.lessons ?? []);
          return chooseLesson(all, res.progress ?? [], prev);
        });
      } catch (err: any) {
        setError(
          playerI18nRef.current.formatApiError(
            err,
            playerI18nRef.current.isEn
              ? 'Unable to load course player data.'
              : 'تعذر تحميل بيانات مشغل الكورس.',
          ),
        );
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [slug, user],
  );

  useEffect(() => {
    if (!authLoading) {
      void loadPlayer();
    }
  }, [user, authLoading, loadPlayer]);

  const progressMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of data?.progress ?? []) {
      map.set(p.lessonStableKey, p);
    }
    return map;
  }, [data?.progress]);

  const allLessons: any[] = useMemo(
    () => (data?.sections ?? []).flatMap((s: any) => s.lessons ?? []),
    [data?.sections],
  );

  const term = normalizeSearch(lessonSearch);
  const visibleSections = (data?.sections ?? []).map((section: {
    id: string; titleAr: string; titleEn?: string; lessons: typeof allLessons;
  }, index: number) => ({
    ...section, index,
    lessons: !term || normalizeSearch(pick(section, 'title').text).includes(term)
      ? section.lessons
      : section.lessons.filter((item) => normalizeSearch(pick(item, 'title').text).includes(term)),
  })).filter((section: { lessons: typeof allLessons }) => section.lessons.length);

  const currentLesson = useMemo(
    () => allLessons.find((l) => l.id === selectedLessonId) ?? allLessons[0] ?? null,
    [allLessons, selectedLessonId],
  );

  const currentProgress = currentLesson
    ? progressMap.get(currentLesson.stableKey)
    : null;

  const canPlayIntroVideo = Boolean(
    data?.introVideo &&
      data.introVideo.status === 'READY' &&
      (data?.access?.allowed ||
        (user &&
          (user.role === 'INSTRUCTOR' ||
            user.role === 'ADMIN' ||
            user.role === 'SUPER_ADMIN'))),
  );

  const handlePersistIntroOutcome = useCallback(
    async (action: 'SKIPPED' | 'WATCHED') => {
      if (!data?.course?.id || introActionBusy) return;
      setIntroActionBusy(true);
      try {
        const res = await apiFetch<any>(`/learning/courses/${data.course.id}/intro-state`, {
          method: 'POST',
          body: JSON.stringify({
            action,
            positionSeconds: Math.max(0, Math.floor(livePlaybackSecondsRef.current || 0)),
          }),
        });
        setData((prev: any) =>
          prev
            ? {
                ...prev,
                introState: res ?? {
                  seenOrSkipped: true,
                  watchedAt: action === 'WATCHED' ? new Date().toISOString() : prev.introState?.watchedAt ?? null,
                  skippedAt: action === 'SKIPPED' ? new Date().toISOString() : prev.introState?.skippedAt ?? null,
                },
              }
            : prev,
        );
      } catch {
        // Non-blocking fallback so student always reaches lessons smoothly
      } finally {
        setIntroActionBusy(false);
        setIntroViewActive(false);
      }
    },
    [data?.course?.id, introActionBusy],
  );

  const completedCount = allLessons.filter(
    (l) => progressMap.get(l.stableKey)?.isCompleted,
  ).length;
  const courseProgressPercent =
    allLessons.length > 0 ? Math.round((completedCount / allLessons.length) * 100) : 0;
  const currentLessonIndex = currentLesson
    ? allLessons.findIndex((l) => l.id === currentLesson.id)
    : -1;
  const prevLesson =
    currentLessonIndex > 0 ? allLessons[currentLessonIndex - 1] : null;
  const nextLesson =
    currentLessonIndex >= 0 && currentLessonIndex + 1 < allLessons.length
      ? allLessons[currentLessonIndex + 1]
      : null;

  const jumpToLessonAndSeek = (
    targetLessonId: string,
    seconds: number | null,
  ) => {
    setActiveTab('lesson');
    setIntroViewActive(false);
    setIntroPlaying(false);
    setOutlineOpen(false);
    setLessonSearch('');
    if (seconds === null) setSeekToSeconds(null);
    setSelectedLessonId(targetLessonId);
    setQuizResult(null);
    setAnswers({});
    setDeepLinkQuestionId(null);
    if (seconds !== null && Number.isFinite(seconds)) {
      setSeekToSeconds(Math.max(0, Math.floor(seconds)));
      setSeekTriggerKey((k) => k + 1);
    }
    requestAnimationFrame(() => {
      playerContainerRef.current?.focus({ preventScroll: true });
      playerContainerRef.current?.scrollIntoView({ block: 'start' });
    });
  };

  const markArticleCompleted = async () => {
    if (!currentLesson) return;
    try {
      const res = await apiFetch<any>(`/learning/lessons/${currentLesson.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({
          watchedSeconds: Math.max(currentLesson.durationSeconds || 60, 1),
          durationSeconds: Math.max(currentLesson.durationSeconds || 60, 1),
          isCompleted: true,
        }),
      });
      pushToast(
        isEn ? 'Lesson completion saved successfully' : 'تم تسجيل إتمام الدرس بنجاح',
        'success',
      );
      if (res?.issuedCertificate) {
        pushToast(
          isEn
            ? `Congratulations! Your certificate was issued: ${res.issuedCertificate.certificateCode}`
            : `تهانينا! صدرت شهادتك برمز ${res.issuedCertificate.certificateCode}`,
          'success',
        );
      }
      await loadPlayer({ silent: true });
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to save progress' : 'تعذر حفظ التقدم'),
        'error',
      );
    }
  };

  const handleQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentLesson?.quiz) return;
    setQuizBusy(true);
    try {
      const idemKey = `qz-${currentLesson.quiz.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await apiFetch<any>(
        `/learning/quizzes/${currentLesson.quiz.id}/attempts`,
        {
          method: 'POST',
          body: JSON.stringify({ answers, idempotencyKey: idemKey }),
        },
      );
      setQuizResult(res);
      pushToast(
        res.passed
          ? isEn
            ? `Well done! You passed the quiz with ${formatNumber(res.scorePercent)}%`
            : `أحسنت! اجتزت الاختبار بنسبة ${formatNumber(res.scorePercent)}%`
          : isEn
            ? `You scored ${formatNumber(res.scorePercent)}% — try again`
            : `حصلت على ${formatNumber(res.scorePercent)}% — حاول مرة أخرى`,
        res.passed ? 'success' : 'info',
      );
      await loadPlayer({ silent: true });
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to submit quiz answers' : 'تعذر إرسال إجابات الاختبار'),
        'error',
      );
    } finally {
      setQuizBusy(false);
    }
  };

  const handleDirectCoursePurchase = async () => {
    if (!data?.course?.id) return;
    setBuyBusy(true);
    try {
      const res = await apiFetch<{ checkoutUrl: string }>('/memberships/checkout-item', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'COURSE',
          targetId: data.course.id,
          gateway: selectedGateway,
          locale: isEn ? 'en' : 'ar',
        }),
      });
      if (res?.checkoutUrl) {
        if (res.checkoutUrl.startsWith('/')) {
          window.location.href = res.checkoutUrl;
        } else {
          window.location.assign(res.checkoutUrl);
        }
      }
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to start checkout' : 'تعذر بدء عملية الدفع الإلكتروني'),
        'error',
      );
    } finally {
      setBuyBusy(false);
    }
  };

  const handleRequestCompetency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.course?.id) return;
    setCompBusy(true);
    try {
      await apiFetch('/learning/competency-requests', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'COURSE',
          courseId: data.course.id,
          studentNotesAr: compNotes.trim() || undefined,
          evidenceUrl: compEvidenceUrl.trim() || undefined,
        }),
      });
      pushToast(
        isEn
          ? 'Competency certificate request sent to admin and instructor'
          : 'تم إرسال طلب شهادة الكفاءة المهنية إلى الإدارة والمدرب بنجاح',
        'success',
      );
      await loadPlayer({ silent: true });
    } catch (err: any) {
      pushToast(
        formatApiError(
          err,
          isEn ? 'Unable to submit competency request' : 'تعذر إرسال طلب شهادة الكفاءة',
        ),
        'error',
      );
    } finally {
      setCompBusy(false);
    }
  };

  const handleSubmitDualReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.course?.id) return;
    setRevBusy(true);
    try {
      await apiFetch('/learning/reviews', {
        method: 'POST',
        body: JSON.stringify({
          courseId: data.course.id,
          instructorId: revInstructorId || data.course.instructor?.id,
          rating: Number(revCourseRating),
          instructorRating: Number(revInstructorRating),
          commentAr: revComment.trim() || undefined,
        }),
      });
      pushToast(
        isEn ? 'Course and instructor review saved successfully' : 'تم حفظ تقييمك للدورة والمدرب بنجاح',
        'success',
      );
      await loadPlayer({ silent: true });
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to save review' : 'تعذر حفظ التقييم'),
        'error',
      );
    } finally {
      setRevBusy(false);
    }
  };

  if (authLoading || loading) {
    return (
      <PublicPageLayout>
        <div className="py-6">
          <SkeletonDashboardGrid />
        </div>
      </PublicPageLayout>
    );
  }

  if (error || !data) {
    return (
      <PublicPageLayout>
        <section className="mx-auto max-w-2xl px-4 py-16 space-y-4 text-center">
          <AlertBanner tone="danger">
            {error || (isEn ? 'Unable to open course' : 'تعذر فتح الكورس')}
          </AlertBanner>
          {!user && (
            <Link href={`/login?next=${encodeURIComponent(`/learn/${slug}${returnQuery}`)}`}>
              <Button variant="primary">{isEn ? 'Sign In' : 'تسجيل الدخول'}</Button>
            </Link>
          )}
        </section>
      </PublicPageLayout>
    );
  }

  return (
    <PublicPageLayout>
      {/* Masterclass Theatre Top Navigation & Progress Header */}
      <section className="relative overflow-hidden bg-[#050A24] text-[#EEF0FF] border-b border-[#8CA2FF]/16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bosla-blueprint-grid opacity-30"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-3 sm:px-6 sm:py-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <Link
                href={`/courses/${data.course.slug}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8CA2FF] hover:underline"
              >
                {isRtl ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
                {isEn ? 'Back to course page' : 'العودة إلى صفحة الكورس'}
              </Link>
              <h1 className="text-lg font-extrabold sm:text-2xl text-[#EEF0FF]">
                {pick(data.course, 'title').text}
              </h1>
            </div>

            <div className="hidden sm:flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-[#8CA2FF]/22 bg-[#0B1440]/90 px-3.5 py-2 text-xs tabular-nums">
                <span className="text-[#A9B1E0]">
                  {isEn ? 'Completion: ' : 'نسبة الإنجاز: '}
                </span>
                <strong className="text-[#8CA2FF] font-extrabold">
                  {formatNumber(courseProgressPercent)}% ({formatNumber(completedCount)}/{formatNumber(allLessons.length)})
                </strong>
              </div>
              <Badge tone={data.access.allowed ? 'success' : 'warning'}>
                {data.access.allowed
                  ? isEn
                    ? 'Membership / Access Active'
                    : 'العضوية / الصلاحية مفعّلة'
                  : isEn
                    ? 'Free Preview Mode Only'
                    : 'وضع المعاينة المجانية فقط'}
              </Badge>
            </div>
          </div>

          {/* Learning / Course Community Switcher */}
          <div className="flex flex-wrap items-center gap-2 sm:border-t sm:border-[#8CA2FF]/14 sm:pt-3">
            <Button
              type="button"
              variant={activeTab === 'lesson' ? 'primary' : 'glass'}
              size="sm"
              onClick={() => setActiveTab('lesson')}
            >
              <BookOpen className="h-4 w-4" />
              {isEn ? 'Lessons' : 'الدروس'}
            </Button>
            {canPlayIntroVideo && !introViewActive && (
              <Button
                type="button"
                variant="glass"
                size="sm"
                data-testid="watch-course-intro-btn"
                onClick={() => {
                  setActiveTab('lesson');
                  setOutlineOpen(false);
                  setIntroPlaying(false);
                  setIntroViewActive(true);
                  playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              >
                <PlayCircle className="h-4 w-4 text-[#8CA2FF]" />
                {t('player.introWatchBtn')}
              </Button>
            )}
            <Button
              type="button"
              variant={activeTab === 'community' ? 'primary' : 'glass'}
              size="sm"
              onClick={() => setActiveTab('community')}
            >
              <Users className="h-4 w-4" />
              {isEn ? 'Course community' : 'مجتمع الكورس'}
            </Button>
            {activeTab === 'community' && <Link href={`/courses/${data.course.slug}/community`} className="ms-auto">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-[#A9B1E0] hover:bg-[#18266E] hover:text-[#EEF0FF]"
              >
                {isEn ? 'Open Full Community Page ↗' : 'فتح صفحة المجتمع الكاملة ↗'}
              </Button>
            </Link>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-3 sm:px-6 sm:py-6 space-y-6">
        {activeTab === 'community' ? (
          <CourseCommunityPanel
            courseSlug={data.course.slug}
            lessons={allLessons.map((l) => ({
              id: l.id,
              titleAr: l.titleAr,
              titleEn: l.titleEn ?? null,
              type: l.type,
              durationSeconds: l.durationSeconds ?? 0,
            }))}
            initialQuestionId={deepLinkQuestionId}
            onNavigateToLessonTimestamp={(lessonId, seconds) =>
              jumpToLessonAndSeek(lessonId, seconds)
            }
            onEnrolled={() => void loadPlayer({ silent: true })}
          />
        ) : (
        <div className="grid gap-3 lg:gap-6 lg:grid-cols-12">
          {allLessons.length > 0 && (
            <button type="button" aria-controls="course-outline" aria-expanded={outlineOpen}
              onClick={() => setOutlineOpen((open) => !open)}
              className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-bosla-line px-4 text-sm font-bold text-bosla-ink lg:hidden">
              <BookOpen className="h-4 w-4" />
              {isEn ? 'Course lessons' : 'دروس الكورس'}
              <span className="ms-auto tabular-nums">{formatNumber(currentLessonIndex + 1)} / {formatNumber(allLessons.length)}</span>
              <ChevronDown className={outlineOpen ? 'h-4 w-4 rotate-180' : 'h-4 w-4'} />
            </button>
          )}
          {/* Sticky Syllabus Sidebar */}
          <aside id="course-outline" className={`${outlineOpen ? "block" : "hidden"} min-w-0 lg:block lg:order-1 lg:col-span-4 lg:sticky lg:top-24 lg:self-start`}>
            <Card spotlight className="p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-[#8CA2FF]/16 pb-3.5">
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#8CA2FF]" />
                    {t('player.lessonCurriculum')}
                  </h2>
                  <p className="text-xs text-[#A9B1E0] tabular-nums">
                    {isEn
                      ? `Completed ${formatNumber(completedCount)} of ${formatNumber(allLessons.length)} lessons`
                      : `مكتمل ${formatNumber(completedCount)} من ${formatNumber(allLessons.length)} دروس`}
                  </p>
                </div>
                <ProgressRingSvg
                  percent={courseProgressPercent}
                  size={62}
                  strokeWidth={6}
                  tone={courseProgressPercent === 100 ? 'emerald' : 'accent'}
                />
              </div>

              {allLessons.length > 4 && (
                <input type="search" className={inputClassName} value={lessonSearch}
                  onChange={(event) => setLessonSearch(event.target.value)}
                  aria-label={isEn ? 'Search lessons' : 'بحث في الدروس'}
                  placeholder={isEn ? 'Search lessons or sections' : 'ابحث باسم الدرس أو القسم'} />
              )}
              {term && !visibleSections.length && (
                <p role="status" className="text-sm text-bosla-ink">{isEn ? 'No matching lessons' : 'مفيش دروس بالاسم ده'}</p>
              )}
              <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pe-1">
                {visibleSections.map((sec: { id: string; index: number; titleAr: string; lessons: typeof allLessons }) => (
                  <details
                    key={sec.id + (term ? "-search" : "")}
                    open={Boolean(term) || sec.lessons.some((item) => item.id === currentLesson?.id)}
                    className="rounded-xl border border-[#8CA2FF]/16 bg-[#0B1440]/85 overflow-hidden"
                  >
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-extrabold text-[#EEF0FF] hover:bg-[#18266E]/45">
                      <span className="flex items-center gap-1.5 min-w-0 truncate tabular-nums">
                        <ChevronDown className="bosla-chevron h-3.5 w-3.5 text-[#8CA2FF] shrink-0" />
                        <span className="truncate">
                          {formatNumber(sec.index + 1)}. {pick(sec, 'title').text}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[#A9B1E0] tabular-nums">
                        {formatNumber(sec.lessons?.length ?? 0)}
                      </span>
                    </summary>
                    <div className="space-y-1 p-1.5 border-t border-[#8CA2FF]/12 bg-[#070D2B]/40">
                      {sec.lessons.map((lesson: any) => {
                        const isDone = Boolean(
                          progressMap.get(lesson.stableKey)?.isCompleted,
                        );
                        const isActive = !introViewActive && currentLesson?.id === lesson.id;
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            aria-current={isActive ? 'step' : undefined}
                            onClick={() => jumpToLessonAndSeek(lesson.id, null)}
                            className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-start text-sm font-semibold transition-colors cursor-pointer ${
                              isActive
                                ? 'border-[#8CA2FF]/65 bg-[#18266E] text-[#EEF0FF]'
                                : 'border-transparent hover:bg-[#0F1A4A] text-[#A9B1E0] hover:text-[#EEF0FF]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {isDone ? (
                                <CheckCircle2 className="h-4 w-4 text-[#77E2B5] shrink-0" />
                              ) : lesson.hasAccess ? (
                                <PlayCircle
                                  className={`h-4 w-4 shrink-0 ${
                                    isActive ? 'text-[#8CA2FF]' : 'text-[#A9B1E0]'
                                  }`}
                                />
                              ) : (
                                <Lock className="h-4 w-4 text-[#A9B1E0] shrink-0" />
                              )}
                              <span className="break-words">{pick(lesson, 'title').text}</span>
                            </span>
                            {lesson.isFreePreview && !data.access.allowed && (
                              <span className="shrink-0 text-[10px] font-bold text-[#77E2B5]">
                                {isEn ? 'Free' : 'مجاني'}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </details>
                ))}
              </div>

            </Card>
          </aside>
          {/* Active Lesson Stage */}
          <div ref={playerContainerRef} tabIndex={-1} className="min-w-0 scroll-mt-24 order-1 lg:order-2 lg:col-span-8 space-y-6">
            {isEn &&
              Boolean(
                pick(data.course, 'title').isFallback ||
                  (currentLesson &&
                    (pick(currentLesson, 'title').isFallback ||
                      (currentLesson.articleContentAr &&
                        pick(currentLesson, 'articleContent').isFallback))),
              ) && (
                <AlertBanner tone="info">{t('courses.courseTranslationNotice')}</AlertBanner>
              )}

            {introViewActive && canPlayIntroVideo ? (
              <Card
                data-testid="course-intro-player-stage"
                className="-mx-4 overflow-hidden max-sm:rounded-none border-[#8CA2FF]/35 bg-[#0B1440] sm:mx-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22307A] px-3 py-2 sm:px-5 sm:py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{t('player.introBadge')}</Badge>
                    {data.introVideo?.singleLanguageOnly && (
                      <Badge tone="warning" data-testid="course-intro-single-language-badge">
                        {t('player.introSingleLanguageBadge')}
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="gold"
                    size="sm"
                    data-testid="skip-course-intro-btn"
                    disabled={introActionBusy}
                    onClick={() => void handlePersistIntroOutcome('SKIPPED')}
                  >
                    {t('player.introSkipBtn')}
                  </Button>
                </div>
                <div className="bosla-image-frame bg-[#050A24]">
                  {introPlaying ? (
                  <BoslaHlsPlayer
                    playbackMode="intro"
                    startPlaying
                    courseId={data.course.id}
                    lessonId={`intro:${data.course.id}`}
                    posterUrl={data.introVideo.posterUrl}
                    videoAssetId={data.introVideo.id}
                    initialVideoStatus={data.introVideo.status}
                    canRetranscode={Boolean(
                      user &&
                        (user.role === 'INSTRUCTOR' ||
                          user.role === 'ADMIN' ||
                          user.role === 'SUPER_ADMIN'),
                    )}
                    initialWatchedSeconds={0}
                    durationSeconds={data.introVideo.durationSeconds ?? 0}
                    onTimeChange={(secs, dur) => {
                      livePlaybackSecondsRef.current = secs;
                      livePlaybackDurationRef.current = dur;
                    }}
                    onIntroEnded={() => void handlePersistIntroOutcome('WATCHED')}
                  />
                  ) : (
                    <button type="button" onClick={() => setIntroPlaying(true)}
                      className="bosla-preserve-dark relative grid aspect-video w-full cursor-pointer place-items-center overflow-hidden bg-slate-950 text-white">
                      <img src={data.introVideo.posterUrl || data.course.thumbnailUrl || '/images/brand/course-biosecurity.webp'} alt=""
                        className="absolute inset-0 h-full w-full object-cover" />
                      <span className="absolute inset-0 bg-black/40" aria-hidden="true" />
                      <span className="relative inline-flex items-center gap-2 rounded-full bg-slate-950/90 px-5 py-3 font-bold">
                        <PlayCircle className="h-6 w-6" aria-hidden="true" />
                        {isEn ? 'Play course introduction' : 'شغّل الفيديو التعريفي'}
                      </span>
                    </button>
                  )}
                </div>
              </Card>
            ) : !currentLesson ? (
              <AlertBanner tone="info">
                {isEn
                  ? 'No lessons have been published in this course yet.'
                  : 'لا توجد دروس منشورة في هذا الكورس بعد.'}
              </AlertBanner>
            ) : !currentLesson.hasAccess ? (
              <Card className="p-8 text-center space-y-4">
                <Lock className="mx-auto h-10 w-10 text-[#F5B94A]" />
                <h2 className="text-xl font-extrabold text-[#EEF0FF]">
                  {isEn ? 'This lesson is available to subscribers only' : 'هذا الدرس متاح للمشتركين فقط'}
                </h2>
                <p className="text-sm text-[#A9B1E0] max-w-md mx-auto">
                  {data.course.includedInMembership === false
                    ? isEn
                      ? 'This course is not included in the monthly/annual membership. You can purchase it individually to unlock all lessons, quizzes, and certificates.'
                      : 'هذا الكورس غير مشمول في العضوية الشهرية/السنوية، ويمكنك شراؤه بشكل مستقل لفتح كافة الدروس والاختبارات والشهادات.'
                    : isEn
                      ? 'You can purchase this course individually with no recurring commitment, or subscribe to a monthly/annual membership to access included programs.'
                      : 'يمكنك شراء هذا الكورس بمفرده دون التزام باشتراك شهري، أو الاشتراك في العضوية الشهرية أو السنوية لفتح الباقات المشمولة.'}
                </p>
                {(activeGateways.length > 1 || hasNoneAvailable) && (
                  <div className="max-w-md mx-auto">
                    <PaymentGatewaySelector
                      gateways={activeGateways}
                      selectedGateway={selectedGateway}
                      onSelectGateway={setSelectedGateway}
                      loading={gatewaysLoading}
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {data.course.allowIndividualPurchase !== false &&
                    Number(data.course.priceCents) > 0 && (
                      <Button
                        type="button"
                        variant="gold"
                        size="lg"
                        disabled={buyBusy || hasNoneAvailable}
                        onClick={() => void handleDirectCoursePurchase()}
                      >
                        <CreditCard className="h-4 w-4" />
                        {buyBusy
                          ? isEn
                            ? 'Preparing checkout...'
                            : 'جاري تجهيز الدفع...'
                          : isEn
                            ? `Purchase this course (${formatEgp(data.course.priceCents)})`
                            : `شراء هذا الكورس منفرداً (${formatEgp(data.course.priceCents)})`}
                      </Button>
                    )}
                  {data.course.includedInMembership !== false && (
                    <Button asChild variant="primary" size="lg">
                      <Link href="/pricing">{isEn ? 'Upgrade membership' : 'الترقية للعضوية'}</Link>
                    </Button>
                  )}
                </div>
              </Card>
            ) : (
              <>
                <Card className={`overflow-hidden border-[#8CA2FF]/20 ${currentLesson.videoAssetId ? "-mx-4 max-sm:rounded-none sm:mx-0" : ""}`}>
                  {/* Theatre Video Player Stage */}
                  {currentLesson.videoAssetId && (
                    <div className="bosla-image-frame bg-[#050A24]">
                      <BoslaHlsPlayer
                        key={currentLesson.id}
                        lessonId={currentLesson.id}
                        posterUrl={currentLesson.videoAsset?.posterUrl || data.course.thumbnailUrl}
                        videoAssetId={currentLesson.videoAssetId}
                        initialVideoStatus={currentLesson.videoAsset?.status}
                        canRetranscode={Boolean(
                          user &&
                            (user.role === 'INSTRUCTOR' ||
                              user.role === 'ADMIN' ||
                              user.role === 'SUPER_ADMIN'),
                        )}
                        initialWatchedSeconds={currentProgress?.isCompleted ? 0 : currentProgress?.watchedSeconds ?? 0}
                        durationSeconds={currentLesson.durationSeconds ?? 0}
                        seekToSeconds={seekToSeconds}
                        seekTriggerKey={seekTriggerKey}
                        onTimeChange={(secs, dur) => {
                          livePlaybackSecondsRef.current = secs;
                          livePlaybackDurationRef.current = dur;
                        }}
                        onProgressSaved={(res) => {
                          if (res?.issuedCertificate) {
                            pushToast(
                              isEn
                                ? `Congratulations! Your certificate was issued: ${res.issuedCertificate.certificateCode}`
                                : `مبروك! صدرت شهادتك برمز ${res.issuedCertificate.certificateCode}`,
                              'success',
                            );
                          }
                          void loadPlayer({ silent: true });
                        }}
                      />
                    </div>
                  )}

                  <div className="p-5 sm:p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="info">
                            {currentLesson.type === 'VIDEO'
                              ? isEn
                                ? 'Applied Video Lesson'
                                : 'درس فيديو تطبيقي'
                              : currentLesson.type === 'QUIZ'
                              ? isEn
                                ? 'Interactive Quiz'
                                : 'اختبار تفاعلي'
                              : isEn
                                ? 'Reading Lesson'
                                : 'درس مقروء'}
                          </Badge>
                          <span className="text-xs font-semibold text-[#A9B1E0] tabular-nums">
                            {isEn
                              ? `Lesson ${formatNumber(currentLessonIndex + 1)} of ${formatNumber(allLessons.length)}`
                              : `الدرس ${formatNumber(currentLessonIndex + 1)} من ${formatNumber(allLessons.length)}`}
                          </span>
                          {currentProgress?.isCompleted && (
                            <Badge tone="success">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isEn ? 'Completed' : 'مكتمل'}
                            </Badge>
                          )}
                        </div>
                        <h2 className="mt-2 text-xl font-extrabold text-[#EEF0FF]">
                          {pick(currentLesson, 'title').text}
                        </h2>
                      </div>
                    </div>

                    <nav aria-label={isEn ? 'On this lesson' : 'في هذا الدرس'} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-bosla-line pb-3 text-sm">
                      <a
                        href="#lesson-qa"
                        className="inline-flex min-h-9 items-center text-bosla-tealText underline-offset-4 hover:underline"
                      >
                        {isEn ? 'Lesson Q&A' : 'أسئلة هذا الدرس'}
                      </a>
                      {currentLesson.attachments?.length > 0 && (
                        <a
                          href="#lesson-attachments"
                          className="inline-flex min-h-9 items-center text-bosla-tealText underline-offset-4 hover:underline"
                        >
                          {isEn
                            ? `Resources (${formatNumber(currentLesson.attachments.length)})`
                            : `المرفقات (${formatNumber(currentLesson.attachments.length)})`}
                        </a>
                      )}
                      {currentLesson.quiz && (
                        <a
                          href="#lesson-quiz"
                          className="inline-flex min-h-9 items-center text-bosla-tealText underline-offset-4 hover:underline"
                        >
                          {isEn ? 'Lesson Quiz' : 'اختبار الدرس'}
                        </a>
                      )}
                    </nav>

                  {/* Article / Written Content */}
                  {currentLesson.articleContentAr && (
                    <div className="rounded-2xl border border-[#22307A] bg-[#0B1440] p-5 text-sm leading-relaxed text-[#EEF0FF] whitespace-pre-line">
                      {pick(currentLesson, 'articleContent').text}
                    </div>
                  )}

                  {currentLesson.descriptionAr && (
                    <p className="text-sm text-[#A9B1E0] leading-relaxed">
                      {pick(currentLesson, 'description').text}
                    </p>
                  )}

                  {/* Interactive Quiz */}
                  {currentLesson.quiz && (
                    <div
                      id="lesson-quiz"
                      className="space-y-4 rounded-2xl border border-[#8CA2FF]/35 bg-[#18266E] p-5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-extrabold text-[#EEF0FF] flex items-center gap-2">
                          <FileQuestion className="h-5 w-5 text-[#8CA2FF]" />
                          {pick(currentLesson.quiz, 'title').text}
                        </h3>
                        <Badge tone="info">
                          {isEn
                            ? `Passing Score: ${formatNumber(currentLesson.quiz.passingScorePercent)}%`
                            : `درجة النجاح: ${formatNumber(currentLesson.quiz.passingScorePercent)}%`}
                        </Badge>
                      </div>

                      {quizResult && (
                        <AlertBanner
                          tone={quizResult.passed ? 'success' : 'warning'}
                          title={
                            quizResult.passed
                              ? isEn
                                ? `Passed with ${formatNumber(quizResult.scorePercent)}%`
                                : `نجحت بنسبة ${formatNumber(quizResult.scorePercent)}%`
                              : isEn
                                ? `Scored ${formatNumber(quizResult.scorePercent)}% (Required: ${formatNumber(quizResult.passingScorePercent)}%)`
                                : `حصلت على ${formatNumber(quizResult.scorePercent)}% (المطلوب ${formatNumber(quizResult.passingScorePercent)}%)`
                          }
                        >
                          {quizResult.maxAttempts ? (
                            <p className="text-xs mt-1 tabular-nums">
                              {isEn
                                ? `Attempts used: ${formatNumber(quizResult.attemptsUsed ?? 1)} of ${formatNumber(quizResult.maxAttempts)}`
                                : `المحاولات المستهلكة: ${formatNumber(quizResult.attemptsUsed ?? 1)} من ${formatNumber(quizResult.maxAttempts)}`}
                            </p>
                          ) : null}
                          {quizResult.answersDisclosed === false && !quizResult.passed && (
                            <p className="text-xs mt-1 text-[#A9B1E0]">
                              {isEn
                                ? 'Answer explanations are shown after passing the quiz or exhausting available attempts.'
                                : 'يتم إظهار الإجابات النموذجية والشروحات بعد اجتياز الاختبار أو استنفاد المحاولات المتاحة.'}
                            </p>
                          )}
                          {quizResult.answersDisclosed && Array.isArray(quizResult.feedback) && (
                            <div className="mt-3 space-y-1.5 text-xs border-t border-white/15 pt-2">
                              {quizResult.feedback.map((fb: any, idx: number) => {
                                const explanation = pick(fb, 'explanation').text;
                                return (
                                  <div key={fb.questionId || idx} className="text-[#EEF0FF]">
                                    <span>
                                      {isEn
                                        ? `Question ${formatNumber(idx + 1)}: `
                                        : `السؤال ${formatNumber(idx + 1)}: `}
                                    </span>
                                    <strong className={fb.isCorrect ? 'text-[#77E2B5]' : 'text-[#FF9CAA]'}>
                                      {fb.isCorrect
                                        ? isEn
                                          ? 'Correct answer'
                                          : 'إجابة صحيحة'
                                        : isEn
                                          ? 'Incorrect answer'
                                          : 'إجابة غير صحيحة'}
                                    </strong>
                                    {explanation ? ` — ${explanation}` : ''}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {quizResult.issuedCertificate && (
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                              <span className="font-extrabold">
                                {isEn ? 'Your official certificate code: ' : 'تم إصدار شهادتك الرسمية برمز: '}
                                <code dir="ltr">{quizResult.issuedCertificate.certificateCode}</code>
                              </span>
                              <Link
                                href={`/certificates/${encodeURIComponent(
                                  quizResult.issuedCertificate.certificateCode,
                                )}`}
                              >
                                <Button variant="gold" size="sm">
                                  <Award className="h-4 w-4" />
                                  {isEn ? 'View Certificate' : 'عرض الشهادة'}
                                </Button>
                              </Link>
                            </div>
                          )}
                        </AlertBanner>
                      )}

                      <form onSubmit={handleQuizSubmit} className="space-y-5">
                        {currentLesson.quiz.questions.map((q: any, qIdx: number) => (
                          <fieldset
                            key={q.id}
                            className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4 space-y-3"
                          >
                            <legend className="px-1 text-sm font-extrabold text-[#EEF0FF]">
                              {formatNumber(qIdx + 1)}. {pick(q, 'questionText').text}
                            </legend>
                            <div className="space-y-2">
                              {(q.options ?? []).map((opt: any) => (
                                <label
                                  key={opt.id}
                                  className="flex items-center gap-2.5 rounded-xl border border-[#22307A] bg-[#0F1A4A] p-3 text-sm text-[#EEF0FF] cursor-pointer hover:border-[#8CA2FF] transition-colors"
                                >
                                  <input
                                    type="radio"
                                    name={`q-${q.id}`}
                                    value={opt.id}
                                    checked={answers[q.id] === opt.id}
                                    onChange={() =>
                                      setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                                    }
                                    className="h-4 w-4 accent-bosla-primary"
                                    required
                                  />
                                  <span>{pick(opt, 'text').text}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        ))}
                        <Button type="submit" variant="primary" disabled={quizBusy}>
                          {quizBusy
                            ? isEn
                              ? 'Grading...'
                              : 'جاري التصحيح...'
                            : isEn
                              ? 'Submit Quiz Answers'
                              : 'إرسال إجابات الاختبار'}
                        </Button>
                      </form>
                    </div>
                  )}

                  {/* Mark completed & Prev/Next Lesson Navigation */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bosla-line pt-4">
                    <div className="flex items-center gap-2">
                      {prevLesson && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => jumpToLessonAndSeek(prevLesson.id, null)}
                        >
                          {isRtl ? (
                            <ArrowRight className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowLeft className="h-3.5 w-3.5" />
                          )}
                          {t('player.prevLesson')}
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!currentLesson.quiz && !currentProgress?.isCompleted && (
                        <Button
                          type="button"
                          variant="success"
                          size="sm"
                          onClick={markArticleCompleted}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {isEn ? 'Mark This Lesson Completed' : 'تحديد هذا الدرس كمكتمل'}
                        </Button>
                      )}
                      {nextLesson && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => jumpToLessonAndSeek(nextLesson.id, null)}
                        >
                          {t('player.nextLesson')}
                          {isRtl ? (
                            <ArrowLeft className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Attachments */}
                  {currentLesson.attachments?.length > 0 && (
                    <div id="lesson-attachments" className="border-t border-[#22307A] pt-4 space-y-2">
                      <h3 className="text-sm font-extrabold text-[#EEF0FF]">
                        {t('player.attachmentsTab')}
                      </h3>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {currentLesson.attachments.map((att: any) => (
                          <a
                            key={att.id}
                            href={`/api/v1/learning/attachments/${att.id}/download`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center justify-between rounded-xl border border-[#22307A] bg-[#0B1440] px-4 py-2.5 text-xs font-bold text-[#EEF0FF] hover:border-[#8CA2FF] transition-colors"
                          >
                            <span className="inline-flex items-center gap-2 truncate">
                              <FileDown className="h-4 w-4 text-[#8CA2FF] shrink-0" />
                              {pick(att, 'title').text}
                            </span>
                            <span className="text-[#A9B1E0] shrink-0 tabular-nums" dir="ltr">
                              {formatNumber(Math.max(1, Math.round((att.sizeBytes ?? 0) / 1024)))} KB
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  </div>
                </Card>

                <div id="lesson-qa">
                  <LessonQaSection
                    courseId={data.course.id}
                    courseSlug={data.course.slug}
                    lessonId={currentLesson.id}
                    lessonTitleAr={currentLesson.titleAr}
                    lessonTitleEn={currentLesson.titleEn ?? null}
                    lessonType={currentLesson.type}
                    lessonDurationSeconds={
                      livePlaybackDurationRef.current || currentLesson.durationSeconds || 0
                    }
                    getCurrentPlaybackSeconds={() =>
                      livePlaybackSecondsRef.current || currentProgress?.watchedSeconds || 0
                    }
                    onSeekTimestamp={(seconds) => {
                      setSeekToSeconds(seconds);
                      setSeekTriggerKey((k) => k + 1);
                      playerContainerRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }}
                    initialQuestionId={deepLinkQuestionId}
                    onEnrolled={() => void loadPlayer({ silent: true })}
                  />
                </div>

                {/* Attendance Completion & Competency Certificate Request Section */}
                {data.access.allowed && (
                  <Card id="course-certificates-box" className="p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22307A] pb-3">
                      <h3 className="text-lg font-extrabold text-[#EEF0FF] flex items-center gap-2">
                        <Award className="h-5 w-5 text-[#F5B94A]" />
                        {isEn
                          ? 'Course Certificates (Attendance & Competency)'
                          : 'شهادات الدورة (شهادة الحضور وشهادة الكفاءة المهنية)'}
                      </h3>
                      <Badge tone={courseProgressPercent === 100 ? 'success' : 'info'}>
                        {isEn
                          ? `Progress: ${formatNumber(courseProgressPercent)}%`
                          : `التقدم: ${formatNumber(courseProgressPercent)}%`}
                      </Badge>
                    </div>

                    {(() => {
                      const attendanceCert = (data.certificates ?? []).find(
                        (c: any) => c.kind === 'ATTENDANCE_COMPLETION' || !c.kind,
                      );
                      const competencyCert = (data.certificates ?? []).find(
                        (c: any) => c.kind === 'COMPETENCY',
                      );
                      const latestCompReq = (data.competencyRequests ?? [])[0];
                      return (
                        <div className="space-y-4">
                          {/* 1. Attendance / Completion Certificate */}
                          <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-extrabold text-[#EEF0FF]">
                                {isEn
                                  ? '1. Course Completion Certificate (Attendance)'
                                  : '1. شهادة إتمام الدورة (شهادة حضور)'}
                              </p>
                              <p className="text-xs text-[#A9B1E0] mt-0.5">
                                {isEn
                                  ? 'Issued automatically once all course lessons are 100% completed.'
                                  : 'تصدر تلقائياً فور إتمام جميع دروس الدورة بنسبة 100%.'}
                              </p>
                            </div>
                            {attendanceCert ? (
                              <Link href={`/certificates/${encodeURIComponent(attendanceCert.certificateCode)}`}>
                                <Button variant="success" size="sm">
                                  <Award className="h-4 w-4" />
                                  {isEn
                                    ? `View Attendance Certificate (${attendanceCert.certificateCode})`
                                    : `عرض شهادة الحضور (${attendanceCert.certificateCode})`}
                                </Button>
                              </Link>
                            ) : (
                              <Badge tone="neutral">
                                {courseProgressPercent === 100
                                  ? isEn
                                    ? 'Complete the final lesson to confirm issuance'
                                    : 'أكمل آخر درس لتأكيد الإصدار'
                                  : isEn
                                    ? `${formatNumber(100 - courseProgressPercent)}% remaining for completion certificate`
                                    : `متبقي ${formatNumber(100 - courseProgressPercent)}% لإصدار شهادة الحضور`}
                              </Badge>
                            )}
                          </div>

                          {/* 2. Competency Certificate Request */}
                          <div className="rounded-xl border border-[#8CA2FF]/35 bg-[#18266E]/60 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-extrabold text-[#EEF0FF]">
                                  {isEn
                                    ? '2. Professional Competency Certificate (Admin & Instructor Review)'
                                    : '2. شهادة الكفاءة المهنية (طلب اعتماد من الإدارة والمدرب)'}
                                </p>
                                <p className="text-xs text-[#A9B1E0] mt-0.5">
                                  {isEn
                                    ? 'Once you reach 100% completion, you can submit a competency request sent directly to the academy administration and assigned instructor.'
                                    : 'بعد إنهاء الدورة بنسبة 100% يمكنك تقديم طلب للحصول على شهادة الكفاءة، ويتم توجيهه مباشرة للإدارة ومدرب الدورة المعيّن.'}
                                </p>
                              </div>
                              {competencyCert && (
                                <Link href={`/certificates/${encodeURIComponent(competencyCert.certificateCode)}`}>
                                  <Button variant="gold" size="sm">
                                    <Award className="h-4 w-4" />
                                    {isEn ? 'View Competency Certificate' : 'عرض شهادة الكفاءة'}
                                  </Button>
                                </Link>
                              )}
                            </div>

                            {latestCompReq ? (
                              <div className="rounded-lg border border-[#22307A] bg-[#0B1440] p-3 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[#EEF0FF]">
                                    {isEn ? 'Competency request status:' : 'حالة طلب شهادة الكفاءة:'}
                                  </span>
                                  <Badge
                                    tone={
                                      latestCompReq.status === 'APPROVED'
                                        ? 'success'
                                        : latestCompReq.status === 'REJECTED'
                                          ? 'danger'
                                          : 'warning'
                                    }
                                  >
                                    {latestCompReq.status === 'APPROVED'
                                      ? isEn
                                        ? 'Approved & Issued'
                                        : 'تم الاعتماد وإصدار الشهادة'
                                      : latestCompReq.status === 'REJECTED'
                                        ? isEn
                                          ? 'Returned with Feedback'
                                          : 'مُعاد بملاحظات'
                                        : isEn
                                          ? 'Under Review by Admin & Instructor'
                                          : 'قيد المراجعة لدى الإدارة والمدرب'}
                                  </Badge>
                                </div>
                                {latestCompReq.reviewNotesAr && (
                                  <p className="text-[#A9B1E0]">
                                    {isEn ? 'Reviewer note: ' : 'ملاحظة المراجع: '}
                                    <bdi>{latestCompReq.reviewNotesAr}</bdi>
                                  </p>
                                )}
                              </div>
                            ) : null}

                            {courseProgressPercent === 100 &&
                              (!latestCompReq || latestCompReq.status === 'REJECTED') && (
                                <form onSubmit={handleRequestCompetency} className="space-y-3 pt-1">
                                  <Field
                                    id="comp-notes"
                                    label={
                                      isEn
                                        ? 'Practical application summary or notes (optional)'
                                        : 'ملخص التطبيق العملي أو ملاحظات الطلب (اختياري)'
                                    }
                                  >
                                    <TextArea
                                      id="comp-notes"
                                      rows={2}
                                      value={compNotes}
                                      onChange={(e) => setCompNotes(e.target.value)}
                                      placeholder={
                                        isEn
                                          ? 'Describe what you applied practically from this course for instructor/admin review...'
                                          : 'اذكر ما طبقته عملياً من هذه الدورة ليراجعه المدرب والإدارة...'
                                      }
                                    />
                                  </Field>
                                  <Field
                                    id="comp-evidence"
                                    label={
                                      isEn
                                        ? 'Supporting project file or evidence URL (optional)'
                                        : 'رابط ملف أو شاهد تطبيقي (اختياري)'
                                    }
                                  >
                                    <TextInput
                                      id="comp-evidence"
                                      dir="ltr"
                                      value={compEvidenceUrl}
                                      onChange={(e) => setCompEvidenceUrl(e.target.value)}
                                      placeholder="https://..."
                                    />
                                  </Field>
                                  <Button
                                    id="submit-competency-request-btn"
                                    type="submit"
                                    variant="gold"
                                    size="sm"
                                    disabled={compBusy}
                                  >
                                    <Send className="h-4 w-4" />
                                    {compBusy
                                      ? isEn
                                        ? 'Submitting...'
                                        : 'جاري إرسال الطلب...'
                                      : isEn
                                        ? 'Request Competency Certificate Now'
                                        : 'طلب شهادة الكفاءة المهنية الآن'}
                                  </Button>
                                </form>
                              )}
                          </div>
                        </div>
                      );
                    })()}
                  </Card>
                )}

                {/* Program + Instructor Dual Review Form */}
                {data.access.allowed && (
                  <Card id="course-review-box" className="p-6 space-y-4">
                    <h3 className="text-lg font-extrabold text-[#EEF0FF] flex items-center gap-2">
                      <Star className="h-5 w-5 text-[#F5B94A]" />
                      {isEn ? 'Rate This Course & Instructor' : 'تقييم الدورة والمدرب'}
                    </h3>
                    <form onSubmit={handleSubmitDualReview} className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field
                          id="rev-inst"
                          label={isEn ? 'Instructor Evaluated' : 'المدرب المقيّم'}
                        >
                          <select
                            id="rev-inst"
                            className={inputClassName}
                            value={revInstructorId}
                            onChange={(e) => setRevInstructorId(e.target.value)}
                          >
                            {data.course.instructor && (
                              <option value={data.course.instructor.id}>
                                {data.course.instructor.fullName}{' '}
                                ({isEn ? 'Lead Instructor' : 'المدرب الرئيسي'})
                              </option>
                            )}
                            {(data.course.instructorAssignments ?? [])
                              .filter((a: any) => a.instructor?.id !== data.course.instructor?.id)
                              .map((a: any) => (
                                <option key={a.id} value={a.instructor.id}>
                                  {a.instructor.fullName} ({pick(a, 'roleTitle').text})
                                </option>
                              ))}
                          </select>
                        </Field>
                        <Field
                          id="rev-course-stars"
                          label={isEn ? 'Course Rating (1-5)' : 'تقييم البرنامج / الدورة (1-5)'}
                        >
                          <select
                            id="rev-course-stars"
                            className={inputClassName}
                            value={revCourseRating}
                            onChange={(e) => setRevCourseRating(Number(e.target.value))}
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {formatNumber(n)} {isEn ? 'Stars' : 'نجوم'} ★
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field
                          id="rev-inst-stars"
                          label={isEn ? 'Instructor Rating (1-5)' : 'تقييم أداء المدرب (1-5)'}
                        >
                          <select
                            id="rev-inst-stars"
                            className={inputClassName}
                            value={revInstructorRating}
                            onChange={(e) => setRevInstructorRating(Number(e.target.value))}
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>
                                {formatNumber(n)} {isEn ? 'Stars' : 'نجوم'} ★
                              </option>
                            ))}
                          </select>
                        </Field>
                      </div>
                      <Field
                        id="rev-comment"
                        label={
                          isEn
                            ? 'Your feedback on the program & teaching style'
                            : 'رأيك وتجربتك في البرنامج وأسلوب المدرب'
                        }
                      >
                        <textarea
                          id="rev-comment"
                          rows={2}
                          className={inputClassName}
                          value={revComment}
                          onChange={(e) => setRevComment(e.target.value)}
                          placeholder={
                            isEn
                              ? 'Share your feedback on the practical content and instruction...'
                              : 'شاركنا تقييمك للمحتوى العملي وللشرح...'
                          }
                        />
                      </Field>
                      <Button type="submit" variant="primary" size="sm" disabled={revBusy}>
                        <Star className="h-4 w-4" />
                        {revBusy
                          ? isEn
                            ? 'Saving...'
                            : 'جاري الحفظ...'
                          : isEn
                            ? 'Submit Course & Instructor Review'
                            : 'إرسال التقييم المرتبط بالمدرب والبرنامج'}
                      </Button>
                    </form>
                  </Card>
                )}
              </>
            )}
          </div>


        </div>
        )}
      </section>
    </PublicPageLayout>
  );
}
