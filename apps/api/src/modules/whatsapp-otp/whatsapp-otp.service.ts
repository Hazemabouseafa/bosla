import { securityAlert } from '../../core/security-policy';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { OtpVerificationPurpose, Prisma } from '@bosla/db';
import {
  adminTestResendOtpSchema,
  adminTestSendOtpSchema,
  adminTestVerifyOtpSchema,
  maskPhoneE164,
  normalizeAsciiDigits,
  normalizePhoneToE164,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';
import { ArabyBotSettingsService } from './arabybot-settings.service';
import { OTP_PROVIDER_TOKEN, type OtpProviderPort } from './otp-provider.interface';
import { OtpRateLimitService } from './otp-rate-limit.service';

export interface IssueOtpChallengeParams {
  phoneE164: string;
  purpose: OtpVerificationPurpose;
  userId?: string;
  sessionId?: string;
  registrationSessionId?: string;
  lang?: 'ar' | 'en';
  ipAddress?: string;
  userAgent?: string;
  allowWhileDisabled?: boolean;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface IssuedOtpChallengeDto {
  challengeId: string;
  challengeToken: string;
  maskedPhone: string;
  purpose: OtpVerificationPurpose;
  codeLength: number;
  expiresAt: string;
  expiresInSeconds: number;
  nextResendAt: string;
  resendCooldownSeconds: number;
  maxVerifyAttempts: number;
  maxResendAttempts: number;
}

@Injectable()
export class WhatsAppOtpService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ArabyBotSettingsService) private readonly settings: ArabyBotSettingsService,
    @Inject(OtpRateLimitService) private readonly rateLimit: OtpRateLimitService,
    @Inject(OTP_PROVIDER_TOKEN) private readonly provider: OtpProviderPort,
  ) {}

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw, 'utf8').digest('hex');
  }

  private async getConfiguredProviderCredentials(options?: { allowWhenDisabled?: boolean }) {
    const rt = await this.settings.resolveRuntimeConfig();
    if (!rt.apiPublicKey) {
      await securityAlert(this.prisma, 'otp');
      throw new ServiceUnavailableException({
        message: 'خدمة التحقق عبر واتساب غير مهيأة حاليًا من قبل الإدارة.',
        code: 'WHATSAPP_OTP_NOT_CONFIGURED',
      });
    }
    if (!rt.isEnabled && !options?.allowWhenDisabled) {
      throw new ServiceUnavailableException({
        message: 'خدمة التحقق عبر واتساب معطلة حاليًا.',
        code: 'WHATSAPP_OTP_DISABLED',
      });
    }
    if (rt.hmacEnabled && !rt.apiSecretKey) {
      await securityAlert(this.prisma, 'otp');
      throw new ServiceUnavailableException({
        message: 'إعدادات التوقيع الأمني للتحقق عبر واتساب غير مكتملة.',
        code: 'WHATSAPP_OTP_MISCONFIGURED',
      });
    }
    return rt;
  }

  async issueChallenge(params: IssueOtpChallengeParams): Promise<IssuedOtpChallengeDto> {
    const rt = await this.getConfiguredProviderCredentials({
      allowWhenDisabled: params.allowWhileDisabled,
    });

    const unlock = await this.rateLimit.acquireOperationLock(
      `send:${params.purpose}:${params.phoneE164}`,
      12,
    );

    try {
      await this.rateLimit.enforceSendLimits({
        phoneE164: params.phoneE164,
        ipAddress: params.ipAddress,
        userId: params.userId,
        purpose: params.purpose,
        config: rt,
      });

      const challengeToken = randomBytes(32).toString('base64url');
      const challengeTokenHash = this.hashToken(challengeToken);
      const maskedPhone = maskPhoneE164(params.phoneE164);
      const effectiveLang = params.lang || rt.defaultLang;
      const now = new Date();
      const provisionalExpiresAt = new Date(now.getTime() + rt.expirySeconds * 1000);
      const nextResendAt = new Date(now.getTime() + rt.resendCooldownSeconds * 1000);

      // Cancel any older open challenges for exact same owner + purpose to preserve single active challenge
      await this.prisma.otpVerificationChallenge.updateMany({
        where: {
          phoneE164: params.phoneE164,
          purpose: params.purpose,
          status: 'PENDING',
          ...(params.userId ? { userId: params.userId } : {}),
          ...(params.registrationSessionId
            ? { registrationSessionId: params.registrationSessionId }
            : {}),
        },
        data: { status: 'CANCELLED' },
      });

      const challenge = await this.prisma.otpVerificationChallenge.create({
        data: {
          challengeTokenHash,
          purpose: params.purpose,
          status: 'PENDING',
          userId: params.userId ?? null,
          sessionId: params.sessionId ?? null,
          registrationSessionId: params.registrationSessionId ?? null,
          phoneE164: params.phoneE164,
          maskedPhone,
          lang: effectiveLang,
          codeLength: rt.otpLength,
          expirySeconds: rt.expirySeconds,
          expiresAt: provisionalExpiresAt,
          nextResendAt,
          maxVerifyAttempts: rt.maxVerifyAttempts,
          maxResendAttempts: rt.maxResendAttempts,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent ?? null,
          metadata: (params.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });

      const sendResult = await this.provider.sendOtp(
        {
          apiPublicKey: rt.apiPublicKey,
          apiSecretKey: rt.apiSecretKey || undefined,
          hmacEnabled: rt.hmacEnabled,
          timeoutMs: rt.timeoutMs,
        },
        {
          phone: params.phoneE164,
          lang: effectiveLang,
          length: rt.otpLength,
          expirySeconds: rt.expirySeconds,
          metadata: {
            purpose: params.purpose,
            challenge_id: challenge.id,
            ...(params.userId ? { user_id: params.userId } : {}),
            ...(params.registrationSessionId
              ? { registration_session_id: params.registrationSessionId }
              : {}),
            ...(params.metadata || {}),
          },
        },
      );

      await this.prisma.otpProviderEventLog.create({
        data: {
          action: 'SEND',
          purpose: params.purpose,
          challengeId: challenge.id,
          providerRequestId: sendResult.requestId ?? null,
          actorUserId: params.userId ?? null,
          maskedPhone,
          success: sendResult.ok,
          httpStatus: sendResult.httpStatus,
          errorCode: sendResult.errorCode ?? null,
          errorMessageAr: sendResult.ok ? null : sendResult.messageAr,
          errorMessageEn: sendResult.ok ? null : sendResult.messageEn,
          latencyMs: sendResult.latencyMs,
          billableUnits: sendResult.ok ? 1 : 0,
          responseSnapshot: sendResult.rawErrorSnapshot as Prisma.InputJsonValue | undefined,
        },
      });

      if (!sendResult.ok || !sendResult.requestId) {
        await securityAlert(this.prisma, 'otp');
        await this.prisma.otpVerificationChallenge.update({
          where: { id: challenge.id },
          data: {
            status: 'FAILED',
            lastErrorCode: sendResult.errorCode ?? 'PROVIDER_ERROR',
            lastErrorMessageAr: sendResult.messageAr,
          },
        });

        await this.audit.log({
          actorId: params.userId ?? null,
          action: 'WHATSAPP_OTP_FAILED',
          entityType: 'OtpVerificationChallenge',
          entityId: challenge.id,
          metadata: {
            purpose: params.purpose,
            maskedPhone,
            errorCode: sendResult.errorCode ?? 'PROVIDER_ERROR',
          },
          ipAddress: params.ipAddress,
        });

        if (sendResult.httpStatus === 422 || sendResult.errorCode === 'invalid_phone') {
          throw new BadRequestException({
            message: sendResult.messageAr,
            code: 'WHATSAPP_OTP_INVALID_PHONE',
          });
        }

        if (sendResult.httpStatus === 429) {
          throw new HttpException(
            {
              message: sendResult.messageAr,
              code: 'OTP_PROVIDER_RATE_LIMIT',
              retryAfterSeconds: sendResult.retryAfterSeconds ?? 60,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        throw new ServiceUnavailableException({
          message: sendResult.messageAr,
          code: 'WHATSAPP_OTP_SEND_FAILED',
        });
      }

      const finalExpiresAt = sendResult.expiresAt ?? provisionalExpiresAt;
      const finalExpiresIn =
        sendResult.expiresInSeconds ??
        Math.max(30, Math.round((finalExpiresAt.getTime() - Date.now()) / 1000));

      await this.prisma.otpVerificationChallenge.update({
        where: { id: challenge.id },
        data: {
          providerRequestId: sendResult.requestId,
          expiresAt: finalExpiresAt,
        },
      });

      await this.audit.log({
        actorId: params.userId ?? null,
        action: 'WHATSAPP_OTP_SENT',
        entityType: 'OtpVerificationChallenge',
        entityId: challenge.id,
        metadata: {
          purpose: params.purpose,
          maskedPhone,
          providerRequestId: sendResult.requestId,
        },
        ipAddress: params.ipAddress,
      });

      return {
        challengeId: challenge.id,
        challengeToken,
        maskedPhone,
        purpose: params.purpose,
        codeLength: rt.otpLength,
        expiresAt: finalExpiresAt.toISOString(),
        expiresInSeconds: finalExpiresIn,
        nextResendAt: nextResendAt.toISOString(),
        resendCooldownSeconds: rt.resendCooldownSeconds,
        maxVerifyAttempts: rt.maxVerifyAttempts,
        maxResendAttempts: rt.maxResendAttempts,
      };
    } finally {
      await unlock();
    }
  }

  async verifyChallenge(params: {
    challengeToken: string;
    code: string;
    expectedPurpose: OtpVerificationPurpose;
    expectedUserId?: string;
    expectedSessionId?: string;
    expectedRegistrationSessionId?: string;
    ipAddress?: string;
    consumeImmediately?: boolean;
    allowWhenDisabled?: boolean;
  }) {
    const cleanCode = normalizeAsciiDigits(params.code).trim();
    const challengeTokenHash = this.hashToken(params.challengeToken);

    const challenge = await this.prisma.otpVerificationChallenge.findUnique({
      where: { challengeTokenHash },
    });

    if (!challenge) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة أو منتهية الصلاحية.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }

    // Strict binding enforcement: purpose, user, session, and registration session must match
    if (challenge.purpose !== params.expectedPurpose) {
      throw new UnauthorizedException({
        message: 'رمز التحقق غير مخصص لهذه العملية.',
        code: 'OTP_PURPOSE_MISMATCH',
      });
    }
    if (params.expectedUserId && challenge.userId !== params.expectedUserId) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق لا تخص هذا الحساب.',
        code: 'OTP_OWNER_MISMATCH',
      });
    }
    if (params.expectedSessionId && challenge.sessionId !== params.expectedSessionId) {
      throw new UnauthorizedException({
        message: 'انتهت مطابقة الجلسة لرمز التحقق.',
        code: 'OTP_SESSION_MISMATCH',
      });
    }
    if (
      params.expectedRegistrationSessionId &&
      challenge.registrationSessionId !== params.expectedRegistrationSessionId
    ) {
      throw new UnauthorizedException({
        message: 'جلسة التسجيل لا تطابق طلب التحقق.',
        code: 'OTP_REGISTRATION_MISMATCH',
      });
    }

    const unlock = await this.rateLimit.acquireOperationLock(`verify:${challenge.id}`, 8);
    try {
      const freshChallenge = await this.prisma.otpVerificationChallenge.findUnique({
        where: { id: challenge.id },
      });
      if (!freshChallenge || freshChallenge.status !== 'PENDING' || freshChallenge.verifiedAt || freshChallenge.consumedAt) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا أو انتهت صلاحيته. اطلب رمزًا جديدًا.',
          code: 'OTP_ALREADY_USED_OR_INACTIVE',
        });
      }

      if (freshChallenge.expiresAt <= new Date()) {
        await this.prisma.otpVerificationChallenge.updateMany({
          where: { id: freshChallenge.id, status: 'PENDING' },
          data: { status: 'EXPIRED' },
        });
        throw new BadRequestException({
          message: 'انتهت صلاحية رمز التحقق. اطلب رمزًا جديدًا.',
          code: 'OTP_EXPIRED',
        });
      }

      if (freshChallenge.verifyAttempts >= freshChallenge.maxVerifyAttempts) {
        await this.prisma.otpVerificationChallenge.updateMany({
          where: { id: freshChallenge.id, status: 'PENDING' },
          data: { status: 'LOCKED' },
        });
        throw new HttpException(
          {
            message: 'تم استنفاد الحد الأقصى لمحاولات التحقق. اطلب رمزًا جديدًا.',
            code: 'OTP_MAX_ATTEMPTS',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (!freshChallenge.providerRequestId) {
        throw new BadRequestException({
          message: 'طلب التحقق غير مكتمل لدى المزود.',
          code: 'OTP_NO_PROVIDER_REQUEST',
        });
      }

      const rt = await this.getConfiguredProviderCredentials({
        allowWhenDisabled: params.allowWhenDisabled,
      });

      const verifyRes = await this.provider.verifyOtp(
        {
          apiPublicKey: rt.apiPublicKey,
          apiSecretKey: rt.apiSecretKey || undefined,
          hmacEnabled: rt.hmacEnabled,
          timeoutMs: rt.timeoutMs,
        },
        {
          requestId: freshChallenge.providerRequestId,
          code: cleanCode,
        },
      );

      await this.prisma.otpProviderEventLog.create({
        data: {
          action: 'VERIFY',
          purpose: freshChallenge.purpose,
          challengeId: freshChallenge.id,
          providerRequestId: freshChallenge.providerRequestId,
          actorUserId: freshChallenge.userId,
          maskedPhone: freshChallenge.maskedPhone,
          success: verifyRes.ok,
          httpStatus: verifyRes.httpStatus,
          errorCode: verifyRes.errorCode ?? null,
          errorMessageAr: verifyRes.ok ? null : verifyRes.messageAr,
          errorMessageEn: verifyRes.ok ? null : verifyRes.messageEn,
          latencyMs: verifyRes.latencyMs,
          billableUnits: 0,
        },
      });

      if (!verifyRes.ok) {
        const isProviderAuthOrOutageError =
          verifyRes.errorCode === 'invalid_key' ||
          verifyRes.errorCode === 'missing_key' ||
          verifyRes.errorCode === 'bad_signature' ||
          verifyRes.errorCode === 'missing_signature' ||
          verifyRes.errorCode === 'quota_exceeded' ||
          verifyRes.errorCode === 'provider_timeout' ||
          verifyRes.errorCode === 'service_unavailable' ||
          verifyRes.httpStatus === 402 ||
          verifyRes.httpStatus === 403 ||
          (typeof verifyRes.httpStatus === 'number' && verifyRes.httpStatus >= 500);

        if (isProviderAuthOrOutageError) {
          await securityAlert(this.prisma, 'otp');
          await this.prisma.otpVerificationChallenge.update({
            where: { id: freshChallenge.id },
            data: {
              lastErrorCode: verifyRes.errorCode ?? 'PROVIDER_ERROR',
              lastErrorMessageAr: verifyRes.messageAr,
            },
          });
          throw new ServiceUnavailableException({
            message: verifyRes.messageAr,
            code: 'WHATSAPP_OTP_VERIFY_UNAVAILABLE',
          });
        }

        const nextAttempts = freshChallenge.verifyAttempts + 1;
        const exhausted =
          nextAttempts >= freshChallenge.maxVerifyAttempts ||
          verifyRes.errorCode === 'too_many_attempts' ||
          verifyRes.errorCode === 'max_attempts';
        const isExpired =
          verifyRes.errorCode === 'expired' || verifyRes.errorCode === 'already_resolved';

        await this.prisma.otpVerificationChallenge.update({
          where: { id: freshChallenge.id },
          data: {
            verifyAttempts: nextAttempts,
            status: isExpired ? 'EXPIRED' : exhausted ? 'LOCKED' : 'PENDING',
            lastErrorCode: verifyRes.errorCode ?? 'VERIFY_FAILED',
            lastErrorMessageAr: verifyRes.messageAr,
          },
        });

        await this.audit.log({
          actorId: freshChallenge.userId ?? null,
          action: 'WHATSAPP_OTP_VERIFY_FAILED',
          entityType: 'OtpVerificationChallenge',
          entityId: freshChallenge.id,
          metadata: {
            purpose: freshChallenge.purpose,
            maskedPhone: freshChallenge.maskedPhone,
            errorCode: verifyRes.errorCode ?? 'VERIFY_FAILED',
            attemptsUsed: nextAttempts,
          },
          ipAddress: params.ipAddress,
        });

        if (exhausted || verifyRes.httpStatus === 429) {
          throw new HttpException(
            {
              message: verifyRes.messageAr,
              code: exhausted ? 'OTP_MAX_ATTEMPTS' : 'OTP_RATE_LIMIT',
              attemptsRemaining: 0,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        if (isExpired) {
          throw new BadRequestException({
            message: verifyRes.messageAr,
            code: 'OTP_EXPIRED',
          });
        }

        const remaining = Math.max(0, freshChallenge.maxVerifyAttempts - nextAttempts);
        throw new UnauthorizedException({
          message:
            verifyRes.errorCode === 'invalid_code'
              ? `رمز التحقق غير صحيح. المحاولات المتبقية: ${remaining}.`
              : verifyRes.messageAr,
          code: verifyRes.errorCode === 'invalid_code' ? 'OTP_INVALID_CODE' : 'OTP_VERIFY_FAILED',
          attemptsRemaining: remaining,
        });
      }

      const now = verifyRes.verifiedAt ?? new Date();
      const targetStatus = params.consumeImmediately ? 'CONSUMED' : 'VERIFIED';
      const atomic = await this.prisma.otpVerificationChallenge.updateMany({
        where: {
          id: freshChallenge.id,
          status: 'PENDING',
          verifiedAt: null,
        },
        data: {
          status: targetStatus,
          verifiedAt: now,
          consumedAt: params.consumeImmediately ? now : null,
          verifyAttempts: { increment: 1 },
          lastErrorCode: null,
          lastErrorMessageAr: null,
        },
      });

      if (atomic.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا.',
          code: 'OTP_REPLAY_DETECTED',
        });
      }

      await this.audit.log({
        actorId: freshChallenge.userId ?? null,
        action: 'WHATSAPP_OTP_VERIFIED',
        entityType: 'OtpVerificationChallenge',
        entityId: freshChallenge.id,
        metadata: {
          purpose: freshChallenge.purpose,
          maskedPhone: freshChallenge.maskedPhone,
          providerRequestId: freshChallenge.providerRequestId,
        },
        ipAddress: params.ipAddress,
      });

      return this.prisma.otpVerificationChallenge.findUniqueOrThrow({
        where: { id: freshChallenge.id },
      });
    } finally {
      await unlock();
    }
  }

  async resendChallenge(params: {
    challengeToken: string;
    expectedPurpose: OtpVerificationPurpose;
    expectedUserId?: string;
    expectedSessionId?: string;
    expectedRegistrationSessionId?: string;
    ipAddress?: string;
    allowWhenDisabled?: boolean;
  }) {
    const challengeTokenHash = this.hashToken(params.challengeToken);
    const challenge = await this.prisma.otpVerificationChallenge.findUnique({
      where: { challengeTokenHash },
    });

    if (!challenge) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }
    if (challenge.purpose !== params.expectedPurpose) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير مخصصة لهذه العملية.',
        code: 'OTP_PURPOSE_MISMATCH',
      });
    }
    if (params.expectedUserId && challenge.userId !== params.expectedUserId) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق لا تخص هذا الحساب.',
        code: 'OTP_OWNER_MISMATCH',
      });
    }
    if (params.expectedSessionId && challenge.sessionId !== params.expectedSessionId) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق منتهية.',
        code: 'OTP_SESSION_MISMATCH',
      });
    }
    if (
      params.expectedRegistrationSessionId &&
      challenge.registrationSessionId !== params.expectedRegistrationSessionId
    ) {
      throw new UnauthorizedException({
        message: 'جلسة التسجيل غير متطابقة.',
        code: 'OTP_REGISTRATION_MISMATCH',
      });
    }

    const rt = await this.getConfiguredProviderCredentials({
      allowWhenDisabled: params.allowWhenDisabled,
    });

    const unlock = await this.rateLimit.acquireOperationLock(`resend:${challenge.id}`, 10);
    try {
      const fresh = await this.prisma.otpVerificationChallenge.findUniqueOrThrow({
        where: { id: challenge.id },
      });

      if (fresh.status === 'CONSUMED' || fresh.status === 'VERIFIED' || fresh.status === 'CANCELLED') {
        throw new BadRequestException({
          message: 'انتهت هذه الجلسة بالفعل. ابدأ طلبًا جديدًا.',
          code: 'OTP_NOT_RESENDABLE',
        });
      }

      const now = new Date();
      if (fresh.nextResendAt && fresh.nextResendAt > now) {
        const waitSeconds = Math.max(
          1,
          Math.ceil((fresh.nextResendAt.getTime() - now.getTime()) / 1000),
        );
        throw new HttpException(
          {
            message: `يرجى الانتظار ${waitSeconds} ثانية قبل إعادة الإرسال.`,
            code: 'OTP_COOLDOWN_ACTIVE',
            retryAfterSeconds: waitSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (fresh.resendCount >= fresh.maxResendAttempts) {
        throw new HttpException(
          {
            message: 'تم استنفاد الحد الأقصى لمرات إعادة إرسال الرمز.',
            code: 'OTP_MAX_RESENDS',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      if (!fresh.providerRequestId || fresh.status === 'EXPIRED' || fresh.status === 'LOCKED') {
        // Re-issue clean new provider session under rate limits when prior request expired/locked
        return this.issueChallenge({
          phoneE164: fresh.phoneE164,
          purpose: fresh.purpose,
          userId: fresh.userId ?? undefined,
          sessionId: fresh.sessionId ?? undefined,
          registrationSessionId: fresh.registrationSessionId ?? undefined,
          lang: fresh.lang === 'en' ? 'en' : 'ar',
          ipAddress: params.ipAddress,
          allowWhileDisabled: params.allowWhenDisabled,
        });
      }

      // Check global daily/monthly caps before incurring a new billed WhatsApp message
      const { dayStartUtc, monthStartUtc } = this.rateLimit.getCairoDailyMonthlyBoundaries(now);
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
      if ((dailyUsage._sum.billableUnits ?? 0) >= rt.dailyMessageLimit) {
        throw new HttpException(
          { message: 'تم الوصول للحد اليومي للرسائل.', code: 'OTP_DAILY_LIMIT_REACHED' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if ((monthlyUsage._sum.billableUnits ?? 0) >= rt.monthlyMessageLimit) {
        throw new HttpException(
          { message: 'تم الوصول للحد الشهري للرسائل.', code: 'OTP_MONTHLY_LIMIT_REACHED' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const resendRes = await this.provider.resendOtp(
        {
          apiPublicKey: rt.apiPublicKey,
          apiSecretKey: rt.apiSecretKey || undefined,
          hmacEnabled: rt.hmacEnabled,
          timeoutMs: rt.timeoutMs,
        },
        { requestId: fresh.providerRequestId },
      );

      await this.prisma.otpProviderEventLog.create({
        data: {
          action: 'RESEND',
          purpose: fresh.purpose,
          challengeId: fresh.id,
          providerRequestId: fresh.providerRequestId,
          actorUserId: fresh.userId,
          maskedPhone: fresh.maskedPhone,
          success: resendRes.ok,
          httpStatus: resendRes.httpStatus,
          errorCode: resendRes.errorCode ?? null,
          errorMessageAr: resendRes.ok ? null : resendRes.messageAr,
          errorMessageEn: resendRes.ok ? null : resendRes.messageEn,
          latencyMs: resendRes.latencyMs,
          billableUnits: resendRes.ok ? 1 : 0,
        },
      });

      if (!resendRes.ok) {
        await securityAlert(this.prisma, 'otp');
        await this.prisma.otpVerificationChallenge.update({
          where: { id: fresh.id },
          data: {
            lastErrorCode: resendRes.errorCode ?? 'RESEND_FAILED',
            lastErrorMessageAr: resendRes.messageAr,
          },
        });

        if (resendRes.httpStatus === 429) {
          throw new HttpException(
            {
              message: resendRes.messageAr,
              code: 'OTP_COOLDOWN_ACTIVE',
              retryAfterSeconds: resendRes.retryAfterSeconds ?? rt.resendCooldownSeconds,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        if (
          resendRes.httpStatus === 410 ||
          resendRes.errorCode === 'expired' ||
          resendRes.errorCode === 'already_resolved' ||
          resendRes.errorCode === 'not_found'
        ) {
          throw new BadRequestException({
            message: resendRes.messageAr,
            code: 'OTP_EXPIRED',
          });
        }

        throw new ServiceUnavailableException({
          message: resendRes.messageAr,
          code: 'WHATSAPP_OTP_RESEND_FAILED',
        });
      }

      const nextResendAt = new Date(now.getTime() + rt.resendCooldownSeconds * 1000);
      const nextExpiresAt =
        resendRes.expiresAt ?? new Date(now.getTime() + fresh.expirySeconds * 1000);
      const nextExpiresIn =
        resendRes.expiresInSeconds ??
        Math.max(30, Math.round((nextExpiresAt.getTime() - now.getTime()) / 1000));
      const updatedProviderRequestId =
        resendRes.requestId && resendRes.requestId.trim()
          ? resendRes.requestId.trim()
          : fresh.providerRequestId;

      await this.prisma.otpVerificationChallenge.update({
        where: { id: fresh.id },
        data: {
          status: 'PENDING',
          providerRequestId: updatedProviderRequestId,
          resendCount: { increment: 1 },
          lastResendAt: now,
          nextResendAt,
          expiresAt: nextExpiresAt,
          lastErrorCode: null,
          lastErrorMessageAr: null,
        },
      });

      await this.audit.log({
        actorId: fresh.userId ?? null,
        action: 'WHATSAPP_OTP_RESENT',
        entityType: 'OtpVerificationChallenge',
        entityId: fresh.id,
        metadata: {
          purpose: fresh.purpose,
          maskedPhone: fresh.maskedPhone,
          providerRequestId: fresh.providerRequestId,
          resendCount: fresh.resendCount + 1,
        },
        ipAddress: params.ipAddress,
      });

      return {
        challengeId: fresh.id,
        challengeToken: params.challengeToken,
        maskedPhone: fresh.maskedPhone,
        purpose: fresh.purpose,
        codeLength: fresh.codeLength,
        expiresAt: nextExpiresAt.toISOString(),
        expiresInSeconds: nextExpiresIn,
        nextResendAt: nextResendAt.toISOString(),
        resendCooldownSeconds: rt.resendCooldownSeconds,
        maxVerifyAttempts: fresh.maxVerifyAttempts,
        maxResendAttempts: fresh.maxResendAttempts,
        resendsRemaining: Math.max(0, fresh.maxResendAttempts - (fresh.resendCount + 1)),
      };
    } finally {
      await unlock();
    }
  }

  // ============================================================================
  // ADMIN LIVE TEST LAB & USAGE MONITORING
  // ============================================================================

  async sendAdminTestOtp(
    admin: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = adminTestSendOtpSchema.parse(rawBody ?? {});
    const rt = await this.settings.resolveRuntimeConfig();
    const phoneE164 = normalizePhoneToE164(
      parsed.phoneNumber,
      parsed.countryCode || rt.defaultCountryCode,
    );
    if (!phoneE164) {
      throw new BadRequestException('رقم الهاتف للاختبار غير صالح');
    }

    const issued = await this.issueChallenge({
      phoneE164,
      purpose: 'ADMIN_TEST',
      userId: admin.id,
      sessionId: admin.sessionId,
      lang: parsed.lang || rt.defaultLang,
      ipAddress,
      allowWhileDisabled: false,
      metadata: { triggered_by_admin: admin.id },
    });

    const row = await this.prisma.otpVerificationChallenge.findUnique({
      where: { id: issued.challengeId },
      select: { providerRequestId: true, status: true },
    });

    await this.audit.log({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'ARABYBOT_TEST_OTP_SENT',
      entityType: 'OtpVerificationChallenge',
      entityId: issued.challengeId,
      metadata: {
        maskedPhone: issued.maskedPhone,
        providerRequestId: row?.providerRequestId ?? null,
      },
      ipAddress,
    });

    return {
      ...issued,
      providerRequestId: row?.providerRequestId ?? null,
      providerStatus: row?.status ?? 'PENDING',
    };
  }

  async verifyAdminTestOtp(
    admin: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = adminTestVerifyOtpSchema.parse(rawBody ?? {});
    const verified = await this.verifyChallenge({
      challengeToken: parsed.challengeToken,
      code: parsed.code,
      expectedPurpose: 'ADMIN_TEST',
      expectedUserId: admin.id,
      expectedSessionId: admin.sessionId,
      ipAddress,
      consumeImmediately: true,
    });

    await this.audit.log({
      actorId: admin.id,
      actorRole: admin.role,
      action: 'ARABYBOT_TEST_OTP_VERIFIED',
      entityType: 'OtpVerificationChallenge',
      entityId: verified.id,
      metadata: { maskedPhone: verified.maskedPhone },
      ipAddress,
    });

    return {
      verified: true,
      challengeId: verified.id,
      providerRequestId: verified.providerRequestId,
      maskedPhone: verified.maskedPhone,
      verifiedAt: verified.verifiedAt,
      status: verified.status,
      messageAr: 'تم التحقق من رمز الاختبار بنجاح عبر ArabyBot.',
      messageEn: 'Test OTP verified successfully through ArabyBot.',
    };
  }

  async resendAdminTestOtp(
    admin: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = adminTestResendOtpSchema.parse(rawBody ?? {});
    const res = await this.resendChallenge({
      challengeToken: parsed.challengeToken,
      expectedPurpose: 'ADMIN_TEST',
      expectedUserId: admin.id,
      expectedSessionId: admin.sessionId,
      ipAddress,
    });

    const row = await this.prisma.otpVerificationChallenge.findUnique({
      where: { id: res.challengeId },
      select: { providerRequestId: true, status: true },
    });

    return {
      ...res,
      providerRequestId: row?.providerRequestId ?? null,
      providerStatus: row?.status ?? 'PENDING',
    };
  }

  async checkTestStatusForAdmin(
    admin: AuthenticatedContextUser,
    challengeToken: string,
  ) {
    const challengeTokenHash = this.hashToken(challengeToken);
    const challenge = await this.prisma.otpVerificationChallenge.findUnique({
      where: { challengeTokenHash },
    });
    if (
      !challenge ||
      challenge.purpose !== 'ADMIN_TEST' ||
      challenge.userId !== admin.id ||
      !challenge.providerRequestId
    ) {
      throw new BadRequestException('طلب اختبار التحقق غير موجود.');
    }

    const rt = await this.getConfiguredProviderCredentials({ allowWhenDisabled: true });
    const statusRes = await this.provider.getStatus(
      {
        apiPublicKey: rt.apiPublicKey,
        apiSecretKey: rt.apiSecretKey || undefined,
        hmacEnabled: rt.hmacEnabled,
        timeoutMs: rt.timeoutMs,
      },
      challenge.providerRequestId,
    );

    await this.prisma.otpProviderEventLog.create({
      data: {
        action: 'STATUS',
        purpose: challenge.purpose,
        challengeId: challenge.id,
        providerRequestId: challenge.providerRequestId,
        actorUserId: admin.id,
        maskedPhone: challenge.maskedPhone,
        success: statusRes.ok,
        httpStatus: statusRes.httpStatus,
        errorCode: statusRes.errorCode ?? null,
        errorMessageAr: statusRes.ok ? null : statusRes.messageAr,
        errorMessageEn: statusRes.ok ? null : statusRes.messageEn,
        latencyMs: statusRes.latencyMs,
        billableUnits: 0,
      },
    });

    return statusRes;
  }

  async getUsageMonitoringForAdmin(limit = 30) {
    const now = new Date();
    const { dayStartUtc, monthStartUtc } = this.rateLimit.getCairoDailyMonthlyBoundaries(now);
    const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));

    const [
      totalRequests,
      submittedRequests,
      successfulVerifications,
      failedRequests,
      expiredRequests,
      resendAgg,
      dailyUsageAgg,
      monthlyUsageAgg,
      recentChallenges,
      providerErrors,
      rt,
    ] = await Promise.all([
      this.prisma.otpVerificationChallenge.count(),
      this.prisma.otpVerificationChallenge.count({
        where: { providerRequestId: { not: null } },
      }),
      this.prisma.otpVerificationChallenge.count({
        where: { status: { in: ['VERIFIED', 'CONSUMED'] } },
      }),
      this.prisma.otpVerificationChallenge.count({
        where: { status: { in: ['FAILED', 'LOCKED'] } },
      }),
      this.prisma.otpVerificationChallenge.count({
        where: {
          OR: [
            { status: 'EXPIRED' },
            { status: 'PENDING', expiresAt: { lte: now } },
          ],
        },
      }),
      this.prisma.otpVerificationChallenge.aggregate({
        _sum: { resendCount: true },
      }),
      this.prisma.otpProviderEventLog.aggregate({
        where: { createdAt: { gte: dayStartUtc } },
        _sum: { billableUnits: true },
      }),
      this.prisma.otpProviderEventLog.aggregate({
        where: { createdAt: { gte: monthStartUtc } },
        _sum: { billableUnits: true },
      }),
      this.prisma.otpVerificationChallenge.findMany({
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
        select: {
          id: true,
          purpose: true,
          status: true,
          maskedPhone: true,
          lang: true,
          verifyAttempts: true,
          maxVerifyAttempts: true,
          resendCount: true,
          providerRequestId: true,
          lastErrorCode: true,
          lastErrorMessageAr: true,
          expiresAt: true,
          verifiedAt: true,
          consumedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.otpProviderEventLog.findMany({
        where: { success: false },
        orderBy: { createdAt: 'desc' },
        take: safeLimit,
        select: {
          id: true,
          action: true,
          purpose: true,
          maskedPhone: true,
          httpStatus: true,
          errorCode: true,
          errorMessageAr: true,
          errorMessageEn: true,
          latencyMs: true,
          createdAt: true,
        },
      }),
      this.settings.resolveRuntimeConfig(),
    ]);

    const resendRequests = resendAgg._sum.resendCount ?? 0;
    const verificationSuccessRate =
      submittedRequests > 0
        ? Math.round((successfulVerifications / submittedRequests) * 1000) / 10
        : 0;

    return {
      summary: {
        totalRequests,
        submittedRequests,
        successfulVerifications,
        failedRequests,
        expiredRequests,
        resendRequests,
        verificationSuccessRate,
        dailyUsage: dailyUsageAgg._sum.billableUnits ?? 0,
        dailyLimit: rt.dailyMessageLimit,
        monthlyUsage: monthlyUsageAgg._sum.billableUnits ?? 0,
        monthlyLimit: rt.monthlyMessageLimit,
      },
      recentActivity: recentChallenges,
      providerErrors,
    };
  }
}
