import Link from 'next/link';
import { attendancePdfUrl } from '@/lib/certificate-download';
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
            asChild
            size="sm"
            variant={lang === (isEn ? 'en' : 'ar') ? 'primary' : 'outline'}
          >
            <a href={attendancePdfUrl(code, lang)} hrefLang={lang} download>
              {isEn ? 'Download ' + label : 'تحميل ' + label} PDF
            </a>
          </Button>
        );
      })}
    </div>
  );
}
