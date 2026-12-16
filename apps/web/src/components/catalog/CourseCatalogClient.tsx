'use client';

import { priceFor } from './CourseDiscovery';
import { useCourseProgress } from '@/components/learning/useCourseProgress';
import { normalizeSearch } from '@/lib/learning-navigation';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bookmark, Clock, PlayCircle, Search } from 'lucide-react';
import { apiFetch, difficultyLabelAr } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { getGuestWishlistItems, toggleGuestWishlistItem } from '@/lib/guest-commerce';
import { CoverImageFrame } from '@/components/ui/CoverImageFrame';
import { Badge, Button, Card, EmptyState, inputClassName } from '@/components/ui/primitives';

export interface CatalogCourseCard {
  id: string;
  slug: string;
  isFree: boolean;
  priceCents?: number;
  internationalPriceCents?: number | null;
  includedInMembership?: boolean;
  allowIndividualPurchase?: boolean;
  difficulty: string;
  category: { id: string; slug: string; nameAr: string; nameEn?: string | null };
  instructor: {
    id: string;
    fullName: string;
    headlineAr: string | null;
    headlineEn?: string | null;
    avatarUrl: string | null;
  };
  publishedVersion: {
    titleAr: string;
    titleEn?: string | null;
    subtitleAr: string | null;
    subtitleEn?: string | null;
    descriptionAr: string;
    descriptionEn?: string | null;
    thumbnailUrl: string | null;
    coverFocalX?: number | null;
    coverFocalY?: number | null;
    coverFitMode?: string | null;
    durationMinutes: number;
    sections: Array<{
      id: string;
      _count?: { lessons: number };
      lessons?: Array<any>;
    }>;
  } | null;
}

const STAGGER_CLASSES = [
  'scroll-stagger-1',
  'scroll-stagger-2',
  'scroll-stagger-3',
];

