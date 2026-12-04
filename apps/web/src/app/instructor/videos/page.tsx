'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Lock,
  RefreshCw,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { buildInstructorAccordionNavItems } from '@/components/instructor/InstructorNavMap';
import { VideoChunkUploader } from '@/components/instructor/VideoChunkUploader';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  inputClassName,
  textareaClassName,
} from '@/components/ui/primitives';

export default function InstructorVideosPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, pushToast } = useAuth();
  const { locale, isEn, isRtl, t, pick, formatNumber, formatDuration, formatApiError } =
    useI18n();
  useI18nScopes(['dashboard']);

  const [videos, setVideos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Caption management modal state (strictly WebVTT subtitles — zero searchable transcripts)
  const [captionVideo, setCaptionVideo] = useState<any | null>(null);
  const [captionTracks, setCaptionTracks] = useState<any[]>([]);
  const [captionsLoading, setCaptionsLoading] = useState(false);
  const [langCode, setLangCode] = useState('ar');
  const [labelAr, setLabelAr] = useState('العربية');
  const [isDefaultTrack, setIsDefaultTrack] = useState(true);
  const [vttContent, setVttContent] = useState(
    'WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nمرحباً بكم في محاضرة أكاديمية بوصلة\n',
  );
  const [savingCaption, setSavingCaption] = useState(false);

  const loadVideos = async () => {
    setLoading(true);
    try {
      const list = await apiFetch<any[]>('/instructor/videos');
      setVideos(list);
    } finally {
      setLoading(false);
    }
  };

  const loadCaptionsForVideo = async (videoId: string) => {
    setCaptionsLoading(true);
    try {
      const list = await apiFetch<any[]>(
        `/instructor/videos/${encodeURIComponent(videoId)}/captions`,
      );
      setCaptionTracks(Array.isArray(list) ? list : []);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to load subtitle tracks' : 'تعذر تحميل مسارات الترجمة'),
        'error',
      );
    } finally {
      setCaptionsLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?next=/instructor/videos');
      return;
    }
    const roles = new Set([user.role, ...(user.roles || [])]);
    if (!roles.has('INSTRUCTOR') && !roles.has('ADMIN') && !roles.has('SUPER_ADMIN')) {
      router.replace('/student');
      return;
    }
    void loadVideos();
  }, [authLoading, user, router]);

  const handleToggleDownloadable = async (v: any) => {
    try {
      const nextVal = !v.isDownloadable;
      await apiFetch(`/instructor/videos/${encodeURIComponent(v.id)}/download-policy`, {
        method: 'PATCH',
        body: JSON.stringify({ isDownloadable: nextVal }),
      });
      pushToast(
        nextVal
          ? isEn
            ? 'Video downloads enabled for enrolled learners'
            : 'تم السماح بتنزيل ملف الفيديو للمتدربين المسجلين'
          : isEn
            ? 'Video downloads disabled — encrypted streaming only'
            : 'تم قفل تنزيل ملف الفيديو والاكتفاء بالبث المشفّر',
        'info',
      );
      await loadVideos();
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to update download policy' : 'تعذر تحديث صلاحية التحميل'),
        'error',
      );
    }
  };

  const handleOpenCaptionsModal = (v: any) => {
    setCaptionVideo(v);
    void loadCaptionsForVideo(v.id);
  };

  const handleSaveManualVtt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captionVideo) return;
    setSavingCaption(true);
    try {
      await apiFetch(`/instructor/videos/${encodeURIComponent(captionVideo.id)}/captions`, {
        method: 'POST',
        body: JSON.stringify({
          language: langCode.trim(),
          labelAr: labelAr.trim(),
          vttContent,
          isDefault: isDefaultTrack,
          isPublished: true,
        }),
      });
      pushToast(
        isEn
          ? 'WebVTT subtitle track saved and published'
          : 'تم حفظ ونشر مسار الترجمة WebVTT بنجاح',
        'success',
      );
      await loadCaptionsForVideo(captionVideo.id);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Check WebVTT format syntax' : 'تحقق من صيغة ملف WebVTT'),
        'error',
      );
    } finally {
      setSavingCaption(false);
    }
  };

  const handleTriggerAutoCaption = async () => {
    if (!captionVideo) return;
    setSavingCaption(true);
    try {
      const created = await apiFetch<any>(
        `/instructor/videos/${encodeURIComponent(captionVideo.id)}/captions/auto-generate`,
        {
          method: 'POST',
          body: JSON.stringify({
            language: langCode.trim() || 'ar',
            labelAr: labelAr.trim() || (isEn ? 'Arabic (Auto)' : 'العربية (تلقائي)'),
          }),
        },
      );
      if (created?.status === 'BLOCKED') {
        pushToast(
          isEn
            ? 'Auto-generation is paused because local Whisper engine is unavailable — you can upload a .vtt file manually'
            : 'التوليد التلقائي متوقف لعدم تفعيل محرك Whisper المحلي — يمكنك رفع ملف WebVTT يدوياً',
          'info',
        );
      } else {
        pushToast(
          isEn
            ? 'Auto-caption job queued for local processing'
            : 'تم إدراج مهمة توليد الترجمة التلقائية في طابور المعالجة المحلي',
          'success',
        );
      }
      await loadCaptionsForVideo(captionVideo.id);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to trigger auto-captioning' : 'تعذر بدء التوليد التلقائي'),
        'error',
      );
    } finally {
      setSavingCaption(false);
    }
  };

  const handleDeleteCaption = async (lang: string) => {
    if (!captionVideo) return;
    try {
      await apiFetch(
        `/instructor/videos/${encodeURIComponent(captionVideo.id)}/captions/${encodeURIComponent(lang)}`,
        { method: 'DELETE' },
      );
      pushToast(isEn ? 'Subtitle track deleted' : 'تم حذف مسار الترجمة', 'info');
      await loadCaptionsForVideo(captionVideo.id);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to delete subtitle track' : 'تعذر حذف الترجمة'),
        'error',
      );
    }
  };

  const handleVttFileSelect = async (file: File) => {
    const text = await file.text();
    setVttContent(text);
  };

  const navItems = buildInstructorAccordionNavItems({
    activeSection: 'videos',
    locale,
  });

  return (
    <DashboardShell
      variant="default"
      portalBadge={t('instructor.portalBadge')}
      breadcrumbLabel={`${t('instructor.portalBadge')} / ${t('instructor.videosTab')}`}
      portalTitle={isEn ? 'Video Library, HLS Upload & Subtitles' : 'مكتبة الفيديوهات والرفع والترجمات'}
      portalSubtitle={
        isEn
          ? 'Upload videos, prepare adaptive HLS bitrates, manage WebVTT subtitles, and configure download access'
          : 'رفع الفيديوهات وتجهيزها للبث التكيفي متعدد الجودات وإدارة الترجمات المصاحبة وصلاحيات التنزيل'
      }
      navItems={navItems}
      headerActions={
        <div className="flex flex-wrap gap-2">
          <Link href="/instructor">
            <Button variant="outline" size="sm">
              {isRtl ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
              {isEn ? 'Back to Instructor Portal' : 'العودة إلى بوابة المدرب'}
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => void loadVideos()}>
            <RefreshCw className="h-4 w-4" />
            {isEn ? 'Refresh Processing Status' : 'تحديث حالة المعالجة'}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <VideoChunkUploader onUploaded={() => void loadVideos()} />

        <Card className="p-6 space-y-4">
          <h2 className="text-lg font-extrabold text-bosla-ink">
            {isEn
              ? `Uploaded Videos (${formatNumber(videos.length)})`
              : `الفيديوهات المرفوعة (${formatNumber(videos.length)})`}
          </h2>
          {loading ? (
            <p className="text-xs text-bosla-muted">{isEn ? 'Loading...' : 'جاري التحميل...'}</p>
          ) : videos.length === 0 ? (
            <p className="text-xs text-bosla-muted">
              {isEn ? 'No videos uploaded yet.' : 'لم ترفع أي فيديو بعد.'}
            </p>
          ) : (
            <div className="space-y-3">
              {videos.map((v) => (
                <div
                  key={v.id}
                  data-testid="instructor-video-asset-row"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bosla-line p-4"
                >
                  <div>
                    <p className="text-sm font-extrabold text-bosla-ink">
                      <bdi>{pick(v, 'title').text || v.titleAr}</bdi>
                    </p>
                    <p className="text-xs text-bosla-muted mt-0.5 tabular-nums">
                      {isEn ? 'File: ' : 'الملف: '}
                      <bdi>{v.originalFilename}</bdi> • {isEn ? 'Duration: ' : 'المدة: '}
                      {formatDuration(v.durationSeconds || 0)} • {isEn ? 'Qualities: ' : 'الجودات: '}
                      {Array.isArray(v.qualities) && v.qualities.length > 0
                        ? v.qualities.map((q: any) => q.name || q.label).join(' / ')
                        : isEn
                          ? 'Analyzing'
                          : 'قيد التحليل'}
                    </p>
                    <p dir="ltr" className="font-mono text-[11px] text-bosla-muted mt-0.5">
                      ID: {v.id}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleToggleDownloadable(v)}
                    >
                      {v.isDownloadable ? (
                        <>
                          <Download className="h-3.5 w-3.5 text-[var(--bosla-status-success)]" />
                          {isEn ? 'Downloads Allowed' : 'التحميل مسموح'}
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                          {isEn ? 'Protected from Download' : 'محمي من التحميل'}
                        </>
                      )}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenCaptionsModal(v)}
                    >
                      <Subtitles className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                      {isEn ? 'Subtitles (WebVTT)' : 'الترجمات (WebVTT)'}
                    </Button>

                    <Badge
                      tone={
                        v.status === 'READY'
                          ? 'success'
                          : v.status === 'FAILED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {v.status === 'READY'
                        ? isEn
                          ? 'Ready for Playback'
                          : 'جاهز للعرض'
                        : v.status === 'FAILED'
                          ? isEn
                            ? 'Processing Failed'
                            : 'فشل التجهيز'
                          : isEn
                            ? `Processing ${formatNumber(v.processingProgress ?? 0)}%`
                            : `قيد التجهيز ${formatNumber(v.processingProgress ?? 0)}%`}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <NativeModal
          open={Boolean(captionVideo)}
          onClose={() => setCaptionVideo(null)}
          title={
            isEn
              ? `Subtitles Management (WebVTT) — ${captionVideo?.titleAr || ''}`
              : `إدارة الترجمة المصاحبة (WebVTT) — ${captionVideo?.titleAr || ''}`
          }
        >
          <div className="space-y-4">
            <AlertBanner tone="info">
              {isEn
                ? 'WebVTT files are rendered strictly as synchronized subtitles in the signed player and are not indexed as searchable transcripts.'
                : 'تُعرض ملفات WebVTT داخل مشغّل الفيديو كترجمة متزامنة فقط (Subtitles) مع حماية الروابط بتوقيع مؤقت، ولا يتم فهرستها كنصوص قابلة للبحث العام.'}
            </AlertBanner>

            <div className="space-y-2">
              <p className="text-xs font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Registered Tracks (${formatNumber(captionTracks.length)})`
                  : `المسارات المسجّلة (${formatNumber(captionTracks.length)})`}
              </p>
              {captionsLoading ? (
                <p className="text-xs text-bosla-muted">{isEn ? 'Loading...' : 'جاري التحميل...'}</p>
              ) : captionTracks.length === 0 ? (
                <p className="text-xs text-bosla-muted">
                  {isEn
                    ? 'No subtitle tracks have been added for this video yet.'
                    : 'لا توجد ملفات ترجمة مضافة لهذا الفيديو بعد.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {captionTracks.map((tr) => (
                    <div
                      key={tr.id}
                      className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-bosla-ink">
                            <bdi>{tr.labelAr}</bdi>
                          </span>
                          <code dir="ltr" className="text-[var(--bosla-accent)]">
                            ({tr.language})
                          </code>
                          {tr.isDefault && <Badge tone="purple">{isEn ? 'Default' : 'افتراضي'}</Badge>}
                          <Badge
                            tone={
                              tr.status === 'READY'
                                ? 'success'
                                : tr.status === 'BLOCKED'
                                  ? 'warning'
                                  : tr.status === 'FAILED'
                                    ? 'danger'
                                    : 'info'
                            }
                          >
                            {tr.status === 'READY'
                              ? isEn
                                ? `Ready (${formatNumber(tr.cueCount)} cues)`
                                : `جاهز (${formatNumber(tr.cueCount)} مقطع)`
                              : tr.status === 'BLOCKED'
                                ? isEn
                                  ? 'Paused (requires local engine)'
                                  : 'متوقف (يتطلب محرك محلي)'
                                : tr.status === 'FAILED'
                                  ? isEn
                                    ? 'Generation Failed'
                                    : 'فشل التوليد'
                                  : isEn
                                    ? 'Processing'
                                    : 'قيد المعالجة'}
                          </Badge>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCaption(tr.language)}
                          className="inline-flex items-center gap-1 text-[var(--bosla-status-danger)] hover:underline font-bold"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isEn ? 'Delete' : 'حذف'}
                        </button>
                      </div>
                      {tr.errorMessageAr && (
                        <p className="text-[11px] text-[var(--bosla-status-warning)] leading-relaxed">
                          <bdi>{tr.errorMessageAr}</bdi>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleSaveManualVtt} className="space-y-3 border-t border-bosla-line pt-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={isEn ? 'Language Code (e.g. ar or en)' : 'رمز اللغة (مثل ar أو en)'} required>
                  <input
                    dir="ltr"
                    className={inputClassName}
                    value={langCode}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLangCode(val);
                      if (val === 'en') setLabelAr('English');
                      if (val === 'ar') setLabelAr('العربية');
                    }}
                    required
                  />
                </Field>
                <Field label={isEn ? 'Display Label for Learners' : 'اسم اللغة الظاهر للمتدرب'} required>
                  <input
                    className={inputClassName}
                    value={labelAr}
                    onChange={(e) => setLabelAr(e.target.value)}
                    required
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 text-bosla-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefaultTrack}
                    onChange={(e) => setIsDefaultTrack(e.target.checked)}
                  />
                  <span>
                    {isEn
                      ? 'Set as default subtitle language when lesson starts'
                      : 'تعيين كلغة ترجمة افتراضية عند بدء الدرس'}
                  </span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-bosla-line bg-[var(--bosla-surface-raised)] px-3 py-1.5 font-bold text-[var(--bosla-accent)] hover:border-[var(--bosla-accent)]">
                  <Upload className="h-3.5 w-3.5" />
                  {isEn ? 'Import .vtt file' : 'استيراد ملف .vtt من جهازك'}
                  <input
                    type="file"
                    accept=".vtt,text/vtt"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleVttFileSelect(f);
                    }}
                  />
                </label>
              </div>

              <Field label={isEn ? 'Standard WebVTT Content' : 'محتوى ملف WebVTT القياسي'} required>
                <textarea
                  dir="ltr"
                  rows={6}
                  className={`${textareaClassName} font-mono text-xs`}
                  value={vttContent}
                  onChange={(e) => setVttContent(e.target.value)}
                  required
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingCaption}
                  onClick={() => void handleTriggerAutoCaption()}
                >
                  <Sparkles className="h-4 w-4 text-[var(--bosla-accent)]" />
                  {isEn ? 'Local Auto-Generate (Whisper CLI)' : 'توليد تلقائي محلي (Whisper CLI)'}
                </Button>

                <Button type="submit" variant="primary" disabled={savingCaption}>
                  {savingCaption
                    ? isEn
                      ? 'Saving...'
                      : 'جاري الحفظ...'
                    : isEn
                      ? 'Save & Publish WebVTT'
                      : 'حفظ ونشر ملف WebVTT'}
                </Button>
              </div>
            </form>
          </div>
        </NativeModal>
      </div>
    </DashboardShell>
  );
}
