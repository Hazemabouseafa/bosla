'use client';

import React, { useEffect, useState } from 'react';
import { Bookmark, Trash2 } from 'lucide-react';
import { Button, inputClassName } from '@/components/ui/primitives';

type Entry = { id: string; at: number; text: string };

function timestamp(at: number) {
  return Math.floor(at / 60) + ':' + String(at % 60).padStart(2, '0');
}

export function LessonNotebook({ owner, lesson, isEn, position, seek }: {
  owner: string;
  lesson: string;
  isEn: boolean;
  position: () => number;
  seek: (at: number) => void;
}) {
  const key = `bosla.notes.v1:${owner}:${lesson}`;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [anchor, setAnchor] = useState<number>();
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState(false);
  const now = () => Math.max(0, Math.floor(position() || 0));

  useEffect(() => {
    try {
      const rows: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (!Array.isArray(rows) || !rows.every(row => row && typeof row.id === 'string' &&
        Number.isInteger(row.at) && row.at >= 0 && typeof row.text === 'string')) {
        setFailure(true);
        return;
      }
      setEntries(rows);
      setReady(true);
    } catch { setFailure(true); }
  }, [key]);

  const persist = (rows: Entry[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(rows));
      setEntries(rows);
      setFailure(false);
      return true;
    } catch {
      setFailure(true);
      return false;
    }
  };

  function add(text: string, at: number) {
    if (!text && entries.some(row => row.at === at && !row.text)) return;
    const entry = { id: crypto.randomUUID?.() ?? String(Date.now()), text, at };
    if (persist([...entries, entry].sort((a, b) => a.at - b.at)) && text) {
      setDraft('');
      setAnchor(undefined);
    }
  }

  return (
    <section className="space-y-3 text-sm text-bosla-ink">
      <p className="text-bosla-muted">{isEn ? 'Saved in this browser only. Notes use the time you start typing.' : 'الحفظ في هذا المتصفح فقط. توقيت الملاحظة بيتحدد مع أول حرف تكتبه.'}</p>
      <textarea value={draft} maxLength={1500} rows={3} disabled={!ready}
        className={inputClassName + ' min-h-24 resize-y'}
        aria-label={isEn ? 'New note' : 'ملاحظة جديدة'}
        placeholder={isEn ? 'Write a note about this moment…' : 'اكتب ملاحظة عن اللحظة دي…'}
        onChange={event => {
          const value = event.target.value;
          setDraft(value);
          if (!value) setAnchor(undefined);
          else if (anchor === undefined) setAnchor(now());
        }} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="primary" disabled={!ready || !draft.trim()}
          onClick={() => add(draft.trim(), anchor ?? now())}>
          {isEn ? 'Save note' : 'احفظ الملاحظة'} {anchor !== undefined && <bdi dir="ltr">{timestamp(anchor)}</bdi>}
        </Button>
        <Button type="button" variant="outline" disabled={!ready} onClick={() => add('', now())}>
          <Bookmark size={16} />{isEn ? 'Bookmark now' : 'احفظ اللحظة الحالية'}
        </Button>
      </div>
      {failure && <p role="alert">{isEn ? 'Cannot access browser storage.' : 'تعذر الوصول لمساحة التخزين في المتصفح.'}</p>}
      <ul aria-live="polite" className="divide-y divide-bosla-line">
        {entries.map(row => (
          <li key={row.id} className="flex items-start gap-3 py-2">
            <button type="button" className="min-h-11 font-bold tabular-nums text-bosla-tealText underline" dir="ltr"
              onClick={() => seek(row.at)}>{timestamp(row.at)}</button>
            <p dir="auto" className="min-w-0 flex-1 whitespace-pre-wrap break-words py-3">{row.text || (isEn ? 'Bookmark' : 'علامة مرجعية')}</p>
            <button type="button" className="grid h-11 w-11 place-items-center text-bosla-muted hover:text-bosla-ink"
              aria-label={(isEn ? 'Remove ' : 'حذف ') + timestamp(row.at)}
              onClick={() => {
                if (window.confirm(isEn ? 'Delete this entry?' : 'تحب تحذف العنصر ده؟')) persist(entries.filter(item => item.id !== row.id));
              }}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
