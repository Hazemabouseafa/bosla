'use client';
import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

export function UploadSuccess({ name }: { name?: string }) {
  const { isEn } = useI18n();
  return <span role="status" className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
    <CheckCircle2 className="size-4 shrink-0" aria-hidden />
    <span className="break-all">{isEn ? 'Uploaded' : 'تم الرفع'}{name && <> • <bdi>{name}</bdi></>}</span>
  </span>;
}

export function FilePreview({ file }: { file: File }) {
  const { isEn } = useI18n();
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  if (!url) return null;
  const label = isEn ? 'File preview' : 'معاينة الملف';
  return <div className="min-w-0 space-y-2 sm:col-span-full">
    <p className="break-all text-xs text-bosla-muted">{label} • <bdi>{file.name}</bdi></p>
    {file.type.startsWith('video/') || /\.(mov|webm|mp4)$/i.test(file.name)
      ? <video aria-label={label} controls playsInline muted preload="metadata" src={url} className="max-h-72 w-full rounded-xl bg-black" />
      : /^image\/(png|jpeg|webp|gif)$/.test(file.type)
      ? <img className="max-h-72 w-full rounded-xl object-contain" src={url} alt={file.name} />
      : file.type === 'application/pdf' ? <object aria-label={label} className="h-72 w-full rounded-xl" type="application/pdf" data={url}>
          <a href={url} download={file.name}>{isEn ? 'Save PDF' : 'حفظ ملف PDF'}</a>
        </object>
      : <p className="text-xs">{Math.ceil(file.size / 1024)} KB • {isEn ? 'Preview unavailable for this format' : 'المعاينة غير متاحة للصيغة دي'}</p>}
  </div>;
}

export function AttachmentPreview({ id, titleAr }: { id: string; titleAr: string }) {
  const { isEn } = useI18n();
  const [file, setFile] = useState<File>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  async function toggle() {
    if (file) { setFile(undefined); return; }
    try {
      setLoading(true);
      setFailed(false);
      const response = await apiFetch<Response>('/learning/attachments/' + encodeURIComponent(id) + '/download', { rawResponse: true });
      const blob = await response.blob();
      setFile(new File([blob], titleAr, { type: blob.type.split(';')[0] }));
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }
  return <div className="space-y-2 rounded-lg border border-bosla-line p-3">
    <button type="button" disabled={loading} aria-expanded={Boolean(file)}
      className="min-h-10 w-full break-words text-start text-sm font-semibold text-bosla-tealText"
      onClick={() => void toggle()}>
      {loading ? (isEn ? 'Loading…' : 'جارٍ التحميل…') : file ? (isEn ? 'Close' : 'إغلاق') : (isEn ? 'Preview attachment' : 'معاينة المرفق')}
      {' • '}<bdi>{titleAr}</bdi>
    </button>
    {failed && <p role="alert">{isEn ? 'Unable to load attachment.' : 'تعذر تحميل المرفق.'}</p>}
    {file && <FilePreview file={file} />}
  </div>;
}
