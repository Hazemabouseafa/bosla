import { expect, it } from 'vitest';
import { allocateShares } from './allocate-shares';

const split = (a: number, b: number) => [
  { instructorId: 'a', revenueSharePercent: a },
  { instructorId: 'b', revenueSharePercent: b },
];

it('allocates odd cents without creating money or depending on input order', () => {
  for (const amount of [1, 3, 101, 2499, 25000]) {
    const rows = split(50, 50);
    const result = allocateShares(amount, rows);
    expect(result).toEqual(allocateShares(amount, rows.reverse()));
    expect(result.reduce((n, a) => n + a.netAmountCents, 0)).toBe(amount);
  }
});

it('preserves the platform share and merges historical duplicates', () => {
  expect(allocateShares(100, split(33.33, 33.33)).map(a => a.netAmountCents)).toEqual([34, 33]);
  expect(allocateShares(100, split(15, 20).map(r => ({ ...r, instructorId: 'a' })))).toEqual([
    { instructorId: 'a', sharePercent: 35, netAmountCents: 35 },
  ]);
  expect(() => allocateShares(10, split(51, 50))).toThrow();
});

it('uses the actual paid amount for each instructor and preserves the academy remainder', () => {
  const amounts = allocateShares(60000, split(30, 20));
  expect(amounts.map(a => a.netAmountCents)).toEqual([18000, 12000]);
  expect(allocateShares(10000, split(17.25, 0))).toEqual([
    { instructorId: 'a', sharePercent: 17.25, netAmountCents: 1725 },
  ]);
  expect(allocateShares(0, split(35, 10))).toEqual([]);
});
