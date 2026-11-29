import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  normalizePhoneToE164,
  organizationBulkEnrollSchema,
  organizationContractCreateSchema,
  organizationCreateSchema,
  organizationMemberAssignSchema,
  piastersToDecimalString,
  toPiasters,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import { assertCourseCapacityForEnrollmentTx } from '../../core/course-entitlement.helper';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async assertOrgAccess(user: AuthenticatedContextUser, organizationId: string) {
    if (
      user.permissions.includes('b2b.manage') ||
      user.roles.includes('ADMIN') ||
      user.roles.includes('SUPER_ADMIN')
    ) {
      return;
    }
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });
    if (!membership || membership.orgRole !== 'ORG_ADMIN') {
      throw new ForbiddenException('لا تملك صلاحية إدارة هذه المؤسسة');
    }
  }

  async listOrganizations(user: AuthenticatedContextUser) {
    const canSeeAll =
      user.permissions.includes('b2b.manage') ||
      user.roles.includes('ADMIN') ||
      user.roles.includes('SUPER_ADMIN');

    return this.prisma.organization.findMany({
      where: canSeeAll
        ? undefined
        : {
            members: {
              some: { userId: user.id, orgRole: 'ORG_ADMIN' },
            },
          },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: true, cohorts: true, contracts: true } },
      },
    });
  }

  async createOrganization(actor: AuthenticatedContextUser, body: unknown, ipAddress?: string) {
    const parsed = organizationCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات المؤسسة غير صالحة');
    }

    const d = parsed.data;
    const contactPhone = normalizePhoneToE164(d.contactPhone, '+20');
    if (!contactPhone) {
      throw new BadRequestException('رقم هاتف التواصل غير صالح');
    }
    const saved = await this.prisma.organization.create({
      data: {
        nameAr: d.nameAr,
        type: d.type,
        taxNumber: d.taxNumber ?? null,
        contactNameAr: d.contactNameAr,
        contactPhone,
        contactEmail: d.contactEmail ?? null,
        seatCapacity: d.seatCapacity,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORGANIZATION_CREATED',
      entityType: 'Organization',
      entityId: saved.id,
      metadata: { nameAr: saved.nameAr, type: saved.type, seatCapacity: saved.seatCapacity },
      ipAddress,
    });

    return saved;
  }

  async getOrganizationDashboard(user: AuthenticatedContextUser, organizationId: string) {
    await this.assertOrgAccess(user, organizationId);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        cohorts: {
          orderBy: { startsAt: 'desc' },
          include: {
            course: { select: { id: true, slug: true, publishedVersion: { select: { titleAr: true } } } },
            _count: { select: { enrollments: true, sessions: true } },
          },
        },
        contracts: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!org) throw new NotFoundException('المؤسسة غير موجودة');

    const orgCourseIds = Array.from(
      new Set([
        ...org.contracts.flatMap((c) => c.assignedCourseIds),
        ...org.cohorts.map((c) => c.courseId),
      ]),
    );
    const orgCohortIds = org.cohorts.map((c) => c.id);

    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phoneE164: true,
          },
        },
      },
    });

    const memberIds = members.map((m) => m.userId);
    const [
      scopedEnrollments,
      scopedCertificates,
      scopedAttendance,
      progressRows,
      certificatesCount,
      attendanceSummary,
    ] = await Promise.all([
      memberIds.length > 0 && orgCourseIds.length > 0
        ? this.prisma.courseEnrollment.groupBy({
            by: ['userId'],
            where: {
              userId: { in: memberIds },
              courseId: { in: orgCourseIds },
              source: 'B2B_ORG_ENROLLMENT',
            },
            _count: true,
          })
        : [],
      memberIds.length > 0 && orgCourseIds.length > 0
        ? this.prisma.certificate.groupBy({
            by: ['userId'],
            where: {
              userId: { in: memberIds },
              courseId: { in: orgCourseIds },
              revokedAt: null,
            },
            _count: true,
          })
        : [],
      memberIds.length > 0 && orgCohortIds.length > 0
        ? this.prisma.attendanceRecord.groupBy({
            by: ['userId'],
            where: {
              userId: { in: memberIds },
              status: 'PRESENT',
              session: { cohortId: { in: orgCohortIds } },
            },
            _count: true,
          })
        : [],
      memberIds.length > 0 && orgCourseIds.length > 0
        ? this.prisma.lessonProgress.findMany({
            where: { userId: { in: memberIds }, courseId: { in: orgCourseIds } },
            select: { userId: true, progressPercent: true, isCompleted: true },
          })
        : [],
      memberIds.length > 0 && orgCourseIds.length > 0
        ? this.prisma.certificate.count({
            where: {
              userId: { in: memberIds },
              courseId: { in: orgCourseIds },
              revokedAt: null,
            },
          })
        : 0,
      memberIds.length > 0 && orgCohortIds.length > 0
        ? this.prisma.attendanceRecord.groupBy({
            by: ['status'],
            where: {
              userId: { in: memberIds },
              session: { cohortId: { in: orgCohortIds } },
            },
            _count: true,
          })
        : [],
    ]);

    const enrollmentCountMap = new Map(scopedEnrollments.map((e) => [e.userId, e._count]));
    const certCountMap = new Map(scopedCertificates.map((c) => [c.userId, c._count]));
    const attCountMap = new Map(scopedAttendance.map((a) => [a.userId, a._count]));

    const avgProgress =
      progressRows.length > 0
        ? Math.round(
            progressRows.reduce((s, p) => s + p.progressPercent, 0) / progressRows.length,
          )
        : 0;

    return {
      organization: {
        ...org,
        members: members.map((m) => ({
          ...m,
          user: {
            ...m.user,
            _count: {
              courseEnrollments: enrollmentCountMap.get(m.userId) ?? 0,
              certificates: certCountMap.get(m.userId) ?? 0,
              attendanceRecords: attCountMap.get(m.userId) ?? 0,
            },
          },
        })),
      },
      impactReport: {
        seatCapacity: org.seatCapacity,
        usedSeats: members.length,
        availableSeats: Math.max(0, org.seatCapacity - members.length),
        averageLessonProgressPercent: avgProgress,
        completedLessonsCount: progressRows.filter((p) => p.isCompleted).length,
        issuedCertificatesCount: certificatesCount,
        attendanceBreakdown: Object.fromEntries(
          attendanceSummary.map((a) => [a.status, a._count]),
        ),
      },
    };
  }

  async assignMember(
    actor: AuthenticatedContextUser,
    organizationId: string,
    body: unknown,
    ipAddress?: string,
  ) {
    await this.assertOrgAccess(actor, organizationId);
    const parsed = organizationMemberAssignSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات العضو غير صالحة');
    }

    const isPlatformB2bAdmin =
      actor.permissions.includes('b2b.manage') ||
      actor.roles.includes('ADMIN') ||
      actor.roles.includes('SUPER_ADMIN');
    if (!isPlatformB2bAdmin && parsed.data.orgRole !== 'LEARNER') {
      throw new ForbiddenException('لا يمكن لمسؤول المؤسسة ترقية عضو آخر لدور إداري');
    }

    const rawIdOrIdent = (parsed.data.userId || parsed.data.identifier || '').trim();
    const normalizedPhone = normalizePhoneToE164(rawIdOrIdent, '+20');
    const targetUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          { id: rawIdOrIdent },
          { email: { equals: rawIdOrIdent, mode: 'insensitive' } },
          ...(normalizedPhone ? [{ phoneE164: normalizedPhone }] : []),
        ],
      },
      select: { id: true, status: true },
    });
    if (!targetUser || targetUser.status !== 'ACTIVE') {
      throw new NotFoundException('المستخدم المطلوب إضافته لمقاعد المؤسسة غير موجود أو غير نشط');
    }

    const now = new Date();
    const member = await this.prisma.$transaction(async (tx) => {
      const [lockedOrg] = await tx.$queryRaw<
        Array<{ id: string; seatCapacity: number; isActive: boolean }>
      >`SELECT id, "seatCapacity", "isActive" FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
      if (!lockedOrg) {
        throw new NotFoundException('المؤسسة غير موجودة');
      }
      if (!lockedOrg.isActive) {
        throw new ForbiddenException('حساب المؤسسة موقوف حالياً');
      }

      const existing = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: targetUser.id,
          },
        },
      });
      if (!existing) {
        const usedSeats = await tx.organizationMember.count({
          where: { organizationId },
        });
        if (usedSeats >= lockedOrg.seatCapacity) {
          throw new BadRequestException('تم استنفاد جميع المقاعد المخصصة لهذه المؤسسة');
        }
      }

      const upserted = await tx.organizationMember.upsert({
        where: {
          organizationId_userId: {
            organizationId,
            userId: targetUser.id,
          },
        },
        update: {
          orgRole: parsed.data.orgRole,
          departmentAr: parsed.data.departmentAr ?? null,
        },
        create: {
          organizationId,
          userId: targetUser.id,
          orgRole: parsed.data.orgRole,
          departmentAr: parsed.data.departmentAr ?? null,
        },
      });

      // Automatically grant active contracted courses via institutional CourseEnrollment ONLY (zero fake DirectPurchase)
      const activeContracts = await tx.organizationContract.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gte: now } }],
        },
        select: { assignedCourseIds: true },
      });
      const contractedCourseIds = Array.from(
        new Set(activeContracts.flatMap((c) => c.assignedCourseIds)),
      );
      for (const courseId of contractedCourseIds) {
        const existingEnrollment = await tx.courseEnrollment.findUnique({
          where: { userId_courseId: { userId: targetUser.id, courseId } },
          select: { id: true, source: true },
        });
        if (!existingEnrollment) {
          await tx.courseEnrollment.create({
            data: {
              userId: targetUser.id,
              courseId,
              source: 'B2B_ORG_ENROLLMENT',
              startedAt: now,
            },
          });
        } else if (
          existingEnrollment.source !== 'DIRECT_ORDER' &&
          existingEnrollment.source !== 'ADMIN_GRANTED' &&
          existingEnrollment.source !== 'B2B_ORG_ENROLLMENT'
        ) {
          await tx.courseEnrollment.update({
            where: { id: existingEnrollment.id },
            data: { source: 'B2B_ORG_ENROLLMENT' },
          });
        }
      }

      return upserted;
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORGANIZATION_MEMBER_ASSIGNED',
      entityType: 'Organization',
      entityId: organizationId,
      metadata: { targetUserId: targetUser.id, orgRole: parsed.data.orgRole },
      ipAddress,
    });

    return member;
  }

  async revokeMember(
    actor: AuthenticatedContextUser,
    organizationId: string,
    targetUserId: string,
    ipAddress?: string,
  ) {
    await this.assertOrgAccess(actor, organizationId);

    await this.prisma.$transaction(async (tx) => {
      const [lockedOrg] = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
      if (!lockedOrg) {
        throw new NotFoundException('المؤسسة غير موجودة');
      }

      const existing = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId,
            userId: targetUserId,
          },
        },
      });
      if (!existing) {
        throw new NotFoundException('المتدرب غير مسجل ضمن مقاعد هذه المؤسسة');
      }

      const [contracts, cohorts, b2bEnrollments] = await Promise.all([
        tx.organizationContract.findMany({
          where: { organizationId },
          select: { assignedCourseIds: true },
        }),
        tx.trainingCohort.findMany({
          where: { organizationId },
          select: { id: true, courseId: true },
        }),
        tx.courseEnrollment.findMany({
          where: { userId: targetUserId, source: 'B2B_ORG_ENROLLMENT' },
          select: { courseId: true },
        }),
      ]);

      const cohortIds = cohorts.map((c) => c.id);
      if (cohortIds.length > 0) {
        await tx.cohortEnrollment.deleteMany({
          where: { userId: targetUserId, cohortId: { in: cohortIds } },
        });
      }

      const candidateCourseIds = Array.from(
        new Set([
          ...contracts.flatMap((c) => c.assignedCourseIds),
          ...cohorts.map((c) => c.courseId),
          ...b2bEnrollments.map((e) => e.courseId),
        ]),
      );

      if (candidateCourseIds.length > 0) {
        // Keep any remaining entitlement if user also belongs to another active org with the same contracted course
        const otherActiveOrgs = await tx.organizationMember.findMany({
          where: {
            userId: targetUserId,
            organizationId: { not: organizationId },
            organization: { isActive: true },
          },
          include: {
            organization: {
              include: {
                contracts: {
                  where: { status: 'ACTIVE' },
                  select: { assignedCourseIds: true },
                },
              },
            },
          },
        });
        const stillCoveredElsewhere = new Set(
          otherActiveOrgs.flatMap((om) => om.organization.contracts.flatMap((c) => c.assignedCourseIds)),
        );
        const toDeleteCourseIds = candidateCourseIds.filter((cid) => !stillCoveredElsewhere.has(cid));
        if (toDeleteCourseIds.length > 0) {
          await tx.courseEnrollment.deleteMany({
            where: {
              userId: targetUserId,
              courseId: { in: toDeleteCourseIds },
              source: 'B2B_ORG_ENROLLMENT',
            },
          });
        }
      }

      await tx.organizationMember.delete({
        where: {
          organizationId_userId: {
            organizationId,
            userId: targetUserId,
          },
        },
      });
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORGANIZATION_MEMBER_REVOKED',
      entityType: 'Organization',
      entityId: organizationId,
      metadata: { targetUserId },
      ipAddress,
    });

    return { revoked: true, organizationId, userId: targetUserId };
  }

  async createCohort(
    actor: AuthenticatedContextUser,
    organizationId: string,
    body: { courseId: string; titleAr: string; startsAt: string; endsAt: string; maxSeats?: number },
  ) {
    await this.assertOrgAccess(actor, organizationId);
    if (!body?.courseId || !body?.titleAr?.trim()) {
      throw new BadRequestException('معرف الكورس وعنوان الدفعة مطلوبان');
    }

    const now = new Date();
    const activeContract = await this.prisma.organizationContract.findFirst({
      where: {
        organizationId,
        status: 'ACTIVE',
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gte: now } }],
        assignedCourseIds: { has: body.courseId },
      },
      select: { id: true },
    });
    if (!activeContract) {
      throw new ForbiddenException('لا يمكن إنشاء دفعة تدريبية لكورس غير مشمول بعقد مؤسسي فعال');
    }

    return this.prisma.trainingCohort.create({
      data: {
        courseId: body.courseId,
        organizationId,
        titleAr: body.titleAr.trim(),
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        maxSeats: Number(body.maxSeats ?? 30),
      },
    });
  }

  async bulkEnrollMembers(
    actor: AuthenticatedContextUser,
    organizationId: string,
    body: unknown,
    ipAddress?: string,
  ) {
    await this.assertOrgAccess(actor, organizationId);
    const parsed = organizationBulkEnrollSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات التسجيل الجماعي غير صالحة');
    }

    const { courseId, cohortId, userIds } = parsed.data;
    const requestedUserIds = Array.from(new Set(userIds));
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const [lockedOrg] = await tx.$queryRaw<
        Array<{ id: string; seatCapacity: number; isActive: boolean }>
      >`SELECT id, "seatCapacity", "isActive" FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
      if (!lockedOrg) {
        throw new NotFoundException('المؤسسة غير موجودة');
      }
      if (!lockedOrg.isActive) {
        throw new ForbiddenException('حساب المؤسسة موقوف حالياً');
      }

      const activeContract = await tx.organizationContract.findFirst({
        where: {
          organizationId,
          status: 'ACTIVE',
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gte: now } }],
          assignedCourseIds: { has: courseId },
        },
        select: { id: true, contractNumber: true },
      });
      if (!activeContract) {
        throw new ForbiddenException(
          'هذا الكورس غير مشمول ضمن عقد مؤسسي فعال لهذه المؤسسة',
        );
      }

      const course = await tx.course.findUnique({
        where: { id: courseId },
        select: { id: true, status: true, publishedVersionId: true },
      });
      if (!course || !course.publishedVersionId || course.status === 'ARCHIVED') {
        throw new BadRequestException('الكورس المطلوب غير متاح للتسجيل المؤسسي حالياً');
      }

      let lockedCohort: { id: string; maxSeats: number; courseId: string; organizationId: string | null } | null = null;
      if (cohortId) {
        const [cohortRow] = await tx.$queryRaw<
          Array<{ id: string; maxSeats: number; courseId: string; organizationId: string | null; isActive: boolean }>
        >`SELECT id, "maxSeats", "courseId", "organizationId", "isActive" FROM "TrainingCohort" WHERE id = ${cohortId} FOR UPDATE`;
        if (
          !cohortRow ||
          !cohortRow.isActive ||
          cohortRow.organizationId !== organizationId ||
          cohortRow.courseId !== courseId
        ) {
          throw new ForbiddenException('الدفعة التدريبية المحددة غير تابعة لهذه المؤسسة أو الكورس');
        }
        lockedCohort = cohortRow;
      }

      const members = await tx.organizationMember.findMany({
        where: { organizationId, userId: { in: requestedUserIds } },
        select: { userId: true },
      });
      const memberSet = new Set(members.map((m) => m.userId));
      const allowedUserIds = requestedUserIds.filter((uid) => memberSet.has(uid));
      if (allowedUserIds.length !== requestedUserIds.length || allowedUserIds.length === 0) {
        throw new BadRequestException('جميع المستخدمين يجب أن يكونوا مسجلين ضمن مقاعد هذه المؤسسة');
      }

      const existingCourseEnrollments = await tx.courseEnrollment.findMany({
        where: { userId: { in: allowedUserIds }, courseId },
        select: { userId: true },
      });
      const alreadyEnrolledSet = new Set(existingCourseEnrollments.map((e) => e.userId));
      const newlyEnrolledUserIds = allowedUserIds.filter((uid) => !alreadyEnrolledSet.has(uid));

      // Lock/count organization-level B2B seats for this course against organization.seatCapacity
      const currentOrgCourseSeatsUsed = await tx.courseEnrollment.count({
        where: {
          courseId,
          source: 'B2B_ORG_ENROLLMENT',
          user: { orgMemberships: { some: { organizationId } } },
        },
      });
      if (currentOrgCourseSeatsUsed + newlyEnrolledUserIds.length > lockedOrg.seatCapacity) {
        throw new BadRequestException('تم تجاوز الحد الأقصى للمقاعد المتاحة في عقد المؤسسة');
      }

      if (lockedCohort) {
        const existingCohortMembers = await tx.cohortEnrollment.findMany({
          where: { cohortId: lockedCohort.id, userId: { in: allowedUserIds }, status: 'ACTIVE' },
          select: { userId: true },
        });
        const existingCohortSet = new Set(existingCohortMembers.map((ce) => ce.userId));
        const newCohortAdditions = allowedUserIds.filter((uid) => !existingCohortSet.has(uid));
        const currentCohortCount = await tx.cohortEnrollment.count({
          where: { cohortId: lockedCohort.id, status: 'ACTIVE' },
        });
        if (currentCohortCount + newCohortAdditions.length > lockedCohort.maxSeats) {
          throw new BadRequestException('اكتملت مقاعد هذه الدفعة التدريبية');
        }
      }

      for (const uid of newlyEnrolledUserIds) {
        await assertCourseCapacityForEnrollmentTx(tx, { courseId, userId: uid });
        await tx.courseEnrollment.create({
          data: {
            userId: uid,
            courseId,
            source: 'B2B_ORG_ENROLLMENT',
            startedAt: now,
          },
        });
      }

      if (cohortId) {
        for (const uid of allowedUserIds) {
          const existingCe = await tx.cohortEnrollment.findUnique({
            where: { cohortId_userId: { cohortId, userId: uid } },
            select: { id: true, status: true },
          });
          if (!existingCe) {
            await tx.cohortEnrollment.create({
              data: { cohortId, userId: uid, enrolledById: actor.id, status: 'ACTIVE' },
            });
          } else if (existingCe.status !== 'ACTIVE') {
            await tx.cohortEnrollment.update({
              where: { id: existingCe.id },
              data: { status: 'ACTIVE', enrolledById: actor.id },
            });
          }
        }
      }

      return {
        contractNumber: activeContract.contractNumber,
        enrolledCount: newlyEnrolledUserIds.length,
        alreadyEnrolledCount: allowedUserIds.length - newlyEnrolledUserIds.length,
        userIds: newlyEnrolledUserIds,
      };
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORGANIZATION_BULK_ENROLLED',
      entityType: 'Organization',
      entityId: organizationId,
      metadata: {
        courseId,
        cohortId: cohortId ?? null,
        contractNumber: result.contractNumber,
        enrolledCount: result.enrolledCount,
        alreadyEnrolledCount: result.alreadyEnrolledCount,
      },
      ipAddress,
    });

    return {
      enrolledCount: result.enrolledCount,
      alreadyEnrolledCount: result.alreadyEnrolledCount,
      userIds: result.userIds,
    };
  }

  async createContract(actor: AuthenticatedContextUser, body: unknown, ipAddress?: string) {
    const parsed = organizationContractCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات العقد المؤسسي غير صالحة');
    }

    const d = parsed.data;
    const contractNumber = `B2B-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;

    const saved = await this.prisma.organizationContract.create({
      data: {
        organizationId: d.organizationId,
        contractNumber,
        titleAr: d.titleAr,
        quotationAmount: piastersToDecimalString(toPiasters(d.quotationAmountEgp)),
        discountPercent: d.discountPercent.toFixed(2),
        validFrom: new Date(d.validFrom),
        validTo: d.validTo ? new Date(d.validTo) : null,
        assignedCourseIds: d.assignedCourseIds,
        createdById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORGANIZATION_CONTRACT_CREATED',
      entityType: 'OrganizationContract',
      entityId: saved.id,
      metadata: {
        organizationId: d.organizationId,
        contractNumber,
        quotationAmountEgp: d.quotationAmountEgp,
      },
      ipAddress,
    });

    return saved;
  }
}
