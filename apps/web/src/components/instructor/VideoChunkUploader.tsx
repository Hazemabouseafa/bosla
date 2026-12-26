'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileVideo,
  Loader2,
  RefreshCw,
  UploadCloud,
  Wrench,
  XCircle,
} from 'lucide-react';
import { forgetUpload, observeUploads, startUploads, uploadIssueText } from '@/lib/video-uploads';
import { FilePreview, UploadSuccess } from './UploadFeedback';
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
} from '@/components/ui/primitives';


export interface UploadedVideoReadyMeta {
  uploadJobId?: string;
  sectionId?: string;
  videoAssetId: string;
  titleAr: string;
  filename: string;
  durationSeconds: number;
  status: string;
}

interface UploadQueueItem {
  sectionId?: string;
  sectionName?: string;
  localId: string;
  file: File;
  fileSize?: number;
  temporary?: boolean;
  titleAr: string;
  stage:
    | 'PENDING'
    | 'UPLOADING'
    | 'UPLOADED_PROCESSING'
    | 'READY'
    | 'LINK_FAILED'
    | 'FAILED'
    | 'CANCELLED';
  uploadPercent: number;
  sessionId?: string;
  videoAssetId?: string;
  durationSeconds?: number;
  availableQualities?: string[];
  errorMessage?: string;
}

function formatFileSize(
  bytes: number,
  isEn: boolean,
  formatNum: (v: number | string | null | undefined) => string,
): string {
  if (bytes < 1024) return `${formatNum(bytes)} ${isEn ? 'B' : 'بايت'}`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} ${isEn ? 'KB' : 'ك.ب'}`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} ${isEn ? 'MB' : 'ميجابايت'}`;
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
}

