import { expect, it } from 'vitest';
import { editorCourseTitle, publishedCourseTitle } from './course-title';

it('uses the upcoming title instead of the URL for a planned path step', () => {
  const course = { slug: 'old-url-7ozg', publishedVersion: null, listingTitle: { titleAr: 'أول مشروع بيطري', titleEn: 'First project' } };
  expect(publishedCourseTitle(course, 'ar')).toBe('أول مشروع بيطري');
  expect(publishedCourseTitle(course, 'en')).toBe('First project');
  expect(publishedCourseTitle({ ...course, listingTitle: null }, 'ar')).not.toContain(course.slug);
});

it('keeps unpublished renames in the editor and falls back to Arabic', () => {
  const course = { publishedVersion: { titleAr: 'منشور' }, draftVersion: { titleAr: 'اسم جديد' } };
  expect(publishedCourseTitle(course, 'en')).toBe('منشور');
  expect(editorCourseTitle(course, 'ar')).toBe('اسم جديد');
});
