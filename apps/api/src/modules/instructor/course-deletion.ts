import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { UserRole } from '@bosla/db';
import type { PrismaService } from '../../core/prisma.service';

// A removed course has no active version pointers. A normal archive keeps its versions linked.
export const removedCourse = { status: 'ARCHIVED', draftVersionId: null, publishedVersionId: null } as const;
export type CourseRemovalConfirmation = { courseId?: string; slug?: string };

export function deleteUnusedCourse(
  prisma: PrismaService,
  courseId: string,
  actor: { id: string; role: UserRole; isAdmin: boolean; ip?: string; confirmation?: CourseRemovalConfirmation },
) {
  return prisma.$transaction(async (tx) => {
    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: {
        instructorId: true, slug: true, status: true, publishedVersionId: true, draftVersionId: true,
        _count: { select: {
          enrollments: true, certificates: true, learningPathLinks: true, diplomaLinks: true,
          planCourseAssignments: true, directPurchases: true, orderItems: true, commissions: true,
          payments: true, expenses: true, reviews: true, lessonProgress: true, competencyRequests: true,
          trainingCohorts: true, trainingSessions: true, communityPosts: true, subscriberQuestions: true,
          assignments: true, waitlistEntries: true, instructorAssignments: { where: { instructorId: { not: actor.id } } },
        } },
      },
    });
    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) throw new NotFoundException('الكورس غير موجود');
    if (!actor.isAdmin && actor.id !== course.instructorId) {
      throw new ForbiddenException('يمكنك حذف كورساتك فقط');
    }
    if (actor.isAdmin && (actor.confirmation?.courseId !== courseId || actor.confirmation.slug !== course.slug)) {
      throw new BadRequestException('راجع بيانات الكورس وأكّد الحذف مرة أخرى');
    }
    const retained = Object.entries(course._count).some(([key, count]) => key !== 'instructorAssignments' && count > 0);
    if (!actor.isAdmin && course._count.instructorAssignments > 0) {
      throw new BadRequestException('الكورس فيه مدربين مشاركين. الحذف متاح للمدير فقط.');
    }
    if (!actor.isAdmin && retained) {
      throw new BadRequestException(
        'لا يمكن حذف كورس مرتبط بمتدربين أو سجلات تعلّم أو معاملات مالية أو برامج تدريبية. يمكن للإدارة إيقاف نشره أو أرشفته.',
      );
    }
    if (retained) {
      await tx.courseVersion.updateMany({ where: { courseId }, data: { status: 'ARCHIVED' } });
      await tx.course.update({
        where: { id: courseId },
        data: { ...removedCourse, scheduledPublishAt: null, unpublishedAt: new Date(), featuredOrder: null },
      });
    } else {
      await tx.course.update({
        where: { id: courseId },
        data: { draftVersionId: null, publishedVersionId: null },
      });
      await tx.editorialReviewLog.deleteMany({ where: { courseId } });
      await tx.courseVersion.deleteMany({ where: { courseId } });
      await tx.course.delete({ where: { id: courseId } });
    }
    await tx.auditLog.create({ data: {
      actorId: actor.id, actorRole: actor.role, ipAddress: actor.ip,
      action: actor.isAdmin ? 'ADMIN_COURSE_DELETED' : 'INSTRUCTOR_COURSE_DELETED',
      entityType: 'Course', entityId: courseId, metadata: { slug: course.slug, retained, publishedVersionId: course.publishedVersionId, draftVersionId: course.draftVersionId },
    } });
    return { deleted: true, id: courseId, retained };
  }, { isolationLevel: 'Serializable' });
}
