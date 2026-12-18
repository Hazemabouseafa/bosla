import { resolveLocalizedField, type BoslaLocale } from '@bosla/shared';

interface TitleFields {
  titleAr?: string | null;
  titleEn?: string | null;
}

interface CourseTitles {
  listingTitle?: TitleFields | null;
  publishedVersion?: TitleFields | null;
  draftVersion?: TitleFields | null;
}

function titleOf(version: TitleFields | null | undefined, locale: BoslaLocale) {
  return resolveLocalizedField(version?.titleAr, version?.titleEn, locale).value;
}

// Public views must never reveal an unpublished rename or display the URL slug as a name.
export function publishedCourseTitle(course: CourseTitles, locale: BoslaLocale) {
  return titleOf(course.publishedVersion ?? course.listingTitle, locale) ||
    (locale === 'en' ? 'Course title unavailable' : 'اسم الكورس غير متاح');
}

export function editorCourseTitle(course: CourseTitles, locale: BoslaLocale) {
  return titleOf(course.draftVersion, locale) || publishedCourseTitle(course, locale);
}
