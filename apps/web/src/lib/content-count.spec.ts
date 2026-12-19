import { expect, it } from 'vitest';
import { planContentLabel } from './content-count';

it('uses dual and number forms without zero promises', () => {
  expect(planContentLabel(false, 2, 10, 1)).toBe('كورسان و10 مسارات ودبلومة واحدة');
  expect(planContentLabel(false, 15)).toBe('15 كورس');
  expect(planContentLabel(true, 1, 2)).toBe('1 course, 2 learning paths');
  expect(planContentLabel(false)).toBe('لا يوجد محتوى منشور حاليًا');
});
