import { Prisma } from '@bosla/db';

// Applies to the course owner only when no explicit program split exists.
export const DEFAULT_COURSE_SHARE = 35;

type Share = { instructorId: string; revenueSharePercent: number };

// Round the combined entitlement once, then allocate spare cents by largest remainder.
export function allocateShares(gross: number, rows: readonly Share[]) {
  if (!Number.isSafeInteger(gross) || gross < 0) throw new RangeError('Invalid settlement amount');
  const totals = new Map<string, Prisma.Decimal>();
  for (const row of rows) {
    if (!Number.isFinite(row.revenueSharePercent) || row.revenueSharePercent < 0) throw new RangeError('Invalid share');
    const previous = totals.get(row.instructorId) ?? new Prisma.Decimal(0);
    totals.set(row.instructorId, previous.plus(row.revenueSharePercent));
  }
  const total = [...totals.values()].reduce((a, b) => a.plus(b), new Prisma.Decimal(0));
  if (total.gt(100)) throw new RangeError('Instructor shares exceed 100%');
  let remaining = total.mul(gross).div(100).round().toNumber();
  const amounts = [...totals].map(([instructorId, percent]) => {
    const exact = percent.mul(gross).div(100);
    const netAmountCents = exact.floor().toNumber();
    remaining -= netAmountCents;
    return { instructorId, sharePercent: percent.toNumber(), netAmountCents, fraction: exact.minus(netAmountCents) };
  });
  amounts.sort((a, b) => b.fraction.comparedTo(a.fraction) || a.instructorId.localeCompare(b.instructorId));
  return amounts.map(({ instructorId, sharePercent, netAmountCents }, i) => ({
    instructorId, sharePercent, netAmountCents: netAmountCents + Number(i < remaining),
  })).filter(a => a.netAmountCents > 0).sort((a, b) => a.instructorId.localeCompare(b.instructorId));
}
