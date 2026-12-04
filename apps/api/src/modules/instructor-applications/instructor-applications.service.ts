import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  instructorApplicationSchema,
  reviewInstructorApplicationSchema,
  ROLE_METADATA,
  type InstructorApplicationStatusCode,
} from '@bosla/shared';
import type { InstructorApplicationStatus, UserRole } from '@bosla/db';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';

export function isExactSuperAdminUser(
  user?: Pick<AuthenticatedContextUser, 'role' | 'roles'> | null,
): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  return Array.isArray(user.roles) && user.roles.includes('SUPER_ADMIN');
}

@Injectable()
export class InstructorApplicationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private assertExactSuperAdmin(user: AuthenticatedContextUser) {
    if (!isExactSuperAdminUser(user)) {
      throw new ForbiddenException('هذا الإجراء متاح للمدير الأعلى (SUPER_ADMIN) فقط');
    }
  }

  private async userHasInstructorAccess(
    userId: string,
    primaryRole: UserRole,
    roles?: readonly string[],
  ): Promise<boolean> {
    if (primaryRole === 'INSTRUCTOR' || (roles && roles.includes('INSTRUCTOR'))) {
      return true;
    }
    const assigned = await this.prisma.userRoleAssignment.findFirst({
      where: {
        userId,
        role: { code: 'INSTRUCTOR' },
      },
      select: { id: true },
    });
    return Boolean(assigned);
  }

  private formatApplicationRecord(app: any) {
    if (!app) return null;
    return {
      id: app.id,
      userId: app.userId,
      professionalBio: app.professionalBio,
      academicQualifications: app.academicQualifications,
      trainingExperience: app.trainingExperience,
      fieldExperience: app.fieldExperience,
      status: app.status as InstructorApplicationStatusCode,
      submittedAt: app.submittedAt,
      rejectionReason: app.rejectionReason,
      reviewedAt: app.reviewedAt,
      revisionCount: app.revisionCount,
      version: app.version,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      user: app.user
        ? {
            id: app.user.id,
            fullName: app.user.fullName,
            email: app.user.email,
            phoneE164: app.user.phoneE164,
            role: app.user.role,
            status: app.user.status,
            avatarUrl: app.user.avatarUrl ?? null,
            createdAt: app.user.createdAt,
          }
        : undefined,
      reviewedBy: app.reviewedBy
        ? {
            id: app.reviewedBy.id,
            fullName: app.reviewedBy.fullName,
            role: app.reviewedBy.role,
          }
        : null,
      decisions: Array.isArray(app.decisions)
        ? app.decisions.map((d: any) => ({
            id: d.id,
            action: d.action,
            reason: d.reason,
            snapshotJson: d.snapshotJson ?? null,
            createdAt: d.createdAt,
            actor: d.actor
              ? {
                  id: d.actor.id,
                  fullName: d.actor.fullName,
                  role: d.actor.role,
                }
              : null,
          }))
        : [],
    };
  }

  async getMyApplication(user: AuthenticatedContextUser) {
    const [account, latest, isAlreadyInstructor] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          fullName: true,
          email: true,
          phoneE164: true,
          role: true,
          status: true,
          emailVerifiedAt: true,
          phoneVerifiedAt: true,
        },
      }),
      this.prisma.instructorApplication.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        include: {
          reviewedBy: { select: { id: true, fullName: true, role: true } },
          decisions: {
            orderBy: { createdAt: 'desc' },
            include: {
              actor: { select: { id: true, fullName: true, role: true } },
            },
          },
        },
      }),
      this.userHasInstructorAccess(user.id, user.role, user.roles),
    ]);

    if (!account) {
      throw new NotFoundException('تعذر العثور على بيانات الحساب');
    }

    return {
      user: {
        ...account,
        roles: user.roles,
      },
      isAlreadyInstructor,
      application: this.formatApplicationRecord(latest),
    };
  }

  private async notifySuperAdminsOfApplication(params: {
    applicationId: string;
    revisionCount: number;
    applicantName: string;
    isResubmission: boolean;
  }) {
    const superAdmins = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { role: 'SUPER_ADMIN' },
          {
            assignedUserRoles: {
              some: {
                role: { code: 'SUPER_ADMIN' },
              },
            },
          },
        ],
      },
      select: { id: true },
    });

    if (superAdmins.length === 0) return;

    const actionUrl = `/admin/instructors/applications?applicationId=${encodeURIComponent(
      params.applicationId,
    )}`;

    await this.prisma.notification.createMany({
      data: superAdmins.map((admin) => ({
        userId: admin.id,
        type: 'INSTRUCTOR_APPLICATION_RECEIVED',
        titleAr: params.isResubmission
          ? 'إعادة تقديم طلب انضمام مدرب'
          : 'طلب انضمام مدرب جديد',
        titleEn: params.isResubmission
          ? 'Resubmitted Instructor Application'
          : 'New Instructor Application',
        bodyAr: params.isResubmission
          ? `أعاد ${params.applicantName} تعديل وإرسال طلب الانضمام كمدرب للمراجعة.`
          : `تقدّم ${params.applicantName} بطلب للانضمام كمدرب على المنصة وبانتظار مراجعتك.`,
        bodyEn: params.isResubmission
          ? `${params.applicantName} updated and resubmitted an instructor application for review.`
          : `${params.applicantName} submitted a new application to join as an instructor.`,
        actionUrl,
        dedupKey: `inst_app_received:${params.applicationId}:rev:${params.revisionCount}:${admin.id}`,
      })),
      skipDuplicates: true,
    });
  }

  async submitMyApplication(
    user: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = instructorApplicationSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'يرجى استكمال الحقول المطلوبة بشكل صحيح',
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const alreadyInstructor = await this.userHasInstructorAccess(
      user.id,
      user.role,
      user.roles,
    );
    if (alreadyInstructor) {
      throw new ConflictException({
        code: 'ALREADY_INSTRUCTOR',
        message: 'حسابك يمتلك صلاحيات المدرب المعتمدة بالفعل',
      });
    }

    const snapshotPayload = {
      professionalBio: parsed.data.professionalBio,
      academicQualifications: parsed.data.academicQualifications,
      trainingExperience: parsed.data.trainingExperience,
      fieldExperience: parsed.data.fieldExperience,
    };

    const now = new Date();
    let resultApp: any;
    let isResubmission = false;

    try {
      resultApp = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.instructorApplication.findFirst({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
        });

        if (existing?.status === 'PENDING') {
          throw new ConflictException({
            code: 'INSTRUCTOR_APPLICATION_ALREADY_PENDING',
            message: 'لديك طلب انضمام قيد المراجعة بالفعل لدى المدير الأعلى',
            applicationId: existing.id,
            submittedAt: existing.submittedAt,
          });
        }

        if (existing?.status === 'APPROVED') {
          throw new ConflictException({
            code: 'ALREADY_INSTRUCTOR',
            message: 'تمت الموافقة على طلبك بالفعل ويمكنك الدخول إلى لوحة المدرب',
          });
        }

        if (existing && existing.status === 'REJECTED') {
          isResubmission = true;
          const updated = await tx.instructorApplication.update({
            where: { id: existing.id },
            data: {
              ...snapshotPayload,
              status: 'PENDING',
              submittedAt: now,
              rejectionReason: null,
              reviewedById: null,
              reviewedAt: null,
              revisionCount: { increment: 1 },
              version: { increment: 1 },
            },
          });

          await tx.instructorApplicationDecision.create({
            data: {
              applicationId: updated.id,
              action: 'RESUBMITTED',
              actorId: user.id,
              reason: null,
              snapshotJson: snapshotPayload,
            },
          });

          return tx.instructorApplication.findUniqueOrThrow({
            where: { id: updated.id },
            include: {
              reviewedBy: { select: { id: true, fullName: true, role: true } },
              decisions: {
                orderBy: { createdAt: 'desc' },
                include: {
                  actor: { select: { id: true, fullName: true, role: true } },
                },
              },
            },
          });
        }

        const created = await tx.instructorApplication.create({
          data: {
            userId: user.id,
            ...snapshotPayload,
            status: 'PENDING',
            submittedAt: now,
          },
        });

        await tx.instructorApplicationDecision.create({
          data: {
            applicationId: created.id,
            action: 'SUBMITTED',
            actorId: user.id,
            reason: null,
            snapshotJson: snapshotPayload,
          },
        });

        return tx.instructorApplication.findUniqueOrThrow({
          where: { id: created.id },
          include: {
            reviewedBy: { select: { id: true, fullName: true, role: true } },
            decisions: {
              orderBy: { createdAt: 'desc' },
              include: {
                actor: { select: { id: true, fullName: true, role: true } },
              },
            },
          },
        });
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException({
          code: 'INSTRUCTOR_APPLICATION_ALREADY_PENDING',
          message: 'لديك طلب انضمام قيد المراجعة بالفعل لدى المدير الأعلى',
        });
      }
      throw err;
    }

    await this.notifySuperAdminsOfApplication({
      applicationId: resultApp.id,
      revisionCount: resultApp.revisionCount,
      applicantName: user.fullName,
      isResubmission,
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: isResubmission
        ? 'INSTRUCTOR_APPLICATION_RESUBMITTED'
        : 'INSTRUCTOR_APPLICATION_SUBMITTED',
      entityType: 'InstructorApplication',
      entityId: resultApp.id,
      metadata: {
        revisionCount: resultApp.revisionCount,
      },
      ipAddress,
    });

    return {
      application: this.formatApplicationRecord(resultApp),
      messageAr: 'تم إرسال طلبك للمدير الأعلى للمراجعة',
      messageEn: 'Your application has been sent to the Super Admin for review',
    };
  }

  private async getCounts() {
    const grouped = await this.prisma.instructorApplication.groupBy({
      by: ['status'],
      _count: { id: true },
    });
    const map = Object.fromEntries(grouped.map((g) => [g.status, g._count.id]));
    const pending = Number(map.PENDING ?? 0);
    const approved = Number(map.APPROVED ?? 0);
    const rejected = Number(map.REJECTED ?? 0);
    return {
      total: pending + approved + rejected,
      pending,
      approved,
      rejected,
    };
  }

  async getPendingCountForAdmin(actor: AuthenticatedContextUser) {
    this.assertExactSuperAdmin(actor);
    const pendingCount = await this.prisma.instructorApplication.count({
      where: { status: 'PENDING' },
    });
    return { pendingCount };
  }

  async listApplicationsForAdmin(
    actor: AuthenticatedContextUser,
    statusRaw?: string,
  ) {
    this.assertExactSuperAdmin(actor);
    const normalized = (statusRaw || '').trim().toUpperCase();
    const validStatus: InstructorApplicationStatus | undefined =
      normalized === 'PENDING' || normalized === 'APPROVED' || normalized === 'REJECTED'
        ? (normalized as InstructorApplicationStatus)
        : undefined;

    const [rows, counts] = await Promise.all([
      this.prisma.instructorApplication.findMany({
        where: validStatus ? { status: validStatus } : undefined,
        orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phoneE164: true,
              role: true,
              status: true,
              avatarUrl: true,
              createdAt: true,
            },
          },
          reviewedBy: {
            select: { id: true, fullName: true, role: true },
          },
          decisions: {
            orderBy: { createdAt: 'desc' },
            include: {
              actor: { select: { id: true, fullName: true, role: true } },
            },
          },
        },
      }),
      this.getCounts(),
    ]);

    // Put PENDING items first when viewing ALL
    const sorted = validStatus
      ? rows
      : [...rows].sort((a, b) => {
          if (a.status === 'PENDING' && b.status !== 'PENDING') return -1;
          if (a.status !== 'PENDING' && b.status === 'PENDING') return 1;
          return b.submittedAt.getTime() - a.submittedAt.getTime();
        });

    return {
      items: sorted.map((r) => this.formatApplicationRecord(r)),
      counts,
    };
  }

  async getApplicationDetailForAdmin(actor: AuthenticatedContextUser, id: string) {
    this.assertExactSuperAdmin(actor);
    const row = await this.prisma.instructorApplication.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phoneE164: true,
            role: true,
            status: true,
            avatarUrl: true,
            createdAt: true,
          },
        },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
        decisions: {
          orderBy: { createdAt: 'desc' },
          include: {
            actor: { select: { id: true, fullName: true, role: true } },
          },
        },
      },
    });
    if (!row) {
      throw new NotFoundException('طلب الانضمام كمدرب غير موجود');
    }
    return this.formatApplicationRecord(row);
  }

  async reviewApplication(
    actor: AuthenticatedContextUser,
    id: string,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    this.assertExactSuperAdmin(actor);
    const parsed = reviewInstructorApplicationSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'بيانات المراجعة غير صالحة',
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const decision = parsed.data.decision;
    const reason =
      decision === 'REJECTED' ? parsed.data.rejectionReason!.trim() : null;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      // Atomic conditional transition guarantees a single reviewer wins under concurrency
      const claim = await tx.instructorApplication.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: decision,
          rejectionReason: reason,
          reviewedById: actor.id,
          reviewedAt: now,
          version: { increment: 1 },
        },
      });

      if (claim.count === 0) {
        const existing = await tx.instructorApplication.findUnique({
          where: { id },
          include: {
            reviewedBy: { select: { id: true, fullName: true, role: true } },
          },
        });
        if (!existing) {
          throw new NotFoundException('طلب الانضمام كمدرب غير موجود');
        }
        throw new ConflictException({
          code: 'INSTRUCTOR_APPLICATION_ALREADY_REVIEWED',
          message: 'تمت مراجعة هذا الطلب بالفعل واتخاذ قرار بشأنه',
          currentStatus: existing.status,
          reviewedByName: existing.reviewedBy?.fullName ?? null,
          reviewedAt: existing.reviewedAt,
        });
      }

      const appRow = await tx.instructorApplication.findUniqueOrThrow({
        where: { id },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              role: true,
              bioAr: true,
              bioEn: true,
            },
          },
        },
      });

      await tx.instructorApplicationDecision.create({
        data: {
          applicationId: appRow.id,
          action: decision,
          actorId: actor.id,
          reason,
          snapshotJson: {
            professionalBio: appRow.professionalBio,
            academicQualifications: appRow.academicQualifications,
            trainingExperience: appRow.trainingExperience,
            fieldExperience: appRow.fieldExperience,
          },
        },
      });

      if (decision === 'APPROVED') {
        const ensureRoleDef = async (code: UserRole) => {
          const meta = ROLE_METADATA[code];
          return tx.roleDefinition.upsert({
            where: { code },
            update: {},
            create: {
              code,
              nameAr: meta.nameAr,
              descriptionAr: meta.descriptionAr,
              isSystem: true,
            },
          });
        };

        const [instructorRoleDef, currentPrimaryRoleDef] = await Promise.all([
          ensureRoleDef('INSTRUCTOR'),
          ensureRoleDef(appRow.user.role),
        ]);

        // Preserve existing role (e.g. STUDENT) AND grant INSTRUCTOR in the same transaction,
        // without revoking active sessions so a page refresh immediately activates /instructor.
        await tx.userRoleAssignment.upsert({
          where: {
            userId_roleId: {
              userId: appRow.userId,
              roleId: currentPrimaryRoleDef.id,
            },
          },
          update: {},
          create: {
            userId: appRow.userId,
            roleId: currentPrimaryRoleDef.id,
            assignedById: actor.id,
          },
        });

        await tx.userRoleAssignment.upsert({
          where: {
            userId_roleId: {
              userId: appRow.userId,
              roleId: instructorRoleDef.id,
            },
          },
          update: {},
          create: {
            userId: appRow.userId,
            roleId: instructorRoleDef.id,
            assignedById: actor.id,
          },
        });

        await tx.instructorProfile.upsert({
          where: { userId: appRow.userId },
          update: {
            approvalStatus: 'APPROVED',
            reviewedById: actor.id,
            reviewedAt: now,
          },
          create: {
            userId: appRow.userId,
            approvalStatus: 'APPROVED',
            showOnHomepage: true,
            reviewedById: actor.id,
            reviewedAt: now,
          },
        });

        if (!appRow.user.bioAr?.trim()) {
          await tx.user.update({
            where: { id: appRow.userId },
            data: { bioAr: appRow.professionalBio.slice(0, 600) },
          });
        }

        await tx.notification.create({
          data: {
            userId: appRow.userId,
            type: 'INSTRUCTOR_APPLICATION_APPROVED',
            titleAr: 'تمت الموافقة على طلبك كمدرب',
            titleEn: 'Your Instructor Application Was Approved',
            bodyAr:
              'تهانينا! تمت الموافقة على انضمامك كمدرب في أكاديمية بوصلة ويمكنك الآن فتح لوحة المدرب.',
            bodyEn:
              'Congratulations! Your instructor application has been approved. Open your Instructor Portal now.',
            actionUrl: '/instructor',
            dedupKey: `inst_app_approved:${appRow.id}:rev:${appRow.revisionCount}`,
          },
        });
      } else {
        await tx.notification.create({
          data: {
            userId: appRow.userId,
            type: 'INSTRUCTOR_APPLICATION_REJECTED',
            titleAr: 'تمت مراجعة طلبك كمدرب',
            titleEn: 'Instructor Application Reviewed',
            bodyAr: `تعذر قبول طلبك حاليًا. السبب: ${reason}. يمكنك تعديل بيانات طلبك وإعادة تقديمه.`,
            bodyEn: `Your instructor application was declined. Reason: ${reason}. You can edit your details and resubmit.`,
            actionUrl: '/apply-instructor',
            dedupKey: `inst_app_rejected:${appRow.id}:rev:${appRow.revisionCount}`,
          },
        });
      }

      return tx.instructorApplication.findUniqueOrThrow({
        where: { id: appRow.id },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phoneE164: true,
              role: true,
              status: true,
              avatarUrl: true,
              createdAt: true,
            },
          },
          reviewedBy: { select: { id: true, fullName: true, role: true } },
          decisions: {
            orderBy: { createdAt: 'desc' },
            include: {
              actor: { select: { id: true, fullName: true, role: true } },
            },
          },
        },
      });
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: 'SUPER_ADMIN',
      action:
        decision === 'APPROVED'
          ? 'INSTRUCTOR_APPLICATION_APPROVED'
          : 'INSTRUCTOR_APPLICATION_REJECTED',
      entityType: 'InstructorApplication',
      entityId: updated.id,
      metadata: {
        applicantUserId: updated.userId,
        decision,
        ...(reason ? { rejectionReason: reason } : {}),
      },
      ipAddress,
    });

    const counts = await this.getCounts();
    return {
      application: this.formatApplicationRecord(updated),
      counts,
    };
  }
}
