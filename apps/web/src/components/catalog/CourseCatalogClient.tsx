'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bookmark, Clock, PlayCircle, Search, SlidersHorizontal } from 'lucide-react';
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
  initialFree = false,
}: {
  courses: CatalogCourseCard[];
  categories: Array<{ id: string; slug: string; nameAr: string; nameEn?: string | null }>;
  market?: 'eg' | 'international';
  initialSearch?: string;
  initialCategory?: string;
  initialDifficulty?: string;
  initialFree?: boolean;
}) {
  const { user, pushToast } = useAuth();
  const { locale, isEn, t, formatEgp, formatNumber, formatApiError } = useI18n();
  const international = market === 'international';
  const priceLabel = (course: CatalogCourseCard) => {
    if (!international) return formatEgp(course.priceCents ?? 45000);
    if (course.internationalPriceCents == null) {
      return isEn ? 'Contact us for pricing' : 'تواصل معنا لمعرفة السعر';
    }
    const cents = course.internationalPriceCents;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  };
  const [search, setSearch] = useState(initialSearch);
  const [category, setCategory] = useState(initialCategory);
  const [difficulty, setDifficulty] = useState(initialDifficulty);
  const [freeOnly, setFreeOnly] = useState(initialFree);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (category !== 'all' && c.category?.slug !== category) return false;
      if (difficulty !== 'all' && c.difficulty !== difficulty) return false;
      if (freeOnly && !c.isFree) return false;
      if (!q) return true;
      return (
        (c.publishedVersion?.titleAr || '').toLowerCase().includes(q) ||
        (c.publishedVersion?.titleEn || '').toLowerCase().includes(q) ||
        (c.publishedVersion?.descriptionAr || '').toLowerCase().includes(q) ||
        (c.publishedVersion?.descriptionEn || '').toLowerCase().includes(q) ||
        c.instructor.fullName.toLowerCase().includes(q)
      );
    });
  }, [courses, search, category, difficulty, freeOnly]);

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
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('courses.searchPlaceholder')}
                className={`${inputClassName} ps-10`}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:w-[540px]">
            <div>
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

            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setFreeOnly((v) => !v)}
                aria-pressed={freeOnly}
                className={`min-h-[44px] w-full rounded-[10px] border px-3 text-sm font-bold transition-colors cursor-pointer ${
                  freeOnly
                    ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                    : 'border-[#22307A] bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50 hover:bg-[#18266E]'
                }`}
              >
                <SlidersHorizontal className="inline h-3.5 w-3.5 me-1.5" />
                {isEn
                  ? freeOnly
                    ? 'Free Courses Only'
                    : 'Show Free Only'
                  : freeOnly
                    ? 'المجانية فقط'
                    : 'عرض المجانية فقط'}
              </button>
            </div>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[#22307A] pt-4">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`min-h-[44px] rounded-full px-4 py-1.5 text-sm font-bold transition-colors cursor-pointer tabular-nums ${
              category === 'all'
                ? 'bg-[#6B21A8] text-white'
                : 'border border-[#22307A] bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
            }`}
          >
            {t('common.all')} ({formatNumber(courses.length)})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.slug)}
              className={`min-h-[44px] rounded-full px-4 py-1.5 text-sm font-bold transition-colors cursor-pointer ${
                category === cat.slug
                  ? 'border border-[#8C68FF] bg-[#5E22DC] text-white'
                  : 'border border-[#22307A] bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
              }`}
            >
              {isEn ? cat.nameEn || cat.nameAr : cat.nameAr}
            </button>
          ))}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          title={t('courses.noCourses')}
          description={
            isEn
              ? 'Try clearing filters or searching with different keywords.'
              : 'جرب إزالة بعض المرشحات أو البحث بكلمات أخرى في مكتبة بوصلة.'
          }
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch('');
                setCategory('all');
                setDifficulty('all');
                setFreeOnly(false);
              }}
            >
              {isEn ? 'Reset Filters' : 'إعادة ضبط الفلاتر'}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course, idx) => {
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
                  className="relative overflow-hidden bg-bosla-navy block"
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
                  <span className="absolute top-3 start-3">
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
                          : course.allowIndividualPurchase !== false && Number(course.priceCents) > 0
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
                    className={`absolute top-3 end-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border transition cursor-pointer ${
                      wishCourseIds.has(course.id)
                        ? 'border-[#F5B94A]/70 bg-[#050A24]/90 text-[#F5B94A]'
                        : 'border-[#8CA2FF]/35 bg-[#050A24]/80 text-[#EEF0FF] hover:border-[#F5B94A]/60'
                    }`}
                  >
                    <Bookmark className={`h-4 w-4 ${wishCourseIds.has(course.id) ? 'fill-current' : ''}`} />
                  </button>
                </Link>

                <div className="flex flex-1 flex-col p-5">
                  <span className="text-xs font-bold text-[#C084FC]">
                    {isEn ? course.category?.nameEn || course.category?.nameAr : course.category?.nameAr}
                  </span>
                  <Link href={`/courses/${course.slug}`}>
                    <h2 className="mt-1.5 text-lg font-bold text-[#EEF0FF] transition-colors group-hover:text-bosla-tealText line-clamp-2">
                      <bdi>{courseTitle}</bdi>
                    </h2>
                  </Link>
                  <p className="mt-2 text-xs leading-relaxed text-[#A9B1E0] line-clamp-2">
                    {courseSub}
                  </p>

                  <div className="mt-auto pt-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#A9B1E0] border-t border-[#8CA2FF]/16 pt-3 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <PlayCircle className="h-3.5 w-3.5 text-[#C084FC]" />
                        {t('courses.lessonsCount', { count: formatNumber(lessonCount) })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#C084FC]" />
                        {formatNumber(course.publishedVersion?.durationMinutes ?? 0)} {isEn ? 'min' : 'د'}
                      </span>
                      <span>{difficultyLabelAr(course.difficulty, locale).split('—')[0]}</span>
                    </div>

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
                        <span className="text-xs font-bold text-[#EEF0FF] truncate">
                          {course.instructor.fullName}
                        </span>
                      </div>
                      <Link href={`/courses/${course.slug}`}>
                        <Button variant="primary" size="sm">
                          {t('common.details')}
                        </Button>
                      </Link>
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
