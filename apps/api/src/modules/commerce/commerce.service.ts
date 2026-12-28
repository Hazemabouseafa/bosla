import { coverage } from '../membership/public-offers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@bosla/db';
import {
  type ElectronicPaymentGatewayKey,
  cartAddItemSchema,
  couponCreateSchema,
  manualAllocationOverrideSchema,
  mulDivRoundHalfUp,
  normalizeCouponCode,
  orderAttributionOverrideSchema,
  orderPreviewOrCreateSchema,
  piastersToDecimalString,
  recordManualPaymentSchema,
  isAdminRole,
  toPiasters,
  wishlistToggleSchema,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import {
  assertCourseCapacityForEnrollmentTx,
  throwCourseCapacityExceededError,
} from '../../core/course-entitlement.helper';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';
import { creditCartInstructorShares } from '../finance/cart-instructor-shares';
import { CommissionEngineService } from '../finance/commission-engine.service';
import { KashierClient } from '../membership/kashier.client';
import {
  MembershipService,
  type OrderGatewayWebhookDelegate,
} from '../membership/membership.service';
import { PaymentSettingsService } from '../membership/payment-settings.service';
import { PaymobClient } from '../membership/paymob.client';
import { Sha7nawyClient } from '../membership/sha7nawy.client';
import { EasykashCheckoutError, EasykashClient } from '../membership/easykash.client';
import {
  coursePaymentReference, createHostedCourseCheckout,
  listHostedCourseGateways, supportsUsdCourseCheckout, verifyHostedCourseCheckout, type HostedCourseGateway,
} from './hosted-course-payments';
import { SellersService } from '../sellers/sellers.service';

@Injectable()
export class CommerceService implements OnModuleInit, OrderGatewayWebhookDelegate {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SellersService) private readonly sellers: SellersService,
    @Inject(CommissionEngineService) private readonly commissionEngine: CommissionEngineService,
    @Inject(PaymobClient) private readonly paymob: PaymobClient,
    @Optional() @Inject(KashierClient) private readonly kashier?: KashierClient,
    @Optional() @Inject(Sha7nawyClient) private readonly sha7nawy?: Sha7nawyClient,
    @Optional()
    @Inject(PaymentSettingsService)
    private readonly paymentSettings?: PaymentSettingsService,
    @Optional() @Inject(MembershipService) private readonly membership?: MembershipService,
    @Optional() @Inject(EasykashClient) private readonly easykash?: EasykashClient,
  ) {}

  onModuleInit() {
    this.membership?.registerOrderWebhookDelegate(this);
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

  // ============================================================
  // 1. SHOPPING CART
  // ============================================================

  async getCart(userId: string, referralCookieToken?: string, market?: string) {
    const usd = market === 'international';
    const [items, prefill] = await Promise.all([
      this.prisma.cartItem.findMany({
        where: { userId },
        orderBy: { addedAt: 'asc' },
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              priceCents: true,
              internationalPriceCents: true,
              compareAtPriceCents: true,
              currency: true,
              deliveryMode: true,
              allowIndividualPurchase: true,
              includedInMembership: true,
              maxCapacity: true,
              waitlistEnabled: true,
              publishedVersion: { select: { titleAr: true, thumbnailUrl: true } },
            },
          },
        },
      }),
      this.sellers.resolvePrefillFromReferralToken(referralCookieToken, userId),
    ]);

    const offers = items.length ? await coverage(this.prisma) : null;
    const mapped = items.map((ci) => ({
      id: ci.id,
      courseId: ci.courseId,
      addedAt: ci.addedAt,
      slug: ci.course.slug,
      titleAr: ci.course.publishedVersion?.titleAr || ci.course.slug,
      thumbnailUrl: ci.course.publishedVersion?.thumbnailUrl || null,
      priceCents: usd ? ci.course.internationalPriceCents : ci.course.priceCents,
      priceEgp: usd ? null : ci.course.priceCents / 100,
      deliveryMode: ci.course.deliveryMode,
      allowIndividualPurchase: ci.course.allowIndividualPurchase,
      includedInMembership: offers?.courses.has(ci.course.id) ?? false,
    }));

    const subtotalPiasters = mapped.reduce((sum, i) => sum + (i.priceCents ?? 0), 0);

    return {
      items: mapped,
      itemCount: mapped.length,
      subtotalEgp: usd ? null : subtotalPiasters / 100,
      subtotalCents: subtotalPiasters,
      currency: usd ? 'USD' : 'EGP',
      usdCheckoutAvailable: usd && supportsUsdCourseCheckout(),
      prefilledSellerCode: usd ? null : prefill?.code ?? null,
    };
  }

  private assertCourseCapacityAvailable(
    course: { maxCapacity: number | null; waitlistEnabled: boolean },
    enrollmentCount: number,
  ) {
    if (course.maxCapacity && enrollmentCount >= course.maxCapacity) {
      throwCourseCapacityExceededError(course.waitlistEnabled);
    }
  }

  async addToCart(userId: string, body: unknown) {
    const parsed = cartAddItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'معرف الكورس مطلوب');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: parsed.data.courseId },
      include: { _count: { select: { enrollments: true } } },
    });
    if (!course || course.status !== 'PUBLISHED') {
      throw new NotFoundException('الكورس غير متاح للشراء حالياً');
    }
    if (course.isFree) {
      throw new BadRequestException('هذا الكورس مجاني ويمكنك بدء مشاهدته مباشرة دون إضافته للسلة');
    }
    if (!course.allowIndividualPurchase) {
      throw new BadRequestException('هذا الكورس متاح ضمن الاشتراك فقط ولا يباع بشكل منفرد');
    }

    const existingPurchase = await this.prisma.directPurchase.findFirst({
      where: {
        userId,
        targetType: 'COURSE',
        courseId: course.id,
        status: 'ACTIVE',
        revokedAt: null,
      },
      select: { id: true },
    });
    if (existingPurchase) {
      throw new ConflictException('تم شراء هذا الكورس مسبقاً لحسابك — لا يمكن شراؤه مرة أخرى');
    }

    this.assertCourseCapacityAvailable(course, course._count.enrollments);

    await this.prisma.cartItem.upsert({
      where: { userId_courseId: { userId, courseId: course.id } },
      update: {},
      create: { userId, courseId: course.id },
    });

    return this.getCart(userId);
  }

  async mergeGuestCart(userId: string, courseIds: string[]) {
    const cleanIds = Array.from(
      new Set((courseIds || []).map((id) => String(id || '').trim()).filter(Boolean)),
    ).slice(0, 30);

    for (const courseId of cleanIds) {
      try {
        await this.addToCart(userId, { courseId });
      } catch {
        // Skip items already owned, unavailable, or free during guest->auth cart sync
      }
    }
    return this.getCart(userId);
  }

  async removeFromCart(userId: string, courseId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId, courseId } });
    return this.getCart(userId);
  }

  async clearCart(userId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId } });
    return { cleared: true };
  }

  // ============================================================
  // 1.5 WISHLIST (COURSES, LEARNING PATHS, DIPLOMAS)
  // ============================================================

  async getWishlist(userId: string) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId },
      include: {
        course: {
          include: {
            category: { select: { nameAr: true } },
            instructor: { select: { fullName: true } },
            publishedVersion: {
              select: {
                titleAr: true,
                thumbnailUrl: true,
                coverFocalX: true,
                coverFocalY: true,
                coverFitMode: true,
              },
            },
          },
        },
        learningPath: {
          select: {
            id: true,
            slug: true,
            titleAr: true,
            thumbnailUrl: true,
            coverFocalX: true,
            coverFocalY: true,
            coverFitMode: true,
            priceCents: true,
            currency: true,
            allowIndividualPurchase: true,
            includedInMembership: true,
          },
        },
        diploma: {
          select: {
            id: true,
            slug: true,
            titleAr: true,
            thumbnailUrl: true,
            coverFocalX: true,
            coverFocalY: true,
            coverFitMode: true,
            priceCents: true,
            currency: true,
            allowIndividualPurchase: true,
            includedInMembership: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((row) => {
      if (row.targetType === 'COURSE' && row.course) {
        return {
          id: row.id,
          targetType: 'COURSE' as const,
          targetId: row.course.id,
          slug: row.course.slug,
          titleAr: row.course.publishedVersion?.titleAr || row.course.slug,
          thumbnailUrl: row.course.publishedVersion?.thumbnailUrl ?? null,
          coverFocalX: row.course.publishedVersion?.coverFocalX ?? 50,
          coverFocalY: row.course.publishedVersion?.coverFocalY ?? 50,
          coverFitMode: row.course.publishedVersion?.coverFitMode ?? 'COVER',
          priceEgp: row.course.priceCents / 100,
          isFree: row.course.isFree,
          allowIndividualPurchase: row.course.allowIndividualPurchase,
          includedInMembership: row.course.includedInMembership,
          instructorNameAr: row.course.instructor?.fullName ?? null,
          categoryNameAr: row.course.category?.nameAr ?? null,
          createdAt: row.createdAt,
        };
      }
      if (row.targetType === 'LEARNING_PATH' && row.learningPath) {
        return {
          id: row.id,
          targetType: 'LEARNING_PATH' as const,
          targetId: row.learningPath.id,
          slug: row.learningPath.slug,
          titleAr: row.learningPath.titleAr,
          thumbnailUrl: row.learningPath.thumbnailUrl ?? null,
          coverFocalX: row.learningPath.coverFocalX ?? 50,
          coverFocalY: row.learningPath.coverFocalY ?? 50,
          coverFitMode: row.learningPath.coverFitMode ?? 'COVER',
          priceEgp: row.learningPath.priceCents / 100,
          isFree: false,
          allowIndividualPurchase: row.learningPath.allowIndividualPurchase,
          includedInMembership: row.learningPath.includedInMembership,
          instructorNameAr: null,
          categoryNameAr: 'مسار تعليمي',
          createdAt: row.createdAt,
        };
      }
      return {
        id: row.id,
        targetType: 'DIPLOMA' as const,
        targetId: row.diploma?.id || '',
        slug: row.diploma?.slug || '',
        titleAr: row.diploma?.titleAr || '',
        thumbnailUrl: row.diploma?.thumbnailUrl ?? null,
        coverFocalX: row.diploma?.coverFocalX ?? 50,
        coverFocalY: row.diploma?.coverFocalY ?? 50,
        coverFitMode: row.diploma?.coverFitMode ?? 'COVER',
        priceEgp: (row.diploma?.priceCents ?? 0) / 100,
        isFree: false,
        allowIndividualPurchase: Boolean(row.diploma?.allowIndividualPurchase),
        includedInMembership: Boolean(row.diploma?.includedInMembership),
        instructorNameAr: null,
        categoryNameAr: 'دبلومة متخصصة',
        createdAt: row.createdAt,
      };
    });
  }

  async toggleWishlist(userId: string, body: unknown) {
    const parsed = wishlistToggleSchema.parse(body ?? {});
    const whereClause =
      parsed.targetType === 'COURSE'
        ? { userId, targetType: 'COURSE' as const, courseId: parsed.targetId }
        : parsed.targetType === 'LEARNING_PATH'
          ? { userId, targetType: 'LEARNING_PATH' as const, learningPathId: parsed.targetId }
          : { userId, targetType: 'DIPLOMA' as const, diplomaId: parsed.targetId };

    const existing = await this.prisma.wishlistItem.findFirst({ where: whereClause });
    if (existing) {
      await this.prisma.wishlistItem.delete({ where: { id: existing.id } });
      return { saved: false, items: await this.getWishlist(userId) };
    }

    if (parsed.targetType === 'COURSE') {
      const c = await this.prisma.course.findUnique({ where: { id: parsed.targetId } });
      if (!c || c.status !== 'PUBLISHED') throw new NotFoundException('الكورس غير متاح');
    } else if (parsed.targetType === 'LEARNING_PATH') {
      const lp = await this.prisma.learningPath.findUnique({ where: { id: parsed.targetId } });
      if (!lp || lp.status !== 'PUBLISHED') throw new NotFoundException('المسار غير متاح');
    } else {
      const d = await this.prisma.diploma.findUnique({ where: { id: parsed.targetId } });
      if (!d || d.status !== 'PUBLISHED') throw new NotFoundException('الدبلومة غير متاحة');
    }

    await this.prisma.wishlistItem.create({
      data: {
        userId,
        targetType: parsed.targetType,
        courseId: parsed.targetType === 'COURSE' ? parsed.targetId : null,
        learningPathId: parsed.targetType === 'LEARNING_PATH' ? parsed.targetId : null,
        diplomaId: parsed.targetType === 'DIPLOMA' ? parsed.targetId : null,
      },
    });

    return { saved: true, items: await this.getWishlist(userId) };
  }

  async mergeWishlist(
    userId: string,
    items: Array<{ targetType: 'COURSE' | 'LEARNING_PATH' | 'DIPLOMA'; targetId: string }>,
  ) {
    for (const item of (items || []).slice(0, 40)) {
      try {
        const existing = await this.prisma.wishlistItem.findFirst({
          where: {
            userId,
            targetType: item.targetType,
            ...(item.targetType === 'COURSE'
              ? { courseId: item.targetId }
              : item.targetType === 'LEARNING_PATH'
                ? { learningPathId: item.targetId }
                : { diplomaId: item.targetId }),
          },
        });
        if (!existing) {
          await this.toggleWishlist(userId, item);
        }
      } catch {
        // Ignore unavailable target during merge
      }
    }
    return this.getWishlist(userId);
  }

  async removeWishlistItem(userId: string, itemId: string) {
    await this.prisma.wishlistItem.deleteMany({ where: { id: itemId, userId } });
    return this.getWishlist(userId);
  }

  // ============================================================
  // 2. COUPONS MANAGEMENT & DISCOUNT COMPUTATION
  // ============================================================

  async listCoupons() {
    return this.prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        applicableCourse: { select: { id: true, slug: true, publishedVersion: { select: { titleAr: true } } } },
        applicableLearningPath: { select: { id: true, slug: true, titleAr: true } },
        applicableDiploma: { select: { id: true, slug: true, titleAr: true } },
        applicablePlan: { select: { id: true, slug: true, nameAr: true } },
      },
    });
  }

  async createCoupon(actor: AuthenticatedContextUser, body: unknown, ipAddress?: string) {
    const parsed = couponCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات الكوبون غير صالحة');
    }

    const code = normalizeCouponCode(parsed.data.code);
    if (code.length < 3) {
      throw new BadRequestException('كود الكوبون يجب أن يكون 3 أحرف على الأقل');
    }

    const exists = await this.prisma.coupon.findUnique({ where: { code } });
    if (exists) throw new ConflictException('كود الكوبون مسجل بالفعل');

    const resolvedTargetType =
      parsed.data.applicableTargetType !== 'ALL'
        ? parsed.data.applicableTargetType
        : parsed.data.applicableCourseId
          ? 'COURSE'
          : parsed.data.applicableLearningPathId
            ? 'LEARNING_PATH'
            : parsed.data.applicableDiplomaId
              ? 'DIPLOMA'
              : parsed.data.applicablePlanId
                ? 'MEMBERSHIP_PLAN'
                : 'ALL';

    const saved = await this.prisma.coupon.create({
      data: {
        code,
        discountType: parsed.data.discountType,
        discountValue: piastersToDecimalString(toPiasters(parsed.data.discountValue)),
        maxDiscountAmount: parsed.data.maxDiscountAmount
          ? piastersToDecimalString(toPiasters(parsed.data.maxDiscountAmount))
          : null,
        minOrderAmount: parsed.data.minOrderAmount
          ? piastersToDecimalString(toPiasters(parsed.data.minOrderAmount))
          : null,
        applicableTargetType: resolvedTargetType,
        applicableCourseId: parsed.data.applicableCourseId ?? null,
        applicableLearningPathId: parsed.data.applicableLearningPathId ?? null,
        applicableDiplomaId: parsed.data.applicableDiplomaId ?? null,
        applicablePlanId: parsed.data.applicablePlanId ?? null,
        usageLimit: parsed.data.usageLimit ?? null,
        perUserLimit: parsed.data.perUserLimit ?? null,
        allowSellerStacking: parsed.data.allowSellerStacking ?? true,
        validFrom: parsed.data.validFrom ? new Date(parsed.data.validFrom) : new Date(),
        validTo: parsed.data.validTo ? new Date(parsed.data.validTo) : null,
        isActive: parsed.data.isActive,
        createdById: actor.id,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'COUPON_CREATED',
      entityType: 'Coupon',
      entityId: saved.id,
      metadata: { code: saved.code, discountType: saved.discountType, discountValue: saved.discountValue.toString() },
      ipAddress,
    });

    return saved;
  }

  async toggleCoupon(actor: AuthenticatedContextUser, couponId: string, isActive: boolean, ipAddress?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id: couponId } });
    if (!existing) throw new NotFoundException('الكوبون غير موجود');
    const updated = await this.prisma.coupon.update({ where: { id: couponId }, data: { isActive } });
    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: isActive ? 'COUPON_ACTIVATED' : 'COUPON_DEACTIVATED',
      entityType: 'Coupon',
      entityId: couponId,
      metadata: { code: existing.code },
      ipAddress,
    });
    return updated;
  }

  private async evaluateCouponForItems(
    rawCouponCode: string | null | undefined,
    items: Array<{ courseId: string; unitPricePiasters: number }>,
    userId?: string,
  ): Promise<{
    coupon: { id: string; code: string; allowSellerStacking: boolean; perUserLimit: number | null } | null;
    itemDiscounts: Map<string, number>;
    totalDiscountPiasters: number;
  }> {
    const itemDiscounts = new Map<string, number>();
    if (!rawCouponCode?.trim()) {
      return { coupon: null, itemDiscounts, totalDiscountPiasters: 0 };
    }

    const code = normalizeCouponCode(rawCouponCode);
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });
    const now = new Date();

    if (
      !coupon ||
      !coupon.isActive ||
      coupon.validFrom > now ||
      (coupon.validTo && coupon.validTo < now) ||
      (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit)
    ) {
      throw new BadRequestException('كوبون الخصم غير صالح أو منتهي الصلاحية');
    }

    if (
      coupon.applicableTargetType !== 'ALL' &&
      coupon.applicableTargetType !== 'COURSE'
    ) {
      throw new BadRequestException('هذا الكوبون مخصص للباقات أو الدبلومات وليس لسلة الكورسات');
    }

    if (userId && coupon.perUserLimit !== null) {
      const usedByUser = await this.prisma.couponRedemption.count({
        where: { couponId: coupon.id, userId },
      });
      if (usedByUser >= coupon.perUserLimit) {
        throw new BadRequestException('لقد استنفدت الحد الأقصى المسموح لحسابك لاستخدام هذا الكوبون');
      }
    }

    const eligibleItems = coupon.applicableCourseId
      ? items.filter((i) => i.courseId === coupon.applicableCourseId)
      : items;
    if (eligibleItems.length === 0) {
      throw new BadRequestException('كوبون الخصم لا ينطبق على الكورسات المختارة');
    }

    const eligibleSubtotal = eligibleItems.reduce((s, i) => s + i.unitPricePiasters, 0);
    const orderSubtotal = items.reduce((s, i) => s + i.unitPricePiasters, 0);

    if (coupon.minOrderAmount && orderSubtotal < toPiasters(coupon.minOrderAmount.toString())) {
      throw new BadRequestException(
        `الحد الأدنى لاستخدام هذا الكوبون هو ${coupon.minOrderAmount.toString()} ج.م`,
      );
    }

    let totalDiscount = 0;
    if (coupon.discountType === 'PERCENT') {
      const pctPiasters = toPiasters(coupon.discountValue.toString()); // 10.00% -> 1000
      totalDiscount = mulDivRoundHalfUp(eligibleSubtotal, pctPiasters, 10_000);
    } else {
      totalDiscount = toPiasters(coupon.discountValue.toString());
    }

    if (coupon.maxDiscountAmount) {
      totalDiscount = Math.min(totalDiscount, toPiasters(coupon.maxDiscountAmount.toString()));
    }
    totalDiscount = Math.min(totalDiscount, eligibleSubtotal);

    // Distribute discount across eligible items proportionally (exact piasters, remainder on last item)
    let distributed = 0;
    for (let idx = 0; idx < eligibleItems.length; idx++) {
      const item = eligibleItems[idx];
      let share = 0;
      if (idx === eligibleItems.length - 1) {
        share = totalDiscount - distributed;
      } else {
        share = mulDivRoundHalfUp(totalDiscount, item.unitPricePiasters, eligibleSubtotal);
      }
      share = Math.min(share, item.unitPricePiasters);
      distributed += share;
      itemDiscounts.set(item.courseId, share);
    }

    return {
      coupon: {
        id: coupon.id,
        code: coupon.code,
        allowSellerStacking: coupon.allowSellerStacking,
        perUserLimit: coupon.perUserLimit,
      },
      itemDiscounts,
      totalDiscountPiasters: distributed,
    };
  }

  // ============================================================
  // 3. ORDER PREVIEW & MULTI-COURSE ORDER CREATION
  // ============================================================

  async previewOrBuildOrderPricing(params: {
    user: AuthenticatedContextUser;
    body: unknown;
    referralCookieToken?: string;
    ipAddress?: string;
    enforceSellerRateLimit: boolean;
  }) {
    const parsed = orderPreviewOrCreateSchema.safeParse(params.body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات الطلب غير صالحة');
    }

    const data = parsed.data;
    const currency: 'EGP' | 'USD' = data.market === 'international' ? 'USD' : 'EGP';
    if (currency === 'USD' && (data.couponCode || data.sellerCode)) {
      throw new BadRequestException('الأكواد الحالية مخصصة للطلبات بالجنيه المصري');
    }
    const uniqueCourseIds = Array.from(new Set(data.courseIds));
    const courses = await this.prisma.course.findMany({
      where: { id: { in: uniqueCourseIds } },
      include: {
        publishedVersion: { select: { titleAr: true } },
        _count: { select: { enrollments: true } },
      },
    });

    if (courses.length !== uniqueCourseIds.length) {
      throw new NotFoundException('أحد الكورسات المختارة غير موجود');
    }

    const existingDirectOwned = await this.prisma.directPurchase.findMany({
      where: {
        userId: params.user.id,
        targetType: 'COURSE',
        courseId: { in: uniqueCourseIds },
        status: 'ACTIVE',
        revokedAt: null,
      },
      select: { courseId: true },
    });
    const ownedSet = new Set(existingDirectOwned.map((o) => o.courseId).filter(Boolean));

    // Preserve exact cart / checkout item ordering (important for sequential payment allocation!)
    const courseById = new Map(courses.map((c) => [c.id, c]));
    const orderedCourses = uniqueCourseIds.map((id) => {
      const c = courseById.get(id)!;
      if (ownedSet.has(c.id)) {
        throw new ConflictException(`تم شراء الكورس (${c.publishedVersion?.titleAr || c.slug}) لحسابك مسبقاً — لا يمكن تكرار الشراء`);
      }
      if (c.status !== 'PUBLISHED' || !c.allowIndividualPurchase) {
        throw new BadRequestException(`الكورس (${c.publishedVersion?.titleAr || c.slug}) غير متاح للشراء المنفرد حالياً`);
      }
      this.assertCourseCapacityAvailable(c, c._count.enrollments);
      if (currency === 'USD' && (!c.internationalPriceCents || c.internationalPriceCents < 1)) {
        throw new BadRequestException(`لم يُحدَّد السعر الدولي للكورس: ${c.publishedVersion?.titleAr || c.slug}`);
      }
      return c;
    });

    const baseItems = orderedCourses.map((c, idx) => ({
      courseId: c.id,
      slug: c.slug,
      titleAr: c.publishedVersion?.titleAr || c.slug,
      unitPricePiasters: currency === 'USD' ? c.internationalPriceCents! : c.priceCents,
      sortOrder: idx,
    }));

    const couponEval = await this.evaluateCouponForItems(
      data.couponCode,
      baseItems,
      params.user.id,
    );

    const pricedItems = baseItems.map((item) => {
      const discountPiasters = couponEval.itemDiscounts.get(item.courseId) ?? 0;
      const finalPricePiasters = Math.max(0, item.unitPricePiasters - discountPiasters);
      return {
        ...item,
        discountPiasters,
        finalPricePiasters,
      };
    });

    const subtotalPiasters = pricedItems.reduce((s, i) => s + i.unitPricePiasters, 0);
    const discountPiasters = pricedItems.reduce((s, i) => s + i.discountPiasters, 0);
    const totalPiastersVal = pricedItems.reduce((s, i) => s + i.finalPricePiasters, 0);

    // Resolve seller code: manual entry overrides referral; clearSellerPrefill removes prefill (AT-008..AT-011)
    let resolvedReferralId: string | null = null;
    let effectiveRawSellerCode: string | null = null;
    let sellerAttributionSource: 'MANUAL' | 'REFERRAL_PREFILL' | 'NONE' = 'NONE';

    if (data.sellerCode && data.sellerCode.trim().length > 0) {
      effectiveRawSellerCode = data.sellerCode.trim();
      sellerAttributionSource = 'MANUAL';
    } else if (currency === 'EGP' && !data.clearSellerPrefill) {
      const prefill = await this.sellers.resolvePrefillFromReferralToken(
        params.referralCookieToken,
        params.user.id,
      );
      if (prefill) {
        effectiveRawSellerCode = prefill.code;
        resolvedReferralId = prefill.referralId;
        sellerAttributionSource = 'REFERRAL_PREFILL';
      }
    }

    let sellerResult: {
      sellerId: string;
      sellerUserId: string;
      sellerCodeId: string;
      sellerCode: string;
      sellerName: string;
    } | null = null;
    let sellerCodeWarning: string | null = null;

    if (effectiveRawSellerCode) {
      const check = await this.sellers.validateSellerCodeForCheckout({
        rawCode: effectiveRawSellerCode,
        courseIds: uniqueCourseIds,
        buyer: {
          id: params.user.id,
          email: params.user.email,
          phoneE164: params.user.phoneE164,
        },
        ipAddress: params.ipAddress,
        enforceRateLimit: params.enforceSellerRateLimit,
      });

      if (!check.valid) {
        if (sellerAttributionSource === 'MANUAL') {
          throw new BadRequestException(check.message || 'كود البائع غير صالح أو غير متاح حالياً');
        }
        // If referral prefill became invalid or self-purchase, silently drop attribution and surface warning
        sellerCodeWarning = check.message || null;
        resolvedReferralId = null;
        sellerAttributionSource = 'NONE';
      } else if (check.seller && check.sellerCode) {
        if (couponEval.coupon && couponEval.coupon.allowSellerStacking === false) {
          if (sellerAttributionSource === 'MANUAL') {
            throw new BadRequestException('لا يمكن الجمع بين هذا الكوبون وكود الإحالة في نفس الطلب');
          }
          sellerCodeWarning = 'تم تجاهل كود الإحالة لأن الكوبون المطبّق لا يقبل الجمع مع العمولات';
          resolvedReferralId = null;
          sellerAttributionSource = 'NONE';
        } else {
          sellerResult = {
            sellerId: check.seller.id,
            sellerUserId: check.seller.userId,
            sellerCodeId: check.sellerCode.id,
            sellerCode: check.sellerCode.code,
            sellerName: check.seller.fullName,
          };
        }
      }
    }

    // Suspicious pattern check (AT-013): shared deviceFingerprint between buyer & seller account
    let isFlaggedSuspicious = false;
    let suspiciousReason: string | null = null;
    if (sellerResult && data.deviceFingerprint?.trim()) {
      const sellerUsedSameDevice = await this.prisma.order.findFirst({
        where: {
          userId: sellerResult.sellerUserId,
          deviceFingerprint: data.deviceFingerprint.trim(),
        },
        select: { id: true },
      });
      if (sellerUsedSameDevice) {
        isFlaggedSuspicious = true;
        suspiciousReason = 'تم رصد تطابق بصمة الجهاز مع حساب البائع — بانتظار المراجعة المالية';
      }
    }

    return {
      data,
      currency,
      pricedItems,
      subtotalPiasters,
      discountPiasters,
      totalPiasters: totalPiastersVal,
      coupon: couponEval.coupon,
      seller: sellerResult,
      referralId: sellerResult ? resolvedReferralId : null,
      sellerAttributionSource,
      sellerCodeWarning,
      isFlaggedSuspicious,
      suspiciousReason,
    };
  }

  async previewOrder(
    user: AuthenticatedContextUser,
    body: unknown,
    referralCookieToken?: string,
    ipAddress?: string,
  ) {
    const priced = await this.previewOrBuildOrderPricing({
      user,
      body,
      referralCookieToken,
      ipAddress,
      enforceSellerRateLimit: true,
    });

    return {
      items: priced.pricedItems.map((i) => ({
        courseId: i.courseId,
        slug: i.slug,
        titleAr: i.titleAr,
        unitPriceEgp: i.unitPricePiasters / 100,
        discountEgp: i.discountPiasters / 100,
        finalPriceEgp: i.finalPricePiasters / 100,
      })),
      subtotalEgp: priced.subtotalPiasters / 100,
      discountEgp: priced.discountPiasters / 100,
      totalEgp: priced.totalPiasters / 100,
      totalCents: priced.totalPiasters,
      currency: priced.currency,
      couponCode: priced.coupon?.code ?? null,
      sellerCode: priced.seller?.sellerCode ?? null,
      sellerName: priced.seller?.sellerName ?? null,
      sellerAttributionSource: priced.sellerAttributionSource,
      sellerCodeWarning: priced.sellerCodeWarning,
    };
  }

  async createOrder(
    user: AuthenticatedContextUser,
    body: unknown,
    referralCookieToken?: string,
    ipAddress?: string,
  ) {
    const priced = await this.previewOrBuildOrderPricing({
      user,
      body,
      referralCookieToken,
      ipAddress,
      enforceSellerRateLimit: true,
    });

    if (priced.data.expectedTotalCents !== undefined && priced.data.expectedTotalCents !== priced.totalPiasters) {
      throw new ConflictException('السعر اتغير. راجع إجمالي الطلب قبل الدفع');
    }
    if (priced.currency === 'USD' && (priced.data.paymentMethod !== 'GEIDEA' || !supportsUsdCourseCheckout())) {
      throw new BadRequestException('الدفع بالدولار متاح عبر جيديا عند تفعيله لحساب الأكاديمية');
    }
    const hostedProvider = priced.data.paymentMethod === 'GEIDEA' ? 'GEIDEA' : null;
    if (hostedProvider) {
      if (priced.data.gateway || !listHostedCourseGateways().includes(hostedProvider)) {
        throw new BadRequestException('بوابة الدفع غير متاحة حاليًا');
      }
      if (priced.totalPiasters > 0 && !user.email && !/^\+20\d{10}$/.test(user.phoneE164 || '')) {
        throw new BadRequestException('راجع البريد ورقم الموبايل المصري والحد الأدنى لمبلغ الدفع قبل اختيار البوابة');
      }
    }

    const isElectronicMethod =
      priced.data.paymentMethod === 'PAYMOB_CARD' ||
      priced.data.paymentMethod === 'PAYMOB_WALLET' ||
      priced.data.paymentMethod === 'KASHIER' ||
      priced.data.paymentMethod === 'SHA7NAWY' ||
      priced.data.paymentMethod === 'EASYKASH' ||
      Boolean(priced.data.gateway);

    const explicitGateway: ElectronicPaymentGatewayKey | undefined =
      priced.data.gateway ??
      (priced.data.paymentMethod === 'KASHIER'
        ? 'KASHIER'
        : priced.data.paymentMethod === 'SHA7NAWY'
          ? 'SHA7NAWY'
          : priced.data.paymentMethod === 'EASYKASH'
            ? 'EASYKASH'
            : undefined);

    const chosenGateway = priced.totalPiasters > 0 && isElectronicMethod && !hostedProvider
      ? await this.getSettingsService()
        .resolveCheckoutGateway(explicitGateway)
        .catch((err: any) => {
          throw new BadRequestException(err?.message || 'بوابة الدفع المحددة غير متاحة حالياً');
        })
      : null;

    const seq = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `ORD-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}-${seq}`;

    const created = await this.prisma.$transaction(async (tx) => {
      // Lock courses (deterministic order) to enforce maxCapacity atomically under concurrency
      const sortedCourseIds = Array.from(new Set(priced.pricedItems.map((i) => i.courseId))).sort();
      for (const courseId of sortedCourseIds) {
        await assertCourseCapacityForEnrollmentTx(tx, { courseId, userId: user.id });
      }

      // Lock coupon row atomically before consuming a usage slot & per-user limit
      if (priced.coupon) {
        const [lockedCoupon] = await tx.$queryRaw<
          Array<{
            id: string;
            usageCount: number;
            usageLimit: number | null;
            perUserLimit: number | null;
            isActive: boolean;
          }>
        >`SELECT id, "usageCount", "usageLimit", "perUserLimit", "isActive" FROM "Coupon" WHERE id = ${priced.coupon.id} FOR UPDATE`;
        if (
          !lockedCoupon ||
          !lockedCoupon.isActive ||
          (lockedCoupon.usageLimit !== null && lockedCoupon.usageCount >= lockedCoupon.usageLimit)
        ) {
          throw new BadRequestException('تم استهلاك الحد الأقصى لاستخدام هذا الكوبون');
        }
        if (lockedCoupon.perUserLimit !== null) {
          const usedByUser = await tx.couponRedemption.count({
            where: { couponId: lockedCoupon.id, userId: user.id },
          });
          if (usedByUser >= lockedCoupon.perUserLimit) {
            throw new BadRequestException('لقد استنفدت الحد الأقصى المسموح لحسابك لاستخدام هذا الكوبون');
          }
        }
      }

      const order = await tx.order.create({
        data: {
          orderNumber,
          userId: user.id,
          accountingType: 'COURSE_PURCHASE',
          status: priced.totalPiasters === 0 ? 'PAID' : 'PENDING_PAYMENT',
          subtotalAmount: piastersToDecimalString(priced.subtotalPiasters),
          discountAmount: piastersToDecimalString(priced.discountPiasters),
          totalAmount: piastersToDecimalString(priced.totalPiasters),
          paidAmount: '0.00',
          refundedAmount: '0.00',
          currency: priced.currency,
          couponId: priced.coupon?.id ?? null,
          couponCodeSnapshot: priced.coupon?.code ?? null,
          sellerId: priced.seller?.sellerId ?? null,
          sellerCodeId: priced.seller?.sellerCodeId ?? null,
          sellerCodeSnapshot: priced.seller?.sellerCode ?? null,
          referralId: priced.referralId ?? null,
          isFlaggedSuspicious: priced.isFlaggedSuspicious,
          suspiciousReason: priced.suspiciousReason,
          deviceFingerprint: priced.data.deviceFingerprint?.trim() || null,
          notesAr: priced.data.notesAr ?? null,
          paidAt: priced.totalPiasters === 0 ? new Date() : null,
          items: {
            create: priced.pricedItems.map((item) => ({
              courseId: item.courseId,
              courseTitleSnapshotAr: item.titleAr,
              unitPrice: piastersToDecimalString(item.unitPricePiasters),
              discountAmount: piastersToDecimalString(item.discountPiasters),
              finalPrice: piastersToDecimalString(item.finalPricePiasters),
              allocatedPaidAmount: '0.00',
              refundedAmount: '0.00',
              sortOrder: item.sortOrder,
              entitlementGrantedAt: priced.totalPiasters === 0 ? new Date() : null,
            })),
          },
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });

      if (priced.coupon) {
        await tx.coupon.update({
          where: { id: priced.coupon.id },
          data: { usageCount: { increment: 1 } },
        });
        await tx.couponRedemption.create({
          data: {
            couponId: priced.coupon.id,
            userId: user.id,
            orderId: order.id,
            discountCents: priced.discountPiasters,
          },
        });
      }

      if (priced.seller) {
        await tx.sellerCode.update({
          where: { id: priced.seller.sellerCodeId },
          data: { usageCount: { increment: 1 } },
        });
      }

      if (priced.referralId) {
        await tx.sellerReferral.update({
          where: { id: priced.referralId },
          data: { consumedOrderId: order.id },
        });
      }

      // If 100% discounted free order, grant course entitlements immediately (no commission because net = 0)
      if (priced.totalPiasters === 0) {
        for (const item of order.items) {
          await this.commissionEngine.grantCourseEntitlementTx(tx, {
            userId: user.id,
            courseId: item.courseId,
            amountCents: 0,
            purchasedAt: new Date(),
          });
        }
      }

      // Remove ordered courses from user's cart
      await tx.cartItem.deleteMany({
        where: { userId: user.id, courseId: { in: priced.pricedItems.map((i) => i.courseId) } },
      });

      return order;
    });

    if (priced.isFlaggedSuspicious) {
      await this.audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'SUSPICIOUS_ORDER_FLAGGED',
        entityType: 'Order',
        entityId: created.id,
        metadata: {
          orderNumber: created.orderNumber,
          sellerId: priced.seller?.sellerId,
          reason: priced.suspiciousReason,
        },
        ipAddress,
      });
    }

    if (hostedProvider && priced.totalPiasters > 0) {
      const providerReference = coursePaymentReference(hostedProvider, created.orderNumber);
      const pending = await this.prisma.orderPayment.create({
        data: {
          orderId: created.id, paymentMethod: hostedProvider, provider: hostedProvider,
          providerMode: 'LIVE', providerReference,
          amount: piastersToDecimalString(priced.totalPiasters), status: 'PENDING', allocatedAmount: '0.00',
        },
      });
      try {
        const checkout = await createHostedCourseCheckout({
          gateway: hostedProvider, reference: providerReference, orderNumber: created.orderNumber,
          amountCents: priced.totalPiasters, currency: priced.currency, publicOrigin: process.env.APP_URL || 'https://bosla.academy',
          fullName: user.fullName, email: user.email, phone: user.phoneE164, locale: priced.data.locale,
        });
        await this.prisma.orderPayment.update({
          where: { id: pending.id },
          data: { providerSessionId: checkout.sessionId, checkoutUrl: checkout.checkoutUrl },
        });
        return { order: created, checkoutUrl: checkout.checkoutUrl };
      } catch (error) {
        await this.prisma.$transaction(async (tx) => {
          await tx.orderPayment.updateMany({ where: { id: pending.id, status: 'PENDING' }, data: { status: 'FAILED' } });
          const cancelled = await tx.order.updateMany({
            where: { id: created.id, status: 'PENDING_PAYMENT', paidAmount: '0.00' },
            data: { status: 'CANCELLED' },
          });
          if (cancelled.count) {
            await tx.cartItem.createMany({
              data: priced.pricedItems.map(({ courseId }) => ({ userId: user.id, courseId })),
              skipDuplicates: true,
            });
          }
        });
        throw error;
      }
    }

    // Online payment initiation (Paymob / Kashier / Sha7nawy / EasyKash) — route via active ready gateway
    let checkoutUrl: string | null = null;
    if (chosenGateway) {
      const resolvedChannel =
        chosenGateway.id === 'KASHIER'
          ? 'KASHIER'
          : chosenGateway.id === 'SHA7NAWY'
            ? 'SHA7NAWY'
            : chosenGateway.id === 'EASYKASH'
              ? 'EASYKASH'
              : priced.data.paymentMethod === 'PAYMOB_WALLET'
                ? 'PAYMOB_WALLET'
                : 'PAYMOB_CARD';

      const pendingPayment = await this.prisma.orderPayment.create({
        data: {
          orderId: created.id,
          paymentMethod: resolvedChannel,
          provider: chosenGateway.id,
          providerMode: chosenGateway.mode,
          providerReference: created.orderNumber,
          status: 'PENDING',
          amount: piastersToDecimalString(priced.totalPiasters),
          allocatedAmount: '0.00',
        },
      });

      const appBase = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
      const apiBase = (process.env.API_URL || 'http://127.0.0.1:4100').replace(/\/+$/, '');
      const returnUrl = `${appBase}/cart?order=${encodeURIComponent(
        created.orderNumber,
      )}&provider=${encodeURIComponent(chosenGateway.id)}`;
      const itemLabelAr = `طلب رقم ${created.orderNumber} (${created.items.length} دورات)`;

      if (chosenGateway.id === 'KASHIER') {
        const res = await this.getKashierClient().createPaymentSession({
          amountCents: priced.totalPiasters,
          currency: 'EGP',
          merchantOrderId: created.orderNumber,
          planNameAr: itemLabelAr,
          returnUrl,
          webhookUrl: `${apiBase}/api/v1/commerce/webhooks/kashier`,
          locale: priced.data.locale,
          targetType: 'ORDER',
          billingUser: {
            userId: user.id,
            fullName: user.fullName,
            email: user.email || 'student@bosla-academy.com',
            phoneE164: user.phoneE164 || '+201000000000',
          },
        });
        checkoutUrl = res.checkoutUrl;
        await this.prisma.orderPayment.update({
          where: { id: pendingPayment.id },
          data: {
            providerSessionId: res.sessionId,
            merchantAccountRef: res.merchantAccountRef,
            checkoutUrl: res.checkoutUrl,
            receiptReference: res.sessionId,
          },
        });
      } else if (chosenGateway.id === 'SHA7NAWY') {
        const res = await this.getSha7nawyClient().createPaymentLink({
          amountCents: priced.totalPiasters,
          currency: 'EGP',
          merchantOrderId: created.orderNumber,
          planNameAr: itemLabelAr,
          returnUrl,
          failUrl: `${returnUrl}&status=failed`,
          webhookUrl: `${apiBase}/api/v1/commerce/webhooks/sha7nawy`,
          targetType: 'ORDER',
          billingUser: {
            userId: user.id,
            fullName: user.fullName,
            email: user.email || 'student@bosla-academy.com',
            phoneE164: user.phoneE164 || '+201000000000',
          },
        });
        checkoutUrl = res.checkoutUrl;
        await this.prisma.orderPayment.update({
          where: { id: pendingPayment.id },
          data: {
            providerSessionId: res.token,
            merchantAccountRef: res.merchantAccountRef,
            checkoutUrl: res.checkoutUrl,
            receiptReference: res.token,
          },
        });
      } else if (chosenGateway.id === 'EASYKASH') {
        const res = await this.getEasykashClient().createDirectPaySession({
          amountCents: priced.totalPiasters,
          currency: 'EGP',
          merchantOrderId: created.orderNumber,
          planNameAr: itemLabelAr,
          returnUrl,
          targetType: 'ORDER',
          billingUser: {
            userId: user.id,
            fullName: user.fullName,
            email: user.email || 'student@bosla-academy.com',
            phoneE164: user.phoneE164 || '+201000000000',
          },
        }).catch(async (error: unknown) => {
          // No checkout link has been issued to the buyer. Undo only this unpaid reservation.
          await this.prisma.$transaction(async (tx) => {
            const cancelled = await tx.order.updateMany({
              where: { id: created.id, status: 'PENDING_PAYMENT', paidAmount: '0.00' },
              data: { status: 'CANCELLED' },
            });
            if (!cancelled.count) return;
            await tx.orderPayment.updateMany({
              where: { id: pendingPayment.id, status: 'PENDING' },
              data: { status: 'FAILED', notesAr: error instanceof EasykashCheckoutError ? error.message : null },
            });
            if (created.couponId) {
              const released = await tx.couponRedemption.deleteMany({ where: { orderId: created.id } });
              if (released.count) await tx.coupon.updateMany({
                where: { id: created.couponId, usageCount: { gt: 0 } }, data: { usageCount: { decrement: 1 } },
              });
            }
            if (created.sellerCodeId) await tx.sellerCode.updateMany({
              where: { id: created.sellerCodeId, usageCount: { gt: 0 } }, data: { usageCount: { decrement: 1 } },
            });
            if (created.referralId) await tx.sellerReferral.updateMany({
              where: { id: created.referralId, consumedOrderId: created.id }, data: { consumedOrderId: null },
            });
            await tx.cartItem.createMany({
              data: created.items.map(({ courseId }) => ({ userId: user.id, courseId })),
              skipDuplicates: true,
            });
          });
          throw new BadRequestException(error instanceof EasykashCheckoutError
            ? error.message : 'تعذر تجهيز رابط الدفع عبر EasyKash');
        });
        checkoutUrl = res.checkoutUrl;
        await this.prisma.orderPayment.update({
          where: { id: pendingPayment.id },
          data: {
            providerReference: res.customerReference,
            providerSessionId: res.customerReference,
            merchantAccountRef: res.merchantAccountRef,
            checkoutUrl: res.checkoutUrl,
            receiptReference: res.customerReference,
          },
        });
      } else {
        const checkout = await this.paymob.createCheckout({
          merchantOrderId: created.orderNumber,
          amountCents: priced.totalPiasters,
          currency: 'EGP',
          planNameAr: itemLabelAr,
          billingUser: {
            fullName: user.fullName,
            email: user.email || 'student@bosla-academy.com',
            phoneE164: user.phoneE164 || '+201000000000',
          },
          returnUrl,
          webhookUrl: `${apiBase}/api/v1/commerce/webhooks/paymob`,
        });
        checkoutUrl = checkout.checkoutUrl;
        await this.prisma.orderPayment.update({
          where: { id: pendingPayment.id },
          data: {
            checkoutUrl: checkout.checkoutUrl,
            receiptReference: checkout.paymobOrderId ?? checkout.paymobIntentionId ?? null,
          },
        });
      }
    }

    return {
      order: created,
      checkoutUrl,
    };
  }

  /**
   * Membership order record helper — explicitly classified as MONTHLY_MEMBERSHIP or ANNUAL_MEMBERSHIP
   * and NEVER generates seller commissions (v1.2 Business Decision #1).
   */
  async createMembershipOrder(
    user: AuthenticatedContextUser,
    params: { membershipPlanId: string; sellerCode?: string | null },
  ) {
    const plan = await this.prisma.membershipPlan.findUnique({ where: { id: params.membershipPlanId } });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('باقة الاشتراك غير موجودة');
    }

    const accountingType =
      plan.interval === 'QUARTERLY' ? 'QUARTERLY_MEMBERSHIP' : plan.interval === 'ANNUAL' ? 'ANNUAL_MEMBERSHIP' : 'MONTHLY_MEMBERSHIP';
    const seq = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `MEM-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}-${seq}`;

    return this.prisma.order.create({
      data: {
        orderNumber,
        userId: user.id,
        accountingType,
        membershipPlanId: plan.id,
        status: 'PENDING_PAYMENT',
        subtotalAmount: piastersToDecimalString(plan.priceCents),
        discountAmount: '0.00',
        totalAmount: piastersToDecimalString(plan.priceCents),
        paidAmount: '0.00',
        refundedAmount: '0.00',
        currency: plan.currency,
        notesAr: `اشتراك ${plan.nameAr} — عمولات البائعين معطلة على الاشتراكات في الإصدار 1.2`,
      },
    });
  }

  // ============================================================
  // 4. PAYMENT SETTLEMENT (IDEMPOTENT WEBHOOK + MANUAL / PARTIAL PAYMENTS)
  // ============================================================

  async handlePaymobOrderWebhook(payload: any, hmacFromQuery?: string) {
    const obj = payload?.obj ?? payload;
    const valid = await this.paymob.verifyTransactionHmacAsync(obj, hmacFromQuery || payload?.hmac);
    if (!valid) {
      throw new ForbiddenException('توقيع بوابة الدفع غير صالح');
    }

    const externalTxId = String(obj?.id ?? '');
    const merchantOrderId = String(obj?.order?.merchant_order_id ?? obj?.merchant_order_id ?? '');
    const isSuccess = Boolean(obj?.success);
    const amountPiasters = Number(obj?.amount_cents ?? 0);

    if (!externalTxId || !merchantOrderId) {
      throw new BadRequestException('بيانات إشعار الدفع غير مكتملة');
    }

    if (obj?.currency && String(obj.currency).trim().toUpperCase() !== 'EGP') {
      throw new BadRequestException('عملة الدفع غير مطابقة لعملة الطلب (EGP)');
    }

    if (!isSuccess) {
      return { processed: false, reason: 'PAYMENT_NOT_SUCCESSFUL' };
    }

    return this.settleExternalOrderPayment({
      orderNumber: merchantOrderId,
      externalTxId,
      amountPiasters,
      paymentMethod: 'PAYMOB_CARD',
    });
  }

  async confirmSandboxOrderPayment(params: {
    user: Pick<AuthenticatedContextUser, 'id' | 'role' | 'roles'>;
    orderNumber: string;
    amountEgp?: number;
    externalTxId?: string;
  }) {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber: params.orderNumber },
      select: { id: true, userId: true },
    });
    if (!order) {
      throw new NotFoundException('الطلب غير موجود');
    }
    if (order.userId !== params.user.id && !isAdminRole(params.user.role, params.user.roles)) {
      throw new ForbiddenException('لا تملك صلاحية تأكيد هذا الطلب');
    }
    const txId = params.externalTxId || `sbx-ord-${params.orderNumber}-${Date.now()}`;
    return this.settleExternalOrderPayment({
      orderNumber: params.orderNumber,
      externalTxId: txId,
      amountPiasters: params.amountEgp ? Math.round(Number(params.amountEgp) * 100) : 999_999_999,
      paymentMethod: 'PAYMOB_CARD',
    });
  }

  async handleExternalGatewayOutcome(params: {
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
  }) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          ...(params.provider !== 'EASYKASH' && params.orderNumber ? [{ orderNumber: params.orderNumber }] : []),
          ...(params.providerSessionId
            ? [
                {
                  payments: {
                    some: {
                      provider: params.provider,
                      OR: [
                        { providerSessionId: params.providerSessionId },
                        { providerReference: params.providerSessionId },
                      ],
                    },
                  },
                },
              ]
            : []),
        ],
      },
      include: {
        payments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!order) {
      return null;
    }

    if (params.outcome === 'PENDING') {
      return { processed: false, status: order.status, reason: 'PENDING' };
    }

    if (params.outcome === 'FAILED') {
      const pending = order.payments.find(
        (p) => p.status === 'PENDING' && (!p.provider || p.provider === params.provider),
      );
      if (pending) {
        await this.prisma.orderPayment.update({
          where: { id: pending.id },
          data: {
            status: 'FAILED',
            providerChannel: params.channel ?? pending.providerChannel,
            rawCallbackPayload: params.rawPayload as any,
            verifiedSignature: true,
            notesAr: params.failureReason || pending.notesAr,
          },
        });
      }
      return { processed: true, status: order.status, outcome: 'FAILED' };
    }

    if (params.outcome === 'REFUNDED') {
      await this.audit.log({
        actorId: order.userId,
        action: `EXTERNAL_ORDER_REFUND_SIGNAL_${params.provider}`,
        entityType: 'Order',
        entityId: order.id,
        metadata: {
          orderNumber: order.orderNumber,
          externalTxId: params.externalTxId,
          provider: params.provider,
        },
      });
      return { processed: true, status: order.status, outcome: 'REFUNDED' };
    }

    const expectedCurrency = (order.currency || 'EGP').toUpperCase();
    if (params.currency && params.currency.trim().toUpperCase() !== expectedCurrency) {
      await this.audit.log({
        actorId: order.userId,
        action: 'ORDER_PAYMENT_CURRENCY_MISMATCH_REJECTED',
        entityType: 'Order',
        entityId: order.id,
        metadata: { provider: params.provider, expectedCurrency, received: params.currency },
      });
      throw new BadRequestException('عملة الدفع غير مطابقة لعملة الطلب');
    }

    const totalOrderPiasters = toPiasters(order.totalAmount.toString());
    if (
      params.amountCents !== undefined &&
      Number(params.amountCents) !== totalOrderPiasters
    ) {
      await this.audit.log({
        actorId: order.userId,
        action: 'ORDER_PAYMENT_AMOUNT_MISMATCH_REJECTED',
        entityType: 'Order',
        entityId: order.id,
        metadata: {
          provider: params.provider,
          expectedPiasters: totalOrderPiasters,
          receivedPiasters: params.amountCents,
        },
      });
      throw new BadRequestException('مبلغ الدفع لا يطابق قيمة الطلب');
    }

    const latestAttempt = order.payments.find((p) => p.provider === params.provider);
    if (
      params.provider === 'KASHIER' &&
      params.merchantId &&
      latestAttempt?.merchantAccountRef &&
      params.merchantId !== latestAttempt.merchantAccountRef
    ) {
      await this.audit.log({
        actorId: order.userId,
        action: 'ORDER_PAYMENT_MERCHANT_MISMATCH_REJECTED',
        entityType: 'Order',
        entityId: order.id,
        metadata: {
          provider: 'KASHIER',
          expected: latestAttempt.merchantAccountRef,
          received: params.merchantId,
        },
      });
      throw new BadRequestException('معرف التاجر في إشعار الدفع غير مطابق للطلب');
    }

    const externalTxId =
      params.externalTxId ||
      `${params.provider.toLowerCase()}-${order.orderNumber}-${params.providerSessionId || 'tx'}`;

    return this.settleExternalOrderPayment({
      orderNumber: order.orderNumber,
      externalTxId,
      amountPiasters: params.amountCents ?? totalOrderPiasters,
      paymentMethod: params.provider,
      provider: params.provider,
      providerSessionId: params.providerSessionId,
      providerChannel: params.channel,
      rawCallbackPayload: params.rawPayload,
      strictTotalMatch: true,
    });
  }

  async getOrderStatusAndReconcile(userId: string, orderNumber: string) {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!order || order.userId !== userId) {
      throw new NotFoundException('الطلب غير موجود');
    }

    if (order.status === 'PENDING_PAYMENT') {
      const pendingAttempt = order.payments.find((p) => p.status === 'PENDING');
      if (pendingAttempt?.provider === 'KASHIER') {
        const rec = await this.getKashierClient()
          .reconcileAttempt({
            merchantOrderId: order.orderNumber,
            sessionId: pendingAttempt.providerSessionId,
            modeHint:
              pendingAttempt.providerMode === 'LIVE'
                ? 'LIVE'
                : pendingAttempt.providerMode === 'TEST'
                  ? 'TEST'
                  : null,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.handleExternalGatewayOutcome({
            provider: 'KASHIER',
            orderNumber: order.orderNumber,
            outcome: rec.outcome,
            externalTxId: rec.providerTransactionId,
            providerSessionId: pendingAttempt.providerSessionId ?? undefined,
            amountCents: rec.amountCents,
            currency: rec.currency,
            merchantId: rec.merchantId,
            channel: rec.method,
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
        }
      } else if (pendingAttempt?.provider === 'SHA7NAWY') {
        const rec = await this.getSha7nawyClient()
          .reconcilePaymentLink({
            token: pendingAttempt.providerSessionId,
            merchantOrderId: order.orderNumber,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.handleExternalGatewayOutcome({
            provider: 'SHA7NAWY',
            orderNumber: order.orderNumber,
            outcome: rec.outcome,
            externalTxId: rec.transactionId,
            providerSessionId: pendingAttempt.providerSessionId ?? rec.token,
            amountCents: rec.amountCents,
            currency: rec.currency,
            channel: rec.method,
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
        }
      } else if (pendingAttempt?.provider === 'EASYKASH') {
        const rec = await this.getEasykashClient()
          .reconcilePayment({
            customerReference: pendingAttempt.providerSessionId || pendingAttempt.providerReference,
            merchantOrderId: order.orderNumber,
          })
          .catch(() => null);
        if (rec && rec.outcome !== 'PENDING') {
          await this.handleExternalGatewayOutcome({
            provider: 'EASYKASH',
            orderNumber: order.orderNumber,
            outcome: rec.outcome,
            externalTxId: rec.easykashRef || rec.customerReference,
            providerSessionId:
              pendingAttempt.providerSessionId ??
              pendingAttempt.providerReference ??
              rec.customerReference,
            amountCents: rec.amountCents,
            currency: rec.currency || order.currency || 'EGP',
            channel: rec.method,
            rawPayload: rec.rawPayload || { reconciled: true },
            failureReason: rec.failureReason,
          }).catch(() => {});
        }
      }
    }

    const fresh = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    return fresh!;
  }

  availableHostedCourseGateways() {
    return listHostedCourseGateways();
  }

  async handleHostedCoursePayment(gateway: HostedCourseGateway, payload: unknown) {
    const verified = verifyHostedCourseCheckout(gateway, payload);
    if (!verified) return { received: true };
    const payment = await this.prisma.orderPayment.findFirst({
      where: { provider: gateway, providerReference: verified.reference, paymentMethod: gateway },
      include: { order: { select: { orderNumber: true, currency: true } } },
    });
    if (!payment || !['PENDING', 'PAID'].includes(payment.status) ||
        payment.order.currency !== verified.currency ||
        toPiasters(payment.amount.toString()) !== verified.amountCents) {
      throw new BadRequestException('بيانات الدفعة لا تطابق الطلب');
    }
    return this.settleExternalOrderPayment({
      orderNumber: payment.order.orderNumber, externalTxId: gateway + ':' + verified.txId,
      paymentMethod: gateway, provider: gateway, amountPiasters: verified.amountCents, strictTotalMatch: true,
      pendingPaymentId: payment.id, currency: verified.currency,
    });
  }

  async settleExternalOrderPayment(params: {
    orderNumber: string;
    externalTxId: string;
    amountPiasters: number;
    paymentMethod: 'PAYMOB_CARD' | 'PAYMOB_WALLET' | 'KASHIER' | 'SHA7NAWY' | HostedCourseGateway;
    pendingPaymentId?: string;
    provider?: string;
    providerSessionId?: string;
    providerChannel?: string;
    rawCallbackPayload?: Record<string, any>;
    strictTotalMatch?: boolean;
    currency?: string;
    paidAtUtc?: Date;
  }) {
    const paidAt = params.paidAtUtc ?? new Date();

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Check idempotency via unique externalTxId BEFORE modifying anything (AT-056)
          const existingTx = await tx.orderPayment.findUnique({
            where: { externalTxId: params.externalTxId },
          });
          if (existingTx && existingTx.status === 'PAID') {
            return { idempotent: true, paymentId: existingTx.id, orderNumber: params.orderNumber };
          }

          // Row-level lock on Order to serialize concurrent webhook deliveries (AT-056, AT-057)
          await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "orderNumber" = ${params.orderNumber} FOR UPDATE`;

          const order = await tx.order.findUnique({ where: { orderNumber: params.orderNumber } });
          if (!order) throw new NotFoundException('الطلب غير موجود');
          if (order.currency === 'USD' && (params.currency !== 'USD' || params.paymentMethod !== 'GEIDEA' || !params.pendingPaymentId)) {
            throw new BadRequestException('هذا الطلب يتطلب تأكيد عملية بالدولار من جيديا');
          }

          // Re-check after lock acquisition
          const recheckTx = await tx.orderPayment.findUnique({
            where: { externalTxId: params.externalTxId },
          });
          if (recheckTx && recheckTx.status === 'PAID') {
            return { idempotent: true, paymentId: recheckTx.id, orderNumber: params.orderNumber };
          }

          const totalOrderPiasters = toPiasters(order.totalAmount.toString());
          if (params.strictTotalMatch && params.amountPiasters !== totalOrderPiasters) {
            throw new BadRequestException('مبلغ الدفع لا يطابق قيمة الطلب');
          }

          const alreadyPaidPiasters = toPiasters(order.paidAmount.toString());
          const remaining = Math.max(0, totalOrderPiasters - alreadyPaidPiasters);
          const appliedAmount = Math.min(params.amountPiasters, remaining);

          if (appliedAmount <= 0) {
            // Different externalTxId succeeded against an ALREADY-PAID order -> record audit alert without double grant!
            const note = `محاولة دفع ثانية ناجحة (${params.provider || params.paymentMethod}) برقم (${params.externalTxId}) على طلب مسدد مسبقاً (${order.orderNumber}).`;
            const pendingExtra = await tx.orderPayment.findFirst({
              where: { orderId: order.id, status: 'PENDING', externalTxId: null },
              orderBy: { createdAt: 'desc' },
            });
            if (pendingExtra) {
              await tx.orderPayment.update({
                where: { id: pendingExtra.id },
                data: {
                  duplicatePaymentFlagged: true,
                  duplicateReviewNoteAr: note,
                  rawCallbackPayload: params.rawCallbackPayload as any,
                  verifiedSignature: true,
                },
              });
            } else {
              const latestPaid = await tx.orderPayment.findFirst({
                where: { orderId: order.id, status: 'PAID' },
                orderBy: { createdAt: 'desc' },
              });
              if (latestPaid) {
                await tx.orderPayment.update({
                  where: { id: latestPaid.id },
                  data: {
                    duplicatePaymentFlagged: true,
                    duplicateReviewNoteAr: latestPaid.duplicateReviewNoteAr
                      ? `${latestPaid.duplicateReviewNoteAr}\n${note}`
                      : note,
                  },
                });
              }
            }
            return {
              idempotent: true,
              duplicatePaidAttemptFlagged: true,
              orderNumber: params.orderNumber,
              alreadyFullyPaid: true,
            };
          }

          const pending = await tx.orderPayment.findFirst({
            where: { orderId: order.id, status: 'PENDING', externalTxId: null, ...(params.pendingPaymentId ? { id: params.pendingPaymentId } : {}) },
            orderBy: { createdAt: 'desc' },
          });

          const payment = pending
            ? await tx.orderPayment.update({
                where: { id: pending.id },
                data: {
                  status: 'PAID',
                  paymentMethod: params.paymentMethod,
                  provider: params.provider ?? pending.provider,
                  providerSessionId: params.providerSessionId ?? pending.providerSessionId,
                  providerChannel: params.providerChannel ?? pending.providerChannel,
                  amount: piastersToDecimalString(appliedAmount),
                  externalTxId: params.externalTxId,
                  rawCallbackPayload: params.rawCallbackPayload as any,
                  verifiedSignature: true,
                  paidAt,
                },
              })
            : await tx.orderPayment.create({
                data: {
                  orderId: order.id,
                  paymentMethod: params.paymentMethod,
                  provider: params.provider ?? 'PAYMOB',
                  providerSessionId: params.providerSessionId ?? null,
                  providerChannel: params.providerChannel ?? null,
                  status: 'PAID',
                  amount: piastersToDecimalString(appliedAmount),
                  allocatedAmount: '0.00',
                  externalTxId: params.externalTxId,
                  rawCallbackPayload: params.rawCallbackPayload as any,
                  verifiedSignature: true,
                  paidAt,
                },
              });

          const settlement = await this.commissionEngine.allocateAndSettlePaymentTx(tx, {
            orderId: order.id,
            paymentId: payment.id,
            paymentAmountPiasters: appliedAmount,
            paidAtUtc: paidAt,
          });

          await tx.notification.createMany({
            data: [
              {
                userId: order.userId,
                type: 'ORDER_PAYMENT_CONFIRMED',
                titleAr: 'تم تأكيد سداد طلبك بنجاح',
                titleEn: 'Your order payment has been confirmed',
                bodyAr: `تم تأكيد دفعة بقيمة ${piastersToDecimalString(appliedAmount)} ج.م على الطلب ${order.orderNumber}.`,
                bodyEn: `Payment of ${piastersToDecimalString(appliedAmount)} ${order.currency} for order ${order.orderNumber} has been confirmed.`,
                actionUrl: '/student',
                dedupKey: `order-paid-${payment.id}`,
              },
            ],
            skipDuplicates: true,
          });

          return {
            idempotent: false,
            paymentId: payment.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            orderStatus: settlement.order.status,
            createdCommissionsCount: settlement.createdCommissions.length,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err: any) {
      const code = err?.code || err?.meta?.code;
      if (code === 'P2034' || code === 'P2002' || code === '40001') {
        const settled = await this.prisma.orderPayment.findUnique({
          where: { externalTxId: params.externalTxId },
        });
        if (settled) {
          return { idempotent: true, paymentId: settled.id, orderNumber: params.orderNumber };
        }
        throw new ConflictException('جاري معالجة نفس الدفعة بالتوازي، يرجى إعادة المحاولة');
      }
      throw err;
    }
  }

  async recordManualPayment(
    actor: AuthenticatedContextUser,
    orderId: string,
    body: unknown,
    ipAddress?: string,
  ) {
    const parsed = recordManualPaymentSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات الدفعة غير صالحة');
    }

    const data = parsed.data;
    const amountPiasters = toPiasters(data.amountEgp);
    const paidAt = new Date();

    const settled = await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${orderId} FOR UPDATE`;

        const order = await tx.order.findUnique({ where: { id: orderId } });
        if (!order) throw new NotFoundException('الطلب غير موجود');
        if (order.currency !== 'EGP') throw new BadRequestException('الدفع اليدوي متاح بالجنيه المصري فقط');
        if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
          throw new BadRequestException('لا يمكن تسجيل دفعة على طلب ملغى أو مسترد');
        }

        const totalPiastersVal = toPiasters(order.totalAmount.toString());
        const paidPiastersVal = toPiasters(order.paidAmount.toString());
        const remaining = totalPiastersVal - paidPiastersVal;
        if (amountPiasters > remaining) {
          throw new BadRequestException(
            `مبلغ الدفعة يتجاوز الرصيد المتبقي للطلب (${piastersToDecimalString(remaining)} ج.م)`,
          );
        }

        const payment = await tx.orderPayment.create({
          data: {
            orderId: order.id,
            paymentMethod: data.paymentMethod,
            status: 'PAID',
            amount: piastersToDecimalString(amountPiasters),
            allocatedAmount: '0.00',
            receiptReference: data.receiptReference,
            bankName: data.bankName ?? null,
            proofUrl: data.proofUrl ?? null,
            recordedById: actor.id,
            notesAr: data.notesAr ?? null,
            paidAt,
          },
        });

        const allocationResult = await this.commissionEngine.allocateAndSettlePaymentTx(tx, {
          orderId: order.id,
          paymentId: payment.id,
          paymentAmountPiasters: amountPiasters,
          paidAtUtc: paidAt,
        });

        return { payment, ...allocationResult };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORDER_MANUAL_PAYMENT_RECORDED',
      entityType: 'OrderPayment',
      entityId: settled.payment.id,
      metadata: {
        orderId,
        amountEgp: data.amountEgp,
        paymentMethod: data.paymentMethod,
        receiptReference: data.receiptReference,
        newOrderStatus: settled.order.status,
      },
      ipAddress,
    });

    return settled;
  }

  /**
   * Finance Officer manual override of payment allocation across order_items with full audit trail.
   */
  async overridePaymentAllocation(
    actor: AuthenticatedContextUser,
    paymentId: string,
    body: unknown,
    ipAddress?: string,
  ) {
    const parsed = manualAllocationOverrideSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات إعادة التوزيع غير صالحة');
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        const payment = await tx.orderPayment.findUnique({
          where: { id: paymentId },
          include: { order: { include: { items: true } } },
        });
        if (!payment || payment.status !== 'PAID') {
          throw new NotFoundException('الدفعة غير موجودة أو غير مؤكدة');
        }

        await tx.$queryRaw`SELECT "id" FROM "orders" WHERE "id" = ${payment.orderId} FOR UPDATE`;
        const booked = await tx.instructorStatementEntry.count({ where: { orderItem: { orderId: payment.orderId } } });
        if (booked || payment.order.currency !== 'EGP') {
          throw new BadRequestException('توزيع الطلب غير قابل للتعديل بعد تسجيل مستحقات المدرّب أو عند الدفع بالدولار');
        }
        const paymentTotalPiasters = toPiasters(payment.amount.toString());
        const sumRequestedPiasters = parsed.data.allocations.reduce(
          (s, a) => s + toPiasters(a.allocatedAmountEgp),
          0,
        );
        if (sumRequestedPiasters !== paymentTotalPiasters) {
          throw new BadRequestException(
            `مجموع التوزيعات (${piastersToDecimalString(sumRequestedPiasters)}) يجب أن يساوي قيمة الدفعة (${payment.amount.toString()})`,
          );
        }

        const itemMap = new Map(payment.order.items.map((i) => [i.id, i]));
        for (const a of parsed.data.allocations) {
          if (!itemMap.has(a.orderItemId)) {
            throw new BadRequestException(`البند ${a.orderItemId} لا ينتمي لهذا الطلب`);
          }
        }

        await tx.paymentAllocation.deleteMany({ where: { paymentId: payment.id } });
        for (const a of parsed.data.allocations) {
          const piasters = toPiasters(a.allocatedAmountEgp);
          if (piasters <= 0) continue;
          await tx.paymentAllocation.create({
            data: {
              paymentId: payment.id,
              orderId: payment.orderId,
              orderItemId: a.orderItemId,
              allocatedAmount: piastersToDecimalString(piasters),
              isManualOverride: true,
              overriddenById: actor.id,
              overrideReason: parsed.data.reasonAr,
            },
          });
        }

        // Recalculate allocatedPaidAmount for every item on the order from all allocations
        const allAllocations = await tx.paymentAllocation.findMany({
          where: { orderId: payment.orderId },
        });
        const totalsByItem = new Map<string, number>();
        for (const al of allAllocations) {
          totalsByItem.set(
            al.orderItemId,
            (totalsByItem.get(al.orderItemId) || 0) + toPiasters(al.allocatedAmount.toString()),
          );
        }

        const now = new Date();
        for (const item of payment.order.items) {
          const newAlloc = totalsByItem.get(item.id) || 0;
          const finalPrice = toPiasters(item.finalPrice.toString());
          if (newAlloc > finalPrice) {
            throw new BadRequestException(
              `توزيع الدفعات على البند (${item.courseTitleSnapshotAr}) يتجاوز سعره الصافي`,
            );
          }
          await tx.orderItem.update({
            where: { id: item.id },
            data: {
              allocatedPaidAmount: piastersToDecimalString(newAlloc),
              ...(newAlloc >= finalPrice && !item.entitlementGrantedAt ? { entitlementGrantedAt: now } : {}),
            },
          });
          if (newAlloc >= finalPrice) {
            if (!item.entitlementGrantedAt && payment.order.accountingType === 'COURSE_PURCHASE') {
              await creditCartInstructorShares(tx, item, payment.order.currency);
            }
            await this.commissionEngine.grantCourseEntitlementTx(tx, {
              userId: payment.order.userId,
              courseId: item.courseId,
              amountCents: finalPrice,
              purchasedAt: now,
            });
          }
        }

        await this.commissionEngine.evaluateCommissionsForOrderTx(
          tx,
          payment.orderId,
          payment.paidAt ?? now,
        );

        return tx.paymentAllocation.findMany({ where: { paymentId: payment.id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'PAYMENT_ALLOCATION_OVERRIDDEN',
      entityType: 'OrderPayment',
      entityId: paymentId,
      metadata: {
        reasonAr: parsed.data.reasonAr,
        allocations: parsed.data.allocations,
      },
      ipAddress,
    });

    return { paymentId, allocations: result };
  }

  /**
   * Admin attribution override before commission payout with mandatory reason & audit log.
   */
  async overrideOrderAttribution(
    actor: AuthenticatedContextUser,
    orderId: string,
    body: unknown,
    ipAddress?: string,
  ) {
    const parsed = orderAttributionOverrideSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'بيانات تعديل الإسناد غير صالحة');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { user: true, items: true, commissions: true },
    });
    if (!order) throw new NotFoundException('الطلب غير موجود');
    if (order.currency !== 'EGP') throw new BadRequestException('عمولات البائع بالجنيه المصري فقط');
    if (order.commissions.some((c) => c.status === 'PAID')) {
      throw new BadRequestException('لا يمكن تغيير إسناد بائع لطلب تم صرف عمولاته بالفعل');
    }

    const check = await this.sellers.validateSellerCodeForCheckout({
      rawCode: parsed.data.sellerCode,
      courseIds: order.items.map((i) => i.courseId),
      buyer: { id: order.user.id, email: order.user.email, phoneE164: order.user.phoneE164 },
      ipAddress,
      enforceRateLimit: false,
    });
    if (!check.valid || !check.seller || !check.sellerCode) {
      throw new BadRequestException(check.message || 'كود البائع الجديد غير صالح');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const savedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          sellerId: check.seller!.id,
          sellerCodeId: check.sellerCode!.id,
          sellerCodeSnapshot: check.sellerCode!.code,
          attributionOverriddenById: actor.id,
          attributionOverrideReason: parsed.data.reasonAr,
        },
      });

      for (const comm of order.commissions) {
        await tx.sellerCommission.update({
          where: { id: comm.id },
          data: {
            sellerId: check.seller!.id,
            sellerCodeId: check.sellerCode!.id,
          },
        });
        await tx.commissionStatusHistory.create({
          data: {
            commissionId: comm.id,
            fromStatus: comm.status,
            toStatus: comm.status,
            changedById: actor.id,
            reasonAr: `إعادة إسناد الطلب إدارياً إلى الكود ${check.sellerCode!.code}: ${parsed.data.reasonAr}`,
          },
        });
      }

      if (order.commissions.length === 0 && (order.status === 'PAID' || order.status === 'PARTIALLY_PAID')) {
        await this.commissionEngine.evaluateCommissionsForOrderTx(
          tx,
          order.id,
          order.paidAt ?? new Date(),
        );
      }

      return savedOrder;
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ORDER_ATTRIBUTION_OVERRIDDEN',
      entityType: 'Order',
      entityId: order.id,
      metadata: {
        previousSellerId: order.sellerId,
        newSellerId: check.seller.id,
        newCode: check.sellerCode.code,
        reasonAr: parsed.data.reasonAr,
      },
      ipAddress,
    });

    return updated;
  }

  // ============================================================
  // 5. ORDERS LISTING & INVOICES / RECEIPTS
  // ============================================================

  async listMyOrders(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' } },
        refunds: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  async adminListOrders(params: { status?: string; accountingType?: string; q?: string }) {
    return this.prisma.order.findMany({
      where: {
        ...(params.status ? { status: params.status as any } : {}),
        ...(params.accountingType ? { accountingType: params.accountingType as any } : {}),
        ...(params.q?.trim()
          ? {
              OR: [
                { orderNumber: { contains: params.q.trim(), mode: 'insensitive' } },
                { sellerCodeSnapshot: { contains: params.q.trim().toUpperCase() } },
                { user: { fullName: { contains: params.q.trim(), mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        user: { select: { id: true, fullName: true, phoneE164: true, email: true } },
        seller: { select: { id: true, fullName: true } },
        items: { orderBy: { sortOrder: 'asc' } },
        payments: { orderBy: { createdAt: 'desc' }, include: { allocations: true } },
        commissions: { select: { id: true, status: true, appliedAmount: true, netAmount: true } },
        refunds: true,
      },
    });
  }

  async getOrderInvoice(user: AuthenticatedContextUser, orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: { select: { id: true, fullName: true, email: true, phoneE164: true } },
        items: {
          orderBy: { sortOrder: 'asc' },
          include: {
            course: { select: { publishedVersion: { select: { titleEn: true } } } },
          },
        },
        payments: { orderBy: { createdAt: 'asc' } },
        refunds: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException('الفاتورة غير موجودة');

    const canReadAll =
      user.permissions.includes('orders.read') ||
      user.roles.includes('ADMIN') ||
      user.roles.includes('SUPER_ADMIN');
    if (!canReadAll && order.userId !== user.id) {
      throw new ForbiddenException('لا يمكنك الاطلاع على فواتير مستخدم آخر');
    }

    return {
      invoiceNumber: `INV-${order.orderNumber}`,
      issuerAr: 'أكاديمية بوصلة للتدريب البيطري والإنتاج الحيواني (BOSLA Academy)',
      issuerEn: 'BOSLA Academy for Veterinary & Agribusiness Training',
      orderNumber: order.orderNumber,
      accountingType: order.accountingType,
      status: order.status,
      issuedAt: order.createdAt,
      paidAt: order.paidAt,
      customer: {
        fullName: order.user.fullName,
        email: order.user.email,
        phoneE164: order.user.phoneE164,
      },
      currency: order.currency,
      subtotalEgp: Number(order.subtotalAmount),
      discountEgp: Number(order.discountAmount),
      totalEgp: Number(order.totalAmount),
      paidEgp: Number(order.paidAmount),
      refundedEgp: Number(order.refundedAmount),
      remainingEgp: Math.max(0, Number(order.totalAmount) - Number(order.paidAmount)),
      couponCode: order.couponCodeSnapshot,
      items: order.items.map((i) => ({
        id: i.id,
        titleAr: i.courseTitleSnapshotAr,
        titleEn: i.course?.publishedVersion?.titleEn || null,
        unitPriceEgp: Number(i.unitPrice),
        discountEgp: Number(i.discountAmount),
        finalPriceEgp: Number(i.finalPrice),
        allocatedPaidEgp: Number(i.allocatedPaidAmount),
        refundedEgp: Number(i.refundedAmount),
        entitlementActive: Boolean(i.entitlementGrantedAt && !i.entitlementRevokedAt),
      })),
      payments: order.payments.map((p) => ({
        id: p.id,
        methodLabelAr:
          p.paymentMethod === 'GEIDEA' ? 'جيديا' : p.paymentMethod === 'EASYKASH' ? 'إيزي كاش' :
          p.paymentMethod === 'PAYMOB_CARD'
            ? 'بطاقة بنكية إلكترونية'
            : p.paymentMethod === 'PAYMOB_WALLET'
              ? 'محفظة إلكترونية'
              : p.paymentMethod === 'KASHIER'
                ? 'Kashier (بطاقة / محفظة)'
                : p.paymentMethod === 'SHA7NAWY'
                  ? 'شحناوي (محافظ إلكترونية)'
                  : p.paymentMethod === 'BANK_TRANSFER'
                    ? 'تحويل بنكي'
                    : p.paymentMethod === 'MANUAL_CASH'
                      ? 'دفع نقدي مباشر'
                      : p.paymentMethod === 'OFFLINE_TRAINING'
                        ? 'سداد تدريب حضوري'
                        : 'سداد مؤسسي (B2B)',
        methodLabelEn:
          p.paymentMethod === 'GEIDEA' ? 'Geidea' : p.paymentMethod === 'EASYKASH' ? 'EasyKash' :
          p.paymentMethod === 'PAYMOB_CARD'
            ? 'Online Bank Card'
            : p.paymentMethod === 'PAYMOB_WALLET'
              ? 'Mobile Wallet'
              : p.paymentMethod === 'KASHIER'
                ? 'Kashier Online Payment'
                : p.paymentMethod === 'SHA7NAWY'
                  ? 'Sha7nawy E-Wallet'
                  : p.paymentMethod === 'BANK_TRANSFER'
                    ? 'Bank Transfer'
                    : p.paymentMethod === 'MANUAL_CASH'
                      ? 'Manual Cash Settlement'
                      : p.paymentMethod === 'OFFLINE_TRAINING'
                        ? 'On-Site Training Settlement'
                        : 'Corporate Invoice (B2B)',
        status: p.status,
        amountEgp: Number(p.amount),
        receiptReference: p.receiptReference,
        paidAt: p.paidAt,
      })),
      refunds: order.refunds.map((r) => ({
        id: r.id,
        refundType: r.refundType,
        amountEgp: Number(r.refundAmount),
        reasonAr: r.reasonAr,
        createdAt: r.createdAt,
      })),
    };
  }
}
