import { coverage, publicOffers } from '../membership/public-offers';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type BoslaLocale,
  isBoslaPolicySlug,
  normalizeBoslaLocale,
  normalizePhoneToE164,
  rankSpecializationDomains,
} from '@bosla/shared';
import { ensurePoliciesImportedNonDestructive } from '../../core/policy-cms.helper';
import { PrismaService } from '../../core/prisma.service';

const pathTitleSelection = { select: { titleAr: true, titleEn: true } } as const;
type PathCourse = {
  status: string;
  publishedVersion: unknown;
  draftVersion: { titleAr: string; titleEn: string | null } | null;
};

// A published path can announce a forthcoming course without publishing the draft.
function publicPath<P extends { courses: { course: PathCourse }[] }>({ courses, ...path }: P) {
  return {
    ...path,
    courses: courses.map(({ course: source, ...link }: P['courses'][number]) => {
      const { draftVersion, ...course } = source;
      const upcoming = course.status === 'DRAFT' && !course.publishedVersion;
      return {
        ...link,
        course: {
          ...course,
          listingTitle: upcoming && draftVersion
            ? { titleAr: draftVersion.titleAr, titleEn: draftVersion.titleEn }
            : null,
        },
      };
    }),
  };
}

const PARTNERSHIP_INTEREST_LABELS: Record<string, string> = {
  CORPORATE_TRAINING: 'تأهيل وتدريب فرق الشركات والمزارع',
  CURRICULUM_SPONSORSHIP: 'رعاية محتوى أو برنامج تخصصي',
  FIELD_INTERNSHIP: 'استضافة وتدريب ميداني للخريجين',
  EVENT_PARTNERSHIP: 'شراكة فعاليات وملتقيات علمية',
  RESEARCH_COOP: 'تعاون تقني وبحثي مشترك',
};

