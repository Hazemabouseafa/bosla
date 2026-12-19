import { attendanceOptions, certificateNames, courseNames, englishText } from './attendance-fields';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import * as fsSync from 'node:fs';
import type { UserRole } from '@bosla/db';
import {
  competencyRequestCreateSchema,
  courseInstructorReviewSchema,
  courseIntroStateUpdateSchema,
  hasAnyRole,
  isAdminRole,
  submitDiplomaProjectSchema,
  type SystemRoleCode,
} from '@bosla/shared';
import { PrismaService } from '../../core/prisma.service';
import { AuditService } from '../../core/audit.service';
import { MembershipService } from '../membership/membership.service';
import { MediaStorageService } from '../video/media-storage.service';
import { attendancePrefix, tryIssuePathAndDiplomaCertificates } from './certificate.helper';

@Injectable()
export class LearningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MembershipService) private readonly membership: MembershipService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
  ) {}

  async studyLibrary(userId: string, userRole: UserRole, userRoles: SystemRoleCode[]) {
    const [notes, enrolled, sessions] = await Promise.all([
      this.prisma.lessonNote.findMany({where:{userId,removed:false},
        select:{courseId:true,lessonStableKey:true,id:true,at:true,text:true},orderBy:{at:'asc'}}),
      this.prisma.courseEnrollment.findMany({where:{userId},select:{courseId:true}}),
      this.prisma.videoPlaybackSession.findMany({
        where:{userId,lessonId:{not:null},activeWatchSeconds:{gt:0},startedAt:{gte:new Date(Date.now()-366*86400000)}},
        select:{startedAt:true,activeWatchSeconds:true},
      }),
    ]);
    const ids = Array.from(new Set([...notes,...enrolled].map(row=>row.courseId)));
    const allowed: string[]=[];
    for(let offset=0;offset<ids.length;offset+=5){
      const batch=await Promise.all(ids.slice(offset,offset+5).map(async courseId=>{
        const access=await this.membership.checkCourseAccessForUser({userId,userRole,userRoles,courseId,isLessonFreePreview:false});
        return access.allowed?courseId:null;
      }));
      for(const id of batch)if(id)allowed.push(id);
    }
    const courses=await this.prisma.course.findMany({
      where:{id:{in:allowed},status:'PUBLISHED'},
      select:{id:true,slug:true,publishedVersion:{select:{titleAr:true,titleEn:true,sections:{
        orderBy:{sortOrder:'asc'},select:{lessons:{orderBy:{sortOrder:'asc'},select:{
          id:true,titleAr:true,titleEn:true,stableKey:true,
          attachments:{where:{isDownloadable:true},select:{id:true,titleAr:true}},
        }}},
      }}}},
    });
    return {sessions,courses:courses.flatMap(c=>{
      const v=c.publishedVersion;
      if(!v)return [];
      const lessons=v.sections.flatMap(section=>section.lessons.map(lesson=>({
        ...lesson,notes:notes.filter(n=>n.courseId===c.id&&n.lessonStableKey===lesson.stableKey),
      }))).filter(l=>l.notes.length||l.attachments.length);
      return lessons.length?[{slug:c.slug,titleAr:v.titleAr,titleEn:v.titleEn,lessons}]:[];
    })};
  }

  async syncNotes(userId: string, userRole: UserRole, userRoles: SystemRoleCode[], lessonId: string,
    changes: Array<{ id: string; at: number; text: string; removed?: boolean }>) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { stableKey: true, section: { select: { courseVersion: {
        select: { id: true, course: { select: { id: true, publishedVersionId: true, instructorId: true } } },
      } } } },
    });
    if (!lesson) throw new NotFoundException('الدرس غير موجود');
    const { course, id } = lesson.section.courseVersion;
    if (id !== course.publishedVersionId && course.instructorId !== userId && !isAdminRole(userRole, userRoles)) {
      throw new ForbiddenException('الدرس غير متاح');
    }
    const access = await this.membership.checkCourseAccessForUser({
      userId, userRole, userRoles, courseId: course.id, isLessonFreePreview: false,
    });
    if (!access.allowed) throw new ForbiddenException('الدرس غير متاح');
    const scope = { userId, courseId: course.id, lessonStableKey: lesson.stableKey };
    return this.prisma.$transaction(async tx => {
      // Entries are immutable. A deletion wins over queued inserts from an offline device.
      for (const change of changes) {
        const identity = { ...scope, id: change.id };
        const removed = Boolean(change.removed);
        await tx.lessonNote.upsert({
          where: { userId_courseId_lessonStableKey_id: identity },
          create: { ...identity, at: change.at, text: removed ? '' : change.text, removed },
          update: removed ? { text: '', removed: true } : {},
        });
      }
      return tx.lessonNote.findMany({
        where: { ...scope, removed: false },
        select: { id: true, at: true, text: true },
        orderBy: [{ at: 'asc' }, { id: 'asc' }],
      });
    });
  }

  async getStudentDashboard(userId: string) {
    const [progressRows, membershipSummary, certificates, quizAttempts, paths, diplomas, enrollments, diplomaSubmissions] =
      await Promise.all([
        this.prisma.lessonProgress.findMany({
          where: { userId },
          orderBy: { lastWatchedAt: 'desc' },
          include: {
            course: {
              include: {
                publishedVersion: {
                  include: {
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
                            durationSeconds: true,
                            type: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        this.membership.getMyMembershipSummary(userId),
        this.prisma.certificate.findMany({
          where: { userId, revokedAt: null },
          include: {
            user: { select: certificateNames },
            template: true,
            course: {
              select: {
                slug: true,
                instructor: { select: { fullName: true } },
                publishedVersion: { select: { titleAr: true, titleEn: true } },
              },
            },
            learningPath: { select: { slug: true, titleAr: true, titleEn: true } },
            diploma: { select: { slug: true, titleAr: true, titleEn: true } },
          },
          orderBy: { issuedAt: 'desc' },
        }),
        this.prisma.quizAttempt.findMany({
          where: { userId },
          include: { quiz: { select: { id: true, titleAr: true, passingScorePercent: true } } },
          orderBy: { submittedAt: 'desc' },
          take: 20,
        }),
        this.prisma.learningPath.findMany({
          where: { status: 'PUBLISHED' },
          include: {
            courses: {
              orderBy: { sortOrder: 'asc' },
              include: {
                course: {
                  include: {
                    publishedVersion: {
                      include: {
                        sections: {
                          include: { lessons: { select: { stableKey: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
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
                      include: {
                        sections: {
                          include: { lessons: { select: { stableKey: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
            assessments: true,
          },
        }),
        this.prisma.courseEnrollment.findMany({
          where: { userId },
          orderBy: { startedAt: 'desc' },
          select: { courseId: true },
        }),
        this.prisma.diplomaProjectSubmission.findMany({
          where: { userId },
          include: {
            assessment: {
              select: {
                id: true,
                titleAr: true,
                passingScorePercent: true,
                diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true } },
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);

    // Group progress by courseId globally (reused across paths and diplomas!)
    const progressByCourse = new Map<
      string,
      {
        courseId: string;
        slug: string;
        titleAr: string;
        thumbnailUrl: string | null;
        coverFocalX: number;
        coverFocalY: number;
        coverFitMode: string;
        completedLessons: number;
        totalLessons: number;
        progressPercent: number;
        lastLessonStableKey: string;
        lastLessonTitleAr: string | null;
        lastWatchedAt: Date;
        watchedSeconds: number;
      }
    >();

    for (const row of progressRows) {
      const version = row.course.publishedVersion;
      if (!version) continue;
      const allLessons = version.sections.flatMap((s) => s.lessons);
      const totalLessons = allLessons.length;
      const existing = progressByCourse.get(row.courseId);
      if (!existing) {
        const courseRows = progressRows.filter((p) => p.courseId === row.courseId);
        const done = new Set(courseRows.filter(p => p.isCompleted).map(p => p.lessonStableKey));
        const completedCount = allLessons.filter(l => done.has(l.stableKey)).length;
        const matchedLesson = allLessons.find((l) => l.stableKey === row.lessonStableKey);
        progressByCourse.set(row.courseId, {
          courseId: row.courseId,
          slug: row.course.slug,
          titleAr: version.titleAr,
          thumbnailUrl: version.thumbnailUrl,
          coverFocalX: version.coverFocalX ?? 50,
          coverFocalY: version.coverFocalY ?? 50,
          coverFitMode: version.coverFitMode ?? 'COVER',
          completedLessons: completedCount,
          totalLessons,
          progressPercent: totalLessons > 0 ? Math.floor((completedCount / totalLessons) * 100) : 0,
          lastLessonStableKey: row.lessonStableKey,
          lastLessonTitleAr: matchedLesson?.titleAr ?? null,
          lastWatchedAt: row.lastWatchedAt,
          watchedSeconds: row.watchedSeconds,
        });
      }
    }

    const completedSetByCourse = new Map<string, Set<string>>();
    for (const row of progressRows) {
      if (row.isCompleted) {
        if (!completedSetByCourse.has(row.courseId)) {
          completedSetByCourse.set(row.courseId, new Set());
        }
        completedSetByCourse.get(row.courseId)!.add(row.lessonStableKey);
      }
    }

    const pathProgress = paths.map((p) => {
      const requiredCourses = p.courses.filter((c) => c.isRequired);
      const completedCourses = requiredCourses.filter((c) => {
        const lessons =
          c.course.publishedVersion?.sections.flatMap((s) => s.lessons.map((l) => l.stableKey)) ?? [];
        if (lessons.length === 0) return false;
        const done = completedSetByCourse.get(c.courseId);
        return lessons.every((k) => done?.has(k));
      });
      return {
        id: p.id,
        slug: p.slug,
        titleAr: p.titleAr,
        totalRequiredCourses: requiredCourses.length,
        completedRequiredCourses: completedCourses.length,
        progressPercent:
          requiredCourses.length > 0
            ? Math.round((completedCourses.length / requiredCourses.length) * 100)
            : 0,
      };
    });

    const diplomaProgress = diplomas.map((d) => {
      const requiredCourses = d.courses.filter((c) => c.isRequired);
      const completedCourses = requiredCourses.filter((c) => {
        const lessons =
          c.course.publishedVersion?.sections.flatMap((s) => s.lessons.map((l) => l.stableKey)) ?? [];
        if (lessons.length === 0) return false;
        const done = completedSetByCourse.get(c.courseId);
        return lessons.every((k) => done?.has(k));
      });
      return {
        id: d.id,
        slug: d.slug,
        titleAr: d.titleAr,
        totalRequiredCourses: requiredCourses.length,
        completedRequiredCourses: completedCourses.length,
        progressPercent:
          requiredCourses.length > 0
            ? Math.round((completedCourses.length / requiredCourses.length) * 100)
            : 0,
      };
    });

    // Also load enrolled or active-membership-entitled courses even before first progress tick
    // Include unpublished/archived courses when directly purchased or contracted so paid buyers keep dashboard access
    const persistentAccessCourseIds = Array.from(
      new Set([
        ...(membershipSummary?.directPurchasedCourseIds ?? []),
        ...(membershipSummary?.b2bEntitledCourseIds ?? []),
      ]),
    );
    const myCourseIdSet = new Set<string>([
      ...enrollments.map((e) => e.courseId),
      ...(membershipSummary?.entitledCourseIds ?? []),
    ]);
    const myCourseIds = Array.from(myCourseIdSet);
    const catalogEnrolledCourses = myCourseIds.length
      ? await this.prisma.course.findMany({
          where: {
            id: { in: myCourseIds },
            publishedVersionId: { not: null },
            OR: [
              { status: 'PUBLISHED' },
              ...(persistentAccessCourseIds.length > 0
                ? [{ id: { in: persistentAccessCourseIds } }]
                : []),
            ],
          },
          include: {
            category: { select: { nameAr: true, nameEn: true } },
            instructor: { select: { fullName: true } },
            publishedVersion: {
              include: {
                sections: {
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    lessons: {
                      orderBy: { sortOrder: 'asc' },
                      select: { stableKey: true, titleAr: true, titleEn: true },
                    },
                  },
                },
              },
            },
          },
          orderBy: { updatedAt: 'desc' },
        })
      : [];

    const enrolledCourses = catalogEnrolledCourses.map((c) => {
      const existingProgress = progressByCourse.get(c.id);
      const totalLessons =
        c.publishedVersion?.sections.reduce((acc, s) => acc + s.lessons.length, 0) ?? 0;
      const firstLesson = c.publishedVersion?.sections[0]?.lessons[0] ?? null;
      return {
        courseId: c.id,
        slug: c.slug,
        titleAr: c.publishedVersion?.titleAr || c.slug,
        titleEn: c.publishedVersion?.titleEn ?? null,
        thumbnailUrl: c.publishedVersion?.thumbnailUrl ?? null,
        coverFocalX: c.publishedVersion?.coverFocalX ?? 50,
        coverFocalY: c.publishedVersion?.coverFocalY ?? 50,
        coverFitMode: c.publishedVersion?.coverFitMode ?? 'COVER',
        categoryName: c.category?.nameAr ?? null,
        categoryNameEn: c.category?.nameEn ?? null,
        instructorName: c.instructor?.fullName ?? null,
        isFree: c.isFree,
        completedLessons: existingProgress?.completedLessons ?? 0,
        totalLessons,
        progressPercent: existingProgress?.progressPercent ?? 0,
        lastLessonStableKey: existingProgress?.lastLessonStableKey ?? firstLesson?.stableKey ?? null,
        lastLessonTitleAr: existingProgress?.lastLessonTitleAr ?? firstLesson?.titleAr ?? null,
      };
    });

    const scheduleNow = new Date();

    const [
      eventRegistrations,
      competencyRequests,
      trainingSessions,
      assignments,
      recommendations,
      wishlistCount,
      savedCartCount,
    ] = await Promise.all([
      this.prisma.offlineEventRegistration.findMany({
        where: { userId },
        include: {
          event: {
            select: {
              id: true,
              slug: true,
              titleAr: true,
              titleEn: true,
              thumbnailUrl: true,
              categoryLabelAr: true,
              categoryLabelEn: true,
              cityAr: true,
              cityEn: true,
              venueNameAr: true,
              venueNameEn: true,
              venueAddressAr: true,
              venueAddressEn: true,
              startsAt: true,
              endsAt: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.listMyCompetencyRequests(userId),
      (async () => {
        const [activeCohorts, freeCourses, paidAdminEnrollments] = await Promise.all([
          this.prisma.cohortEnrollment.findMany({
            where: { userId, status: 'ACTIVE' },
            select: { cohortId: true, cohort: { select: { courseId: true } } },
          }),
          this.prisma.course.findMany({
            where: { status: 'PUBLISHED', isFree: true },
            select: { id: true },
          }),
          this.prisma.courseEnrollment.findMany({
            where: {
              userId,
              source: { in: ['DIRECT_ORDER', 'B2B_ORG_ENROLLMENT', 'ADMIN_GRANTED', 'ADMIN_GRANT'] },
            },
            select: { courseId: true, source: true },
          }),
        ]);
        const scheduleCourseIds = Array.from(
          new Set([
            ...(membershipSummary?.entitledCourseIds ?? []),
            ...activeCohorts.map((c) => c.cohort.courseId),
            ...freeCourses.map((c) => c.id),
            ...paidAdminEnrollments
              .filter((e) => e.source !== 'B2B_ORG_ENROLLMENT')
              .map((e) => e.courseId),
          ]),
        );
        if (scheduleCourseIds.length === 0) return [];
        const rows = await this.prisma.trainingSession.findMany({
          where: {
            courseId: { in: scheduleCourseIds },
            endsAt: { gte: scheduleNow },
          },
          include: {
            course: { select: { slug: true, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
            instructor: { select: { fullName: true } },
          },
          orderBy: { startsAt: 'asc' },
          take: 15,
        });
        const activeCohortSet = new Set(activeCohorts.map((c) => c.cohortId));
        const entitledSet = new Set(membershipSummary?.entitledCourseIds ?? []);
        const freeSet = new Set(freeCourses.map((c) => c.id));
        return rows.map((s) => {
          const canJoinSession =
            (!s.cohortId || activeCohortSet.has(s.cohortId)) &&
            (entitledSet.has(s.courseId) || freeSet.has(s.courseId) || activeCohortSet.has(s.cohortId ?? ''));
          return {
            ...s,
            canJoinSession,
            manualMeetingUrl: canJoinSession ? s.manualMeetingUrl : null,
          };
        });
      })(),
      myCourseIds.length
        ? this.prisma.assignment.findMany({
            where: { courseId: { in: myCourseIds } },
            include: {
              course: { select: { slug: true, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
              submissions: {
                where: { userId },
                select: { id: true, status: true, score: true, createdAt: true },
                take: 1,
              },
            },
            orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
            take: 20,
          })
        : Promise.resolve([]),
      this.prisma.recommendationRequest.findMany({
        where: { studentId: userId },
        include: {
          instructor: { select: { id: true, fullName: true, headlineAr: true, headlineEn: true } },
          course: { select: { slug: true, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
          learningPath: { select: { slug: true, titleAr: true, titleEn: true } },
        },
        orderBy: { requestedAt: 'desc' },
        take: 25,
      }),
      this.prisma.wishlistItem.count({ where: { userId } }),
      this.prisma.cartItem.count({
        where: { userId, addedAt: { lte: new Date(scheduleNow.getTime() - 86400000) } },
      }),
    ]);

    const mappedCertificates = certificates.map(({user,...c}) => ({
      ...c,
      attendanceOptions: c.kind === 'ATTENDANCE_COMPLETION' && c.targetType === 'COURSE' ? attendanceOptions({...c,user}) : undefined,
      isPreviewOnly: !(c.targetType === 'COURSE' && c.kind === 'ATTENDANCE_COMPLETION') && !c.template?.templateImageUrl,
      instructorNameAr: c.course?.instructor?.fullName ?? null,
    }));

    return {
      savedCartCount,
      completedDates: progressRows.flatMap(row => row.isCompleted && row.completedAt ? [row.completedAt] : []),
      continueWatching: Array.from(progressByCourse.values()).slice(0, 6),
      enrolledCourses,
      membership: membershipSummary,
      certificates: mappedCertificates,
      attendanceCertificates: mappedCertificates.filter((c) => c.kind === 'ATTENDANCE_COMPLETION'),
      competencyRequests,
      recommendations: recommendations.map((r) => ({
        id: r.id,
        verificationCode: r.verificationCode,
        targetType: r.targetType,
        courseId: r.courseId,
        learningPathId: r.learningPathId,
        status: r.status,
        studentGoalAr: r.studentGoalAr,
        purposeAr: r.purposeAr,
        instructor: r.instructor,
        courseTitleAr: r.course?.publishedVersion?.titleAr || null,
        learningPathTitleAr: r.learningPath?.titleAr || null,
        letterTitleAr: r.status === 'APPROVED' ? r.letterTitleAr : null,
        letterBodyAr: r.status === 'APPROVED' ? r.letterBodyAr : null,
        rejectionReasonAr: r.status === 'REJECTED' ? r.rejectionReasonAr : null,
        revokeReasonAr: r.status === 'REVOKED' ? r.revokeReasonAr : null,
        requestedAt: r.requestedAt,
        approvedAt: r.approvedAt,
        revokedAt: r.revokedAt,
      })),
      lmsSchedule: {
        sessions: trainingSessions.map((s) => ({
          id: s.id,
          titleAr: s.titleAr,
          sessionType: s.sessionType,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          venueAr: s.venueAr,
          manualMeetingUrl: s.manualMeetingUrl,
          canJoinSession: s.canJoinSession,
          courseSlug: s.course.slug,
          courseTitleAr: s.course.publishedVersion?.titleAr || s.course.slug,
          instructorNameAr: s.instructor?.fullName ?? null,
        })),
        assignments: assignments.map((a) => ({
          id: a.id,
          titleAr: a.titleAr,
          dueAt: a.dueAt,
          maxScore: a.maxScore,
          passingScore: a.passingScore,
          isPracticalProject: a.isPracticalProject,
          courseSlug: a.course.slug,
          courseTitleAr: a.course.publishedVersion?.titleAr || a.course.slug,
          submission: a.submissions[0] ?? null,
        })),
      },
      wishlistCount,
      quizAttempts,
      pathProgress,
      diplomaProgress,
      diplomaSubmissions,
      eventRegistrations,
    };
  }

  async getCoursePlayerData(
    slug: string,
    userId?: string | null,
    userRole?: UserRole | null,
    userRoles?: readonly SystemRoleCode[],
  ) {
    const course = await this.prisma.course.findUnique({
      where: { slug },
      include: {
        category: true,
        instructor: { select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true } },
        instructorAssignments: {
          include: {
            instructor: { select: { id: true, fullName: true, headlineAr: true, headlineEn: true, avatarUrl: true } },
          },
          orderBy: { isPrimary: 'desc' },
        },
        publishedVersion: {
          include: {
            introVideo: {
              select: {
                id: true,
                status: true,
                durationSeconds: true,
                qualities: true,
                processingError: true,
                titleAr: true,
                captions: {
                  where: { isPublished: true, status: 'READY' },
                  select: { language: true, labelAr: true },
                },
              },
            },
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sortOrder: 'asc' },
                  include: {
                    videoAsset: {
                      select: {
                        id: true,
                        status: true,
                        durationSeconds: true,
                        qualities: true,
                      },
                    },
                    attachments: {
                      select: { id: true, titleAr: true, mimeType: true, sizeBytes: true },
                    },
                    quiz: {
                      include: {
                        questions: {
                          orderBy: { sortOrder: 'asc' },
                          select: {
                            id: true,
                            questionTextAr: true,
                            options: true,
                            points: true,
                            sortOrder: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        draftVersion: {
          select: {
            id: true,
            introVideo: {
              select: {
                id: true,
                status: true,
                durationSeconds: true,
                qualities: true,
                processingError: true,
                titleAr: true,
                captions: {
                  where: { isPublished: true, status: 'READY' },
                  select: { language: true, labelAr: true },
                },
              },
            },
          },
        },
      },
    });

    if (!course) throw new NotFoundException('الكورس غير موجود');

    const access = await this.membership.checkCourseAccessForUser({
      userId: userId ?? null,
      userRole: userRole ?? null,
      userRoles,
      courseId: course.id,
    });

    const [progress, enrollment, certificates, competencyRequests, myReview, introStateRow] = userId
      ? await Promise.all([
          this.prisma.lessonProgress.findMany({
            where: { userId, courseId: course.id },
          }),
          this.prisma.courseEnrollment.findUnique({
            where: { userId_courseId: { userId, courseId: course.id } },
            select: { id: true, startedAt: true },
          }),
          this.prisma.certificate.findMany({
            where: { userId, courseId: course.id, revokedAt: null },
            include: {user:{select:certificateNames},course:{select:courseNames}},
            orderBy: { issuedAt: 'desc' },
          }),
          this.prisma.competencyCertificateRequest.findMany({
            where: { userId, courseId: course.id },
            include: { certificate: true },
            orderBy: { createdAt: 'desc' },
          }),
          this.prisma.courseReview.findUnique({
            where: { courseId_userId: { courseId: course.id, userId } },
          }),
          this.prisma.courseIntroState.findUnique({
            where: { userId_courseId: { userId, courseId: course.id } },
          }),
        ])
      : [[], null, [], [], null, null];

    const hasStartedCourse = Boolean(enrollment) || progress.length > 0;

    const version = course.publishedVersion;
    const isCourseActivelyPublished = course.status === 'PUBLISHED' && Boolean(version);
    const isStaffOrOwner =
      isAdminRole(userRole ?? undefined, userRoles) ||
      (Boolean(userId) && course.instructorId === userId);
    if (!version && !isStaffOrOwner) {
      throw new ForbiddenException('هذا الكورس غير منشور حاليًا');
    }
    if (!isCourseActivelyPublished && !access.allowed && !isStaffOrOwner) {
      throw new ForbiddenException('هذا الكورس غير منشور حاليًا');
    }

    const activeIntroAsset =
      isCourseActivelyPublished && version?.introVideo
        ? version.introVideo
        : isStaffOrOwner
          ? course.draftVersion?.introVideo ?? version?.introVideo ?? null
          : null;
    const canExposeIntro = Boolean(activeIntroAsset) && (access.allowed || isStaffOrOwner);
    const introCaptionLangs = canExposeIntro && activeIntroAsset
      ? Array.from(new Set(activeIntroAsset.captions.map((c) => c.language.toLowerCase())))
      : [];
    const introVideo =
      canExposeIntro && activeIntroAsset
        ? {
            id: activeIntroAsset.id,
            status: activeIntroAsset.status,
            durationSeconds: activeIntroAsset.durationSeconds,
            qualities: activeIntroAsset.qualities,
            processingError: activeIntroAsset.processingError,
            posterUrl: (version ?? (course.draftVersion as any))?.posterUrl ?? null,
            language: 'ar' as const,
            captionLanguages: introCaptionLangs,
            singleLanguageOnly: introCaptionLangs.filter((l) => l !== 'ar').length === 0,
          }
        : null;

    // Filter full lesson payloads if user doesn't have course entitlement (free previews only when actively published)
    const sanitizedSections = (version?.sections ?? []).map((sec) => ({
      ...sec,
      lessons: sec.lessons.map((lesson) => {
        const hasLessonAccess =
          access.allowed || (isCourseActivelyPublished && lesson.isFreePreview);
        return {
          ...lesson,
          hasAccess: hasLessonAccess,
          articleContentAr: hasLessonAccess ? lesson.articleContentAr : null,
          quiz: hasLessonAccess ? lesson.quiz : null,
          attachments: hasLessonAccess
            ? lesson.attachments.map((att) => ({
                ...att,
                sizeBytes: Number(att.sizeBytes),
              }))
            : [],
        };
      }),
    }));

    return {
      course: {
        id: course.id,
        slug: course.slug,
        status: course.status,
        isFree: course.isFree,
        priceCents: course.priceCents,
        compareAtPriceCents: course.compareAtPriceCents,
        currency: course.currency,
        includedInMembership: course.includedInMembership,
        allowIndividualPurchase: course.allowIndividualPurchase,
        difficulty: course.difficulty,
        category: course.category,
        instructor: course.instructor,
        instructorAssignments: course.instructorAssignments,
        titleAr: version?.titleAr ?? '',
        descriptionAr: version?.descriptionAr ?? '',
        thumbnailUrl: version?.thumbnailUrl ?? null,
      },
      access,
      hasStartedCourse,
      preferredPlaybackRate: userId
        ? ((
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { preferredPlaybackRate: true },
            })
          )?.preferredPlaybackRate ?? 1)
        : 1,
      sections: sanitizedSections,
      progress,
      introVideo,
      introState: {
        seenOrSkipped: Boolean(introStateRow?.watchedAt || introStateRow?.skippedAt),
        watchedAt: introStateRow?.watchedAt ?? null,
        skippedAt: introStateRow?.skippedAt ?? null,
        lastPositionSeconds: introStateRow?.lastPositionSeconds ?? 0,
      },
      certificates: certificates.map(({user,course,...cert}) => ({
        ...cert, attendanceOptions: attendanceOptions({...cert,user,course}),
      })),
      competencyRequests,
      myReview,
    };
  }

  async updateCourseIntroState(params: {
    userId: string;
    userRole: UserRole;
    userRoles?: readonly SystemRoleCode[];
    courseId: string;
    body: unknown;
  }) {
    const parsed = courseIntroStateUpdateSchema.parse(params.body);
    const course = await this.prisma.course.findUnique({
      where: { id: params.courseId },
      include: {
        publishedVersion: { select: { id: true, introVideoId: true } },
        draftVersion: { select: { id: true, introVideoId: true } },
      },
    });
    if (!course) {
      throw new NotFoundException('الكورس غير موجود');
    }

    const isStaffOrOwner =
      isAdminRole(params.userRole, params.userRoles) || course.instructorId === params.userId;
    const isPublished = course.status === 'PUBLISHED' && Boolean(course.publishedVersionId);
    const hasIntro = Boolean(
      isPublished && course.publishedVersion?.introVideoId
        ? true
        : isStaffOrOwner && course.draftVersion?.introVideoId,
    );
    if (!isPublished && !isStaffOrOwner) {
      throw new ForbiddenException('هذا الكورس غير منشور حاليًا');
    }
    if (!hasIntro) {
      throw new NotFoundException('لا يوجد فيديو مقدمة مضاف لهذا الكورس');
    }

    const access = await this.membership.checkCourseAccessForUser({
      userId: params.userId,
      userRole: params.userRole,
      userRoles: params.userRoles,
      courseId: course.id,
      isLessonFreePreview: false,
    });
    if (!access.allowed && !isStaffOrOwner) {
      throw new ForbiddenException('لا تملك صلاحية حفظ حالة مقدمة هذا الكورس');
    }

    const now = new Date();
    const pos = Math.max(0, parsed.positionSeconds ?? 0);
    const updated = await this.prisma.courseIntroState.upsert({
      where: { userId_courseId: { userId: params.userId, courseId: course.id } },
      update: {
        ...(parsed.action === 'WATCHED' ? { watchedAt: now } : {}),
        ...(parsed.action === 'SKIPPED' ? { skippedAt: now } : {}),
        ...(parsed.positionSeconds !== undefined ? { lastPositionSeconds: pos } : {}),
      },
      create: {
        userId: params.userId,
        courseId: course.id,
        watchedAt: parsed.action === 'WATCHED' ? now : null,
        skippedAt: parsed.action === 'SKIPPED' ? now : null,
        lastPositionSeconds: pos,
      },
    });

    return {
      seenOrSkipped: Boolean(updated.watchedAt || updated.skippedAt),
      watchedAt: updated.watchedAt,
      skippedAt: updated.skippedAt,
      lastPositionSeconds: updated.lastPositionSeconds,
    };
  }

  async ensureCourseEnrollment(userId: string, courseId: string, source = 'PLAYER') {
    return this.prisma.courseEnrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: {},
      create: {
        userId,
        courseId,
        source,
      },
    });
  }

  async enrollInCourse(params: {
    userId: string;
    userRole: UserRole;
    userRoles?: readonly SystemRoleCode[];
    courseId: string;
    source?: string;
  }) {
    const access = await this.membership.checkCourseAccessForUser({
      userId: params.userId,
      userRole: params.userRole,
      userRoles: params.userRoles,
      courseId: params.courseId,
      isLessonFreePreview: false,
    });

    if (!access.allowed) {
      throw new ForbiddenException({
        code: access.reason,
        message: 'يلزم اشتراك نشط يشمل هذا الكورس قبل التسجيل فيه',
      });
    }

    const enrollment = await this.ensureCourseEnrollment(
      params.userId,
      params.courseId,
      params.source ?? 'EXPLICIT_ENROLL',
    );
    return { enrolled: true, enrollment };
  }

  async saveLessonProgress(params: {
    userId: string;
    userRole: UserRole;
    userRoles?: readonly SystemRoleCode[];
    lessonId: string;
    watchedSeconds: number;
    durationSeconds: number;
    isCompleted?: boolean;
    clientSequence?: number;
    clientEventAt?: string;
    resetPosition?: boolean;
  }) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: params.lessonId },
      include: {
        videoAsset: { select: { durationSeconds: true } },
        section: { include: { courseVersion: { include: { course: true } } } },
      },
    });
    if (!lesson) throw new NotFoundException('الدرس غير موجود');

    const course = lesson.section.courseVersion.course;
    const isStaffOrOwner =
      isAdminRole(params.userRole, params.userRoles) || course.instructorId === params.userId;
    const isPublishedLesson =
      Boolean(course.publishedVersionId) &&
      course.publishedVersionId === lesson.section.courseVersion.id;
    if (!isPublishedLesson && !isStaffOrOwner) {
      throw new ForbiddenException('هذا الدرس مسودة غير منشورة ولا يمكن الوصول إليه');
    }

    const access = await this.membership.checkCourseAccessForUser({
      userId: params.userId,
      userRole: params.userRole,
      userRoles: params.userRoles,
      courseId: course.id,
      isLessonFreePreview:
        course.status === 'PUBLISHED' && isPublishedLesson ? lesson.isFreePreview : false,
    });

    if (!access.allowed) {
      throw new ForbiddenException('لا تملك صلاحية الوصول إلى هذا الدرس');
    }

    const duration = Math.max(
      lesson.durationSeconds || 0,
      lesson.videoAsset?.durationSeconds || 0,
      params.durationSeconds || 0,
      1,
    );
    const existing = await this.prisma.lessonProgress.findUnique({
      where: {
        userId_courseId_lessonStableKey: {
          userId: params.userId,
          courseId: course.id,
          lessonStableKey: lesson.stableKey,
        },
      },
    });

    // AUD-SEC-07: Prevent forged VIDEO completion without playback initialization or with absurd watch jumps
    let effectiveWatchedSeconds = params.watchedSeconds;
    let effectiveRequestedCompleted = params.isCompleted;
    if (lesson.type === 'VIDEO' && !params.resetPosition) {
      const hasAbsurdJump =
        Number.isFinite(params.watchedSeconds) &&
        params.watchedSeconds > Math.round(duration * 1.25) + 30;
      let hasVerifiedPlayback = true;
      if (lesson.videoAssetId) {
        const pbCount = await this.prisma.videoPlaybackSession.count({
          where: {
            userId: params.userId,
            OR: [
              { lessonId: lesson.id },
              { videoAssetId: lesson.videoAssetId },
            ],
          },
        });
        hasVerifiedPlayback = pbCount > 0;
      }
      if (!hasVerifiedPlayback || hasAbsurdJump) {
        effectiveWatchedSeconds = existing?.watchedSeconds ?? 0;
        effectiveRequestedCompleted = false;
      }
    }

    const quizPassed =
      lesson.type === 'QUIZ' && lesson.quizId
        ? Boolean(
            await this.prisma.quizAttempt.findFirst({
              where: {
                userId: params.userId,
                quizId: lesson.quizId,
                passed: true,
              },
              select: { id: true },
            }),
          )
        : false;

    const { resolveMonotonicLessonProgress } = await import('@bosla/shared');
    const resolved = resolveMonotonicLessonProgress(
      existing
        ? {
            watchedSeconds: existing.watchedSeconds,
            durationSeconds: existing.durationSeconds,
            progressPercent: existing.progressPercent,
            isCompleted: existing.isCompleted,
            completedAt: existing.completedAt,
            lastClientSequence: existing.lastClientSequence,
            lastClientEventAt: existing.lastClientEventAt,
          }
        : null,
      {
        watchedSeconds: effectiveWatchedSeconds,
        durationSeconds: duration,
        isCompleted: effectiveRequestedCompleted,
        clientSequence: params.clientSequence,
        clientEventAt: params.clientEventAt,
        resetPosition: params.resetPosition,
        lessonType: lesson.type as 'VIDEO' | 'ARTICLE' | 'QUIZ',
        quizPassed,
      },
    );

    if (existing && resolved.ignoredOutOfOrder) {
      return { progress: existing, issuedCertificate: null, ignoredOutOfOrder: true };
    }

    const parsedEventAt = params.clientEventAt ? new Date(params.clientEventAt) : null;
    const validEventAt =
      resolved.lastClientEventAt ??
      (parsedEventAt && !Number.isNaN(parsedEventAt.getTime()) ? parsedEventAt : new Date());

    const record = await this.prisma.lessonProgress.upsert({
      where: {
        userId_courseId_lessonStableKey: {
          userId: params.userId,
          courseId: course.id,
          lessonStableKey: lesson.stableKey,
        },
      },
      update: {
        watchedSeconds: resolved.watchedSeconds,
        durationSeconds: resolved.durationSeconds,
        progressPercent: resolved.progressPercent,
        isCompleted: resolved.isCompleted ? true : undefined,
        completedAt: resolved.completedAt ?? undefined,
        lastWatchedAt: new Date(),
        lastClientSequence: resolved.lastClientSequence,
        lastClientEventAt: validEventAt,
      },
      create: {
        userId: params.userId,
        courseId: course.id,
        lessonStableKey: lesson.stableKey,
        watchedSeconds: resolved.watchedSeconds,
        durationSeconds: resolved.durationSeconds,
        progressPercent: resolved.progressPercent,
        isCompleted: resolved.isCompleted,
        completedAt: resolved.completedAt,
        lastWatchedAt: new Date(),
        lastClientSequence: resolved.lastClientSequence,
        lastClientEventAt: validEventAt,
      },
    });

    // Separate free preview from full course enrollment so unpaid previewers never appear enrolled or receive Zoom links
    if (access.reason !== 'FREE_PREVIEW') {
      await this.ensureCourseEnrollment(params.userId, course.id, 'LESSON_PROGRESS');
    }

    // Auto-check course, path & diploma certificate eligibility upon completion
    let issuedCertificate = null;
    if (resolved.isCompleted) {
      issuedCertificate = await this.tryIssueCourseCertificate(params.userId, course.id);
      await tryIssuePathAndDiplomaCertificates({
        prisma: this.prisma,
        audit: this.audit,
        userId: params.userId,
      });
    }

    return { progress: record, issuedCertificate };
  }

  async submitQuizAttempt(params: {
    userId: string;
    userRole: UserRole;
    userRoles?: readonly SystemRoleCode[];
    quizId: string;
    answers: Record<string, string>;
    idempotencyKey?: string | null;
  }) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: params.quizId },
      include: {
        questions: { orderBy: { sortOrder: 'asc' } },
        lessons: {
          include: {
            section: { include: { courseVersion: { include: { course: true } } } },
          },
        },
      },
    });
    if (!quiz) throw new NotFoundException('الاختبار غير موجود');

    // Enforce entitlement on published lesson's course (reject draft-only quizzes for students)
    const publishedLessons = quiz.lessons.filter(
      (l) => l.section.courseVersion.course.publishedVersionId === l.section.courseVersion.id,
    );
    const linkedLesson = publishedLessons[0] ?? quiz.lessons[0];
    if (linkedLesson) {
      const course = linkedLesson.section.courseVersion.course;
      const isStaffOrOwner =
        isAdminRole(params.userRole, params.userRoles) || course.instructorId === params.userId;
      const isPublishedQuizLesson = publishedLessons.length > 0;
      if (!isPublishedQuizLesson && !isStaffOrOwner) {
        throw new ForbiddenException('هذا الاختبار تابع لمسودة غير منشورة ولا يمكن أداؤه حالياً');
      }
      const access = await this.membership.checkCourseAccessForUser({
        userId: params.userId,
        userRole: params.userRole,
        userRoles: params.userRoles,
        courseId: course.id,
        isLessonFreePreview:
          course.status === 'PUBLISHED' && isPublishedQuizLesson
            ? linkedLesson.isFreePreview
            : false,
      });
      if (!access.allowed) {
        throw new ForbiddenException('لا تملك صلاحية أداء هذا الاختبار');
      }
    }

    let totalPoints = 0;
    let earnedPoints = 0;
    const rawQuestionEval = quiz.questions.map((q) => {
      totalPoints += q.points;
      const chosen = params.answers[q.id];
      const isCorrect = chosen === q.correctOptionId;
      if (isCorrect) earnedPoints += q.points;
      return {
        questionId: q.id,
        chosenOptionId: chosen ?? null,
        correctOptionId: q.correctOptionId,
        isCorrect,
        explanationAr: q.explanationAr,
      };
    });

    const scorePercent = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
    const passed = scorePercent >= quiz.passingScorePercent;
    const normalizedIdem = params.idempotencyKey?.trim() || null;

    const txResult = await this.prisma.$transaction(async (tx) => {
      const lockKey = `${params.userId}:${quiz.id}:quiz_attempt`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      if (normalizedIdem) {
        const existingIdem = await tx.quizAttempt.findUnique({
          where: {
            quizId_userId_idempotencyKey: {
              quizId: quiz.id,
              userId: params.userId,
              idempotencyKey: normalizedIdem,
            },
          },
        });
        if (existingIdem) {
          const totalAfter = await tx.quizAttempt.count({
            where: { quizId: quiz.id, userId: params.userId },
          });
          return { attempt: existingIdem, totalAfter, reused: true };
        }
      }

      const currentCount = await tx.quizAttempt.count({
        where: { quizId: quiz.id, userId: params.userId },
      });
      if (quiz.maxAttempts && currentCount >= quiz.maxAttempts) {
        throw new BadRequestException('تم الوصول إلى الحد الأقصى لمحاولات هذا الاختبار');
      }

      const created = await tx.quizAttempt.create({
        data: {
          quizId: quiz.id,
          userId: params.userId,
          answers: params.answers,
          scorePercent,
          passed,
          submittedAt: new Date(),
          idempotencyKey: normalizedIdem,
        },
      });
      return { attempt: created, totalAfter: currentCount + 1, reused: false };
    });

    const { shouldDiscloseQuizAnswers } = await import('@bosla/shared');
    const effectivePassed = txResult.attempt.passed;
    const answersDisclosed = shouldDiscloseQuizAnswers({
      policy: (quiz.answerDisclosurePolicy as any) || 'AFTER_PASS_OR_MAX_ATTEMPTS',
      passed: effectivePassed,
      attemptCountAfterSubmit: txResult.totalAfter,
      maxAttempts: quiz.maxAttempts,
    });

    const questionFeedback = rawQuestionEval.map((f) => ({
      questionId: f.questionId,
      chosenOptionId: f.chosenOptionId,
      isCorrect: f.isCorrect,
      correctOptionId: answersDisclosed ? f.correctOptionId : null,
      explanationAr: answersDisclosed ? f.explanationAr : null,
    }));

    let issuedCertificate: any = null;
    if (effectivePassed && linkedLesson) {
      const progressRes = await this.saveLessonProgress({
        userId: params.userId,
        userRole: params.userRole,
        lessonId: linkedLesson.id,
        watchedSeconds: linkedLesson.durationSeconds || 60,
        durationSeconds: linkedLesson.durationSeconds || 60,
        isCompleted: true,
      });
      issuedCertificate = progressRes.issuedCertificate ?? null;
    }

    return {
      attempt: txResult.attempt,
      scorePercent: txResult.attempt.scorePercent,
      passed: effectivePassed,
      passingScorePercent: quiz.passingScorePercent,
      attemptsUsed: txResult.totalAfter,
      maxAttempts: quiz.maxAttempts,
      answersDisclosed,
      feedback: questionFeedback,
      issuedCertificate,
    };
  }

  async tryIssueCourseCertificate(userId: string, courseId: string) {
    const existing = await this.prisma.certificate.findFirst({
      where: {
        userId,
        targetType: 'COURSE',
        courseId,
        kind: 'ATTENDANCE_COMPLETION',
      },
      orderBy: [{ revokedAt: { sort: 'asc', nulls: 'first' } }, { issuedAt: 'desc' }],
    });
    // Replaying lessons must not undo an administrative revocation.
    if (existing) return existing.revokedAt ? null : existing;

    const [course, user, progress] = await Promise.all([
      this.prisma.course.findUnique({
        where: { id: courseId },
        include: {
          publishedVersion: {
            include: {
              sections: { include: { lessons: true } },
            },
          },
        },
      }),
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.lessonProgress.findMany({ where: { userId, courseId, isCompleted: true } }),
    ]);

    if (!course?.publishedVersion || !user) return null;
    const lessons = course.publishedVersion.sections.flatMap((s) => s.lessons);
    if (lessons.length === 0) return null;

    const completedSet = new Set(progress.map((p) => p.lessonStableKey));
    const allCompleted = lessons.every((l) => completedSet.has(l.stableKey));
    if (!allCompleted) return null;

    // Enforce required course quiz passing when quizzes are attached to lessons
    if (course.requireQuizPassForCertificate !== false) {
      const requiredQuizIds = Array.from(
        new Set(lessons.map((l) => l.quizId).filter((id): id is string => Boolean(id))),
      );
      if (requiredQuizIds.length > 0) {
        const passedAttempts = await this.prisma.quizAttempt.findMany({
          where: {
            userId,
            quizId: { in: requiredQuizIds },
            passed: true,
          },
          select: { quizId: true },
        });
        const passedQuizSet = new Set(passedAttempts.map((a) => a.quizId));
        if (!requiredQuizIds.every((qId) => passedQuizSet.has(qId))) {
          return null;
        }
      }
    }

    const issued = await this.prisma.$transaction(async (tx) => {
      const lockKey = `${userId}:${courseId}:ATTENDANCE_COMPLETION`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

      const alreadyActive = await tx.certificate.findFirst({
        where: {
          userId,
          targetType: 'COURSE',
          courseId,
          kind: 'ATTENDANCE_COMPLETION',
        },
        orderBy: [{ revokedAt: { sort: 'asc', nulls: 'first' } }, { issuedAt: 'desc' }],
      });
      if (alreadyActive) {
        return { cert: alreadyActive.revokedAt ? null : alreadyActive, newlyCreated: false };
      }

      const defaultTpl = await tx.certificateTemplate.findFirst({
        where: { kind: 'ATTENDANCE_COMPLETION', isDefault: true },
        select: { id: true },
      });

      const code = `BOSLA-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
      const cert = await tx.certificate.create({
        data: {
          userId,
          certificateCode: code,
          kind: 'ATTENDANCE_COMPLETION',
          targetType: 'COURSE',
          courseId,
          templateId: defaultTpl?.id ?? null,
          recipientNameAr: user.certificateNameAr || user.fullName,
          recipientNameEn: user.certificateNameEn || englishText(user.fullName) || null,
          courseTitleEn: englishText(course.publishedVersion!.titleEn) || null,
          titleAr: attendancePrefix + course.publishedVersion!.titleAr,
        },
      });
      await tx.notification.create({
        data: {
          userId, courseId, type: 'CERTIFICATE_ISSUED_NOTIFY', dedupKey: 'attendance:' + cert.id,
          titleAr: 'شهادة حضورك جاهزة', titleEn: 'Your certificate is ready',
          bodyAr: course.publishedVersion!.titleAr,
          bodyEn: course.publishedVersion!.titleEn || course.publishedVersion!.titleAr,
          actionUrl: '/certificates/' + code,
        },
      });
      return { cert, newlyCreated: true };
    });

    if (issued.newlyCreated && issued.cert) {
      await this.audit.log({
        actorId: userId,
        action: 'CERTIFICATE_ISSUED',
        entityType: 'Certificate',
        entityId: issued.cert.id,
        metadata: {
          certificateCode: issued.cert.certificateCode,
          kind: 'ATTENDANCE_COMPLETION',
          targetType: 'COURSE',
          courseId,
        },
      });
    }

    return issued.cert;
  }

  async getMyDiplomaStatus(
    slug: string,
    userId: string,
    userRole: UserRole,
    userRoles?: readonly SystemRoleCode[],
  ) {
    const diploma = await this.prisma.diploma.findUnique({
      where: { slug },
      include: {
        courses: {
          include: {
            course: {
              select: {
                id: true,
                isFree: true,
                publishedVersion: {
                  include: {
                    sections: { include: { lessons: { select: { stableKey: true } } } },
                  },
                },
              },
            },
          },
        },
        assessments: {
          include: {
            submissions: {
              where: { userId },
            },
          },
        },
      },
    });
    if (!diploma) throw new NotFoundException('الدبلومة غير موجودة');

    const [membershipSummary, completedRows, certificate] = await Promise.all([
      this.membership.getMyMembershipSummary(userId),
      this.prisma.lessonProgress.findMany({
        where: { userId, isCompleted: true },
        select: { courseId: true, lessonStableKey: true },
      }),
      this.prisma.certificate.findFirst({
        where: { userId, targetType: 'DIPLOMA', diplomaId: diploma.id, revokedAt: null },
      }),
    ]);

    const completedSetByCourse = new Map<string, Set<string>>();
    for (const row of completedRows) {
      if (!completedSetByCourse.has(row.courseId)) {
        completedSetByCourse.set(row.courseId, new Set());
      }
      completedSetByCourse.get(row.courseId)!.add(row.lessonStableKey);
    }

    const requiredCourses = diploma.courses.filter((c) => c.isRequired);
    const completedCoursesCount = requiredCourses.filter((c) => {
      const keys =
        c.course.publishedVersion?.sections.flatMap((s) => s.lessons.map((l) => l.stableKey)) ?? [];
      if (keys.length === 0) return false;
      const done = completedSetByCourse.get(c.courseId);
      return Boolean(done && keys.every((k) => done.has(k)));
    }).length;

    const allCoursesFree =
      diploma.courses.length > 0 && diploma.courses.every((c) => c.course.isFree);
    const hasEntitlement =
      isAdminRole(userRole, userRoles) ||
      hasAnyRole(['INSTRUCTOR'], userRole, userRoles) ||
      allCoursesFree ||
      membershipSummary.entitledDiplomaIds.includes(diploma.id) ||
      (diploma.courses.length > 0 &&
        diploma.courses.every((c) => c.course.isFree || membershipSummary.entitledCourseIds.includes(c.courseId)));

    const submissions = diploma.assessments.flatMap((a) =>
      a.submissions.map((s) => ({
        ...s,
        assessmentTitleAr: a.titleAr,
        passingScorePercent: a.passingScorePercent,
      })),
    );

    return {
      diplomaId: diploma.id,
      hasEntitlement,
      completedRequiredCourses: completedCoursesCount,
      totalRequiredCourses: requiredCourses.length,
      submissions,
      certificate,
    };
  }

  async submitDiplomaProject(
    userId: string,
    userRole: UserRole,
    assessmentId: string,
    rawSubmissionText: string,
    userRoles?: readonly SystemRoleCode[],
  ) {
    const parsed = submitDiplomaProjectSchema.parse({ submissionText: rawSubmissionText });
    const assessment = await this.prisma.diplomaAssessment.findUnique({
      where: { id: assessmentId },
      include: {
        diploma: {
          include: {
            courses: {
              include: { course: { select: { id: true, isFree: true } } },
            },
          },
        },
      },
    });
    if (!assessment) throw new NotFoundException('التقييم غير موجود');

    if (!isAdminRole(userRole, userRoles) && !hasAnyRole(['INSTRUCTOR'], userRole, userRoles)) {
      const membershipSummary = await this.membership.getMyMembershipSummary(userId);
      const courses = assessment.diploma.courses;
      const allFree = courses.length > 0 && courses.every((c) => c.course.isFree);
      const covered =
        allFree ||
        membershipSummary.entitledDiplomaIds.includes(assessment.diplomaId) ||
        (courses.length > 0 &&
          courses.every((c) => c.course.isFree || membershipSummary.entitledCourseIds.includes(c.courseId)));
      if (!covered) {
        throw new ForbiddenException('يلزم وجود عضوية سارية تشمل هذه الدبلومة لتسليم المشروع التطبيقي');
      }
    }

    return this.prisma.diplomaProjectSubmission.upsert({
      where: {
        diplomaAssessmentId_userId: { diplomaAssessmentId: assessmentId, userId },
      },
      update: {
        submissionText: parsed.submissionText,
        scorePercent: null,
        passed: null,
        feedbackAr: null,
        reviewedById: null,
        reviewedAt: null,
      },
      create: {
        diplomaAssessmentId: assessmentId,
        userId,
        submissionText: parsed.submissionText,
      },
    });
  }

  async getMyCertificates(userId: string) {
    const rows = await this.prisma.certificate.findMany({
      where: { userId, revokedAt: null },
      include: {
        template: true,
        course: { select: { slug: true, instructor: { select: { fullName: true } }, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
        learningPath: { select: { slug: true, titleAr: true, titleEn: true } },
        diploma: { select: { slug: true, titleAr: true, titleEn: true } },
      },
      orderBy: { issuedAt: 'desc' },
    });
    return rows.map((c) => ({
      ...c,
      isPreviewOnly: !c.template?.templateImageUrl,
      instructorNameAr: c.course?.instructor?.fullName ?? null,
    }));
  }

  async getMyCertificateById(userId: string, certificateId: string) {
    const cert = await this.prisma.certificate.findUnique({
      where: { id: certificateId },
      include: {
        template: true,
        course: { select: { slug: true, instructor: { select: { fullName: true } }, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
        learningPath: { select: { slug: true, titleAr: true, titleEn: true } },
        diploma: { select: { slug: true, titleAr: true, titleEn: true } },
      },
    });
    if (!cert) throw new NotFoundException('الشهادة غير موجودة');
    if (cert.userId !== userId) {
      throw new ForbiddenException('لا تملك صلاحية عرض هذه الشهادة');
    }
    return {
      ...cert,
      isPreviewOnly: !cert.template?.templateImageUrl,
      instructorNameAr: cert.course?.instructor?.fullName ?? null,
    };
  }

  async verifyCertificateByCode(code: string) {
    const cert = await this.prisma.certificate.findUnique({
      where: { certificateCode: code },
      include: {
        course: { select: { slug: true, publishedVersion: { select: { titleAr: true, titleEn: true } } } },
        learningPath: { select: { slug: true, titleAr: true, titleEn: true } },
        diploma: { select: { slug: true, titleAr: true, titleEn: true } },
      },
    });
    if (!cert) {
      throw new NotFoundException('الشهادة غير موجودة');
    }
    const isValid = cert.revokedAt === null;
    const kindLabelAr =
      cert.kind === 'ACCREDITED_PROGRAM'
        ? 'شهادة برنامج تدريبي معتمد'
        : cert.kind === 'COMPETENCY'
          ? 'شهادة التدريب المهني والكفاءة التطبيقية'
          : 'شهادة إتمام الدورة (شهادة حضور)';
    return {
      id: cert.id,
      certificateCode: cert.certificateCode,
      kind: cert.kind,
      kindLabelAr,
      targetType: cert.targetType,
      courseId: cert.courseId,
      learningPathId: cert.learningPathId,
      diplomaId: cert.diplomaId,
      recipientNameAr: cert.recipientNameAr,
      titleAr: cert.titleAr,
      accreditingBodyNameAr: cert.accreditingBodyNameAr,
      accreditingBodyCode: cert.accreditingBodyCode,
      authorizationRef: cert.authorizationRef,
      reissueCount: cert.reissueCount,
      issuedAt: cert.issuedAt,
      revokedAt: cert.revokedAt,
      isValid,
      status: isValid ? 'VALID' : 'REVOKED',
      course: cert.course,
      learningPath: cert.learningPath,
      diploma: cert.diploma,
    };
  }

  async updatePlaybackPreferences(userId: string, rawBody: unknown) {
    const { playbackPreferencesUpdateSchema } = await import('@bosla/shared');
    const parsed = playbackPreferencesUpdateSchema.parse(rawBody);
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { preferredPlaybackRate: parsed.preferredPlaybackRate },
      select: { id: true, preferredPlaybackRate: true },
    });
    return updated;
  }

  async resolveAttachmentDownload(params: {
    attachmentId: string;
    userId?: string | null;
    userRole?: UserRole | null;
    userRoles?: readonly SystemRoleCode[];
  }) {
    const attachment = await this.prisma.lessonAttachment.findUnique({
      where: { id: params.attachmentId },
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
    const isCourseActivelyPublished =
      course.status === 'PUBLISHED' && Boolean(course.publishedVersionId);
    const isInPublishedVersion =
      Boolean(course.publishedVersionId) &&
      course.publishedVersionId === attachment.lesson.section.courseVersion.id;
    const isOwnerOrAdmin =
      isAdminRole(params.userRole ?? undefined, params.userRoles) ||
      (Boolean(params.userId) &&
        hasAnyRole(['INSTRUCTOR'], params.userRole, params.userRoles) &&
        course.instructorId === params.userId);

    if (!isOwnerOrAdmin) {
      if (!isInPublishedVersion) {
        throw new ForbiddenException('هذا الكورس غير منشور بعد');
      }
      if (!attachment.isDownloadable) {
        throw new ForbiddenException('تحميل هذا المرفق معطّل حالياً من قبل إدارة الكورس');
      }
      const access = await this.membership.checkCourseAccessForUser({
        userId: params.userId ?? null,
        userRole: params.userRole ?? null,
        userRoles: params.userRoles,
        courseId: course.id,
        isLessonFreePreview: isCourseActivelyPublished ? attachment.lesson.isFreePreview : false,
      });
      if (!access.allowed) {
        throw new ForbiddenException('يجب أن تكون عضويتك سارية للوصول إلى مرفقات هذا الدرس');
      }
    }

    const normalizedKey = attachment.storageKey.replace(/^attachments\//, '');
    const filePath = this.storage.resolveSafeSubpath(
      this.storage.attachmentsDir,
      normalizedKey,
    );
    if (!fsSync.existsSync(filePath)) {
      throw new NotFoundException('ملف المرفق غير موجود على الخادم');
    }

    return {
      attachment,
      normalizedKey,
      filePath,
    };
  }

  async listMyCompetencyRequests(userId: string) {
    return this.prisma.competencyCertificateRequest.findMany({
      where: { userId },
      include: {
        course: {
          select: {
            id: true,
            slug: true,
            publishedVersion: { select: { titleAr: true, titleEn: true } },
          },
        },
        learningPath: { select: { id: true, slug: true, titleAr: true, titleEn: true } },
        diploma: { select: { id: true, slug: true, titleAr: true, titleEn: true } },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
        certificate: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async requestCompetencyCertificate(userId: string, rawInput: unknown) {
    const parsed = competencyRequestCreateSchema.parse(rawInput);

    if (parsed.targetType === 'COURSE') {
      if (!parsed.courseId) {
        throw new BadRequestException('معرف الكورس مطلوب لطلب شهادة الكفاءة');
      }
      const course = await this.prisma.course.findUnique({
        where: { id: parsed.courseId },
        include: {
          publishedVersion: {
            include: { sections: { include: { lessons: true } } },
          },
          instructorAssignments: { select: { instructorId: true } },
        },
      });
      if (!course || !course.publishedVersion) {
        throw new NotFoundException('الكورس غير موجود أو غير منشور');
      }

      // Verify 100% completion of the course
      const lessons = course.publishedVersion.sections.flatMap((s) => s.lessons);
      const completedRows = await this.prisma.lessonProgress.findMany({
        where: { userId, courseId: course.id, isCompleted: true },
        select: { lessonStableKey: true },
      });
      const completedSet = new Set(completedRows.map((r) => r.lessonStableKey));
      if (lessons.length === 0 || !lessons.every((l) => completedSet.has(l.stableKey))) {
        throw new BadRequestException(
          'يجب إتمام الكورس بنسبة 100% والحصول على شهادة الحضور قبل طلب شهادة الكفاءة المهنية',
        );
      }

      // Ensure attendance certificate is issued
      await this.tryIssueCourseCertificate(userId, course.id);

      const existing = await this.prisma.competencyCertificateRequest.findFirst({
        where: {
          userId,
          targetType: 'COURSE',
          courseId: course.id,
          status: { in: ['PENDING', 'APPROVED'] },
        },
      });
      if (existing) {
        return existing;
      }

      const student = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { fullName: true },
      });

      const created = await this.prisma.competencyCertificateRequest.create({
        data: {
          userId,
          targetType: 'COURSE',
          courseId: course.id,
          status: 'PENDING',
          studentNotesAr: parsed.studentNotesAr ?? null,
          evidenceUrl: parsed.evidenceUrl ?? null,
        },
      });

      // Notify Admin(s) AND all Assigned Instructor(s) for this course
      const admins = await this.prisma.user.findMany({
        where: { role: 'ADMIN', status: 'ACTIVE' },
        select: { id: true },
      });
      const recipientIds = new Set<string>([
        course.instructorId,
        ...course.instructorAssignments.map((a) => a.instructorId),
        ...admins.map((a) => a.id),
      ]);

      for (const recipientId of recipientIds) {
        await this.prisma.notification
          .create({
            data: {
              userId: recipientId,
              type: 'COMPETENCY_CERTIFICATE_REQUESTED',
              titleAr: 'طلب شهادة كفاءة مهنية جديد',
              bodyAr: `طلب المتدرب ${student?.fullName || ''} شهادة الكفاءة المهنية لدورة "${course.publishedVersion.titleAr}" بعد إتمامها 100%.`,
              actionUrl: recipientId === course.instructorId ? '/instructor' : '/admin',
              dedupKey: `comp_req_${created.id}_${recipientId}`,
              courseId: course.id,
            },
          })
          .catch(() => {});
      }

      await this.audit.log({
        actorId: userId,
        action: 'COMPETENCY_CERTIFICATE_REQUESTED',
        entityType: 'CompetencyCertificateRequest',
        entityId: created.id,
        metadata: { targetType: 'COURSE', courseId: course.id },
      });

      return created;
    }

    // LEARNING_PATH or DIPLOMA competency request: verify existence, entitlement, completion, and deduplication
    if (parsed.targetType === 'LEARNING_PATH') {
      if (!parsed.learningPathId) {
        throw new BadRequestException('معرف المسار التعليمي مطلوب لطلب شهادة الكفاءة');
      }
      const lp = await this.prisma.learningPath.findUnique({
        where: { id: parsed.learningPathId },
        include: {
          courses: {
            include: {
              course: {
                include: {
                  publishedVersion: {
                    include: { sections: { include: { lessons: { select: { stableKey: true } } } } },
                  },
                },
              },
            },
          },
        },
      });
      if (!lp || lp.status !== 'PUBLISHED') {
        throw new NotFoundException('المسار التعليمي غير موجود أو غير منشور');
      }

      const [completedRows, membershipSummary, existing] = await Promise.all([
        this.prisma.lessonProgress.findMany({
          where: { userId, isCompleted: true },
          select: { courseId: true, lessonStableKey: true },
        }),
        this.membership.getMyMembershipSummary(userId),
        this.prisma.competencyCertificateRequest.findFirst({
          where: {
            userId,
            targetType: 'LEARNING_PATH',
            learningPathId: lp.id,
            status: { in: ['PENDING', 'APPROVED'] },
          },
        }),
      ]);

      const completedByCourse = new Map<string, Set<string>>();
      for (const r of completedRows) {
        if (!completedByCourse.has(r.courseId)) completedByCourse.set(r.courseId, new Set());
        completedByCourse.get(r.courseId)!.add(r.lessonStableKey);
      }

      const required = lp.courses.filter((c) => c.isRequired);
      const hasAccess =
        lp.courses.length > 0 &&
        lp.courses.every(
          (c) =>
            c.course.isFree ||
            membershipSummary.entitledPathIds.includes(lp.id) ||
            membershipSummary.entitledCourseIds.includes(c.courseId),
        );
      if (!hasAccess) {
        throw new ForbiddenException('يجب الاشتراك في المسار التعليمي قبل طلب شهادة الكفاءة');
      }
      const allDone =
        required.length > 0 &&
        required.every((c) => {
          const keys =
            c.course.publishedVersion?.sections.flatMap((s) => s.lessons.map((l) => l.stableKey)) ?? [];
          const done = completedByCourse.get(c.courseId);
          return keys.length > 0 && Boolean(done && keys.every((k) => done.has(k)));
        });
      if (!allDone) {
        throw new BadRequestException(
          'يجب إتمام جميع الدورات الإجبارية في المسار التعليمي بنسبة 100% أولاً',
        );
      }
      if (existing) return existing;
    } else {
      if (!parsed.diplomaId) {
        throw new BadRequestException('معرف الدبلومة مطلوب لطلب شهادة الكفاءة');
      }
      const dip = await this.prisma.diploma.findUnique({
        where: { id: parsed.diplomaId },
        include: {
          courses: {
            include: {
              course: {
                include: {
                  publishedVersion: {
                    include: { sections: { include: { lessons: { select: { stableKey: true } } } } },
                  },
                },
              },
            },
          },
          assessments: {
            include: { submissions: { where: { userId, passed: true }, select: { id: true } } },
          },
        },
      });
      if (!dip || dip.status !== 'PUBLISHED') {
        throw new NotFoundException('الدبلومة غير موجودة أو غير منشورة');
      }

      const [completedRows, membershipSummary, existing] = await Promise.all([
        this.prisma.lessonProgress.findMany({
          where: { userId, isCompleted: true },
          select: { courseId: true, lessonStableKey: true },
        }),
        this.membership.getMyMembershipSummary(userId),
        this.prisma.competencyCertificateRequest.findFirst({
          where: {
            userId,
            targetType: 'DIPLOMA',
            diplomaId: dip.id,
            status: { in: ['PENDING', 'APPROVED'] },
          },
        }),
      ]);

      const completedByCourse = new Map<string, Set<string>>();
      for (const r of completedRows) {
        if (!completedByCourse.has(r.courseId)) completedByCourse.set(r.courseId, new Set());
        completedByCourse.get(r.courseId)!.add(r.lessonStableKey);
      }

      const required = dip.courses.filter((c) => c.isRequired);
      const hasAccess =
        dip.courses.length > 0 &&
        dip.courses.every(
          (c) =>
            c.course.isFree ||
            membershipSummary.entitledDiplomaIds.includes(dip.id) ||
            membershipSummary.entitledCourseIds.includes(c.courseId),
        );
      if (!hasAccess) {
        throw new ForbiddenException('يجب الاشتراك في الدبلومة قبل طلب شهادة الكفاءة');
      }
      const allCoursesDone =
        required.length === 0 ||
        required.every((c) => {
          const keys =
            c.course.publishedVersion?.sections.flatMap((s) => s.lessons.map((l) => l.stableKey)) ?? [];
          const done = completedByCourse.get(c.courseId);
          return keys.length > 0 && Boolean(done && keys.every((k) => done.has(k)));
        });
      const passedAssessments =
        dip.assessments.length === 0 || dip.assessments.some((a) => a.submissions.length > 0);
      if (!allCoursesDone || !passedAssessments) {
        throw new BadRequestException(
          'يجب إتمام مقررات الدبلومة واجتياز مشروع التقييم قبل طلب شهادة الكفاءة',
        );
      }
      if (existing) return existing;
    }

    const created = await this.prisma.competencyCertificateRequest.create({
      data: {
        userId,
        targetType: parsed.targetType,
        learningPathId: parsed.learningPathId ?? null,
        diplomaId: parsed.diplomaId ?? null,
        status: 'PENDING',
        studentNotesAr: parsed.studentNotesAr ?? null,
        evidenceUrl: parsed.evidenceUrl ?? null,
      },
    });

    // Notify Admin(s) AND Assigned Instructor(s) for this Learning Path / Diploma
    const [admins, programAssignments] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: 'ADMIN', status: 'ACTIVE' },
        select: { id: true },
      }),
      this.prisma.programInstructorAssignment.findMany({
        where: parsed.learningPathId
          ? { learningPathId: parsed.learningPathId }
          : parsed.diplomaId
            ? { diplomaId: parsed.diplomaId }
            : { id: '__none__' },
        select: { instructorId: true },
      }),
    ]);

    const programRecipients = new Set<string>([
      ...admins.map((a) => a.id),
      ...programAssignments.map((p) => p.instructorId),
    ]);
    for (const recipientId of programRecipients) {
      const isAdminRec = admins.some((a) => a.id === recipientId);
      await this.prisma.notification
        .create({
          data: {
            userId: recipientId,
            type: 'COMPETENCY_CERTIFICATE_REQUESTED',
            titleAr: 'طلب شهادة كفاءة مهنية جديد لبرنامج تدريبي',
            bodyAr: 'تقدم أحد المتدربين بطلب للحصول على شهادة الكفاءة المهنية لبرنامج تدريبي.',
            actionUrl: isAdminRec ? '/admin' : '/instructor',
            dedupKey: `comp_req_prog_${created.id}_${recipientId}`,
          },
        })
        .catch(() => {});
    }

    await this.audit.log({
      actorId: userId,
      action: 'COMPETENCY_CERTIFICATE_REQUESTED',
      entityType: 'CompetencyCertificateRequest',
      entityId: created.id,
      metadata: {
        targetType: parsed.targetType,
        learningPathId: parsed.learningPathId,
        diplomaId: parsed.diplomaId,
      },
    });

    return created;
  }

  /**
   * Rule 6: Every review is linked to both the Instructor and the Program/Course.
   * Requires genuine active entitlement/enrollment (never anonymous or unenrolled review bombing).
   */
  async submitProgramInstructorReview(
    userId: string,
    rawInput: unknown,
    userRole: UserRole = 'STUDENT',
    userRoles?: readonly SystemRoleCode[],
  ) {
    const parsed = courseInstructorReviewSchema.parse(rawInput);

    const course = await this.prisma.course.findUnique({
      where: { id: parsed.courseId },
      include: {
        instructorAssignments: { select: { instructorId: true } },
      },
    });
    if (!course || !course.publishedVersionId) {
      throw new NotFoundException('الكورس غير موجود أو غير منشور');
    }

    const access = await this.membership.checkCourseAccessForUser({
      userId,
      userRole,
      userRoles,
      courseId: course.id,
      isLessonFreePreview: false,
    });
    if (!access.allowed) {
      throw new ForbiddenException('لا يمكنك تقييم كورس أو مدرب قبل الاشتراك أو الشراء الفعلي');
    }
    if (access.reason === 'FREE_COURSE') {
      const [enrollment, progressCount] = await Promise.all([
        this.prisma.courseEnrollment.findUnique({
          where: { userId_courseId: { userId, courseId: course.id } },
          select: { id: true },
        }),
        this.prisma.lessonProgress.count({ where: { userId, courseId: course.id } }),
      ]);
      if (!enrollment && progressCount === 0) {
        throw new ForbiddenException('يلزم البدء في دراسة الكورس قبل تقييمه');
      }
    }

    const allowedInstructors = new Set<string>([
      course.instructorId,
      ...course.instructorAssignments.map((a) => a.instructorId),
    ]);
    const targetInstructorId = parsed.instructorId || course.instructorId;
    if (!allowedInstructors.has(targetInstructorId)) {
      throw new BadRequestException('المدرب المحدد غير مرتبط بهذا الكورس');
    }
    const targetInstructorRating = parsed.instructorRating ?? parsed.rating;

    const saved = await this.prisma.courseReview.upsert({
      where: {
        courseId_userId: {
          courseId: course.id,
          userId,
        },
      },
      update: {
        instructorId: targetInstructorId,
        learningPathId: parsed.learningPathId ?? null,
        diplomaId: parsed.diplomaId ?? null,
        rating: parsed.rating,
        contentRating: parsed.contentRating,
        practiceRating: parsed.practiceRating,
        instructorRating: targetInstructorRating,
        commentAr: parsed.commentAr ?? null,
        isPublished: true,
      },
      create: {
        courseId: course.id,
        instructorId: targetInstructorId,
        learningPathId: parsed.learningPathId ?? null,
        diplomaId: parsed.diplomaId ?? null,
        userId,
        rating: parsed.rating,
        contentRating: parsed.contentRating,
        practiceRating: parsed.practiceRating,
        instructorRating: targetInstructorRating,
        commentAr: parsed.commentAr ?? null,
        isPublished: true,
      },
      include: {
        instructor: { select: { id: true, fullName: true } },
        user: { select: { id: true, fullName: true } },
      },
    });

    await this.audit.log({
      actorId: userId,
      action: 'PROGRAM_INSTRUCTOR_REVIEW_SUBMITTED',
      entityType: 'CourseReview',
      entityId: saved.id,
      metadata: {
        courseId: course.id,
        instructorId: targetInstructorId,
        rating: parsed.rating,
        contentRating: parsed.contentRating,
        practiceRating: parsed.practiceRating,
        instructorRating: targetInstructorRating,
      },
    });

    return saved;
  }
}
