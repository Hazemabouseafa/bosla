'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  History,
  MessageSquarePlus,
  Trash2,
} from 'lucide-react';
import {
  JOB_APPLICATION_STATUSES,
  type JobApplicationStatusValue,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  selectClassName,
  textareaClassName,
} from '@/components/ui/primitives';
import { APPLICATION_STATUS_META, formatFileSizeLabel } from './careers-ui-meta';

export function AdminCareersApplicationModal({
  applicationId,
  open,
  onClose,
  onChanged,
}: {
  applicationId: string | null;
  open: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const { pushToast } = useAuth();
  const { isEn, formatDateTime, pick } = useI18n();
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [nextStatus, setNextStatus] = useState<JobApplicationStatusValue>('NEW');
  const [statusNote, setStatusNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [downloadingCv, setDownloadingCv] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purging, setPurging] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!applicationId) return;
    setLoading(true);
    try {
      const res = await apiFetch<any>(`/admin/careers/applications/${applicationId}`);
      setDetail(res);
      setNextStatus((res?.status || 'NEW') as JobApplicationStatusValue);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to load application details' : 'تعذر تحميل تفاصيل الطلب'),
        'error',
      );
      onClose();
    } finally {
      setLoading(false);
    }
  }, [applicationId, isEn, onClose, pushToast]);

  useEffect(() => {
    if (open && applicationId) {
      setConfirmPurge(false);
      setStatusNote('');
      setNewNote('');
      void loadDetail();
    } else {
      setDetail(null);
    }
  }, [open, applicationId, loadDetail]);

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSavingStatus(true);
    try {
      const updated = await apiFetch<any>(`/admin/careers/applications/${detail.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          ...(statusNote.trim() ? { internalNote: statusNote.trim() } : {}),
        }),
      });
      setDetail(updated);
      setStatusNote('');
      pushToast(
        isEn ? 'Application status updated (internal audit recorded)' : 'تم تحديث حالة الطلب وتسجيل التغيير في السجل',
        'success',
      );
      await onChanged();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to update status' : 'تعذر تحديث الحالة'),
        'error',
      );
    } finally {
      setSavingStatus(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !newNote.trim()) return;
    setSavingNote(true);
    try {
      await apiFetch(`/admin/careers/applications/${detail.id}/notes`, {
        method: 'POST',
        body: JSON.stringify({ noteText: newNote.trim() }),
      });
      setNewNote('');
      await loadDetail();
      await onChanged();
      pushToast(isEn ? 'Internal note added' : 'تمت إضافة الملاحظة الداخلية', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to save note' : 'تعذر حفظ الملاحظة'), 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDownloadCv = async () => {
    if (!detail) return;
    setDownloadingCv(true);
    try {
      const tokenRes = await apiFetch<{ downloadUrl: string }>(
        `/admin/careers/applications/${detail.id}/cv-token`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      const link = document.createElement('a');
      link.href = tokenRes.downloadUrl;
      link.download = detail.cvOriginalName || `${detail.referenceCode}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to download private CV' : 'تعذر تنزيل السيرة الذاتية'),
        'error',
      );
    } finally {
      setDownloadingCv(false);
    }
  };

  const handlePurgeApplication = async () => {
    if (!detail) return;
    setPurging(true);
    try {
      await apiFetch(`/admin/careers/applications/${detail.id}`, { method: 'DELETE' });
      pushToast(
        isEn ? 'Application and private CV purged cleanly' : 'تم حذف الطلب وملف السيرة الذاتية نهائياً',
        'info',
      );
      await onChanged();
      onClose();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete application' : 'تعذر حذف الطلب'), 'error');
    } finally {
      setPurging(false);
    }
  };

  const statusMeta = detail
    ? APPLICATION_STATUS_META[detail.status as JobApplicationStatusValue] || APPLICATION_STATUS_META.NEW
    : APPLICATION_STATUS_META.NEW;

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={
        detail
          ? `${isEn ? 'Application' : 'طلب توظيف'}: ${detail.referenceCode}`
          : isEn
            ? 'Application Details'
            : 'تفاصيل طلب التوظيف'
      }
    >
      {loading || !detail ? (
        <p className="py-6 text-sm text-bosla-muted">
          {isEn ? 'Loading application record...' : 'جاري تحميل بيانات الطلب...'}
        </p>
      ) : (
        <div className="space-y-5 text-sm">
          {/* Header summary */}
          <Card className="p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-bosla-ink">{detail.applicantName}</h3>
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Vacancy:' : 'الوظيفة:'}{' '}
                  <strong className="text-bosla-ink">
                    {pick(detail.job, 'title').text || detail.job?.titleAr}
                  </strong>
                  {detail.job?.isArchived && (
                    <Badge tone="neutral" className="ms-2">
                      {isEn ? 'Archived Vacancy' : 'وظيفة مؤرشفة'}
                    </Badge>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{String(detail.submissionLocale || 'ar').toUpperCase()}</Badge>
                <Badge tone={statusMeta.tone}>{isEn ? statusMeta.labelEn : statusMeta.labelAr}</Badge>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 text-xs text-bosla-muted pt-2 border-t border-bosla-line">
              <p>
                <strong>{isEn ? 'Email: ' : 'البريد: '}</strong>
                <span dir="ltr" className="text-bosla-ink font-mono">{detail.applicantEmail}</span>
              </p>
              <p>
                <strong>{isEn ? 'Phone: ' : 'الهاتف: '}</strong>
                <span dir="ltr" className="text-bosla-ink font-mono">{detail.phone}</span>
              </p>
              <p>
                <strong>{isEn ? 'Submitted At: ' : 'تاريخ التقديم: '}</strong>
                <span className="text-bosla-ink">{formatDateTime(detail.createdAt)}</span>
              </p>
              {detail.portfolioUrl && (
                <p>
                  <strong>{isEn ? 'Portfolio / LinkedIn: ' : 'الرابط المهني: '}</strong>
                  <a
                    href={detail.portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-bosla-primary underline"
                    dir="ltr"
                  >
                    {detail.portfolioUrl.slice(0, 48)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </p>
              )}
            </div>

            {detail.coverMessage && (
              <div className="rounded-xl border border-bosla-line bg-bosla-deep/40 p-3 text-xs leading-relaxed text-bosla-ink whitespace-pre-line">
                <p className="font-bold text-bosla-muted mb-1">
                  {isEn ? 'Applicant Cover Message (Original Language):' : 'الرسالة التعريفية (بالنص الأصلي):'}
                </p>
                {detail.coverMessage}
              </div>
            )}
          </Card>

          {/* Private CV Download Box */}
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-bosla-line bg-bosla-deep text-bosla-tealText">
                <FileText className="h-5 w-5" />
              </span>
              <div className="text-xs">
                <p className="font-bold text-bosla-ink">{detail.cvOriginalName}</p>
                <p className="text-bosla-muted">
                  {formatFileSizeLabel(detail.cvSizeBytes, isEn)} •{' '}
                  {detail.cvMimeType?.includes('pdf') ? 'PDF' : 'DOCX'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              data-testid="admin-download-cv-btn"
              onClick={handleDownloadCv}
              disabled={downloadingCv}
            >
              <Download className="h-4 w-4" />
              {downloadingCv
                ? isEn
                  ? 'Preparing Secure Link...'
                  : 'جاري التحقق والتنزيل...'
                : isEn
                  ? 'Download Private CV'
                  : 'تنزيل السيرة الذاتية الآمن'}
            </Button>
          </Card>

          {/* Status Update (Never auto-emails applicant) */}
          <form onSubmit={handleUpdateStatus} className="rounded-xl border border-bosla-line p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="app-status-select" label={isEn ? 'Update Status' : 'تحديث حالة الطلب'}>
                <select
                  id="app-status-select"
                  data-testid="admin-app-status-select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as JobApplicationStatusValue)}
                  className={selectClassName}
                >
                  {JOB_APPLICATION_STATUSES.map((st) => {
                    const meta = APPLICATION_STATUS_META[st];
                    return (
                      <option key={st} value={st}>
                        {isEn ? meta.labelEn : meta.labelAr}
                      </option>
                    );
                  })}
                </select>
              </Field>
              <Field
                id="app-status-note"
                label={isEn ? 'Optional Internal Status Note' : 'ملاحظة داخلية مرافقة (اختياري)'}
              >
                <input
                  id="app-status-note"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-bosla-line bg-bosla-surface px-3.5 text-sm text-bosla-ink"
                  placeholder={isEn ? 'Internal review reason...' : 'سبب أو تفاصيل داخلية...'}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-bosla-muted">
                {isEn
                  ? 'Updating status records who changed it and when; no acceptance/rejection email is auto-sent.'
                  : 'يُحفظ تغيير الحالة مع تسجيل من نفّذه ووقته دون إرسال بريد قبول أو رفض تلقائي للمتقدم.'}
              </p>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                data-testid="admin-app-save-status-btn"
                disabled={savingStatus}
              >
                {savingStatus ? (isEn ? 'Saving...' : 'جاري الحفظ...') : isEn ? 'Save Status' : 'حفظ الحالة'}
              </Button>
            </div>
          </form>

          {/* Internal Notes (Never visible to applicant) */}
          <div className="rounded-xl border border-bosla-line p-4 space-y-3">
            <h4 className="font-bold text-bosla-ink text-xs flex items-center justify-between">
              <span>
                {isEn
                  ? 'Internal Recruitment Notes (Staff Only — Hidden From Applicant)'
                  : 'ملاحظات داخلية للإدارة (لا تظهر للمتقدم مطلقاً)'}
              </span>
              <Badge tone="neutral">{detail.notes?.length || 0}</Badge>
            </h4>
            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea
                rows={2}
                data-testid="admin-app-note-input"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className={textareaClassName}
                placeholder={isEn ? 'Write internal feedback...' : 'أضف ملاحظة تقييم داخلية...'}
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                data-testid="admin-app-add-note-btn"
                disabled={savingNote || !newNote.trim()}
              >
                <MessageSquarePlus className="h-4 w-4" />
                {savingNote ? (isEn ? 'Adding...' : 'جاري الحفظ...') : isEn ? 'Add Internal Note' : 'إضافة ملاحظة داخلية'}
              </Button>
            </form>
            {Array.isArray(detail.notes) && detail.notes.length > 0 && (
              <ul className="space-y-2 pt-2">
                {detail.notes.map((n: any) => (
                  <li
                    key={n.id}
                    className="rounded-lg border border-bosla-line bg-bosla-deep/35 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-bosla-muted">
                      <span className="font-bold text-bosla-ink">{n.authorName}</span>
                      <span>{formatDateTime(n.createdAt)}</span>
                    </div>
                    <p className="text-bosla-ink whitespace-pre-line">{n.noteText}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Audit Status History */}
          {Array.isArray(detail.statusLogs) && detail.statusLogs.length > 0 && (
            <div className="rounded-xl border border-bosla-line p-4 space-y-2">
              <h4 className="font-bold text-bosla-ink text-xs flex items-center gap-1.5">
                <History className="h-4 w-4 text-bosla-tealText" />
                {isEn ? 'Status Audit Trail' : 'سجل تغيّرات الحالة'}
              </h4>
              <ul className="space-y-1.5 text-xs">
                {detail.statusLogs.map((log: any) => {
                  const toM =
                    APPLICATION_STATUS_META[log.toStatus as JobApplicationStatusValue] ||
                    APPLICATION_STATUS_META.NEW;
                  const fromM = log.fromStatus
                    ? APPLICATION_STATUS_META[log.fromStatus as JobApplicationStatusValue]
                    : null;
                  return (
                    <li
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line/60 pb-1.5 last:border-none"
                    >
                      <span className="text-bosla-ink">
                        <strong>{log.actorName}</strong>:{' '}
                        {fromM ? `${isEn ? fromM.labelEn : fromM.labelAr} → ` : ''}
                        <strong>{isEn ? toM.labelEn : toM.labelAr}</strong>
                      </span>
                      <span className="text-bosla-muted">{formatDateTime(log.createdAt)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Retention / Manual Purge */}
          <AlertBanner tone="warning" title={isEn ? 'Data Retention & Manual Removal' : 'الاحتفاظ بالبيانات والحذف اليدوي'}>
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <p className="text-xs">
                {isEn
                  ? 'Deleting an application permanently removes both the database record and its private CV file.'
                  : 'حذف الطلب يمسح سجله وملف السيرة الذاتية من المخزن الخاص نهائياً دون مساس بسجلات الوظيفة.'}
              </p>
              {!confirmPurge ? (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  data-testid="admin-app-delete-btn"
                  onClick={() => setConfirmPurge(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isEn ? 'Delete Application & CV' : 'حذف الطلب وملفاته'}
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmPurge(false)}
                  >
                    {isEn ? 'Cancel' : 'إلغاء'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    data-testid="admin-app-confirm-delete-btn"
                    onClick={handlePurgeApplication}
                    disabled={purging}
                  >
                    {purging ? (isEn ? 'Deleting...' : 'جاري الحذف...') : isEn ? 'Confirm Purge' : 'تأكيد الحذف النهائي'}
                  </Button>
                </div>
              )}
            </div>
          </AlertBanner>
        </div>
      )}
    </NativeModal>
  );
}
