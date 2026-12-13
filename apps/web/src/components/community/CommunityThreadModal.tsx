'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  EyeOff,
  Flag,
  Heart,
  Lock,
  MessageSquare,
  Pin,
  Reply,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useAuth } from '../../lib/auth-context';
import { useI18n } from '../../i18n/I18nProvider';
import { apiFetch } from '../../lib/api';
import { AlertBanner, Badge, Button, Field, NativeModal, inputClassName } from '../ui/primitives';
import type { CommunityCommentItem, CommunityPostDetailResponse } from './types';

function postTypeLabel(
  type: string,
  isEn: boolean,
): { label: string; tone: 'info' | 'warning' | 'purple' } {
  if (type === 'ANNOUNCEMENT') {
    return { label: isEn ? 'Instructor Announcement' : 'إعلان المدرب', tone: 'purple' };
  }
  if (type === 'QUESTION') {
    return { label: isEn ? 'Question' : 'سؤال', tone: 'info' };
  }
  return { label: isEn ? 'Discussion' : 'مناقشة', tone: 'warning' };
}

export function CommunityThreadModal({
  postId,
  open,
  onClose,
  onJumpToLessonTimestamp,
  onMutated,
}: {
  postId: string | null;
  open: boolean;
  onClose: () => void;
  onJumpToLessonTimestamp?: (lessonId: string, seconds: number | null, postId: string) => void;
  onMutated?: () => void;
}) {
  const { pushToast } = useAuth();
  const { isEn, pick, formatDateTime, formatNumber, formatApiError } = useI18n();
  const [detail, setDetail] = useState<CommunityPostDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [replyParentAuthor, setReplyParentAuthor] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [reportTarget, setReportTarget] = useState<{
    type: 'POST' | 'COMMENT';
    id: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState(
    isEn ? 'Inappropriate or off-topic content' : 'محتوى غير مناسب أو خارج نطاق الدرس',
  );
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    setReportReason((prev) =>
      prev === 'محتوى غير مناسب أو خارج نطاق الدرس' ||
      prev === 'Inappropriate or off-topic content'
        ? isEn
          ? 'Inappropriate or off-topic content'
          : 'محتوى غير مناسب أو خارج نطاق الدرس'
        : prev,
    );
  }, [isEn]);

  const loadDetail = useCallback(async () => {
    if (!postId || !open) return;
    setLoading(true);
    try {
      const res = await apiFetch<CommunityPostDetailResponse>(`/community/posts/${postId}`);
      setDetail(res);
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to load discussion details' : 'تعذر تحميل تفاصيل المناقشة'),
        ),
        'error',
      );
      onClose();
    } finally {
      setLoading(false);
    }
  }, [postId, open, pushToast, onClose, formatApiError, isEn]);

  useEffect(() => {
    if (open && postId) {
      setReplyBody('');
      setReplyParentId(null);
      setReplyParentAuthor(null);
      setReportTarget(null);
      void loadDetail();
    }
  }, [open, postId, loadDetail]);

  const handleTogglePostLike = async () => {
    if (!detail) return;
    try {
      const res = await apiFetch<{ liked: boolean; likeCount: number }>(
        `/community/posts/${detail.post.id}/like`,
        { method: 'POST' },
      );
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              post: { ...prev.post, viewerHasLiked: res.liked, likeCount: res.likeCount },
            }
          : prev,
      );
      onMutated?.();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to update like' : 'تعذر تحديث الإعجاب')),
        'error',
      );
    }
  };

  const handleToggleCommentLike = async (commentId: string) => {
    try {
      await apiFetch<{ liked: boolean; likeCount: number }>(
        `/community/comments/${commentId}/like`,
        { method: 'POST' },
      );
      await loadDetail();
      onMutated?.();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to update like' : 'تعذر تحديث الإعجاب')),
        'error',
      );
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !replyBody.trim() || submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/community/posts/${detail.post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          parentCommentId: replyParentId || undefined,
          body: replyBody.trim(),
        }),
      });
      setReplyBody('');
      setReplyParentId(null);
      setReplyParentAuthor(null);
      pushToast(isEn ? 'Reply posted successfully' : 'تمت إضافة ردك بنجاح', 'success');
      await loadDetail();
      onMutated?.();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to post reply' : 'تعذر إضافة الرد')),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptAnswer = async (commentId: string) => {
    if (!detail) return;
    try {
      await apiFetch(`/community/posts/${detail.post.id}/accept-answer`, {
        method: 'POST',
        body: JSON.stringify({ commentId }),
      });
      pushToast(isEn ? 'Accepted answer marked' : 'تم اعتماد الإجابة بنجاح', 'success');
      await loadDetail();
      onMutated?.();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to accept answer' : 'تعذر اعتماد الإجابة')),
        'error',
      );
    }
  };

  const handleModerate = async (
    action:
      | 'PIN'
      | 'UNPIN'
      | 'LOCK'
      | 'UNLOCK'
      | 'HIDE'
      | 'REMOVE'
      | 'RESTORE'
      | 'MARK_ANSWERED'
      | 'MARK_UNANSWERED',
  ) => {
    if (!detail) return;
    try {
      await apiFetch(`/community/posts/${detail.post.id}/moderate`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      pushToast(
        isEn ? 'Moderation action applied' : 'تم تطبيق إجراء الإشراف بنجاح',
        'success',
      );
      if (action === 'REMOVE') {
        onMutated?.();
        onClose();
      } else {
        await loadDetail();
        onMutated?.();
      }
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Action failed' : 'تعذر تنفيذ الإجراء')),
        'error',
      );
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await apiFetch(`/community/comments/${commentId}`, { method: 'DELETE' });
      pushToast(isEn ? 'Comment deleted' : 'تم حذف التعليق', 'info');
      await loadDetail();
      onMutated?.();
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to delete comment' : 'تعذر حذف التعليق')),
        'error',
      );
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || reporting) return;
    setReporting(true);
    try {
      await apiFetch('/community/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: reportTarget.type,
          targetId: reportTarget.id,
          reason: reportReason,
          details: reportDetails.trim() || undefined,
        }),
      });
      pushToast(
        isEn ? 'Report submitted for admin review' : 'تم إرسال البلاغ للإدارة للمراجعة',
        'success',
      );
      setReportTarget(null);
      setReportDetails('');
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to submit report' : 'تعذر إرسال البلاغ')),
        'error',
      );
    } finally {
      setReporting(false);
    }
  };

  const handleTimestampAction = async () => {
    if (!detail?.post.lessonId) return;
    try {
      const target = await apiFetch<{
        lessonId: string;
        seekSeconds: number;
        postId: string;
      }>(`/community/posts/${detail.post.id}/timestamp-target`);
      onJumpToLessonTimestamp?.(
        target.lessonId,
        detail.post.videoTimestampSeconds !== null ? target.seekSeconds : null,
        target.postId,
      );
      onClose();
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to jump to video timestamp' : 'تعذر الانتقال إلى توقيت الفيديو'),
        ),
        'error',
      );
    }
  };

  const renderComment = (comment: CommunityCommentItem, isReply = false) => {
    const canAccept = Boolean(detail?.permissions.canModerate);
    const canModerate = Boolean(detail?.permissions.canModerate);

    return (
      <div
        key={comment.id}
        className={`rounded-2xl border p-4 space-y-2.5 ${
          comment.isAcceptedAnswer
            ? 'border-emerald-500/45 bg-emerald-500/10'
            : comment.author.isCourseInstructor
              ? 'border-[var(--bosla-border-strong)] bg-[var(--bosla-brand-soft)]'
              : 'border-bosla-line bg-[var(--bosla-surface-raised)]'
        } ${isReply ? 'mt-2.5' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-bosla-ink">
              {comment.author.fullName}
            </span>
            {comment.author.isCourseInstructor && (
              <Badge tone="info">
                <Award className="h-3 w-3" />
                {isEn ? 'Instructor Reply' : 'إجابة المدرب'}
              </Badge>
            )}
            {comment.author.isAdminModerator && (
              <Badge tone="purple">
                <ShieldCheck className="h-3 w-3" />
                {isEn ? 'Academy Staff' : 'إدارة الأكاديمية'}
              </Badge>
            )}
            {comment.isAcceptedAnswer && (
              <Badge tone="success">
                <CheckCircle2 className="h-3 w-3" />
                {isEn ? 'Accepted Answer' : 'الإجابة المعتمدة'}
              </Badge>
            )}
          </div>
          <span className="text-[11px] tabular-nums text-bosla-muted">
            {formatDateTime(comment.createdAt)}
          </span>
        </div>

        <p className="text-sm leading-relaxed text-bosla-ink whitespace-pre-line">
          <bdi>{comment.body}</bdi>
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <button
            type="button"
            onClick={() => void handleToggleCommentLike(comment.id)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold transition-colors ${
              comment.viewerHasLiked
                ? 'border-rose-400/50 bg-rose-500/15 text-rose-600 dark:text-[#FF9CAA]'
                : 'border-bosla-line bg-[var(--bosla-surface-card)] text-bosla-muted hover:text-bosla-ink'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${comment.viewerHasLiked ? 'fill-current' : ''}`} />
            {isEn
              ? `Helpful (${formatNumber(comment.likeCount)})`
              : `مفيد (${formatNumber(comment.likeCount)})`}
          </button>

          {!isReply && detail?.permissions.canPost && (
            <button
              type="button"
              onClick={() => {
                setReplyParentId(comment.id);
                setReplyParentAuthor(comment.author.fullName);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-bosla-line bg-[var(--bosla-surface-card)] px-2.5 py-1 font-bold text-bosla-muted hover:text-[var(--bosla-accent)]"
            >
              <Reply className="h-3.5 w-3.5" />
              {isEn ? 'Reply' : 'رد'}
            </button>
          )}

          {canAccept && !comment.isAcceptedAnswer && (
            <button
              type="button"
              onClick={() => void handleAcceptAnswer(comment.id)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-bold text-emerald-700 dark:text-[#77E2B5] hover:bg-emerald-500/25"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isEn ? 'Accept Answer' : 'اعتماد الإجابة'}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setReportTarget({
                type: 'COMMENT',
                id: comment.id,
                label: isEn
                  ? `Comment by ${comment.author.fullName}`
                  : `تعليق ${comment.author.fullName}`,
              })
            }
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-bosla-muted hover:text-rose-500"
          >
            <Flag className="h-3.5 w-3.5" />
            {isEn ? 'Report' : 'إبلاغ'}
          </button>

          {canModerate && (
            <button
              type="button"
              onClick={() => void handleDeleteComment(comment.id)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-rose-600 dark:text-[#FF9CAA] hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isEn ? 'Delete' : 'حذف'}
            </button>
          )}
        </div>

        {comment.replies && comment.replies.length > 0 && (
          <div className="mt-3 space-y-2 border-s-2 border-[var(--bosla-accent)]/45 ps-4">
            {comment.replies.map((reply) => renderComment(reply, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={detail ? detail.post.title : isEn ? 'Discussion Details' : 'تفاصيل المناقشة'}
    >
      {loading || !detail ? (
        <div className="py-10 text-center text-sm font-bold text-bosla-muted">
          {isEn ? 'Loading discussion and replies...' : 'جاري تحميل المناقشة والإجابات...'}
        </div>
      ) : (
        <div className="space-y-5 max-h-[75vh] overflow-y-auto pe-1">
          <div className="flex flex-wrap items-center gap-2">
            {detail.post.isPinned && <Badge tone="warning">{isEn ? 'Pinned' : 'مثبت'}</Badge>}
            <Badge tone={postTypeLabel(detail.post.type, isEn).tone}>
              {postTypeLabel(detail.post.type, isEn).label}
            </Badge>
            {detail.post.type === 'QUESTION' && (
              <Badge tone={detail.post.isAnswered ? 'success' : 'warning'}>
                {detail.post.isAnswered
                  ? isEn
                    ? 'Answered'
                    : 'تمت الإجابة'
                  : isEn
                    ? 'Pending Answer'
                    : 'بانتظار الإجابة'}
              </Badge>
            )}
            {detail.post.isLocked && (
              <Badge tone="neutral">
                <Lock className="h-3 w-3" />
                {isEn ? 'Replies Locked' : 'مغلق للردود'}
              </Badge>
            )}
            {detail.post.lessonTitleAr && (
              <Badge tone="info">
                {isEn ? 'Lesson: ' : 'الدرس: '}
                {pick(detail.post, 'lessonTitle').text || detail.post.lessonTitleAr}
              </Badge>
            )}
          </div>

          <div className="rounded-2xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-bosla-ink">
                  {detail.post.author.fullName}
                </span>
                {detail.post.author.isCourseInstructor && (
                  <Badge tone="info">
                    {isEn ? 'Course Instructor' : 'مدرب الكورس'}
                  </Badge>
                )}
              </div>
              <span className="text-xs tabular-nums text-bosla-muted">
                {formatDateTime(detail.post.createdAt)}
              </span>
            </div>

            <p className="text-sm leading-relaxed text-bosla-ink whitespace-pre-line">
              <bdi>{detail.post.body}</bdi>
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {detail.post.lessonId && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void handleTimestampAction()}
                >
                  <Clock className="h-4 w-4" />
                  {detail.post.videoTimestampLabel
                    ? isEn
                      ? `Watch Video Moment — ${detail.post.videoTimestampLabel}`
                      : `شاهد الجزء المرتبط بالسؤال — ${detail.post.videoTimestampLabel}`
                    : isEn
                      ? 'Go to Lesson'
                      : 'الانتقال إلى الدرس'}
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant={detail.post.viewerHasLiked ? 'gold' : 'outline'}
                onClick={() => void handleTogglePostLike()}
              >
                <Heart
                  className={`h-4 w-4 ${detail.post.viewerHasLiked ? 'fill-current' : ''}`}
                />
                {isEn
                  ? `Like (${formatNumber(detail.post.likeCount)})`
                  : `أعجبني (${formatNumber(detail.post.likeCount)})`}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setReportTarget({
                    type: 'POST',
                    id: detail.post.id,
                    label: detail.post.title,
                  })
                }
              >
                <Flag className="h-4 w-4" />
                {isEn ? 'Report' : 'إبلاغ'}
              </Button>
            </div>
          </div>

          {detail.permissions.canModerate && (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--bosla-border-strong)] bg-[var(--bosla-brand-soft)] p-3 text-xs">
              <span className="font-extrabold text-bosla-ink me-1">
                {isEn ? 'Moderation Tools:' : 'أدوات الإشراف:'}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleModerate(detail.post.isPinned ? 'UNPIN' : 'PIN')}
              >
                <Pin className="h-3.5 w-3.5" />
                {detail.post.isPinned
                  ? isEn
                    ? 'Unpin'
                    : 'إلغاء التثبيت'
                  : isEn
                    ? 'Pin'
                    : 'تثبيت'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleModerate(detail.post.isLocked ? 'UNLOCK' : 'LOCK')}
              >
                {detail.post.isLocked ? (
                  <>
                    <Unlock className="h-3.5 w-3.5" /> {isEn ? 'Unlock Replies' : 'فتح الردود'}
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5" /> {isEn ? 'Lock Replies' : 'إغلاق الردود'}
                  </>
                )}
              </Button>
              {detail.post.type === 'QUESTION' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void handleModerate(
                      detail.post.isAnswered ? 'MARK_UNANSWERED' : 'MARK_ANSWERED',
                    )
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {detail.post.isAnswered
                    ? isEn
                      ? 'Mark Pending'
                      : 'تحديد كبانتظار إجابة'
                    : isEn
                      ? 'Mark Answered'
                      : 'تحديد كتمت الإجابة'}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  void handleModerate(detail.post.status === 'HIDDEN' ? 'RESTORE' : 'HIDE')
                }
              >
                <EyeOff className="h-3.5 w-3.5" />
                {detail.post.status === 'HIDDEN'
                  ? isEn
                    ? 'Show'
                    : 'إظهار'
                  : isEn
                    ? 'Hide'
                    : 'إخفاء'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                onClick={() => void handleModerate('REMOVE')}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isEn ? 'Delete' : 'حذف'}
              </Button>
            </div>
          )}

          {reportTarget && (
            <form
              onSubmit={handleSubmitReport}
              className="rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4 space-y-3"
            >
              <p className="text-xs font-extrabold text-rose-600 dark:text-[#FF9CAA]">
                {isEn ? `Reporting: ${reportTarget.label}` : `الإبلاغ عن: ${reportTarget.label}`}
              </p>
              <Field id="report-reason" label={isEn ? 'Reason' : 'سبب البلاغ'} required>
                <TextInput
                  id="report-reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  required
                />
              </Field>
              <Field
                id="report-details"
                label={isEn ? 'Additional Details (Optional)' : 'تفاصيل إضافية (اختياري)'}
              >
                <textarea
                  id="report-details"
                  rows={2}
                  className={inputClassName}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" size="sm" variant="danger" disabled={reporting}>
                  {reporting
                    ? isEn
                      ? 'Submitting...'
                      : 'جاري الإرسال...'
                    : isEn
                      ? 'Submit Report'
                      : 'إرسال البلاغ للإدارة'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setReportTarget(null)}
                >
                  {isEn ? 'Cancel' : 'إلغاء'}
                </Button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-bosla-ink flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[var(--bosla-accent)]" />
              {isEn
                ? `Replies & Answers (${formatNumber(detail.comments.length)})`
                : `الردود والإجابات (${formatNumber(detail.comments.length)})`}
            </h3>
            {detail.comments.length === 0 ? (
              <p className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 text-center text-xs text-bosla-muted">
                {isEn
                  ? 'No replies yet. Be the first to contribute a helpful answer!'
                  : 'لا توجد ردود حتى الآن. كن أول من يضيف إجابة مفيدة!'}
              </p>
            ) : (
              <div className="space-y-3">
                {detail.comments.map((comment) => renderComment(comment))}
              </div>
            )}
          </div>

          {detail.post.isLocked && !detail.permissions.canModerate ? (
            <AlertBanner tone="warning">
              {isEn
                ? 'New replies to this discussion have been closed by the instructor or administration.'
                : 'تم إغلاق الردود الجديدة على هذه المناقشة من قِبل المدرب أو الإدارة.'}
            </AlertBanner>
          ) : detail.permissions.canPost ? (
            <form onSubmit={handleSubmitComment} className="space-y-3 border-t border-bosla-line pt-4">
              {replyParentAuthor && (
                <div className="flex items-center justify-between rounded-xl border border-[var(--bosla-border-strong)] bg-[var(--bosla-brand-soft)] px-3 py-2 text-xs text-bosla-ink">
                  <span>
                    {isEn
                      ? `Replying to: ${replyParentAuthor}`
                      : `ترد الآن على تعليق: ${replyParentAuthor}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyParentId(null);
                      setReplyParentAuthor(null);
                    }}
                    className="font-bold underline"
                  >
                    {isEn ? 'Cancel Reply' : 'إلغاء الرد المحدد'}
                  </button>
                </div>
              )}
              <Field
                id="thread-reply-body"
                label={isEn ? 'Add Your Answer or Comment' : 'أضف إجابتك أو تعليقك'}
                required
              >
                <textarea
                  id="thread-reply-body"
                  rows={3}
                  className={inputClassName}
                  placeholder={
                    isEn
                      ? 'Write a clear, professional reply to help your peers...'
                      : 'اكتب ردك بوضوح ومهنية لمساعدة زملائك...'
                  }
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  required
                  minLength={2}
                  maxLength={3000}
                />
              </Field>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting
                  ? isEn
                    ? 'Posting...'
                    : 'جاري النشر...'
                  : isEn
                    ? 'Post Reply'
                    : 'نشر الرد'}
              </Button>
            </form>
          ) : (
            <AlertBanner tone="info">
              {isEn
                ? 'Posting replies is available for enrolled subscribers while discussions are enabled.'
                : 'المشاركة بالردود متاحة للطلاب المشتركين عندما تكون المناقشات مفعّلة.'}
            </AlertBanner>
          )}
        </div>
      )}
    </NativeModal>
  );
}
