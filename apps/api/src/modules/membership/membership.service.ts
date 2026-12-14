import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  type ElectronicPaymentGatewayKey,
  directItemCheckoutSchema,
  evaluateCourseAccess,
  hasAnyRole,
  isAdminRole,
  membershipCheckoutInitSchema,
  resolvePlanCourseIds,
  type SystemRoleCode,
} from '@bosla/shared';
import type { CertificateTargetType, UserRole } from '@bosla/db';
import { AuditService } from '../../core/audit.service';
import {
  lockAndRedeemCouponInTx,
  previewCouponForSingleTarget,
  releaseCouponRedemptionForPaymentTx,
} from '../../core/coupon-redemption.helper';
import { lockOfflineEventAndCheckCapacity } from '../../core/event-capacity.helper';
import { PrismaService } from '../../core/prisma.service';
import { EasykashClient } from './easykash.client';
import { KashierClient } from './kashier.client';
import { PaymentSettingsService } from './payment-settings.service';
import { PaymobClient } from './paymob.client';
import { Sha7nawyClient } from './sha7nawy.client';

export interface OrderGatewayWebhookDelegate {
  handleExternalGatewayOutcome(params: {
    provider: 'KASHIER' | 'SHA7NAWY' | 'EASYKASH';
    orderNumber: string;
    outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'PENDING';
    externalTxId?: string;
    providerSessionId?: string;
    amountCents?: number;
    currency?: string;
    merchantId?: string;
    channel?: string;
    rawPayload: Record<string, any>;
    failureReason?: string;
  }): Promise<Record<string, any> | null>;
}

