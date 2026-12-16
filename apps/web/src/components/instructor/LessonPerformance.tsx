'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api';

type Row = {
  lessonId: string;
  titleAr: string;
  uniqueViewers: number;
  completionRatePercent: number;
  lastPosition?: { minute: number; sessions: number } | null;
};

export function LessonPerformance({ course, isEn }: { course: string; isEn: boolean }) {
  const [rows, setRows] = useState<Row[]>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await apiFetch<{ lessonAnalytics: Row[] }>(`/instructor/courses/${course}/analytics`);
      setRows(result.lessonAnalytics);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };

  return (
    <details className="border-t border-bosla-line text-sm" onToggle={event => {
      if (event.currentTarget.open && !rows) void load();
    }}>
      <summary className="cursor-pointer py-3 font-bold text-bosla-tealText">{isEn ? 'Lesson performance' : 'أداء الدروس'}</summary>
      {busy && <p role="status">{isEn ? 'Loading…' : 'جاري التحميل…'}</p>}
      {failed && <button className="min-h-11 underline" type="button" onClick={() => void load()}>{isEn ? 'Retry' : 'إعادة المحاولة'}</button>}
      {rows?.length === 0 && <p>{isEn ? 'No lessons to report yet' : 'لا توجد دروس لعرض نتائجها'}</p>}
      {rows?.map(row => (
        <div key={row.lessonId} className="space-y-1 border-t border-bosla-line py-3">
          <strong>{row.titleAr}</strong>
          <p className="text-bosla-muted">{isEn ? 'Viewers' : 'المشاهدون'} {row.uniqueViewers} · {isEn ? 'Completed' : 'الإكمال'} {row.completionRatePercent}%</p>
          <progress aria-label={row.titleAr} className="h-2 w-full accent-bosla-primary" max={100} value={row.completionRatePercent}/>
          {row.lastPosition && <p className="text-bosla-muted">
            {isEn ? 'Most common last recorded position in unfinished sessions' : 'أكثر توقيت توقفت عنده جلسات غير مكتملة'} · {row.lastPosition.minute}:00 ({row.lastPosition.sessions})
          </p>}
        </div>
      ))}
    </details>
  );
}
