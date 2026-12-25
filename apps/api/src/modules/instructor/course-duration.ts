import type { Prisma } from '@bosla/db';

export async function courseMinutes(tx: Prisma.TransactionClient, courseVersionId: string) {
  const lessons = await tx.lesson.findMany({
    where: { section: { courseVersionId } },
    select: { durationSeconds: true, videoAsset: { select: { durationSeconds: true } } },
  });
  return Math.ceil(lessons.reduce((seconds, lesson) =>
    seconds + (lesson.videoAsset?.durationSeconds || lesson.durationSeconds), 0) / 60);
}
