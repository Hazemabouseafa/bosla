'use client';

import React from 'react';
import { useI18n } from '@/i18n/I18nProvider';

type TextTag = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'strong' | 'small';

export function LiveI18nText({
  k,
  vars,
  fallback,
  as = 'span',
  className,
  overrideText,
}: {
  k: string;
  vars?: Record<string, string | number | null | undefined>;
  fallback?: string;
  as?: TextTag;
  className?: string;
  overrideText?: string | null;
}) {
  const { t } = useI18n();
  const translated = t(k, vars, fallback);
  const Tag = as;
  return (
    <Tag data-bosla-i18n-key={k} className={className}>
      {overrideText && overrideText.trim() ? overrideText : translated}
    </Tag>
  );
}
