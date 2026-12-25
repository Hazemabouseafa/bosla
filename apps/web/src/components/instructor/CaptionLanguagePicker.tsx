'use client';

import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/i18n/I18nProvider';
import { inputClassName } from '@/components/ui/primitives';

const common = 'ar en fr es de it tr pt ru zh ja ko hi ur fa id sw ar-eg en-us en-gb pt-br zh-hans zh-hant'.split(' ');
const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
const names = (locale: string) => new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' });
const ar = names('ar');
const en = names('en');

function validTag(code: string) {
  if (code.length > 16 || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(code)) return false;
  try { return Intl.getCanonicalLocales(code).length === 1; }
  catch { return false; }
}

function buildIndex({ captionLanguages, captionAliases }: typeof import('@bosla/shared/dist/caption-languages')) {
  const options = Object.keys(captionLanguages).map(code => ({
    code, search: normalize(captionLanguages[code] + ' ' + (captionAliases[code] ?? '')),
  }));
  return { languages: captionLanguages, options, shortCodes: options.filter(o => o.code.length === 2).map(o => o.code) };
}

type Index = ReturnType<typeof buildIndex>;
let index: Promise<Index> | undefined;
function loadIndex() {
  return index ??= import('@bosla/shared/dist/caption-languages').then(buildIndex);
}

export function CaptionLanguagePicker({ value, onChange, disabled, saved = [] }: {
  value: string;
  onChange: (code: string, label: string) => void;
  disabled?: boolean;
  saved?: string[];
}) {
  const { isEn } = useI18n();
  const [query, setQuery] = useState('');
  const [data, setLanguages] = useState<Index>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadIndex().then(setLanguages, () => { index = undefined; setFailed(true); });
  }, []);
  const languages = data?.languages;
  const term = normalize(query);
  const tag = query.trim().toLowerCase().replaceAll('_', '-');
  const matches = useMemo(() => {
    if (!term) return [];
    const exact = validTag(tag) && (tag.includes('-') || languages?.[tag] || en.of(tag)) ? [tag] : [];
    const results = (data?.options ?? []).filter(o => o.code.startsWith(term) || o.search.includes(term));
    return Array.from(new Set([...exact, ...results.map(o => o.code)])).slice(0, 8);
  }, [term, tag, languages, data]);
  const display = (code: string) => (isEn ? en : ar).of(code) ?? en.of(code) ?? languages?.[code] ?? code;
  const choose = (code: string) => { onChange(code, display(code)); setQuery(''); };
  const visible = new Set([value, ...saved.filter(validTag), ...common, ...(data?.shortCodes ?? [])]);
  const hint = isEn ? 'Search languages by name or code' : 'ابحث باسم اللغة أو رمزها';
  return <div className="w-full min-w-0 space-y-2">
    <select className={inputClassName + ' w-full min-w-0'} disabled={disabled}
      aria-label={isEn ? 'Language' : 'لغة الترجمة'} value={value} onChange={e => choose(e.target.value)}>
      {Array.from(visible, code => <option key={code} value={code}>
        {display(code)} ({code}){saved.includes(code) ? ' ✓' : ''}
      </option>)}
    </select>
    <input type="search" aria-label={hint} placeholder={hint} value={query} disabled={disabled}
      onChange={e => setQuery(e.target.value)} className={inputClassName + ' w-full'}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); if (matches.length === 1) choose(matches[0]); }
      }} />
    {term && <div className="max-h-48 overflow-y-auto text-sm">
      {matches.map(code => <button type="button" key={code} disabled={disabled}
        className="block w-full rounded-lg p-2 text-start hover:bg-bosla-surface focus-visible:underline"
        onClick={() => choose(code)}>{display(code)} <bdi>({code})</bdi></button>)}
      {!matches.length && <p role="status">{!languages && !failed ? '…' : isEn ? 'No matches' : 'لا توجد نتائج'}</p>}
    </div>}
    {failed && <p role="alert">{isEn ? 'Reload to search all languages.' : 'أعد تحميل الصفحة للبحث في كل اللغات.'}</p>}
  </div>;
}
