'use client';

import Link from 'next/link';
import { useI18n } from '@/i18n/I18nProvider';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';

export default function PageError({ reset }: { reset: () => void }) {
  const { isEn } = useI18n();
  return (
    <main className="bosla-public-scope grid min-h-[85svh] place-items-center bg-bosla-void px-5 text-center text-bosla-ink">
      <div className="space-y-5">
        <BoslaBrandLogo alt="Bosla" className="mx-auto h-20 w-20 object-contain" />
        <h1 className="text-2xl font-bold">{isEn ? 'Unable to load this page' : 'تعذر تحميل الصفحة'}</h1>
        <div className="flex flex-wrap justify-center gap-4">
          <button type="button" onClick={reset} className="min-h-11 rounded-lg bg-bosla-primary px-5 text-bosla-ctaInk">{isEn ? 'Retry' : 'إعادة المحاولة'}</button>
          <Link href="/" className="py-3 font-bold text-bosla-tealText">{isEn ? 'Home' : 'الرئيسية'}</Link>
        </div>
      </div>
    </main>
  );
}
