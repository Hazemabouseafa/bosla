import { PrismaClient } from '@prisma/client';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Safe Production Database & Media Cleanup Tool for BOSLA Academy.
 *
 * Modes:
 *   npx tsx infrastructure/scripts/prod-cleanup.ts            -> DRY-RUN (read-only inventory)
 *   npx tsx infrastructure/scripts/prod-cleanup.ts --dry-run  -> DRY-RUN (read-only inventory)
 *   npx tsx infrastructure/scripts/prod-cleanup.ts --execute  -> Delete verified DEMO data only
 *   npx tsx infrastructure/scripts/prod-cleanup.ts --execute --force
 *       -> Allow removing DEMO data even when non-demo users/orders coexist
 *          (non-demo records themselves are NEVER deleted).
 */

export const DEMO_USER_PHONES = [
  '+201000000001',
  '+201000000002',
  '+201000000003',
  '+201000000101',
  '+201000000102',
  '+201000000103',
  '+201000000104',
  '+201000000105',
  '+201000000106',
  '+201000000107',
  '+201000000108',
  '+201000000201',
  '+201000000301',
  '+201000000302',
  '+201000000303',
  '+201000000304',
  '+201000000305',
  '+201000000306',
];

export const DEMO_USER_EMAILS = [
  'admin@boslaagri.com',
  'elhosseiny@boslaagri.com',
  'sayed.serag@boslaagri.com',
  'atef.sherif@boslaagri.com',
  'yassin.eldeeb@boslaagri.com',
  'mohy.nawara@boslaagri.com',
  'turki.saraqbi@boslaagri.com',
  'ahmed.elsharaky@boslaagri.com',
  'ahmed.elshimy@boslaagri.com',
  'student@boslaagri.com',
  'manager@bosla-academy.com',
  'coordinator@bosla-academy.com',
  'finance.maker@bosla-academy.com',
  'finance.checker@bosla-academy.com',
  'support@bosla-academy.com',
  'seller.demo@bosla-academy.com',
];

export const DEMO_COURSE_SLUGS = [
  'poultry-farm-management',
  'poultry-feed-formulation',
  'biosecurity-fundamentals',
  'vet-marketing-strategies',
];

export const DEMO_PATH_SLUGS = [
  'poultry-specialist-path',
  'vet-commercial-leader-path',
];

export const DEMO_DIPLOMA_SLUGS = [
  'poultry-farm-management-diploma',
  'vet-marketing-sales-diploma',
];

export const DEMO_EVENT_SLUGS = [
  'poultry-ventilation-bootcamp-cairo',
  'poultry-necropsy-biosecurity-workshop',
];

export const DEMO_CATEGORY_SLUGS = [
  'poultry',
  'veterinary',
  'marketing-sales',
  'cattle',
  'aquaculture',
  'pets',
  'laboratory',
  'food-safety',
  'ai-agritech',
];

export const DEMO_PLAN_SLUGS = ['monthly', 'annual'];
export const DEMO_COUPON_CODES = ['WELCOME10'];
export const DEMO_SELLER_CODES = ['BOSLA2026'];

export const DEMO_PARTNER_NAMES = [
  'شركة تراست كير Trust Care',
  'أمّات OMMAT',
];

export const DEMO_TESTIMONIAL_NAMES = [
  'أحمد محمد علي',
  'Ahmed Mohamed Ali',
];

export const DEMO_FAQ_QUESTIONS = [
  'هل المحتوى مناسب لطلاب لسه بيدرسوا؟',
  'هل في فرص تدريب وشغل حقيقية؟',
  'أنا شغال بدوام كامل، هل ينفع معايا؟',
  'هل في متابعة ودعم؟',
];

export const DEMO_ORG_NAMES = [
  'مجموعة الوادي للإنتاج الداجني والأعلاف',
];

