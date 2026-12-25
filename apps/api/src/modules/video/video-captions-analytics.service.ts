import { captionLanguages } from '@bosla/shared/dist/caption-languages';
import { hashSessionToken } from '../../core/guards';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import * as fs from 'node:fs/promises';
import * as fsSync from 'node:fs';
import * as path from 'node:path';
import { Queue } from 'bullmq';
import {
  buildLearnerWatermarkText,
  captionAutoGenerateSchema,
  captionUploadSchema,
  clampActiveWatchDelta,
  DEFAULT_WATERMARK_POLICY,
  playbackHeartbeatSchema,
  parseSrt,
  validateAndNormalizeWebVtt,
  videoDownloadPolicySchema,
  watermarkPolicySchema,
  type WatermarkPolicyConfig,
} from '@bosla/shared';
import { PrismaService } from '../../core/prisma.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { MembershipService } from '../membership/membership.service';
import { MediaStorageService, type PlaybackTokenPayload } from './media-storage.service';

export const VIDEO_CAPTIONS_QUEUE = 'bosla-video-captions';

const captionLanguage = z.string().trim().max(16).regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/)
  .refine(tag => {
    try { return Intl.getCanonicalLocales(tag).length === 1; }
    catch { return false; }
  }).transform(tag => tag.toLowerCase());
const arabicNames = new Intl.DisplayNames('ar', { type: 'language', fallback: 'none' });
const englishNames = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });

