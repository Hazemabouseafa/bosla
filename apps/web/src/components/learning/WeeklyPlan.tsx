'use client';

import React, { useEffect, useState } from 'react';
import { CalendarDays, Trophy } from 'lucide-react';

interface Session { id: string; startsAt: string; endsAt: string; titleAr: string }
interface Assignment { id: string; dueAt?: string | null; titleAr: string; submission?: unknown }
interface Attempt { quiz: { id: string; titleAr: string; passingScorePercent: number }; scorePercent: number; passed: boolean }
interface Schedule { sessions: Session[]; assignments: Assignment[] }

function calendarDate(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function downloadCalendar(schedule: Schedule) {
  const events = [
    ...schedule.sessions.map(item => ({ id: 'class-' + item.id, title: item.titleAr, start: item.startsAt, end: item.endsAt })),
    ...schedule.assignments.filter(item => item.dueAt && !item.submission)
      .map(item => ({ id: 'assignment-' + item.id, title: item.titleAr, start: item.dueAt!, end: '' })),
  ];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bosla//Learning//AR'];
  for (const event of events) {
    if (!Number.isFinite(Date.parse(event.start))) continue;
    const title = event.title.replace(/[\\,;]/g, char => '\\' + char).replace(/[\r\n]+/g, ' ');
    lines.push('BEGIN:VEVENT', 'UID:' + event.id + '@bosla', 'DTSTAMP:' + calendarDate(new Date().toISOString()),
      'DTSTART:' + calendarDate(event.start), 'SUMMARY:' + title);
    if (Date.parse(event.end) > Date.parse(event.start)) lines.push('DTEND:' + calendarDate(event.end));
    lines.push('BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:' + title, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bosla-calendar.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WeeklyPlan({ owner, isEn, completed, schedule, attempts }: {
  owner: string; isEn: boolean; completed: string[]; schedule?: Schedule; attempts: Attempt[];
}) {
  const key = 'bosla.weekly.' + owner;
  const [goal, setGoal] = useState(0);
  const [temporary, setTemporary] = useState(false);
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setToday(new Date());
    window.addEventListener('focus', refresh);
    try { setGoal(Number(localStorage.getItem(key)) || 0); } catch { setTemporary(true); }
    return () => window.removeEventListener('focus', refresh);
  }, [key]);
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  const week = completed.filter(date => Date.parse(date) >= +start && Date.parse(date) <= Date.now()).length;
  const latest = Array.from(new Map([...attempts].reverse().map(attempt => [attempt.quiz.id, attempt])).values()).reverse();
  const calendar = schedule && (schedule.sessions.length || schedule.assignments.some(item => item.dueAt && !item.submission));
  const completionDays=new Set(completed.map(date=>new Date(date).toDateString()));
  const day=new Date(today);
  if(!completionDays.has(day.toDateString()))day.setDate(day.getDate()-1);
  let streak=0;
  while(completionDays.has(day.toDateString())){
    streak++;
    day.setDate(day.getDate()-1);
  }
  const reached = goal > 0 && week >= goal;
  return (
    <section className="space-y-3 rounded-2xl border border-bosla-line bg-bosla-surface p-4 text-bosla-ink sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            {reached && <Trophy size={20} className="text-bosla-tealText motion-safe:animate-[pulse_1s_ease-out_2]" />}
            {reached ? (isEn ? 'Weekly goal reached' : 'حققت هدف الأسبوع') : (isEn ? 'Weekly goal' : 'هدف الأسبوع')}
          </h2>
          {streak>1 && <p className="mt-1 text-sm font-bold text-bosla-tealText">{isEn?'Consecutive days completing lessons':'أيام متتالية خلصت فيها دروس'} · {streak}</p>}
          <p className="mt-1 text-sm text-bosla-muted">{isEn ? 'Lessons completed since Sunday' : 'الدروس المكتملة من يوم الأحد'} · {week}{goal > 0 && ' / ' + goal}</p>
        </div>
        <select className="min-h-11 rounded-lg border border-bosla-controlBorder bg-bosla-surface px-3 text-sm"
          aria-label={isEn ? 'Weekly target' : 'عدد الدروس في الأسبوع'} value={goal}
          onChange={event => {
            setGoal(Number(event.target.value));
            try { localStorage.setItem(key, event.target.value); } catch { setTemporary(true); }
          }}>
          <option value={0}>{isEn ? 'Choose target' : 'حدّد هدفك'}</option>
          {[1, 3, 5, 7, 10].map(n => <option key={n} value={n}>{n} {isEn ? 'per week' : 'في الأسبوع'}</option>)}
        </select>
      </div>
      {goal > 0 && <progress aria-label={isEn ? 'Weekly progress' : 'إنجاز الأسبوع'} value={Math.min(week, goal)} max={goal} className="block h-2 w-full accent-bosla-primary" />}
      {temporary && <p className="text-sm">{isEn ? 'Goal saved for this visit only' : 'الهدف متاح للزيارة الحالية فقط'}</p>}
      {Boolean(calendar) && schedule && <button type="button" onClick={() => downloadCalendar(schedule)}
        className="flex min-h-11 items-center gap-2 text-sm font-bold text-bosla-tealText hover:underline">
        <CalendarDays size={17} />{isEn ? 'Add sessions and deadlines to calendar' : 'أضف الجلسات ومواعيد التسليم للتقويم'}
      </button>}
      {latest.length > 0 && (
        <details className="border-t border-bosla-line">
          <summary className="cursor-pointer pt-3 text-sm font-bold">{isEn ? 'Recent quiz results and revision' : 'نتائج الاختبارات الأخيرة واللي محتاج مراجعة'}</summary>
          {latest.map(({ quiz, scorePercent, passed }) => (
            <div key={quiz.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span>{quiz.titleAr}</span>
              <span>{scorePercent}% · {passed ? (isEn ? 'Passed' : 'ناجح') : (isEn ? 'Review before retrying' : 'راجع الدرس قبل الإعادة')}</span>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