@Injectable()
export class CatalogService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listCategories() {
    return this.prisma.category.findMany({
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getHomeBundle(rawLocale: string = 'ar') {
    const locale: BoslaLocale = normalizeBoslaLocale(rawLocale);
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const [
      homePage,
      categories,
      featuredCourses,
      featuredPaths,
      featuredDiplomas,
      instructors,
      testimonials,
      partners,
      faqs,
      platformSetting,
      sectionVisibilitySetting,
      fallbackVisibilitySetting,
      plans,
      domains,
      questions,
      offlineEvents,
    ] = await Promise.all([
      this.prisma.cmsPage.findUnique({ where: { slug: 'home' } }),
      this.prisma.category.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.course.findMany({
        where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
        include: {
          category: true,
          instructor: {
            select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true },
          },
          publishedVersion: {
            include: {
              sections: {
                orderBy: { sortOrder: 'asc' },
                include: { _count: { select: { lessons: true } } },
              },
            },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
      this.prisma.learningPath.findMany({
        where: { status: 'PUBLISHED' },
        include: {
          courses: {
            orderBy: { sortOrder: 'asc' },
            include: {
              course: {
                include: {
                  draftVersion: pathTitleSelection,
                  publishedVersion: {
                    select: { titleAr: true, titleEn: true, thumbnailUrl: true, durationMinutes: true },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
      this.prisma.diploma.findMany({
        where: { status: 'PUBLISHED' },
        include: {
          courses: {
            orderBy: { sortOrder: 'asc' },
            include: {
              course: {
                include: {
                  publishedVersion: {
                    select: { titleAr: true, titleEn: true, thumbnailUrl: true, durationMinutes: true },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
      this.prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { role: 'INSTRUCTOR' },
            {
              assignedUserRoles: {
                some: { role: { code: 'INSTRUCTOR' } },
              },
            },
          ],
        },
        select: {
          id: true,
          fullName: true,
          headlineAr: true,
          headlineEn: true,
          bioAr: true,
          bioEn: true,
          avatarUrl: true,
          publicIntroId:true,
          createdAt: true,
          instructorProfile: {
            select: {
              specializations: true,
              yearsExperience: true,
              approvalStatus: true,
              showOnHomepage: true,
              homepageSortOrder: true,
            },
          },
          instructedCourses: {
            where: { status: 'PUBLISHED' },
            select: {
              id: true,
              slug: true,
              publishedVersion: {
                select: {
                  titleAr: true,
                  titleEn: true,
                  thumbnailUrl: true,
                  durationMinutes: true,
                },
              },
            },
            orderBy: { publishedAt: 'desc' },
            take: 8,
          },
          _count: { select: { instructedCourses: { where: { status: 'PUBLISHED' } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.cmsTestimonial.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsPartner.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsFaq.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.siteSetting.findUnique({ where: { key: 'platform' } }),
      this.prisma.siteSetting.findUnique({ where: { key: visibilityKey } }),
      this.prisma.siteSetting.findUnique({ where: { key: 'section_visibility' } }),
      publicOffers(this.prisma),
      this.prisma.specializationDomain.findMany({
        orderBy: { sortOrder: 'asc' },
        include: {
          subfields: {
            orderBy: { sortOrder: 'asc' },
            include: {
              leaves: {
                orderBy: { sortOrder: 'asc' },
                include: {
                  mappedCourse: {
                    select: {
                      id: true,
                      slug: true,
                      status: true,
                      isFree: true,
                      publishedVersion: { select: { titleAr: true, titleEn: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.specializationQuestion.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.offlineEvent.findMany({
        where: { status: 'PUBLISHED' },
        include: {
          instructor: {
            select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { startsAt: 'asc' }],
        take: 6,
      }),
    ]);

    const bookedRows = offlineEvents.length
      ? await this.prisma.offlineEventRegistration.groupBy({
          by: ['eventId'],
          where: {
            eventId: { in: offlineEvents.map((e) => e.id) },
            status: { in: ['CONFIRMED', 'ATTENDED'] },
          },
          _sum: { seatsCount: true },
        })
      : [];
    const bookedMap = new Map(bookedRows.map((r) => [r.eventId, Number(r._sum.seatsCount ?? 0)]));

    const covered = (key: 'courses' | 'learningPaths' | 'diplomas') =>
      new Set(plans.flatMap(plan => plan.includedContent[key].map(item => item.id)));
    const courses = covered('courses');
    const paths = covered('learningPaths');
    const diplomas = covered('diplomas');
    return {
      homePage,
      categories,
      courses: featuredCourses.map(c => ({ ...c, includedInMembership: courses.has(c.id) })),
      learningPaths: featuredPaths.map(path => ({ ...publicPath(path), includedInMembership: paths.has(path.id) })),
      diplomas: featuredDiplomas.map(d => ({ ...d, includedInMembership: diplomas.has(d.id) })),
      offlineEvents: offlineEvents.map((ev) => {
        const seatsBooked = bookedMap.get(ev.id) ?? 0;
        return {
          ...ev,
          seatsBooked,
          remainingSeats: Math.max(0, ev.capacity - seatsBooked),
        };
      }),
      instructors: instructors
        .filter((inst) => !inst.instructorProfile ||
          (inst.instructorProfile.showOnHomepage && inst.instructorProfile.approvalStatus === 'APPROVED'))
        .sort(
          (a, b) =>
            (a.instructorProfile?.homepageSortOrder ?? 100) -
            (b.instructorProfile?.homepageSortOrder ?? 100),
        ),
      testimonials,
      partners,
      faqs,
      settings: platformSetting?.value ?? null,
      sectionVisibility:
        ((sectionVisibilitySetting?.value ??
          fallbackVisibilitySetting?.value) as Record<string, boolean> | null) ?? null,
      plans,
      specialization: {
        questions,
        domains,
      },
    };
  }

  async getPublicSectionVisibility(rawLocale: string = 'ar'): Promise<Record<string, boolean>> {
    const locale = normalizeBoslaLocale(rawLocale);
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const [rows, publishedHome] = await Promise.all([
      this.prisma.siteSetting
        .findMany({ where: { key: { in: [visibilityKey, 'section_visibility'] } } })
        .catch(() => []),
      this.prisma.siteLayoutRevision
        .findFirst({
          where: { pageKey: 'home', locale, status: 'PUBLISHED' },
          orderBy: { versionNumber: 'desc' },
        })
        .catch(() => null),
    ]);
    const exact = rows.find((r) => r.key === visibilityKey);
    const fallback = rows.find((r) => r.key === 'section_visibility');
    const base = { ...((exact?.value ?? fallback?.value ?? {}) as Record<string, boolean>) };
    const cfg = publishedHome?.config as Record<string, any> | undefined;
    if (cfg && Array.isArray(cfg.sections)) {
      const byId = new Map<string, boolean>(
        cfg.sections.map((s: any) => [String(s.id), Boolean(s.visible)]),
      );
      if (byId.has('courses')) base.courses = Boolean(byId.get('courses'));
      if (byId.has('pricing')) base.memberships = Boolean(byId.get('pricing'));
      if (byId.has('trainers')) base.instructors = Boolean(byId.get('trainers'));
      if (byId.has('testimonials')) base.testimonials = Boolean(byId.get('testimonials'));
      if (byId.has('partners')) base.partners = Boolean(byId.get('partners'));
      if (byId.has('faq')) base.faqs = Boolean(byId.get('faq'));
      if (byId.has('contact')) base.footerCta = Boolean(byId.get('contact'));
    }
    base.hero = true;
    return base;
  }

  async getHomepageCourses() {
    const now = new Date();
    const [rows, partners] = await Promise.all([
      this.prisma.course.findMany({
        where: {
          status: 'PUBLISHED',
          publishedVersionId: { not: null },
          publishedVersion: { is: { status: 'PUBLISHED' } },
          AND: [
            { OR: [{ availabilityStartAt: null }, { availabilityStartAt: { lte: now } }] },
            { OR: [{ availabilityEndAt: null }, { availabilityEndAt: { gte: now } }] },
          ],
        },
        select: {
          id: true,
          slug: true,
          isFree: true,
          priceCents: true,
          internationalPriceCents: true,
          currency: true,
          includedInMembership: true,
          allowIndividualPurchase: true,
          difficulty: true,
          deliveryMode: true,
          featuredOrder: true,
          publishedAt: true,
          category: {
            select: {
              id: true,
              slug: true,
              nameAr: true,
              nameEn: true,
              sortOrder: true,
            },
          },
          instructor: {
            select: {
              id: true,
              fullName: true,
              headlineAr: true,
              headlineEn: true,
              avatarUrl: true,
            },
          },
          publishedVersion: {
            select: {
              titleAr: true,
              titleEn: true,
              subtitleAr: true,
              subtitleEn: true,
              descriptionAr: true,
              descriptionEn: true,
              thumbnailUrl: true,
              coverFocalX: true,
              coverFocalY: true,
              coverFitMode: true,
              durationMinutes: true,
              sections: {
                select: {
                  _count: {
                    select: { lessons: true },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
      this.prisma.cmsPartner.findMany({
        where: { isPublished: true },
        select: {
          id: true,
          nameAr: true,
          nameEn: true,
          logoUrl: true,
          websiteUrl: true,
          descriptionAr: true,
          descriptionEn: true,
        },
        orderBy: { sortOrder: 'asc' },
      }),
    ]);

    // Enforce deterministic featured ordering: explicit featuredOrder ascending first, then newest published
    const sorted = [...rows].sort((a, b) => {
      const fa = a.featuredOrder;
      const fb = b.featuredOrder;
      if (fa !== null && fb !== null) return fa - fb;
      if (fa !== null) return -1;
      if (fb !== null) return 1;
      const ta = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
      const tb = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
      return tb - ta;
    });

    const courses = sorted
      .filter((c) => Boolean(c.publishedVersion))
      .map((c) => ({
        id: c.id,
        slug: c.slug,
        isFree: c.isFree,
        priceCents: c.priceCents,
        internationalPriceCents: c.internationalPriceCents,
        currency: c.currency,
        includedInMembership: c.includedInMembership,
        allowIndividualPurchase: c.allowIndividualPurchase,
        difficulty: c.difficulty,
        deliveryMode: c.deliveryMode,
        featuredOrder: c.featuredOrder,
        publishedAt: c.publishedAt,
        category: c.category
          ? {
              id: c.category.id,
              slug: c.category.slug,
              nameAr: c.category.nameAr,
              nameEn: c.category.nameEn,
            }
          : null,
        instructor: {
          id: c.instructor.id,
          fullName: c.instructor.fullName,
          headlineAr: c.instructor.headlineAr,
          headlineEn: c.instructor.headlineEn,
          avatarUrl: c.instructor.avatarUrl,
        },
        titleAr: c.publishedVersion!.titleAr,
        titleEn: c.publishedVersion!.titleEn,
        subtitleAr: c.publishedVersion!.subtitleAr,
        subtitleEn: c.publishedVersion!.subtitleEn,
        descriptionAr: c.publishedVersion!.descriptionAr,
        descriptionEn: c.publishedVersion!.descriptionEn,
        thumbnailUrl: c.publishedVersion!.thumbnailUrl,
        coverFocalX: c.publishedVersion!.coverFocalX,
        coverFocalY: c.publishedVersion!.coverFocalY,
        coverFitMode: c.publishedVersion!.coverFitMode,
        durationMinutes: c.publishedVersion!.durationMinutes,
        lessonCount: c.publishedVersion!.sections.reduce(
          (acc, sec) => acc + (sec._count?.lessons ?? 0),
          0,
        ),
      }));

    const categoryMap = new Map<
      string,
      { id: string; slug: string; nameAr: string; nameEn: string | null; sortOrder: number }
    >();
    for (const row of sorted) {
      if (row.category && !categoryMap.has(row.category.id)) {
        categoryMap.set(row.category.id, row.category);
      }
    }

    const categories = Array.from(categoryMap.values())
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ id, slug, nameAr, nameEn }) => ({ id, slug, nameAr, nameEn }));

    const uniqueInstructorIds = new Set(courses.map((c) => c.instructor.id));

    const offer = await coverage(this.prisma);
    return {
      courses: courses.map(c => ({ ...c, includedInMembership: offer.courses.has(c.id) })),
      categories,
      partners,
      stats: {
        publishedCoursesCount: courses.length,
        activeInstructorsCount: uniqueInstructorIds.size,
      },
    };
  }

  async listPublishedCourses(query: {
    search?: string;
    categorySlug?: string;
    difficulty?: string;
    freeOnly?: boolean;
  }) {
    const courses = await this.prisma.course.findMany({
      where: {
        status: 'PUBLISHED',
        publishedVersionId: { not: null },
        ...(query.categorySlug ? { category: { slug: query.categorySlug } } : {}),
        ...(query.difficulty ? { difficulty: query.difficulty as any } : {}),
        ...(query.freeOnly ? { isFree: true } : {}),
      },
      include: {
        category: true,
        instructor: {
          select: {
            id: true,
            fullName: true,
            headlineAr: true,
            headlineEn: true,
            avatarUrl: true,
          },
        },
        publishedVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    id: true,
                    titleAr: true,
                    titleEn: true,
                    durationSeconds: true,
                    type: true,
                    isFreePreview: true,
                  },
                },
              },
            },
          },
        },
        reviews: {
          where: { isPublished: true },
          select: { rating: true },
        },
      },
      orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
    });

    const filtered = query.search
      ? courses.filter((c) => {
          const term = query.search!.trim().toLowerCase();
          return (
            c.publishedVersion?.titleAr.toLowerCase().includes(term) ||
            Boolean(c.publishedVersion?.titleEn?.toLowerCase().includes(term)) ||
            c.publishedVersion?.descriptionAr.toLowerCase().includes(term) ||
            Boolean(c.publishedVersion?.descriptionEn?.toLowerCase().includes(term)) ||
            c.instructor.fullName.toLowerCase().includes(term)
          );
        })
      : courses;

    const offer = await coverage(this.prisma);
    return filtered.map(c => ({ ...c, includedInMembership: offer.courses.has(c.id) }));
  }

  async getPublishedCourseBySlug(slug: string) {
    const course = await this.prisma.course.findFirst({
      where: {
        slug,
        status: 'PUBLISHED',
        publishedVersionId: { not: null },
      },
      include: {
        category: true,
        instructor: {
          select: {
            id: true,
            fullName: true,
            headlineAr: true,
            headlineEn: true,
            bioAr: true,
            bioEn: true,
            publicIntroId:true,
            avatarUrl: true,
          },
        },
        instructorAssignments: {
          include: {
            instructor: {
              select: {
                id: true,
                fullName: true,
                headlineAr: true,
                headlineEn: true,
                avatarUrl: true,
              },
            },
          },
          orderBy: { isPrimary: 'desc' },
        },
        publishedVersion: {
          include: {
            introVideo: {
              select: { id: true, status: true, durationSeconds: true },
            },
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  select: {
                    id: true,
                    stableKey: true,
                    titleAr: true,
                    titleEn: true,
                    descriptionAr: true,
                    descriptionEn: true,
                    type: true,
                    isFreePreview: true,
                    durationSeconds: true,
                    sortOrder: true,
                    videoAssetId: true,
                    quizId: true,
                    attachments: {
                      select: { id: true, titleAr: true, mimeType: true, sizeBytes: true },
                    },
                  },
                },
              },
            },
          },
        },
        reviews: {
          where: { isPublished: true },
          include: {
            user: { select: { fullName: true, avatarUrl: true } },
            instructor: { select: { id: true, fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        learningPathLinks: {
          where: { learningPath: { status: 'PUBLISHED' } },
          include: { learningPath: { select: { id: true, slug: true, titleAr: true, titleEn: true } } },
        },
        diplomaLinks: {
          where: { diploma: { status: 'PUBLISHED' } },
          include: { diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true } } },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('الكورس غير موجود أو غير منشور حاليًا');
    }
    return {
      ...course,
      includedInMembership: (await coverage(this.prisma)).courses.has(course.id),
      publishedVersion: course.publishedVersion
        ? {
            ...course.publishedVersion,
            sections: course.publishedVersion.sections.map((section) => ({
              ...section,
              lessons: section.lessons.map((lesson) => ({
                ...lesson,
                attachments: lesson.attachments.map((att) => ({
                  ...att,
                  sizeBytes: Number(att.sizeBytes),
                })),
              })),
            })),
          }
        : null,
    };
  }

  async listPublishedLearningPaths() {
    const paths = await this.prisma.learningPath.findMany({
      where: { status: 'PUBLISHED' },
      include: {
        courses: {
          orderBy: { sortOrder: 'asc' },
          include: {
            course: {
              select: {
                id: true,
                slug: true,
                status: true,
                isFree: true,
                difficulty: true,
                draftVersion: pathTitleSelection,
                publishedVersion: {
                  select: { titleAr: true, titleEn: true, subtitleAr: true, subtitleEn: true, thumbnailUrl: true, durationMinutes: true },
                },
              },
            },
          },
        },
      },
      orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
    });
    const offer = await coverage(this.prisma);
    return paths.map(path => ({ ...publicPath(path), includedInMembership: offer.paths.has(path.id) }));
  }

  async getPublishedLearningPathBySlug(slug: string) {
    const path = await this.prisma.learningPath.findFirst({
      where: { slug, status: 'PUBLISHED' },
      include: {
        instructorAssignments: {
          include: {
            instructor: { select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true } },
          },
          orderBy: { isPrimary: 'desc' },
        },
        courses: {
          orderBy: { sortOrder: 'asc' },
          include: {
            course: {
              include: {
                instructor: { select: { id: true, fullName: true, avatarUrl: true } },
                draftVersion: pathTitleSelection,
                publishedVersion: {
                  select: {
                    titleAr: true,
                    titleEn: true,
                    subtitleAr: true,
                    subtitleEn: true,
                    descriptionAr: true,
                    descriptionEn: true,
                    thumbnailUrl: true,
                    durationMinutes: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!path) throw new NotFoundException('المسار التعليمي غير موجود أو غير منشور');
    return { ...publicPath(path), includedInMembership: (await coverage(this.prisma)).paths.has(path.id) };
  }

  async listPublishedDiplomas() {
    return this.prisma.diploma.findMany({
      where: { status: 'PUBLISHED' },
      include: {
        courses: {
          orderBy: { sortOrder: 'asc' },
          include: {
            course: {
              select: {
                id: true,
                slug: true,
                status: true,
                isFree: true,
                publishedVersion: {
                  select: { titleAr: true, titleEn: true, thumbnailUrl: true, durationMinutes: true },
                },
              },
            },
          },
        },
        assessments: { orderBy: { sortOrder: 'asc' } },
      },
      orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
    });
  }

  async getPublishedDiplomaBySlug(slug: string) {
    const diploma = await this.prisma.diploma.findFirst({
      where: { slug, status: 'PUBLISHED' },
      include: {
        instructorAssignments: {
          include: {
            instructor: { select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true } },
          },
          orderBy: { isPrimary: 'desc' },
        },
        courses: {
          orderBy: { sortOrder: 'asc' },
          include: {
            course: {
              include: {
                instructor: { select: { id: true, fullName: true, avatarUrl: true } },
                publishedVersion: {
                  select: {
                    titleAr: true,
                    titleEn: true,
                    subtitleAr: true,
                    subtitleEn: true,
                    descriptionAr: true,
                    descriptionEn: true,
                    thumbnailUrl: true,
                    durationMinutes: true,
                  },
                },
              },
            },
          },
        },
        assessments: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!diploma) throw new NotFoundException('الدبلومة غير موجودة أو غير منشورة');
    return { ...diploma, includedInMembership: (await coverage(this.prisma)).diplomas.has(diploma.id) };
  }

  async getCmsPage(slug: string) {
    if (isBoslaPolicySlug(slug)) {
      await ensurePoliciesImportedNonDestructive(this.prisma, [slug]);
    }
    const page = await this.prisma.cmsPage.findFirst({
      where: { slug, isPublished: true },
    });
    if (!page) throw new NotFoundException('الصفحة غير موجودة');
    return page;
  }

  async rankSpecializations(body: {
    dimensionScores: Record<string, number>;
    speciesScores: Record<string, number>;
  }) {
    const domains = await this.prisma.specializationDomain.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        subfields: {
          orderBy: { sortOrder: 'asc' },
          include: {
            leaves: {
              orderBy: { sortOrder: 'asc' },
              include: {
                mappedCourse: {
                  select: {
                    slug: true,
                    status: true,
                    publishedVersion: { select: { titleAr: true, titleEn: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    const ranked = rankSpecializationDomains(
      domains.map((d) => ({
        id: d.id,
        slug: d.slug,
        nameAr: d.nameAr,
        descriptionAr: d.descriptionAr,
        weightsCode: d.weightsCode,
        speciesCode: d.speciesCode,
        leafCount: d.subfields.reduce((acc, sf) => acc + sf.leaves.length, 0),
      })),
      body.dimensionScores ?? {},
      body.speciesScores ?? {},
    );

    return ranked.slice(0, 3).map((r) => ({
      ...r,
      domain: domains.find((d) => d.id === r.id),
    }));
  }

  async getBrand() {
    const config = await this.prisma.siteSetting.findUnique({ where: { key: 'website_brand' } });
    const value = config?.value;
    const logoUrl = value && typeof value === 'object' && !Array.isArray(value) ? value.logoUrl : null;
    return { logoUrl: typeof logoUrl === 'string' ? logoUrl : null };
  }

  async businessRequestFor(userId: string) {
    const request = await this.prisma.leadSubmission.findUnique({
      where: { businessAccountOwnerId: userId },
      select: { id: true, companyName: true, teamSize: true, status: true },
    });
    return { request };
  }

  async submitBusinessRequest(userId: string | null, input: object) {
    const body = input as Record<string, unknown>;
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    const contact = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
    const phoneE164 = contact.length <= 25 ? normalizePhoneToE164(contact, '+20') : null;
    const service = body.service;
    if (companyName.length < 2 || companyName.length > 150 || notes.length > 1000 || !phoneE164 ||
      (service !== 'CONSULTATION' && service !== 'TEAM_TRAINING')) {
      throw new BadRequestException('راجع اسم الشركة ورقم التواصل ونوع الخدمة المطلوبة');
    }
    if (!userId && service !== 'CONSULTATION') throw new BadRequestException('سجّل دخول حساب الشركة أولًا');
    const user = userId ? await this.prisma.user.findUniqueOrThrow({
      where: { id: userId }, select: { fullName: true, email: true },
    }) : null;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : user?.fullName || '';
    const email = typeof body.email === 'string' ? body.email.trim() : user?.email || '';
    const teamSize = typeof body.teamSize === 'number' ? String(body.teamSize)
      : typeof body.teamSize === 'string' ? body.teamSize.trim() : '';
    if (service === 'TEAM_TRAINING' && (!/^[1-9]\d{0,5}$/.test(teamSize) || Number(teamSize) > 100000 || !notes || !email)) {
      throw new BadRequestException('أكمل بريد العمل وعدد أفراد الفريق وتفاصيل التدريب');
    }
    if (fullName.length < 2 || fullName.length > 150 || teamSize.length > 80 ||
        (email && (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
        (!user && (!email || !notes))) {
      throw new BadRequestException('راجع بيانات التواصل وتفاصيل الطلب');
    }
    const serviceAr = service === 'CONSULTATION' ? 'استشارة' : 'تأهيل وتدريب فريق';
    const serviceEn = service === 'CONSULTATION' ? 'Consultation' : 'Team training';
    return this.prisma.$transaction(async (tx) => {
      const data = {
        type: 'CORPORATE_B2B' as const, fullName, email: email || null,
        companyName, phoneE164, interest: serviceAr, need: serviceAr, notes: notes || null,
        teamSize: teamSize || null, businessRequestKind: service,
      };
      const select = { id: true, companyName: true, teamSize: true, fullName: true,
        email: true, phoneE164: true, notes: true } as const;
      const lead = service === 'TEAM_TRAINING' && userId
        ? await tx.leadSubmission.upsert({
            where: { businessAccountOwnerId: userId },
            update: { businessAccountOwnerId: userId },
            create: { ...data, businessAccountOwnerId: userId },
            select,
          })
        : await tx.leadSubmission.create({ data, select });
      // Compare against the winning row even when two browser tabs submit together.
      if (service === 'TEAM_TRAINING' && (lead.companyName !== companyName || lead.teamSize !== teamSize ||
          lead.fullName !== fullName || lead.email !== email || lead.phoneE164 !== phoneE164 || lead.notes !== notes)) {
        throw new BadRequestException('عندك طلب تدريب مسجّل بالفعل. راجع حالة الطلب وتواصل مع الإدارة لتعديله.');
      }
      const recipients = await tx.user.findMany({
        where: { status: 'ACTIVE', OR: [
          { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
          { id: { in: (await tx.userRoleAssignment.findMany({
            where: { role: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } } }, select: { userId: true },
          })).map((assignment) => assignment.userId) } },
        ] },
        select: { id: true },
      });
      if (recipients.length) {
        await tx.notification.createMany({
          data: recipients.map(({ id }) => ({
            userId: id, type: 'B2B_REQUEST_RECEIVED', dedupKey: 'b2b:' + lead.id,
            titleAr: 'طلب جديد من شركة', titleEn: 'New business request',
            bodyAr: companyName + ' — ' + serviceAr, bodyEn: companyName + ' — ' + serviceEn,
            actionUrl: service === 'CONSULTATION' ? '/admin/company-consultations' : '/admin/crm',
          })),
          skipDuplicates: true,
        });
      }
      return { id: lead.id };
    });
  }

  async submitLead(data: {
    type: 'INDIVIDUAL' | 'CORPORATE_B2B' | 'SPONSOR' | 'WAITLIST';
    fullName: string;
    companyName?: string | null;
    phoneNumber: string;
    countryCode?: string;
    roleLabel?: string | null;
    interest?: string | null;
    sector?: string | null;
    teamSize?: string | null;
    need?: string | null;
    timeline?: string | null;
    notes?: string | null;
  }) {
    const phoneE164 = normalizePhoneToE164(data.phoneNumber, data.countryCode ?? '+20');
    if (!phoneE164) {
      throw new NotFoundException('رقم الهاتف غير صالح');
    }

    let leadScore: number | null = null;
    if (data.type === 'CORPORATE_B2B') {
      const sizeScore = data.teamSize?.includes('200') || data.teamSize?.includes('٢٠٠') ? 4 : 2;
      const timeScore = data.timeline?.includes('شهر') ? 3 : 1;
      leadScore = sizeScore + timeScore;
    }

    return this.prisma.leadSubmission.create({
      data: {
        type: data.type,
        fullName: data.fullName,
        companyName: data.companyName ?? null,
        phoneE164,
        roleLabel: data.roleLabel ?? null,
        interest: data.interest ?? null,
        sector: data.sector ?? null,
        teamSize: data.teamSize ?? null,
        need: data.need ?? null,
        timeline: data.timeline ?? null,
        leadScore,
        notes: data.notes ?? null,
      },
    });
  }

  async submitPartnerApplication(data: {
    fullName: string;
    organizationName: string;
    phoneNumber?: string | null;
    countryCode?: string;
    email?: string | null;
    partnershipInterest: string;
    notes?: string | null;
    website?: string | null;
  }) {
    if (data.website && data.website.trim().length > 0) {
      throw new BadRequestException('تعذر إرسال الطلب يرجى المحاولة بشكل يدوي');
    }

    const cleanPhone = data.phoneNumber?.trim() || '';
    const cleanEmail = data.email?.trim() || '';
    const phoneE164 = cleanPhone
      ? normalizePhoneToE164(cleanPhone, data.countryCode ?? '+20')
      : null;

    if (cleanPhone && !phoneE164) {
      throw new BadRequestException('صيغة رقم الهاتف غير صالحة');
    }
    if (!phoneE164 && !cleanEmail) {
      throw new BadRequestException('يرجى إدخال رقم هاتف أو بريد إلكتروني للتواصل');
    }

    const interestLabel =
      PARTNERSHIP_INTEREST_LABELS[data.partnershipInterest] || data.partnershipInterest;

    const saved = await this.prisma.leadSubmission.create({
      data: {
        type: 'SPONSOR',
        fullName: data.fullName.trim(),
        companyName: data.organizationName.trim(),
        phoneE164: phoneE164 ?? 'EMAIL_ONLY',
        email: cleanEmail || null,
        interest: interestLabel,
        need: interestLabel,
        leadScore: 6,
        priority: 'HIGH',
        notes: data.notes?.trim() || null,
      },
      select: {
        id: true,
        type: true,
        fullName: true,
        companyName: true,
        interest: true,
        status: true,
        createdAt: true,
      },
    });

    return {
      ok: true,
      application: saved,
      messageAr: 'تم استلام طلب الشراكة بنجاح وسيتم مراجعته من إدارة أكاديمية بوصلة.',
    };
  }

  async getInstructorPublicProfile(id: string) {
    const instructor = await this.prisma.user.findUnique({
      where: {
        id, status: 'ACTIVE',
        OR: [{ role: 'INSTRUCTOR' }, { assignedUserRoles: { some: { role: { code: 'INSTRUCTOR' } } } }],
        NOT: { instructorProfile: { is: { OR: [{ showOnHomepage: false }, { approvalStatus: { not: 'APPROVED' } }] } } },
      },
      select: {
        id: true,
        fullName: true,
        headlineAr: true,
        headlineEn: true,
        bioAr: true,
        bioEn: true,
        avatarUrl: true,
        role: true,
        status: true,
        instructorProfile: {
          select: {
            specializations: true,
            yearsExperience: true,
          },
        },
        instructedCourses: {
          where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
          select: {
            id: true,
            slug: true,
            isFree: true,
            priceCents: true,
            currency: true,
            category: { select: { nameAr: true, nameEn: true } },
            publishedVersion: {
              select: {
                titleAr: true,
                titleEn: true,
                subtitleAr: true,
                subtitleEn: true,
                thumbnailUrl: true,
                coverFocalX: true,
                coverFocalY: true,
                coverFitMode: true,
                durationMinutes: true,
              },
            },
          },
          orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
        },
      },
    });
    if (!instructor || instructor.status !== 'ACTIVE') {
      throw new NotFoundException('بيانات المدرب غير متاحة');
    }
    return instructor;
  }
}
