'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Heart,
  MessageCircle,
  MessageSquarePlus,
  Search,
  Users,
} from 'lucide-react';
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
  NativeModal,
  inputClassName,
} from '../ui/primitives';
import { CommunityThreadModal } from './CommunityThreadModal';
import type {
  CommunityAccessDecision,
  CommunityCoursePostsResponse,
  CommunityPostSummary,
  CommunitySettingsSummary,
} from './types';

export interface CommunityLessonOption {
  id: string;
  titleAr: string;
  titleEn?: string | null;
  type: string;
  durationSeconds: number;
}

export function CourseCommunityPanel({
  courseSlug,
  lessons = [],
  initialQuestionId,
  onNavigateToLessonTimestamp,
  onEnrolled,
}: {
  courseSlug: string;
  lessons?: CommunityLessonOption[];
  initialQuestionId?: string | null;
  onNavigateToLessonTimestamp?: (lessonId: string, seconds: number | null, postId: string) => void;
  onEnrolled?: () => void;
}) {
  const router = useRouter();
  const { pushToast } = useAuth();
  const { isEn, pick, formatDate, formatNumber, formatApiError } = useI18n();

  const [courseMeta, setCourseMeta] = useState<{
    id: string;
    slug: string;
    titleAr: string;
    titleEn?: string | null;
  } | null>(null);
  const [settings, setSettings] = useState<CommunitySettingsSummary | null>(null);
  const [access, setAccess] = useState<CommunityAccessDecision | null>(null);
  const [posts, setPosts] = useState<CommunityPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [filter, setFilter] = useState<
    'all' | 'questions' | 'lesson_questions' | 'unanswered' | 'answered' | 'announcements'
  >('all');
  const [sort, setSort] = useState<'latest' | 'relevant'>('latest');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [postType, setPostType] = useState<'DISCUSSION' | 'QUESTION' | 'ANNOUNCEMENT'>('QUESTION');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [enrolling, setEnrolling] = useState(false);

  const [activePostId, setActivePostId] = useState<string | null>(initialQuestionId ?? null);

  useEffect(() => {
    if (initialQuestionId) setActivePostId(initialQuestionId);
  }, [initialQuestionId]);

  const loadFeed = useCallback(
    async (cursor?: string) => {
      if (!cursor) setLoading(true);
      try {
        const accessRes = await apiFetch<{
          course: { id: string; slug: string; titleAr: string; titleEn?: string | null };
          settings: CommunitySettingsSummary;
          access: CommunityAccessDecision;
        }>(`/community/courses/${encodeURIComponent(courseSlug)}/access`);

        setCourseMeta(accessRes.course);
        setSettings(accessRes.settings);
        setAccess(accessRes.access);

        if (!accessRes.access.allowed) {
          setPosts([]);
          setNextCursor(null);
          return;
        }

        const params = new URLSearchParams({
          filter,
          sort,
          limit: '20',
        });
        if (search.trim()) params.set('search', search.trim());
        if (cursor) params.set('cursor', cursor);

        const feed = await apiFetch<CommunityCoursePostsResponse>(
          `/community/courses/${encodeURIComponent(courseSlug)}/posts?${params.toString()}`,
        );
        setPosts((prev) => (cursor ? [...prev, ...feed.items] : feed.items));
        setNextCursor(feed.nextCursor);
      } catch (err: any) {
        pushToast(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Failed to load course community' : 'تعذر تحميل مجتمع الكورس'),
          ),
          'error',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [courseSlug, filter, sort, search, pushToast, formatApiError, isEn],
  );

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const handleEnroll = async () => {
    if (!courseMeta) return;
    setEnrolling(true);
    try {
      await apiFetch(`/learning/courses/${courseMeta.id}/enroll`, { method: 'POST' });
      pushToast(
        isEn
          ? 'Enrolled in course — community access unlocked'
          : 'تم تسجيلك في الكورس وفتح الوصول إلى مجتمع الكورس',
        'success',
      );
      onEnrolled?.();
      await loadFeed();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to enroll in course' : 'تعذر التسجيل في الكورس')),
        'error',
      );
    } finally {
      setEnrolling(false);
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseMeta || submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/community/courses/${courseMeta.id}/posts`, {
        method: 'POST',
        body: JSON.stringify({
          type: postType,
          lessonId: selectedLessonId || undefined,
          title: title.trim(),
          body: body.trim(),
        }),
      });
      setTitle('');
      setBody('');
      setSelectedLessonId('');
      setCreateOpen(false);
      pushToast(
        isEn ? 'Post published to course community' : 'تم نشر المشاركة في مجتمع الكورس',
        'success',
      );
      await loadFeed();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to publish post' : 'تعذر نشر المشاركة')),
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

  const handleJumpTimestamp = async (post: CommunityPostSummary) => {
    try {
      const target = await apiFetch<{
        lessonId: string;
        seekSeconds: number;
        postId: string;
        playerPath: string;
      }>(`/community/posts/${post.id}/timestamp-target`);
      if (onNavigateToLessonTimestamp) {
        onNavigateToLessonTimestamp(
          target.lessonId,
          post.videoTimestampSeconds !== null ? target.seekSeconds : null,
          target.postId,
        );
      } else {
        router.push(target.playerPath);
      }
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Unable to jump to lesson moment' : 'تعذر الانتقال إلى الدرس المرتبط'),
        ),
        'error',
      );
    }
  };

  const courseDisplayTitle = courseMeta ? pick(courseMeta, 'title').text || courseMeta.titleAr : '';
  const localizedAccessMessage = !access
    ? ''
    : isEn
      ? (access as any).messageEn ||
        (access.reason === 'NOT_AUTHENTICATED'
          ? 'Please sign in to access this course community.'
          : access.reason === 'NOT_ENROLLED'
            ? 'Enroll in this course to join community discussions and ask instructors questions.'
            : access.reason === 'MEMBERSHIP_EXPIRED'
              ? 'Your membership expired. Renew your plan to regain community access.'
              : access.reason === 'NO_ACTIVE_MEMBERSHIP'
                ? 'Active membership or course purchase is required to participate in this community.'
                : access.messageAr)
      : access.messageAr;

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge tone="info">
              {isEn ? 'Course Learning Community' : 'مجتمع تعليمي خاص بالكورس'}
            </Badge>
            <h2 className="mt-2 text-xl font-extrabold text-bosla-ink flex items-center gap-2">
              <Users className="h-5 w-5 text-[var(--bosla-accent)]" />
              {isEn
                ? `Course Community ${courseDisplayTitle ? `— ${courseDisplayTitle}` : ''}`
                : `مجتمع الكورس ${courseDisplayTitle ? `— ${courseDisplayTitle}` : ''}`}
            </h2>
            <p className="text-xs text-bosla-muted mt-1">
              {isEn
                ? 'A unified space connecting all enrolled learners (via monthly/annual memberships, paths, or diplomas) directly with the course instructor.'
                : 'مجتمع موحد يضم جميع الطلاب المشتركين عبر العضوية الشهرية أو السنوية أو المسارات والدبلومات، إلى جانب مدرب الكورس.'}
            </p>
          </div>

          {access?.allowed && access.canPost && (
            <Button type="button" variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <MessageSquarePlus className="h-4 w-4" />
              {isEn ? 'New Post or Question' : 'مشاركة أو سؤال جديد'}
            </Button>
          )}
        </div>

        {!loading && access && !access.allowed && (
          <AlertBanner
            tone={access.reason === 'MEMBERSHIP_EXPIRED' ? 'warning' : 'info'}
            title={
              isEn
                ? 'Private Community Access Restricted'
                : 'الوصول إلى المجتمع الخاص مقيد حاليًا'
            }
          >
            <div className="space-y-3">
              <p>{localizedAccessMessage}</p>
              <div className="flex flex-wrap gap-2">
                {access.reason === 'NOT_AUTHENTICATED' && (
                  <Link href={`/login?next=/courses/${courseSlug}/community`}>
                    <Button type="button" size="sm" variant="primary">
                      {isEn ? 'Sign In' : 'تسجيل الدخول'}
                    </Button>
                  </Link>
                )}
                {access.reason === 'NOT_ENROLLED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    disabled={enrolling}
                    onClick={() => void handleEnroll()}
                  >
                    {enrolling
                      ? isEn
                        ? 'Enrolling...'
                        : 'جاري التسجيل...'
                      : isEn
                        ? 'Enroll & Enter Community'
                        : 'سجّل وابدأ الكورس للدخول إلى المجتمع'}
                  </Button>
                )}
                {(access.reason === 'MEMBERSHIP_EXPIRED' ||
                  access.reason === 'NO_ACTIVE_MEMBERSHIP') && (
                  <Link href="/pricing">
                    <Button type="button" size="sm" variant="gold">
                      {access.reason === 'MEMBERSHIP_EXPIRED'
                        ? isEn
                          ? 'Renew Membership to Restore Access'
                          : 'تجديد الاشتراك لاستعادة الوصول'
                        : isEn
                          ? 'Explore Membership Plans'
                          : 'استعراض باقات الاشتراك'}
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          </AlertBanner>
        )}

        {access?.allowed && settings && !settings.allowStudentDiscussions && !access.canModerate && (
          <AlertBanner tone="warning">
            {isEn
              ? 'Open student discussions are currently paused by the instructor; reading questions and announcements remains available.'
              : 'تم اقتصار المناقشات العامة حاليًا من قِبل مدرب الكورس؛ لا تزال قراءة الأسئلة والإعلانات متاحة.'}
          </AlertBanner>
        )}
      </Card>

      {access?.allowed && (
        <Card className="p-6 space-y-5">
          {/* Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: isEn ? 'All Discussions' : 'جميع المناقشات' },
                  { id: 'questions', label: isEn ? 'Questions' : 'الأسئلة' },
                  { id: 'lesson_questions', label: isEn ? 'Lesson Q&A' : 'أسئلة الدروس' },
                  { id: 'unanswered', label: isEn ? 'Unanswered' : 'بدون إجابة' },
                  { id: 'answered', label: isEn ? 'Answered' : 'تمت الإجابة' },
                  { id: 'announcements', label: isEn ? 'Announcements' : 'إعلانات المدرب' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-[#5E22DC] text-white shadow-sm'
                      : 'border border-bosla-line bg-[var(--bosla-surface-raised)] text-bosla-muted hover:text-bosla-ink hover:border-[var(--bosla-border-strong)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-4 w-4 text-bosla-muted absolute top-3.5 start-3 pointer-events-none" />
                <input
                  type="search"
                  aria-label={isEn ? 'Search course discussions' : 'بحث في مناقشات الكورس'}
                  placeholder={isEn ? 'Search course community...' : 'ابحث في مجتمع الكورس...'}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  autoCorrect="off"
                  spellCheck={false}
                  className={`${inputClassName} ps-9`}
                />
              </div>
              <select
                aria-label={isEn ? 'Sort discussions' : 'ترتيب المناقشات'}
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
            <div className="py-10 text-center text-xs font-bold text-bosla-muted">
              {isEn ? 'Loading discussions...' : 'جاري تحميل المناقشات...'}
            </div>
          ) : posts.length === 0 ? (
            <EmptyState
              title={
                isEn
                  ? 'No discussions match your search'
                  : 'لا توجد مناقشات مطابقة لبحثك'
              }
              description={
                isEn
                  ? 'Start the first question or discussion with your peers and instructor.'
                  : 'ابدأ أول سؤال أو مناقشة مع زملائك ومدرب الكورس.'
              }
              action={
                access.canPost ? (
                  <Button type="button" variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                    {isEn ? 'New Post' : 'مشاركة جديدة'}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <div
                  key={post.id}
                  className={`rounded-2xl border p-5 space-y-3 ${
                    post.isPinned
                      ? 'border-amber-400/50 bg-amber-500/10'
                      : post.type === 'ANNOUNCEMENT'
                        ? 'border-violet-400/40 bg-violet-500/10'
                        : 'border-bosla-line bg-[var(--bosla-surface-raised)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {post.isPinned && <Badge tone="warning">{isEn ? 'Pinned' : 'مثبت'}</Badge>}
                      <Badge
                        tone={
                          post.type === 'ANNOUNCEMENT'
                            ? 'purple'
                            : post.type === 'QUESTION'
                              ? 'info'
                              : 'neutral'
                        }
                      >
                        {post.type === 'ANNOUNCEMENT'
                          ? isEn
                            ? 'Instructor Announcement'
                            : 'إعلان المدرب'
                          : post.type === 'QUESTION'
                            ? isEn
                              ? 'Question'
                              : 'سؤال'
                            : isEn
                              ? 'Discussion'
                              : 'مناقشة'}
                      </Badge>
                      {post.type === 'QUESTION' && (
                        <Badge tone={post.isAnswered ? 'success' : 'warning'}>
                          {post.isAnswered
                            ? isEn
                              ? 'Answered'
                              : 'تمت الإجابة'
                            : isEn
                              ? 'Pending Answer'
                              : 'بانتظار الإجابة'}
                        </Badge>
                      )}
                      {post.instructorParticipated && (
                        <Badge tone="info">
                          <Award className="h-3 w-3" />
                          {isEn ? 'Instructor Reply' : 'إجابة المدرب'}
                        </Badge>
                      )}
                      {post.lessonTitleAr && (
                        <Badge tone="neutral">
                          <BookOpen className="h-3 w-3" />
                          {pick(post, 'lessonTitle').text || post.lessonTitleAr}
                        </Badge>
                      )}
                    </div>

                    <span className="text-[11px] tabular-nums text-bosla-muted">
                      {post.author.fullName} • {formatDate(post.createdAt)}
                    </span>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setActivePostId(post.id)}
                      className="text-start text-base font-extrabold text-bosla-ink hover:text-[var(--bosla-accent)] cursor-pointer transition-colors"
                    >
                      <bdi>{post.title}</bdi>
                    </button>
                    <p className="mt-1.5 text-sm leading-relaxed text-bosla-muted line-clamp-3">
                      <bdi>{post.body}</bdi>
                    </p>
                  </div>

                  {post.acceptedComment && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs space-y-1">
                      <p className="font-extrabold text-emerald-700 dark:text-[#77E2B5] flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isEn ? 'Accepted Answer:' : 'الإجابة المعتمدة:'}
                      </p>
                      <p className="text-bosla-ink line-clamp-2">
                        <bdi>{post.acceptedComment.body}</bdi>
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-bosla-line text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleLike(post.id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                          post.viewerHasLiked
                            ? 'border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-[#FF9CAA]'
                            : 'border-bosla-line bg-[var(--bosla-surface-card)] text-bosla-muted hover:text-bosla-ink'
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${post.viewerHasLiked ? 'fill-current' : ''}`} />
                        {formatNumber(post.likeCount)}
                      </button>
                      <span className="inline-flex items-center gap-1 text-bosla-muted font-bold">
                        <MessageCircle className="h-3.5 w-3.5" />
                        {isEn
                          ? `${formatNumber(post.commentCount)} replies`
                          : `${formatNumber(post.commentCount)} ردود`}
                      </span>
                      {post.lessonId && (
                        <button
                          type="button"
                          onClick={() => void handleJumpTimestamp(post)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--bosla-border-strong)] bg-[var(--bosla-brand-soft)] px-2.5 py-1 font-bold text-[var(--bosla-accent)] hover:opacity-90 cursor-pointer transition-colors"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {post.videoTimestampLabel
                            ? isEn
                              ? `Watch Moment — ${post.videoTimestampLabel}`
                              : `مشاهدة الدقيقة المرتبطة بالسؤال — ${post.videoTimestampLabel}`
                            : isEn
                              ? 'Go to Lesson'
                              : 'الانتقال إلى الدرس'}
                        </button>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setActivePostId(post.id)}
                    >
                      {isEn ? 'View Thread & Answers' : 'عرض المناقشة والإجابات'}
                    </Button>
                  </div>
                </div>
              ))}

              {nextCursor && (
                <div className="text-center pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => {
                      setLoadingMore(true);
                      void loadFeed(nextCursor);
                    }}
                  >
                    {loadingMore
                      ? isEn
                        ? 'Loading...'
                        : 'جاري التحميل...'
                      : isEn
                        ? 'Load More'
                        : 'تحميل المزيد'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Create Post Modal */}
      <NativeModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isEn ? 'New Course Community Post' : 'إنشاء مشاركة في مجتمع الكورس'}
      >
        <form onSubmit={handleCreatePost} className="space-y-4">
          <Field id="cc-type" label={isEn ? 'Post Type' : 'نوع المشاركة'}>
            <select
              id="cc-type"
              className={inputClassName}
              value={postType}
              onChange={(e) =>
                setPostType(e.target.value as 'DISCUSSION' | 'QUESTION' | 'ANNOUNCEMENT')
              }
            >
              <option value="QUESTION">{isEn ? 'Course Question' : 'سؤال تعليمي'}</option>
              <option value="DISCUSSION">
                {isEn ? 'General Course Discussion' : 'مناقشة عامة حول الكورس'}
              </option>
              {access?.canModerate && (
                <option value="ANNOUNCEMENT">
                  {isEn ? 'Instructor Announcement' : 'إعلان من المدرب'}
                </option>
              )}
            </select>
          </Field>

          {lessons.length > 0 && postType !== 'ANNOUNCEMENT' && (
            <Field
              id="cc-lesson"
              label={isEn ? 'Link to Specific Lesson (Optional)' : 'ربط بدرس محدد (اختياري)'}
            >
              <select
                id="cc-lesson"
                className={inputClassName}
                value={selectedLessonId}
                onChange={(e) => setSelectedLessonId(e.target.value)}
              >
                <option value="">
                  {isEn ? 'General course-level post' : 'مشاركة عامة على مستوى الكورس'}
                </option>
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {pick(l, 'title').text || l.titleAr}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field id="cc-title" label={isEn ? 'Title' : 'العنوان'} required>
            <TextInput
              id="cc-title"
              placeholder={
                isEn
                  ? 'Write a clear title for your discussion or question'
                  : 'اكتب عنوانًا واضحًا للمناقشة أو السؤال'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={4}
              maxLength={180}
            />
          </Field>

          <Field id="cc-body" label={isEn ? 'Content' : 'المحتوى'} required>
            <textarea
              id="cc-body"
              rows={4}
              className={inputClassName}
              placeholder={
                isEn
                  ? 'Share your question or field experience with fellow learners...'
                  : 'شارك استفسارك أو تجربتك العملية مع زملائك...'
              }
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              minLength={8}
              maxLength={5000}
            />
          </Field>

          <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
            {submitting
              ? isEn
                ? 'Publishing...'
                : 'جاري النشر...'
              : isEn
                ? 'Publish to Course Community'
                : 'نشر في مجتمع الكورس'}
          </Button>
        </form>
      </NativeModal>

      <CommunityThreadModal
        postId={activePostId}
        open={Boolean(activePostId)}
        onClose={() => setActivePostId(null)}
        onJumpToLessonTimestamp={(lessonId, seconds, postId) => {
          if (onNavigateToLessonTimestamp) {
            onNavigateToLessonTimestamp(lessonId, seconds, postId);
          } else {
            router.push(
              `/learn/${courseSlug}?lesson=${encodeURIComponent(lessonId)}${
                seconds !== null ? `&t=${seconds}` : ''
              }&question=${encodeURIComponent(postId)}`,
            );
          }
        }}
        onMutated={() => void loadFeed()}
      />
    </div>
  );
}
