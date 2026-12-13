'use client';

import { TextInput } from '@/components/ui/FormControls';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';


import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  CheckCircle2,
  Clock,
  Heart,
  HelpCircle,
  MessageCircle,
  MessageSquarePlus,
  Search,
} from 'lucide-react';
import { formatVideoTimestamp } from '@bosla/shared';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useI18n } from '../../i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  inputClassName,
} from '../ui/primitives';
import { CommunityThreadModal } from './CommunityThreadModal';
import type {
  CommunityAccessDecision,
  CommunityCoursePostsResponse,
  CommunityPostSummary,
} from './types';

export function LessonQaSection({
  courseId,
  courseSlug,
  lessonId,
  lessonTitleAr,
  lessonTitleEn,
  lessonType,
  lessonDurationSeconds,
  getCurrentPlaybackSeconds,
  onSeekTimestamp,
  initialQuestionId,
  onEnrolled,
}: {
  courseId: string;
  courseSlug: string;
  lessonId: string;
  lessonTitleAr: string;
  lessonTitleEn?: string | null;
  lessonType: string;
  lessonDurationSeconds: number;
  getCurrentPlaybackSeconds: () => number;
  onSeekTimestamp: (seconds: number) => void;
  initialQuestionId?: string | null;
  onEnrolled?: () => void;
}) {
  const { pushToast } = useAuth();
  const { isEn, pickValue, formatDate, formatNumber, formatApiError } = useI18n();
  const [access, setAccess] = useState<CommunityAccessDecision | null>(null);
  const [posts, setPosts] = useState<CommunityPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unanswered' | 'answered'>('all');
  const [sort, setSort] = useState<'latest' | 'relevant'>('latest');
  const [search, setSearch] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [attachTimestamp, setAttachTimestamp] = useState(false);
  const [capturedSeconds, setCapturedSeconds] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [enrolling, setEnrolling] = useState(false);

  const [activePostId, setActivePostId] = useState<string | null>(initialQuestionId ?? null);

  useEffect(() => {
    if (initialQuestionId) {
      setActivePostId(initialQuestionId);
    }
  }, [initialQuestionId]);

  const loadQuestions = useCallback(
    async (cursor?: string) => {
      if (!cursor) setLoading(true);
      try {
        const accessRes = await apiFetch<{
          access: CommunityAccessDecision;
        }>(`/community/courses/${encodeURIComponent(courseSlug)}/access`);
        setAccess(accessRes.access);

        if (!accessRes.access.allowed) {
          setPosts([]);
          setNextCursor(null);
          return;
        }

        const params = new URLSearchParams({
          lessonId,
          filter,
          sort,
          limit: '15',
        });
        if (search.trim()) params.set('search', search.trim());
        if (cursor) params.set('cursor', cursor);

        const feedRes = await apiFetch<CommunityCoursePostsResponse>(
          `/community/courses/${encodeURIComponent(courseSlug)}/posts?${params.toString()}`,
        );

        setPosts((prev) => (cursor ? [...prev, ...feedRes.items] : feedRes.items));
        setNextCursor(feedRes.nextCursor);
      } catch (err: any) {
        pushToast(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Failed to load lesson Q&A' : 'تعذر تحميل أسئلة الدرس'),
          ),
          'error',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [courseSlug, lessonId, filter, sort, search, pushToast, formatApiError, isEn],
  );

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const handleOpenComposer = () => {
    const secs = Math.max(0, Math.floor(getCurrentPlaybackSeconds()));
    const capped =
      lessonDurationSeconds > 0 ? Math.min(secs, Math.floor(lessonDurationSeconds)) : secs;
    setCapturedSeconds(capped);
    setAttachTimestamp(lessonType === 'VIDEO' && lessonDurationSeconds > 0);
    setComposerOpen((prev) => !prev);
  };

  const handleToggleAttachTimestamp = (checked: boolean) => {
    setAttachTimestamp(checked);
    if (checked) {
      const secs = Math.max(0, Math.floor(getCurrentPlaybackSeconds()));
      const capped =
        lessonDurationSeconds > 0 ? Math.min(secs, Math.floor(lessonDurationSeconds)) : secs;
      setCapturedSeconds(capped);
    }
  };

  const handleSubmitQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/community/courses/${courseId}/posts`, {
        method: 'POST',
        body: JSON.stringify({
          lessonId,
          type: 'QUESTION',
          title: title.trim(),
          body: body.trim(),
          videoTimestampSeconds:
            attachTimestamp && lessonType === 'VIDEO' ? capturedSeconds : undefined,
        }),
      });
      setTitle('');
      setBody('');
      setComposerOpen(false);
      pushToast(
        isEn
          ? 'Your question has been posted to this lesson and the course community'
          : 'تم نشر سؤالك على هذا الدرس وربطه بمجتمع الكورس',
        'success',
      );
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to post question' : 'تعذر نشر السؤال')),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleLike = async (postId: string) => {
    try {
      const res = await apiFetch<{ liked: boolean; likeCount: number }>(
        `/community/posts/${postId}/like`,
        { method: 'POST' },
      );
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, viewerHasLiked: res.liked, likeCount: res.likeCount }
            : p,
        ),
      );
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to update like' : 'تعذر تحديث الإعجاب')),
        'error',
      );
    }
  };

  const handleEnrollAndUnlock = async () => {
    setEnrolling(true);
    try {
      await apiFetch(`/learning/courses/${courseId}/enroll`, { method: 'POST' });
      pushToast(
        isEn
          ? 'Enrolled in course — lesson Q&A and community unlocked'
          : 'تم تسجيلك في الكورس وفتح أسئلة الدرس والمجتمع',
        'success',
      );
      onEnrolled?.();
      await loadQuestions();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to enroll in course' : 'تعذر التسجيل في الكورس')),
        'error',
      );
    } finally {
      setEnrolling(false);
    }
  };

  const timestampLabel = formatVideoTimestamp(capturedSeconds) || '00:00';
  const lessonTitle = pickValue(lessonTitleAr, lessonTitleEn, lessonTitleAr).text;

  const localizedAccessMessage = !access
    ? ''
    : isEn
      ? (access as any).messageEn ||
        (access.reason === 'NOT_ENROLLED'
          ? 'Enroll in this course to ask questions and participate in lesson discussions.'
          : access.reason === 'MEMBERSHIP_EXPIRED'
            ? 'Your membership expired. Renew your plan to regain full access to Q&A discussions.'
            : access.reason === 'NO_ACTIVE_MEMBERSHIP'
              ? 'An active subscription or course purchase is required to participate in Q&A.'
              : access.messageAr)
      : access.messageAr;

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-4">
        <div>
          <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[var(--bosla-accent)]" />
            {isEn ? 'Lesson Q&A' : 'أسئلة هذا الدرس'}
          </h2>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn ? (
              <>
                Ask about any point in &ldquo;{lessonTitle}&rdquo; and your question will appear here and in the course community.
              </>
            ) : (
              <>
                اسأل عن أي نقطة داخل &laquo;{lessonTitle}&raquo; وسيظهر سؤالك هنا وداخل مجتمع الكورس الموحد.
              </>
            )}
          </p>
        </div>

        {access?.allowed && access.canPost && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleOpenComposer}
          >
            <MessageSquarePlus className="h-4 w-4" />
            {isEn ? 'Ask About This Lesson' : 'اسأل عن هذا الدرس'}
          </Button>
        )}
      </div>

      {!loading && access && !access.allowed && (
        <AlertBanner
          tone={access.reason === 'MEMBERSHIP_EXPIRED' ? 'warning' : 'info'}
          title={isEn ? 'Access to Lesson Q&A' : 'الوصول إلى أسئلة هذا الدرس'}
        >
          <div className="space-y-3">
            <p>{localizedAccessMessage}</p>
            <div className="flex flex-wrap gap-2">
              {access.reason === 'NOT_ENROLLED' && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={enrolling}
                  onClick={() => void handleEnrollAndUnlock()}
                >
                  {enrolling
                    ? isEn
                      ? 'Activating...'
                      : 'جاري التفعيل...'
                    : isEn
                      ? 'Start Course & Unlock Q&A'
                      : 'بدء الكورس وفتح الأسئلة'}
                </Button>
              )}
              {(access.reason === 'NO_ACTIVE_MEMBERSHIP' ||
                access.reason === 'MEMBERSHIP_EXPIRED') && (
                <Link href="/pricing">
                  <Button type="button" size="sm" variant="gold">
                    {access.reason === 'MEMBERSHIP_EXPIRED'
                      ? isEn
                        ? 'Renew Membership'
                        : 'تجديد العضوية'
                      : isEn
                        ? 'Explore Membership Plans'
                        : 'استعراض باقات العضوية'}
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </AlertBanner>
      )}

      {access?.allowed && composerOpen && (
        <form
          onSubmit={handleSubmitQuestion}
          className="rounded-2xl border border-[var(--bosla-border-strong)] bg-[var(--bosla-surface-raised)] p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-bosla-ink">
              {isEn ? 'Have a question about this lesson?' : 'عندك سؤال عن الدرس؟'}
            </h3>
            {lessonType === 'VIDEO' && lessonDurationSeconds > 0 && (
              <label className="inline-flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachTimestamp}
                  onChange={(e) => handleToggleAttachTimestamp(e.target.checked)}
                />
                <span>
                  {isEn ? 'Attach current video timestamp' : 'ربط السؤال بالوقت الحالي من الفيديو'}
                </span>
                {attachTimestamp && (
                  <Badge tone="info">
                    <Clock className="h-3 w-3" />
                    <span dir="ltr">{timestampLabel}</span>
                  </Badge>
                )}
              </label>
            )}
          </div>

          <Field id="lesson-q-title" label={isEn ? 'Question Title' : 'عنوان السؤال'} required>
            <TextInput
              id="lesson-q-title"
              placeholder={
                isEn
                  ? 'e.g. What is the ideal brooding ventilation temperature during week 1?'
                  : 'مثال: ما هي درجة الحرارة المثالية للتهوية في الأسبوع الأول؟'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={4}
              maxLength={180}
            />
          </Field>

          <Field id="lesson-q-body" label={isEn ? 'Question Details' : 'تفاصيل سؤالك'} required>
            <textarea
              id="lesson-q-body"
              rows={3}
              className={inputClassName}
              placeholder={
                isEn
                  ? 'Explain your question clearly so instructors and peers can help...'
                  : 'اكتب استفسارك بوضوح ليساعدك المدرب وزملاؤك...'
              }
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              minLength={8}
              maxLength={5000}
            />
          </Field>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting
                ? isEn
                  ? 'Posting...'
                  : 'جاري النشر...'
                : isEn
                  ? 'Post Question'
                  : 'نشر السؤال'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setComposerOpen(false)}
            >
              {isEn ? 'Cancel' : 'إلغاء'}
            </Button>
          </div>
        </form>
      )}

      {access?.allowed && (
        <>
          {/* Filter / Sort / Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: isEn ? 'All Questions' : 'جميع الأسئلة' },
                  { id: 'unanswered', label: isEn ? 'Unanswered' : 'بدون إجابة' },
                  { id: 'answered', label: isEn ? 'Answered' : 'تمت الإجابة' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                    filter === item.id
                      ? 'bg-[#5E22DC] text-white shadow-sm'
                      : 'border border-bosla-line bg-[var(--bosla-surface-raised)] text-bosla-muted hover:text-bosla-ink hover:border-[var(--bosla-border-strong)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-4 w-4 text-bosla-muted absolute top-3.5 start-3 pointer-events-none" />
                <input
                  type="search"
                  aria-label={isEn ? 'Search lesson questions' : 'ابحث في أسئلة هذا الدرس'}
                  placeholder={isEn ? 'Search lesson Q&A...' : 'ابحث في أسئلة الدرس...'}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoCorrect="off"
                  spellCheck={false}
                  className={`${inputClassName} ps-9`}
                />
              </div>
              <select
                aria-label={isEn ? 'Sort questions' : 'ترتيب الأسئلة'}
                value={sort}
                onChange={(e) => setSort(e.target.value as 'latest' | 'relevant')}
                className={inputClassName}
              >
                <option value="latest">{isEn ? 'Latest' : 'الأحدث'}</option>
                <option value="relevant">{isEn ? 'Most Active' : 'الأكثر تفاعلاً'}</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs font-bold text-bosla-muted">
              {isEn ? 'Loading lesson questions...' : 'جاري تحميل أسئلة الدرس...'}
            </div>
          ) : posts.length === 0 ? (
            <div>
              <BoslaBrandLogo alt="" className="h-11 w-auto max-w-28 object-contain" />
              <EmptyState
              title={isEn ? 'No questions for this lesson yet' : 'لا توجد أسئلة لهذا الدرس حتى الآن'}
              description={
                isEn
                  ? 'No questions have been asked on this lesson yet. Be the first to ask!'
                  : 'لا توجد أسئلة لهذا الدرس حتى الآن. كن أول من يسأل!'
              }
              action={
                access.canPost ? (
                  <Button type="button" variant="primary" size="sm" onClick={handleOpenComposer}>
                    {isEn ? 'Ask About This Lesson' : 'اسأل عن هذا الدرس'}
                  </Button>
                ) : undefined
              }
            />
            </div>
          ) : (
            <div className="space-y-3">
              {posts.map((q) => (
                <div
                  key={q.id}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                    q.isPinned
                      ? 'border-amber-400/50 bg-amber-500/10'
                      : 'border-bosla-line bg-[var(--bosla-surface-raised)] hover:border-[var(--bosla-border-strong)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {q.isPinned && <Badge tone="warning">{isEn ? 'Pinned' : 'مثبت'}</Badge>}
                      <Badge tone={q.isAnswered ? 'success' : 'warning'}>
                        {q.isAnswered
                          ? isEn
                            ? 'Answered'
                            : 'تمت الإجابة'
                          : isEn
                            ? 'Pending Answer'
                            : 'بانتظار الإجابة'}
                      </Badge>
                      {q.instructorParticipated && (
                        <Badge tone="info">
                          <Award className="h-3 w-3" />
                          {isEn ? 'Instructor Reply' : 'إجابة المدرب'}
                        </Badge>
                      )}
                      {q.videoTimestampSeconds !== null && q.videoTimestampLabel && (
                        <button
                          type="button"
                          onClick={() => onSeekTimestamp(q.videoTimestampSeconds!)}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--bosla-border-strong)] bg-[var(--bosla-brand-soft)] px-3 py-1 text-xs font-extrabold text-[var(--bosla-accent)] hover:opacity-90 cursor-pointer transition-colors"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            {isEn
                              ? `Jump to moment — ${q.videoTimestampLabel}`
                              : `شاهد الجزء المرتبط بالسؤال — ${q.videoTimestampLabel}`}
                          </span>
                        </button>
                      )}
                    </div>
                    <span className="text-xs tabular-nums text-bosla-muted">
                      {q.author.fullName} • {formatDate(q.createdAt)}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setActivePostId(q.id)}
                      className="text-start text-sm font-extrabold text-bosla-ink hover:text-[var(--bosla-accent)] cursor-pointer transition-colors"
                    >
                      <bdi>{q.title}</bdi>
                    </button>
                    <p className="mt-1 text-xs leading-relaxed text-bosla-muted line-clamp-2">
                      <bdi>{q.body}</bdi>
                    </p>
                  </div>

                  {q.acceptedComment && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs space-y-1">
                      <p className="font-extrabold text-emerald-700 dark:text-[#77E2B5] flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isEn
                          ? `Accepted Answer (${q.acceptedComment.author.fullName}):`
                          : `الإجابة المعتمدة (${q.acceptedComment.author.fullName}):`}
                      </p>
                      <p className="text-bosla-ink line-clamp-2">
                        <bdi>{q.acceptedComment.body}</bdi>
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(q.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                          q.viewerHasLiked
                            ? 'border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-[#FF9CAA]'
                            : 'border-bosla-line bg-[var(--bosla-surface-card)] text-bosla-muted hover:text-bosla-ink'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${q.viewerHasLiked ? 'fill-current' : ''}`} />
                        {formatNumber(q.likeCount)}
                      </button>
                      <span className="inline-flex items-center gap-1 text-bosla-muted font-bold">
                        <MessageCircle className="h-3.5 w-3.5" />
                        {isEn
                          ? `${formatNumber(q.commentCount)} replies`
                          : `${formatNumber(q.commentCount)} ردود`}
                      </span>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setActivePostId(q.id)}
                    >
                      {isEn ? 'View Answers & Discussion' : 'عرض الإجابات والمناقشة'}
                    </Button>
                  </div>
                </div>
              ))}

              {nextCursor && (
                <div className="pt-2 text-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => {
                      setLoadingMore(true);
                      void loadQuestions(nextCursor);
                    }}
                  >
                    {loadingMore
                      ? isEn
                        ? 'Loading...'
                        : 'جاري التحميل...'
                      : isEn
                        ? 'Load More Questions'
                        : 'عرض المزيد من الأسئلة'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <CommunityThreadModal
        postId={activePostId}
        open={Boolean(activePostId)}
        onClose={() => setActivePostId(null)}
        onJumpToLessonTimestamp={(_targetLessonId, seconds) => {
          if (seconds !== null) {
            onSeekTimestamp(seconds);
          }
        }}
        onMutated={() => void loadQuestions()}
      />
    </Card>
  );
}
