import { expect, it } from 'vitest';
import { updateCourseVersionSchema } from './schemas';

it('keeps a title-only course patch partial across both validation passes', () => {
  const patch = { titleAr: 'إدارة المزرعة' };
  const parsed = updateCourseVersionSchema.parse(patch);
  expect(parsed).toEqual(patch);
  expect(updateCourseVersionSchema.parse(parsed)).toEqual(patch);
});

it('accepts deliberate resets to course defaults', () => {
  const patch = { isFree: false, difficulty: 'BEGINNER', learningObjectives: [], requirements: [] };
  expect(updateCourseVersionSchema.parse(patch)).toEqual(patch);
});
