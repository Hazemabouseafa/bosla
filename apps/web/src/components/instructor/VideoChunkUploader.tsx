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
import { apiFetch, API_BASE_URL, ensureCsrfToken } from '@/lib/api';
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

const CHUNK_SIZE_BYTES = 1024 * 1024; // 1 MB chunks for reliable resumable progress

export interface UploadedVideoReadyMeta {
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
  titleAr: string;
  stage:
    | 'PENDING'
    | 'UPLOADING'
    | 'UPLOADED_PROCESSING'
    | 'READY'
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
  onQueueBusy,
  allowMultiple = true,
  compact = false,
}: {
  onCompleted?: (videoAssetId?: string, meta?: UploadedVideoReadyMeta) => void;
  onUploaded?: () => void;
  onQueueBusy?: (busy: boolean) => void;
  destination?: { id: string; name: string };
  onBatchItemReady?: (meta: UploadedVideoReadyMeta) => void;
  allowMultiple?: boolean;
  compact?: boolean;
}) {
  const { pushToast } = useAuth();
  const { isEn, formatNumber } = useI18n();
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isRunningQueue, setIsRunningQueue] = useState(false);
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const notifiedReadyIdsRef = useRef<Set<string>>(new Set());

  const hasActiveUploads = queue.some((item) => item.stage === 'UPLOADING');

  const waitingForLessons = Boolean(destination) && queue.some((item) =>
    item.stage === 'UPLOADED_PROCESSING' || item.stage === 'PENDING',
  );
  useEffect(() => {
    onQueueBusy?.(hasActiveUploads || waitingForLessons);
  }, [hasActiveUploads, waitingForLessons, onQueueBusy]);

  // Protect against accidental page navigation while chunks are actively uploading
  useEffect(() => {
    if (!hasActiveUploads && !waitingForLessons) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = isEn
        ? 'A video upload is currently in progress. Leaving this page will stop the remaining chunks from uploading.'
        : 'يوجد رفع فيديو جارٍ حالياً. مغادرة الصفحة ستؤدي إلى إيقاف استكمال رفع الأجزاء المتبقية.';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasActiveUploads, waitingForLessons, isEn]);

  // Poll post-upload HLS processing status until READY or FAILED
  useEffect(() => {
    const processingItems = queue.filter(
      (item) => item.stage === 'UPLOADED_PROCESSING' && item.videoAssetId,
    );
    if (processingItems.length === 0) return;

    const timer = window.setInterval(async () => {
      for (const item of processingItems) {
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

          if (cancelledIdsRef.current.has(item.localId)) continue;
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
                sectionId: item.sectionId,
                videoAssetId: item.videoAssetId,
                titleAr: item.titleAr,
                filename: item.file.name,
                durationSeconds: diag.durationSeconds || 0,
                status: 'READY',
              };
              onBatchItemReady?.(meta);
              onCompleted?.(item.videoAssetId, meta);
              onUploaded?.();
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
          // Keep polling quietly
        }
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [queue, onBatchItemReady, onCompleted, isEn]);

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((file) =>
      /^(video\/(mp4|webm|quicktime))$/i.test(file.type) || /\.(mp4|webm|mov)$/i.test(file.name),
    );
    if (files.length !== fileList.length) {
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

  const uploadSingleItem = async (item: UploadQueueItem) => {
    cancelledIdsRef.current.delete(item.localId);
    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, stage: 'UPLOADING', uploadPercent: 1, errorMessage: undefined }
          : q,
      ),
    );

    try {
      const totalChunks = Math.max(1, Math.ceil(item.file.size / CHUNK_SIZE_BYTES));
      const cleanTitle =
        item.titleAr.trim() ||
        stripExtension(item.file.name) ||
        (isEn ? 'Video Lesson' : 'درس فيديو');
      const initRes = await apiFetch<{
        sessionId: string;
        totalChunks?: number;
        videoAsset?: { id: string };
      }>('/instructor/videos/uploads/initiate', {
        method: 'POST',
        body: JSON.stringify({
          titleAr: cleanTitle,
          filename: item.file.name,
          mimeType: item.file.type || 'video/mp4',
          totalBytes: item.file.size,
          chunkSizeBytes: CHUNK_SIZE_BYTES,
        }),
      });

      const sessionId = initRes.sessionId ?? (initRes as any).session?.id;

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId ? { ...q, sessionId } : q,
        ),
      );

      const csrf = await ensureCsrfToken();

      for (let idx = 0; idx < totalChunks; idx += 1) {
        if (cancelledIdsRef.current.has(item.localId)) {
          return;
        }

        const start = idx * CHUNK_SIZE_BYTES;
        const end = Math.min(start + CHUNK_SIZE_BYTES, item.file.size);
        const slice = item.file.slice(start, end);

        const chunkRes = await fetch(
          `${API_BASE_URL}/instructor/videos/uploads/${sessionId}/chunk?chunkIndex=${idx}`,
          {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Chunk-Index': String(idx),
              ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
            },
            body: slice,
          },
        );

        if (!chunkRes.ok) {
          throw new Error(
            isEn
              ? `Failed to upload chunk ${idx + 1} (${chunkRes.status})`
              : `تعذر رفع الجزء رقم ${idx + 1} من الملف (${chunkRes.status})`,
          );
        }

        const pct = Math.min(98, Math.round(((idx + 1) / totalChunks) * 95));
        setQueue((prev) =>
          prev.map((q) => (q.localId === item.localId ? { ...q, uploadPercent: pct } : q)),
        );
      }

      if (cancelledIdsRef.current.has(item.localId)) {
        return;
      }

      const completeRes = await apiFetch<{
        id?: string;
        videoAssetId?: string;
        status: string;
        durationSeconds?: number;
      }>(`/instructor/videos/uploads/${sessionId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ titleAr: cleanTitle }),
      });

      if (cancelledIdsRef.current.has(item.localId)) return;
      const resolvedAssetId = completeRes.id ?? completeRes.videoAssetId;
      if (!resolvedAssetId) throw new Error(isEn ? 'Missing video ID after upload' : 'لم يصل معرّف الفيديو بعد الرفع');

      // Strictly distinguish "اكتمل الرفع" (UPLOADED_PROCESSING) from "جاهز للتشغيل" (READY)
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                videoAssetId: resolvedAssetId,
                uploadPercent: 100,
                durationSeconds: completeRes.durationSeconds,
                stage:
                  completeRes.status === 'READY' ? 'READY' : 'UPLOADED_PROCESSING',
              }
            : q,
        ),
      );

      if (
        completeRes.status === 'READY' &&
        resolvedAssetId &&
        !notifiedReadyIdsRef.current.has(item.localId)
      ) {
        notifiedReadyIdsRef.current.add(item.localId);
        const meta: UploadedVideoReadyMeta = {
          sectionId: item.sectionId,
          videoAssetId: resolvedAssetId,
          titleAr: cleanTitle,
          filename: item.file.name,
          durationSeconds: completeRes.durationSeconds || 0,
          status: 'READY',
        };
        onBatchItemReady?.(meta);
        onCompleted?.(resolvedAssetId, meta);
        onUploaded?.();
      }

      pushToast(
        isEn
          ? `Upload complete for "${item.titleAr}". Preparing qualities and extracting duration automatically.`
          : `اكتمل رفع "${item.titleAr}" وجارٍ تجهيز الجودات واستخراج المدة تلقائياً`,
        'info',
      );
    } catch (err: any) {
      if (cancelledIdsRef.current.has(item.localId)) return;
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                stage: 'FAILED',
                errorMessage:
                  err?.message ||
                  (isEn
                    ? 'An error occurred while uploading the video file.'
                    : 'حدث خطأ أثناء رفع ملف الفيديو.'),
              }
            : q,
        ),
      );
      pushToast(err?.message || (isEn ? 'Video upload failed' : 'فشل رفع الفيديو'), 'error');
    }
  };

  const handleStartUploadQueue = async () => {
    const pending = queue.filter((q) => q.stage === 'PENDING' || q.stage === 'FAILED');
    if (pending.length === 0 || isRunningQueue) return;
    setIsRunningQueue(true);
    try {
      for (const item of pending) {
        if (cancelledIdsRef.current.has(item.localId)) continue;
        await uploadSingleItem(item);
      }
    } finally {
      setIsRunningQueue(false);
    }
  };

  const handleCancelItem = async (item: UploadQueueItem) => {
    cancelledIdsRef.current.add(item.localId);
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
    (q) => q.stage === 'PENDING' || q.stage === 'FAILED',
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
              ? 'Upload New Video (Chunked Resumable Upload)'
              : 'رفع فيديو جديد مجزأ (Chunked Resumable Upload)'}
          </h3>
        </div>
        {queue.length > 0 && (
          <Badge tone="info">
            {formatNumber(queue.filter((q) => q.stage === 'READY').length)} /{' '}
            {formatNumber(queue.length)} {isEn ? 'ready for playback' : 'جاهز للتشغيل'}
          </Badge>
        )}
      </div>

      {hasActiveUploads && (
        <div className="mb-3" data-testid="active-upload-warning">
          <AlertBanner
            tone="warning"
            title={
              isEn ? 'Notice: Uploading video files now' : 'تنبيه: جاري رفع ملفات الفيديو الآن'
            }
          >
            {isEn
              ? 'Please do not close this page or refresh your browser until the upload finishes and status transitions to "Upload Complete".'
              : 'يرجى عدم إغلاق هذه الصفحة أو تحديث المتصفح حتى يكتمل شريط الرفع وتنتقل الحالة إلى «اكتمل الرفع».'}
          </AlertBanner>
        </div>
      )}

      <div className="space-y-4">
        <div className="rounded-xl border border-dashed border-bosla-controlBorder p-4"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (!isRunningQueue) handleFilesSelected(event.dataTransfer.files);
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
            disabled={isRunningQueue}
            onChange={(e) => { handleFilesSelected(e.target.files); e.target.value = ''; }}
            className="block w-full text-xs text-bosla-ink file:me-3 file:rounded-xl file:border-0 file:bg-[#5E22DC] file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#4C16BF]"
          />
        </Field>
        </div>

        {queue.length > 0 && (
          <div className="space-y-3" data-testid="video-upload-queue">
            {queue.map((item, idx) => (
              <div
                key={item.localId}
                data-testid={`video-queue-item-${idx}`}
                className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 space-y-2.5"
              >
                {item.sectionName && <p className="text-xs text-bosla-muted">{item.sectionName}</p>}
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
                        {formatFileSize(item.file.size, isEn, formatNumber)}
                        {item.durationSeconds && item.durationSeconds > 0 ? (
                          <>
                            {' '}• {isEn ? 'Extracted duration:' : 'المدة المستخرجة:'}{' '}
                            {formatNumber(item.durationSeconds)} {isEn ? 'sec' : 'ثانية'}
                          </>
                        ) : null}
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
                          {isEn ? 'Processing failed' : 'تعذر التجهيز'}
                        </Badge>
                      </span>
                    )}
                    {item.stage === 'CANCELLED' && (
                      <Badge tone="neutral">{isEn ? 'Cancelled' : 'تم الإلغاء'}</Badge>
                    )}
                  </div>
                </div>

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
                  <p className="text-xs font-semibold text-rose-400">{item.errorMessage}</p>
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

                  {(item.stage === 'FAILED' || item.stage === 'CANCELLED') && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      data-testid={`retry-upload-btn-${idx}`}
                      disabled={isRunningQueue}
                      onClick={() => void uploadSingleItem(item)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {isEn ? 'Retry upload' : 'إعادة محاولة الرفع'}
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

          {queue.length > 0 && !isRunningQueue && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setQueue([])}
            >
              {isEn ? 'Clear queue' : 'مسح القائمة'}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
