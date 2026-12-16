'use client';

import { AttendanceDownloads } from '@/components/student/AttendanceDownloads';
import { FloatingLesson } from '@/components/player/FloatingLesson';
import { LessonNotebook } from '@/components/learning/LessonNotebook';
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
  const [panel, setPanel] = useState<'content' | 'resources' | 'notes' | 'questions'>('content');
  const [autoNext, setAutoNext] = useState(false);
  const [startVideoId, setStartVideoId] = useState<string | null>(null);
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
  const [outlineOpen, setOutlineOpen] = useState<boolean | null>(null);
  const [markers,setMarkers] = useState<{at:number;text:string}[]>([]);
  const [widePlayer, setWidePlayer] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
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

  const [contentRating,setContentRating]=useState(0);
  const [practiceRating,setPracticeRating]=useState(0);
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
    if (window.location.hash === '#lesson-attachments') setPanel('resources');
    if (questionParam || window.location.hash === '#lesson-qa') setPanel('questions');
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
          setContentRating(res.myReview.contentRating??0);
          setPracticeRating(res.myReview.practiceRating??0);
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

  const showIntro = introViewActive && canPlayIntroVideo;
  const showOutline = outlineOpen ?? Boolean(!showIntro && currentLesson?.hasAccess && currentLesson.videoAssetId);

  useEffect(() => {
    const list = listRef.current;
    if (!list || !list.clientHeight || term) return;
    const active = list.querySelector<HTMLElement>('[aria-current="step"]');
    if (!active) return;
    const section = active.closest('details');
    if (section) section.open = true;
    const offset = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + active.offsetHeight > list.clientHeight) {
      list.scrollTop += offset - list.clientHeight / 3;
    }
  }, [currentLesson?.id, showIntro, showOutline, widePlayer, term, activeTab]);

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
    setPanel('content');
    setStartVideoId(null);
    setMarkers([]);
    livePlaybackSecondsRef.current = 0;
    livePlaybackDurationRef.current = 0;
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

  const description: string = currentLesson ? pick(currentLesson, 'description').text || '' : '';
  const canAdvanceVideo = Boolean(user && data?.access?.allowed && currentLesson?.hasAccess &&
    currentLesson.videoAssetId && !currentLesson.quiz && nextLesson?.hasAccess &&
    nextLesson.videoAssetId && !nextLesson.quiz);
  const showNotes = Boolean(user && data?.access?.allowed && currentLesson?.videoAssetId);
  const lessonPanels = [
    { id: 'content', label: isEn ? 'Lesson' : 'الدرس', visible: true },
    { id: 'resources', label: isEn ? 'Resources' : 'المرفقات', visible: currentLesson?.attachments?.length > 0 },
    { id: 'questions', label: isEn ? 'Q&A' : 'الأسئلة', visible: true },
    { id: 'notes', label: isEn ? 'My notes' : 'ملاحظاتي', visible: showNotes },
  ] as const;
  const selectedPanel = lessonPanels.some(item => item.id === panel && item.visible) ? panel : 'content';

  const canMarkLessonCompleted = Boolean(
    !authLoading && user && data?.access?.allowed && currentLesson?.hasAccess &&
    !currentLesson.quiz && !currentProgress?.isCompleted,
  );

  const markArticleCompleted = async () => {
    if (!canMarkLessonCompleted || !currentLesson) return;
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
          contentRating:contentRating||null,
          practiceRating:practiceRating||null,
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
      <header className="border-b border-bosla-line bg-bosla-surface">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
          <h1 className="min-w-0 max-w-full flex-auto text-base font-extrabold text-bosla-ink sm:flex-1 sm:text-lg">
            <Link href={`/courses/${data.course.slug}`} className="flex items-center gap-2 hover:underline">
              {isRtl ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}
              <span className="truncate">{pick(data.course, 'title').text}</span>
            </Link>
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 text-sm font-bold text-bosla-tealText">
            {canPlayIntroVideo && !introViewActive && (
              <button type="button" data-testid="watch-course-intro-btn" className="inline-flex min-h-11 items-center gap-2 hover:underline"
                onClick={() => {
                  setActiveTab('lesson');
                  setOutlineOpen(false);
                  setIntroPlaying(false);
                  setStartVideoId(null);
                  setIntroViewActive(true);
                }}>
                <PlayCircle size={17} />
                {t('player.introWatchBtn')}
              </button>
            )}
            {activeTab === 'community' ? (
              <>
                <button type="button" className="min-h-11 hover:underline" onClick={() => setActiveTab('lesson')}>
                  {isEn ? 'Back to lessons' : 'العودة للدروس'}
                </button>
                <Link href={`/courses/${data.course.slug}/community`} className="hover:underline">
                  {isEn ? 'Full community' : 'صفحة المجتمع الكاملة'}
                </Link>
              </>
            ) : (
              <button type="button" onClick={() => setActiveTab('community')} className="inline-flex min-h-11 items-center gap-2 hover:underline">
                <Users size={17} />
                {isEn ? 'Course community' : 'مجتمع الكورس'}
              </button>
            )}
          </div>
          {activeTab === 'lesson' && allLessons.length > 0 && (
            <button type="button" aria-controls="course-outline" aria-expanded={!widePlayer}
              onClick={() => setWidePlayer(!widePlayer)}
              className="hidden min-h-11 items-center gap-2 rounded-lg border border-bosla-line px-3 text-sm font-bold text-bosla-ink hover:text-bosla-tealText lg:flex">
              <BookOpen size={16} />
              {widePlayer ? (isEn ? 'Show lessons' : 'عرض الدروس') : (isEn ? 'Hide lessons' : 'إخفاء الدروس')}
            </button>
          )}
        </div>
      </header>
      <section className="mx-auto max-w-[1600px] px-4 pb-8 sm:px-6 sm:pt-4">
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
        <div className={`grid items-start gap-4 lg:gap-6 ${widePlayer || !allLessons.length ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_clamp(320px,26vw,390px)]"}`}>
          <div ref={playerContainerRef} tabIndex={-1} className="min-w-0 scroll-mt-24 focus:outline-none">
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

            {showIntro ? (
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
                  {/* Theatre Video Player Stage */}
                  {currentLesson.videoAssetId && (
                    <div className="-mx-4 sm:mx-0">
                      <FloatingLesson isEn={isEn} key={currentLesson.id}>
                        <BoslaHlsPlayer
                          markers={showNotes ? markers : []}
                          chapterText={description}
                          startPlaying={startVideoId === currentLesson.id}
                          nextVideo={autoNext && canAdvanceVideo && nextLesson ? {
                            id: nextLesson.id,
                            title: pick(nextLesson, 'title').text,
                            play: () => {
                              jumpToLessonAndSeek(nextLesson.id, null);
                              setStartVideoId(nextLesson.id);
                            },
                          } : undefined}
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
                      </FloatingLesson>
                    </div>
                  )}
                {canAdvanceVideo && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-bosla-muted">
                    <input type="checkbox" className="h-4 w-4" checked={autoNext} onChange={event => setAutoNext(event.target.checked)} />
                    {isEn ? 'Autoplay next lesson' : 'تشغيل الدرس التالي تلقائيًا'}
                  </label>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line py-3">
                  <div className="min-w-0 basis-full sm:flex-1" aria-live="polite">
                    <div className="flex items-center gap-2 text-xs font-semibold text-bosla-muted">
                      {isEn ? `Lesson ${formatNumber(currentLessonIndex + 1)} of ${formatNumber(allLessons.length)}`
                        : `الدرس ${formatNumber(currentLessonIndex + 1)} من ${formatNumber(allLessons.length)}`}
                      {currentProgress?.isCompleted && <Badge tone="success">{isEn ? 'Completed' : 'مكتمل'}</Badge>}
                    </div>
                    <h2 className="mt-1 break-words text-lg font-extrabold text-bosla-ink sm:text-xl">{pick(currentLesson, 'title').text}</h2>
                  </div>
                  <nav aria-label={isEn ? 'Lesson navigation' : 'التنقل بين الدروس'} className="flex w-full items-center justify-between gap-2 sm:w-auto">
                    <Button variant="outline" size="sm" className="min-h-11" disabled={!prevLesson} title={prevLesson ? pick(prevLesson, 'title').text : undefined}
                      onClick={() => prevLesson && jumpToLessonAndSeek(prevLesson.id, null)}>
                      {isRtl ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
                      {t('player.prevLesson')}
                    </Button>
                    {nextLesson && (
                      <Button variant="primary" size="sm" className="min-h-11" title={pick(nextLesson, 'title').text} onClick={() => jumpToLessonAndSeek(nextLesson.id, null)}>
                        {!nextLesson.hasAccess && <Lock size={14} />}
                        {t('player.nextLesson')}
                        {isRtl ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}
                      </Button>
                    )}
                  </nav>
                </div>
              </>
            )}
          </div>

          {allLessons.length > 0 && (
            <aside className={`min-w-0 self-start overflow-hidden rounded-xl border border-bosla-line bg-bosla-surface lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:row-span-2 ${widePlayer ? 'lg:hidden' : ''}`}>
              <div className="space-y-2 p-4">
                <h2 className="hidden text-base font-extrabold text-bosla-ink lg:block">{t('player.lessonCurriculum')}</h2>
                <button type="button" aria-controls="course-outline" aria-expanded={showOutline}
                  onClick={() => setOutlineOpen(!showOutline)}
                  className="flex min-h-11 w-full items-center gap-2 font-extrabold text-bosla-ink lg:hidden">
                  <BookOpen size={18} />
                  {isEn ? 'Course lessons' : 'دروس الكورس'}
                  <ChevronDown className={`ms-auto h-5 w-5 ${showOutline ? 'rotate-180' : ''}`} />
                </button>
                <div className="flex justify-between text-xs font-semibold text-bosla-muted">
                  <span>{isEn ? 'Completed' : 'الدروس المكتملة'} <bdi dir="ltr">{formatNumber(completedCount)} / {formatNumber(allLessons.length)}</bdi></span>
                  <strong className="text-bosla-tealText">{formatNumber(courseProgressPercent)}%</strong>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-bosla-line">
                  <div className="h-full bg-bosla-tealText" style={{ width: `${courseProgressPercent}%` }} />
                </div>
              </div>
              <div id="course-outline" className={`${showOutline ? 'block' : 'hidden'} lg:block`}>
                {allLessons.length > 4 && (
                  <div className="px-4 pb-3">
                    <input type="search" className={inputClassName} value={lessonSearch}
                      onChange={(event) => setLessonSearch(event.target.value)}
                      aria-label={isEn ? 'Search lessons' : 'بحث في الدروس'}
                      placeholder={isEn ? 'Search lessons or sections' : 'ابحث باسم الدرس أو القسم'} />
                  </div>
                )}
                {term && !visibleSections.length && (
                  <p role="status" className="p-4 text-sm text-bosla-muted">{isEn ? 'No matching lessons' : 'لا توجد دروس مطابقة'}</p>
                )}
                <div ref={listRef} className="max-h-[52svh] overflow-y-auto lg:max-h-[calc(100dvh-17rem)]">
                  {visibleSections.map((sec: { id: string; index: number; titleAr: string; lessons: typeof allLessons }) => (
                    <details key={sec.id + (term ? '-search' : '')}
                      open={Boolean(term) || sec.lessons.some((item) => item.id === currentLesson?.id)}
                      className="border-t border-bosla-line">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 bg-bosla-line/30 px-4 py-3 text-sm font-extrabold text-bosla-ink">
                        <ChevronDown className="bosla-chevron h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1 break-words">{formatNumber(sec.index + 1)}. {pick(sec, 'title').text}</span>
                        <span dir="ltr" className="text-xs font-medium text-bosla-muted">
                          {formatNumber(sec.lessons.filter(item => progressMap.get(item.stableKey)?.isCompleted).length)} / {formatNumber(sec.lessons.length)}
                        </span>
                      </summary>
                      {sec.lessons.map((lesson) => {
                        const done = progressMap.get(lesson.stableKey)?.isCompleted;
                        const active = !showIntro && currentLesson?.id === lesson.id;
                        const Icon = !lesson.hasAccess ? Lock : done ? CheckCircle2 : lesson.type === 'QUIZ' ? FileQuestion : lesson.videoAssetId ? PlayCircle : BookOpen;
                        return (
                          <button key={lesson.id} type="button" aria-current={active ? 'step' : undefined}
                            onClick={() => {
                              if (!active) jumpToLessonAndSeek(lesson.id, null);
                              else {
                                setOutlineOpen(false);
                                setLessonSearch('');
                                playerContainerRef.current?.scrollIntoView({ block: 'start' });
                              }
                            }}
                            className={`flex min-h-14 w-full items-start gap-3 border-s-4 px-4 py-3 text-start text-sm text-bosla-ink transition-colors ${active ? 'border-bosla-tealText bg-bosla-tealText/10 font-bold' : 'border-transparent hover:bg-bosla-line/30'}`}>
                            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-bosla-tealText" />
                            <span className="min-w-0 break-words">
                              {pick(lesson, 'title').text}
                              <span className="mt-1 flex flex-wrap gap-x-2 text-xs font-medium text-bosla-muted">
                                {lesson.type === 'QUIZ' ? (isEn ? 'Quiz' : 'اختبار') : lesson.videoAssetId ? (isEn ? 'Video' : 'فيديو') : (isEn ? 'Reading' : 'قراءة')}
                                {lesson.durationSeconds > 0 && <span dir="ltr">{Math.floor(lesson.durationSeconds / 60)}:{String(lesson.durationSeconds % 60).padStart(2, '0')}</span>}
                                {done && <span>{isEn ? 'Completed' : 'مكتمل'}</span>}
                                {!lesson.hasAccess && <span>{isEn ? 'Locked' : 'مغلق'}</span>}
                                {lesson.isFreePreview && !data.access.allowed && <span>{isEn ? 'Free' : 'مجاني'}</span>}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </details>
                  ))}
                </div>
              </div>
            </aside>
          )}

          <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
            {!showIntro && currentLesson?.hasAccess && (
              <>
                <Card className="overflow-hidden">
                  <div className="p-5 sm:p-6 space-y-5">
                    <nav aria-label={isEn ? 'On this lesson' : 'في هذا الدرس'} className="flex flex-wrap gap-x-4 border-b border-bosla-line">
                      {lessonPanels.filter(item => item.visible).map(item => (
                        <button key={item.id} type="button" aria-pressed={selectedPanel === item.id}
                          className={`min-h-11 border-b-2 text-sm font-bold ${selectedPanel === item.id ? 'border-bosla-tealText text-bosla-tealText' : 'border-transparent text-bosla-muted hover:text-bosla-ink'}`}
                          onClick={() => setPanel(item.id)}>
                          {item.label}
                        </button>
                      ))}
                    </nav>
                    {showNotes && user && (
                      <div hidden={selectedPanel !== 'notes'}>
                        <LessonNotebook onMarkers={setMarkers} key={user.id + ':' + currentLesson.id} owner={user.id} lesson={currentLesson.id} isEn={isEn}
                          position={() => livePlaybackSecondsRef.current}
                          seek={seconds => {
                            setSeekToSeconds(seconds);
                            setSeekTriggerKey(value => value + 1);
                            playerContainerRef.current?.scrollIntoView({ block: 'start' });
                          }} />
                      </div>
                    )}
                    <div hidden={selectedPanel !== 'content'} className="space-y-5">
                      {!currentLesson.articleContentAr && !currentLesson.descriptionAr && !currentLesson.quiz && (
                        <p className="text-sm text-bosla-muted">{pick(currentLesson, 'title').text}</p>
                      )}
                  {/* Article / Written Content */}
                  {currentLesson.articleContentAr && (
                    <div className="rounded-2xl border border-[#22307A] bg-[#0B1440] p-5 text-sm leading-relaxed text-[#EEF0FF] whitespace-pre-line">
                      {pick(currentLesson, 'articleContent').text}
                    </div>
                  )}

                  {description && (
                    <div className="space-y-1 text-sm leading-relaxed text-bosla-muted">
                      {description.split(/\r?\n/).map((line, index) => {
                        const parts = currentLesson.videoAssetId && line.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s+(.+)$/);
                        if (!parts) return <p key={index}>{line}</p>;
                        const at = Number(parts[1] || 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3]);
                        if (currentLesson.durationSeconds > 0 && at >= currentLesson.durationSeconds) return <p key={index}>{line}</p>;
                        return (
                          <button key={index} type="button" className="flex min-h-11 w-full items-center gap-3 border-b border-bosla-line text-start hover:text-bosla-tealText"
                            onClick={() => {
                              setSeekToSeconds(at);
                              setSeekTriggerKey(n => n + 1);
                              playerContainerRef.current?.scrollIntoView({ block: 'start' });
                            }}>
                            <bdi dir="ltr" className="font-bold text-bosla-tealText">{parts[0].split(/\s/)[0]}</bdi>
                            {parts[4]}
                          </button>
                        );
                      })}
                    </div>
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
                      {canMarkLessonCompleted && (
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
                    </div>
                  {/* Attachments */}
                  {selectedPanel === 'resources' && currentLesson.attachments?.length > 0 && (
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

                <div id="lesson-qa" hidden={selectedPanel !== 'questions'}>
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
                              <div className="flex flex-wrap items-center gap-3">
                                <AttendanceDownloads owner code={attendanceCert.certificateCode} options={attendanceCert.attendanceOptions} isEn={isEn} />
                                <Link className="text-sm underline" href={`/certificates/${encodeURIComponent(attendanceCert.certificateCode)}`}>
                                  {isEn ? 'Verify' : 'التحقق'} <bdi>{attendanceCert.certificateCode}</bdi>
                                </Link>
                              </div>
                            ) : (
                              <Badge tone="neutral">
                                {courseProgressPercent === 100
                                  ? isEn
                                    ? 'Check that you passed the required tests'
                                    : 'تأكد من اجتياز الاختبارات المطلوبة لإصدار الشهادة'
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
                      <div className="grid gap-3 sm:grid-cols-2">
                        {([ [isEn?'Content quality':'جودة المحتوى',contentRating,setContentRating],
                            [isEn?'Practical application':'التطبيق العملي',practiceRating,setPracticeRating] ] as const).map(([label,value,change])=>
                          <label key={label} className="text-sm">{label}
                            <select value={value} className={inputClassName} onChange={e=>change(Number(e.target.value))}>
                              <option value={0}>{isEn?'Optional':'اختياري'}</option>
                              {[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}
                            </select>
                          </label>)}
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
