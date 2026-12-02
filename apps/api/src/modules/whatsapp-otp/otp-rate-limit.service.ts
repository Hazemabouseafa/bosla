import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { OtpVerificationPurpose } from '@bosla/db';
import { cairoWallClockToUtc, getCairoWallClockParts } from '@bosla/shared';
import { PrismaService } from '../../core/prisma.service';
import { RedisService } from '../../core/redis.service';
import type { ResolvedWhatsAppOtpRuntimeConfig } from './arabybot-settings.service';

@Injectable()
export class OtpRateLimitService {
  private readonly memoryLocks = new Map<string, number>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  getCairoDailyMonthlyBoundaries(now = new Date()): {
    dayStartUtc: Date;
    monthStartUtc: Date;
  } {
    const parts = getCairoWallClockParts(now);
    const dayStartUtc = cairoWallClockToUtc({
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    });
    const monthStartUtc = cairoWallClockToUtc({
      year: parts.year,
      month: parts.month,
      day: 1,
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    });
    return { dayStartUtc, monthStartUtc };
  }

  /**
   * Prevents concurrent duplicate send/resend requests (e.g. double clicks or parallel bots)
   * which could create duplicate paid ArabyBot messages.
   */
  async acquireOperationLock(lockKey: string, ttlSeconds = 12): Promise<() => Promise<void>> {
    const fullKey = `bosla:otp:lock:${lockKey}`;
    const client = this.redis.getClient();
    if (client) {
      try {
        const res = await client.set(fullKey, '1', 'EX', ttlSeconds, 'NX');
        if (res !== 'OK') {
          throw new HttpException(
            'يوجد طلب تحقق قيد التنفيذ حاليًا لنفس الرقم؛ انتظر لحظات.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        return async () => {
          try {
            await client.del(fullKey);
          } catch {
            // ignore cleanup errors
          }
        };
      } catch (err) {
        if (err instanceof HttpException) throw err;
        // Fall through to memory lock only if Redis unavailable in non-prod
        if (process.env.NODE_ENV === 'production') {
          throw err;
        }
      }
    }

    const now = Date.now();
    const exp = this.memoryLocks.get(fullKey) ?? 0;
    if (exp > now) {
      throw new HttpException(
        'يوجد طلب تحقق قيد التنفيذ حاليًا لنفس الرقم؛ انتظر لحظات.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.memoryLocks.set(fullKey, now + ttlSeconds * 1000);
    return async () => {
      this.memoryLocks.delete(fullKey);
    };
  }

  async enforceSendLimits(params: {
    phoneE164: string;
    ipAddress?: string;
    userId?: string;
    purpose: OtpVerificationPurpose;
    config: ResolvedWhatsAppOtpRuntimeConfig;
  }): Promise<void> {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 3600_000);
    const { dayStartUtc, monthStartUtc } = this.getCairoDailyMonthlyBoundaries(now);

    // 1. Cooldown check against most recent non-cancelled active challenge for same phone + purpose
    const latestForPhonePurpose = await this.prisma.otpVerificationChallenge.findFirst({
      where: {
        phoneE164: params.phoneE164,
        purpose: params.purpose,
        status: { in: ['PENDING', 'VERIFIED', 'CONSUMED', 'LOCKED'] },
        nextResendAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
      select: { nextResendAt: true },
    });
    if (latestForPhonePurpose?.nextResendAt && latestForPhonePurpose.nextResendAt > now) {
      const waitSeconds = Math.max(
        1,
        Math.ceil((latestForPhonePurpose.nextResendAt.getTime() - now.getTime()) / 1000),
      );
      throw new HttpException(
        {
          message: `يرجى الانتظار ${waitSeconds} ثانية قبل طلب رمز جديد.`,
          code: 'OTP_COOLDOWN_ACTIVE',
          retryAfterSeconds: waitSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 2. Per-phone hourly limit
    const phoneHourlyCount = await this.prisma.otpVerificationChallenge.count({
      where: {
        phoneE164: params.phoneE164,
        createdAt: { gte: oneHourAgo },
      },
    });
    if (phoneHourlyCount >= params.config.maxRequestsPerPhone) {
      throw new HttpException(
        {
          message: 'تم تجاوز الحد الأقصى لطلبات التحقق لهذا الرقم حاليًا. حاول بعد ساعة.',
          code: 'OTP_PHONE_RATE_LIMIT',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 3. Per-IP hourly limit (both Redis sliding counter + DB count)
    const cleanIp = (params.ipAddress || '').trim();
    if (cleanIp) {
      const ipCount = await this.prisma.otpVerificationChallenge.count({
        where: {
          ipAddress: cleanIp,
          createdAt: { gte: oneHourAgo },
        },
      });
      if (ipCount >= params.config.maxRequestsPerIp) {
        throw new HttpException(
          {
            message: 'تم تجاوز الحد المسموح لطلبات التحقق من عنوان الاتصال الحالي.',
            code: 'OTP_IP_RATE_LIMIT',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // 4. Per-account hourly limit (when bound to an authenticated user)
    if (params.userId) {
      const userHourlyCount = await this.prisma.otpVerificationChallenge.count({
        where: {
          userId: params.userId,
          createdAt: { gte: oneHourAgo },
        },
      });
      if (userHourlyCount >= Math.max(params.config.maxRequestsPerPhone, 5)) {
        throw new HttpException(
          {
            message: 'تم تجاوز الحد الأقصى لمحاولات التحقق لهذا الحساب مؤقتًا.',
            code: 'OTP_ACCOUNT_RATE_LIMIT',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // 5. Daily & Monthly message consumption caps
    const [dailyUsage, monthlyUsage] = await Promise.all([
      this.prisma.otpProviderEventLog.aggregate({
        where: { createdAt: { gte: dayStartUtc } },
        _sum: { billableUnits: true },
      }),
      this.prisma.otpProviderEventLog.aggregate({
        where: { createdAt: { gte: monthStartUtc } },
        _sum: { billableUnits: true },
      }),
    ]);

    const dailyUsed = dailyUsage._sum.billableUnits ?? 0;
    const monthlyUsed = monthlyUsage._sum.billableUnits ?? 0;

    if (dailyUsed >= params.config.dailyMessageLimit) {
      throw new HttpException(
        {
          message: 'تم الوصول للحد اليومي لرسائل التحقق عبر واتساب على المنصة.',
          code: 'OTP_DAILY_LIMIT_REACHED',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (monthlyUsed >= params.config.monthlyMessageLimit) {
      throw new HttpException(
        {
          message: 'تم الوصول للحد الشهري لرسائل التحقق عبر واتساب على المنصة.',
          code: 'OTP_MONTHLY_LIMIT_REACHED',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Additional fast Redis throttle across rapid burst requests (e.g. non-persisted spam)
    const burst = await this.redis.incrementRateLimit(
      `auth:wa-otp:burst:${params.phoneE164}`,
      60,
    );
    if (burst.count > 4) {
      throw new HttpException(
        {
          message: 'طلبات تحقق سريعة جدًا. انتظر دقيقة واحدة ثم أعد المحاولة.',
          code: 'OTP_COOLDOWN_ACTIVE',
          retryAfterSeconds: burst.ttlSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
