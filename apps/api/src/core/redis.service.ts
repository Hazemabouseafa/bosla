import type { NotificationType } from '@bosla/shared';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

export const VIDEO_TRANSCODE_QUEUE = 'bosla-video-transcode';
export const COMMUNITY_NOTIFICATION_QUEUE = 'bosla-community-notifications';

export interface VideoTranscodeJobPayload {
  videoAssetId: string;
  sourcePath: string;
  instructorId: string;
}

export interface CommunityNotificationJobPayload {
  userId: string;
  type: NotificationType;
  titleAr: string;
  titleEn?: string | null;
  bodyAr: string;
  bodyEn?: string | null;
  actionUrl: string;
  dedupKey: string;
  courseId?: string | null;
  postId?: string | null;
  commentId?: string | null;
  lessonId?: string | null;
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private transcodeQueue: Queue<VideoTranscodeJobPayload> | null = null;
  private notificationQueue: Queue<{ items: CommunityNotificationJobPayload[] }> | null = null;
  private readonly memoryCounters = new Map<string, { count: number; expiresAt: number }>();
  private readonly memoryNonces = new Map<string, number>();

  get isInMemoryFallback(): boolean {
    return process.env.ALLOW_INMEMORY_REDIS === 'true' && !this.client;
  }

  getClient(): Redis | null {
    if (this.client) return this.client;
    if (process.env.ALLOW_INMEMORY_REDIS === 'true') {
      return null;
    }
    const url = process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = new Redis(url, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    this.client.on('error', (err) => {
      this.logger.warn(`Redis error: ${err.message}`);
    });
    return this.client;
  }

  async ping(): Promise<{ ok: boolean; mode: 'redis' | 'memory-fallback' }> {
    const client = this.getClient();
    if (!client) {
      return { ok: true, mode: 'memory-fallback' };
    }
    try {
      const res = await client.ping();
      return { ok: res === 'PONG', mode: 'redis' };
    } catch {
      return { ok: false, mode: 'redis' };
    }
  }

  /**
   * Sliding-window rate limiter used for recovery codes, auth attempts, and lead submissions.
   */
  async incrementRateLimit(
    key: string,
    windowSeconds: number,
  ): Promise<{ count: number; ttlSeconds: number }> {
    const client = this.getClient();
    if (client) {
      try {
        const count = await client.incr(key);
        if (count === 1) {
          await client.expire(key, windowSeconds);
        }
        const ttl = await client.ttl(key);
        return { count, ttlSeconds: ttl > 0 ? ttl : windowSeconds };
      } catch {
        // Fall through to process-local counter only if explicitly permitted
        if (process.env.NODE_ENV === 'production') {
          throw new Error('Redis unavailable for security rate limiting');
        }
      }
    }

    const now = Date.now();
    const existing = this.memoryCounters.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.memoryCounters.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
      return { count: 1, ttlSeconds: windowSeconds };
    }
    existing.count += 1;
    return {
      count: existing.count,
      ttlSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
    };
  }

  async setOAuthNonce(nonce: string, ttlSeconds = 600): Promise<void> {
    const key = `auth:oauth:nonce:${nonce}`;
    const client = this.getClient();
    if (client) {
      try {
        await client.set(key, '1', 'EX', ttlSeconds);
        return;
      } catch {
        if (process.env.NODE_ENV === 'production') {
          throw new Error('Redis unavailable for OAuth nonce state tracking');
        }
      }
    }
    this.memoryNonces.set(key, Date.now() + ttlSeconds * 1000);
  }

  async consumeOAuthNonce(nonce: string): Promise<boolean> {
    const key = `auth:oauth:nonce:${nonce}`;
    const client = this.getClient();
    if (client) {
      try {
        const res = await client.eval(
          "local v = redis.call('GET', KEYS[1]); if v then redis.call('DEL', KEYS[1]); return 1; end; return 0;",
          1,
          key,
        );
        return Number(res) === 1;
      } catch {
        if (process.env.NODE_ENV === 'production') {
          throw new Error('Redis unavailable for OAuth nonce consumption');
        }
      }
    }
    const exp = this.memoryNonces.get(key);
    this.memoryNonces.delete(key);
    return Boolean(exp && exp > Date.now());
  }

  async enqueueVideoTranscode(payload: VideoTranscodeJobPayload): Promise<string | null> {
    if (process.env.ALLOW_INMEMORY_REDIS === 'true') {
      return `local-queued-${payload.videoAssetId}`;
    }
    if (!this.transcodeQueue) {
      const url = process.env.REDIS_URL || 'redis://localhost:6379';
      this.transcodeQueue = new Queue<VideoTranscodeJobPayload>(VIDEO_TRANSCODE_QUEUE, {
        connection: { url },
      });
    }
    const dedupJobId = `transcode-${payload.videoAssetId}`;
    const existing = await this.transcodeQueue.getJob(dedupJobId).catch(() => null);
    if (existing) {
      const state = await existing.getState().catch(() => 'unknown');
      if (state === 'waiting' || state === 'active' || state === 'delayed' || state === 'prioritized') {
        return existing.id ?? dedupJobId;
      }
      await existing.remove().catch(() => {});
    }

    const job = await this.transcodeQueue.add('transcode', payload, {
      jobId: dedupJobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    });
    return job.id ?? dedupJobId;
  }

  async getQueueStats(): Promise<{
    mode: 'redis' | 'memory-fallback';
    waiting: number;
    active: number;
    completed: number;
    failed: number;
  }> {
    if (process.env.ALLOW_INMEMORY_REDIS === 'true') {
      return { mode: 'memory-fallback', waiting: 0, active: 0, completed: 0, failed: 0 };
    }
    if (!this.transcodeQueue) {
      const url = process.env.REDIS_URL || 'redis://localhost:6379';
      this.transcodeQueue = new Queue<VideoTranscodeJobPayload>(VIDEO_TRANSCODE_QUEUE, {
        connection: { url },
      });
    }
    const counts = await this.transcodeQueue.getJobCounts(
      'waiting',
      'active',
      'completed',
      'failed',
    );
    return {
      mode: 'redis',
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
    };
  }

  async enqueueCommunityNotifications(
    items: CommunityNotificationJobPayload[],
  ): Promise<boolean> {
    if (items.length === 0 || process.env.ALLOW_INMEMORY_REDIS === 'true') {
      return false;
    }
    try {
      if (!this.notificationQueue) {
        const url = process.env.REDIS_URL || 'redis://localhost:6379';
        this.notificationQueue = new Queue<{ items: CommunityNotificationJobPayload[] }>(
          COMMUNITY_NOTIFICATION_QUEUE,
          { connection: { url } },
        );
      }
      await this.notificationQueue.add(
        'dispatch',
        { items },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 200,
          removeOnFail: 200,
        },
      );
      return true;
    } catch (err: any) {
      this.logger.warn(`Notification queue fallback to inline DB write: ${err?.message}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.transcodeQueue) {
      await this.transcodeQueue.close();
    }
    if (this.notificationQueue) {
      await this.notificationQueue.close();
    }
    if (this.client) {
      await this.client.quit();
    }
  }
}
