'use client';

import { useState } from 'react';
import Link from 'next/link';
import { downloadAttendancePdf } from '@/lib/certificate-download';
import { Button } from '@/components/ui/primitives';

type Options = Partial<Record<'ar' | 'en', 'ready' | 'name' | 'course'>>;

export function AttendanceDownloads({
  code,
  options,
  isEn,
  owner = false,
}: {
  code: string;
  options?: Options;
  isEn: boolean;
  owner?: boolean;
}) {
  const [pending, setPending] = useState<'ar' | 'en' | null>(null);
  const [error, setError] = useState('');
  async function download(lang: 'ar' | 'en') {
    if (pending) return;
    setPending(lang);
    setError('');
    try {
      const result = await downloadAttendancePdf(code, lang);
      if (result === 'saved') return;
      const messages = {
        missing: isEn ? 'Certificate not found.' : 'الشهادة غير موجودة.',
        revoked: isEn ? 'This certificate was revoked.' : 'تم إلغاء هذه الشهادة.',
        incomplete: isEn ? 'The name or course title is missing in this language.' : 'اسم المتدرب أو عنوان الدورة غير متوفر باللغة المختارة.',
        limited: isEn ? 'Try again in a minute.' : 'حاول التحميل مرة أخرى بعد دقيقة.',
        failed: isEn ? 'Could not prepare the PDF. Please retry.' : 'تعذّر تجهيز الشهادة بصيغة PDF. حاول مرة أخرى.',
      };
      setError(messages[result]);
    } catch {
      setError(isEn ? 'Download interrupted. Please retry.' : 'تعذّر تحميل الشهادة. تحقق من اتصالك وحاول مرة أخرى.');
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {(['ar', 'en'] as const).map((lang) => {
        const status = options?.[lang];
        const label = lang === 'ar' ? (isEn ? 'Arabic' : 'عربي') : isEn ? 'English' : 'إنجليزي';
        if (status === 'name' && owner)
          return (
            <Link
              key={lang}
              className="py-2 text-sm underline underline-offset-4"
              href="/student/settings#certificate-names"
            >
              {isEn ? 'Add your ' + label + ' name' : 'أضف اسمك بال' + label}
            </Link>
          );
        if (status && status !== 'ready')
          return (
            <span key={lang} className="text-xs text-bosla-muted">
              {owner && status === 'course'
                ? isEn
                  ? label + ' title pending'
                  : 'في انتظار عنوان الكورس بال' + label
                : isEn
                  ? label + ' version unavailable'
                  : 'نسخة ' + label + ' غير متاحة'}
            </span>
          );
        return (
          <Button
            key={lang}
            type="button"
            disabled={pending !== null}
            aria-busy={pending === lang}
            onClick={() => void download(lang)}
            size="sm"
            variant={lang === (isEn ? 'en' : 'ar') ? 'primary' : 'outline'}
          >
            {pending === lang
              ? (isEn ? 'Preparing PDF…' : 'جارٍ تجهيز الشهادة…')
              : (isEn ? 'Download ' + label : 'تحميل ' + label) + ' PDF'}
          </Button>
        );
      })}
      {error && <p role="alert" className="basis-full text-sm text-bosla-danger">{error}</p>}
    </div>
  );
}
