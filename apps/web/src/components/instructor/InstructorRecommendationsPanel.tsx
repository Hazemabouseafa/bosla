'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, FileText, RefreshCw, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
  textareaClassName,
} from '@/components/ui/primitives';

const STATUS_META: Record<
  string,
  { label: string; labelEn: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  PENDING: { label: 'بانتظار مراجعة المدرب', labelEn: 'Pending Instructor Review', tone: 'warning' },
  DRAFT_INSTRUCTOR: { label: 'مسودة المدرب (تحت الإعداد)', labelEn: 'Instructor Draft', tone: 'info' },
  APPROVED: { label: 'معتمد وصادر للمتدرب', labelEn: 'Approved & Issued', tone: 'success' },
  REJECTED: { label: 'مرفوض', labelEn: 'Rejected', tone: 'danger' },
  REVOKED: { label: 'ملغى', labelEn: 'Revoked', tone: 'danger' },
};

export function InstructorRecommendationsPanel() {
  const { pushToast } = useAuth();
  const { isEn, formatDate, formatNumber, pick } = useI18n();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<string, { letterTitleAr: string; letterBodyAr: string; rejectionReasonAr: string }>
  >({});

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any[]>('/instructor/recommendations');
      const list = Array.isArray(res) ? res : [];
      setItems(list);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const r of list) {
          if (!next[r.id]) {
            next[r.id] = {
              letterTitleAr: r.letterTitleAr || '',
              letterBodyAr: r.letterBodyAr || '',
              rejectionReasonAr: r.rejectionReasonAr || '',
            };
          }
        }
        return next;
      });
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to load recommendation requests' : 'تعذر تحميل طلبات خطابات التوصية'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast, isEn]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSaveDraft = async (id: string) => {
    const d = drafts[id];
    if (!d || d.letterBodyAr.trim().length < 20) {
      pushToast(
        isEn
          ? 'Write the recommendation draft body (at least 20 characters) before saving'
          : 'اكتب نص المسودة بخط المدرب (20 حرفاً على الأقل) قبل الحفظ',
        'error',
      );
      return;
    }
    setBusyId(id);
    try {
      await apiFetch(`/instructor/recommendations/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          letterTitleAr: d.letterTitleAr.trim() || undefined,
          letterBodyAr: d.letterBodyAr.trim(),
        }),
      });
      pushToast(
        isEn ? 'Recommendation draft saved successfully' : 'تم حفظ مسودة خطاب التوصية بنجاح',
        'success',
      );
      await loadList();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to save draft' : 'تعذر حفظ المسودة'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (id: string) => {
    const d = drafts[id];
    if (!d || d.letterBodyAr.trim().length < 20) {
      pushToast(
        isEn
          ? 'You must write the actual recommendation letter body (at least 20 characters) before approving'
          : 'يجب كتابة نص خطاب التوصية الفعلي بخط المدرب (20 حرفاً على الأقل) قبل الاعتماد',
        'error',
      );
      return;
    }
    setBusyId(id);
    try {
      await apiFetch(`/instructor/recommendations/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          letterTitleAr: d.letterTitleAr.trim() || undefined,
          letterBodyAr: d.letterBodyAr.trim(),
        }),
      });
      pushToast(
        isEn
          ? 'Recommendation letter approved and issued with verification code'
          : 'تم اعتماد وإصدار خطاب التوصية النهائي برمز تحقق مستقل',
        'success',
      );
      await loadList();
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to approve recommendation letter' : 'تعذر اعتماد خطاب التوصية'),
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: string) => {
    const d = drafts[id];
    const reason = (d?.rejectionReasonAr || '').trim();
    if (!reason || reason.length < 5) {
      pushToast(
        isEn
          ? 'Please enter a rejection reason (at least 5 characters) before submitting'
          : 'يرجى كتابة سبب الرفض (5 أحرف على الأقل) قبل الإرسال',
        'error',
      );
      return;
    }
    setBusyId(id);
    try {
      await apiFetch(`/instructor/recommendations/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectionReasonAr: reason }),
      });
      pushToast(
        isEn ? 'Request rejected and trainee notified' : 'تم رفض الطلب وإبلاغ المتدرب بالسبب',
        'info',
      );
      await loadList();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to reject request' : 'تعذر رفض الطلب'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-bosla-ink">
            <Award className="h-5 w-5 text-[#F5B94A]" />
            {isEn ? 'Certified Recommendation Requests' : 'طلبات خطابات التوصية المعتمدة'} (
            {formatNumber(items.length)})
          </h2>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn
              ? 'Write the actual recommendation letter personally for each eligible trainee — no automated templates are used, and once approved the letter becomes immutable.'
              : 'اكتب نص خطاب التوصية الفعلي بنفسك لكل متدرب مؤهل — لا يتم استخدام أي قوالب آلية جاهزة، وبمجرد الاعتماد يصبح نص الخطاب غير قابل للتعديل.'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadList()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          {isEn ? 'Refresh list' : 'تحديث القائمة'}
        </Button>
      </div>

      {loading ? (
        <Card className="p-6 text-center text-xs text-bosla-muted">
          {isEn ? 'Loading requests...' : 'جاري تحميل الطلبات...'}
        </Card>
      ) : items.length === 0 ? (
        <AlertBanner
          tone="info"
          title={
            isEn ? 'No recommendation requests at the moment' : 'لا توجد طلبات خطاب توصية حالياً'
          }
        >
          {isEn
            ? 'All trainee requests addressed to you for the courses and tracks you supervise will appear here.'
            : 'ستظهر هنا جميع طلبات المتدربين الموجهة لك في الكورسات والمسارات التي تشرف عليها.'}
        </AlertBanner>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const st = STATUS_META[item.status] || {
              label: item.status,
              labelEn: item.status,
              tone: 'neutral' as const,
            };
            const draft = drafts[item.id] || {
              letterTitleAr: '',
              letterBodyAr: '',
              rejectionReasonAr: '',
            };
            const isEditable = item.status === 'PENDING' || item.status === 'DRAFT_INSTRUCTOR';
            const studentGoal = pick(item, 'studentGoal').text;
            const letterTitle = pick(item, 'letterTitle').text;
            const letterBody = pick(item, 'letterBody').text;
            const rejectionReason = pick(item, 'rejectionReason').text;
            const revokeReason = pick(item, 'revokeReason').text;

            return (
              <Card key={item.id} className="p-5 space-y-4 border-bosla-line">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-bosla-ink">
                        {item.student?.fullName || (isEn ? 'Trainee' : 'متدرب')}
                      </span>
                      <Badge tone={st.tone}>{isEn ? st.labelEn : st.label}</Badge>
                      {item.verificationCode && (
                        <code
                          dir="ltr"
                          className="rounded bg-[#0B1440] px-2 py-0.5 font-mono text-[11px] text-[#8CA2FF]"
                        >
                          {item.verificationCode}
                        </code>
                      )}
                    </div>
                    <p className="text-xs text-bosla-muted">
                      {isEn ? 'Program:' : 'البرنامج:'}{' '}
                      {pick(item.course?.publishedVersion, 'title').text ||
                        pick(item.learningPath, 'title').text ||
                        (isEn ? 'Training Program' : 'برنامج تدريبي')}
                      {' • '}
                      {isEn ? 'Requested on:' : 'تاريخ الطلب:'}{' '}
                      {formatDate(item.requestedAt || item.createdAt)}
                    </p>
                    {studentGoal && (
                      <p className="text-xs text-bosla-ink/90 rounded-lg border border-bosla-line/60 bg-[#0B1440]/40 px-3 py-2 mt-2">
                        <strong>{isEn ? "Trainee's goal:" : 'هدف المتدرب:'}</strong>{' '}
                        {studentGoal}
                      </p>
                    )}
                  </div>
                </div>

                {isEditable ? (
                  <div className="space-y-3 border-t border-bosla-line pt-3">
                    <Field
                      label={
                        isEn ? 'Letter title / role (optional)' : 'عنوان / صفة الخطاب (اختياري)'
                      }
                    >
                      <input
                        className={inputClassName}
                        placeholder={
                          isEn
                            ? 'e.g. Professional Recommendation in Broiler House Management'
                            : 'مثال: خطاب توصية مهنية في إدارة وتطوير عنابر التسمين'
                        }
                        value={draft.letterTitleAr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, letterTitleAr: e.target.value },
                          }))
                        }
                      />
                    </Field>
                    <Field
                      label={
                        isEn
                          ? 'Full recommendation letter body (written by instructor)'
                          : 'نص خطاب التوصية الكامل (يُكتب بخط المدرب)'
                      }
                      required
                    >
                      <textarea
                        rows={5}
                        className={textareaClassName}
                        placeholder={
                          isEn
                            ? "Write your genuine professional evaluation and recommendation covering the trainee's performance, practical skills, and commitment..."
                            : 'اكتب تقييمك وتوصيتك المهنية الحقيقية حول أداء المتدرب ومهاراته التطبيقية والتزامه خلال البرنامج...'
                        }
                        value={draft.letterBodyAr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: { ...draft, letterBodyAr: e.target.value },
                          }))
                        }
                      />
                    </Field>
                    <div className="grid gap-3 md:grid-cols-[1fr_auto] items-end">
                      <Field
                        label={
                          isEn
                            ? 'Rejection reason or feedback (required only when rejecting)'
                            : 'سبب الرفض أو ملاحظات للمتدرب (مطلوب عند الرفض فقط)'
                        }
                      >
                        <input
                          className={inputClassName}
                          placeholder={
                            isEn
                              ? 'State the reason clearly for the trainee...'
                              : 'اذكر السبب بوضوح للمتدرب...'
                          }
                          value={draft.rejectionReasonAr}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.id]: { ...draft, rejectionReasonAr: e.target.value },
                            }))
                          }
                        />
                      </Field>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => void handleSaveDraft(item.id)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {isEn ? 'Save draft' : 'حفظ كمسودة'}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => void handleApprove(item.id)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isEn ? 'Approve & issue letter' : 'اعتماد وإصدار الخطاب'}
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busyId === item.id}
                          onClick={() => void handleReject(item.id)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {isEn ? 'Reject' : 'رفض'}
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-bosla-line p-4 space-y-2 bg-[#0B1440]/50 text-xs">
                    {letterTitle && <p className="font-bold text-bosla-ink">{letterTitle}</p>}
                    {letterBody && (
                      <p className="whitespace-pre-line leading-relaxed text-bosla-muted">
                        {letterBody}
                      </p>
                    )}
                    {rejectionReason && (
                      <p className="text-rose-300 font-semibold">
                        {isEn ? 'Rejection reason:' : 'سبب الرفض:'} {rejectionReason}
                      </p>
                    )}
                    {revokeReason && (
                      <p className="text-rose-300 font-semibold">
                        {isEn ? 'Revocation reason:' : 'سبب الإبطال:'} {revokeReason}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
