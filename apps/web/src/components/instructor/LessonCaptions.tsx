'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { parseSrt } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { Button, inputClassName } from '@/components/ui/primitives';
import { UploadSuccess } from './UploadFeedback';

const Player = dynamic(() => import('../player/BoslaHlsPlayer').then(m => m.BoslaHlsPlayer));
type Track = { language: string; count: number; preview: string[] };
type Result = { videoAssetId: string; tracks: Track[] };
type Selection = { name: string; srt: string; cues: ReturnType<typeof parseSrt>['cues'] };

export function LessonCaptions({ lessonId, videoAssetId, onBusy }: {
  lessonId: string; videoAssetId: string; onBusy: (busy: boolean) => void;
}) {
  const { isEn } = useI18n();
  const url = '/instructor/lessons/' + encodeURIComponent(lessonId) + '/captions';
  const [tracks, setTracks] = useState<Track[]>([]);
  const [language, setLanguage] = useState('ar');
  const [selection, setSelection] = useState<Selection>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [success, setSuccess] = useState('');
  const [show, setShow] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const existing = tracks.find(t => t.language === language);
  useEffect(() => {
    const abort = new AbortController();
    apiFetch<Result>(url, { signal: abort.signal }).then(result => {
      if (!abort.signal.aborted && result.videoAssetId === videoAssetId) {
        setTracks(result.tracks); setReviewed(true);
      }
    }).catch(() => { if (!abort.signal.aborted) setError(isEn ? 'Unable to read captions.' : 'تعذر تحميل الترجمة الحالية.'); });
    return () => abort.abort();
  }, [url, videoAssetId, isEn]);
  async function read(file?: File) {
    setSuccess(''); setError(''); setSelection(undefined);
    if (!file) return;
    setBusy(true);
    try {
      if (!/\.srt$/i.test(file.name) || file.size > 1_000_000) throw Error();
      const srt = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      setSelection({ name: file.name, srt, cues: parseSrt(srt).cues });
    } catch (e) {
      const line = e instanceof Error && e.message.startsWith('SRT_CUE_') ? e.message.slice(8) : '';
      setError(line ? (isEn ? 'Invalid caption cue ' : 'راجع نص وتوقيت المقطع رقم ') + line
        : isEn ? 'Choose a valid UTF-8 SRT up to 1 MB.' : 'اختر ملف SRT سليم بترميز UTF-8 بحد أقصى ١ ميجابايت.');
    } finally { setBusy(false); }
  }
  async function upload() {
    if (!selection || busy || !reviewed) return;
    if (existing && !window.confirm(isEn ? 'Replace the current subtitle track?' : 'استبدال الترجمة الحالية لهذه اللغة؟')) return;
    setBusy(true); onBusy(true); setError('');
    try {
      const result = await apiFetch<Result>(url, { method: 'POST',
        body: JSON.stringify({ videoAssetId, language, srt: selection.srt }) });
      setTracks(result.tracks); setSuccess(selection.name); setSelection(undefined);
      if (input.current) input.current.value = '';
    } catch (e) {
      setError(e instanceof Error ? e.message : isEn ? 'Upload failed.' : 'تعذر رفع الترجمة.');
    } finally { setBusy(false); onBusy(false); }
  }
  return <div className="min-w-0 space-y-3 rounded-xl border border-bosla-line p-3">
    <Button type="button" variant="outline" onClick={() => setShow(!show)}>
      {show ? (isEn ? 'Close preview' : 'إغلاق المعاينة') : (isEn ? 'Preview lesson video' : 'معاينة فيديو الدرس')}
    </Button>
    {show && <Player key={success} lessonId={lessonId} videoAssetId={videoAssetId} catalogPreview startPlaying />}
    <div className="flex flex-wrap items-center gap-3">
      <strong>{isEn ? 'Subtitles' : 'ترجمة الدرس'} (SRT)</strong>
      <select className={inputClassName + ' max-w-40'} disabled={busy} aria-label={isEn ? 'Language' : 'لغة الترجمة'} value={language}
        onChange={e => { setLanguage(e.target.value); setSuccess(''); }}>
        <option value="ar">العربية</option><option value="en">English</option>
      </select>
    </div>
    <input type="file" ref={input} aria-label={isEn ? 'Subtitle file' : 'ملف الترجمة'} accept=".srt" disabled={busy}
      className="block w-full min-w-0 text-sm" onChange={e => void read(e.target.files?.[0])} />
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {success && <UploadSuccess name={success} />}
    {(selection || existing) && <div className="space-y-2 rounded-lg bg-bosla-surface p-3">
      <p className="text-xs text-bosla-muted">{selection ? (isEn ? 'Preview' : 'معاينة قبل الرفع') : (isEn ? 'Saved captions' : 'الترجمة المحفوظة')} • {selection?.cues.length ?? existing?.count} {isEn ? 'cues' : 'مقطع'}</p>
      <div className="max-h-44 overflow-auto text-sm">
        {(selection?.cues.slice(0, 3).map(c => c.start + ' → ' + c.end + '\n' + c.text) ?? existing?.preview)?.map((text,i) =>
          <p className="mb-2 whitespace-pre-wrap break-words" dir="auto" key={i}>{text}</p>)}
      </div>
    </div>}
    {selection && <Button type="button" disabled={busy || !reviewed} onClick={() => void upload()}>
      {busy ? (isEn ? 'Uploading…' : 'جارٍ الرفع…') : existing ? (isEn ? 'Replace subtitles' : 'استبدال الترجمة') : (isEn ? 'Upload subtitles' : 'رفع الترجمة')}
    </Button>}
  </div>;
}
