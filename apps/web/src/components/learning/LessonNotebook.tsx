'use client';

import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Bookmark, Trash2 } from 'lucide-react';
import { Button, inputClassName } from '@/components/ui/primitives';

type Entry = { id: string; at: number; text: string };

type Change = Entry & { removed?: boolean };

function validEntry(row: Change) {
  return row && typeof row.id === 'string' && Number.isInteger(row.at) &&
    row.at >= 0 && typeof row.text === 'string';
}

function timestamp(at: number) {
  return Math.floor(at / 60) + ':' + String(at % 60).padStart(2, '0');
}

export function LessonNotebook({ owner, lesson, isEn, position, seek, onMarkers }: {
  owner: string;
  lesson: string;
  isEn: boolean;
  onMarkers?: (items: Entry[]) => void;
  position: () => number;
  seek: (at: number) => void;
}) {
  const key = `bosla.notes.v1:${owner}:${lesson}`;
  const [entries, setEntries] = useState<Entry[]>([]);
  useEffect(() => { onMarkers?.(entries); }, [entries,onMarkers]);
  const [draft, setDraft] = useState('');
  const [anchor, setAnchor] = useState<number>();
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState(false);
  const now = () => Math.max(0, Math.floor(position() || 0));

  const [status, setStatus] = useState<'syncing' | 'saved' | 'offline'>('syncing');
  const [revision, setRevision] = useState(0);
  const pending = useRef<Change[]>([]);

  useEffect(() => {
    try {
      const rows: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      const queued = localStorage.getItem(key + ':pending');
      const changes: unknown = queued === null ? rows : JSON.parse(queued);
      if (!Array.isArray(rows) || !rows.every(validEntry) || !Array.isArray(changes) || !changes.every(validEntry)) {
        setFailure(true);
        return;
      }
      setEntries(rows);
      pending.current = changes;
      setReady(true);
    } catch { setFailure(true); }
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const retry = () => setRevision(n => n + 1);
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    const sync = async () => {
      setStatus('syncing');
      const changes = pending.current.slice(0, 50);
      try {
        const rows = await apiFetch<Entry[]>('/learning/lessons/' + encodeURIComponent(lesson) + '/notes/sync', {
          method: 'POST', body: JSON.stringify({ changes }),
        });
        if (!active) return;
        if (!Array.isArray(rows) || !rows.every(validEntry)) throw new Error('Invalid notes');
        const remaining = pending.current.filter(change => !changes.includes(change));
        if (!remaining.length) {
          localStorage.setItem(key, JSON.stringify(rows));
          setEntries(rows);
        }
        localStorage.setItem(key + ':pending', JSON.stringify(remaining));
        pending.current = remaining;
        if (remaining.length) retry();
        else setStatus('saved');
      } catch {
        if (active) setStatus('offline');
      }
    };
    const timer = window.setTimeout(() => void sync(), 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
    };
  }, [ready, key, lesson, revision]);

  const persist = (rows: Entry[]) => {
    const added = rows.filter(row => !entries.some(old => old.id === row.id));
    const removed = entries.filter(old => !rows.some(row => row.id === old.id))
      .map(old => ({ ...old, text: '', removed: true }));
    const changes = [...pending.current, ...added, ...removed];
    try {
      localStorage.setItem(key + ':pending', JSON.stringify(changes));
      pending.current = changes;
      localStorage.setItem(key, JSON.stringify(rows));
      setEntries(rows);
      setFailure(false);
      setStatus('syncing');
      setRevision(n => n + 1);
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
      <p className="text-bosla-muted" role="status">
        {status === 'saved' ? (isEn ? 'Synced to your account' : 'تمت المزامنة مع حسابك') :
          status === 'syncing' ? (isEn ? 'Syncing…' : 'جاري المزامنة…') :
          (isEn ? 'Saved on this device. Sync pending.' : 'محفوظة على جهازك وفي انتظار المزامنة.')}
        {status === 'offline' && <button type="button" onClick={() => setRevision(n => n + 1)} className="ms-2 min-h-11 underline">{isEn ? 'Retry' : 'إعادة المحاولة'}</button>}
      </p>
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
