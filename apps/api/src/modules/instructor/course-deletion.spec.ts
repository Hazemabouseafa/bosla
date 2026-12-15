import { InstructorService } from './instructor.service';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../core/prisma.service';
import { deleteUnusedCourse } from './course-deletion';

const owner = { id: 'owner', role: 'INSTRUCTOR', isAdmin: false } as const;

function setup(counts: Record<string, number> = {}) {
  const tx = {
    course: {
      findUnique: vi.fn().mockResolvedValue({ instructorId: 'owner', slug: 'demo', _count: counts }),
      update: vi.fn(), delete: vi.fn(),
    },
    courseVersion: { deleteMany: vi.fn(), updateMany: vi.fn() },
    editorialReviewLog: { deleteMany: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  const prisma = { $transaction: (run: (db: typeof tx) => unknown) => run(tx) } as unknown as PrismaService;
  return { prisma, tx };
}

describe('Course removal', () => {
  it.each([owner, { id: 'admin', role: 'ADMIN', isAdmin: true, confirmation: { courseId: 'demo', slug: 'demo' } } as const])('logs deletion by $role', async (actor) => {
    const { prisma, tx } = setup();
    await expect(deleteUnusedCourse(prisma, 'demo', actor)).resolves.toEqual({ deleted: true, id: 'demo', retained: false });
    expect(tx.course.delete).toHaveBeenCalledWith({ where: { id: 'demo' } });
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ actorId: actor.id, actorRole: actor.role, entityId: 'demo' }),
    });
  });

  it('does not allow another instructor to delete a course', async () => {
    const { prisma, tx } = setup();
    await expect(deleteUnusedCourse(prisma, 'demo', { ...owner, id: 'other' })).rejects.toThrow(ForbiddenException);
    expect(tx.course.update).not.toHaveBeenCalled();
    expect(tx.course.delete).not.toHaveBeenCalled();
  });

  it('requires the admin to confirm the specific course', async () => {
    const { prisma, tx } = setup();
    await expect(deleteUnusedCourse(prisma, 'demo', { id: 'admin', role: 'ADMIN', isAdmin: true })).rejects.toThrow(BadRequestException);
    expect(tx.course.delete).not.toHaveBeenCalled();
  });

  it.each([0, 2])('allows admin removal with co-instructors and %i enrollments', async (enrollments) => {
    const { prisma, tx } = setup({ instructorAssignments: 2, enrollments });
    const result = await deleteUnusedCourse(prisma, 'demo', {
      id: 'admin', role: 'ADMIN', isAdmin: true, confirmation: { courseId: 'demo', slug: 'demo' },
    });
    expect(result.retained).toBe(enrollments > 0);
    expect(tx.course.delete).toHaveBeenCalledTimes(enrollments ? 0 : 1);
    expect(tx.courseVersion.deleteMany).toHaveBeenCalledTimes(enrollments ? 0 : 1);
  });

  it('handles an already deleted course', async () => {
    const { prisma, tx } = setup();
    tx.course.findUnique.mockResolvedValueOnce(null);
    await expect(deleteUnusedCourse(prisma, 'demo', owner)).rejects.toThrow(NotFoundException);
    expect(tx.course.delete).not.toHaveBeenCalled();
  });

  it.each(['instructorAssignments', 'enrollments', 'lessonProgress', 'certificates', 'payments', 'commissions', 'orderItems',
    'trainingCohorts', 'learningPathLinks', 'diplomaLinks', 'planCourseAssignments', 'assignments'])(
    'keeps courses linked to %s intact', async (key) => {
      const { prisma, tx } = setup({ [key]: 1 });
      await expect(deleteUnusedCourse(prisma, 'demo', owner)).rejects.toThrow(BadRequestException);
      expect(tx.course.update).not.toHaveBeenCalled();
      expect(tx.courseVersion.deleteMany).not.toHaveBeenCalled();
      expect(tx.course.delete).not.toHaveBeenCalled();
    },
  );
});

