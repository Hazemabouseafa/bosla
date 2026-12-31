import { DEFAULT_COURSE_SHARE } from '../finance/allocate-shares';
import { deleteUnusedCourse, removedCourse } from './course-deletion';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { UserRole } from '@bosla/db';
import {
  competencyRequestReviewSchema,
  createCourseSchema,
  createQuizSchema,
  isAdminRole,
  updateCourseVersionSchema,
  type SystemRoleCode,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../core/prisma.service';
import { MediaStorageService } from '../video/media-storage.service';
import { VideoCaptionsAndAnalyticsService } from '../video/video-captions-analytics.service';

@Injectable()
export class InstructorService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
    @Inject(VideoCaptionsAndAnalyticsService)
    private readonly captionsAnalytics: VideoCaptionsAndAnalyticsService,
  ) {}

  async publicIntro(id:string,publicIntroId?:string|null){
    const select={publicIntroId:true};
    if(publicIntroId===undefined)return this.prisma.user.findUniqueOrThrow({where:{id},select});
    return this.prisma.user.update({where:{id},data:{publicIntroId},select});
  }

  async teachingReport(instructorId:string){
    const now=new Date();
    const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-5,1));
    const [sessions,courses,entries]=await Promise.all([
      this.prisma.trainingSession.findMany({
        where:{endsAt:{gte:now},OR:[{instructorId},{instructorId:null,course:{instructorId}}]},
        orderBy:{startsAt:'asc'},select:{id:true,titleAr:true,startsAt:true,endsAt:true},
      }),
      this.prisma.course.findMany({
        where:{instructorId,status:'PUBLISHED'},
        select:{id:true,publishedVersion:{select:{titleAr:true,sections:{select:{lessons:{select:{stableKey:true}}}}}},
          lessonProgress:{select:{lessonStableKey:true,userId:true,user:{select:{fullName:true}},lastWatchedAt:true,isCompleted:true}}},
      }),
      this.prisma.instructorStatementEntry.findMany({where:{instructorId,createdAt:{gte:start},type:'DEBIT_INSTRUCTOR_SHARE'},
        select:{createdAt:true,netAmountCents:true,account:{select:{currency:true}}}}),
    ]);
    const months=Array.from({length:6},(_,i)=>({month:new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+i,1)).toISOString().slice(0,7),EGP:0,USD:0}));
    for(const e of entries){
      const m=months.find(row=>row.month===e.createdAt.toISOString().slice(0,7));
      if(m && (e.account.currency==='USD'||e.account.currency==='EGP'))m[e.account.currency]+=e.netAmountCents;
    }
    const inactive=courses.flatMap(course=>{
      const keys=new Set(course.publishedVersion?.sections.flatMap(s=>s.lessons.map(l=>l.stableKey)));
      const users=new Map<string,{name:string;last:Date;completed:number}>();
      for(const row of course.lessonProgress){
        if(!keys.has(row.lessonStableKey))continue;
        const u=users.get(row.userId)??{name:row.user.fullName,last:row.lastWatchedAt,completed:0};
        if(row.lastWatchedAt>u.last)u.last=row.lastWatchedAt;
        if(row.isCompleted)u.completed++;
        users.set(row.userId,u);
      }
      return Array.from(users.values()).filter(u=>u.completed<keys.size && +now - +u.last>=14*86400000)
        .map(u=>({name:u.name,last:u.last,course:course.publishedVersion?.titleAr}));
    });
    return {sessions,months,inactive};
  }

  async getDashboard(
    instructorId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const courseWhere = isAdmin
      ? {}
      : {
          OR: [
            { instructorId },
            { instructorAssignments: { some: { instructorId } } },
          ],
        };
    const [courses, videoAssets, recentFeedback, reviewsAgg, financialStatement, competencyRequests, reviews] =
      await Promise.all([
        this.prisma.course.findMany({
          where: { ...courseWhere, NOT: removedCourse },
          include: {
            instructor: { select: { id: true, fullName: true } },
            instructorAssignments: {
              include: {
                instructor: { select: { id: true, fullName: true } },
              },
            },
            draftVersion: {
              select: {
                id: true,
                versionNumber: true,
                status: true,
                titleAr: true,
                reviewNotes: true,
                updatedAt: true,
              },
            },
            publishedVersion: {
              select: {
                id: true,
                versionNumber: true,
                status: true,
                publishedAt: true,
              },
            },
            _count: {
              select: {
                lessonProgress: true,
                reviews: true,
                certificates: true,
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
        }),
        this.prisma.videoAsset.findMany({
          where: isAdmin ? {} : { instructorId },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
        this.prisma.editorialReviewLog.findMany({
          where: isAdmin ? {} : { course: { instructorId } },
          include: {
            course: { select: { id: true, slug: true } },
            actor: { select: { id: true, fullName: true, role: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        }),
        this.prisma.courseReview.aggregate({
          where: isAdmin
            ? { isPublished: true }
            : {
                isPublished: true,
                OR: [{ instructorId }, { course: { instructorId } }],
              },
          _avg: { rating: true, instructorRating: true },
          _count: { id: true },
        }),
        this.getFinancialStatement(instructorId),
        this.listCompetencyRequests(instructorId, userRole),
        this.prisma.courseReview.findMany({
          where: isAdmin
            ? { isPublished: true }
            : {
                isPublished: true,
                OR: [{ instructorId }, { course: { instructorId } }],
              },
          include: {
            user: { select: { id: true, fullName: true } },
            instructor: { select: { id: true, fullName: true } },
            course: {
              select: {
                id: true,
                slug: true,
                publishedVersion: { select: { titleAr: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
      ]);

    const distinctLearners = await this.prisma.lessonProgress.findMany({
      where: isAdmin ? {} : { course: courseWhere },
      distinct: ['userId'],
      select: { userId: true },
    });

    const statusCounts = courses.reduce<Record<string, number>>((acc, course) => {
      const effectiveStatus = course.draftVersion?.status ?? course.status;
      acc[effectiveStatus] = (acc[effectiveStatus] ?? 0) + 1;
      return acc;
    }, {});

    return {
      stats: {
        totalCourses: courses.length,
        publishedCourses: courses.filter((c) => c.status === 'PUBLISHED').length,
        totalVideos: videoAssets.length,
        readyVideos: videoAssets.filter((v) => v.status === 'READY').length,
        uniqueLearners: distinctLearners.length,
        averageRating: Number((reviewsAgg._avg.rating ?? 0).toFixed(2)),
        averageInstructorRating: Number((reviewsAgg._avg.instructorRating ?? reviewsAgg._avg.rating ?? 0).toFixed(2)),
        totalReviews: reviewsAgg._count.id,
        statusCounts,
      },
      courses,
      recentVideos: videoAssets.map((v) => ({
        ...v,
        sourceSizeBytes: Number(v.sourceSizeBytes),
        hlsTotalBytes: Number(v.hlsTotalBytes),
      })),
      recentFeedback,
      financialStatement,
      competencyRequests,
      reviews,
    };
  }

  async listCourses(
    instructorId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    return this.prisma.course.findMany({
      where: { NOT: removedCourse, ...(isAdminRole(userRole, userRoles) ? {} : { instructorId }) },
      include: {
        category: true,
        instructor: { select: { id: true, fullName: true } },
        draftVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: { lessons: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        publishedVersion: {
          select: {
            id: true,
            versionNumber: true,
            titleAr: true,
            titleEn: true,
            status: true,
            publishedAt: true,
          },
        },
        editorialLogs: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { actor: { select: { id: true, fullName: true, role: true } } },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  deleteCourse(
    instructorId: string,
    courseId: string,
    role: UserRole,
    roles?: readonly SystemRoleCode[],
    ip?: string,
  ) {
    if (isAdminRole(role, roles)) {
      throw new BadRequestException('استخدم لوحة الإدارة لتأكيد حذف الكورس');
    }
    return deleteUnusedCourse(this.prisma, courseId, {
      id: instructorId, role, isAdmin: false, ip,
    });
  }

  async getCourseDetail(
    instructorId: string,
    courseId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        category: true,
        draftVersion: {
          include: {
            introVideo: true,
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    videoAsset: true,
                    attachments: true,
                    quiz: {
                      include: {
                        questions: { orderBy: { sortOrder: 'asc' } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        publishedVersion: {
          select: {
            id: true,
            versionNumber: true,
            status: true,
            titleAr: true,
            titleEn: true,
            publishedAt: true,
          },
        },
        editorialLogs: {
          orderBy: { createdAt: 'desc' },
          include: { actor: { select: { id: true, fullName: true, role: true } } },
        },
      },
    });

    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) {
      throw new NotFoundException('الكورس غير موجود');
    }
    if (!isAdminRole(userRole, userRoles) && course.instructorId !== instructorId) {
      throw new ForbiddenException('غير مصرح لك بالوصول إلى محتوى مدرب آخر');
    }

    return this.serializeCourseBigInts(course);
  }

  async createCourse(
    instructorId: string,
    rawInput: unknown,
    ip?: string,
    actorRole: UserRole = 'INSTRUCTOR',
  ) {
    const parsed = createCourseSchema.parse(rawInput);

    const existingSlug = await this.prisma.course.findUnique({
      where: { slug: parsed.slug },
    });
    if (existingSlug) {
      throw new BadRequestException('الرابط المختصر مستخدم بالفعل لكورس آخر');
    }

    if (parsed.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: parsed.categoryId } });
      if (!cat) {
        throw new BadRequestException('التخصص المحدد غير موجود');
      }
    }

    if (parsed.introVideoId) {
      const video = await this.prisma.videoAsset.findUnique({ where: { id: parsed.introVideoId } });
      if (!video || (!isAdminRole(actorRole) && video.instructorId !== instructorId)) {
        throw new ForbiddenException('الفيديو التعريفي المحدد غير مملوك لك');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          slug: parsed.slug,
          instructorId,
          categoryId: parsed.categoryId ?? null,
          status: 'DRAFT',
          isFree: parsed.isFree,
          difficulty: parsed.difficulty,
        },
      });

      const version = await tx.courseVersion.create({
        data: {
          courseId: course.id,
          versionNumber: 1,
          status: 'DRAFT',
          titleAr: parsed.titleAr,
          titleEn: parsed.titleEn ?? null,
          subtitleAr: parsed.subtitleAr ?? null,
          subtitleEn: parsed.subtitleEn ?? null,
          descriptionAr: parsed.descriptionAr,
          descriptionEn: parsed.descriptionEn ?? null,
          thumbnailUrl: parsed.thumbnailUrl ?? null,
          posterUrl: parsed.posterUrl ?? null,
          introVideoId: parsed.introVideoId ?? null,
          coverFocalX: parsed.coverFocalX ?? 50,
          coverFocalY: parsed.coverFocalY ?? 50,
          coverFitMode: parsed.coverFitMode ?? 'COVER',
          learningObjectives: parsed.learningObjectives,
          learningObjectivesEn: parsed.learningObjectivesEn ?? [],
          requirements: parsed.requirements,
          requirementsEn: parsed.requirementsEn ?? [],
        },
      });

      return tx.course.update({
        where: { id: course.id },
        data: { draftVersionId: version.id },
        include: { draftVersion: true, category: true },
      });
    });

    await this.audit.log({
      actorId: instructorId,
      actorRole,
      action: 'COURSE_CREATED_DRAFT',
      entityType: 'Course',
      entityId: created.id,
      metadata: { slug: created.slug },
      ipAddress: ip,
    });

    return created;
  }

  async updateCourseDraft(
    instructorId: string,
    courseId: string,
    rawInput: unknown,
    ip?: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const parsed = updateCourseVersionSchema.parse(rawInput);
    const isAdmin = isAdminRole(userRole, userRoles);

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        draftVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  include: { attachments: true },
                },
              },
            },
          },
        },
      },
    });

    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) {
      throw new NotFoundException('الكورس غير موجود');
    }
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    // Ensure draftVersion exists and is safe to mutate (clone if draftVersion === publishedVersion)
    let workingVersion = course.draftVersion;
    if (!workingVersion || course.publishedVersionId === workingVersion.id) {
      workingVersion = await this.cloneNewDraftVersion(course.id, instructorId);
    }

    if (workingVersion.status === 'SUBMITTED_FOR_REVIEW') {
      throw new BadRequestException(
        'النسخة الحالية قيد المراجعة الإدارية. انتظر نتيجة المراجعة أو اسحب الطلب أولاً.',
      );
    }

    if (parsed.slug && parsed.slug !== course.slug) {
      if (course.publishedVersionId) {
        throw new BadRequestException('لا يمكن تغيير الرابط المختصر بعد النشر');
      }
      const slugTaken = await this.prisma.course.findUnique({ where: { slug: parsed.slug } });
      if (slugTaken) {
        throw new BadRequestException('الرابط المختصر مستخدم بالفعل');
      }
    }

    if (parsed.introVideoId && parsed.introVideoId !== workingVersion.introVideoId) {
      const video = await this.prisma.videoAsset.findUnique({
        where: { id: parsed.introVideoId },
      });
      if (!video || (!isAdmin && video.instructorId !== instructorId)) {
        throw new ForbiddenException('الفيديو التعريفي المحدد غير مملوك لك');
      }
    }

    if (parsed.sections) {
      const videoIds = parsed.sections
        .flatMap((s) => s.lessons)
        .map((l) => l.videoAssetId)
        .filter((id): id is string => Boolean(id));
      if (videoIds.length > 0) {
        const ownedVideos = await this.prisma.videoAsset.findMany({
          where: isAdmin ? { id: { in: videoIds } } : { id: { in: videoIds }, instructorId },
          select: { id: true },
        });
        const ownedSet = new Set(ownedVideos.map((v) => v.id));
        for (const vid of videoIds) {
          if (!ownedSet.has(vid)) {
            throw new ForbiddenException('أحد الفيديوهات المحددة غير مملوك لحسابك');
          }
        }
      }

      const quizIds = parsed.sections
        .flatMap((s) => s.lessons)
        .map((l) => l.quizId)
        .filter((id): id is string => Boolean(id));
      if (quizIds.length > 0) {
        const ownedQuizzes = await this.prisma.quiz.findMany({
          where: isAdmin
            ? { id: { in: quizIds } }
            : { id: { in: quizIds }, createdById: instructorId },
          select: { id: true },
        });
        const ownedQuizSet = new Set(ownedQuizzes.map((q) => q.id));
        for (const qid of quizIds) {
          if (!ownedQuizSet.has(qid)) {
            throw new ForbiddenException('أحد الاختبارات المحددة غير مملوك لحسابك');
          }
        }
      }
    }

    const existingLessonsByStableKey = new Map<
      string,
      {
        attachments: Array<{
          titleAr: string;
          storageKey: string;
          mimeType: string;
          sizeBytes: bigint;
        }>;
      }
    >();
    for (const sec of workingVersion.sections) {
      for (const les of sec.lessons) {
        existingLessonsByStableKey.set(les.stableKey, { attachments: les.attachments });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.course.update({
        where: { id: course.id },
        data: {
          ...(parsed.slug && !course.publishedVersionId ? { slug: parsed.slug } : {}),
          ...(parsed.categoryId !== undefined ? { categoryId: parsed.categoryId } : {}),
          ...(parsed.isFree !== undefined ? { isFree: parsed.isFree } : {}),
          ...(parsed.priceCents !== undefined ? { priceCents: parsed.priceCents } : {}),
          ...(parsed.compareAtPriceCents !== undefined
            ? { compareAtPriceCents: parsed.compareAtPriceCents }
            : {}),
          ...(parsed.includedInMembership !== undefined
            ? { includedInMembership: parsed.includedInMembership }
            : {}),
          ...(parsed.allowIndividualPurchase !== undefined
            ? { allowIndividualPurchase: parsed.allowIndividualPurchase }
            : {}),
          ...(parsed.requireQuizPassForCertificate !== undefined
            ? { requireQuizPassForCertificate: parsed.requireQuizPassForCertificate }
            : {}),
          ...(parsed.difficulty ? { difficulty: parsed.difficulty } : {}),
          ...(course.status !== 'PUBLISHED' ? { status: 'DRAFT' } : {}),
        },
      });

      let computedDurationMinutes = workingVersion!.durationMinutes;
      if (parsed.sections) {
        const totalSeconds = parsed.sections
          .flatMap((s) => s.lessons)
          .reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0);
        computedDurationMinutes = Math.max(1, Math.round(totalSeconds / 60));

        await tx.courseSection.deleteMany({
          where: { courseVersionId: workingVersion!.id },
        });

        for (const sec of parsed.sections) {
          const createdSection = await tx.courseSection.create({
            data: {
              courseVersionId: workingVersion!.id,
              titleAr: sec.titleAr,
              titleEn: sec.titleEn ?? null,
              descriptionAr: sec.descriptionAr ?? null,
              descriptionEn: sec.descriptionEn ?? null,
              sortOrder: sec.sortOrder,
            },
          });

          for (const les of sec.lessons) {
            const stableKey =
              les.stableKey ?? `lesson_${crypto.randomBytes(6).toString('hex')}`;
            const createdLesson = await tx.lesson.create({
              data: {
                sectionId: createdSection.id,
                stableKey,
                titleAr: les.titleAr,
                titleEn: les.titleEn ?? null,
                descriptionAr: les.descriptionAr ?? null,
                descriptionEn: les.descriptionEn ?? null,
                type: les.type,
                isFreePreview: les.isFreePreview,
                durationSeconds: les.durationSeconds,
                sortOrder: les.sortOrder,
                videoAssetId: les.videoAssetId ?? null,
                articleContentAr: les.articleContentAr ?? null,
                articleContentEn: les.articleContentEn ?? null,
                quizId: les.quizId ?? null,
              },
            });

            const preserved = existingLessonsByStableKey.get(stableKey);
            if (preserved?.attachments.length) {
              await tx.lessonAttachment.createMany({
                data: preserved.attachments.map((att) => ({
                  lessonId: createdLesson.id,
                  titleAr: att.titleAr,
                  storageKey: att.storageKey,
                  mimeType: att.mimeType,
                  sizeBytes: att.sizeBytes,
                })),
              });
            }
          }
        }
      }

      await tx.courseVersion.update({
        where: { id: workingVersion!.id },
        data: {
          status: 'DRAFT',
          ...(parsed.titleAr !== undefined ? { titleAr: parsed.titleAr } : {}),
          ...(parsed.titleEn !== undefined ? { titleEn: parsed.titleEn } : {}),
          ...(parsed.subtitleAr !== undefined ? { subtitleAr: parsed.subtitleAr } : {}),
          ...(parsed.subtitleEn !== undefined ? { subtitleEn: parsed.subtitleEn } : {}),
          ...(parsed.descriptionAr !== undefined
            ? { descriptionAr: parsed.descriptionAr }
            : {}),
          ...(parsed.descriptionEn !== undefined
            ? { descriptionEn: parsed.descriptionEn }
            : {}),
          ...(parsed.thumbnailUrl !== undefined
            ? { thumbnailUrl: parsed.thumbnailUrl }
            : {}),
          ...(parsed.posterUrl !== undefined
            ? { posterUrl: parsed.posterUrl }
            : {}),
          ...(parsed.coverFocalX !== undefined
            ? { coverFocalX: parsed.coverFocalX }
            : {}),
          ...(parsed.coverFocalY !== undefined
            ? { coverFocalY: parsed.coverFocalY }
            : {}),
          ...(parsed.coverFitMode !== undefined
            ? { coverFitMode: parsed.coverFitMode }
            : {}),
          ...(parsed.introVideoId !== undefined
            ? { introVideoId: parsed.introVideoId }
            : {}),
          ...(parsed.learningObjectives !== undefined
            ? { learningObjectives: parsed.learningObjectives }
            : {}),
          ...(parsed.learningObjectivesEn !== undefined
            ? { learningObjectivesEn: parsed.learningObjectivesEn }
            : {}),
          ...(parsed.requirements !== undefined
            ? { requirements: parsed.requirements }
            : {}),
          ...(parsed.requirementsEn !== undefined
            ? { requirementsEn: parsed.requirementsEn }
            : {}),
          durationMinutes: computedDurationMinutes,
        },
      });
    });

    await this.audit.log({
      actorId: instructorId,
      actorRole: userRole,
      action: 'COURSE_DRAFT_UPDATED',
      entityType: 'CourseVersion',
      entityId: workingVersion.id,
      metadata: { courseId: course.id },
      ipAddress: ip,
    });

    const detail = await this.getCourseDetail(instructorId, courseId, userRole, userRoles);
    return {
      ...detail,
      sections: detail.draftVersion?.sections ?? [],
    };
  }

  private async assertOwnedVideoAsset(
    videoAssetId: string,
    instructorId: string,
    isAdmin: boolean,
  ) {
    const video = await this.prisma.videoAsset.findUnique({
      where: { id: videoAssetId },
      select: { id: true, instructorId: true, durationSeconds: true },
    });
    if (!video || (!isAdmin && video.instructorId !== instructorId)) {
      throw new ForbiddenException('الفيديو المحدد غير مملوك لحسابك');
    }
    return video;
  }

  private async assertOwnedQuiz(
    quizId: string,
    instructorId: string,
    isAdmin: boolean,
  ) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      select: { id: true, createdById: true },
    });
    if (!quiz || (!isAdmin && quiz.createdById !== instructorId)) {
      throw new ForbiddenException('الاختبار المحدد غير مملوك لحسابك');
    }
  }

  private async ensureEditableDraftVersion(
    instructorId: string,
    courseId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { draftVersion: true },
    });
    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) {
      throw new NotFoundException('الكورس غير موجود');
    }
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }
    let workingVersion = course.draftVersion;
    if (!workingVersion || course.publishedVersionId === workingVersion.id) {
      workingVersion = await this.cloneNewDraftVersion(course.id, instructorId);
    }
    return { course, workingVersion, isAdmin };
  }

  async addDraftSection(
    instructorId: string,
    courseId: string,
    body: { titleAr: string; titleEn?: string | null; descriptionAr?: string; descriptionEn?: string | null; sortOrder?: number },
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    const count = await this.prisma.courseSection.count({
      where: { courseVersionId: workingVersion.id },
    });
    await this.prisma.courseSection.create({
      data: {
        courseVersionId: workingVersion.id,
        titleAr: (body?.titleAr || 'قسم جديد').trim(),
        titleEn: body?.titleEn?.trim() || null,
        descriptionAr: body?.descriptionAr?.trim() || null,
        descriptionEn: body?.descriptionEn?.trim() || null,
        sortOrder: body?.sortOrder ?? count,
      },
    });
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async deleteDraftSection(
    instructorId: string,
    courseId: string,
    sectionId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
    moveTo?: string,
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, instructorId: true, draftVersionId: true },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    const sectionMeta = await this.prisma.courseSection.findUnique({
      where: { id: sectionId },
      include: { courseVersion: { select: { id: true, courseId: true } } },
    });
    if (!sectionMeta) {
      throw new NotFoundException('القسم غير موجود');
    }
    if (sectionMeta.courseVersion.courseId !== courseId) {
      throw new ForbiddenException('لا يمكنك حذف قسم تابع لكورس آخر');
    }

    if (course.draftVersionId !== sectionMeta.courseVersion.id) {
      throw new BadRequestException('تغيّرت نسخة الكورس. حدّث الصفحة قبل الحذف.');
    }
    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    const matches = await this.prisma.courseSection.findMany({
      where: {
        courseVersionId: workingVersion.id,
        ...(workingVersion.id === course.draftVersionId
          ? { id: sectionId }
          : { sortOrder: sectionMeta.sortOrder, titleAr: sectionMeta.titleAr }),
      },
      take: 2,
    });
    if (matches.length !== 1) {
      throw new BadRequestException('تعذّر تحديد العنصر في المسودة. حدّث الصفحة قبل الحذف.');
    }
    const [editableSection] = matches;
    await this.prisma.$transaction(async (tx) => {
      const draft = await tx.course.findUniqueOrThrow({
        where: { id: courseId }, select: { draftVersionId: true, publishedVersionId: true },
      });
      if (draft.draftVersionId !== workingVersion.id || draft.publishedVersionId === workingVersion.id) {
        throw new BadRequestException('تغيّرت نسخة الكورس. حدّث الصفحة قبل الحذف.');
      }
      if (moveTo !== undefined) {
        if (!moveTo || typeof moveTo !== 'string' || moveTo === sectionId) throw new BadRequestException('اختر قسماً آخر');
        const target = await tx.courseSection.findFirst({
          where: { courseVersionId: sectionMeta.courseVersion.id, id: moveTo },
        });
        if (!target) throw new BadRequestException('القسم المستهدف غير موجود في هذا المنهج');
        const matches = await tx.courseSection.findMany({
          where: { courseVersionId: workingVersion.id, ...(workingVersion.id === sectionMeta.courseVersion.id
            ? { id: moveTo } : { titleAr: target.titleAr, sortOrder: target.sortOrder }) }, take: 2,
        });
        if (matches.length !== 1 || matches[0].id === editableSection.id) throw new BadRequestException('حدّث المنهج وأعد المحاولة');
        const targetId = matches[0].id;
        const last = await tx.lesson.aggregate({ where: { sectionId: targetId }, _max: { sortOrder: true } });
        const lessons = await tx.lesson.findMany({ where: { sectionId: editableSection.id },
          select: { id: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
        for (const [i, lesson] of lessons.entries()) {
          await tx.lesson.update({ where: { id: lesson.id },
            data: { sectionId: targetId, sortOrder: (last._max.sortOrder ?? -1) + i + 1 } });
        }
      }
      await tx.courseSection.delete({ where: { id: editableSection.id } });
      await tx.courseSection.updateMany({
        where: { courseVersionId: workingVersion.id, sortOrder: { gt: editableSection.sortOrder } },
        data: { sortOrder: { decrement: 1 } },
      });
    }, { isolationLevel: 'Serializable' });
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async addDraftLesson(
    instructorId: string,
    courseId: string,
    sectionId: string,
    body: any,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, instructorId: true },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    const selectedVideo = body?.videoAssetId
      ? await this.assertOwnedVideoAsset(String(body.videoAssetId), instructorId, isAdmin)
      : null;
    if (body?.quizId) {
      await this.assertOwnedQuiz(String(body.quizId), instructorId, isAdmin);
    }

    const sectionMeta = sectionId
      ? await this.prisma.courseSection.findUnique({
          where: { id: sectionId },
          include: { courseVersion: { select: { courseId: true } } },
        })
      : null;
    if (sectionId && sectionMeta && sectionMeta.courseVersion.courseId !== courseId) {
      throw new ForbiddenException('القسم المحدد لا ينتمي إلى هذا الكورس');
    }

    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    // Replaying a completed upload after refresh must not insert a second lesson.
    const job = body?.type === 'VIDEO' && body?.videoAssetId && typeof body.uploadJobId === 'string' &&
      /^vq_[a-z0-9_]{8,80}$/i.test(body.uploadJobId) ? body.uploadJobId : undefined;
    const stableKey = job
      ? 'lesson_upload_' + crypto.createHash('sha256').update(JSON.stringify([courseId, job])).digest('hex').slice(0, 24)
      : 'lesson_' + crypto.randomBytes(6).toString('hex');
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "CourseVersion" WHERE id = ${workingVersion.id} FOR UPDATE`;
      if (job && await tx.lesson.findFirst({
        where: { stableKey, section: { courseVersionId: workingVersion.id } }, select: { id: true },
      })) return;
      let sec = sectionId
        ? await tx.courseSection.findFirst({
            where: { id: sectionId, courseVersionId: workingVersion.id },
          })
        : null;
      if (!sec && sectionMeta) {
        sec = await tx.courseSection.findFirst({
          where: {
            courseVersionId: workingVersion.id,
            sortOrder: sectionMeta.sortOrder,
            titleAr: sectionMeta.titleAr,
          },
        });
      }
      if (!sec && sectionId && sectionId !== 'default' && sectionId !== 'auto') {
        throw new NotFoundException('القسم المحدد غير موجود في مسودة هذا الكورس');
      }
      if (!sec) {
        sec = await tx.courseSection.findFirst({
          where: { courseVersionId: workingVersion.id },
          orderBy: { sortOrder: 'asc' },
        });
      }
      if (!sec) {
        sec = await tx.courseSection.create({
          data: {
            courseVersionId: workingVersion.id,
            titleAr: 'القسم الأول: المحتوى الأساسي',
            sortOrder: 0,
          },
        });
      }
      const count = await tx.lesson.count({
        where: { sectionId: sec.id },
      });
      await tx.lesson.create({
        data: {
          sectionId: sec.id,
          stableKey,
          titleAr: (body?.titleAr || 'درس جديد').trim(),
          titleEn: body?.titleEn?.trim() || null,
          descriptionAr: body?.descriptionAr?.trim() || null,
          descriptionEn: body?.descriptionEn?.trim() || null,
          type: body?.type || 'VIDEO',
          durationSeconds: selectedVideo?.durationSeconds || Math.max(0, Number(body?.durationSeconds ?? 0)),
          isFreePreview: Boolean(body?.isFreePreview),
          sortOrder: body?.sortOrder ?? count,
          videoAssetId: body?.videoAssetId || null,
          articleContentAr: body?.articleContentAr || null,
          articleContentEn: body?.articleContentEn || null,
          quizId: body?.quizId || null,
        },
      });
    });
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async updateDraftLesson(
    instructorId: string,
    courseId: string,
    lessonId: string,
    body: any,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, instructorId: true },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    const targetLesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { section: { include: { courseVersion: { select: { id: true, courseId: true } } } } },
    });
    if (!targetLesson) {
      throw new NotFoundException('الدرس غير موجود');
    }
    if (targetLesson.section.courseVersion.courseId !== courseId) {
      throw new ForbiddenException('لا يمكنك تعديل درس تابع لكورس آخر');
    }

    const selectedVideo = body?.videoAssetId
      ? await this.assertOwnedVideoAsset(String(body.videoAssetId), instructorId, isAdmin)
      : null;
    if (body?.quizId) {
      await this.assertOwnedQuiz(String(body.quizId), instructorId, isAdmin);
    }

    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    if (workingVersion.status === 'SUBMITTED_FOR_REVIEW') {
      throw new BadRequestException('النسخة الحالية قيد المراجعة الإدارية.');
    }
    if (body?.titleAr !== undefined && (typeof body.titleAr !== 'string' ||
        body.titleAr.trim().length < 2 || body.titleAr.trim().length > 200)) {
      throw new BadRequestException('اسم الدرس يجب أن يكون بين حرفين و٢٠٠ حرف.');
    }
    const editableLesson =
      (await this.prisma.lesson.findFirst({
        where: { id: lessonId, section: { courseVersionId: workingVersion.id } },
      })) ??
      (await this.prisma.lesson.findFirst({
        where: {
          stableKey: targetLesson.stableKey,
          section: { courseVersionId: workingVersion.id },
        },
      }));
    if (!editableLesson) {
      throw new NotFoundException('الدرس غير موجود في نسخة المسودة الحالية');
    }

    await this.prisma.lesson.update({
      where: { id: editableLesson.id },
      data: {
        ...(body?.titleAr !== undefined ? { titleAr: body.titleAr.trim() } : {}),
        ...(body?.titleEn !== undefined ? { titleEn: body.titleEn?.trim() || null } : {}),
        ...(body?.descriptionAr !== undefined
          ? { descriptionAr: body.descriptionAr?.trim() || null }
          : {}),
        ...(body?.descriptionEn !== undefined
          ? { descriptionEn: body.descriptionEn?.trim() || null }
          : {}),
        ...(body?.type !== undefined ? { type: body.type } : {}),
        ...(selectedVideo?.durationSeconds || body?.durationSeconds !== undefined || body?.videoAssetId === null
          ? { durationSeconds: selectedVideo?.durationSeconds || Math.max(0, Number(body.durationSeconds ?? 0)) }
          : {}),
        ...(body?.isFreePreview !== undefined
          ? { isFreePreview: Boolean(body.isFreePreview) }
          : {}),
        ...(body?.videoAssetId !== undefined
          ? { videoAssetId: body.videoAssetId || null }
          : {}),
        ...(body?.articleContentAr !== undefined
          ? { articleContentAr: body.articleContentAr || null }
          : {}),
        ...(body?.articleContentEn !== undefined
          ? { articleContentEn: body.articleContentEn || null }
          : {}),
        ...(body?.quizId !== undefined ? { quizId: body.quizId || null } : {}),
      },
    });
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async deleteDraftLesson(
    instructorId: string,
    courseId: string,
    lessonId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, instructorId: true, draftVersionId: true },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    const targetLesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { section: { include: { courseVersion: { select: { id: true, courseId: true } } } } },
    });
    if (!targetLesson) {
      throw new NotFoundException('الدرس غير موجود');
    }
    if (targetLesson.section.courseVersion.courseId !== courseId) {
      throw new ForbiddenException('لا يمكنك حذف درس تابع لكورس آخر');
    }

    if (course.draftVersionId !== targetLesson.section.courseVersion.id) {
      throw new BadRequestException('تغيّرت نسخة الكورس. حدّث الصفحة قبل الحذف.');
    }
    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    const matches = await this.prisma.lesson.findMany({
      where: {
        section: { courseVersionId: workingVersion.id },
        ...(workingVersion.id === course.draftVersionId
          ? { id: lessonId }
          : { stableKey: targetLesson.stableKey }),
      },
      take: 2,
    });
    if (matches.length !== 1) {
      throw new BadRequestException('تعذّر تحديد العنصر في المسودة. حدّث الصفحة قبل الحذف.');
    }
    const [editableLesson] = matches;
    await this.prisma.$transaction(async (tx) => {
      const draft = await tx.course.findUniqueOrThrow({
        where: { id: courseId }, select: { draftVersionId: true, publishedVersionId: true },
      });
      if (draft.draftVersionId !== workingVersion.id || draft.publishedVersionId === workingVersion.id) {
        throw new BadRequestException('تغيّرت نسخة الكورس. حدّث الصفحة قبل الحذف.');
      }
      await tx.lesson.delete({ where: { id: editableLesson.id } });
      await tx.lesson.updateMany({
        where: { sectionId: editableLesson.sectionId, sortOrder: { gt: editableLesson.sortOrder } },
        data: { sortOrder: { decrement: 1 } },
      });
    }, { isolationLevel: 'Serializable' });
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async moveDraftLesson(
    actorId: string, courseId: string, lessonId: string, sectionId: string, beforeId?: string,
    role: UserRole = 'INSTRUCTOR', roles?: readonly SystemRoleCode[],
  ) {
    if (typeof sectionId !== 'string' || !sectionId || (beforeId !== undefined && typeof beforeId !== 'string')) {
      throw new BadRequestException('اختر القسم المستهدف');
    }
    const current = await this.prisma.course.findUnique({ where: { id: courseId },
      select: { instructorId: true, draftVersionId: true, publishedVersionId: true } });
    if (!current) throw new NotFoundException('الكورس غير موجود');
    if (!isAdminRole(role, roles) && current.instructorId !== actorId) throw new ForbiddenException();
    const versionId = current.draftVersionId ?? current.publishedVersionId;
    const stale = () => new BadRequestException('تغيّر المنهج أو القسم. حدّث الصفحة قبل نقل الدرس.');
    if (!versionId) throw stale();
    const sections = await this.prisma.courseSection.findMany({
      where: { courseVersionId: versionId },
      select: { id: true, sortOrder: true, lessons: { select: { id: true, stableKey: true } } },
    });
    const source = sections.find(sec => sec.lessons.some(l => l.id === lessonId));
    const destination = sections.find(sec => sec.id === sectionId);
    const key = source?.lessons.find(l => l.id === lessonId)?.stableKey;
    const before = destination?.lessons.find(l => l.id === beforeId);
    if (!source || !destination || !key || source.id === destination.id || (beforeId && !before)) throw stale();
    const { workingVersion } = await this.ensureEditableDraftVersion(actorId, courseId, role, roles);
    if (workingVersion.status === 'SUBMITTED_FOR_REVIEW') throw stale();
    await this.prisma.$transaction(async tx => {
      const draft = await tx.course.findFirst({ where: { id: courseId, draftVersionId: workingVersion.id,
        ...(isAdminRole(role, roles) ? {} : { instructorId: actorId }) } });
      if (!draft || draft.publishedVersionId === workingVersion.id) throw stale();
      const editable = await tx.courseSection.findMany({
        where: { courseVersionId: workingVersion.id },
        include: { lessons: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, stableKey: true } } },
      });
      const resolve = (sec: (typeof sections)[number]) => {
        const matches = editable.filter(s => workingVersion.id === versionId ? s.id === sec.id : s.sortOrder === sec.sortOrder);
        if (matches.length !== 1) throw stale();
        return matches[0];
      };
      const from = resolve(source);
      const to = resolve(destination);
      const lesson = from.lessons.find(l => l.stableKey === key);
      const index = before ? to.lessons.findIndex(l => l.stableKey === before.stableKey) : to.lessons.length;
      if (!lesson || index < 0) throw stale();
      from.lessons = from.lessons.filter(l => l.id !== lesson.id);
      to.lessons.splice(index, 0, lesson);
      for (const sec of [from, to]) {
        for (const [sortOrder, row] of sec.lessons.entries()) {
          await tx.lesson.update({ where: { id: row.id }, data: { sectionId: sec.id, sortOrder } });
        }
      }
    }, { isolationLevel: 'Serializable' });
    await this.audit.log({ actorId, actorRole: role, action: 'LESSON_MOVED', entityType: 'Lesson',
      entityId: lessonId, metadata: { courseId, sourceSectionId: source.id, sectionId, stableKey: key } });
    return this.getCourseDetail(actorId, courseId, role, roles);
  }

  async reorderDraftLessons(
    instructorId: string,
    courseId: string,
    sectionId: string,
    lessonIds: string[],
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, instructorId: true },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');
    if (!isAdmin && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل كورسات مدربين آخرين');
    }

    const sectionMeta = await this.prisma.courseSection.findUnique({
      where: { id: sectionId },
      include: { courseVersion: { select: { id: true, courseId: true } } },
    });
    if (!sectionMeta) throw new NotFoundException('القسم غير موجود');
    if (sectionMeta.courseVersion.courseId !== courseId) {
      throw new ForbiddenException('لا يمكنك إعادة ترتيب دروس قسم لا ينتمي لهذا الكورس');
    }

    const { workingVersion } = await this.ensureEditableDraftVersion(
      instructorId,
      courseId,
      userRole,
      userRoles,
    );
    const editableSection =
      (await this.prisma.courseSection.findFirst({
        where: { id: sectionId, courseVersionId: workingVersion.id },
        include: { lessons: { select: { id: true } } },
      })) ??
      (await this.prisma.courseSection.findFirst({
        where: {
          courseVersionId: workingVersion.id,
          sortOrder: sectionMeta.sortOrder,
          titleAr: sectionMeta.titleAr,
        },
        include: { lessons: { select: { id: true } } },
      }));
    if (!editableSection) {
      throw new NotFoundException('القسم غير موجود في نسخة المسودة الحالية');
    }

    const allowedLessonIds = new Set(editableSection.lessons.map((l) => l.id));
    if (!Array.isArray(lessonIds) || lessonIds.length !== allowedLessonIds.size || new Set(lessonIds).size !== lessonIds.length) {
      throw new BadRequestException('أعد تحميل القسم قبل إعادة ترتيب الدروس');
    }
    for (const id of lessonIds) {
      if (!allowedLessonIds.has(id)) {
        throw new ForbiddenException('تتضمن قائمة الترتيب درساً غير تابع لهذا القسم');
      }
    }

    await this.prisma.$transaction(
      lessonIds.map((id, idx) =>
        this.prisma.lesson.update({
          where: { id },
          data: { sortOrder: idx },
        }),
      ),
    );
    return this.getCourseDetail(instructorId, courseId, userRole, userRoles);
  }

  async bulkUpdateLessonPreview(params: {
    instructorId: string;
    courseId: string;
    mode: 'LOCK_ALL' | 'UNLOCK_FIRST_LESSON' | 'UNLOCK_ALL' | 'CUSTOM';
    freeLessonIds?: string[];
    userRole?: UserRole;
    userRoles?: readonly SystemRoleCode[];
    ip?: string;
  }) {
    const course = await this.prisma.course.findUnique({
      where: { id: params.courseId },
      include: {
        draftVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: { orderBy: { sortOrder: 'asc' } },
              },
            },
          },
        },
        publishedVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: { orderBy: { sortOrder: 'asc' } },
              },
            },
          },
        },
      },
    });
    if (
      !course ||
      (!isAdminRole(params.userRole, params.userRoles) &&
        course.instructorId !== params.instructorId)
    ) {
      throw new NotFoundException('الكورس غير موجود أو لا تملك صلاحية تعديله');
    }

    const targetVersion = course.draftVersion || course.publishedVersion;
    if (!targetVersion) {
      throw new BadRequestException('لا توجد نسخة دروس مرتبطة بهذا الكورس');
    }

    const orderedLessons = targetVersion.sections.flatMap((s) => s.lessons);
    const freeIdSet = new Set<string>(params.freeLessonIds ?? []);

    let freePreviewCount = 0;
    let lockedCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (let idx = 0; idx < orderedLessons.length; idx += 1) {
        const les = orderedLessons[idx]!;
        const shouldBeFree =
          params.mode === 'UNLOCK_ALL'
            ? true
            : params.mode === 'LOCK_ALL'
              ? false
              : params.mode === 'UNLOCK_FIRST_LESSON'
                ? idx === 0
                : freeIdSet.has(les.id) || freeIdSet.has(les.stableKey);

        if (shouldBeFree) {
          freePreviewCount += 1;
        } else {
          lockedCount += 1;
        }

        await tx.lesson.update({
          where: { id: les.id },
          data: { isFreePreview: shouldBeFree },
        });
      }
    });

    await this.audit.log({
      actorId: params.instructorId,
      actorRole: params.userRole || 'INSTRUCTOR',
      action: 'COURSE_LESSONS_BULK_PREVIEW_UPDATED',
      entityType: 'Course',
      entityId: course.id,
      metadata: {
        mode: params.mode,
        freePreviewCount,
        lockedCount,
      },
      ipAddress: params.ip,
    });

    const detail = await this.getCourseDetail(
      params.instructorId,
      course.id,
      params.userRole,
      params.userRoles,
    );

    return {
      ...detail,
      courseId: course.id,
      mode: params.mode,
      totalLessons: orderedLessons.length,
      freePreviewCount,
      lockedCount,
    };
  }

  async submitCourseForReview(
    instructorId: string,
    courseId: string,
    ip?: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        draftVersion: {
          include: {
            sections: {
              include: {
                lessons: true,
              },
            },
          },
        },
      },
    });

    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) {
      throw new NotFoundException('الكورس غير موجود');
    }
    if (!isAdminRole(userRole, userRoles) && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك تقديم كورس مدرب آخر للمراجعة');
    }
    if (!course.draftVersion) {
      throw new BadRequestException('لا توجد نسخة مسودة جاهزة للمراجعة');
    }
    if (course.draftVersion.status === 'SUBMITTED_FOR_REVIEW') {
      throw new BadRequestException('الكورس مقدم للمراجعة بالفعل');
    }

    const totalLessons = course.draftVersion.sections.reduce(
      (sum, s) => sum + s.lessons.length,
      0,
    );
    if (course.draftVersion.sections.length === 0 || totalLessons === 0) {
      throw new BadRequestException(
        'يجب إضافة قسم واحد ودرس واحد على الأقل قبل إرسال الكورس للمراجعة',
      );
    }

    const draftVersionId = course.draftVersion.id;
    await this.prisma.$transaction([
      this.prisma.courseVersion.update({
        where: { id: draftVersionId },
        data: { status: 'SUBMITTED_FOR_REVIEW', submittedAt: new Date() },
      }),
      ...(course.status !== 'PUBLISHED'
        ? [this.prisma.course.update({
            where: { id: course.id },
            data: { status: 'SUBMITTED_FOR_REVIEW' },
          })]
        : []),
      this.prisma.editorialReviewLog.create({
        data: {
          courseId: course.id,
          courseVersionId: draftVersionId,
          fromStatus: course.draftVersion.status,
          toStatus: 'SUBMITTED_FOR_REVIEW',
          actorId: instructorId,
          comment: 'تم إرسال الكورس من المدرب للمراجعة الإدارية والاعتماد.',
        },
      }),
    ]);

    await this.audit.log({
      actorId: instructorId,
      actorRole: userRole,
      action: 'COURSE_SUBMITTED_FOR_REVIEW',
      entityType: 'CourseVersion',
      entityId: course.draftVersion.id,
      metadata: { courseId: course.id },
      ipAddress: ip,
    });

    const detail = await this.getCourseDetail(instructorId, courseId, userRole, userRoles);
    return {
      ...detail,
      sections: detail.draftVersion?.sections ?? [],
    };
  }

  async withdrawCourseSubmission(
    instructorId: string,
    courseId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { draftVersion: true },
    });
    if (!course || (!isAdminRole(userRole, userRoles) && course.instructorId !== instructorId)) {
      throw new ForbiddenException('غير مصرح لك بهذا الإجراء');
    }
    if (!course.draftVersion || course.draftVersion.status !== 'SUBMITTED_FOR_REVIEW') {
      throw new BadRequestException('الكورس ليس في حالة انتظار المراجعة حالياً');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.courseVersion.update({
        where: { id: course.draftVersion!.id },
        data: { status: 'DRAFT' },
      });
      if (course.status !== 'PUBLISHED') {
        await tx.course.update({
          where: { id: course.id },
          data: { status: 'DRAFT' },
        });
      }
      await tx.editorialReviewLog.create({
        data: {
          courseId: course.id,
          courseVersionId: course.draftVersion!.id,
          fromStatus: 'SUBMITTED_FOR_REVIEW',
          toStatus: 'DRAFT',
          actorId: instructorId,
          comment: 'سحب المدرب طلب المراجعة لاستكمال التعديلات.',
        },
      });
    });

    const detail = await this.getCourseDetail(instructorId, courseId, userRole, userRoles);
    return {
      ...detail,
      sections: detail.draftVersion?.sections ?? [],
    };
  }

  async listQuizzes(
    instructorId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    return this.prisma.quiz.findMany({
      where: isAdminRole(userRole, userRoles) ? {} : { createdById: instructorId },
      include: {
        questions: { orderBy: { sortOrder: 'asc' } },
        _count: { select: { attempts: true, lessons: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createQuiz(
    instructorId: string,
    rawInput: unknown,
    ip?: string,
    actorRole: UserRole = 'INSTRUCTOR',
  ) {
    const parsed = createQuizSchema.parse(rawInput);

    for (const q of parsed.questions) {
      const optionIds = new Set(q.options.map((o) => o.id));
      if (!optionIds.has(q.correctOptionId)) {
        throw new BadRequestException(
          `الإجابة الصحيحة غير مطابقة لأحد الخيارات في السؤال: ${q.questionTextAr}`,
        );
      }
    }

    const quiz = await this.prisma.quiz.create({
      data: {
        titleAr: parsed.titleAr,
        descriptionAr: parsed.descriptionAr ?? null,
        passingScorePercent: parsed.passingScorePercent,
        maxAttempts: parsed.maxAttempts ?? null,
        timeLimitMinutes: parsed.timeLimitMinutes ?? null,
        answerDisclosurePolicy: parsed.answerDisclosurePolicy ?? 'AFTER_PASS_OR_MAX_ATTEMPTS',
        createdById: instructorId,
        questions: {
          create: parsed.questions.map((q) => ({
            questionTextAr: q.questionTextAr,
            options: q.options,
            correctOptionId: q.correctOptionId,
            explanationAr: q.explanationAr ?? null,
            points: q.points,
            sortOrder: q.sortOrder,
          })),
        },
      },
      include: {
        questions: { orderBy: { sortOrder: 'asc' } },
      },
    });

    await this.audit.log({
      actorId: instructorId,
      actorRole,
      action: 'QUIZ_CREATED',
      entityType: 'Quiz',
      entityId: quiz.id,
      ipAddress: ip,
    });

    return quiz;
  }

  async updateQuiz(
    instructorId: string,
    quizId: string,
    rawInput: unknown,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const existing = await this.prisma.quiz.findUnique({ where: { id: quizId } });
    if (!existing) {
      throw new NotFoundException('الاختبار غير موجود');
    }
    if (!isAdminRole(userRole, userRoles) && existing.createdById !== instructorId) {
      throw new ForbiddenException('لا يمكنك تعديل اختبار مدرب آخر');
    }

    const parsed = createQuizSchema.parse(rawInput);
    for (const q of parsed.questions) {
      const optionIds = new Set(q.options.map((o) => o.id));
      if (!optionIds.has(q.correctOptionId)) {
        throw new BadRequestException('الإجابة الصحيحة يجب أن تكون ضمن الخيارات');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.quizQuestion.deleteMany({ where: { quizId } });
      return tx.quiz.update({
        where: { id: quizId },
        data: {
          titleAr: parsed.titleAr,
          descriptionAr: parsed.descriptionAr ?? null,
          passingScorePercent: parsed.passingScorePercent,
          maxAttempts: parsed.maxAttempts ?? null,
          timeLimitMinutes: parsed.timeLimitMinutes ?? null,
          answerDisclosurePolicy: parsed.answerDisclosurePolicy ?? 'AFTER_PASS_OR_MAX_ATTEMPTS',
          questions: {
            create: parsed.questions.map((q) => ({
              questionTextAr: q.questionTextAr,
              options: q.options,
              correctOptionId: q.correctOptionId,
              explanationAr: q.explanationAr ?? null,
              points: q.points,
              sortOrder: q.sortOrder,
            })),
          },
        },
        include: { questions: { orderBy: { sortOrder: 'asc' } } },
      });
    });
  }

  async uploadLessonAttachment(params: {
    instructorId: string;
    userRole?: UserRole;
    userRoles?: readonly SystemRoleCode[];
    lessonId: string;
    titleAr: string;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: params.lessonId },
      include: {
        section: {
          include: {
            courseVersion: {
              include: { course: true },
            },
          },
        },
      },
    });
    if (!lesson) {
      throw new NotFoundException('الدرس غير موجود');
    }
    const course = lesson.section.courseVersion.course;
    if (
      !isAdminRole(params.userRole, params.userRoles) &&
      course.instructorId !== params.instructorId
    ) {
      throw new ForbiddenException('لا يمكنك رفع مرفقات على درس مدرب آخر');
    }
    if (lesson.section.courseVersion.id === course.publishedVersionId) {
      throw new BadRequestException(
        'قم بإنشاء/حفظ مسودة تعديل جديدة أولاً قبل تعديل مرفقات نسخة منشورة',
      );
    }

    const safeExt = path.extname(params.originalName).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
    const claimedMime = (params.mimeType || '').trim().toLowerCase();
    if (claimedMime === 'text/html' || claimedMime === 'application/xhtml+xml' || claimedMime === 'image/svg+xml') {
      throw new BadRequestException('صيغة الملف غير مسموحة لأسباب أمنية (HTML / SVG محظور)');
    }

    const ALLOWED_ATTACHMENT_MIMES: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.zip': 'application/zip',
      '.doc': 'application/msword',
      '.xls': 'application/vnd.ms-excel',
      '.ppt': 'application/vnd.ms-powerpoint',
      '.txt': 'text/plain; charset=utf-8',
      '.csv': 'text/csv; charset=utf-8',
    };

    const canonicalMime = ALLOWED_ATTACHMENT_MIMES[safeExt];
    if (!canonicalMime) {
      throw new BadRequestException(
        'نوع المرفق غير مدعوم (المسموح: PDF, الصور, Office, ZIP, TXT, CSV فقط)',
      );
    }

    const buf = params.buffer;
    const isPdf = safeExt === '.pdf' && buf.byteLength >= 4 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
    const isPng =
      safeExt === '.png' &&
      buf.byteLength >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    const isJpg =
      (safeExt === '.jpg' || safeExt === '.jpeg') &&
      buf.byteLength >= 3 &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff;
    const isWebp =
      safeExt === '.webp' &&
      buf.byteLength >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP';
    const isGif =
      safeExt === '.gif' &&
      buf.byteLength >= 6 &&
      (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        buf.subarray(0, 6).toString('ascii') === 'GIF89a');
    const isZipContainer =
      (safeExt === '.docx' || safeExt === '.xlsx' || safeExt === '.pptx' || safeExt === '.zip') &&
      buf.byteLength >= 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      (buf[2] === 0x03 || buf[2] === 0x05) &&
      (buf[3] === 0x04 || buf[3] === 0x06);
    const isOle2 =
      (safeExt === '.doc' || safeExt === '.xls' || safeExt === '.ppt') &&
      buf.byteLength >= 8 &&
      buf[0] === 0xd0 &&
      buf[1] === 0xcf &&
      buf[2] === 0x11 &&
      buf[3] === 0xe0;
    const isSafeText = (() => {
      if (safeExt !== '.txt' && safeExt !== '.csv') return false;
      if (buf.includes(0)) return false;
      const sample = buf.subarray(0, Math.min(buf.byteLength, 16384)).toString('utf8').toLowerCase();
      return !/(<!doctype\s+html|<html\b|<script\b|<svg\b|javascript:)/i.test(sample);
    })();

    const validMagic =
      isPdf || isPng || isJpg || isWebp || isGif || isZipContainer || isOle2 || isSafeText;
    if (!validMagic) {
      throw new BadRequestException('محتوى الملف لا يطابق الامتداد المعلن أو يحتوي على صيغة محظورة');
    }

    const storageKey = path.posix.join(
      course.id,
      `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`,
    );
    const absPath = this.storage.resolveSafeSubpath(this.storage.attachmentsDir, storageKey);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, params.buffer);

    const attachment = await this.prisma.lessonAttachment.create({
      data: {
        lessonId: lesson.id,
        titleAr: params.titleAr.trim() || params.originalName,
        storageKey,
        mimeType: canonicalMime,
        sizeBytes: BigInt(params.buffer.byteLength),
      },
    });

    return {
      ...attachment,
      sizeBytes: Number(attachment.sizeBytes),
    };
  }

  async updateAttachmentDownloadPolicy(
    actorId: string,
    attachmentId: string,
    rawBody: unknown,
    actorRole: UserRole = 'INSTRUCTOR',
    actorRoles?: readonly SystemRoleCode[],
  ) {
    const { videoDownloadPolicySchema } = await import('@bosla/shared');
    const parsed = videoDownloadPolicySchema.parse(rawBody);
    const attachment = await this.prisma.lessonAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        lesson: {
          include: {
            section: {
              include: {
                courseVersion: {
                  include: { course: true },
                },
              },
            },
          },
        },
      },
    });
    if (!attachment) {
      throw new NotFoundException('المرفق غير موجود');
    }
    const course = attachment.lesson.section.courseVersion.course;
    const isAdmin = isAdminRole(actorRole, actorRoles);
    if (!isAdmin && course.instructorId !== actorId) {
      const coAssigned = await this.prisma.programInstructorAssignment.findFirst({
        where: { courseId: course.id, instructorId: actorId },
        select: { id: true },
      });
      if (!coAssigned) {
        throw new ForbiddenException('غير مصرح لك بتعديل صلاحية تحميل هذا المرفق');
      }
    }
    const updated = await this.prisma.lessonAttachment.update({
      where: { id: attachment.id },
      data: { isDownloadable: parsed.isDownloadable },
    });
    return {
      ...updated,
      sizeBytes: Number(updated.sizeBytes),
    };
  }

  async deleteLessonAttachment(
    instructorId: string,
    attachmentId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const attachment = await this.prisma.lessonAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        lesson: {
          include: {
            section: {
              include: {
                courseVersion: {
                  include: { course: true },
                },
              },
            },
          },
        },
      },
    });
    if (!attachment) {
      throw new NotFoundException('المرفق غير موجود');
    }
    const course = attachment.lesson.section.courseVersion.course;
    if (!isAdminRole(userRole, userRoles) && course.instructorId !== instructorId) {
      throw new ForbiddenException('غير مصرح لك بحذف هذا المرفق');
    }

    const versionId = attachment.lesson.section.courseVersion.id;
    if (versionId !== course.draftVersionId || versionId === course.publishedVersionId) {
      throw new BadRequestException('احفظ مسودة جديدة قبل حذف مرفقات النسخة المنشورة');
    }
    await this.prisma.lessonAttachment.delete({ where: { id: attachmentId } });
    // Cloned versions share the same file.
    const shared = await this.prisma.lessonAttachment.count({ where: { storageKey: attachment.storageKey } });
    if (shared) return { deleted: true, id: attachmentId };
    try {
      const normalizedKey = attachment.storageKey.replace(/^attachments\//, '');
      const absPath = this.storage.resolveSafeSubpath(
        this.storage.attachmentsDir,
        normalizedKey,
      );
      await fs.unlink(absPath);
    } catch {
      // File may already be missing; DB record cleaned up cleanly.
    }

    return { deleted: true, id: attachmentId };
  }

  async listVideoAssets(
    instructorId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const assets = await this.prisma.videoAsset.findMany({
      where: isAdminRole(userRole, userRoles) ? {} : { instructorId },
      orderBy: { createdAt: 'desc' },
    });
    return assets.map((a) => ({
      ...a,
      sourceSizeBytes: Number(a.sourceSizeBytes),
      hlsTotalBytes: Number(a.hlsTotalBytes),
    }));
  }

  async getCourseAnalytics(
    instructorId: string,
    courseId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        publishedVersion: {
          include: {
            sections: {
              include: { lessons: true },
            },
          },
        },
        reviews: {
          where: { isPublished: true },
          include: { user: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!course || (course.status === 'ARCHIVED' && !course.draftVersionId && !course.publishedVersionId)) {
      throw new NotFoundException('الكورس غير موجود');
    }
    if (!isAdminRole(userRole, userRoles) && course.instructorId !== instructorId) {
      throw new ForbiddenException('لا يمكنك الاطلاع على تحليلات مدرب آخر');
    }

    const progressRows = await this.prisma.lessonProgress.findMany({
      where: { courseId },
    });

    const userMap = new Map<string, { completed: number; totalProgress: number; count: number }>();
    for (const row of progressRows) {
      const entry = userMap.get(row.userId) ?? { completed: 0, totalProgress: 0, count: 0 };
      entry.completed += row.isCompleted ? 1 : 0;
      entry.totalProgress += row.progressPercent;
      entry.count += 1;
      userMap.set(row.userId, entry);
    }

    const quizIds =
      course.publishedVersion?.sections
        .flatMap((s) => s.lessons)
        .map((l) => l.quizId)
        .filter((id): id is string => Boolean(id)) ?? [];

    const quizAttempts = quizIds.length
      ? await this.prisma.quizAttempt.findMany({
          where: { quizId: { in: quizIds } },
        })
      : [];

    const videoIds =
      course.publishedVersion?.sections
        .flatMap((s) => s.lessons)
        .map((l) => l.videoAssetId)
        .filter((id): id is string => Boolean(id)) ?? [];

    const playbackCount = videoIds.length
      ? await this.prisma.videoPlaybackLog.count({
          where: { videoAssetId: { in: videoIds } },
        })
      : 0;

    const [certsCount, videoAnalytics] = await Promise.all([
      this.prisma.certificate.count({
        where: { courseId, revokedAt: null },
      }),
      this.captionsAnalytics.getCourseVideoAnalyticsSummary(course.id),
    ]);

    return {
      courseId: course.id,
      slug: course.slug,
      uniqueLearners: userMap.size,
      completedLessonsTotal: progressRows.filter((p) => p.isCompleted).length,
      videoPlaybacks: playbackCount,
      ...videoAnalytics,
      certificatesIssued: certsCount,
      quizStats: {
        totalAttempts: quizAttempts.length,
        passedAttempts: quizAttempts.filter((a) => a.passed).length,
        avgScorePercent: quizAttempts.length
          ? Math.round(
              quizAttempts.reduce((s, a) => s + a.scorePercent, 0) / quizAttempts.length,
            )
          : 0,
      },
      reviews: course.reviews,
    };
  }

  async copyCourse(courseId: string, instructorId: string) {
    const version = await this.cloneNewDraftVersion(courseId, instructorId, true);
    return { id: version.courseId };
  }

  private async cloneNewDraftVersion(courseId: string, instructorId: string, separateCourse = false) {
    const course = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  include: { attachments: true },
                },
              },
            },
          },
        },
      },
    });

    if (separateCourse && course.instructorId !== instructorId) {
      throw new ForbiddenException('يمكنك نسخ كورساتك فقط');
    }
    const source = course.versions[0];
    if (separateCourse && (!source || course.status === 'ARCHIVED' ||
      (source.id !== course.draftVersionId && source.id !== course.publishedVersionId))) {
      throw new BadRequestException('لا توجد نسخة حالية قابلة للنسخ');
    }
    const nextVersionNumber = separateCourse ? 1 : (source?.versionNumber ?? 0) + 1;

    const created = await this.prisma.$transaction(async (tx) => {
      const targetId = separateCourse ? (await tx.course.create({
        data: {
          instructorId, categoryId: course.categoryId, difficulty: course.difficulty,
          slug: 'draft-' + crypto.randomBytes(12).toString('hex'), status: 'DRAFT',
          isFree: course.isFree, priceCents: course.priceCents, currency: course.currency,
          internationalPriceCents: course.internationalPriceCents, compareAtPriceCents: course.compareAtPriceCents,
          includedInMembership: course.includedInMembership, allowIndividualPurchase: course.allowIndividualPurchase,
          requireQuizPassForCertificate: course.requireQuizPassForCertificate,
          deliveryMode: course.deliveryMode, accessDurationDays: course.accessDurationDays,
        },
      })).id : courseId;
      const version = await tx.courseVersion.create({
        data: {
          courseId: targetId,
          versionNumber: nextVersionNumber,
          status: 'DRAFT',
          titleAr: separateCourse ? ('نسخة من ' + source!.titleAr).slice(0, 150) : source?.titleAr ?? 'مسودة جديدة',
          titleEn: source?.titleEn ?? null,
          subtitleAr: source?.subtitleAr ?? null,
          subtitleEn: source?.subtitleEn ?? null,
          descriptionAr: source?.descriptionAr ?? 'وصف الكورس',
          descriptionEn: source?.descriptionEn ?? null,
          thumbnailUrl: source?.thumbnailUrl ?? null,
          posterUrl: source?.posterUrl ?? null,
          coverFocalX: source?.coverFocalX ?? 50,
          coverFocalY: source?.coverFocalY ?? 50,
          coverFitMode: source?.coverFitMode ?? 'COVER',
          introVideoId: source?.introVideoId ?? null,
          durationMinutes: source?.durationMinutes ?? 0,
          learningObjectives: source?.learningObjectives ?? [],
          learningObjectivesEn: source?.learningObjectivesEn ?? [],
          requirements: source?.requirements ?? [],
          requirementsEn: source?.requirementsEn ?? [],
        },
      });

      if (source) {
        for (const sec of source.sections) {
          const newSec = await tx.courseSection.create({
            data: {
              courseVersionId: version.id,
              titleAr: sec.titleAr,
              titleEn: sec.titleEn,
              descriptionAr: sec.descriptionAr,
              descriptionEn: sec.descriptionEn,
              sortOrder: sec.sortOrder,
            },
          });
          for (const les of sec.lessons) {
            const newLes = await tx.lesson.create({
              data: {
                sectionId: newSec.id,
                stableKey: separateCourse ? 'lesson_' + crypto.randomBytes(12).toString('hex') : les.stableKey,
                titleAr: les.titleAr,
                titleEn: les.titleEn,
                descriptionAr: les.descriptionAr,
                descriptionEn: les.descriptionEn,
                type: les.type,
                isFreePreview: les.isFreePreview,
                durationSeconds: les.durationSeconds,
                sortOrder: les.sortOrder,
                videoAssetId: les.videoAssetId,
                articleContentAr: les.articleContentAr,
                articleContentEn: les.articleContentEn,
                quizId: les.quizId,
              },
            });
            if (les.attachments.length > 0) {
              await tx.lessonAttachment.createMany({
                data: les.attachments.map((att) => ({
                  lessonId: newLes.id,
                  titleAr: att.titleAr,
                  storageKey: att.storageKey,
                  mimeType: att.mimeType,
                  sizeBytes: att.sizeBytes,
                })),
              });
            }
          }
        }
      }

      await tx.course.update({
        where: { id: targetId },
        data: { draftVersionId: version.id },
      });

      return tx.courseVersion.findUniqueOrThrow({
        where: { id: version.id },
        include: {
          sections: {
            orderBy: { sortOrder: 'asc' },
            include: {
              lessons: {
                orderBy: { sortOrder: 'asc' },
                include: { attachments: true },
              },
            },
          },
        },
      });
    });

    await this.audit.log({
      actorId: instructorId,
      actorRole: 'INSTRUCTOR',
      action: separateCourse ? 'COURSE_COPIED' : 'COURSE_VERSION_CLONED',
      entityType: 'CourseVersion',
      entityId: created.id,
      metadata: { courseId: created.courseId, sourceCourseId: courseId, versionNumber: nextVersionNumber },
    });

    return created;
  }

  private serializeCourseBigInts<T extends { draftVersion?: any }>(course: T) {
    if (!course.draftVersion) return course;
    return {
      ...course,
      draftVersion: {
        ...course.draftVersion,
        introVideo: course.draftVersion.introVideo
          ? {
              ...course.draftVersion.introVideo,
              sourceSizeBytes: Number(course.draftVersion.introVideo.sourceSizeBytes),
              hlsTotalBytes: Number(course.draftVersion.introVideo.hlsTotalBytes),
            }
          : null,
        sections: (course.draftVersion.sections ?? []).map((s: any) => ({
          ...s,
          lessons: (s.lessons ?? []).map((l: any) => ({
            ...l,
            videoAsset: l.videoAsset
              ? {
                  ...l.videoAsset,
                  sourceSizeBytes: Number(l.videoAsset.sourceSizeBytes),
                  hlsTotalBytes: Number(l.videoAsset.hlsTotalBytes),
                }
              : null,
            attachments: (l.attachments ?? []).map((att: any) => ({
              ...att,
              sizeBytes: Number(att.sizeBytes),
            })),
          })),
        })),
      },
    };
  }

  /**
   * Rule 4: Every instructor has an independent financial account statement.
   */
  async getFinancialStatement(instructorId: string) {
    const existingAccount = await this.prisma.instructorFinancialAccount.findUnique({ where: { instructorId_currency: { instructorId, currency: 'EGP' } } });
    const account = existingAccount ?? await this.prisma.instructorFinancialAccount.upsert({
      where: { instructorId_currency: { instructorId, currency: 'EGP' } },
      update: { instructorId },
      create: {
        accountCode: `INS-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
        instructorId,
        currency: 'EGP',
      },
    });

    const [ownerCourses, programAssignments, payouts, entries, accounts] = await Promise.all([
      this.prisma.course.findMany({
        where: { instructorId, NOT: removedCourse, instructorAssignments: { none: {} } },
        select: { id: true, slug: true, priceCents: true, publishedVersion: { select: { titleAr: true } } },
      }),
      this.prisma.programInstructorAssignment.findMany({
        where: { instructorId },
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              priceCents: true,
              publishedVersion: { select: { titleAr: true } },
            },
          },
          learningPath: { select: { id: true, slug: true, titleAr: true, priceCents: true } },
          diploma: { select: { id: true, slug: true, titleAr: true, priceCents: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.financialPaymentRecord.findMany({
        where: { payeeInstructorId: instructorId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.instructorStatementEntry.findMany({
        where: { instructorId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { paymentRecord: true, account: { select: { currency: true } } },
      }),
      this.prisma.instructorFinancialAccount.findMany({ where: { instructorId }, orderBy: { currency: 'asc' } }),
    ]);

    return {
      accounts,
      account: {
        id: account.id,
        accountCode: account.accountCode,
        totalEarnedCents: account.totalEarnedCents,
        totalPaidOutCents: account.totalPaidOutCents,
        pendingBalanceCents: account.pendingBalanceCents,
        currency: account.currency,
      },
      entries,
      payouts,
      programAssignments: [
        ...programAssignments,
        ...ownerCourses.map(course => ({
          id: 'owner-' + course.id, course, instructorId, courseId: course.id,
          revenueSharePercent: DEFAULT_COURSE_SHARE, isDefault: true,
        })),
      ],
    };
  }

  async listCompetencyRequests(
    instructorId: string,
    userRole: UserRole = 'INSTRUCTOR',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const isAdmin = isAdminRole(userRole, userRoles);
    return this.prisma.competencyCertificateRequest.findMany({
      where: isAdmin
        ? {}
        : {
            OR: [
              { course: { instructorId } },
              { course: { instructorAssignments: { some: { instructorId } } } },
              { learningPath: { instructorAssignments: { some: { instructorId } } } },
              { diploma: { instructorAssignments: { some: { instructorId } } } },
            ],
          },
      include: {
        user: { select: { id: true, fullName: true, phoneE164: true, email: true } },
        course: {
          select: {
            id: true,
            slug: true,
            instructorId: true,
            publishedVersion: { select: { titleAr: true } },
          },
        },
        learningPath: { select: { id: true, slug: true, titleAr: true } },
        diploma: { select: { id: true, slug: true, titleAr: true } },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
        certificate: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async reviewCompetencyRequest(
    actorId: string,
    actorRole: UserRole,
    requestId: string,
    rawInput: unknown,
    actorRoles?: readonly SystemRoleCode[],
  ) {
    const parsed = competencyRequestReviewSchema.parse(rawInput);

    const req = await this.prisma.competencyCertificateRequest.findUnique({
      where: { id: requestId },
      include: {
        user: true,
        course: {
          include: {
            publishedVersion: { select: { titleAr: true } },
            instructorAssignments: { select: { instructorId: true } },
          },
        },
        learningPath: {
          include: { instructorAssignments: { select: { instructorId: true } } },
        },
        diploma: {
          include: { instructorAssignments: { select: { instructorId: true } } },
        },
      },
    });
    if (!req) {
      throw new NotFoundException('طلب شهادة الكفاءة غير موجود');
    }

    if (!isAdminRole(actorRole, actorRoles)) {
      const assignedIds = new Set<string>([
        ...(req.course ? [req.course.instructorId, ...req.course.instructorAssignments.map((a) => a.instructorId)] : []),
        ...(req.learningPath ? req.learningPath.instructorAssignments.map((a) => a.instructorId) : []),
        ...(req.diploma ? req.diploma.instructorAssignments.map((a) => a.instructorId) : []),
      ]);
      if (!assignedIds.has(actorId)) {
        throw new ForbiddenException('هذا الطلب مخصص لمدرب البرنامج المعين أو الإدارة فقط');
      }
    }

    if (parsed.decision === 'REJECT') {
      const rejected = await this.prisma.competencyCertificateRequest.update({
        where: { id: req.id },
        data: {
          status: 'REJECTED',
          reviewedById: actorId,
          reviewedByRole: actorRole,
          reviewedAt: new Date(),
          reviewNotesAr: parsed.reviewNotesAr ?? null,
        },
      });

      await this.prisma.notification
        .create({
          data: {
            userId: req.userId,
            type: 'COMPETENCY_CERTIFICATE_REVIEWED',
            titleAr: 'ملاحظات على طلب شهادة الكفاءة',
            bodyAr: parsed.reviewNotesAr || 'يرجى مراجعة ملاحظات المدرب وإعادة تقديم طلب شهادة الكفاءة.',
            actionUrl: '/student',
            dedupKey: `comp_rev_rej_${req.id}_${Date.now()}`,
          },
        })
        .catch(() => {});

      await this.audit.log({
        actorId,
        actorRole,
        action: 'COMPETENCY_CERTIFICATE_REJECTED',
        entityType: 'CompetencyCertificateRequest',
        entityId: req.id,
        metadata: { reviewNotesAr: parsed.reviewNotesAr },
      });

      return rejected;
    }

    // APPROVE -> Issue official Competency Certificate
    const programTitle =
      req.course?.publishedVersion?.titleAr ||
      req.learningPath?.titleAr ||
      req.diploma?.titleAr ||
      'البرنامج التدريبي';

    const code = `BOSLA-COMP-${new Date().getFullYear()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const cert = await tx.certificate.create({
        data: {
          userId: req.userId,
          certificateCode: code,
          kind: 'COMPETENCY',
          targetType: req.targetType,
          courseId: req.courseId,
          learningPathId: req.learningPathId,
          diplomaId: req.diplomaId,
          recipientNameAr: req.user.fullName,
          titleAr: `شهادة الكفاءة المهنية: ${programTitle}`,
          approvedById: actorId,
        },
      });

      return tx.competencyCertificateRequest.update({
        where: { id: req.id },
        data: {
          status: 'APPROVED',
          reviewedById: actorId,
          reviewedByRole: actorRole,
          reviewedAt: new Date(),
          reviewNotesAr: parsed.reviewNotesAr ?? 'تم اعتماد الكفاءة المهنية وإصدار الشهادة',
          certificateId: cert.id,
        },
        include: { certificate: true },
      });
    });

    await this.prisma.notification
      .create({
        data: {
          userId: req.userId,
          type: 'COMPETENCY_CERTIFICATE_REVIEWED',
          titleAr: 'تم اعتماد وإصدار شهادة الكفاءة المهنية!',
          titleEn: 'Professional Competency Certificate Approved!',
          bodyAr: `تهانينا! اعتمدت الإدارة والمدرب شهادة الكفاءة المهنية الخاصة بك في "${programTitle}".`,
          bodyEn: `Congratulations! Your instructor and BOSLA Academy approved your competency certificate in "${programTitle}".`,
          actionUrl: `/certificates/${code}`,
          dedupKey: `comp_rev_app_${req.id}`,
        },
      })
      .catch(() => {});

    await this.audit.log({
      actorId,
      actorRole,
      action: 'COMPETENCY_CERTIFICATE_APPROVED',
      entityType: 'CompetencyCertificateRequest',
      entityId: req.id,
      metadata: {
        certificateCode: code,
        userId: req.userId,
        targetType: req.targetType,
        courseId: req.courseId,
      },
    });

    return updated;
  }
}
