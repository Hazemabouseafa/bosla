'use client';
import React, { useEffect, useState } from 'react';
import { m, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { apiFetch } from '@/lib/api';
import { normalizeSearch } from '@/lib/learning-navigation';
import type { CatalogCourseCard as Course } from './CourseCatalogClient';

export function priceFor(c: Course, international: boolean, isEn: boolean, egp: (v: number) => string) {
  if (c.isFree) return isEn ? 'Free' : 'مجاني';
  if (c.allowIndividualPurchase === false)
    return c.includedInMembership !== false
      ? isEn
        ? 'Membership'
        : 'ضمن العضوية'
      : isEn
        ? 'Ask us'
        : 'استفسر';
  const price = international ? c.internationalPriceCents : c.priceCents;
  if (price == null || price <= 0) return isEn ? 'Ask about price' : 'استفسر عن السعر';
  return international
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(price / 100)
    : egp(price);
}
export function useInterest(owner: string) {
  const [interest, set] = useState('');
  useEffect(() => {
    try {
      set(localStorage.getItem('bosla.interest.' + owner) || '');
    } catch {
      set('');
    }
  }, [owner]);
  return [interest, set] as const;
}
export function InterestChooser({
  owner,
  interest,
  setInterest,
  categories,
}: {
  owner: string;
  interest: string;
  setInterest: (id: string) => void;
  categories: [string, string][];
}) {
  const { isEn } = useI18n();
  if (!categories.length) return null;
  return (
    <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      {isEn ? 'Preferred specialty' : 'التخصص اللي يهمك'}
      <select
        value={interest}
        className="max-w-full rounded-lg bg-bosla-surface py-2 text-bosla-tealText"
        onChange={(e) => {
          setInterest(e.target.value);
          try {
            localStorage.setItem('bosla.interest.' + owner, e.target.value);
          } catch {
            /* temporary */
          }
        }}
      >
        <option value="">{isEn ? 'Based on activity' : 'حسب نشاطي'}</option>
        {Array.from(categories).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Discovery({ international, enrolled }: { international: boolean; enrolled: string[] }) {
  const { user } = useAuth();
  const { isEn, formatEgp } = useI18n();
  const reduced = useReducedMotion();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [items, setItems] = useState<Course[]>();
  const [failed, setFailed] = useState(false);
  const owner = user?.id || 'guest';
  const [interest, setInterest] = useInterest(owner);
  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem('bosla.recent.' + owner) || '[]');
      setRecent(Array.isArray(ids) ? ids : []);
    } catch {
      setRecent([]);
    }
  }, [owner]);
  const requested = !!user || open || recent.length > 0 || Boolean(interest) || enrolled.length > 0;
  useEffect(() => {
    if (!requested || items) return;
    let live = true;
    const timer = setTimeout(
      () =>
        apiFetch<Course[]>('/catalog/courses')
          .then((list) => {
            if (live) setItems(list.filter((c) => c.publishedVersion));
          })
          .catch(() => {
            if (live) setFailed(true);
          }),
      120,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [requested, items]);
  const list = items ?? [];
  const title = (c: Course) => (isEn && c.publishedVersion?.titleEn) || c.publishedVersion?.titleAr || c.slug;
  const matches = list
    .filter((c) =>
      normalizeSearch(
        [
          title(c),
          c.publishedVersion?.titleAr,
          c.publishedVersion?.titleEn,
          c.instructor?.fullName,
          c.category?.nameAr,
          c.category?.nameEn,
        ].join(' '),
      ).includes(normalizeSearch(query)),
    )
    .slice(0, 5);
  const visited = recent.flatMap((id) => list.filter((c) => c.id === id)).slice(0, 3);
  const categories = new Map(
    list
      .filter((c) => c.category)
      .map((c) => [c.category.slug, (isEn && c.category.nameEn) || c.category.nameAr]),
  );
  const interests = new Set(
    list.filter((c) => enrolled.includes(c.id) || recent.includes(c.id)).map((c) => c.category?.slug),
  );
  const picks = list
    .filter(
      (c) =>
        !enrolled.includes(c.id) &&
        !recent.includes(c.id) &&
        (interest ? interest === c.category?.slug : interests.has(c.category?.slug)),
    )
    .slice(0, 3);
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <form action="/courses" role="search" className="flex items-center gap-2">
        <input
          autoComplete="off"
          id="home-course-search"
          aria-label={isEn ? 'Search courses' : 'ابحث عن كورس'}
          name="q"
          type="search"
          maxLength={100}
          placeholder={isEn ? 'Search courses or instructors' : 'ابحث باسم الكورس أو المدرب'}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-bosla-controlBorder bg-bosla-surface px-3 text-bosla-ink placeholder:text-bosla-muted"
        />
        <button className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-bosla-primary px-4 font-semibold text-bosla-ctaInk hover:bg-bosla-primaryHover">
          <Search size={16} />
          {isEn ? 'Search' : 'بحث'}
        </button>
      </form>
      {open && query.trim() && (
        <m.div
          initial={reduced ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="divide-y divide-bosla-line"
          aria-live="polite"
        >
          {matches.map((c) => (
            <Link
              key={c.id}
              className="flex items-center gap-3 py-3 text-sm hover:bg-bosla-surfaceHover"
              href={'/courses/' + c.slug}
            >
              {c.publishedVersion?.thumbnailUrl && (
                <img
                  src={c.publishedVersion.thumbnailUrl}
                  className="h-10 w-14 rounded object-cover"
                  alt=""
                />
              )}
              <span className="min-w-0 flex-1 font-bold">
                {title(c)}
                <span className="block text-xs font-normal text-bosla-muted">{c.instructor?.fullName}</span>
              </span>
              <span className="text-bosla-tealText">{priceFor(c, international, isEn, formatEgp)}</span>
            </Link>
          ))}
          {!matches.length && (
            <p className="py-3 text-sm">
              {items
                ? isEn
                  ? 'Try another keyword'
                  : 'جرّب كلمة تانية'
                : failed
                  ? isEn
                    ? 'Search the catalog instead'
                    : 'اضغط بحث لفتح الكتالوج'
                  : '…'}
            </p>
          )}
        </m.div>
      )}
      {items && user && (
        <InterestChooser
          owner={owner}
          interest={interest}
          setInterest={setInterest}
          categories={Array.from(categories)}
        />
      )}
      {[picks, visited].map(
        (rows, i) =>
          rows.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" key={i}>
              <strong>
                {i ? (isEn ? 'Recently viewed' : 'شوفتها مؤخرًا') : isEn ? 'For you' : 'مناسب ليك'}
              </strong>
              {rows.map((c) => (
                <Link
                  className="py-1 text-bosla-tealText underline underline-offset-4"
                  href={'/courses/' + c.slug}
                  key={c.id}
                >
                  {title(c)}
                </Link>
              ))}
            </div>
          ),
      )}
    </div>
  );
}

export function CoursePlanner({ id, minutes }: { id: string; minutes: number }) {
  const { user, isLoading: loading } = useAuth();
  const { isEn } = useI18n();
  const [hours, setHours] = useState(3);
  useEffect(() => {
    if (loading) return;
    try {
      const key = 'bosla.recent.' + (user?.id || 'guest');
      const old: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      localStorage.setItem(key, JSON.stringify([id, ...old.filter((x) => x !== id)].slice(0, 8)));
    } catch {
      /* private browsing */
    }
  }, [loading, id, user?.id]);
  if (!(minutes > 0)) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 font-semibold">
        {isEn ? 'How long will it take?' : 'هتخلص الكورس في قد إيه؟'}
      </summary>
      <label className="flex flex-wrap items-center gap-3 py-2">
        {isEn ? 'Hours per week' : 'ساعات المذاكرة أسبوعيًا'}
        <select
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="rounded-lg border border-bosla-line bg-bosla-surface px-3 py-2"
        >
          {[1, 2, 3, 5, 7, 10].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <output>
        {isEn ? 'Weeks of viewing' : 'عدد الأسابيع التقريبي للمشاهدة'} · {Math.ceil(minutes / (hours * 60))}
      </output>
    </details>
  );
}
