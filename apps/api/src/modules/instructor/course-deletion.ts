import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UserRole } from '@bosla/db';
import type { PrismaService } from '../../core/prisma.service';

export function deleteUnusedCourse(
  prisma: PrismaService,
  courseId: string,
  actor: { id: string; role: UserRole; isAdmin: boolean; ip?: string },
) {
  return prisma.$transaction(async (tx) => {
    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: {
        instructorId: true, slug: true,
        _count: { select: {
          enrollments: true, certificates: true, learningPathLinks: true, diplomaLinks: true,
          planCourseAssignments: true, directPurchases: true, orderItems: true, commissions: true,
          payments: true, expenses: true, reviews: true, lessonProgress: true, competencyRequests: true,
          trainingCohorts: true, trainingSessions: true, communityPosts: true, subscriberQuestions: true,
          assignments: true, waitlistEntries: true,
        } },
      },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!actor.isAdmin && actor.id !== course.instructorId) {
      throw new ForbiddenException('يمكنك حذف كورساتك فقط');
    }
    if (Object.values(course._count).some((count) => count > 0)) {
      throw new BadRequestException(
        'لا يمكن حذف كورس مرتبط بمتدربين أو سجلات تعلّم أو معاملات مالية أو برامج تدريبية. يمكن للإدارة إيقاف نشره أو أرشفته.',
      );
    }
    await tx.course.update({
      where: { id: courseId },
      data: { draftVersionId: null, publishedVersionId: null },
    });
    await tx.editorialReviewLog.deleteMany({ where: { courseId } });
    await tx.courseVersion.deleteMany({ where: { courseId } });
    await tx.course.delete({ where: { id: courseId } });
    await tx.auditLog.create({ data: {
      actorId: actor.id, actorRole: actor.role, ipAddress: actor.ip,
      action: actor.isAdmin ? 'ADMIN_COURSE_DELETED' : 'INSTRUCTOR_COURSE_DELETED',
      entityType: 'Course', entityId: courseId, metadata: { slug: course.slug },
    } });
    return { deleted: true, id: courseId };
  }, { isolationLevel: 'Serializable' });
}
