'use client';

import { publishedCourseTitle } from '@/lib/course-title';
import React, { useState } from 'react';
import {Placement,Glossary} from './FieldGuide';
import Link from 'next/link';
import { CheckCircle2, Compass } from 'lucide-react';
import { useCourseProgress } from './useCourseProgress';
import type { LearningPathCardData } from '@/components/catalog/LearningPathCard';

export function PathGuide({ paths, isEn }: { paths: LearningPathCardData[]; isEn: boolean }) {
  const [chosen, setChosen] = useState('');
  const [answer, setAnswer] = useState('');
  const progress = useCourseProgress();
  const path = paths.find(p => p.slug === chosen);
  const steps = [...(path?.courses ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const current = steps.findIndex(item => item.course.publishedVersion && !progress.some(c => c.slug === item.course.slug && c.progressPercent >= 100));
  return (
    <section className="mb-8 rounded-2xl border border-bosla-line bg-bosla-surface p-5 text-bosla-ink sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Compass className="text-bosla-tealText" />
        {isEn ? 'Career compass' : 'بوصلة المسار المهني'}
      </h2>
      <label className="mt-4 block text-sm font-semibold">
        {isEn ? 'Which goal interests you?' : 'عايز تتخصص في إيه؟'}
        <select value={chosen} onChange={event => { setChosen(event.target.value); setAnswer(''); }}
          className="mt-2 block min-h-12 w-full max-w-xl rounded-xl border border-bosla-controlBorder bg-bosla-surface px-3">
          <option value="">{isEn ? 'Choose a goal' : 'اختر هدفك'}</option>
          {paths.map(p => <option key={p.id} value={p.slug}>{isEn && p.titleEn || p.titleAr}</option>)}
        </select>
      </label>
      {path && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-bosla-muted">{isEn && path.subtitleEn || path.subtitleAr}</p>
          <ol className="divide-y divide-bosla-line">
            {steps.map(({ course }, index) => {
              const done = course.publishedVersion && progress.some(c => c.slug === course.slug && c.progressPercent >= 100);
              const title = publishedCourseTitle(course, isEn ? 'en' : 'ar');
              return (
                <li key={course.slug} className="flex items-center gap-3 py-3">
                  {done ? <CheckCircle2 size={19} className="text-bosla-tealText" /> : <span className="font-bold">{index + 1}</span>}
                  {course.publishedVersion ? (
                    <Link href={`/courses/${course.slug}`} className="flex-1 hover:underline">{title}</Link>
                  ) : (
                    <>
                      <bdi className="min-w-0 flex-1 break-words">{title}</bdi>
                      <span className="text-xs text-bosla-muted">{isEn ? 'Coming soon' : 'قريبًا'}</span>
                    </>
                  )}
                  {index === current && <strong className="text-xs text-bosla-tealText">{isEn ? 'Next step' : 'خطوتك الجاية'}</strong>}
                </li>
              );
            })}
          </ol>
          <Placement key={path.slug} start={steps[current]?.course.slug}/>
          <details>
            <summary className="cursor-pointer py-2 font-bold">{isEn ? 'Practice case · comparing performance' : 'حالة عملية لتقييم مستواك في مقارنة الأداء'}</summary>
            <p className="py-3">{isEn ? 'Group A met 18 of 30 targets. Group B met 14 of 20. Which had the higher success rate?' :
              'المجموعة أ حققت ١٨ هدف من ٣٠، والمجموعة ب حققت ١٤ من ٢٠. مين حقق نسبة نجاح أعلى؟'}</p>
            <div className="flex flex-wrap gap-2">
              {(isEn ? ['Group A', 'Group B', 'Equal'] : ['المجموعة أ', 'المجموعة ب', 'متساويين']).map((label, i) =>
                <button key={i} type="button" aria-pressed={answer === String(i)}
                  onClick={() => setAnswer(String(i))}
                  className="min-h-11 rounded-lg border border-bosla-line px-4 aria-pressed:bg-bosla-primary aria-pressed:text-bosla-ctaInk">{label}</button>)}
            </div>
            {answer && <p role="status" className="mt-3 text-sm">
              {answer === '1' ? (isEn ? 'Correct. ' : 'إجابة صحيحة. ') : (isEn ? 'Review how to compare proportions. ' : 'راجع طريقة حساب النسب. ')}
              {isEn ? 'B achieved 70%, versus 60% for A.' : 'المجموعة ب حققت ٧٠٪، والمجموعة أ حققت ٦٠٪.'}
            </p>}
          </details>
          <Link className="inline-block rounded-lg bg-bosla-primary px-5 py-3 font-bold text-bosla-ctaInk" href={`/learning-paths/${path.slug}`}>
            {isEn ? 'View path' : 'شوف تفاصيل المسار'}
          </Link>
        </div>
      )}
      <Glossary/>
    </section>
  );
}