describe('Draft curriculum deletion', () => {
  function fixture() {
    const courseVersion = { id: 'draft', courseId: 'demo' };
    const draft = {
      instructorId: owner.id, draftVersionId: 'draft', draftVersion: courseVersion, publishedVersionId: 'live',
    };
    const section = { id: 'section', courseVersion, sortOrder: 1 };
    const lesson = { id: 'episode', section, sectionId: section.id, sortOrder: 2 };
    const model = (row: object) => ({
      findUnique: vi.fn().mockResolvedValue(row), findMany: vi.fn().mockResolvedValue([row]),
      delete: vi.fn(), updateMany: vi.fn(),
    });
    const tx = {
      course: { findUnique: vi.fn().mockResolvedValue(draft), findUniqueOrThrow: vi.fn().mockResolvedValue(draft) },
      lesson: model(lesson), courseSection: model(section),
      lessonAttachment: { findUnique: vi.fn(), delete: vi.fn(), count: vi.fn() },
    };
    const prisma = { ...tx, $transaction: (run: (db: typeof tx) => unknown) => run(tx) };
    const service = Object.assign(Object.create(InstructorService.prototype), {
      prisma, getCourseDetail: vi.fn().mockResolvedValue(draft),
    }) as InstructorService;
    return { service, tx, draft };
  }

  it('closes the gap only within the affected section', async () => {
    const { service, tx } = fixture();
    await service.deleteDraftLesson(owner.id, 'demo', 'episode');
    expect(tx.lesson.delete).toHaveBeenCalledWith({ where: { id: 'episode' } });
    expect(tx.lesson.updateMany).toHaveBeenCalledWith({
      where: { sectionId: 'section', sortOrder: { gt: 2 } }, data: { sortOrder: { decrement: 1 } },
    });
  });

  it('lets an admin remove a section and reorder its siblings', async () => {
    const { service, tx } = fixture();
    await service.deleteDraftSection('admin', 'demo', 'section', 'ADMIN');
    expect(tx.courseSection.delete).toHaveBeenCalledWith({ where: { id: 'section' } });
    expect(tx.courseSection.updateMany).toHaveBeenCalledWith({
      where: { courseVersionId: 'draft', sortOrder: { gt: 1 } }, data: { sortOrder: { decrement: 1 } },
    });
  });

  it('rejects stale sections and ambiguous matches', async () => {
    const { service, tx, draft } = fixture();
    tx.courseSection.findMany.mockResolvedValueOnce([{}, {}]);
    await expect(service.deleteDraftSection(owner.id, 'demo', 'section')).rejects.toThrow(BadRequestException);
    draft.draftVersionId = 'new';
    await expect(service.deleteDraftSection(owner.id, 'demo', 'section')).rejects.toThrow(BadRequestException);
    expect(tx.courseSection.delete).not.toHaveBeenCalled();
  });

  it('stops when a draft becomes live before deletion', async () => {
    const { service, tx, draft } = fixture();
    tx.course.findUniqueOrThrow.mockResolvedValueOnce({ ...draft, publishedVersionId: 'draft' });
    await expect(service.deleteDraftLesson(owner.id, 'demo', 'episode')).rejects.toThrow(BadRequestException);
    expect(tx.lesson.delete).not.toHaveBeenCalled();
  });

  it('preserves linked files and blocks removal from a published version', async () => {
    const { service, tx, draft } = fixture();
    const courseVersion = { id: 'draft', course: draft };
    tx.lessonAttachment.findUnique.mockResolvedValue({ storageKey: 'shared', lesson: { section: { courseVersion } } });
    tx.lessonAttachment.count.mockResolvedValue(1);
    await service.deleteLessonAttachment(owner.id, 'file');
    draft.publishedVersionId = 'draft';
    await expect(service.deleteLessonAttachment(owner.id, 'file')).rejects.toThrow(BadRequestException);
    expect(tx.lessonAttachment.delete).toHaveBeenCalledTimes(1);
  });
});
