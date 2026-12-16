'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { normalizeSearch } from '@/lib/learning-navigation';
import { useI18n } from '@/i18n/I18nProvider';

const terms = [
  ['Stocktaking', 'الجرد'],
  ['Inventory', 'المخزون'],
  ['Traceability', 'التتبّع'],
  ['Yield', 'الإنتاجية'],
  ['Unit cost', 'تكلفة الوحدة'],
  ['Operating expenses', 'مصروفات التشغيل'],
  ['Margin', 'هامش الربح'],
  ['Break-even point', 'نقطة التعادل'],
  ['Quality assurance', 'ضمان الجودة'],
  ['Supply chain', 'سلسلة الإمداد'],
  ['Poultry', 'الدواجن'],
  ['Livestock', 'الثروة الحيوانية'],
  ['Agribusiness', 'الأعمال الزراعية'],
  ['Veterinary medicine', 'الطب البيطري'],
  ['Nutrition', 'التغذية'],
  ['Animal welfare', 'رعاية الحيوان'],
  ['Farm management', 'إدارة المزرعة'],
  ['Dairy production', 'إنتاج الألبان'],
  ['Herd', 'قطيع'],
  ['Pasture', 'مرعى'],
];
export function Glossary() {
  const { isEn } = useI18n();
  const [query, set] = useState('');
  const found = terms.filter((row) => normalizeSearch(row.join(' ')).includes(normalizeSearch(query)));
  return (
    <details className="my-5 border-t border-bosla-line py-4 text-sm">
      <summary className="cursor-pointer font-bold">
        {isEn ? 'Bosla glossary' : 'قاموس بوصلة للمصطلحات'}
      </summary>
      <input
        type="search"
        value={query}
        onChange={(e) => set(e.target.value)}
        className="my-3 min-h-11 w-full rounded-lg border border-bosla-line bg-bosla-surface px-3"
        placeholder={isEn ? 'Arabic or English' : 'ابحث بالعربي أو الإنجليزي'}
      />
      <dl className="max-h-72 divide-y divide-bosla-line overflow-auto">
        {found.map(([en, ar]) => (
          <div className="flex justify-between gap-2 py-3" key={en}>
            <dt>{ar}</dt>
            <dd dir="ltr">{en}</dd>
          </div>
        ))}
      </dl>
      {!found.length && <p>{isEn ? 'Try a shorter term' : 'جرّب كلمة أقصر'}</p>}
    </details>
  );
}

export function Placement({ start }: { start?: string }) {
  const { isEn } = useI18n();
  const [answers, set] = useState<Record<number, number>>({});
  const cases = isEn
    ? ([
        ['A farm spent 900 on 300 units. Cost per unit?', ['3', '30', '300'], 0, 'Divide cost by quantity.'],
        [
          '100 units arrived and 65 were sold. Opening stock was 20. Closing stock?',
          ['35', '55', '85'],
          1,
          '20 + 100 − 65 = 55.',
        ],
        [
          'Sales fell from 200 to 160. Percentage decrease?',
          ['40%', '25%', '20%'],
          2,
          'Divide 40 by the starting 200.',
        ],
        [
          'A supplier offers 10% off 500 plus 30 delivery. Total?',
          ['480', '450', '530'],
          0,
          'Subtract 50, then add 30.',
        ],
      ] as const)
    : ([
        [
          'مزرعة صرفت ٩٠٠ جنيه لإنتاج ٣٠٠ وحدة. تكلفة الوحدة كام؟',
          ['٣ جنيه', '٣٠ جنيه', '٣٠٠ جنيه'],
          0,
          'اقسم التكلفة على الكمية.',
        ],
        ['المخزون كان ٢٠ وحدة. استلمت ١٠٠ وبعت ٦٥. فاضل كام؟', ['٣٥', '٥٥', '٨٥'], 1, '٢٠ + ١٠٠ − ٦٥ = ٥٥.'],
        [
          'المبيعات نزلت من ٢٠٠ لـ١٦٠. نسبة الانخفاض كام؟',
          ['٤٠٪', '٢٥٪', '٢٠٪'],
          2,
          'اقسم الفرق ٤٠ على القيمة الأصلية ٢٠٠.',
        ],
        [
          'مورد عرض خصم ١٠٪ على طلب بـ٥٠٠ جنيه والشحن ٣٠ جنيه. الإجمالي كام؟',
          ['٤٨٠', '٤٥٠', '٥٣٠'],
          0,
          'اطرح ٥٠ جنيه وبعدين ضيف الشحن.',
        ],
      ] as const);
  const score = cases.filter((row, i) => answers[i] === row[2]).length;
  return (
    <details>
      <summary className="cursor-pointer py-3 font-bold">
        {isEn ? 'Self-assessment · farm business maths' : 'تحديد مستوى استرشادي في حسابات إدارة المزارع'}
      </summary>
      {cases.map(([q, options, right, why], i) => (
        <fieldset className="my-5 text-sm" key={i}>
          <legend className="font-semibold">{q}</legend>
          <div className="flex flex-wrap gap-4">
            {options.map((opt, j) => (
              <label className="flex min-h-11 items-center gap-2" key={j}>
                <input
                  type="radio"
                  name={'case-' + i}
                  checked={answers[i] === j}
                  onChange={() => set({ ...answers, [i]: j })}
                />
                {opt}
              </label>
            ))}
          </div>
          {answers[i] !== undefined && (
            <p role="status">
              {answers[i] === right ? (isEn ? 'Correct' : 'صح') : isEn ? 'Review' : 'راجع الحساب'} · {why}
            </p>
          )}
        </fieldset>
      ))}
      {Object.keys(answers).length === cases.length && (
        <div role="status" className="space-y-2 text-sm">
          <strong>
            {score}/4 ·{' '}
            {score < 3
              ? isEn
                ? 'Review the basics first'
                : 'راجع الأساسيات الأول'
              : isEn
                ? 'Ready for applied exercises'
                : 'جاهز للتدريبات التطبيقية'}
          </strong>
          {start && (
            <Link className="block py-2 underline" href={'/courses/' + start}>
              {isEn ? 'Open next course' : 'افتح الكورس التالي في المسار'}
            </Link>
          )}
          <button className="min-h-10 underline" type="button" onClick={() => set({})}>
            {isEn ? 'Try again' : 'جرّب تاني'}
          </button>
        </div>
      )}
    </details>
  );
}