export function VideoChunkUploader({
  onCompleted,
  onUploaded,
  onBatchItemReady,
  destination,
  destinations = [],
  scope = 'library',
  onQueueBusy,
  allowMultiple = true,
  compact = false,
}: {
  onCompleted?: (videoAssetId?: string, meta?: UploadedVideoReadyMeta, localFile?: File) => void;
  onUploaded?: () => void;
  onQueueBusy?: (busy: boolean) => void;
  scope?: string;
  destination?: { id: string; name: string };
  destinations?: Array<{ id: string; name: string }>;
  onBatchItemReady?: (meta: UploadedVideoReadyMeta) => void;
  allowMultiple?: boolean;
  compact?: boolean;
}) {
  const { user, pushToast } = useAuth();
  const { isEn, formatNumber } = useI18n();
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [saving, setIsRunningQueue] = useState(false);
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const notifiedReadyIdsRef = useRef<Set<string>>(new Set());

  const hasActiveUploads = queue.some((item) => item.stage === 'UPLOADING');

  const isRunningQueue = saving || hasActiveUploads;
  const waitingForLessons = queue.some((item) =>
    item.stage === 'UPLOADED_PROCESSING' || (Boolean(destination) && (item.stage === 'PENDING' || item.stage === 'LINK_FAILED')),
  );
  useEffect(() => {
    onQueueBusy?.(hasActiveUploads || waitingForLessons);
  }, [hasActiveUploads, waitingForLessons, onQueueBusy]);

  const temporary = queue.some(q => q.stage === 'UPLOADING' && q.temporary);
  useEffect(() => {
    if (!user) return;
    return observeUploads(user.id, scope, ({ job, percent, failed, issue, retrySeconds }) => {
      if (cancelledIdsRef.current.has(job.localId)) return;
      const item: UploadQueueItem = {
        ...job, uploadPercent: percent,
        stage: failed ? 'FAILED' : job.videoAssetId ? 'UPLOADED_PROCESSING' : 'UPLOADING',
        errorMessage: failed ? uploadIssueText(issue, isEn) : retrySeconds
          ? (isEn ? 'Retrying automatically in ' + retrySeconds + 's.' : 'هنستكمل تلقائيًا بعد ' + retrySeconds + ' ثانية.')
          : undefined,
      };
      setQueue(prev => prev.some(q => q.localId === job.localId)
        ? prev.map(q => q.localId === job.localId ? { ...item, file: q.file.size ? q.file : item.file } : q) : [...prev, item]);
    });
  }, [user?.id, scope, isEn]);
  useEffect(() => {
    if (!temporary && (!saving || hasActiveUploads)) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [temporary, saving, hasActiveUploads]);

  const statusFailures = useRef(new Map<string, number>());
  // Poll post-upload HLS processing status until READY or FAILED
  useEffect(() => {
    const processingItems = queue.filter(
      (item) => item.stage === 'UPLOADED_PROCESSING' && item.videoAssetId,
    );
    if (processingItems.length === 0) return;

    let disposed = false;
    let polling = false;
    const timer = window.setInterval(async () => {
      if (polling) return;
      polling = true;
      for (const item of processingItems) {
        if (disposed) return;
        if (!item.videoAssetId) continue;
        try {
          const diag = await apiFetch<{
            videoAssetId: string;
            status: string;
            playbackReady?: boolean;
            readyForPlayback?: boolean;
            durationSeconds: number;
            availableQualities: string[];
            failureReason: string | null;
          }>(`/instructor/videos/${item.videoAssetId}/diagnostics`);

          if (disposed || cancelledIdsRef.current.has(item.localId)) continue;
          statusFailures.current.delete(item.localId);
          const isReady =
            diag.status === 'READY' &&
            (diag.playbackReady !== false && diag.readyForPlayback !== false);

          if (isReady) {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? {
                      ...q,
                      stage: 'READY',
                      durationSeconds: diag.durationSeconds,
                      availableQualities: diag.availableQualities,
                    }
                  : q,
              ),
            );

            if (!notifiedReadyIdsRef.current.has(item.localId)) {
              notifiedReadyIdsRef.current.add(item.localId);
              const meta: UploadedVideoReadyMeta = {
                uploadJobId: item.localId,
                sectionId: item.sectionId,
                videoAssetId: item.videoAssetId,
                titleAr: item.titleAr,
                filename: item.file.name,
                durationSeconds: diag.durationSeconds || 0,
                status: 'READY',
              };
              try {
                await onBatchItemReady?.(meta);
                await onCompleted?.(item.videoAssetId, meta, item.file.size ? item.file : undefined);
                onUploaded?.();
                forgetUpload(item.localId);
              } catch {
                notifiedReadyIdsRef.current.delete(item.localId);
                setQueue(prev => prev.map(q => q.localId === item.localId
                  ? { ...q, stage: 'LINK_FAILED', errorMessage: isEn ? 'Could not link video. Retry without uploading again.' : 'تعذّر ربط الفيديو بالدرس. أعد المحاولة بدون رفعه مرة تانية.' } : q));
              }
            }
          } else if (diag.status === 'FAILED') {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === item.localId
                  ? {
                      ...q,
                      stage: 'FAILED',
                      errorMessage:
                        diag.failureReason ||
                        (isEn
                          ? 'Failed to convert video to adaptive HLS streaming. You can click Re-transcode to retry.'
                          : 'تعذر تحويل الفيديو إلى بث تكيفي HLS. يمكنك الضغط على إعادة تجهيز الفيديو.'),
                    }
                  : q,
              ),
            );
          }
        } catch {
          if (disposed || cancelledIdsRef.current.has(item.localId)) continue;
          const attempts = (statusFailures.current.get(item.localId) ?? 0) + 1;
          statusFailures.current.set(item.localId, attempts);
          if (attempts >= 4) setQueue(prev => prev.map(q => q.localId === item.localId
            ? { ...q, stage: 'LINK_FAILED', errorMessage: isEn
              ? 'Upload received. Retry checking its status without uploading again.'
              : 'تم رفع الملف. تعذّر جلب حالة التجهيز، أعد التحقق بدون رفعه مرة أخرى.' } : q));
        }
      }
      polling = false;
    }, 2000);

    return () => { disposed = true; window.clearInterval(timer); };
  }, [queue, onBatchItemReady, onCompleted, isEn]);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const supported = Array.from(fileList).filter((file) =>
      /^(video\/(mp4|webm|quicktime))$/i.test(file.type) || /\.(mp4|webm|mov)$/i.test(file.name),
    );
    const seen = new Set(queue.filter(q => !['READY','CANCELLED'].includes(q.stage))
      .map(q => JSON.stringify([q.file.name, q.fileSize ?? q.file.size, q.sectionId])));
    const files = supported.filter(file => {
      const key = JSON.stringify([file.name, file.size, destination?.id]);
      if (!file.size || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (files.length !== supported.length) {
      pushToast(isEn ? 'Skipped empty or repeated files in this section.' : 'تجاهلنا الملفات الفارغة أو المكررة في نفس القسم.', 'info');
    }
    if (supported.length !== fileList.length) {
      pushToast(isEn ? 'Choose MP4, MOV or WebM files.' : 'اختر ملفات فيديو MP4 أو MOV أو WebM.', 'error');
    }
    if (!files.length) return;
    const additions: UploadQueueItem[] = files.map((file, idx) => ({
      sectionId: destination?.id,
      sectionName: destination?.name,
      localId: `vq_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      titleAr:
        stripExtension(file.name) ||
        (isEn
          ? `Video Lesson ${queue.length + idx + 1}`
          : `درس فيديو ${queue.length + idx + 1}`),
      stage: 'PENDING',
      uploadPercent: 0,
    }));

    setQueue((prev) => (allowMultiple ? [...prev, ...additions] : additions.slice(0, 1)));
  };

  const run = async (items: UploadQueueItem[]) => {
    if (!user || !items.length || isRunningQueue) return;
    setIsRunningQueue(true);
    try {
      await startUploads(items.map((item, index) => {
        cancelledIdsRef.current.delete(item.localId);
        return {
          ...item, owner: user.id, scope, fileSize: item.file.size, started: Date.now() + index,
          sessionId: item.stage === 'CANCELLED' ? undefined : item.sessionId,
          titleAr: item.titleAr.trim() || stripExtension(item.file.name) || (isEn ? 'Video' : 'فيديو'),
        };
      }));
    } finally { setIsRunningQueue(false); }
  };

  const handleStartUploadQueue = () => run(queue.filter(q => !q.videoAssetId && (q.stage === 'PENDING' || q.stage === 'FAILED')));

  const handleCancelItem = async (item: UploadQueueItem) => {
    cancelledIdsRef.current.add(item.localId);
    forgetUpload(item.localId);
    if (item.stage === 'PENDING' || item.stage === 'UPLOADED_PROCESSING') {
      setQueue((prev) => prev.filter((entry) => entry.localId !== item.localId));
      return;
    }
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? {
              ...q,
              stage: 'CANCELLED',
              errorMessage: isEn ? 'Upload cancelled by user.' : 'تم إلغاء الرفع بواسطة المستخدم.',
            }
          : q,
      ),
    );
    if (item.sessionId) {
      try {
        await apiFetch(`/instructor/videos/uploads/${item.sessionId}/cancel`, {
          method: 'POST',
        });
      } catch {
        // Non-fatal cleanup
      }
    }
  };

  const handleRetranscodeItem = async (item: UploadQueueItem) => {
    if (!item.videoAssetId) return;
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, stage: 'UPLOADED_PROCESSING', errorMessage: undefined }
          : q,
      ),
    );
    try {
      await apiFetch(`/instructor/videos/${item.videoAssetId}/retranscode`, {
        method: 'POST',
      });
      pushToast(
        isEn
          ? 'Started re-transcoding video into multiple HLS qualities'
          : 'تم بدء إعادة تجهيز الفيديو بجودات HLS متعددة',
        'info',
      );
    } catch (err: any) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                stage: 'FAILED',
                errorMessage:
                  err?.message ||
                  (isEn ? 'Failed to re-transcode video.' : 'تعذر إعادة تجهيز الفيديو.'),
              }
            : q,
        ),
      );
    }
  };

  const pendingOrFailedCount = queue.filter(
    (q) => !q.videoAssetId && (q.stage === 'PENDING' || q.stage === 'FAILED'),
  ).length;

  return (
    <Card className={compact ? 'p-4' : 'p-5'}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <UploadCloud className="h-5 w-5 text-indigo-400" />
          <h3 className="text-base font-extrabold text-slate-100">
            {allowMultiple
              ? isEn
                ? 'Upload videos'
                : 'رفع الفيديوهات'
              : isEn
              ? 'Upload a video'
              : 'رفع فيديو جديد'}
          </h3>
        </div>
        {queue.length > 0 && (
          <Badge tone="info">
            {formatNumber(queue.filter((q) => q.stage === 'READY').length)} /{' '}
            {formatNumber(queue.length)} {isEn ? 'ready for playback' : 'جاهز للتشغيل'}
          </Badge>
        )}
      </div>

      {hasActiveUploads && <div data-testid="active-upload-warning" className="mb-3">
        <AlertBanner tone={temporary ? 'warning' : 'info'}>
          {temporary ? (isEn ? 'Keep this page open. Browser storage unavailable.' : 'تعذّر الحفظ المؤقت. سيب الصفحة مفتوحة لحد انتهاء الرفع.')
            : (isEn ? 'Uploads resume after refresh in this browser.' : 'لو حدّثت الصفحة، الرفع هيكمل تلقائيًا في نفس المتصفح.')}
        </AlertBanner>
      </div>}

      <div className="space-y-4">
        <div className="rounded-xl border border-dashed border-bosla-controlBorder p-4"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (!isRunningQueue && (allowMultiple || !waitingForLessons)) handleFilesSelected(event.dataTransfer.files);
          }}>
        <Field
          label={
            allowMultiple
              ? isEn
                ? 'Drop videos here or choose files (MP4 / WebM / MOV)'
                : 'اسحب الفيديوهات هنا أو اختر الملفات (MP4 / WebM / MOV)'
              : isEn
              ? 'Select video file (MP4 / WebM / MOV)'
              : 'اختر ملف الفيديو (MP4 / WebM / MOV)'
          }
          hint={
            isEn
              ? 'Edit the titles before uploading. Duration is detected automatically.'
              : 'تقدر تعدّل العناوين قبل الرفع. مدة كل فيديو هتتحدد تلقائيًا.'
          }
        >
          <input
            id={destination ? "curriculum-video-files" : "vid-file"}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            multiple={allowMultiple}
            data-testid="video-chunk-file-input"
            disabled={isRunningQueue || (!allowMultiple && waitingForLessons)}
            onChange={(e) => { handleFilesSelected(e.target.files); e.target.value = ''; }}
            className="block w-full text-xs text-bosla-ink file:me-3 file:rounded-xl file:border-0 file:bg-[#5E22DC] file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#4C16BF]"
          />
        </Field>
        </div>

        {queue.length > 0 && (
          <div className="space-y-3" data-testid="video-upload-queue">
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-bosla-ink">
              <span>{isEn ? 'Ready' : 'جاهز'} {formatNumber(queue.filter(q => q.stage === 'READY').length)} / {formatNumber(queue.length)}</span>
              <span className="text-xs text-bosla-muted" dir="ltr">{formatFileSize(queue.reduce((bytes, q) => bytes + (q.fileSize ?? q.file.size), 0), isEn, formatNumber)}</span>
              <progress aria-label={isEn ? 'Upload progress' : 'تقدم الرفع'} max={100}
                value={queue.reduce((sum, q) => sum + q.uploadPercent * (q.fileSize ?? q.file.size), 0) /
                  Math.max(1, queue.reduce((sum, q) => sum + (q.fileSize ?? q.file.size), 0))}
                className="h-2 w-full accent-[#19835C]" />
            </div>
            {queue.map((item, idx) => (
              <div
                key={item.localId}
                data-testid={`video-queue-item-${idx}`}
                className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 space-y-2.5"
              >
                {destinations.length > 0 && (item.stage === 'PENDING' || item.stage === 'LINK_FAILED') ? (
                  <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-bosla-muted">
                    {isEn ? 'Add lesson to' : 'إضافة الدرس إلى'}
                    <select className="min-h-10 min-w-0 max-w-full rounded-lg border border-bosla-line bg-bosla-surface px-2 text-bosla-ink"
                      value={item.sectionId ?? 'default'} onChange={event => {
                        const next = destinations.find(d => d.id === event.target.value);
                        if (next) setQueue(prev => prev.map(q => q.localId === item.localId
                          ? { ...q, sectionId: next.id, sectionName: next.name } : q));
                      }}>
                      {!destinations.some(d => d.id === item.sectionId) &&
                        <option value={item.sectionId ?? 'default'} disabled>{item.sectionName}</option>}
                      {destinations.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </label>
                ) : item.sectionName && <p className="text-xs text-bosla-muted">{item.sectionName}</p>}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <FileVideo className="h-4 w-4 text-indigo-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={item.titleAr}
                        disabled={item.stage !== 'PENDING' && item.stage !== 'FAILED'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQueue((prev) =>
                            prev.map((q) =>
                              q.localId === item.localId ? { ...q, titleAr: val } : q,
                            ),
                          );
                        }}
                        aria-label={
                          isEn ? `Video title ${idx + 1}` : `عنوان الفيديو ${idx + 1}`
                        }
                        className={`${inputClassName} h-8 py-1 text-xs font-bold`}
                      />
                      <p className="mt-1 text-[11px] text-slate-400 truncate tabular-nums">
                        {isEn ? 'File:' : 'الملف:'} <span dir="ltr">{item.file.name}</span> •{' '}
                        {isEn ? 'Size:' : 'الحجم:'}{' '}
                        {formatFileSize(item.fileSize ?? item.file.size, isEn, formatNumber)}

                      </p>
                    </div>
                  </div>

                  {/* Distinct Status Badges: Uploading vs Uploaded/Processing vs Ready for Playback */}
                  <div className="shrink-0">
                    {item.stage === 'PENDING' && (
                      <Badge tone="neutral">
                        {isEn ? 'Waiting to upload' : 'في انتظار الرفع'}
                      </Badge>
                    )}
                    {item.stage === 'UPLOADING' && (
                      <Badge tone="info">
                        {isEn ? 'Uploading' : 'جارٍ الرفع'} ({formatNumber(item.uploadPercent)}%)
                      </Badge>
                    )}
                    {item.stage === 'UPLOADED_PROCESSING' && (
                      <span data-testid="status-uploaded-processing">
                        <Badge tone="warning">
                          <Loader2 className="h-3 w-3 animate-spin inline me-1" />
                          {isEn
                            ? 'Uploaded — Processing for playback'
                            : 'اكتمل الرفع — جارٍ التجهيز للتشغيل'}
                        </Badge>
                      </span>
                    )}
                    {item.stage === 'READY' && (
                      <span data-testid="status-ready-for-playback">
                        <Badge tone="success">
                          <CheckCircle2 className="h-3 w-3 inline me-1" />
                          {isEn ? 'Ready for playback' : 'جاهز للتشغيل'}
                        </Badge>
                      </span>
                    )}
                    {item.stage === 'FAILED' && (
                      <span data-testid="status-upload-failed">
                        <Badge tone="danger">
                          <AlertTriangle className="h-3 w-3 inline me-1" />
                          {item.videoAssetId ? (isEn ? 'Processing failed' : 'تعذر التجهيز') : (isEn ? 'Upload paused' : 'توقف الرفع')}
                        </Badge>
                      </span>
                    )}
                    {item.stage === 'CANCELLED' && (
                      <Badge tone="neutral">{isEn ? 'Cancelled' : 'تم الإلغاء'}</Badge>
                    )}
                  </div>
                </div>

                {item.videoAssetId && <UploadSuccess />}
                {item.file.size > 0 && (allowMultiple
                  ? <details><summary className="cursor-pointer text-sm text-bosla-ink">{isEn ? 'Preview' : 'معاينة الفيديو'}</summary>
                      <FilePreview file={item.file} /></details>
                  : <FilePreview file={item.file} />)}
                {/* Progress Bar */}
                {(item.stage === 'UPLOADING' ||
                  item.stage === 'UPLOADED_PROCESSING' ||
                  item.stage === 'READY') && (
                  <div className="space-y-1">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-all duration-300 ${
                          item.stage === 'READY'
                            ? 'bg-emerald-500'
                            : item.stage === 'UPLOADED_PROCESSING'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-indigo-500'
                        }`}
                        style={{ width: `${item.uploadPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {item.stage === 'UPLOADING' &&
                          (isEn
                            ? 'Step 1 of 2: Uploading file chunks to server...'
                            : 'المرحلة 1 من 2: رفع أجزاء الملف إلى الخادم...')}
                        {item.stage === 'UPLOADED_PROCESSING' &&
                          (isEn
                            ? 'Step 2 of 2: Upload complete. Converting video to adaptive HLS and extracting duration...'
                            : 'المرحلة 2 من 2: اكتمل الرفع وجارٍ تحويل الفيديو إلى بث تكيفي HLS واستخراج المدة...')}
                        {item.stage === 'READY' &&
                          (isEn
                            ? `Processing complete — video is ready for playback (${(
                                item.availableQualities ?? ['360p', '720p']
                              ).join(' / ')})`
                            : `اكتمل التجهيز بنجاح وأصبح الفيديو جاهزاً للتشغيل (${(
                                item.availableQualities ?? ['360p', '720p']
                              ).join(' / ')})`)}
                      </span>
                      <span className="font-bold tabular-nums">
                        {formatNumber(item.uploadPercent)}%
                      </span>
                    </div>
                  </div>
                )}

                {item.errorMessage && (
                  <p className={item.stage === 'UPLOADING' ? 'text-xs text-bosla-muted' : 'text-xs font-semibold text-rose-700 dark:text-rose-300'}>{item.errorMessage}</p>
                )}

                {/* Per-Item Recovery Actions: Cancel / Retry / Re-transcode */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {(item.stage === 'UPLOADING' || item.stage === 'PENDING' || (destination && item.stage === 'UPLOADED_PROCESSING')) && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      data-testid={`cancel-upload-btn-${idx}`}
                      onClick={() => void handleCancelItem(item)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {item.stage === 'UPLOADED_PROCESSING'
                        ? (isEn ? 'Skip automatic lesson creation' : 'تخطّي إنشاء الدرس تلقائيًا')
                        : (isEn ? 'Cancel upload' : 'إلغاء الرفع')}
                    </Button>
                  )}

                  {(!item.videoAssetId && (item.stage === 'FAILED' || item.stage === 'CANCELLED')) && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      data-testid={`retry-upload-btn-${idx}`}
                      disabled={isRunningQueue}
                      onClick={() => void run([item])}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {isEn ? 'Retry upload' : 'إعادة محاولة الرفع'}
                    </Button>
                  )}

                  {item.stage === 'LINK_FAILED' && (
                    <Button type="button" size="sm" onClick={() => setQueue(prev => prev.map(q =>
                      q.localId === item.localId ? { ...q, stage: 'UPLOADED_PROCESSING', errorMessage: undefined } : q))}>
                      {isEn ? 'Retry linking' : 'إعادة ربط الفيديو'}
                    </Button>
                  )}
                  {item.videoAssetId &&
                    (item.stage === 'FAILED' || item.stage === 'READY') && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`retranscode-btn-${idx}`}
                        onClick={() => void handleRetranscodeItem(item)}
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        {isEn
                          ? 'Re-transcode stream'
                          : 'إعادة تجهيز البث (Re-transcode)'}
                      </Button>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="primary"
            data-testid="start-video-upload-btn"
            disabled={isRunningQueue || pendingOrFailedCount === 0}
            onClick={() => void handleStartUploadQueue()}
          >
            {isRunningQueue ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEn ? 'Uploading and processing videos...' : 'جاري رفع وتجهيز الفيديوهات...'}
              </>
            ) : (
              <>
                <UploadCloud className="h-4 w-4" />
                {pendingOrFailedCount > 1
                  ? isEn
                    ? `Start upload & processing (${formatNumber(pendingOrFailedCount)}) videos`
                    : `بدء رفع وتجهيز (${formatNumber(pendingOrFailedCount)}) فيديوهات`
                  : isEn
                  ? 'Start upload & processing'
                  : 'بدء رفع وتجهيز الفيديو'}
              </>
            )}
          </Button>

          {queue.length > 0 && !isRunningQueue && !queue.some(q => q.stage === "UPLOADED_PROCESSING") && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (queue.some(q => q.stage !== 'READY') && !window.confirm(isEn
                  ? 'Clear unfinished uploads and their saved progress?' : 'مسح الرفعات غير المكتملة وتقدمها المحفوظ؟')) return;
                queue.forEach(item => forgetUpload(item.localId));
                setQueue([]);
              }}
            >
              {isEn ? 'Clear queue' : 'مسح القائمة'}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
