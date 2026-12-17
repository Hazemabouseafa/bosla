import { expect, it } from 'vitest';
import { membershipEnd } from './period-end';
import { MEMBERSHIP_INTERVALS } from '@bosla/shared';

it('accepts quarters and clamps to the calendar month end without losing time', () => {
  expect(MEMBERSHIP_INTERVALS).toContain('QUARTERLY');
  for (const [from, to] of [['2026-12-17','2027-03-17'], ['2027-01-31','2027-04-30'], ['2027-11-30','2028-02-29']]) {
    expect(membershipEnd(new Date(from+'T07:15:00Z'), 'QUARTERLY').toISOString()).toBe(to+'T07:15:00.000Z');
  }
});
