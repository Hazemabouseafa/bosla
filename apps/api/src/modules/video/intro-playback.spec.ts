import { ForbiddenException } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { MediaStorageService } from './media-storage.service';
import { VideoService } from './video.service';

describe('Course Intro Stream Authorization (Unit)', () => {
  const tempRoots: string[] = [];

  afterAll(async () => {
    for (const dir of tempRoots) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });

  async function buildHarness(overrides: {
    course?: any;
    accessAllowed?: boolean;
    roles?: string[];
  }) {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bosla-intro-unit-'));
    tempRoots.push(tmpDir);
    process.env.MEDIA_ROOT = tmpDir;
    process.env.PLAYBACK_TOKEN_SECRET = 'bosla_unit_playback_secret_64_characters_minimum_required_val';

    const storage = new MediaStorageService();
    await storage.ensureDirectories();
    await fs.mkdir(path.join(storage.hlsDir, 'va-published'), { recursive: true });
    await fs.writeFile(
      path.join(storage.hlsDir, 'va-published', 'master.m3u8'),
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n480p/index.m3u8\n',
    );
    await fs.mkdir(path.join(storage.hlsDir, 'va-draft'), { recursive: true });
    await fs.writeFile(
      path.join(storage.hlsDir, 'va-draft', 'master.m3u8'),
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n480p/index.m3u8\n',
    );

    const prisma: any = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'student-1',
          role: 'STUDENT',
          status: 'ACTIVE',
        }),
      },
      course: {
        findUnique: vi.fn().mockResolvedValue(overrides.course),
      },
      userRoleAssignment: {
        findMany: vi.fn().mockResolvedValue(
          (overrides.roles ?? ['STUDENT']).map((code) => ({ role: { code } })),
        ),
      },
      roleDefinition: {
        findUnique: vi.fn().mockResolvedValue({ permissions: [] }),
      },
      videoPlaybackLog: {
        create: vi.fn().mockResolvedValue({ id: 'log-1' }),
      },
    };

    const membership: any = {
      isUserAssignedInstructorForCourse: vi.fn().mockResolvedValue(false),
      checkCourseAccessForUser: vi.fn().mockResolvedValue({
        allowed: overrides.accessAllowed ?? false,
        reason: overrides.accessAllowed ? 'ENROLLED' : 'PAYMENT_REQUIRED',
      }),
    };

    const captionsAnalytics: any = {
      assertAllowedStreamOrigin: vi.fn(),
      assertPlaybackSessionAlive: vi.fn().mockResolvedValue(undefined),
    };

    const service = new VideoService(
      prisma,
      {} as any,
      storage,
      membership,
      {} as any,
      captionsAnalytics,
    );

    return { service, storage, membership };
  }

  it('selects the draft intro only for authorized staff when explicitly requested', async () => {
    const { service } = await buildHarness({
      accessAllowed: true,
      course: {
        id: 'course-1',
        instructorId: 'owner-1',
        status: 'PUBLISHED',
        publishedVersionId: 'published',
        publishedVersion: { introVideo: { id: 'va-published', status: 'READY', hlsMasterPath: 'va-published/master.m3u8' } },
        draftVersion: { introVideo: { id: 'va-draft', status: 'READY', hlsMasterPath: 'va-draft/master.m3u8' } },
      },
    });

    await expect(service.getCourseIntroPlaybackReadiness({
      courseId: 'course-1', userId: 'owner-1', draftPreview: true,
    })).resolves.toMatchObject({ videoAssetId: 'va-draft', readyForPlayback: true });
    await expect(service.getCourseIntroPlaybackReadiness({
      courseId: 'course-1', userId: 'student-1',
    })).resolves.toMatchObject({ videoAssetId: 'va-published', readyForPlayback: true });
    await expect(service.getCourseIntroPlaybackReadiness({
      courseId: 'course-1', userId: 'student-1', draftPreview: true,
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows active published intro stream for entitled student and rewrites manifest token', async () => {
    const { service, storage, membership } = await buildHarness({
      accessAllowed: true,
      course: {
        id: 'course-1',
        instructorId: 'inst-1',
        status: 'PUBLISHED',
        publishedVersionId: 'ver-pub',
        publishedVersion: { id: 'ver-pub', introVideoId: 'va-published' },
        draftVersion: { id: 'ver-draft', introVideoId: 'va-draft' },
      },
    });

    const token = storage.signPlaybackToken({
      userId: 'student-1',
      videoAssetId: 'va-published',
      kind: 'intro',
      courseId: 'course-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });

    const res = await service.authorizeAndResolveStream({
      videoAssetId: 'va-published',
      assetPath: 'master.m3u8',
      token,
    });

    expect(res.kind).toBe('manifest');
    expect((res as any).content).toContain(`480p/index.m3u8?token=${encodeURIComponent(token)}`);
    expect(membership.checkCourseAccessForUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'student-1',
        courseId: 'course-1',
        isLessonFreePreview: false,
      }),
    );
  });

  it('rejects student attempting to stream draftVersion.introVideoId or unentitled course intro', async () => {
    const { service, storage } = await buildHarness({
      accessAllowed: true,
      course: {
        id: 'course-1',
        instructorId: 'inst-1',
        status: 'PUBLISHED',
        publishedVersionId: 'ver-pub',
        publishedVersion: { id: 'ver-pub', introVideoId: 'va-published' },
        draftVersion: { id: 'ver-draft', introVideoId: 'va-draft' },
      },
    });

    // Attempt 1: Draft intro video ID with valid signed token must be rejected for student
    const draftToken = storage.signPlaybackToken({
      userId: 'student-1',
      videoAssetId: 'va-draft',
      kind: 'intro',
      courseId: 'course-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    await expect(
      service.authorizeAndResolveStream({
        videoAssetId: 'va-draft',
        assetPath: 'master.m3u8',
        token: draftToken,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Attempt 2: Unentitled student trying to stream published intro
    const unentitled = await buildHarness({
      accessAllowed: false,
      course: {
        id: 'course-1',
        instructorId: 'inst-1',
        status: 'PUBLISHED',
        publishedVersionId: 'ver-pub',
        publishedVersion: { id: 'ver-pub', introVideoId: 'va-published' },
        draftVersion: null,
      },
    });
    const pubToken = unentitled.storage.signPlaybackToken({
      userId: 'student-1',
      videoAssetId: 'va-published',
      kind: 'intro',
      courseId: 'course-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    await expect(
      unentitled.service.authorizeAndResolveStream({
        videoAssetId: 'va-published',
        assetPath: 'master.m3u8',
        token: pubToken,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects visitor tokens for course intros and rejects lesson tokens missing lessonId', async () => {
    const { service, storage } = await buildHarness({
      accessAllowed: true,
      course: {
        id: 'course-1',
        instructorId: 'inst-1',
        status: 'PUBLISHED',
        publishedVersionId: 'ver-pub',
        publishedVersion: { id: 'ver-pub', introVideoId: 'va-published' },
        draftVersion: null,
      },
    });

    const visitorToken = storage.signPlaybackToken({
      userId: 'visitor',
      videoAssetId: 'va-published',
      kind: 'intro',
      courseId: 'course-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    await expect(
      service.authorizeAndResolveStream({
        videoAssetId: 'va-published',
        assetPath: 'master.m3u8',
        token: visitorToken,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const incompleteLessonToken = storage.signPlaybackToken({
      userId: 'student-1',
      videoAssetId: 'va-published',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    await expect(
      service.authorizeAndResolveStream({
        videoAssetId: 'va-published',
        assetPath: 'master.m3u8',
        token: incompleteLessonToken,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
