import { allocateShares, DEFAULT_COURSE_SHARE } from './allocate-shares';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@bosla/db';
import { toPiasters } from '@bosla/shared';

type Item = { id: string; courseId: string; courseTitleSnapshotAr: string; finalPrice: Prisma.Decimal };

export async function creditCartInstructorShares(
  tx: Prisma.TransactionClient,
  item: Item,
  currency: string,
) {
  const gross = toPiasters(item.finalPrice.toString());
  if (!gross) return;

  const course = await tx.course.findUniqueOrThrow({
    where: { id: item.courseId },
    select: {
      instructorId: true,
      instructorAssignments: { select: { instructorId: true, revenueSharePercent: true } },
    },
  });
  const assignments = course.instructorAssignments.length ? course.instructorAssignments
    : [{ instructorId: course.instructorId, revenueSharePercent: DEFAULT_COURSE_SHARE }];
  for (const { instructorId, sharePercent: percent, netAmountCents: net } of allocateShares(gross, assignments)) {
    const earningKey = 'cart:' + item.id + ':' + instructorId;
    if (await tx.instructorStatementEntry.findUnique({ where: { earningKey }, select: { id: true } })) continue;
    const account = await tx.instructorFinancialAccount.upsert({
      where: { instructorId_currency: { instructorId, currency } },
      update: { totalEarnedCents: { increment: net }, pendingBalanceCents: { increment: net } },
      create: {
        instructorId, currency, accountCode: 'INS-' + randomUUID(),
        totalEarnedCents: net, pendingBalanceCents: net,
      },
    });
    await tx.instructorStatementEntry.create({
      data: {
        accountId: account.id, instructorId, earningKey, orderItemId: item.id,
        type: 'DEBIT_INSTRUCTOR_SHARE', targetType: 'COURSE', courseId: item.courseId,
        programTitleSnapshot: item.courseTitleSnapshotAr, grossAmountCents: gross,
        sharePercent: percent, netAmountCents: net, balanceAfterCents: account.pendingBalanceCents,
        descriptionAr: 'حصة المدرّب من بيع الكورس عبر السلة',
      },
    });
  }
}

export async function reverseCartInstructorShares(
  tx: Prisma.TransactionClient,
  item: { id: string; courseId: string; courseTitleSnapshotAr: string },
  totalRefundedCents: number,
  refundId: string,
) {
  const entries = await tx.instructorStatementEntry.findMany({
    where: { orderItemId: item.id },
    orderBy: { instructorId: 'asc' },
  });
  for (const original of entries.filter(entry => entry.type === 'DEBIT_INSTRUCTOR_SHARE')) {
    const alreadyReversed = -entries.filter(entry => entry.type === 'DEBIT_REFUND' && entry.instructorId === original.instructorId)
      .reduce((sum, entry) => sum + entry.netAmountCents, 0);
    const expectedReversal = Math.min(original.netAmountCents,
      Math.round(original.netAmountCents * totalRefundedCents / original.grossAmountCents));
    const delta = Math.max(0, expectedReversal - alreadyReversed);
    if (!delta) continue;
    const account = await tx.instructorFinancialAccount.update({
      where: { id: original.accountId },
      data: { totalEarnedCents: { decrement: delta }, pendingBalanceCents: { decrement: delta } },
    });
    await tx.instructorStatementEntry.create({
      data: {
        accountId: account.id, instructorId: original.instructorId, orderItemId: item.id,
        earningKey: 'cart-refund:' + refundId + ':' + item.id + ':' + original.instructorId,
        type: 'DEBIT_REFUND', targetType: 'COURSE', courseId: item.courseId,
        programTitleSnapshot: item.courseTitleSnapshotAr, sharePercent: original.sharePercent,
        netAmountCents: -delta, balanceAfterCents: account.pendingBalanceCents,
        descriptionAr: 'تعديل حصة المدرّب بعد استرداد قيمة الكورس',
      },
    });
  }
}

