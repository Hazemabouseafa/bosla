import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { PrismaService } from '../../core/prisma.service';
import { RedisService } from '../../core/redis.service';
import { MediaStorageService } from '../video/media-storage.service';

@ApiTags('Health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
  ) {}

  private async evaluateReadiness() {
    let dbOk = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }

    const [redisPing, queueStats] = await Promise.all([
      this.redis.ping(),
      this.redis.getQueueStats().catch(() => ({
        mode: 'redis' as const,
        waiting: 0,
        active: 0,
        completed: 0,
        failed: 0,
      })),
    ]);

    const ready = dbOk && redisPing.ok;
    return {
      ready,
      body: {
        status: ready ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
        services: {
          postgres: dbOk ? 'up' : 'down',
          redis: redisPing.ok ? 'up' : 'down',
          mediaRootConfigured: Boolean(this.storage.mediaRoot),
        },
        queue: queueStats,
      },
    };
  }

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check (returns 200 when API process is responsive)' })
  liveness() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Dependency readiness check (returns 503 when PostgreSQL or Redis is down)' })
  async readiness(@Res() res: Response) {
    const result = await this.evaluateReadiness();
    return res
      .status(result.ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json(result.body);
  }

  @Get()
  @ApiOperation({ summary: 'System health check (PostgreSQL, Redis, Media storage — returns 503 when degraded)' })
  async check(@Res() res: Response) {
    const result = await this.evaluateReadiness();
    return res
      .status(result.ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json(result.body);
  }
}