export function CourseCatalogClient({
  courses,
  categories,
  market = 'eg',
  initialSearch = '',
  initialCategory = 'all',
  initialDifficulty = 'all',
  initialFree = false, initialDuration = "", initialPrice = "",
}: {
  courses: CatalogCourseCard[];
  categories: Array<{ id: string; slug: string; nameAr: string; nameEn?: string | null }>;
  market?: 'eg' | 'international';
  initialSearch?: string;
  initialCategory?: string;
  initialDifficulty?: string;
  initialFree?: boolean;
  initialDuration?: string;
  initialPrice?: string;
}) {
  const { user, pushToast } = useAuth();
  const { locale, isEn, t, formatEgp, formatNumber, formatApiError } = useI18n();
  const international = market === 'international';
  const priceLabel = (course: CatalogCourseCard) => priceFor(course,international,isEn,formatEgp);
  const [comparison,compare]=useState<string[]>([]);
  const selection=courses.filter(c=>comparison.includes(c.id));
  const [search, setSearch] = useState(initialSearch);
  const [category, setCategory] = useState(initialCategory);
  const [difficulty, setDifficulty] = useState(initialDifficulty);
  const [price, setPrice] = useState(initialFree ? 'free' :
    ['paid', 'membership', 'individual'].includes(initialPrice) ? initialPrice : '');
  const [duration, setDuration] = useState(['short', 'medium', 'long'].includes(initialDuration) ? initialDuration : '');
  const progress = useCourseProgress();
  const progressById = new Map(progress.map(c => [c.courseId, c.progressPercent]));
  const [wishCourseIds, setWishCourseIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) {
      setWishCourseIds(
        new Set(
          getGuestWishlistItems()
            .filter((x) => x.targetType === 'COURSE')
            .map((x) => x.targetId),
        ),
      );
      return;
    }
    apiFetch<any[]>('/commerce/wishlist')
      .then((list) => {
        if (!Array.isArray(list)) return;
        setWishCourseIds(
          new Set(
            list.filter((w) => w.targetType === 'COURSE' && w.courseId).map((w) => w.courseId),
          ),
        );
      })
      .catch(() => {});
  }, [user]);

  const handleToggleCardWish = async (e: React.MouseEvent, course: CatalogCourseCard) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      const added = toggleGuestWishlistItem({
        targetType: 'COURSE',
        targetId: course.id,
        titleAr: course.publishedVersion?.titleAr || course.slug,
        slug: course.slug,
        priceCents: course.priceCents,
        thumbnailUrl: course.publishedVersion?.thumbnailUrl,
      });
      setWishCourseIds((prev) => {
        const next = new Set(prev);
        if (added) next.add(course.id);
        else next.delete(course.id);
        return next;
      });
      pushToast(
        added
          ? isEn
            ? 'Saved to wishlist'
            : 'تم الحفظ في قائمة الرغبات'
          : isEn
            ? 'Removed from wishlist'
            : 'تمت الإزالة من الرغبات',
        'info',
      );
      return;
    }
    try {
      const res = await apiFetch<any>('/commerce/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'COURSE', targetId: course.id }),
      });
      const added = Boolean(res?.saved ?? res?.inWishlist ?? !wishCourseIds.has(course.id));
      setWishCourseIds((prev) => {
        const next = new Set(prev);
        if (added) next.add(course.id);
        else next.delete(course.id);
        return next;
      });
      pushToast(
        added
          ? isEn
            ? 'Saved to favorites'
            : 'تم الحفظ في المفضلة'
          : isEn
            ? 'Removed from favorites'
            : 'تمت الإزالة من المفضلة',
        'success',
      );
    } catch (err: any) {
      pushToast(formatApiError(err?.code, err?.message), 'error');
    }
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries({
      q: search, category: category === 'all' ? '' : category,
      difficulty: difficulty === 'all' ? '' : difficulty, free: price === 'free' ? 'true' : '',
      price: price === 'free' ? '' : price, duration,
    })) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== window.location.href) window.history.replaceState(null, '', url);
  }, [search, category, difficulty, price, duration]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(search);
    return courses.filter((c) => {
      if (category !== 'all' && c.category?.slug !== category) return false;
      if (difficulty !== 'all' && c.difficulty !== difficulty) return false;
      if (price === 'free' && !c.isFree) return false;
      if (price === 'paid' && c.isFree) return false;
      if (price === 'membership' && (c.isFree || c.includedInMembership === false)) return false;
      if (price === 'individual' && (c.isFree || c.allowIndividualPurchase === false ||
        !(Number(international ? c.internationalPriceCents : c.priceCents) > 0))) return false;
      const minutes = c.publishedVersion?.durationMinutes ?? 0;
      if (duration && minutes <= 0) return false;
      if (duration === 'short' && minutes >= 60) return false;
      if (duration === 'medium' && (minutes < 60 || minutes > 180)) return false;
      if (duration === 'long' && minutes <= 180) return false;
      if (!q) return true;
      const version = c.publishedVersion;
      const text = normalizeSearch([version?.titleAr, version?.titleEn, version?.subtitleAr,
        version?.subtitleEn, version?.descriptionAr, version?.descriptionEn, c.category?.nameAr, c.category?.nameEn, c.instructor.fullName].join(' '));
      return q.split(' ').every((word) => text.includes(word));
    });
  }, [courses, search, category, difficulty, price, duration, international]);

  return (
    <div className="space-y-8">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="catalog-search" className="mb-1.5 block text-xs font-extrabold text-bosla-ink">
              {isEn ? 'Search Courses or Instructors' : 'ابحث في الكورسات أو المدربين'}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3.5 top-3.5 h-4 w-4 text-bosla-tealText" />
              <input
                id="catalog-search"
                maxLength={100}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('courses.searchPlaceholder')}
                className={`${inputClassName} ps-10`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:w-2/3">
            <div className="min-w-0">
              <label htmlFor="cat-filter" className="mb-1.5 block text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Specialization' : 'التخصص'}
              </label>
              <select
                id="cat-filter"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClassName}
              >
                <option value="all">{t('courses.allCategories')}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {isEn ? cat.nameEn || cat.nameAr : cat.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="diff-filter" className="mb-1.5 block text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Level' : 'المستوى'}
              </label>
              <select
                id="diff-filter"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className={inputClassName}
              >
                <option value="all">{isEn ? 'All Levels' : 'كل المستويات'}</option>
                <option value="BEGINNER">{difficultyLabelAr('BEGINNER', locale)}</option>
                <option value="INTERMEDIATE">{difficultyLabelAr('INTERMEDIATE', locale)}</option>
                <option value="ADVANCED">{difficultyLabelAr('ADVANCED', locale)}</option>
              </select>
            </div>

            <label className="min-w-0 text-xs font-bold text-bosla-ink">
              {isEn ? 'Price & access' : 'السعر والإتاحة'}
              <select className={inputClassName + ' mt-1.5'} value={price} onChange={e => setPrice(e.target.value)}>
                <option value="">{isEn ? 'All prices' : 'كل الأسعار'}</option>
                <option value="free">{isEn ? 'Free' : 'مجاني'}</option>
                <option value="paid">{isEn ? 'Paid' : 'مدفوع'}</option>
                <option value="membership">{isEn ? 'In membership' : 'ضمن العضوية'}</option>
                <option value="individual">{isEn ? 'Buy separately' : 'شراء منفرد'}</option>
              </select>
            </label>
            <label className="min-w-0 text-xs font-bold text-bosla-ink">
              {isEn ? 'Duration' : 'المدة'}
              <select className={inputClassName + ' mt-1.5'} value={duration} onChange={e => setDuration(e.target.value)}>
                <option value="">{isEn ? 'All durations' : 'كل المدد'}</option>
                <option value="short">{isEn ? 'Under 1 hour' : 'أقل من ساعة'}</option>
                <option value="medium">{isEn ? '1–3 hours' : 'من ساعة إلى ٣ ساعات'}</option>
                <option value="long">{isEn ? 'Over 3 hours' : 'أكثر من ٣ ساعات'}</option>
              </select>
            </label>
          </div>
        </div>

        <div className="mt-4 flex min-h-11 items-center justify-between gap-3 border-t border-bosla-line pt-3 text-sm text-bosla-ink">
          <span role="status">{isEn ? 'Courses found' : 'عدد الكورسات'} · {formatNumber(filtered.length)}</span>
          {(search || category !== 'all' || difficulty !== 'all' || price || duration) && (
            <button type="button" className="min-h-11 cursor-pointer font-bold text-bosla-tealText hover:underline"
              onClick={() => {
                setSearch('');
                setCategory('all');
                setDifficulty('all');
                setPrice('');
                setDuration('');
              }}>
              {isEn ? 'Clear filters' : 'مسح الفلاتر'}
            </button>
          )}
        </div>
      </Card>

      {selection.length>0 && <section id="compare-courses" tabIndex={-1} aria-label={isEn?'Comparison':'مقارنة الكورسات'} className="mb-6 scroll-mt-24 rounded-xl border border-bosla-line bg-bosla-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold">{isEn?'Compare up to 3 courses':'قارن حتى ٣ كورسات'}</h2>
          <button className="min-h-10 text-sm text-bosla-tealText underline" onClick={()=>{
            compare([]);
            import('sonner').then(({toast})=>toast(isEn?'Comparison cleared':'تم مسح المقارنة',{action:{label:isEn?'Undo':'تراجع',onClick:()=>compare(ids=>ids.length?ids:comparison)}}));
          }}>{isEn?'Clear':'مسح المقارنة'}</button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {selection.map(c=><div className="space-y-1 border-t border-bosla-line pt-3 text-sm" key={c.id}>
            <Link className="font-bold text-bosla-tealText underline" href={'/courses/'+c.slug}>{isEn&&c.publishedVersion?.titleEn||c.publishedVersion?.titleAr}</Link>
            <p>{c.instructor.fullName}</p>
            <p>{difficultyLabelAr(c.difficulty,locale)} · {c.publishedVersion?.durationMinutes||'—'} {isEn?'min':'دقيقة'}</p>
            <p>{priceLabel(c)} {c.includedInMembership!==false && c.allowIndividualPurchase!==false && !c.isFree && (isEn?' · Membership':' · ضمن العضوية')}</p>
            <button className="min-h-10 text-bosla-muted underline" onClick={()=>compare(ids=>ids.filter(id=>id!==c.id))}>{isEn?'Remove':'إزالة'}</button>
          </div>)}
        </div>
      </section>}
      {filtered.length === 0 ? (
        <EmptyState
          title={t('courses.noCourses')}
          description={
            isEn
              ? 'Try clearing filters or searching with different keywords.'
              : 'جرب إزالة بعض المرشحات أو البحث بكلمات أخرى في مكتبة بوصلة.'
          }

        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course, idx) => {
            const percent = progressById.get(course.id);
            const lessonCount =
              course.publishedVersion?.sections.reduce(
                (acc, s) => acc + (s._count?.lessons ?? s.lessons?.length ?? 0),
                0,
              ) ?? 0;
            const courseTitle =
              (isEn
                ? course.publishedVersion?.titleEn || course.publishedVersion?.titleAr
                : course.publishedVersion?.titleAr) || course.slug;
            const courseSub = isEn
              ? course.publishedVersion?.subtitleEn ||
                course.publishedVersion?.descriptionEn ||
                course.publishedVersion?.subtitleAr ||
                course.publishedVersion?.descriptionAr
              : course.publishedVersion?.subtitleAr || course.publishedVersion?.descriptionAr;
            return (
              <Card
                key={course.id}
                className={`scroll-reveal-up ${STAGGER_CLASSES[idx % 3]} bosla-card-hover group flex flex-col overflow-hidden`}
              >
                <Link
                  href={`/courses/${course.slug}`}
                  className="group/preview relative overflow-hidden bg-bosla-navy block"
                >
                  <CoverImageFrame
                    src={
                      course.publishedVersion?.thumbnailUrl ||
                      '/images/brand/course-biosecurity.webp'
                    }
                    alt={courseTitle}
                    focalX={course.publishedVersion?.coverFocalX ?? 50}
                    focalY={course.publishedVersion?.coverFocalY ?? 50}
                    fitMode={course.publishedVersion?.coverFitMode ?? 'COVER'}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-bosla-navy/60 via-transparent to-transparent"
                    />
                  </CoverImageFrame>
                  {courseSub && <span className="absolute inset-x-0 bottom-0 hidden bg-bosla-surface p-4 text-sm leading-relaxed text-bosla-ink lg:group-hover/preview:block lg:group-focus/preview:block">
                    <span className="line-clamp-3">{courseSub}</span>
                  </span>}
                </Link>
                <div className="flex min-h-14 items-center justify-between gap-2 px-5 pt-2">
                  <span className="min-w-0">
                    <Badge
                      tone={
                        course.isFree
                          ? 'success'
                          : course.includedInMembership === false
                            ? 'warning'
                            : 'info'
                      }
                    >
                      {course.isFree
                        ? t('courses.freeBadge')
                        : course.includedInMembership === false
                          ? `${isEn ? 'Standalone' : 'خارج العضوية'} • ${priceLabel(course)}`
                          : course.allowIndividualPurchase !== false && Number(international ? course.internationalPriceCents : course.priceCents) > 0
                            ? `${isEn ? 'Membership or' : 'ضمن العضوية أو'} ${priceLabel(course)}`
                            : t('courses.membershipBadge')}
                    </Badge>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => void handleToggleCardWish(e, course)}
                    aria-label={
                      wishCourseIds.has(course.id)
                        ? isEn
                          ? 'Remove from wishlist'
                          : 'إزالة من المفضلة'
                        : isEn
                          ? 'Save to wishlist'
                          : 'حفظ في المفضلة'
                    }
                    aria-pressed={wishCourseIds.has(course.id)}
                    className={`shrink-0 inline-flex h-11 w-11 items-center justify-center rounded-lg border transition cursor-pointer ${
                      wishCourseIds.has(course.id)
                        ? 'border-bosla-tealText bg-bosla-tealText/10 text-bosla-tealText'
                        : 'border-bosla-line bg-bosla-surface text-bosla-ink hover:border-bosla-tealText'
                    }`}
                  >
                    <Bookmark className={`h-4 w-4 ${wishCourseIds.has(course.id) ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <div className="flex flex-1 flex-col px-5 pb-5 pt-2">
                  <span className="text-xs font-bold text-bosla-tealText">
                    {isEn ? course.category?.nameEn || course.category?.nameAr : course.category?.nameAr}
                  </span>
                  <Link href={`/courses/${course.slug}`}>
                    <h2 className="mt-1.5 text-lg font-bold text-bosla-ink transition-colors group-hover:text-bosla-tealText line-clamp-2">
                      <bdi>{courseTitle}</bdi>
                    </h2>
                  </Link>
                  <p className="mt-2 text-xs leading-relaxed text-bosla-muted line-clamp-2">
                    {courseSub}
                  </p>

                  <div className="mt-auto pt-4 space-y-3">
                    {percent !== undefined && (
                      <Link href={`/learn/${course.slug}`} className="block text-sm font-bold text-bosla-tealText hover:underline">
                        {percent >= 100 ? (isEn ? 'Review' : 'راجع الكورس') : percent > 0 ? (isEn ? 'Resume' : 'استكمل التعلّم') : (isEn ? 'Open course' : 'افتح الكورس')} · {formatNumber(percent)}%
                        <progress className="mt-1 block h-1.5 w-full accent-current" value={percent} max={100} />
                      </Link>
                    )}
                    <div className="flex items-center justify-between text-xs font-semibold text-bosla-muted border-t border-[#8CA2FF]/16 pt-3 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <PlayCircle className="h-3.5 w-3.5 text-bosla-tealText" />
                        {t('courses.lessonsCount', { count: formatNumber(lessonCount) })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-bosla-tealText" />
                        {formatNumber(course.publishedVersion?.durationMinutes ?? 0)} {isEn ? 'min' : 'د'}
                      </span>
                      <span>{difficultyLabelAr(course.difficulty, locale).split('—')[0]}</span>
                    </div>

                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-bosla-muted">
                      <input type="checkbox" checked={comparison.includes(course.id)} disabled={comparison.length>=3&&!comparison.includes(course.id)}
                        onChange={event=>compare(event.target.checked?[...comparison,course.id]:comparison.filter(id=>id!==course.id))}/>
                      {isEn?'Compare':'قارن'} {comparison.includes(course.id)&&'('+comparison.length+'/3)'}
                    </label>
                    {comparison.length>=2 && comparison.includes(course.id) && <a href="#compare-courses" className="inline-flex min-h-10 items-center text-sm font-bold text-bosla-tealText underline">{isEn?'See comparison':'شوف المقارنة'}</a>}
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={
                            course.instructor.avatarUrl ||
                            '/images/brand/instructor-1.webp'
                          }
                          alt={course.instructor.fullName}
                          className="h-8 w-8 rounded-full object-cover ring-2 ring-[#8CA2FF]/25"
                        />
                        <span className="text-xs font-bold text-bosla-ink truncate">
                          {course.instructor.fullName}
                        </span>
                      </div>
                      <Button asChild variant="primary" size="sm">
                        <Link href={`/courses/${course.slug}`}>{t('common.details')}</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