@Injectable()
export class MembershipService {
  private orderWebhookDelegate: OrderGatewayWebhookDelegate | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PaymobClient) private readonly paymob: PaymobClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(KashierClient) private readonly kashier?: KashierClient,
    @Optional() @Inject(Sha7nawyClient) private readonly sha7nawy?: Sha7nawyClient,
    @Optional()
    @Inject(PaymentSettingsService)
    private readonly paymentSettings?: PaymentSettingsService,
    @Optional() @Inject(EasykashClient) private readonly easykash?: EasykashClient,
  ) {}

  registerOrderWebhookDelegate(delegate: OrderGatewayWebhookDelegate) {
    this.orderWebhookDelegate = delegate;
  }

  private getKashierClient(): KashierClient {
    return this.kashier ?? new KashierClient(this.prisma);
  }

  private getSha7nawyClient(): Sha7nawyClient {
    return this.sha7nawy ?? new Sha7nawyClient(this.prisma);
  }

  private getEasykashClient(): EasykashClient {
    return this.easykash ?? new EasykashClient(this.prisma);
  }

  private getSettingsService(): PaymentSettingsService {
    return (
      this.paymentSettings ??
      new PaymentSettingsService(
        this.prisma,
        this.audit,
        this.paymob,
        this.getKashierClient(),
        this.getSha7nawyClient(),
        this.getEasykashClient(),
      )
    );
  }

  async getPublicPaymentGatewayConfig() {
    const [paymobCfg, activeGateways] = await Promise.all([
      this.paymob.getPublicConfigAsync(),
      this.getSettingsService().listAvailableCheckoutGateways(),
    ]);
    return {
      ...paymobCfg,
      activeGateways,
      autoRedirectSingleGateway: activeGateways.length === 1,
    };
  }

  async listPublicPlans() {
    const plans = await this.prisma.membershipPlan.findMany({
      where: { isActive: true, isVisible: true },
      orderBy: { sortOrder: 'asc' },
    });

    const enriched = await Promise.all(
      plans.map(async (plan) => {
        const rev = plan.currentRevisionId
          ? await this.prisma.membershipPlanRevision.findUnique({
              where: { id: plan.currentRevisionId },
              include: {
                courses: {
                  include: {
                    course: {
                      select: {
                        id: true,
                        slug: true,
                        status: true,
                        publishedVersion: { select: { titleAr: true, titleEn: true } },
                      },
                    },
                  },
                },
                learningPaths: {
                  include: {
                    learningPath: { select: { id: true, slug: true, titleAr: true, titleEn: true, status: true } },
                  },
                },
                diplomas: {
                  include: {
                    diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true, status: true } },
                  },
                },
              },
            })
          : null;
        return {
          ...plan,
          autoRenewSupported: this.paymob.hasRecurringEnabled,
          includedContent: rev
            ? {
                courses: rev.courses.map((c) => c.course).filter((c) => c.status === 'PUBLISHED'),
                learningPaths: rev.learningPaths
                  .map((p) => p.learningPath)
                  .filter((p) => p.status === 'PUBLISHED'),
                diplomas: rev.diplomas.map((d) => d.diploma).filter((d) => d.status === 'PUBLISHED'),
              }
            : { courses: [], learningPaths: [], diplomas: [] },
        };
      }),
    );

    return enriched;
  }

  /**
   * Lazily expires overdue subscriptions and resolves all deduplicated entitled course IDs
   * for the user's active memberships.
   */
  async getUserActiveSubscriptionsWithEntitlements(userId: string) {
    const now = new Date();
    // Mark overdue ACTIVE subscriptions as EXPIRED immediately
    await this.prisma.subscription.updateMany({
      where: {
        userId,
        status: 'ACTIVE',
        currentPeriodEnd: { lte: now },
      },
      data: {
        status: 'EXPIRED',
        expiredAt: now,
      },
    });

    const activeSubs = await this.prisma.subscription.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        currentPeriodEnd: { gt: now },
      },
      include: {
        plan: true,
        planRevision: true,
      },
    });

    const results: Array<{
      subscription: (typeof activeSubs)[number];
      entitledCourseIds: string[];
      entitledPathIds: string[];
      entitledDiplomaIds: string[];
    }> = [];

    for (const sub of activeSubs) {
      const targetRevisionId =
        sub.planRevision.entitlementMode === 'FOLLOW_LATEST_PLAN' && sub.plan.currentRevisionId
          ? sub.plan.currentRevisionId
          : sub.planRevisionId;

      const revision = await this.prisma.membershipPlanRevision.findUnique({
        where: { id: targetRevisionId },
        include: {
          courses: {
            include: {
              course: { select: { id: true, includedInMembership: true } },
            },
          },
          learningPaths: {
            include: {
              learningPath: { select: { id: true, includedInMembership: true } },
            },
          },
          diplomas: {
            include: {
              diploma: { select: { id: true, includedInMembership: true } },
            },
          },
        },
      });

      if (!revision) continue;

      const directIncludedCourseIds = revision.courses
        .filter((c) => c.course?.includedInMembership !== false)
        .map((c) => c.courseId);
      const includedPathIds = revision.learningPaths
        .filter((p) => p.learningPath?.includedInMembership !== false)
        .map((p) => p.learningPathId);
      const includedDiplomaIds = revision.diplomas
        .filter((d) => d.diploma?.includedInMembership !== false)
        .map((d) => d.diplomaId);

      const [pathCourses, diplomaCourses] = await Promise.all([
        includedPathIds.length
          ? this.prisma.learningPathCourse.findMany({
              where: {
                learningPathId: { in: includedPathIds },
                course: { includedInMembership: true },
              },
              select: { learningPathId: true, courseId: true },
            })
          : [],
        includedDiplomaIds.length
          ? this.prisma.diplomaCourse.findMany({
              where: {
                diplomaId: { in: includedDiplomaIds },
                course: { includedInMembership: true },
              },
              select: { diplomaId: true, courseId: true },
            })
          : [],
      ]);

      const entitledCourseIds = resolvePlanCourseIds({
        directCourseIds: directIncludedCourseIds,
        includedPathIds,
        learningPathCourses: pathCourses,
        includedDiplomaIds,
        diplomaCourses,
      });

      results.push({
        subscription: sub,
        entitledCourseIds,
        entitledPathIds: includedPathIds,
        entitledDiplomaIds: includedDiplomaIds,
      });
    }

    return results;
  }

  async getUserDirectPurchasedEntitlements(userId: string) {
    const purchases = await this.prisma.directPurchase.findMany({
      where: { userId, status: 'ACTIVE', revokedAt: null },
      include: {
        course: {
          select: {
            id: true,
            slug: true,
            publishedVersion: { select: { titleAr: true, titleEn: true, thumbnailUrl: true } },
          },
        },
        learningPath: { select: { id: true, slug: true, titleAr: true, titleEn: true, thumbnailUrl: true } },
        diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true, thumbnailUrl: true } },
      },
      orderBy: { purchasedAt: 'desc' },
    });

    const directCourseIds = purchases
      .filter((p) => p.courseId)
      .map((p) => p.courseId!);
    const directPathIds = purchases
      .filter((p) => p.learningPathId)
      .map((p) => p.learningPathId!);
    const directDiplomaIds = purchases
      .filter((p) => p.diplomaId)
      .map((p) => p.diplomaId!);

    const [pathCourses, diplomaCourses] = await Promise.all([
      directPathIds.length
        ? this.prisma.learningPathCourse.findMany({
            where: { learningPathId: { in: directPathIds } },
            select: { learningPathId: true, courseId: true },
          })
        : [],
      directDiplomaIds.length
        ? this.prisma.diplomaCourse.findMany({
            where: { diplomaId: { in: directDiplomaIds } },
            select: { diplomaId: true, courseId: true },
          })
        : [],
    ]);

    const resolvedCourseIds = resolvePlanCourseIds({
      directCourseIds,
      includedPathIds: directPathIds,
      learningPathCourses: pathCourses,
      includedDiplomaIds: directDiplomaIds,
      diplomaCourses,
    });

    return {
      purchases,
      courseIds: resolvedCourseIds,
      pathIds: Array.from(new Set(directPathIds)),
      diplomaIds: Array.from(new Set(directDiplomaIds)),
    };
  }

  async getUserB2bContractedCourseIds(userId: string, now = new Date()): Promise<string[]> {
    if (!this.prisma.courseEnrollment?.findMany || !this.prisma.organizationMember?.findMany) {
      return [];
    }
    const [b2bEnrollments, activeMemberships] = await Promise.all([
      this.prisma.courseEnrollment.findMany({
        where: { userId, source: 'B2B_ORG_ENROLLMENT' },
        select: { courseId: true },
      }),
      this.prisma.organizationMember.findMany({
        where: {
          userId,
          organization: { isActive: true },
        },
        include: {
          organization: {
            include: {
              contracts: {
                where: {
                  status: 'ACTIVE',
                  validFrom: { lte: now },
                  OR: [{ validTo: null }, { validTo: { gte: now } }],
                },
                select: { assignedCourseIds: true },
              },
            },
          },
        },
      }),
    ]);

    if (b2bEnrollments.length === 0 || activeMemberships.length === 0) {
      return [];
    }

    const activeContractedCourseIds = new Set<string>();
    for (const member of activeMemberships) {
      for (const contract of member.organization.contracts) {
        for (const cid of contract.assignedCourseIds) {
          activeContractedCourseIds.add(cid);
        }
      }
    }

    return Array.from(
      new Set(
        b2bEnrollments
          .map((e) => e.courseId)
          .filter((cid) => activeContractedCourseIds.has(cid)),
      ),
    );
  }

  async isUserAssignedInstructorForCourse(userId: string, courseId: string): Promise<boolean> {
    const count = await this.prisma.programInstructorAssignment.count({
      where: {
        instructorId: userId,
        courseId,
      },
    });
    return count > 0;
  }

  async checkCourseAccessForUser(params: {
    userId?: string | null;
    userRole?: UserRole | null;
    userRoles?: readonly SystemRoleCode[] | null;
    courseId: string;
    isLessonFreePreview?: boolean;
  }) {
    const course = await this.prisma.course.findUnique({
      where: { id: params.courseId },
      select: {
        id: true,
        status: true,
        isFree: true,
        includedInMembership: true,
        instructorId: true,
        publishedVersionId: true,
      },
    });
    if (!course) {
      throw new NotFoundException('الكورس غير موجود');
    }

    const isInstructor = hasAnyRole(['INSTRUCTOR'], params.userRole, params.userRoles);
    const isAdmin = isAdminRole(params.userRole, params.userRoles);

    const [activeSubs, directEntitled, b2bCourseIds, isCoInstructor] = params.userId
      ? await Promise.all([
          this.getUserActiveSubscriptionsWithEntitlements(params.userId),
          this.getUserDirectPurchasedEntitlements(params.userId),
          this.getUserB2bContractedCourseIds(params.userId),
          isInstructor && course.instructorId !== params.userId
            ? this.isUserAssignedInstructorForCourse(params.userId, course.id)
            : Promise.resolve(false),
        ])
      : [[], { courseIds: [], pathIds: [], diplomaIds: [], purchases: [] }, [], false];

    return evaluateCourseAccess({
      isCoursePublished: course.status === 'PUBLISHED' && Boolean(course.publishedVersionId),
      hasPublishedVersion: Boolean(course.publishedVersionId),
      isCourseFree: course.isFree,
      isLessonFreePreview: Boolean(params.isLessonFreePreview),
      isAdmin,
      isCourseOwnerInstructor: isInstructor && course.instructorId === params.userId,
      isCoInstructor,
      directPurchasedCourseIds: directEntitled.courseIds,
      organizationEntitledCourseIds: b2bCourseIds,
      activeSubscriptions: course.includedInMembership
        ? activeSubs.map((s) => ({
            status: s.subscription.status as any,
            currentPeriodEnd: s.subscription.currentPeriodEnd,
            entitledCourseIds: s.entitledCourseIds,
          }))
        : [],
      courseId: course.id,
    });
  }

  async getMyMembershipSummary(userId: string) {
    const [activeSubs, directEntitled, b2bCourseIds, allSubs, payments] = await Promise.all([
      this.getUserActiveSubscriptionsWithEntitlements(userId),
      this.getUserDirectPurchasedEntitlements(userId),
      this.getUserB2bContractedCourseIds(userId),
      this.prisma.subscription.findMany({
        where: { userId },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.paymentTransaction.findMany({
        where: { userId },
        include: {
          plan: { select: { nameAr: true, nameEn: true, interval: true } },
          event: { select: { id: true, slug: true, titleAr: true, titleEn: true, startsAt: true, cityAr: true, cityEn: true } },
          course: {
            select: {
              id: true,
              slug: true,
              publishedVersion: { select: { titleAr: true, titleEn: true } },
            },
          },
          learningPath: { select: { id: true, slug: true, titleAr: true, titleEn: true } },
          diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const entitledCourseIdSet = new Set<string>([
      ...directEntitled.courseIds,
      ...b2bCourseIds,
    ]);
    const entitledPathIdSet = new Set<string>(directEntitled.pathIds);
    const entitledDiplomaIdSet = new Set<string>(directEntitled.diplomaIds);
    for (const s of activeSubs) {
      s.entitledCourseIds.forEach((id) => entitledCourseIdSet.add(id));
      s.entitledPathIds.forEach((id) => entitledPathIdSet.add(id));
      s.entitledDiplomaIds.forEach((id) => entitledDiplomaIdSet.add(id));
    }

    return {
      activeSubscription: activeSubs[0]?.subscription ?? null,
      entitledCourseIds: Array.from(entitledCourseIdSet),
      directPurchasedCourseIds: directEntitled.courseIds,
      b2bEntitledCourseIds: b2bCourseIds,
      entitledPathIds: Array.from(entitledPathIdSet),
      entitledDiplomaIds: Array.from(entitledDiplomaIdSet),
      directPurchases: directEntitled.purchases,
      subscriptions: allSubs,
      payments,
      autoRenewSupported: this.paymob.hasRecurringEnabled,
    };
  }

  private async resolveDirectItemTarget(rawInput: unknown) {
    const parsed = directItemCheckoutSchema.parse(rawInput);
    let subtotalCents = 0;
    let currency = 'EGP';
    let itemTitleAr = '';
    let resolvedId = '';
    let courseId: string | null = null;
    let learningPathId: string | null = null;
    let diplomaId: string | null = null;

    if (parsed.targetType === 'COURSE') {
      const course = await this.prisma.course.findFirst({
        where: { OR: [{ id: parsed.targetId }, { slug: parsed.targetId }] },
        include: { publishedVersion: { select: { titleAr: true } } },
      });
      if (!course || course.status !== 'PUBLISHED') {
        throw new NotFoundException('الكورس غير متاح حالياً');
      }
      if (!course.allowIndividualPurchase) {
        throw new BadRequestException('هذا الكورس متاح فقط ضمن باقات العضوية');
      }
      if (course.isFree || course.priceCents <= 0) {
        throw new BadRequestException('هذا الكورس مجاني ولا يتطلب سداد رسوم');
      }
      courseId = course.id;
      resolvedId = course.id;
      subtotalCents = course.priceCents;
      currency = course.currency || 'EGP';
      itemTitleAr = course.publishedVersion?.titleAr || course.slug;
    } else if (parsed.targetType === 'LEARNING_PATH') {
      const path = await this.prisma.learningPath.findFirst({
        where: { OR: [{ id: parsed.targetId }, { slug: parsed.targetId }] },
      });
      if (!path || path.status !== 'PUBLISHED') {
        throw new NotFoundException('المسار التعليمي غير متاح حالياً');
      }
      if (!path.allowIndividualPurchase || path.priceCents <= 0) {
        throw new BadRequestException('هذا المسار غير متاح للشراء المنفرد حالياً');
      }
      learningPathId = path.id;
      resolvedId = path.id;
      subtotalCents = path.priceCents;
      currency = path.currency || 'EGP';
      itemTitleAr = path.titleAr;
    } else {
      const diploma = await this.prisma.diploma.findFirst({
        where: { OR: [{ id: parsed.targetId }, { slug: parsed.targetId }] },
      });
      if (!diploma || diploma.status !== 'PUBLISHED') {
        throw new NotFoundException('البرنامج / الدبلومة غير متاحة حالياً');
      }
      if (!diploma.allowIndividualPurchase || diploma.priceCents <= 0) {
        throw new BadRequestException('هذا البرنامج غير متاح للشراء المنفرد حالياً');
      }
      diplomaId = diploma.id;
      resolvedId = diploma.id;
      subtotalCents = diploma.priceCents;
      currency = diploma.currency || 'EGP';
      itemTitleAr = diploma.titleAr;
    }

    return {
      parsed,
      resolvedId,
      courseId,
      learningPathId,
      diplomaId,
      subtotalCents,
      currency,
      itemTitleAr,
    };
  }

  async previewDirectItemCheckout(userId: string, rawInput: unknown) {
    const target = await this.resolveDirectItemTarget(rawInput);
    const couponPreview = await previewCouponForSingleTarget(this.prisma, {
      rawCouponCode: target.parsed.couponCode,
      userId,
      targetType: target.parsed.targetType,
      targetId: target.resolvedId,
      subtotalCents: target.subtotalCents,
    });

    return {
      targetType: target.parsed.targetType,
      targetId: target.resolvedId,
      titleAr: target.itemTitleAr,
      subtotalCents: target.subtotalCents,
      discountCents: couponPreview?.discountCents ?? 0,
      finalAmountCents: couponPreview?.finalAmountCents ?? target.subtotalCents,
      couponCode: couponPreview?.couponCode ?? null,
      currency: target.currency,
    };
  }

  async previewMembershipCheckout(
    userId: string,
    planId: string,
    rawCouponCode?: string | null,
  ) {
    if (!planId) throw new BadRequestException('خطة العضوية مطلوبة');
    const plan = await this.prisma.membershipPlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive || !plan.currentRevisionId) {
      throw new NotFoundException('خطة العضوية غير متاحة حاليًا');
    }

    const couponPreview = await previewCouponForSingleTarget(this.prisma, {
      rawCouponCode,
      userId,
      targetType: 'MEMBERSHIP_PLAN',
      targetId: plan.id,
      subtotalCents: plan.priceCents,
    });

    return {
      planId: plan.id,
      nameAr: plan.nameAr,
      interval: plan.interval,
      subtotalCents: plan.priceCents,
      discountCents: couponPreview?.discountCents ?? 0,
      finalAmountCents: couponPreview?.finalAmountCents ?? plan.priceCents,
      couponCode: couponPreview?.couponCode ?? null,
      currency: plan.currency,
      autoRenewSupported: this.paymob.hasRecurringEnabled,
    };
  }

  async initiateDirectItemCheckout(userId: string, rawInput: unknown) {
    const target = await this.resolveDirectItemTarget(rawInput);
    const {
      parsed,
      resolvedId,
      courseId,
      learningPathId,
      diplomaId,
      subtotalCents,
      currency,
      itemTitleAr,
    } = target;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException('الحساب غير نشط لإتمام عملية الاشتراك');
    }

    // Prevent duplicate purchase of an already-active standalone item
    const existingOwned = await this.prisma.directPurchase.findFirst({
      where: {
        userId: user.id,
        targetType: parsed.targetType,
        ...(courseId ? { courseId } : {}),
        ...(learningPathId ? { learningPathId } : {}),
        ...(diplomaId ? { diplomaId } : {}),
        status: 'ACTIVE',
        revokedAt: null,
      },
      select: { id: true },
    });
    if (existingOwned) {
      throw new BadRequestException('لديك صلاحية شراء مفعّلة مسبقاً لهذا المحتوى ولا يلزم شراؤه مرتين');
    }

    const couponPreview = await previewCouponForSingleTarget(this.prisma, {
      rawCouponCode: parsed.couponCode,
      userId: user.id,
      targetType: parsed.targetType,
      targetId: resolvedId,
      subtotalCents,
    });

    const chosenGateway = await this.getSettingsService()
      .resolveCheckoutGateway(parsed.gateway)
      .catch((err: any) => {
        throw new BadRequestException(err?.message || 'بوابة الدفع المحددة غير متاحة حالياً');
      });

    const merchantOrderId = `BOSLA-PRG-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const { tx, amountCents } = await this.prisma.$transaction(async (db) => {
      let finalAmount = subtotalCents;
      let discountCents = 0;
      let couponCodeSnap: string | null = null;

      const createdTx = await db.paymentTransaction.create({
        data: {
          userId: user.id,
          targetType: parsed.targetType,
          courseId,
          learningPathId,
          diplomaId,
          provider: chosenGateway.id,
          providerMode: chosenGateway.mode,
          amountCents: subtotalCents,
          currency,
          status: 'INITIATED',
          merchantOrderId,
        },
      });

      if (couponPreview) {
        const redeemed = await lockAndRedeemCouponInTx(db, {
          couponId: couponPreview.couponId,
          userId: user.id,
          targetType: parsed.targetType,
          targetIds: [resolvedId],
          subtotalCents,
          eligibleSubtotalCents: subtotalCents,
          paymentTransactionId: createdTx.id,
        });
        finalAmount = redeemed.finalAmountCents;
        discountCents = redeemed.discountCents;
        couponCodeSnap = redeemed.couponCode;

        const updatedTx = await db.paymentTransaction.update({
          where: { id: createdTx.id },
          data: {
            amountCents: finalAmount,
            couponId: couponPreview.couponId,
            couponCode: couponCodeSnap,
            discountCents,
          },
        });
        return { tx: updatedTx, amountCents: finalAmount };
      }

      return { tx: createdTx, amountCents: finalAmount };
    });

    const gatewayResult = await this.initiateGatewaySessionForTransaction({
      txId: tx.id,
      gateway: chosenGateway.id,
      amountCents,
      currency,
      merchantOrderId,
      itemTitleAr,
      targetType: parsed.targetType,
      locale: parsed.locale,
      billingUser: {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneE164: user.phoneE164,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'DIRECT_PROGRAM_CHECKOUT_INITIATED',
      entityType: 'PaymentTransaction',
      entityId: tx.id,
      metadata: {
        provider: chosenGateway.id,
        targetType: parsed.targetType,
        courseId,
        learningPathId,
        diplomaId,
        amountCents,
        itemTitleAr,
      },
    });

    return {
      transactionId: tx.id,
      merchantOrderId,
      amountCents,
      currency,
      provider: chosenGateway.id,
      mode: gatewayResult.mode,
      checkoutUrl: gatewayResult.checkoutUrl,
    };
  }

  async initiateCheckout(
    userId: string,
    planId: string,
    rawCouponCode?: string | null,
    requestedGateway?: ElectronicPaymentGatewayKey,
    locale?: 'ar' | 'en',
  ) {
    const parsedMeta = membershipCheckoutInitSchema.parse({
      planId,
      couponCode: rawCouponCode ?? null,
      gateway: requestedGateway,
      locale,
    });
    const chosenGateway = await this.getSettingsService()
      .resolveCheckoutGateway(parsedMeta.gateway)
      .catch((err: any) => {
        throw new BadRequestException(err?.message || 'بوابة الدفع المحددة غير متاحة حالياً');
      });

    const [user, plan] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.membershipPlan.findUnique({ where: { id: parsedMeta.planId } }),
    ]);

    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException('الحساب غير نشط لإتمام الاشتراك');
    }
    if (!plan || !plan.isActive || !plan.currentRevisionId) {
      throw new NotFoundException('خطة العضوية غير متاحة حاليًا');
    }

    const couponPreview = await previewCouponForSingleTarget(this.prisma, {
      rawCouponCode: parsedMeta.couponCode,
      userId: user.id,
      targetType: 'MEMBERSHIP_PLAN',
      targetId: plan.id,
      subtotalCents: plan.priceCents,
    });

    const merchantOrderId = `BOSLA-${Date.now()}-${randomUUID().slice(0, 8)}`;

    const { tx, finalAmountCents } = await this.prisma.$transaction(async (db) => {
      const createdTx = await db.paymentTransaction.create({
        data: {
          userId: user.id,
          planId: plan.id,
          provider: chosenGateway.id,
          providerMode: chosenGateway.mode,
          amountCents: plan.priceCents,
          currency: plan.currency,
          status: 'INITIATED',
          merchantOrderId,
        },
      });

      if (couponPreview) {
        const redeemed = await lockAndRedeemCouponInTx(db, {
          couponId: couponPreview.couponId,
          userId: user.id,
          targetType: 'MEMBERSHIP_PLAN',
          targetIds: [plan.id],
          subtotalCents: plan.priceCents,
          eligibleSubtotalCents: plan.priceCents,
          paymentTransactionId: createdTx.id,
        });
        const updatedTx = await db.paymentTransaction.update({
          where: { id: createdTx.id },
          data: {
            amountCents: redeemed.finalAmountCents,
            couponId: couponPreview.couponId,
            couponCode: redeemed.couponCode,
            discountCents: redeemed.discountCents,
          },
        });
        return { tx: updatedTx, finalAmountCents: redeemed.finalAmountCents };
      }

      return { tx: createdTx, finalAmountCents: plan.priceCents };
    });

    const gatewayResult = await this.initiateGatewaySessionForTransaction({
      txId: tx.id,
      gateway: chosenGateway.id,
      amountCents: finalAmountCents,
      currency: plan.currency,
      merchantOrderId,
      itemTitleAr: plan.nameAr,
      targetType: 'MEMBERSHIP',
      locale: parsedMeta.locale,
      billingUser: {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneE164: user.phoneE164,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'PAYMENT_CHECKOUT_INITIATED',
      entityType: 'PaymentTransaction',
      entityId: tx.id,
      metadata: {
        provider: chosenGateway.id,
        planId: plan.id,
        amountCents: finalAmountCents,
        mode: gatewayResult.mode,
      },
    });

    return {
      transactionId: tx.id,
      merchantOrderId,
      amountCents: finalAmountCents,
      currency: plan.currency,
      provider: chosenGateway.id,
      mode: gatewayResult.mode,
      checkoutUrl: gatewayResult.checkoutUrl,
    };
  }

  /**
   * Shared checkout initiator for PaymentTransaction (Membership, Direct Programs, Offline Events).
   */
  async initiateGatewaySessionForTransaction(params: {
    txId: string;
    gateway: ElectronicPaymentGatewayKey;
    amountCents: number;
    currency: string;
    merchantOrderId: string;
    itemTitleAr: string;
    targetType: string;
    locale?: 'ar' | 'en';
    billingUser: {
      userId?: string;
      fullName: string;
      email: string | null;
      phoneE164: string | null;
    };
  }): Promise<{ mode: string; checkoutUrl: string }> {
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const apiUrl = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '');
    const returnUrl = `${appUrl}/membership/checkout-result?merchantOrderId=${encodeURIComponent(
      params.merchantOrderId,
    )}&provider=${encodeURIComponent(params.gateway)}`;

    try {
      if (params.gateway === 'KASHIER') {
        const res = await this.getKashierClient().createPaymentSession({
          amountCents: params.amountCents,
          currency: params.currency,
          merchantOrderId: params.merchantOrderId,
          planNameAr: params.itemTitleAr,
          returnUrl,
          webhookUrl: `${apiUrl}/api/v1/payments/kashier/webhook`,
          locale: params.locale,
          targetType: params.targetType,
          billingUser: params.billingUser,
        });
        await this.prisma.paymentTransaction.update({
          where: { id: params.txId },
          data: {
            status: 'PENDING',
            provider: 'KASHIER',
            providerMode: res.mode,
            providerSessionId: res.sessionId,
            checkoutUrl: res.checkoutUrl,
            merchantAccountRef: res.merchantAccountRef,
            expiresAt: res.expiresAt,
            rawInitPayload: res.rawPayload as any,
          },
        });
        return { mode: res.mode, checkoutUrl: res.checkoutUrl };
      }

      if (params.gateway === 'SHA7NAWY') {
        const res = await this.getSha7nawyClient().createPaymentLink({
          amountCents: params.amountCents,
          currency: params.currency,
          merchantOrderId: params.merchantOrderId,
          planNameAr: params.itemTitleAr,
          returnUrl,
          failUrl: `${returnUrl}&status=failed`,
          webhookUrl: `${apiUrl}/api/v1/payments/sha7nawy/webhook`,
          targetType: params.targetType,
          billingUser: params.billingUser,
        });
        await this.prisma.paymentTransaction.update({
          where: { id: params.txId },
          data: {
            status: 'PENDING',
            provider: 'SHA7NAWY',
            providerMode: res.mode,
            providerSessionId: res.token,
            checkoutUrl: res.checkoutUrl,
            merchantAccountRef: res.merchantAccountRef,
            expiresAt: res.expiresAt,
            rawInitPayload: res.rawPayload as any,
          },
        });
        return { mode: res.mode, checkoutUrl: res.checkoutUrl };
      }

      if (params.gateway === 'EASYKASH') {
        const res = await this.getEasykashClient().createDirectPaySession({
          amountCents: params.amountCents,
          currency: params.currency,
          merchantOrderId: params.merchantOrderId,
          planNameAr: params.itemTitleAr,
          returnUrl,
          targetType: params.targetType,
          billingUser: params.billingUser,
        });
        await this.prisma.paymentTransaction.update({
          where: { id: params.txId },
          data: {
            status: 'PENDING',
            provider: 'EASYKASH',
            providerMode: res.mode,
            providerSessionId: res.customerReference,
            checkoutUrl: res.checkoutUrl,
            merchantAccountRef: res.merchantAccountRef,
            expiresAt: res.expiresAt,
            rawInitPayload: res.rawPayload as any,
          },
        });
        return { mode: res.mode, checkoutUrl: res.checkoutUrl };
      }

      const paymobResult = await this.paymob.createCheckout({
        amountCents: params.amountCents,
        currency: params.currency,
        merchantOrderId: params.merchantOrderId,
        billingUser: {
          fullName: params.billingUser.fullName,
          email: params.billingUser.email,
          phoneE164: params.billingUser.phoneE164,
        },
        planNameAr: params.itemTitleAr,
        returnUrl,
        webhookUrl: `${apiUrl}/api/v1/payments/paymob/webhook`,
      });
      await this.prisma.paymentTransaction.update({
        where: { id: params.txId },
        data: {
          status: 'PENDING',
          provider: 'PAYMOB',
          providerMode: paymobResult.mode === 'live' ? 'LIVE' : 'TEST',
          paymobOrderId: paymobResult.paymobOrderId,
          paymobIntentionId: paymobResult.paymobIntentionId,
          paymentKey: paymobResult.paymentKey,
          checkoutUrl: paymobResult.checkoutUrl,
          rawInitPayload: paymobResult.rawPayload as any,
        },
      });
      return { mode: paymobResult.mode, checkoutUrl: paymobResult.checkoutUrl };
    } catch (err: any) {
      await this.prisma.$transaction(async (db) => {
        await db.paymentTransaction.update({
          where: { id: params.txId },
          data: {
            status: 'FAILED',
            failureReason: String(err?.message || 'Gateway session init failed').slice(0, 500),
          },
        });
        await releaseCouponRedemptionForPaymentTx(db, params.txId);
      });
      throw new BadRequestException(err?.message || 'تعذر بدء جلسة الدفع الإلكتروني حالياً');
    }
  }

  /**
   * Processes authenticated Paymob transaction webhook idempotently.
   */
  async processPaymobWebhook(payload: Record<string, any>, queryHmac?: string) {
    const obj = payload.obj ?? payload;
    const hmacProvided = queryHmac || payload.hmac;
    const signatureValid = await this.paymob.verifyTransactionHmacAsync(obj, hmacProvided);

    const externalEventId = `paymob_${obj.id ?? obj.order?.merchant_order_id ?? randomUUID()}_${
      obj.success
    }_${obj.is_refunded}`;

    if (!signatureValid) {
      await this.prisma.webhookEvent
        .create({
          data: {
            provider: 'PAYMOB',
            externalEventId: `invalid_${randomUUID()}`,
            eventType: String(payload.type || 'TRANSACTION'),
            signatureValid: false,
            payload: payload as any,
            processingError: 'Invalid Paymob HMAC signature',
          },
        })
        .catch(() => {});
      throw new UnauthorizedException('توقيع التحقق للدفع غير صالح');
    }

    // Check duplicate webhook idempotency via unique externalEventId
    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { externalEventId },
    });
    if (existingEvent) {
      return { deduplicated: true, processedAt: existingEvent.processedAt };
    }

    await this.prisma.webhookEvent.create({
      data: {
        provider: 'PAYMOB',
        externalEventId,
        eventType: String(payload.type || 'TRANSACTION'),
        signatureValid: true,
        payload: payload as any,
      },
    });

    const paymobTxId = obj.id ? String(obj.id) : undefined;
    const merchantOrderId = obj.order?.merchant_order_id
      ? String(obj.order.merchant_order_id)
      : undefined;
    const paymobOrderId = obj.order?.id ? String(obj.order.id) : undefined;

    const tx = await this.prisma.paymentTransaction.findFirst({
      where: {
        OR: [
          ...(merchantOrderId ? [{ merchantOrderId }] : []),
          ...(paymobOrderId ? [{ paymobOrderId }] : []),
        ],
      },
      include: {
        plan: true,
        event: true,
        eventRegistration: true,
        course: { include: { publishedVersion: { select: { titleAr: true, titleEn: true } } } },
        learningPath: true,
        diploma: true,
        directPurchase: true,
      },
    });

    if (!tx) {
      await this.prisma.webhookEvent.update({
        where: { externalEventId },
        data: { processingError: 'Transaction not found' },
      });
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    const isSuccess = obj.success === true || obj.success === 'true';
    const isRefunded = obj.is_refunded === true || obj.is_refunded === 'true';
    const isVoided = obj.is_voided === true || obj.is_voided === 'true';
    const isPending = obj.pending === true || obj.pending === 'true';

    const outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | 'PENDING' = isRefunded
      ? 'REFUNDED'
      : isVoided
        ? 'CANCELLED'
        : isSuccess && !isPending
          ? 'PAID'
          : !isPending
            ? 'FAILED'
            : 'PENDING';

    const result = await this.applyPaymentTransactionOutcome({
      tx,
      provider: 'PAYMOB',
      outcome,
      providerTransactionId: paymobTxId,
      providerOrderId: paymobOrderId,
      incomingAmountCents: obj.amount_cents !== undefined ? Number(obj.amount_cents) : tx.amountCents,
      incomingCurrency: obj.currency ? String(obj.currency) : tx.currency,
      rawPayload: payload,
      failureReason: String(obj.data?.message || 'Payment declined'),
    });

    await this.prisma.webhookEvent.update({
      where: { externalEventId },
      data: { processedAt: new Date() },
    });

    return result;
  }

  /**
   * Shared, idempotent PaymentTransaction outcome processor across Paymob, Kashier & Sha7nawy.
   * Enforces exact amount, currency, merchant ref match, single-grant guarantee,
   * and duplicate-paid-attempt audit flagging without corrupting enrollments/revenue.
   */
  private async applyPaymentTransactionOutcome(params: {
    tx: any;
    provider: 'PAYMOB' | 'KASHIER' | 'SHA7NAWY' | 'EASYKASH';
    outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | 'PENDING';
    providerTransactionId?: string;
    providerOrderId?: string;
    providerMethod?: string;
    incomingAmountCents?: number;
    incomingCurrency?: string;
    incomingMerchantId?: string;
    rawPayload: Record<string, any>;
    failureReason?: string;
  }) {
    const { tx, provider, outcome } = params;
    const providerTxId = params.providerTransactionId;

    // 1. Same exact transaction already settled
    const existingProviderTxId =
      provider === 'PAYMOB' ? tx.paymobTransactionId : tx.providerTransactionId;
    if (
      tx.status === 'PAID' &&
      outcome === 'PAID' &&
      providerTxId &&
      existingProviderTxId === providerTxId
    ) {
      return { deduplicated: true, transactionId: tx.id, status: tx.status };
    }

    // 2. DIFFERENT paid attempt arriving against an already-PAID transaction -> record audit flag WITHOUT double grant!
    if (tx.status === 'PAID' && outcome === 'PAID') {
      const note = `تم رصد محاولة دفع إضافية ناجحة عبر ${provider} برقم مرجعي (${
        providerTxId || params.providerOrderId || 'غير محدد'
      }) على معاملة مدفوعة مسبقاً (${tx.merchantOrderId}). يلزم المراجعة المالية قبل أي إجراء.`;
      await this.prisma.paymentTransaction.update({
        where: { id: tx.id },
        data: {
          duplicatePaymentDetected: true,
          duplicateReviewNotesAr: tx.duplicateReviewNotesAr
            ? `${tx.duplicateReviewNotesAr}\n${note}`
            : note,
        },
      });
      await this.audit.log({
        actorId: tx.userId,
        action: 'DUPLICATE_PAID_ATTEMPT_RECORDED',
        entityType: 'PaymentTransaction',
        entityId: tx.id,
        metadata: {
          provider,
          merchantOrderId: tx.merchantOrderId,
          originalTxId: existingProviderTxId,
          duplicateTxId: providerTxId,
          amountCents: params.incomingAmountCents ?? tx.amountCents,
        },
      });
      return {
        deduplicated: true,
        duplicatePaidAttemptFlagged: true,
        transactionId: tx.id,
        status: tx.status,
      };
    }

    if (outcome === 'REFUNDED' || outcome === 'CANCELLED') {
      const targetStatus = outcome === 'REFUNDED' ? 'REFUNDED' : 'CANCELLED';
      await this.prisma.$transaction(async (db) => {
        await db.paymentTransaction.update({
          where: { id: tx.id },
          data: {
            status: targetStatus,
            refundedAt: new Date(),
            ...(provider === 'PAYMOB'
              ? { paymobTransactionId: providerTxId ?? tx.paymobTransactionId }
              : { providerTransactionId: providerTxId ?? tx.providerTransactionId }),
            rawCallbackPayload: params.rawPayload as any,
            verifiedHmac: true,
          },
        });
        if (tx.subscriptionId) {
          await db.subscription.update({
            where: { id: tx.subscriptionId },
            data: { status: targetStatus, cancelledAt: new Date() },
          });
        }
        if (tx.targetType === 'OFFLINE_EVENT' && tx.eventRegistration) {
          await db.offlineEventRegistration.update({
            where: { id: tx.eventRegistration.id },
            data: { status: targetStatus, cancelledAt: new Date() },
          });
        }
        if (tx.directPurchase) {
          await db.directPurchase.update({
            where: { id: tx.directPurchase.id },
            data: { status: targetStatus, revokedAt: new Date() },
          });
        }
      });
    } else if (outcome === 'PAID') {
      const incomingCurrency = String(params.incomingCurrency || tx.currency || 'EGP')
        .trim()
        .toUpperCase();
      if (incomingCurrency !== (tx.currency || 'EGP').toUpperCase()) {
        await this.audit.log({
          actorId: tx.userId,
          action: 'PAYMENT_CURRENCY_MISMATCH_REJECTED',
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: { provider, expected: tx.currency, received: incomingCurrency },
        });
        throw new BadRequestException('عملة الدفع لا تطابق عملة الطلب');
      }

      if (
        params.incomingAmountCents !== undefined &&
        Number(params.incomingAmountCents) !== tx.amountCents
      ) {
        await this.audit.log({
          actorId: tx.userId,
          action: 'PAYMENT_AMOUNT_MISMATCH_REJECTED',
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: {
            provider,
            expectedCents: tx.amountCents,
            receivedCents: params.incomingAmountCents,
          },
        });
        throw new BadRequestException('مبلغ الدفع لا يطابق قيمة الطلب');
      }

      if (
        provider === 'KASHIER' &&
        params.incomingMerchantId &&
        tx.merchantAccountRef &&
        params.incomingMerchantId !== tx.merchantAccountRef
      ) {
        await this.audit.log({
          actorId: tx.userId,
          action: 'PAYMENT_MERCHANT_MISMATCH_REJECTED',
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: {
            provider,
            expectedMerchant: tx.merchantAccountRef,
            receivedMerchant: params.incomingMerchantId,
          },
        });
        throw new BadRequestException('معرف حساب التاجر في إشعار الدفع لا يطابق حساب المعاملة');
      }

      const commonTxUpdateData = {
        status: 'PAID' as const,
        paidAt: new Date(),
        ...(provider === 'PAYMOB'
          ? {
              paymobTransactionId: providerTxId,
              paymobOrderId: params.providerOrderId ?? tx.paymobOrderId,
            }
          : {
              providerTransactionId: providerTxId,
              providerOrderId: params.providerOrderId ?? tx.providerOrderId,
              providerPaymentMethod: params.providerMethod ?? tx.providerPaymentMethod,
            }),
        rawCallbackPayload: params.rawPayload as any,
        verifiedHmac: true,
      };

      if (tx.targetType === 'OFFLINE_EVENT' && tx.eventId) {
        const eventSettlement = await this.prisma.$transaction(async (db) => {
          const currentTx = await db.paymentTransaction.findUnique({ where: { id: tx.id } });
          if (currentTx?.status === 'PAID') {
            return { activated: false as const, reason: 'ALREADY_PAID' as const };
          }
          const now = new Date();
          const cap = await lockOfflineEventAndCheckCapacity(db, {
            eventId: tx.eventId,
            requestedSeats: tx.eventRegistration?.seatsCount ?? 1,
            excludeRegistrationId: tx.eventRegistration?.id,
          });
          if (!cap.allowed) {
            if (tx.eventRegistration) {
              await db.offlineEventRegistration.update({
                where: { id: tx.eventRegistration.id },
                data: { status: 'CANCELLED', cancelledAt: now },
              });
            }
            await db.paymentTransaction.update({
              where: { id: tx.id },
              data: {
                status: 'FAILED',
                ...(provider === 'PAYMOB'
                  ? { paymobTransactionId: providerTxId }
                  : { providerTransactionId: providerTxId }),
                rawCallbackPayload: params.rawPayload as any,
                verifiedHmac: true,
                failureReason: 'Event capacity exceeded during webhook settlement',
              },
            });
            return { activated: false as const, reason: 'CAPACITY_EXCEEDED' as const };
          }
          if (tx.eventRegistration) {
            await db.offlineEventRegistration.update({
              where: { id: tx.eventRegistration.id },
              data: { status: 'CONFIRMED', paidAt: now, cancelledAt: null },
            });
          } else {
            const payer = await db.user.findUnique({ where: { id: tx.userId } });
            await db.offlineEventRegistration.create({
              data: {
                eventId: tx.eventId!,
                userId: tx.userId,
                status: 'CONFIRMED',
                ticketCode: `EVT-${randomUUID().slice(0, 8).toUpperCase()}`,
                seatsCount: 1,
                amountCents: tx.amountCents,
                currency: tx.currency,
                attendeeNameAr: payer?.fullName || 'متدرب بوصلة',
                attendeePhoneE164: payer?.phoneE164 ?? null,
                paymentTransactionId: tx.id,
                paidAt: now,
              },
            });
          }
          await db.paymentTransaction.update({
            where: { id: tx.id },
            data: commonTxUpdateData,
          });
          return { activated: true as const, reason: 'ACTIVATED' as const };
        });

        await this.audit.log({
          actorId: tx.userId,
          action:
            eventSettlement.reason === 'CAPACITY_EXCEEDED'
              ? `EVENT_TICKET_CAPACITY_REJECTED_${provider}`
              : `EVENT_TICKET_ACTIVATED_${provider}`,
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: { providerTxId, merchantOrderId: tx.merchantOrderId, eventId: tx.eventId },
        });
      } else if (
        tx.targetType === 'COURSE' ||
        tx.targetType === 'LEARNING_PATH' ||
        tx.targetType === 'DIPLOMA'
      ) {
        const certTargetType = tx.targetType as CertificateTargetType;
        await this.prisma.$transaction(async (db) => {
          const currentTx = await db.paymentTransaction.findUnique({ where: { id: tx.id } });
          if (currentTx?.status === 'PAID') return;
          const now = new Date();
          await db.directPurchase.create({
            data: {
              userId: tx.userId,
              targetType: certTargetType,
              courseId: tx.courseId,
              learningPathId: tx.learningPathId,
              diplomaId: tx.diplomaId,
              amountCents: tx.amountCents,
              currency: tx.currency,
              status: 'ACTIVE',
              paymentTransactionId: tx.id,
              purchasedAt: now,
            },
          });

          const enrollCourseIds: string[] = [];
          if (tx.courseId) {
            enrollCourseIds.push(tx.courseId);
          } else if (tx.learningPathId) {
            const links = await db.learningPathCourse.findMany({
              where: { learningPathId: tx.learningPathId },
              select: { courseId: true },
            });
            enrollCourseIds.push(...links.map((l) => l.courseId));
          } else if (tx.diplomaId) {
            const links = await db.diplomaCourse.findMany({
              where: { diplomaId: tx.diplomaId },
              select: { courseId: true },
            });
            enrollCourseIds.push(...links.map((l) => l.courseId));
          }
          for (const cid of enrollCourseIds) {
            await db.courseEnrollment.upsert({
              where: { userId_courseId: { userId: tx.userId, courseId: cid } },
              update: {},
              create: {
                userId: tx.userId,
                courseId: cid,
                source: 'DIRECT_PURCHASE',
              },
            });
          }

          await db.paymentTransaction.update({
            where: { id: tx.id },
            data: commonTxUpdateData,
          });

          await this.settleProgramPaymentInDb(db, {
            transactionId: tx.id,
            payerUserId: tx.userId,
            targetType: certTargetType,
            courseId: tx.courseId,
            learningPathId: tx.learningPathId,
            diplomaId: tx.diplomaId,
            programTitleSnapshot:
              tx.course?.publishedVersion?.titleAr ||
              tx.learningPath?.titleAr ||
              tx.diploma?.titleAr ||
              'برنامج تدريبي',
            grossAmountCents: tx.amountCents,
            currency: tx.currency,
            paymentMethodLabelAr:
              provider === 'SHA7NAWY'
                ? 'شحناوي (محافظ إلكترونية)'
                : provider === 'KASHIER'
                  ? 'Kashier (بطاقة / محفظة)'
                  : provider === 'EASYKASH'
                    ? 'EasyKash (إيزي كاش)'
                    : 'الدفع الإلكتروني',
          });
        });

        await this.audit.log({
          actorId: tx.userId,
          action: 'DIRECT_PROGRAM_PURCHASE_ACTIVATED',
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: {
            provider,
            providerTxId,
            merchantOrderId: tx.merchantOrderId,
            targetType: tx.targetType,
            amountCents: tx.amountCents,
          },
        });
      } else {
        await this.prisma.$transaction(async (db) => {
          const currentTx = await db.paymentTransaction.findUnique({ where: { id: tx.id } });
          if (currentTx?.status === 'PAID') return;
          if (!tx.planId || !tx.plan) {
            throw new BadRequestException('خطة العضوية المرتبطة بالمعاملة غير موجودة');
          }
          const now = new Date();
          const existingActive = await db.subscription.findFirst({
            where: {
              userId: tx.userId,
              status: 'ACTIVE',
              currentPeriodEnd: { gt: now },
            },
            orderBy: { currentPeriodEnd: 'desc' },
          });
          const baseStart = existingActive ? existingActive.currentPeriodEnd : now;
          const durationDays = tx.plan.interval === 'ANNUAL' ? 365 : 30;
          const periodEnd = new Date(baseStart.getTime() + durationDays * 24 * 60 * 60 * 1000);
          const sub = await db.subscription.create({
            data: {
              userId: tx.userId,
              planId: tx.planId,
              planRevisionId: tx.plan.currentRevisionId!,
              status: 'ACTIVE',
              currentPeriodStart: now,
              currentPeriodEnd: periodEnd,
              autoRenewSupported:
                provider === 'PAYMOB' ? this.paymob.hasRecurringEnabled : false,
            },
          });
          await db.paymentTransaction.update({
            where: { id: tx.id },
            data: {
              ...commonTxUpdateData,
              subscriptionId: sub.id,
            },
          });
        });

        await this.audit.log({
          actorId: tx.userId,
          action: `SUBSCRIPTION_ACTIVATED_${provider}`,
          entityType: 'PaymentTransaction',
          entityId: tx.id,
          metadata: { providerTxId, merchantOrderId: tx.merchantOrderId },
        });
      }
    } else if (outcome === 'FAILED') {
      await this.prisma.$transaction(async (db) => {
        const currentTx = await db.paymentTransaction.findUnique({ where: { id: tx.id } });
        if (currentTx?.status === 'PAID' || currentTx?.status === 'REFUNDED') {
          return;
        }
        await db.paymentTransaction.update({
          where: { id: tx.id },
          data: {
            status: 'FAILED',
            ...(provider === 'PAYMOB'
              ? { paymobTransactionId: providerTxId }
              : { providerTransactionId: providerTxId }),
            rawCallbackPayload: params.rawPayload as any,
            verifiedHmac: true,
            failureReason: params.failureReason || 'Payment declined',
          },
        });
        await releaseCouponRedemptionForPaymentTx(db, tx.id);
        if (tx.targetType === 'OFFLINE_EVENT' && tx.eventRegistration) {
          await db.offlineEventRegistration.update({
            where: { id: tx.eventRegistration.id },
            data: { status: 'CANCELLED', cancelledAt: new Date() },
          });
        }
      });
    }

    const updated = await this.prisma.paymentTransaction.findUnique({ where: { id: tx.id } });
    return {
      deduplicated: false,
      transactionId: tx.id,
      status: updated?.status,
    };
  }

  /**
   * Verified & idempotent Kashier webhook processor (handles both PaymentTransaction & Order webhooks).
   */
  async processKashierWebhook(payload: Record<string, any>, headerSignature?: string) {
    const data = payload?.data ?? {};
    const merchantOrderId = data?.merchantOrderId ? String(data.merchantOrderId) : '';
    const existingTx = merchantOrderId
      ? await this.prisma.paymentTransaction.findFirst({
          where: { merchantOrderId },
          include: {
            plan: true,
            event: true,
            eventRegistration: true,
            course: { include: { publishedVersion: { select: { titleAr: true, titleEn: true } } } },
            learningPath: true,
            diploma: true,
            directPurchase: true,
          },
        })
      : null;

    const modeHint =
      existingTx?.providerMode === 'LIVE'
        ? 'LIVE'
        : existingTx?.providerMode === 'TEST'
          ? 'TEST'
          : null;

    const kashierClient = this.getKashierClient();
    const sigCheck = await kashierClient.verifyWebhookSignatureAsync(
      payload,
      headerSignature,
      modeHint,
    );

    if (!sigCheck.valid) {
      await this.prisma.webhookEvent
        .create({
          data: {
            provider: 'KASHIER',
            externalEventId: `invalid_kashier_${randomUUID()}`,
            eventType: String(payload?.event || 'pay'),
            signatureValid: false,
            payload: payload as any,
            processingError: sigCheck.reason || 'Invalid Kashier HMAC signature',
          },
        })
        .catch(() => {});
      throw new UnauthorizedException('توقيع إشعار Kashier غير صالح');
    }

    const kashierTxId = data.transactionId
      ? String(data.transactionId)
      : data.kashierOrderId
        ? String(data.kashierOrderId)
        : undefined;
    const statusUpper = String(data.status || '').toUpperCase();
    const eventLower = String(payload?.event || 'pay').toLowerCase();
    const externalEventId = `kashier_${
      kashierTxId || merchantOrderId || randomUUID()
    }_${eventLower}_${statusUpper}`;

    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { externalEventId },
    });
    if (existingEvent) {
      return { deduplicated: true, processedAt: existingEvent.processedAt };
    }

    await this.prisma.webhookEvent.create({
      data: {
        provider: 'KASHIER',
        externalEventId,
        eventType: String(payload?.event || 'pay'),
        signatureValid: true,
        payload: payload as any,
      },
    });

    const outcome: 'PAID' | 'FAILED' | 'REFUNDED' | 'CANCELLED' | 'PENDING' =
      eventLower === 'refund' || eventLower === 'partial_refund' || eventLower === 'reversal'
        ? 'REFUNDED'
        : eventLower === 'void'
          ? 'CANCELLED'
          : statusUpper === 'SUCCESS'
            ? 'PAID'
            : statusUpper === 'FAILURE' || statusUpper === 'FAILED' || eventLower === 'reject'
              ? 'FAILED'
              : 'PENDING';

    const amountCents =
      data.amount !== undefined && data.amount !== null
        ? Math.round(Number(data.amount) * 100)
        : undefined;
    const currency = data.currency ? String(data.currency).toUpperCase() : undefined;
    const merchantId = data.merchantId ? String(data.merchantId) : undefined;

    if (!existingTx) {
      if (merchantOrderId && this.orderWebhookDelegate) {
        const ordRes = await this.orderWebhookDelegate.handleExternalGatewayOutcome({
          provider: 'KASHIER',
          orderNumber: merchantOrderId,
          outcome: outcome === 'CANCELLED' ? 'FAILED' : outcome,
          externalTxId: kashierTxId,
          providerSessionId: undefined,
          amountCents,
          currency,
          merchantId,
          channel: data.method ? String(data.method) : undefined,
          rawPayload: payload,
          failureReason: String(data?.transactionResponseMessage?.ar || data?.status || 'Failed'),
        });
        if (ordRes) {
          await this.prisma.webhookEvent.update({
            where: { externalEventId },
            data: { processedAt: new Date() },
          });
          return ordRes;
        }
      }
      await this.prisma.webhookEvent.update({
        where: { externalEventId },
        data: { processingError: 'Transaction not found' },
      });
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    const res = await this.applyPaymentTransactionOutcome({
      tx: existingTx,
      provider: 'KASHIER',
      outcome,
      providerTransactionId: kashierTxId,
      providerOrderId: data.kashierOrderId ? String(data.kashierOrderId) : undefined,
      providerMethod: data.method ? String(data.method) : undefined,
      incomingAmountCents: amountCents,
      incomingCurrency: currency,
      incomingMerchantId: merchantId,
      rawPayload: payload,
      failureReason: String(
        data?.transactionResponseMessage?.en || data?.transactionResponseCode || 'Kashier payment failed',
      ),
    });

    await this.prisma.webhookEvent.update({
      where: { externalEventId },
      data: { processedAt: new Date() },
    });

    return res;
  }

  /**
   * Verified & idempotent Sha7nawy webhook processor.
   * Verifies `X-Sha7nawy-Signature-256` against exact raw request body bytes via Secret Key;
   * if header/rawBody cannot verify locally, reconciles directly with `GET /api/v2/payment-link/info/{token|order_id}`
   * before granting access or marking PAID.
   */
  async processSha7nawyWebhook(params: {
    rawBody?: Buffer | string;
    payload: Record<string, any>;
    signatureHeader?: string;
    eventHeader?: string;
    deliveryHeader?: string;
  }) {
    const shaClient = this.getSha7nawyClient();
    const creds = await shaClient.resolveRuntimeCredentials();
    const parsedFromBody = shaClient.parseLinkInfoOutcome({
      ...params.payload,
      event: params.eventHeader || params.payload?.event,
    });

    let hmacVerified = Boolean(
      creds.secretKey &&
        shaClient.verifyWebhookHmacRaw(params.rawBody, params.signatureHeader, creds.secretKey),
    );
    let authoritativeData = parsedFromBody;
    let combinedPayload: Record<string, any> = params.payload;

    if (!hmacVerified) {
      // Never accept an unsigned/forged webhook on faith: query authoritative endpoint via Secret Key
      // Only trust fallback lookup if authoritative server explicitly confirms a terminal paid/failed state
      const lookupOrderId = parsedFromBody.orderId || '';
      const lookupToken = parsedFromBody.token || null;
      if ((lookupOrderId || lookupToken) && creds.secretKey) {
        const reconciled = await shaClient.reconcilePaymentLink({
          token: lookupToken,
          merchantOrderId: lookupOrderId,
        });
        if (reconciled.rawPayload && reconciled.outcome !== 'PENDING') {
          hmacVerified = true;
          authoritativeData = reconciled;
          combinedPayload = { webhook: params.payload, reconciled: reconciled.rawPayload };
        }
      }
    }

    if (!hmacVerified) {
      await this.prisma.webhookEvent
        .create({
          data: {
            provider: 'SHA7NAWY',
            externalEventId: `invalid_sha7nawy_${randomUUID()}`,
            eventType: String(params.eventHeader || params.payload?.event || 'webhook'),
            signatureValid: false,
            payload: params.payload as any,
            processingError: 'Invalid Sha7nawy signature and authoritative lookup failed',
          },
        })
        .catch(() => {});
      throw new UnauthorizedException('توقيع إشعار شحناوي غير صالح أو تعذر التحقق من مصدره');
    }

    const orderRef = authoritativeData.orderId || parsedFromBody.orderId || '';
    const tokenRef = authoritativeData.token || parsedFromBody.token || '';
    const externalEventId = `sha7nawy_${
      params.deliveryHeader || authoritativeData.transactionId || tokenRef || orderRef || randomUUID()
    }_${authoritativeData.outcome}`;

    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { externalEventId },
    });
    if (existingEvent) {
      return { deduplicated: true, processedAt: existingEvent.processedAt };
    }

    await this.prisma.webhookEvent.create({
      data: {
        provider: 'SHA7NAWY',
        externalEventId,
        eventType: String(params.eventHeader || params.payload?.event || authoritativeData.outcome),
        signatureValid: true,
        payload: combinedPayload as any,
      },
    });

    const existingTx = await this.prisma.paymentTransaction.findFirst({
      where: {
        OR: [
          ...(orderRef ? [{ merchantOrderId: orderRef }] : []),
          ...(tokenRef ? [{ provider: 'SHA7NAWY', providerSessionId: tokenRef }] : []),
        ],
      },
      include: {
        plan: true,
        event: true,
        eventRegistration: true,
        course: { include: { publishedVersion: { select: { titleAr: true, titleEn: true } } } },
        learningPath: true,
        diploma: true,
        directPurchase: true,
      },
    });

    if (!existingTx) {
      if ((orderRef || tokenRef) && this.orderWebhookDelegate) {
        const ordRes = await this.orderWebhookDelegate.handleExternalGatewayOutcome({
          provider: 'SHA7NAWY',
          orderNumber: orderRef,
          providerSessionId: tokenRef || undefined,
          outcome: authoritativeData.outcome,
          externalTxId: authoritativeData.transactionId,
          amountCents: authoritativeData.amountCents,
          currency: authoritativeData.currency,
          channel: authoritativeData.method,
          rawPayload: combinedPayload,
          failureReason: authoritativeData.failureReason,
        });
        if (ordRes) {
          await this.prisma.webhookEvent.update({
            where: { externalEventId },
            data: { processedAt: new Date() },
          });
          return ordRes;
        }
      }
      await this.prisma.webhookEvent.update({
        where: { externalEventId },
        data: { processingError: 'Transaction not found' },
      });
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    const res = await this.applyPaymentTransactionOutcome({
      tx: existingTx,
      provider: 'SHA7NAWY',
      outcome: authoritativeData.outcome,
      providerTransactionId: authoritativeData.transactionId,
      providerOrderId: orderRef || tokenRef,
      providerMethod: authoritativeData.method,
      incomingAmountCents: authoritativeData.amountCents,
      incomingCurrency: authoritativeData.currency,
      rawPayload: combinedPayload,
      failureReason: authoritativeData.failureReason,
    });

    await this.prisma.webhookEvent.update({
      where: { externalEventId },
      data: { processedAt: new Date() },
    });

    return res;
  }

  /**
   * Verified & idempotent EasyKash webhook processor.
   * Verifies `signatureHash` using HMAC-SHA512 over concatenated fields:
   * ProductCode + Amount + ProductType + PaymentMethod + status + easykashRef + customerReference.
   * Supports DirectPayV1 webhooks for Subscriptions, Direct Purchases, Offline Events, and Cart Orders.
   */
  async processEasykashWebhook(payload: Record<string, any>) {
    const easyClient = this.getEasykashClient();
    const creds = await easyClient.resolveRuntimeCredentials();
    const parsedFromBody = easyClient.parseTransactionOutcome(payload);

    let signatureVerified = Boolean(
      creds.hmacSecret && easyClient.verifyWebhookSignature(payload, creds.hmacSecret),
    );
    let authoritativeData = parsedFromBody;
    let combinedPayload: Record<string, any> = payload;

    // Never accept unsigned/tampered payloads on faith; only reconcile via API if webhook omitted signatureHash
    if (!signatureVerified && !payload?.signatureHash && parsedFromBody.customerReference && creds.apiKey) {
      const reconciled = await easyClient.reconcilePayment({
        customerReference: parsedFromBody.customerReference,
      });
      if (reconciled.rawPayload && reconciled.outcome !== 'PENDING') {
        signatureVerified = true;
        authoritativeData = reconciled;
        combinedPayload = { webhook: payload, reconciled: reconciled.rawPayload };
      }
    }

    if (!signatureVerified) {
      await this.prisma.webhookEvent
        .create({
          data: {
            provider: 'EASYKASH',
            externalEventId: `invalid_easykash_${randomUUID()}`,
            eventType: String(payload?.status || 'webhook'),
            signatureValid: false,
            payload: payload as any,
            processingError: 'Invalid EasyKash HMAC-SHA512 signatureHash',
          },
        })
        .catch(() => {});
      throw new UnauthorizedException('توقيع إشعار EasyKash غير صالح');
    }

    const customerRef = authoritativeData.customerReference || parsedFromBody.customerReference || '';
    const easykashRef = authoritativeData.easykashRef || parsedFromBody.easykashRef || '';
    const externalEventId = `easykash_${easykashRef || customerRef || randomUUID()}_${
      authoritativeData.outcome
    }`;

    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { externalEventId },
    });
    if (existingEvent) {
      return { deduplicated: true, processedAt: existingEvent.processedAt };
    }

    await this.prisma.webhookEvent.create({
      data: {
        provider: 'EASYKASH',
        externalEventId,
        eventType: String(payload?.status || authoritativeData.outcome),
        signatureValid: true,
        payload: combinedPayload as any,
      },
    });

    const existingTx = customerRef
      ? await this.prisma.paymentTransaction.findFirst({
          where: {
            OR: [
              { merchantOrderId: customerRef },
              { provider: 'EASYKASH', providerSessionId: customerRef },
            ],
          },
          include: {
            plan: true,
            event: true,
            eventRegistration: true,
            course: { include: { publishedVersion: { select: { titleAr: true, titleEn: true } } } },
            learningPath: true,
            diploma: true,
            directPurchase: true,
          },
        })
      : null;

    if (!existingTx) {
      if (customerRef && this.orderWebhookDelegate) {
        const ordRes = await this.orderWebhookDelegate.handleExternalGatewayOutcome({
          provider: 'EASYKASH',
          orderNumber: customerRef,
          providerSessionId: customerRef,
          outcome: authoritativeData.outcome,
          externalTxId: easykashRef || customerRef,
          amountCents: authoritativeData.amountCents,
          currency: authoritativeData.currency || 'EGP',
          channel: authoritativeData.method,
          rawPayload: combinedPayload,
          failureReason: authoritativeData.failureReason,
        });
        if (ordRes) {
          await this.prisma.webhookEvent.update({
            where: { externalEventId },
            data: { processedAt: new Date() },
          });
          return ordRes;
        }
      }
      await this.prisma.webhookEvent.update({
        where: { externalEventId },
        data: { processingError: 'Transaction not found' },
      });
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    const res = await this.applyPaymentTransactionOutcome({
      tx: existingTx,
      provider: 'EASYKASH',
      outcome: authoritativeData.outcome,
      providerTransactionId: easykashRef || customerRef,
      providerOrderId: customerRef,
      providerMethod: authoritativeData.method,
      incomingAmountCents: authoritativeData.amountCents,
      incomingCurrency: authoritativeData.currency || existingTx.currency || 'EGP',
      rawPayload: combinedPayload,
      failureReason: authoritativeData.failureReason,
    });

    await this.prisma.webhookEvent.update({
      where: { externalEventId },
      data: { processedAt: new Date() },
    });

    return res;
  }

  /**
   * Settles a paid Course/Program transaction across:
   * - Rule 3: ProgramFinancialAccount + ProgramLedgerEntry
   * - Rule 4: InstructorFinancialAccount + InstructorStatementEntry (per assigned instructor share %)
   * - Rule 5: Separate FinancialPaymentRecord
   */
  private async settleProgramPaymentInDb(
    db: any,
    params: {
      transactionId: string;
      payerUserId: string;
      targetType: CertificateTargetType;
      courseId?: string | null;
      learningPathId?: string | null;
      diplomaId?: string | null;
      programTitleSnapshot: string;
      grossAmountCents: number;
      currency: string;
      paymentMethodLabelAr?: string;
    },
  ) {
    // 1. Resolve instructor assignments for this program
    const assignments: Array<{ instructorId: string; revenueSharePercent: number }> =
      await db.programInstructorAssignment.findMany({
        where: {
          ...(params.courseId ? { courseId: params.courseId } : {}),
          ...(params.learningPathId ? { learningPathId: params.learningPathId } : {}),
          ...(params.diplomaId ? { diplomaId: params.diplomaId } : {}),
        },
        select: { instructorId: true, revenueSharePercent: true },
      });

    if (assignments.length === 0 && params.courseId) {
      const course = await db.course.findUnique({
        where: { id: params.courseId },
        select: { instructorId: true },
      });
      if (course?.instructorId) {
        assignments.push({ instructorId: course.instructorId, revenueSharePercent: 35 });
      }
    }

    const allocations = assignments
      .filter((a) => a.revenueSharePercent > 0)
      .map((a) => ({
        instructorId: a.instructorId,
        sharePercent: a.revenueSharePercent,
        netAmountCents: Math.round(params.grossAmountCents * (a.revenueSharePercent / 100)),
      }));

    const totalInstructorShareCents = allocations.reduce((sum, a) => sum + a.netAmountCents, 0);
    const platformShareCents = Math.max(0, params.grossAmountCents - totalInstructorShareCents);

    // 2. Create separate FinancialPaymentRecord (Rule 5)
    const paymentRecord = await db.financialPaymentRecord.create({
      data: {
        referenceCode: `FIN-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`,
        direction: 'INBOUND',
        targetType: params.targetType,
        courseId: params.courseId ?? null,
        learningPathId: params.learningPathId ?? null,
        diplomaId: params.diplomaId ?? null,
        programTitleSnapshot: params.programTitleSnapshot,
        payerUserId: params.payerUserId,
        paymentTransactionId: params.transactionId,
        grossAmountCents: params.grossAmountCents,
        instructorShareCents: totalInstructorShareCents,
        platformShareCents,
        currency: params.currency,
        paymentMethodAr: params.paymentMethodLabelAr || 'الدفع الإلكتروني',
        status: 'PAID',
        notesAr: `سداد اشتراك مستقل في: ${params.programTitleSnapshot}`,
      },
    });

    // 3. Upsert & credit independent ProgramFinancialAccount (Rule 3)
    const whereProgramAcc = params.courseId
      ? { courseId: params.courseId }
      : params.learningPathId
        ? { learningPathId: params.learningPathId }
        : { diplomaId: params.diplomaId! };

    const programAccount = await db.programFinancialAccount.upsert({
      where: whereProgramAcc,
      update: {
        totalGrossRevenueCents: { increment: params.grossAmountCents },
        totalInstructorShareCents: { increment: totalInstructorShareCents },
        totalPlatformShareCents: { increment: platformShareCents },
        netBalanceCents: { increment: platformShareCents },
      },
      create: {
        accountCode: `PRG-${randomUUID().slice(0, 8).toUpperCase()}`,
        targetType: params.targetType,
        courseId: params.courseId ?? null,
        learningPathId: params.learningPathId ?? null,
        diplomaId: params.diplomaId ?? null,
        currency: params.currency,
        totalGrossRevenueCents: params.grossAmountCents,
        totalInstructorShareCents: totalInstructorShareCents,
        totalPlatformShareCents: platformShareCents,
        netBalanceCents: platformShareCents,
      },
    });

    await db.programLedgerEntry.create({
      data: {
        accountId: programAccount.id,
        type: 'CREDIT_PURCHASE',
        amountCents: params.grossAmountCents,
        instructorShareCents: totalInstructorShareCents,
        platformShareCents,
        balanceAfterCents: programAccount.netBalanceCents,
        descriptionAr: `إيراد اشتراك متدرب في "${params.programTitleSnapshot}"`,
        paymentRecordId: paymentRecord.id,
        createdById: params.payerUserId,
      },
    });

    // 4. Upsert & credit each assigned Instructor's independent account statement (Rule 4)
    for (const alloc of allocations.sort((a, b) => a.instructorId.localeCompare(b.instructorId))) {
      const instAccount = await db.instructorFinancialAccount.upsert({
        where: { instructorId_currency: { instructorId: alloc.instructorId, currency: params.currency } },
        update: {
          totalEarnedCents: { increment: alloc.netAmountCents },
          pendingBalanceCents: { increment: alloc.netAmountCents },
        },
        create: {
          accountCode: `INS-${randomUUID().slice(0, 8).toUpperCase()}`,
          instructorId: alloc.instructorId,
          currency: params.currency,
          totalEarnedCents: alloc.netAmountCents,
          pendingBalanceCents: alloc.netAmountCents,
        },
      });

      await db.instructorStatementEntry.create({
        data: {
          accountId: instAccount.id,
          instructorId: alloc.instructorId,
          type: 'DEBIT_INSTRUCTOR_SHARE',
          targetType: params.targetType,
          courseId: params.courseId ?? null,
          learningPathId: params.learningPathId ?? null,
          diplomaId: params.diplomaId ?? null,
          programTitleSnapshot: params.programTitleSnapshot,
          grossAmountCents: params.grossAmountCents,
          sharePercent: alloc.sharePercent,
          netAmountCents: alloc.netAmountCents,
          balanceAfterCents: instAccount.pendingBalanceCents,
          descriptionAr: `نسبة المدرب (${alloc.sharePercent}%) من اشتراك "${params.programTitleSnapshot}"`,
          paymentRecordId: paymentRecord.id,
          createdById: params.payerUserId,
        },
      });
    }
  }

  /**
   * Sandbox-only helper endpoint that builds a validly HMAC-signed Paymob webhook payload
   * and feeds it directly through the exact same verified processPaymobWebhook pipeline.
   * Disabled completely when PAYMOB_MODE=live.
   */
  async triggerSandboxOutcome(
    userId: string,
    merchantOrderId: string,
    outcome: 'PAID' | 'FAILED',
  ) {
    if (!this.paymob.isSandboxMode) {
      throw new ForbiddenException('الدفع التجريبي غير متاح حالياً');
    }

    const tx = await this.prisma.paymentTransaction.findUnique({
      where: { merchantOrderId },
    });
    if (!tx || tx.userId !== userId) {
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    const secret = process.env.PAYMOB_HMAC_SECRET || 'bosla_sandbox_hmac_secret';
    const obj: Record<string, any> = {
      id: Math.floor(100000000 + Math.random() * 900000000),
      pending: false,
      amount_cents: tx.amountCents,
      success: outcome === 'PAID',
      is_auth: false,
      is_capture: false,
      is_standalone_payment: true,
      is_voided: false,
      is_refunded: false,
      is_3d_secure: true,
      integration_id: Number(process.env.PAYMOB_INTEGRATION_ID_CARD || 1),
      has_parent_transaction: false,
      order: {
        id: tx.paymobOrderId || 900001,
        merchant_order_id: tx.merchantOrderId,
      },
      created_at: new Date().toISOString(),
      currency: tx.currency,
      source_data: {
        type: 'card',
        pan: '2346',
        sub_type: 'MasterCard',
      },
      owner: 1,
      error_occured: outcome === 'FAILED',
      data: {
        message: outcome === 'PAID' ? 'Approved' : 'Sandbox test card declined',
      },
    };

    const hmac = this.paymob.computeTransactionHmac(obj, secret);
    return this.processPaymobWebhook({ type: 'TRANSACTION', obj }, hmac);
  }

  async getTransactionStatus(userId: string, merchantOrderId: string) {
    const includeShape = {
      plan: { select: { nameAr: true, nameEn: true, interval: true, currentRevisionId: true } },
      subscription: true,
      course: {
        select: {
          id: true,
          slug: true,
          publishedVersion: { select: { titleAr: true, titleEn: true, thumbnailUrl: true } },
        },
      },
      learningPath: {
        select: { id: true, slug: true, titleAr: true, titleEn: true, thumbnailUrl: true },
      },
      diploma: {
        select: { id: true, slug: true, titleAr: true, titleEn: true, thumbnailUrl: true },
      },
      directPurchase: true,
      event: {
        select: {
          id: true,
          slug: true,
          titleAr: true,
          titleEn: true,
          cityAr: true,
          cityEn: true,
          venueNameAr: true,
          venueNameEn: true,
          startsAt: true,
          thumbnailUrl: true,
        },
      },
      eventRegistration: {
        select: {
          id: true,
          ticketCode: true,
          status: true,
          seatsCount: true,
          attendeeNameAr: true,
        },
      },
    } as const;

    let tx = await this.prisma.paymentTransaction.findUnique({
      where: { merchantOrderId },
      include: includeShape,
    });
    if (!tx || tx.userId !== userId) {
      throw new NotFoundException('معاملة الدفع غير موجودة');
    }

    // Reconcile directly with authoritative gateway API when user returns / reopens tab while still PENDING
    if (tx.status === 'INITIATED' || tx.status === 'PENDING') {
      if (tx.provider === 'KASHIER') {
        const rec = await this.getKashierClient()
          .reconcileAttempt({
            merchantOrderId: tx.merchantOrderId,
            sessionId: tx.providerSessionId,
            modeHint:
              tx.providerMode === 'LIVE' ? 'LIVE' : tx.providerMode === 'TEST' ? 'TEST' : null,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.applyPaymentTransactionOutcome({
            tx,
            provider: 'KASHIER',
            outcome: rec.outcome,
            providerTransactionId: rec.providerTransactionId,
            providerOrderId: rec.providerOrderId,
            providerMethod: rec.method,
            incomingAmountCents: rec.amountCents,
            incomingCurrency: rec.currency,
            incomingMerchantId: rec.merchantId,
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
          tx =
            (await this.prisma.paymentTransaction.findUnique({
              where: { merchantOrderId },
              include: includeShape,
            })) ?? tx;
        }
      } else if (tx.provider === 'SHA7NAWY') {
        const rec = await this.getSha7nawyClient()
          .reconcilePaymentLink({
            token: tx.providerSessionId,
            merchantOrderId: tx.merchantOrderId,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.applyPaymentTransactionOutcome({
            tx,
            provider: 'SHA7NAWY',
            outcome: rec.outcome,
            providerTransactionId: rec.transactionId,
            providerOrderId: rec.orderId || rec.token,
            providerMethod: rec.method,
            incomingAmountCents: rec.amountCents,
            incomingCurrency: rec.currency,
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
          tx =
            (await this.prisma.paymentTransaction.findUnique({
              where: { merchantOrderId },
              include: includeShape,
            })) ?? tx;
        }
      } else if (tx.provider === 'EASYKASH') {
        const rec = await this.getEasykashClient()
          .reconcilePayment({
            customerReference: tx.providerSessionId,
            merchantOrderId: tx.merchantOrderId,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.applyPaymentTransactionOutcome({
            tx,
            provider: 'EASYKASH',
            outcome: rec.outcome,
            providerTransactionId: rec.easykashRef || rec.customerReference,
            providerOrderId: rec.customerReference || tx.merchantOrderId,
            providerMethod: rec.method,
            incomingAmountCents: rec.amountCents,
            incomingCurrency: rec.currency || tx.currency || 'EGP',
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
          tx =
            (await this.prisma.paymentTransaction.findUnique({
              where: { merchantOrderId },
              include: includeShape,
            })) ?? tx;
        }
      }
    }

    return tx;
  }

  async cancelSubscription(userId: string, subscriptionId: string) {
    const sub = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!sub || sub.userId !== userId) {
      throw new NotFoundException('الاشتراك غير موجود');
    }
    if (sub.status !== 'ACTIVE') {
      throw new BadRequestException('لا يمكن إلغاء اشتراك غير نشط');
    }

    const updated = await this.prisma.subscription.update({
      where: { id: sub.id },
      data: {
        cancelAtPeriodEnd: true,
        cancelledAt: new Date(),
      },
    });

    await this.audit.log({
      actorId: userId,
      action: 'SUBSCRIPTION_CANCEL_REQUESTED',
      entityType: 'Subscription',
      entityId: sub.id,
    });

    return updated;
  }
}