@Injectable()
export class VideoCaptionsAndAnalyticsService {
  private captionsQueue: Queue | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
    @Inject(MembershipService) private readonly membership: MembershipService,
  ) {
    if (process.env.ALLOW_INMEMORY_REDIS !== 'true' && process.env.REDIS_URL) {
      try {
        this.captionsQueue = new Queue(VIDEO_CAPTIONS_QUEUE, {
          connection: { url: process.env.REDIS_URL },
        });
      } catch {
        this.captionsQueue = null;
      }
    }
  }

  private isAdminUser(user: Pick<AuthenticatedContextUser, 'role' | 'roles'>): boolean {
    return (
      user.role === 'ADMIN' ||
      user.role === 'SUPER_ADMIN' ||
      Boolean(user.roles?.includes('ADMIN') || user.roles?.includes('SUPER_ADMIN'))
    );
  }

  private async assertStaffOwnsOrManagesVideo(
    actor: AuthenticatedContextUser,
    videoAssetId: string,
  ) {
    const asset = await this.prisma.videoAsset.findUnique({
      where: { id: videoAssetId },
      include: {
        lessons: {
          select: {
            section: {
              select: {
                courseVersion: {
                  select: {
                    courseId: true,
                    course: { select: { instructorId: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!asset) {
      throw new NotFoundException('ملف الفيديو غير موجود');
    }
    if (this.isAdminUser(actor)) {
      return asset;
    }
    if (asset.instructorId === actor.id) {
      return asset;
    }
    const linkedCourseIds = Array.from(
      new Set(
        asset.lessons
          .map((l) => l.section?.courseVersion?.courseId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    if (linkedCourseIds.length > 0) {
      const coAssigned = await this.prisma.programInstructorAssignment.findFirst({
        where: {
          instructorId: actor.id,
          courseId: { in: linkedCourseIds },
        },
        select: { id: true },
      });
      if (coAssigned) return asset;
    }
    throw new ForbiddenException('غير مصرح لك بإدارة إعدادات هذا الفيديو');
  }

  assertAllowedStreamOrigin(originHeader?: string, refererHeader?: string): void {
    const ok = this.storage.isOriginOrRefererAllowed({
      originHeader,
      refererHeader,
      requireHeader: process.env.STRICT_STREAM_REFERER === 'true',
    });
    if (!ok) {
      throw new ForbiddenException('غير مصرح بتشغيل أو تضمين البث من هذا النطاق الخارجي');
    }
  }

  async assertPlaybackSessionAlive(payload: PlaybackTokenPayload, rawSession?: string): Promise<void> {
    if (!payload.sessionId && payload.userId === 'visitor') return;
    if (!payload.sessionId || !rawSession) throw new UnauthorizedException('سجّل الدخول لمشاهدة الفيديو');
    const session = await this.prisma.session.findUnique({
      where: { id: payload.sessionId },
      select: { id: true, tokenHash: true, revokedAt: true, expiresAt: true, userId: true },
    });
    if (
      !session ||
      session.tokenHash !== hashSessionToken(rawSession) ||
      session.userId !== payload.userId ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('انتهت جلسة المشاهدة أو تم إبطالها — يرجى إعادة تسجيل الدخول');
    }
  }

  async getWatermarkPolicy(): Promise<WatermarkPolicyConfig> {
    const setting = await this.prisma.siteSetting.findUnique({
      where: { key: 'video_watermark' },
    });
    if (!setting?.value || typeof setting.value !== 'object') {
      return DEFAULT_WATERMARK_POLICY;
    }
    const parsed = watermarkPolicySchema.safeParse(setting.value);
    return parsed.success ? parsed.data : DEFAULT_WATERMARK_POLICY;
  }

  async buildSessionWatermarkForUser(userId: string) {
    if (!userId || userId === 'visitor') {
      const policy = await this.getWatermarkPolicy();
      return {
        enabled: policy.enabled,
        text: policy.enabled ? 'BOSLA PREVIEW • معاينة مجانية' : '',
        opacity: policy.opacity,
        moveIntervalSeconds: policy.moveIntervalSeconds,
      };
    }
    const [policy, user] = await Promise.all([
      this.getWatermarkPolicy(),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, fullName: true, phoneE164: true },
      }),
    ]);
    if (!user || !policy.enabled) {
      return {
        enabled: false,
        text: '',
        opacity: policy.opacity,
        moveIntervalSeconds: policy.moveIntervalSeconds,
      };
    }
    return {
      enabled: true,
      text: buildLearnerWatermarkText(user, policy),
      opacity: policy.opacity,
      moveIntervalSeconds: policy.moveIntervalSeconds,
    };
  }

  async createOrTouchPlaybackTelemetry(params: {
    userId: string;
    authSessionId?: string;
    videoAssetId: string;
    lessonId?: string | null;
    courseId: string;
    existingPlaybackSessionId?: string | null;
  }) {
    if (!params.userId || params.userId === 'visitor') {
      return { id: 'visitor-preview-session' };
    }
    if (params.existingPlaybackSessionId) {
      const existing = await this.prisma.videoPlaybackSession.findUnique({
        where: { id: params.existingPlaybackSessionId },
      });
      if (
        existing &&
        existing.userId === params.userId &&
        existing.videoAssetId === params.videoAssetId
      ) {
        return existing;
      }
    }
    return this.prisma.videoPlaybackSession.create({
      data: {
        userId: params.userId,
        authSessionId: params.authSessionId ?? null,
        videoAssetId: params.videoAssetId,
        lessonId: params.lessonId ?? null,
        courseId: params.courseId,
      },
    });
  }

  // Stable lesson keys survive publication. A reused video must not share lesson-specific captions.
  private captionLocation(asset: string, course: string, stableKey: string, lang: string) {
    const key = createHash('sha256').update(JSON.stringify([course, stableKey])).digest('hex');
    const relKey = `${asset}/lessons/${key}/${lang}.vtt`;
    return { relKey, absFile: this.storage.resolveSafeSubpath(this.storage.captionsDir, relKey) };
  }

  private async lessonLanguages(asset: string, course: string, stableKey: string) {
    const dir = path.dirname(this.captionLocation(asset, course, stableKey, 'ar').absFile);
    try {
      const files = await fs.readdir(dir, { withFileTypes: true });
      return files.filter(file => file.isFile() && file.name.endsWith('.vtt'))
        .map(file => file.name.slice(0, -4))
        .filter(tag => captionLanguage.safeParse(tag).success).sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  async lessonCaptions(actor: AuthenticatedContextUser, lessonId: string, body?: unknown) {
    const lesson = await this.prisma.lesson.findUnique({ where: { id: lessonId },
      include: { section: { include: { courseVersion: { include: { course: true } } } } } });
    if (!lesson?.videoAssetId || lesson.type !== 'VIDEO') throw new NotFoundException('احفظ فيديو الدرس أولًا');
    const version = lesson.section.courseVersion;
    const course = version.course;
    if (!this.isAdminUser(actor) && actor.id !== course.instructorId &&
      !await this.membership.isUserAssignedInstructorForCourse(actor.id, course.id)) {
      throw new ForbiddenException('غير مصرح لك بتعديل ترجمة الدرس');
    }
    const asset = lesson.videoAssetId;
    if (body !== undefined) {
      const parsed = z.object({ videoAssetId: z.string(), language: captionLanguage,
        srt: z.string().min(1).max(1_000_000) }).safeParse(body);
      if (!parsed.success || parsed.data.videoAssetId !== asset || version.id !== course.draftVersionId ||
          version.status === 'SUBMITTED_FOR_REVIEW') throw new BadRequestException('راجع المسودة والفيديو وملف الترجمة');
      let vtt: string;
      try { vtt = parseSrt(parsed.data.srt).vtt; }
      catch { throw new BadRequestException('ملف SRT غير صالح. راجع التوقيت وترميز UTF-8'); }
      const { absFile } = this.captionLocation(asset, course.id, lesson.stableKey, parsed.data.language);
      await fs.mkdir(path.dirname(absFile), { recursive: true });
      const tmp = absFile + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(tmp, vtt, 'utf8');
        await fs.rename(tmp, absFile);
      } finally { await fs.rm(tmp, { force: true }); }
    }
    const tracks = [];
    for (const language of await this.lessonLanguages(asset, course.id, lesson.stableKey)) {
      const { absFile } = this.captionLocation(asset, course.id, lesson.stableKey, language);
      if (!fsSync.existsSync(absFile)) continue;
      const content = await fs.readFile(absFile, 'utf8');
      const cues = content.trim().split('\n\n').slice(1);
      tracks.push({ language, count: cues.length, preview: cues.slice(0, 3).map(cue => cue.slice(0, 350)) });
    }
    return { tracks, videoAssetId: asset };
  }

  async buildSignedCaptionTracksForPlayback(videoAssetId: string, token: string,
    lesson?: { courseId: string; stableKey: string }) {
    const tracks = await this.prisma.videoCaptionTrack.findMany({
      where: {
        videoAssetId,
        status: 'READY',
        isPublished: true,
        storageKey: { not: null },
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    const result = tracks.map((t) => ({
      id: t.id,
      language: t.language,
      labelAr: t.labelAr,
      labelEn: null as string | null,
      isDefault: t.isDefault,
      cueCount: t.cueCount,
      url: `/api/v1/videos/captions/${encodeURIComponent(videoAssetId)}/${encodeURIComponent(t.language)}.vtt?token=${encodeURIComponent(token)}`,
    }));
    if (lesson) for (const language of await this.lessonLanguages(videoAssetId, lesson.courseId, lesson.stableKey)) {
      const current = result.find(t => t.language === language);
      if (!current) result.push({ id: 'lesson-' + language, language,
        labelAr: arabicNames.of(language) ?? englishNames.of(language) ?? captionLanguages[language] ?? language,
        labelEn: englishNames.of(language) ?? captionLanguages[language] ?? language, isDefault: false, cueCount: 0,
        url: `/api/v1/videos/captions/${encodeURIComponent(videoAssetId)}/${language}.vtt?token=${encodeURIComponent(token)}` });
    }
    return result;
  }

  async recordHeartbeat(
    user: AuthenticatedContextUser,
    lessonId: string,
    rawBody: unknown,
  ) {
    if (!lessonId || lessonId.startsWith('intro')) {
      throw new BadRequestException('معرف الدرس غير صالح لتسجيل تقدم الدروس');
    }
    const input = playbackHeartbeatSchema.parse(rawBody);
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        section: {
          include: {
            courseVersion: { include: { course: true } },
          },
        },
      },
    });
    if (!lesson || !lesson.videoAssetId) {
      throw new NotFoundException('درس الفيديو غير موجود');
    }

    const course = lesson.section.courseVersion.course;
    const isPublishedLesson =
      Boolean(course.publishedVersionId) &&
      course.publishedVersionId === lesson.section.courseVersion.id;
    const isAdmin = this.isAdminUser(user);
    const isOwner = course.instructorId === user.id;

    if (!isPublishedLesson && !isAdmin && !isOwner) {
      throw new ForbiddenException('هذا الدرس ما زال مسودة غير منشورة');
    }

    const access = await this.membership.checkCourseAccessForUser({
      userId: user.id,
      userRole: user.role,
      userRoles: user.roles,
      courseId: course.id,
      isLessonFreePreview:
        course.status === 'PUBLISHED' && isPublishedLesson ? lesson.isFreePreview : false,
    });
    if (!access.allowed && !isOwner && !isAdmin) {
      throw new ForbiddenException('غير مصرح لك بتسجيل مشاهدة لهذا الدرس');
    }

    const courseId = course.id;
    const now = new Date();

    let session = input.playbackSessionId
      ? await this.prisma.videoPlaybackSession.findUnique({
          where: { id: input.playbackSessionId },
        })
      : null;

    if (!session || session.userId !== user.id || session.videoAssetId !== lesson.videoAssetId) {
      const clampedFirst = clampActiveWatchDelta({
        reportedDeltaSeconds: input.activeDeltaSeconds,
        isPaused: input.isPaused,
        elapsedSinceLastHeartbeatMs: null,
        playbackRate: input.playbackRate,
      });
      session = await this.prisma.videoPlaybackSession.create({
        data: {
          userId: user.id,
          authSessionId: user.sessionId,
          videoAssetId: lesson.videoAssetId,
          lessonId: lesson.id,
          courseId,
          activeWatchSeconds: clampedFirst,
          lastPositionSeconds: input.positionSeconds,
          maxPositionSeconds: input.positionSeconds,
          clientDeviceKey: input.clientDeviceKey ?? null,
          lastHeartbeatAt: now,
        },
      });
      return {
        playbackSessionId: session.id,
        acceptedDeltaSeconds: clampedFirst,
        activeWatchSeconds: session.activeWatchSeconds,
      };
    }

    const elapsedMs =
      session.activeWatchSeconds === 0
        ? null
        : Math.max(0, now.getTime() - session.lastHeartbeatAt.getTime());
    const clampedDelta = clampActiveWatchDelta({
      reportedDeltaSeconds: input.activeDeltaSeconds,
      isPaused: input.isPaused,
      elapsedSinceLastHeartbeatMs: elapsedMs,
      playbackRate: input.playbackRate,
    });

    const updated = await this.prisma.videoPlaybackSession.update({
      where: { id: session.id },
      data: {
        activeWatchSeconds: { increment: clampedDelta },
        lastPositionSeconds: input.positionSeconds,
        maxPositionSeconds: Math.max(session.maxPositionSeconds, input.positionSeconds),
        lastHeartbeatAt: now,
        ...(input.clientDeviceKey ? { clientDeviceKey: input.clientDeviceKey } : {}),
      },
    });

    return {
      playbackSessionId: updated.id,
      acceptedDeltaSeconds: clampedDelta,
      activeWatchSeconds: updated.activeWatchSeconds,
    };
  }

  /**
   * Tracks optional course-intro playback heartbeat ONLY in VideoPlaybackSession
   * and CourseIntroState. Never creates LessonProgress or affects completion/certificates.
   */
  async recordIntroHeartbeat(
    user: AuthenticatedContextUser,
    courseId: string,
    rawBody: unknown,
  ) {
    const input = playbackHeartbeatSchema.parse(rawBody);
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        publishedVersion: { select: { id: true, introVideoId: true } },
        draftVersion: { select: { id: true, introVideoId: true } },
      },
    });
    if (!course) {
      throw new NotFoundException('الكورس غير موجود');
    }

    const isAdmin = this.isAdminUser(user);
    const isOwner = course.instructorId === user.id;
    const isStaff = isAdmin || isOwner;
    const isActivelyPublished = course.status === 'PUBLISHED' && Boolean(course.publishedVersionId);

    const introVideoId =
      isActivelyPublished && course.publishedVersion?.introVideoId
        ? course.publishedVersion.introVideoId
        : isStaff
          ? course.draftVersion?.introVideoId ?? null
          : null;

    if (!introVideoId) {
      throw new NotFoundException('لا يوجد فيديو مقدمة متاح لهذا الكورس');
    }
    if (!isActivelyPublished && !isStaff) {
      throw new ForbiddenException('هذا الكورس غير منشور حاليًا');
    }

    const access = await this.membership.checkCourseAccessForUser({
      userId: user.id,
      userRole: user.role,
      userRoles: user.roles,
      courseId: course.id,
      isLessonFreePreview: false,
    });
    if (!access.allowed && !isStaff) {
      throw new ForbiddenException('غير مصرح لك بتشغيل مقدمة هذا الكورس');
    }

    const pos = Math.max(0, Math.floor(input.positionSeconds || 0));
    await this.prisma.courseIntroState.upsert({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
      update: { lastPositionSeconds: pos },
      create: {
        userId: user.id,
        courseId: course.id,
        lastPositionSeconds: pos,
      },
    });

    const now = new Date();
    let session = input.playbackSessionId
      ? await this.prisma.videoPlaybackSession.findUnique({
          where: { id: input.playbackSessionId },
        })
      : null;

    if (!session || session.userId !== user.id || session.videoAssetId !== introVideoId) {
      session = await this.prisma.videoPlaybackSession.create({
        data: {
          userId: user.id,
          authSessionId: user.sessionId,
          videoAssetId: introVideoId,
          lessonId: null,
          courseId: course.id,
          activeWatchSeconds: clampActiveWatchDelta({
            reportedDeltaSeconds: input.activeDeltaSeconds,
            isPaused: input.isPaused,
            elapsedSinceLastHeartbeatMs: null,
            playbackRate: input.playbackRate,
          }),
          lastPositionSeconds: pos,
          maxPositionSeconds: pos,
          clientDeviceKey: input.clientDeviceKey ?? null,
          lastHeartbeatAt: now,
        },
      });
      return {
        playbackSessionId: session.id,
        activeWatchSeconds: session.activeWatchSeconds,
      };
    }

    const elapsedMs =
      session.activeWatchSeconds === 0
        ? null
        : Math.max(0, now.getTime() - session.lastHeartbeatAt.getTime());
    const delta = clampActiveWatchDelta({
      reportedDeltaSeconds: input.activeDeltaSeconds,
      isPaused: input.isPaused,
      elapsedSinceLastHeartbeatMs: elapsedMs,
      playbackRate: input.playbackRate,
    });

    const updated = await this.prisma.videoPlaybackSession.update({
      where: { id: session.id },
      data: {
        activeWatchSeconds: { increment: delta },
        lastPositionSeconds: pos,
        maxPositionSeconds: Math.max(session.maxPositionSeconds, pos),
        lastHeartbeatAt: now,
      },
    });

    return {
      playbackSessionId: updated.id,
      activeWatchSeconds: updated.activeWatchSeconds,
    };
  }

  async getCourseVideoAnalyticsSummary(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        publishedVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: { lessons: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        draftVersion: {
          include: {
            sections: {
              orderBy: { sortOrder: 'asc' },
              include: { lessons: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
      },
    });
    if (!course) throw new NotFoundException('الكورس غير موجود');

    const activeVersion = course.publishedVersion ?? course.draftVersion;
    const lessons = (activeVersion?.sections ?? []).flatMap((s) => s.lessons);

    const [sessions, progressRows] = await Promise.all([
      this.prisma.videoPlaybackSession.findMany({
        where: { courseId },
        select: {
          userId: true,
          lessonId: true,
          videoAssetId: true,
          activeWatchSeconds: true,
          maxPositionSeconds: true,
          lastPositionSeconds: true,
        },
      }),
      this.prisma.lessonProgress.findMany({
        where: { courseId },
        select: {
          userId: true,
          lessonStableKey: true,
          watchedSeconds: true,
          isCompleted: true,
          progressPercent: true,
        },
      }),
    ]);

    const viewerSet = new Set<string>();
    let meaningfulWatchSeconds = 0;
    for (const s of sessions) {
      if (s.activeWatchSeconds > 0) {
        viewerSet.add(s.userId);
        meaningfulWatchSeconds += s.activeWatchSeconds;
      }
    }
    for (const p of progressRows) {
      if (p.watchedSeconds > 0 || p.isCompleted) {
        viewerSet.add(p.userId);
      }
    }

    const uniqueViewers = viewerSet.size;
    const averageWatchSeconds =
      uniqueViewers > 0 ? Math.round(meaningfulWatchSeconds / uniqueViewers) : 0;

    const lessonAnalytics = lessons.map((les) => {
      const lesSessions = sessions.filter(
        (s) => s.lessonId === les.id || (les.videoAssetId && s.videoAssetId === les.videoAssetId),
      );
      const lesProgress = progressRows.filter((p) => p.lessonStableKey === les.stableKey);
      const lesViewers = new Set<string>([
        ...lesSessions.filter((s) => s.activeWatchSeconds > 0).map((s) => s.userId),
        ...lesProgress.filter((p) => p.watchedSeconds > 0 || p.isCompleted).map((p) => p.userId),
      ]);
      const lesWatchSeconds = lesSessions.reduce((acc, s) => acc + s.activeWatchSeconds, 0);
      const minutes = new Map<number, number>();
      const finished = new Set(lesProgress.filter(row => row.isCompleted).map(row => row.userId));
      for (const row of lesSessions) {
        if (row.lessonId !== les.id || row.activeWatchSeconds < 1 || finished.has(row.userId) ||
            row.lastPositionSeconds <= 0 || row.lastPositionSeconds >= les.durationSeconds) continue;
        const minute = Math.floor(row.lastPositionSeconds / 60);
        minutes.set(minute, (minutes.get(minute) ?? 0) + 1);
      }
      const mostFrequent = Array.from(minutes).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      const completionCount = lesProgress.filter((p) => p.isCompleted).length;
      const completionRatePercent =
        lesViewers.size > 0 ? Math.round((completionCount / lesViewers.size) * 100) : 0;

      return {
        lessonId: les.id,
        lastPosition: mostFrequent ? { minute: mostFrequent[0], sessions: mostFrequent[1] } : null,
        stableKey: les.stableKey,
        titleAr: les.titleAr,
        durationSeconds: les.durationSeconds,
        uniqueViewers: lesViewers.size,
        meaningfulWatchSeconds: lesWatchSeconds,
        completionCount,
        completionRatePercent,
      };
    });

    const totalCompletions = lessonAnalytics.reduce((acc, l) => acc + l.completionCount, 0);
    const possibleCompletions = Math.max(1, uniqueViewers * Math.max(1, lessons.length));
    const completionRatePercent =
      uniqueViewers > 0 ? Math.min(100, Math.round((totalCompletions / possibleCompletions) * 100)) : 0;

    return {
      uniqueViewers,
      meaningfulWatchSeconds,
      averageWatchSeconds,
      completionRatePercent,
      lessonAnalytics,
    };
  }

  // ---- Captions (Strictly Timed WebVTT Subtitles — Zero Searchable Transcripts) ----

  async listVideoCaptions(actor: AuthenticatedContextUser, videoAssetId: string) {
    await this.assertStaffOwnsOrManagesVideo(actor, videoAssetId);
    return this.prisma.videoCaptionTrack.findMany({
      where: { videoAssetId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async uploadManualWebVttCaption(
    actor: AuthenticatedContextUser,
    videoAssetId: string,
    rawBody: unknown,
  ) {
    await this.assertStaffOwnsOrManagesVideo(actor, videoAssetId);
    const parsed = captionUploadSchema.parse(rawBody);
    const vttCheck = validateAndNormalizeWebVtt(parsed.vttContent);
    if (!vttCheck.valid) {
      throw new BadRequestException(vttCheck.errorAr || 'ملف WebVTT غير صالح');
    }

    await this.storage.ensureDirectories();
    const safeLang = parsed.language.toLowerCase();
    const relKey = `${videoAssetId}/${safeLang}.vtt`;
    const absFile = this.storage.resolveSafeSubpath(this.storage.captionsDir, relKey);
    await fs.mkdir(path.dirname(absFile), { recursive: true });
    await fs.writeFile(absFile, vttCheck.normalizedVtt, 'utf8');

    const saved = await this.prisma.$transaction(async (tx) => {
      if (parsed.isDefault) {
        await tx.videoCaptionTrack.updateMany({
          where: { videoAssetId },
          data: { isDefault: false },
        });
      }
      return tx.videoCaptionTrack.upsert({
        where: {
          videoAssetId_language: {
            videoAssetId,
            language: safeLang,
          },
        },
        update: {
          labelAr: parsed.labelAr,
          source: 'MANUAL',
          status: 'READY',
          storageKey: relKey,
          cueCount: vttCheck.cueCount,
          isDefault: parsed.isDefault ?? false,
          isPublished: parsed.isPublished ?? true,
          errorMessageAr: null,
          updatedById: actor.id,
          generatedAt: new Date(),
        },
        create: {
          videoAssetId,
          language: safeLang,
          labelAr: parsed.labelAr,
          source: 'MANUAL',
          status: 'READY',
          storageKey: relKey,
          cueCount: vttCheck.cueCount,
          isDefault: parsed.isDefault ?? false,
          isPublished: parsed.isPublished ?? true,
          updatedById: actor.id,
          generatedAt: new Date(),
        },
      });
    });

    return saved;
  }

  async deleteVideoCaption(
    actor: AuthenticatedContextUser,
    videoAssetId: string,
    language: string,
  ) {
    await this.assertStaffOwnsOrManagesVideo(actor, videoAssetId);
    const safeLang = language.trim().toLowerCase();
    const existing = await this.prisma.videoCaptionTrack.findUnique({
      where: { videoAssetId_language: { videoAssetId, language: safeLang } },
    });
    if (!existing) {
      throw new NotFoundException('مسار الترجمة غير موجود');
    }
    if (existing.storageKey) {
      const absFile = this.storage.resolveSafeSubpath(
        this.storage.captionsDir,
        existing.storageKey,
      );
      await fs.rm(absFile, { force: true }).catch(() => {});
    }
    await this.prisma.videoCaptionTrack.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id, language: safeLang };
  }

  async enqueueAutoCaptionGeneration(
    actor: AuthenticatedContextUser,
    videoAssetId: string,
    rawBody: unknown,
  ) {
    await this.assertStaffOwnsOrManagesVideo(actor, videoAssetId);
    const parsed = captionAutoGenerateSchema.parse(rawBody ?? {});
    const safeLang = parsed.language.toLowerCase();
    const hasLocalEngine = Boolean((process.env.ASR_WHISPER_CLI_PATH || '').trim());

    const blockedImmediately = !hasLocalEngine && !this.captionsQueue;
    const blockedMsg =
      'التوليد التلقائي للترجمة متوقف حالياً (BLOCKED): لا يوجد محرك تفريغ صوتي محلي (Whisper CLI) مضبوط في ASR_WHISPER_CLI_PATH حفاظاً على خصوصية المحاضرات وعدم إرسالها لأي خدمة خارجية. يمكنك رفع أو تحرير ملف WebVTT يدوياً، أو ضبط المحرك المحلي ثم إعادة المحاولة.';

    const track = await this.prisma.videoCaptionTrack.upsert({
      where: {
        videoAssetId_language: {
          videoAssetId,
          language: safeLang,
        },
      },
      update: {
        labelAr: parsed.labelAr,
        source: 'AUTO',
        status: blockedImmediately ? 'BLOCKED' : 'PENDING',
        errorMessageAr: blockedImmediately ? blockedMsg : null,
        updatedById: actor.id,
      },
      create: {
        videoAssetId,
        language: safeLang,
        labelAr: parsed.labelAr,
        source: 'AUTO',
        status: blockedImmediately ? 'BLOCKED' : 'PENDING',
        errorMessageAr: blockedImmediately ? blockedMsg : null,
        updatedById: actor.id,
      },
    });

    if (this.captionsQueue) {
      const job = await this.captionsQueue.add(
        'generate-vtt',
        { captionTrackId: track.id, videoAssetId },
        { attempts: 2, backoff: { type: 'exponential', delay: 5000 } },
      );
      return this.prisma.videoCaptionTrack.update({
        where: { id: track.id },
        data: { jobId: String(job.id) },
      });
    }

    return track;
  }

  async resolveAuthorizedCaptionFile(params: {
    rawSession?: string;
    videoAssetId: string;
    langFilename: string;
    token?: string;
    originHeader?: string;
    refererHeader?: string;
  }): Promise<{ absFile: string; relKey: string }> {
    this.assertAllowedStreamOrigin(params.originHeader, params.refererHeader);
    if (!params.token) {
      throw new UnauthorizedException('رمز صلاحية ملف الترجمة مفقود');
    }
    const payload = this.storage.verifyPlaybackToken(params.token);
    if (!payload || payload.videoAssetId !== params.videoAssetId) {
      throw new UnauthorizedException('رمز صلاحية ملف الترجمة غير صالح أو منتهي');
    }
    await this.assertPlaybackSessionAlive(payload, params.rawSession);

    const lang = params.langFilename.replace(/\.vtt$/i, '').trim().toLowerCase();
    if (payload.lessonId && payload.kind !== 'intro' && captionLanguage.safeParse(lang).success) {
      const lesson = await this.prisma.lesson.findUnique({ where: { id: payload.lessonId },
        select: { stableKey: true, videoAssetId: true, section: { select: { courseVersion: { select: { courseId: true } } } } } });
      if (!lesson || lesson.videoAssetId !== params.videoAssetId) throw new NotFoundException('الدرس غير متاح');
      const scoped = this.captionLocation(params.videoAssetId, lesson.section.courseVersion.courseId, lesson.stableKey, lang);
      if (fsSync.existsSync(scoped.absFile)) return scoped;
    }
    const track = await this.prisma.videoCaptionTrack.findUnique({
      where: {
        videoAssetId_language: {
          videoAssetId: params.videoAssetId,
          language: lang,
        },
      },
    });
    if (!track || track.status !== 'READY' || !track.isPublished || !track.storageKey) {
      throw new NotFoundException('ملف الترجمة غير متاح');
    }

    const absFile = this.storage.resolveSafeSubpath(this.storage.captionsDir, track.storageKey);
    if (!fsSync.existsSync(absFile)) {
      throw new NotFoundException('ملف الترجمة غير موجود على وحدة التخزين');
    }
    return { absFile, relKey: track.storageKey };
  }

  // ---- Download Control (VideoAsset) ----

  async updateVideoDownloadPolicy(
    actor: AuthenticatedContextUser,
    videoAssetId: string,
    rawBody: unknown,
  ) {
    await this.assertStaffOwnsOrManagesVideo(actor, videoAssetId);
    const parsed = videoDownloadPolicySchema.parse(rawBody);
    if (parsed.isDownloadable) throw new ForbiddenException('تحميل ملفات الفيديو الأصلية مغلق على المنصة');
    return this.prisma.videoAsset.update({
      where: { id: videoAssetId },
      data: { isDownloadable: parsed.isDownloadable },
      select: { id: true, titleAr: true, isDownloadable: true },
    });
  }
}
