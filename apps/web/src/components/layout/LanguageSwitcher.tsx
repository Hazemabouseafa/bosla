'use client';

import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';

export function LanguageSwitcher({
  variant = 'pill',
  className = '',
}: {
  variant?: 'pill' | 'ghost' | 'compact';
  className?: string;
}) {
  const { locale, isEn, setLocale, t } = useI18n();
  const [switching, setSwitching] = useState(false);

  const nextLocale = isEn ? 'ar' : 'en';
  const label = isEn ? t('lang.switchToAr') : t('lang.switchToEn');
  const ariaLabel = isEn ? t('lang.ariaSwitchToAr') : t('lang.ariaSwitchToEn');

  const handleToggle = async () => {
    if (switching) return;
    setSwitching(true);
    try {
      await setLocale(nextLocale);
    } finally {
      setSwitching(false);
    }
  };

  const baseStyles =
    variant === 'ghost'
      ? 'inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-current/85 hover:bg-white/10 hover:text-current transition-colors cursor-pointer'
      : variant === 'compact'
        ? 'bosla-lang-switcher inline-flex h-9 items-center gap-1.5 rounded-lg border border-bosla-border bg-bosla-surface px-2.5 text-xs font-semibold text-bosla-ink hover:border-bosla-accent/60 transition-colors cursor-pointer'
        : 'bosla-lang-switcher inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#8CA2FF]/28 bg-[#0F1A4A]/90 px-3 py-1.5 text-xs font-semibold text-[#EEF0FF] hover:border-[#8CA2FF] hover:text-white transition-colors cursor-pointer';

  return (
    <button
      type="button"
      data-testid="language-switcher"
      data-current-locale={locale}
      aria-label={ariaLabel}
      title={ariaLabel}
      disabled={switching}
      onClick={handleToggle}
      className={`${baseStyles} ${switching ? 'opacity-70' : ''} ${className}`}
    >
      <Globe className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