export interface ProdCleanupInventory {
  mode: 'DRY_RUN' | 'EXECUTE';
  force: boolean;
  demoCounts: {
    users: number;
    courses: number;
    learningPaths: number;
    diplomas: number;
    events: number;
    categoriesUnusedByRealCourses: number;
    membershipPlansUnused: number;
    coupons: number;
    sellerCodes: number;
    partners: number;
    testimonials: number;
    faqs: number;
    organizations: number;
    pollutedSiteRevisions: number;
  };
  protectedRealCounts: {
    realUsers: number;
    realCourses: number;
    realOrders: number;
    realEnrollments: number;
    realCertificates: number;
    realCareerOpportunities: number;
    realCareerApplications: number;
    realPrivateCvFiles: number;
  };
  deleted: Record<string, number>;
  mediaFilesDeleted: string[];
  preservedNotes: string[];
}

function isProtectedPath(filePath: string, protectedPaths: Set<string>): boolean {
  const normalized = path.resolve(filePath);
  return protectedPaths.has(normalized);
}

export async function runProdCleanup(options: {
  prisma: PrismaClient;
  mediaRoot?: string;
  dryRun?: boolean;
  force?: boolean;
}): Promise<ProdCleanupInventory> {
  const prisma = options.prisma;
  const dryRun = options.dryRun !== false;
  const force = Boolean(options.force);
  const mediaRoot = path.resolve(
    options.mediaRoot || process.env.MEDIA_ROOT || '/var/bosla/media',
  );

  // 1. Connectivity probe
  await prisma.$queryRaw`SELECT 1`;

  // 2. Identify Demo Records strictly by exact seeded markers
  const demoUsers = await prisma.user.findMany({
    where: {
      role: { not: 'SUPER_ADMIN' },
      OR: [
        { phoneE164: { in: DEMO_USER_PHONES } },
        { email: { in: DEMO_USER_EMAILS } },
      ],
    },
    select: { id: true, phoneE164: true, email: true, role: true },
  });
  const demoUserIds = demoUsers.map((u) => u.id);

  const demoCourses = await prisma.course.findMany({
    where: { slug: { in: DEMO_COURSE_SLUGS } },
    select: { id: true, slug: true },
  });
  const demoCourseIds = demoCourses.map((c) => c.id);

  const demoPaths = await prisma.learningPath.findMany({
    where: { slug: { in: DEMO_PATH_SLUGS } },
    select: { id: true },
  });
  const demoPathIds = demoPaths.map((p) => p.id);

  const demoDiplomas = await prisma.diploma.findMany({
    where: { slug: { in: DEMO_DIPLOMA_SLUGS } },
    select: { id: true },
  });
  const demoDiplomaIds = demoDiplomas.map((d) => d.id);

  const demoEvents = await prisma.offlineEvent.findMany({
    where: { slug: { in: DEMO_EVENT_SLUGS } },
    select: { id: true },
  });
  const demoEventIds = demoEvents.map((e) => e.id);

  // Categories matched only if not referenced by any NON-demo course
  const candidateCategories = await prisma.category.findMany({
    where: { slug: { in: DEMO_CATEGORY_SLUGS } },
    include: {
      courses: {
        where: { id: { notIn: demoCourseIds } },
        select: { id: true },
      },
    },
  });
  const demoCategoryIds = candidateCategories
    .filter((c) => c.courses.length === 0)
    .map((c) => c.id);

  // Membership plans matched only if not tied to non-demo subscriptions or orders
  const candidatePlans = await prisma.membershipPlan.findMany({
    where: { slug: { in: DEMO_PLAN_SLUGS } },
    include: {
      subscriptions: {
        where: { userId: { notIn: demoUserIds } },
        select: { id: true },
      },
      orders: {
        where: { userId: { notIn: demoUserIds } },
        select: { id: true },
      },
    },
  });
  const demoPlanIds = candidatePlans
    .filter((p) => p.subscriptions.length === 0 && p.orders.length === 0)
    .map((p) => p.id);

  const demoCoupons = await prisma.coupon.findMany({
    where: { code: { in: DEMO_COUPON_CODES } },
    select: { id: true },
  });
  const demoCouponIds = demoCoupons.map((c) => c.id);

  const demoSellerCodes = await prisma.sellerCode.findMany({
    where: { code: { in: DEMO_SELLER_CODES } },
    select: { id: true },
  });

  const demoPartners = await prisma.cmsPartner.findMany({
    where: { nameAr: { in: DEMO_PARTNER_NAMES } },
    select: { id: true },
  });

  const demoTestimonials = await prisma.cmsTestimonial.findMany({
    where: {
      OR: [
        { studentNameAr: { in: DEMO_TESTIMONIAL_NAMES } },
        { studentNameEn: { in: DEMO_TESTIMONIAL_NAMES } },
        { quoteEn: { contains: 'from an uncertain graduate' } },
      ],
    },
    select: { id: true },
  });

  const demoFaqs = await prisma.cmsFaq.findMany({
    where: { questionAr: { in: DEMO_FAQ_QUESTIONS } },
    select: { id: true },
  });

  const demoOrgs = await prisma.organization.findMany({
    where: { nameAr: { in: DEMO_ORG_NAMES } },
    select: { id: true },
  });

  // Detect any SiteLayoutRevision containing legacy fake contacts
  const allRevisions = await prisma.siteLayoutRevision.findMany({
    select: { id: true, config: true },
  });
  const pollutedRevisionIds = allRevisions
    .filter((r) => {
      const text = JSON.stringify(r.config || {});
      return text.includes('201001226683') || text.includes('support@boslaagri.com');
    })
    .map((r) => r.id);

  // 3. Measure NON-demo real records (NEVER deleted; guard --execute!)
  const realUsers = await prisma.user.count({
    where: {
      id: { notIn: demoUserIds },
      role: { not: 'SUPER_ADMIN' },
    },
  });
  const realCourses = await prisma.course.count({
    where: { id: { notIn: demoCourseIds } },
  });
  const realOrders = await prisma.order.count({
    where: { userId: { notIn: demoUserIds } },
  });
  const realEnrollments = await prisma.courseEnrollment.count({
    where: {
      userId: { notIn: demoUserIds },
      courseId: { notIn: demoCourseIds },
    },
  });
  const realCertificates = await prisma.certificate.count({
    where: { userId: { notIn: demoUserIds } },
  });
  const realCareerOpportunities = await prisma.careerOpportunity.count();
  const realCareerApplications = await prisma.jobApplication.count();

  // Check real private CV files on disk (always preserved)
  let realPrivateCvFiles = 0;
  try {
    const cvEntries = await fs.readdir(path.join(mediaRoot, 'private-cvs'));
    realPrivateCvFiles = cvEntries.length;
  } catch {
    realPrivateCvFiles = 0;
  }

  const inventory: ProdCleanupInventory = {
    mode: dryRun ? 'DRY_RUN' : 'EXECUTE',
    force,
    demoCounts: {
      users: demoUsers.length,
      courses: demoCourses.length,
      learningPaths: demoPaths.length,
      diplomas: demoDiplomas.length,
      events: demoEvents.length,
      categoriesUnusedByRealCourses: demoCategoryIds.length,
      membershipPlansUnused: demoPlanIds.length,
      coupons: demoCoupons.length,
      sellerCodes: demoSellerCodes.length,
      partners: demoPartners.length,
      testimonials: demoTestimonials.length,
      faqs: demoFaqs.length,
      organizations: demoOrgs.length,
      pollutedSiteRevisions: pollutedRevisionIds.length,
    },
    protectedRealCounts: {
      realUsers,
      realCourses,
      realOrders,
      realEnrollments,
      realCertificates,
      realCareerOpportunities,
      realCareerApplications,
      realPrivateCvFiles,
    },
    deleted: {},
    mediaFilesDeleted: [],
    preservedNotes: [
      'RBAC tables (RoleDefinition, PermissionDefinition, RolePermission) are ALWAYS preserved.',
      'SUPER_ADMIN owner accounts and non-demo customer accounts/orders/enrollments/certificates are ALWAYS preserved.',
      'Private career applications and uploaded CVs under MEDIA_ROOT/private-cvs are ALWAYS preserved.',
      'Public web assets under apps/web/public/images and /videos are untouched.',
    ],
  };

  if (dryRun) {
    return inventory;
  }

  // 4. Safety stop if real user/commercial data exists and --force wasn't explicitly passed
  const hasRealCommercialOrUserData =
    realUsers > 0 || realOrders > 0 || realEnrollments > 0 || realCertificates > 0;
  if (hasRealCommercialOrUserData && !force) {
    throw new Error(
      `[BOSLA prod-cleanup] Safety stop: found non-demo production records ` +
        `(realUsers=${realUsers}, realOrders=${realOrders}, realEnrollments=${realEnrollments}, realCertificates=${realCertificates}). ` +
        `Re-run with --execute --force ONLY if you intend to delete matched DEMO records alongside active non-demo data (real records remain untouched).`,
    );
  }

  // Gather media file paths tied ONLY to demo courses' VideoAssets (for safe disk cleanup)
  const demoVideoAssets =
    demoCourseIds.length > 0 || demoUserIds.length > 0
      ? await prisma.videoAsset.findMany({
          where: {
            OR: [
              ...(demoUserIds.length > 0 ? [{ instructorId: { in: demoUserIds } }] : []),
              ...(demoCourseIds.length > 0
                ? [
                    {
                      lessons: {
                        some: {
                          section: {
                            courseVersion: {
                              courseId: { in: demoCourseIds },
                            },
                          },
                        },
                      },
                    },
                  ]
                : []),
            ],
          },
          select: {
            id: true,
            sourcePath: true,
            hlsMasterPath: true,
            thumbnailPath: true,
          },
        })
      : [];

  // Ensure none of those video assets are referenced by non-demo courses/versions/lessons
  const protectedAssets = await prisma.videoAsset.findMany({
    where: {
      OR: [
        {
          lessons: {
            some: {
              section: {
                courseVersion: {
                  courseId: { notIn: demoCourseIds },
                },
              },
            },
          },
        },
        {
          introForCourse: {
            some: {
              courseId: { notIn: demoCourseIds },
            },
          },
        },
      ],
    },
    select: {
      id: true,
      sourcePath: true,
      hlsMasterPath: true,
      thumbnailPath: true,
    },
  });
  const protectedAssetIds = new Set(protectedAssets.map((a) => a.id));
  const protectedPaths = new Set<string>();
  for (const a of protectedAssets) {
    if (a.sourcePath) protectedPaths.add(path.resolve(a.sourcePath));
    if (a.hlsMasterPath) protectedPaths.add(path.resolve(a.hlsMasterPath));
    protectedPaths.add(path.resolve(path.join(mediaRoot, 'hls', a.id)));
    if (a.thumbnailPath) protectedPaths.add(path.resolve(a.thumbnailPath));
  }

  const removableVideoAssets = demoVideoAssets.filter((a) => !protectedAssetIds.has(a.id));

  // 5. Execute FK-ordered cleanup in a single transaction
  const deletedCounts: Record<string, number> = {};

  await prisma.$transaction(async (tx) => {
    const bump = (key: string, count: number) => {
      deletedCounts[key] = (deletedCounts[key] || 0) + count;
    };

    if (demoUserIds.length > 0) {
      bump(
        'auditLogs',
        (await tx.auditLog.deleteMany({ where: { actorId: { in: demoUserIds } } })).count,
      );
      bump(
        'certificates',
        (
          await tx.certificate.deleteMany({
            where: {
              OR: [
                { userId: { in: demoUserIds } },
                ...(demoCourseIds.length > 0 ? [{ courseId: { in: demoCourseIds } }] : []),
                ...(demoPathIds.length > 0 ? [{ learningPathId: { in: demoPathIds } }] : []),
                ...(demoDiplomaIds.length > 0 ? [{ diplomaId: { in: demoDiplomaIds } }] : []),
              ],
            },
          })
        ).count,
      );
      bump(
        'recommendationRequests',
        (
          await tx.recommendationRequest.deleteMany({
            where: {
              OR: [
                { instructorId: { in: demoUserIds } },
                { studentId: { in: demoUserIds } },
              ],
            },
          })
        ).count,
      );
      bump(
        'orderRefunds',
        (
          await tx.orderRefund.deleteMany({
            where: {
              OR: [
                { processedById: { in: demoUserIds } },
                { order: { userId: { in: demoUserIds } } },
              ],
            },
          })
        ).count,
      );
    }

    if (demoSellerCodes.length > 0 || demoUserIds.length > 0) {
      const demoSellers = await tx.seller.findMany({
        where: { userId: { in: demoUserIds } },
        select: { id: true },
      });
      const demoSellerIds = demoSellers.map((s) => s.id);
      if (demoSellerIds.length > 0) {
        bump(
          'sellerCommissions',
          (await tx.sellerCommission.deleteMany({ where: { sellerId: { in: demoSellerIds } } })).count,
        );
        bump(
          'sellerPayouts',
          (await tx.sellerPayout.deleteMany({ where: { sellerId: { in: demoSellerIds } } })).count,
        );
        bump(
          'sellerCodes',
          (await tx.sellerCode.deleteMany({ where: { sellerId: { in: demoSellerIds } } })).count,
        );
        bump(
          'sellers',
          (await tx.seller.deleteMany({ where: { id: { in: demoSellerIds } } })).count,
        );
      }
      if (demoSellerCodes.length > 0) {
        bump(
          'sellerCodesExtra',
          (await tx.sellerCode.deleteMany({ where: { code: { in: DEMO_SELLER_CODES } } })).count,
        );
      }
    }

    if (demoUserIds.length > 0 || demoCourseIds.length > 0 || demoEventIds.length > 0) {
      const demoOrders = await tx.order.findMany({
        where: { userId: { in: demoUserIds } },
        select: { id: true },
      });
      const demoOrderIds = demoOrders.map((o) => o.id);
      if (demoOrderIds.length > 0) {
        await tx.orderItem.deleteMany({ where: { orderId: { in: demoOrderIds } } });
        bump(
          'orders',
          (await tx.order.deleteMany({ where: { id: { in: demoOrderIds } } })).count,
        );
      }
    }

    if (demoCouponIds.length > 0) {
      bump(
        'coupons',
        (await tx.coupon.deleteMany({ where: { id: { in: demoCouponIds } } })).count,
      );
    }

    if (demoOrgs.length > 0) {
      const orgIds = demoOrgs.map((o) => o.id);
      await tx.organizationMember.deleteMany({ where: { organizationId: { in: orgIds } } });
      bump(
        'organizations',
        (await tx.organization.deleteMany({ where: { id: { in: orgIds } } })).count,
      );
    }

    if (demoUserIds.length > 0 || demoEventIds.length > 0) {
      if (demoEventIds.length > 0) {
        await tx.offlineEventRegistration.deleteMany({ where: { eventId: { in: demoEventIds } } });
        bump(
          'events',
          (await tx.offlineEvent.deleteMany({ where: { id: { in: demoEventIds } } })).count,
        );
      }
    }

    if (demoUserIds.length > 0) {
      await tx.subscription.deleteMany({ where: { userId: { in: demoUserIds } } });
      await tx.courseEnrollment.deleteMany({ where: { userId: { in: demoUserIds } } });
    }
    if (demoCourseIds.length > 0) {
      await tx.courseEnrollment.deleteMany({ where: { courseId: { in: demoCourseIds } } });
      await tx.sellerCommissionRule.deleteMany({ where: { courseId: { in: demoCourseIds } } });
      await tx.programInstructorAssignment.deleteMany({ where: { courseId: { in: demoCourseIds } } });
      await tx.programFinancialAccount.deleteMany({ where: { courseId: { in: demoCourseIds } } });
    }
    if (demoPathIds.length > 0) {
      await tx.programFinancialAccount.deleteMany({ where: { learningPathId: { in: demoPathIds } } });
      bump(
        'learningPaths',
        (await tx.learningPath.deleteMany({ where: { id: { in: demoPathIds } } })).count,
      );
    }
    if (demoDiplomaIds.length > 0) {
      await tx.programFinancialAccount.deleteMany({ where: { diplomaId: { in: demoDiplomaIds } } });
      bump(
        'diplomas',
        (await tx.diploma.deleteMany({ where: { id: { in: demoDiplomaIds } } })).count,
      );
    }
    if (demoCourseIds.length > 0) {
      // Null out introVideoId before deleting demo courses & assets
      await tx.courseVersion.updateMany({
        where: { courseId: { in: demoCourseIds } },
        data: { introVideoId: null },
      });
      bump(
        'courses',
        (await tx.course.deleteMany({ where: { id: { in: demoCourseIds } } })).count,
      );
    }
    if (removableVideoAssets.length > 0) {
      bump(
        'videoAssets',
        (
          await tx.videoAsset.deleteMany({
            where: { id: { in: removableVideoAssets.map((a) => a.id) } },
          })
        ).count,
      );
    }

    if (demoCategoryIds.length > 0) {
      bump(
        'categories',
        (await tx.category.deleteMany({ where: { id: { in: demoCategoryIds } } })).count,
      );
    }
    if (demoPlanIds.length > 0) {
      await tx.membershipPlanRevision.deleteMany({ where: { planId: { in: demoPlanIds } } });
      bump(
        'membershipPlans',
        (await tx.membershipPlan.deleteMany({ where: { id: { in: demoPlanIds } } })).count,
      );
    }

    if (demoPartners.length > 0) {
      bump(
        'partners',
        (
          await tx.cmsPartner.deleteMany({
            where: { id: { in: demoPartners.map((p) => p.id) } },
          })
        ).count,
      );
    }
    if (demoTestimonials.length > 0) {
      bump(
        'testimonials',
        (
          await tx.cmsTestimonial.deleteMany({
            where: { id: { in: demoTestimonials.map((t) => t.id) } },
          })
        ).count,
      );
    }
    if (demoFaqs.length > 0) {
      bump(
        'faqs',
        (
          await tx.cmsFaq.deleteMany({
            where: { id: { in: demoFaqs.map((f) => f.id) } },
          })
        ).count,
      );
    }
    if (pollutedRevisionIds.length > 0) {
      bump(
        'pollutedSiteRevisions',
        (
          await tx.siteLayoutRevision.deleteMany({
            where: { id: { in: pollutedRevisionIds } },
          })
        ).count,
      );
    }

    if (demoUserIds.length > 0) {
      await tx.financialAdjustment.deleteMany({ where: { createdById: { in: demoUserIds } } });
      await tx.financialExpense.deleteMany({ where: { recordedById: { in: demoUserIds } } });
      await tx.instructorFinancialAccount.deleteMany({ where: { instructorId: { in: demoUserIds } } });
      await tx.instructorContract.deleteMany({
        where: {
          OR: [{ instructorId: { in: demoUserIds } }, { createdById: { in: demoUserIds } }],
        },
      });
      await tx.instructorProfile.deleteMany({ where: { userId: { in: demoUserIds } } });
      await tx.userRoleAssignment.deleteMany({
        where: {
          OR: [{ userId: { in: demoUserIds } }, { assignedById: { in: demoUserIds } }],
        },
      });
      await tx.session.deleteMany({ where: { userId: { in: demoUserIds } } });
      await tx.siteSetting.updateMany({
        where: { updatedById: { in: demoUserIds } },
        data: { updatedById: null },
      });
      await tx.cmsPage.updateMany({
        where: { updatedById: { in: demoUserIds } },
        data: { updatedById: null },
      });
      bump(
        'users',
        (await tx.user.deleteMany({ where: { id: { in: demoUserIds } } })).count,
      );
    }
  });

  // 6. Clean ONLY unreferenced demo media artifacts on disk (NEVER touch private-cvs!)
  const privateCvDir = path.resolve(path.join(mediaRoot, 'private-cvs'));
  for (const asset of removableVideoAssets) {
    const hlsDirCandidate = path.join(mediaRoot, 'hls', asset.id);
    for (const candidate of [asset.sourcePath, asset.thumbnailPath, hlsDirCandidate]) {
      if (!candidate) continue;
      const abs = path.resolve(candidate);
      if (
        !abs.startsWith(mediaRoot + path.sep) ||
        abs.startsWith(privateCvDir) ||
        isProtectedPath(abs, protectedPaths)
      ) {
        continue;
      }
      try {
        await fs.rm(abs, { recursive: true, force: true });
        inventory.mediaFilesDeleted.push(abs);
      } catch {
        // Ignore already absent files
      }
    }
  }

  inventory.deleted = deletedCounts;
  return inventory;
}

async function runCli() {
  const args = new Set(process.argv.slice(2));
  const execute = args.has('--execute');
  const dryRun = args.has('--dry-run') || !execute;
  const force = args.has('--force');

  const prisma = new PrismaClient();
  try {
    const result = await runProdCleanup({
      prisma,
      dryRun,
      force,
    });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
