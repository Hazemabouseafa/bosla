import { z } from 'zod';
import { passwordSchema } from '@bosla/shared';
import { securityAlert, staffMfaRequired } from '../../core/security-policy';
import {
  BadRequestException,
  ServiceUnavailableException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';
import argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { OtpVerificationPurpose, User } from '@bosla/db';
import {
  emailRecoveryConfirmSchema,
  emailRecoveryRequestSchema,
  emailVerifyConfirmSchema,
  emailVerifyRequestSchema,
  googleAuthSchema,
  maskPhoneE164,
  normalizePhoneToE164,
  phoneLoginSchema,
  phoneRegisterResendOtpSchema,
  phoneRegisterSchema,
  phoneRegisterVerifyOtpSchema,
  recoveryIdentifySchema,
  resetPasswordConfirmSchema,
  supportRecoverySchema,
  updateProfileSchema,
  userPhoneUpdateDirectSchema,
  userPreferencesUpdateSchema,
  whatsappOtpResendSchema,
  whatsappOtpVerifySchema,
  whatsappPhoneChallengeRequestSchema,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import { hashSessionToken } from '../../core/guards';
import { PrismaService } from '../../core/prisma.service';
import { resolveUserAccess } from '../../core/rbac-resolver';
import { RedisService } from '../../core/redis.service';
import { IntegrationsMailService } from '../integrations-mail/integrations-mail.service';
import { ArabyBotSettingsService } from '../whatsapp-otp/arabybot-settings.service';
import { WhatsAppOtpService } from '../whatsapp-otp/whatsapp-otp.service';

const SESSION_TTL_DAYS = 14;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
const REAUTH_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IntegrationsMailService)
    private readonly mailIntegrations: IntegrationsMailService,
    @Inject(ArabyBotSettingsService)
    private readonly whatsappSettings: ArabyBotSettingsService,
    @Inject(WhatsAppOtpService)
    private readonly whatsappOtp: WhatsAppOtpService,
  ) {}

  private getWebAuthnConfig(requestOrigin?: string) {
    const rpName = process.env.WEBAUTHN_RP_NAME || 'BOSLA Academy';
    const configuredRpId = process.env.WEBAUTHN_RP_ID || 'localhost';
    const configuredOrigins = (
      process.env.WEBAUTHN_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let effectiveOrigin = configuredOrigins[0] || 'http://localhost:3000';
    if (requestOrigin && configuredOrigins.includes(requestOrigin)) {
      effectiveOrigin = requestOrigin;
    }

    let rpId = configuredRpId;
    if (requestOrigin && rpId === 'localhost') {
      try {
        const hostname = new URL(requestOrigin).hostname;
        if (hostname === '127.0.0.1' || hostname === 'localhost') {
          rpId = hostname;
        }
      } catch {
        // Ignore invalid origin header
      }
    }

    return { rpName, rpId, expectedOrigins: configuredOrigins, effectiveOrigin };
  }

  private async recordPasswordFailure(id: string) {
    const nextFailed = await this.prisma.$transaction(async tx => {
      await tx.user.updateMany({
        where: { id, lockedUntil: { lte: new Date() } },
        data: { lockedUntil: null, failedLoginAttempts: 0 },
      });
      const row = await tx.user.update({
        where: { id }, data: { failedLoginAttempts: { increment: 1 } },
        select: { failedLoginAttempts: true },
      });
      if (row.failedLoginAttempts === MAX_FAILED_LOGINS) {
        await tx.user.update({ where: { id }, data: { lockedUntil: new Date(Date.now() + LOCKOUT_DURATION_MS) } });
      }
      return row.failedLoginAttempts;
    });
    if (nextFailed === MAX_FAILED_LOGINS) await securityAlert(this.prisma, 'lockout', id);
    return { nextFailed, shouldLock: nextFailed >= MAX_FAILED_LOGINS };
  }

  private async staffChallenge(user: User, ip?: string, ua?: string) {
    if (process.env.STAFF_MFA_REQUIRED !== 'true') return;
    const access = await resolveUserAccess(this.prisma, user.id, user.role);
    if (!staffMfaRequired(access.roles)) return;
    if (!user.phoneVerifiedAt || !user.phoneE164) {
      throw new ForbiddenException('يجب توثيق رقم حساب الفريق قبل تسجيل الدخول. راجع الإدارة.');
    }
    const challenge = await this.whatsappOtp.issueChallenge({
      userId: user.id, phoneE164: user.phoneE164, purpose: 'STAFF_LOGIN',
      lang: user.preferredLocale === 'en' ? 'en' : 'ar', ipAddress: ip, userAgent: ua,
    });
    throw new UnauthorizedException({ code: 'STAFF_MFA_REQUIRED', message: 'أدخل رمز تحقق الفريق', challenge });
  }

  async resendStaffChallenge(body: unknown, ip?: string) {
    const { challengeToken } = whatsappOtpResendSchema.parse(body);
    return this.whatsappOtp.resendChallenge({ challengeToken, expectedPurpose: 'STAFF_LOGIN', ipAddress: ip });
  }

  async verifyStaffLogin(body: unknown, ip?: string, ua?: string) {
    const { challengeToken, code } = whatsappOtpVerifySchema.parse(body);
    const verified = await this.whatsappOtp.verifyChallenge({
      challengeToken, code, expectedPurpose: 'STAFF_LOGIN', consumeImmediately: true, ipAddress: ip,
    });
    const user = verified.userId && await this.prisma.user.findUnique({ where: { id: verified.userId } });
    if (!user || user.status !== 'ACTIVE' || !user.phoneVerifiedAt || user.phoneE164 !== verified.phoneE164 ||
        (user.lockedUntil && user.lockedUntil > new Date()) ||
        !staffMfaRequired((await resolveUserAccess(this.prisma, user.id, user.role)).roles)) {
      throw new UnauthorizedException('تعذر إتمام التحقق من الحساب.');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    const result = await this.createSessionForUser({ user, ipAddress: ip, userAgent: ua, staffVerified: true });
    await this.audit.log({ actorId: user.id, actorRole: user.role, entityType: 'User',
      entityId: user.id, action: 'STAFF_MFA_LOGIN_SUCCESS', ipAddress: ip });
    return { ...result, requiresPasskeyEnrollment: false };
  }

  async createSessionForUser(params: {
    staffVerified?: boolean;
    user: Pick<User, 'id' | 'role' | 'status' | 'fullName' | 'email' | 'phoneE164' | 'authProvider'> & {
      preferredLocale?: string | null;
      preferredTheme?: string | null;
      phoneVerifiedAt?: Date | null;
    };
    ipAddress?: string;
    userAgent?: string;
  }) {
    const access = await resolveUserAccess(this.prisma, params.user.id, params.user.role);
    if (!params.staffVerified && process.env.STAFF_MFA_REQUIRED === 'true' &&
        staffMfaRequired(access.roles)) {
      throw new ForbiddenException('استخدم كلمة المرور ورمز التحقق لتسجيل دخول الفريق.');
    }
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken);
    const csrfSecret = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    const session = await this.prisma.session.create({
      data: {
        userId: params.user.id,
        tokenHash,
        staffVerifiedAt: params.staffVerified ? new Date() : null,
        csrfSecret,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        lastRecentAuthAt: new Date(),
        expiresAt,
      },
    });

    return {
      rawToken,
      session,
      expiresAt,
      user: {
        id: params.user.id,
        fullName: params.user.fullName,
        email: params.user.email,
        phoneE164: params.user.phoneE164,
        phoneVerifiedAt: params.user.phoneVerifiedAt ?? null,
        role: params.user.role,
        roles: access.roles,
        status: params.user.status,
        authProvider: params.user.authProvider,
        preferredLocale: params.user.preferredLocale ?? 'ar',
        preferredTheme: params.user.preferredTheme ?? 'light',
      },
      csrfSecret,
    };
  }

  async changePassword(userId: string, input: unknown, ip?: string) {
    const parsed = z.object({
      currentPassword: z.string().min(1).max(128),
      newPassword: passwordSchema,
      confirmPassword: z.string().max(128),
    }).safeParse(input);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0].message);
    const { currentPassword, newPassword, confirmPassword } = parsed.data;
    if (newPassword !== confirmPassword) throw new BadRequestException('كلمتا المرور غير متطابقتين');
    if (currentPassword === newPassword) throw new BadRequestException('اختر كلمة مرور مختلفة عن الحالية');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE' || (user.lockedUntil && user.lockedUntil > new Date())) {
      throw new ForbiddenException('الحساب غير متاح حاليًا');
    }
    const oldHash = user.passwordHash;
    if (!oldHash) throw new BadRequestException('استخدم استعادة الحساب لتعيين كلمة مرور أولًا');
    if (!(await argon2.verify(oldHash, currentPassword))) {
      await this.recordPasswordFailure(userId);
      throw new BadRequestException('كلمة المرور الحالية غير صحيحة');
    }
    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1,
    });
    const now = new Date();
    await this.prisma.$transaction(async tx => {
      const result = await tx.user.updateMany({
        where: { id: userId, passwordHash: oldHash, status: 'ACTIVE' },
        data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
      });
      if (!result.count) throw new ConflictException('تغيرت بيانات الحساب، سجّل الدخول مجددًا');
      await tx.passwordResetToken.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: now } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    });
    await this.audit.log({ actorId: userId, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: userId, ipAddress: ip });
    return { ok: true };
  }

  async revokeSession(sessionId: string, userId: string, ip?: string) {
    await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorId: userId,
      action: 'USER_LOGOUT',
      entityType: 'Session',
      entityId: sessionId,
      ipAddress: ip,
    });
  }

  async getSessionUserDetails(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        certificateNameAr: true,
        certificateNameEn: true,
        email: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        phoneE164: true,
        googleSub: true,
        role: true,
        status: true,
        authProvider: true,
        avatarUrl: true,
        headlineAr: true,
        headlineEn: true,
        bioAr: true,
        bioEn: true,
        preferredLocale: true,
        preferredTheme: true,
        createdAt: true,
        _count: {
          select: {
            passkeys: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    const access = await resolveUserAccess(this.prisma, user.id, user.role);
    return {
      ...user,
      roles: access.roles,
      permissions: access.permissions,
      sellerId: access.sellerId,
      organizationIds: access.organizationIds,
      hasGoogleLinked: Boolean(user.googleSub),
      passkeyCount: user._count.passkeys,
      unusedRecoveryCodesCount: 0,
      googleSub: undefined,
      _count: undefined,
    };
  }

  // ============================================================
  // OPTION A: GOOGLE OIDC AUTHENTICATION (DYNAMIC RUNTIME CONFIG)
  // ============================================================

  async getAuthCapabilities() {
    const [base, whatsappOtp] = await Promise.all([
      this.mailIntegrations.getPublicAuthCapabilities(),
      this.whatsappSettings.getPublicCapabilities(),
    ]);
    return {
      ...base,
      whatsappOtp,
    };
  }

  private getOAuthStateSecret(): string {
    const configured =
      process.env.SESSION_SECRET || process.env.INTEGRATION_CONFIG_ENCRYPTION_KEY;
    if ((!configured || configured.trim().length < 16) && process.env.NODE_ENV === 'production') {
      throw new Error('SESSION_SECRET must be set for OAuth state signing in production');
    }
    return configured || 'bosla-oauth-state-secret-2026';
  }

  private computeOAuthStateCookieToken(nonce: string): string {
    return createHmac('sha256', this.getOAuthStateSecret())
      .update(`oauth_cookie:${nonce}`)
      .digest('base64url');
  }

  private signGoogleOAuthState(nextPath: string): {
    state: string;
    nonce: string;
    stateCookieToken: string;
  } {
    const nonce = randomBytes(16).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        nonce,
        nextPath: nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/student',
        exp: Date.now() + 10 * 60 * 1000,
      }),
      'utf8',
    ).toString('base64url');
    const sig = createHmac('sha256', this.getOAuthStateSecret())
      .update(payload)
      .digest('base64url');
    return {
      state: `${payload}.${sig}`,
      nonce,
      stateCookieToken: this.computeOAuthStateCookieToken(nonce),
    };
  }

  private verifyGoogleOAuthState(state: string): { nextPath: string; nonce: string } {
    const parts = (state || '').split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('رمز التحقق من الجلسة (state) غير صالح');
    }
    const [payloadB64, sig] = parts;
    const expected = createHmac('sha256', this.getOAuthStateSecret())
      .update(payloadB64!)
      .digest('base64url');
    if (
      sig!.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig!), Buffer.from(expected))
    ) {
      throw new UnauthorizedException('توقيع حالة مصادقة جوجل غير صالح');
    }
    const decoded = JSON.parse(Buffer.from(payloadB64!, 'base64url').toString('utf8'));
    if (!decoded?.exp || Date.now() > Number(decoded.exp) || typeof decoded?.nonce !== 'string' || !decoded.nonce) {
      throw new UnauthorizedException('انتهت صلاحية طلب تسجيل الدخول بجوجل، يرجى المحاولة مجدداً');
    }
    const nextPath =
      typeof decoded.nextPath === 'string' &&
      decoded.nextPath.startsWith('/') &&
      !decoded.nextPath.startsWith('//')
        ? decoded.nextPath
        : '/student';
    return { nextPath, nonce: decoded.nonce };
  }

  async startGoogleOAuthRedirect(requestOrigin?: string, nextPath = '/student') {
    const cfg = await this.mailIntegrations.resolveGoogleConfig();
    if (!cfg.isEnabled || !cfg.clientId || !cfg.clientSecret) {
      throw new BadRequestException(
        'تسجيل الدخول عبر Google Redirect غير مفعّل أو يفتقد Client ID / Client Secret في إعدادات المنصة',
      );
    }
    const adminInfo = await this.mailIntegrations.getGoogleConfigForAdmin(requestOrigin);
    const client = new OAuth2Client(cfg.clientId, cfg.clientSecret, adminInfo.callbackUrl);
    const { state, nonce, stateCookieToken } = this.signGoogleOAuthState(nextPath);
    await this.redis.setOAuthNonce(nonce, 600);
    const url = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account',
    });
    return { url, stateCookieToken };
  }

  async handleGoogleOAuthCallback(params: {
    code?: string;
    state?: string;
    stateCookieToken?: string;
    requestOrigin?: string;
    ip?: string;
    ua?: string;
  }) {
    if (!params.code || !params.state || !params.stateCookieToken) {
      throw new UnauthorizedException('بيانات التحقق من جلسة جوجل (state / cookie) غير مكتملة');
    }
    const { nextPath, nonce } = this.verifyGoogleOAuthState(params.state);
    const expectedCookieToken = this.computeOAuthStateCookieToken(nonce);
    const a = Buffer.from(params.stateCookieToken, 'utf8');
    const b = Buffer.from(expectedCookieToken, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('تعذر مطابقة رمز التحقق من المتصفح لمصادقة جوجل');
    }
    const nonceConsumed = await this.redis.consumeOAuthNonce(nonce);
    if (!nonceConsumed) {
      throw new UnauthorizedException('تم استخدام أو انتهاء صلاحية طلب تسجيل الدخول بجوجل');
    }
    const cfg = await this.mailIntegrations.resolveGoogleConfig();
    if (!cfg.isEnabled || !cfg.clientId || !cfg.clientSecret) {
      throw new BadRequestException('تكامل جوجل غير مكتمل أو معطّل حالياً');
    }
    const adminInfo = await this.mailIntegrations.getGoogleConfigForAdmin(params.requestOrigin);
    const client = new OAuth2Client(cfg.clientId, cfg.clientSecret, adminInfo.callbackUrl);
    const { tokens } = await client.getToken(params.code);
    if (!tokens.id_token) {
      throw new UnauthorizedException('لم يُرجع جوجل رمز الهوية المطلوب (id_token)');
    }
    const authResult = await this.authenticateWithGoogle(
      { credential: tokens.id_token },
      params.ip,
      params.ua,
    );
    const roles = authResult.user.roles;
    const instructor = roles.includes('INSTRUCTOR') && !roles.includes('ADMIN') && !roles.includes('SUPER_ADMIN');
    return { ...authResult, nextPath: instructor ? '/instructor' : nextPath };
  }

  private async verifyGoogleCredential(credential: string): Promise<{
    sub: string;
    email?: string;
    emailVerified?: boolean;
    name?: string;
    picture?: string;
  }> {
    // Test-only signed token format for automated offline test suites
    if (
      process.env.NODE_ENV === 'test' &&
      process.env.ALLOW_TEST_GOOGLE_TOKENS === 'true' &&
      credential.startsWith('bosla-test-google.')
    ) {
      const parts = credential.split('.');
      if (parts.length !== 3) {
        throw new UnauthorizedException('رمز اختبار جوجل غير صالح');
      }
      const [, payloadB64, sig] = parts;
      const secret = process.env.SESSION_SECRET || 'bosla_test_google_secret';
      const expected = createHmac('sha256', secret).update(payloadB64!).digest('base64url');
      if (
        sig!.length !== expected.length ||
        !timingSafeEqual(Buffer.from(sig!), Buffer.from(expected))
      ) {
        throw new UnauthorizedException('توقيع اختبار جوجل غير صالح');
      }
      const decoded = JSON.parse(Buffer.from(payloadB64!, 'base64url').toString('utf8'));
      if (!decoded?.sub) {
        throw new UnauthorizedException('معرف Google sub مفقود');
      }
      return {
        sub: String(decoded.sub),
        email: typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : undefined,
        emailVerified: decoded.emailVerified === true || decoded.email_verified === true,
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
        picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      };
    }

    const cfg = await this.mailIntegrations.resolveGoogleConfig();
    if (!cfg.isEnabled || !cfg.clientId) {
      throw new BadRequestException('تسجيل الدخول عبر Google غير مفعّل حالياً');
    }

    const client = new OAuth2Client(cfg.clientId, cfg.clientSecret || undefined);
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: cfg.clientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.sub) {
      throw new UnauthorizedException('تعذر التحقق من هوية جوجل');
    }

    return {
      sub: payload.sub,
      email: payload.email?.trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: payload.name,
      picture: payload.picture,
    };
  }

  async authenticateWithGoogle(rawInput: { credential: string }, ip?: string, ua?: string) {
    const { credential } = googleAuthSchema.parse(rawInput);
    const googleUser = await this.verifyGoogleCredential(credential);

    if (!googleUser.email || googleUser.emailVerified !== true) {
      throw new UnauthorizedException(
        'يجب أن يحتوي حساب جوجل على بريد إلكتروني موثّق ومؤكد (email_verified) لإتمام الدخول',
      );
    }

    let user = await this.prisma.user.findUnique({
      where: { googleSub: googleUser.sub },
    });

    let isNewAccount = false;
    if (!user) {
      // Never auto-merge into an existing account silently without explicit authenticated linking
      const emailOwner = await this.prisma.user.findUnique({
        where: { email: googleUser.email },
      });
      if (emailOwner && emailOwner.googleSub !== googleUser.sub) {
        throw new ConflictException(
          'يوجد حساب مسجل مسبقاً بهذا البريد الإلكتروني. قم بتسجيل الدخول أولاً ثم اربط حساب جوجل من إعدادات الأمان.',
        );
      }

      user = await this.prisma.user.create({
        data: {
          fullName: googleUser.name || 'متعلم أكاديمية بوصلة',
          email: googleUser.email,
          emailVerifiedAt: new Date(),
          googleSub: googleUser.sub,
          avatarUrl: googleUser.picture ?? null,
          role: 'STUDENT',
          status: 'ACTIVE',
          authProvider: 'GOOGLE',
          termsAcceptedAt: new Date(),
          privacyAcceptedAt: new Date(),
        },
      });
      isNewAccount = true;

      await this.audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'GOOGLE_REGISTER_STUDENT',
        entityType: 'User',
        entityId: user.id,
        ipAddress: ip,
      });
    } else {
      if (user.status === 'SUSPENDED' || user.status === 'LOCKED') {
        throw new ForbiddenException('الحساب موقوف أو مقفل من قبل الإدارة');
      }
      if (!user.emailVerifiedAt && user.email?.toLowerCase() === googleUser.email) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: new Date() },
        });
      }
      await this.audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'GOOGLE_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress: ip,
      });
    }

    const sessionResult = await this.createSessionForUser({
      user,
      ipAddress: ip,
      userAgent: ua,
    });

    return {
      isNewAccount,
      requiresPasskeyEnrollment: false,
      ...sessionResult,
    };
  }

  async linkGoogleToAuthenticatedAccount(
    userId: string,
    sessionId: string,
    rawInput: { credential: string },
    ip?: string,
  ) {
    await this.assertRecentReauthentication(sessionId);
    const { credential } = googleAuthSchema.parse(rawInput);
    const googleUser = await this.verifyGoogleCredential(credential);

    if (!googleUser.email || googleUser.emailVerified !== true) {
      throw new UnauthorizedException('يجب أن يكون البريد الإلكتروني في حساب جوجل موثّقاً قبل ربطه بالحساب');
    }

    const existingGoogleOwner = await this.prisma.user.findUnique({
      where: { googleSub: googleUser.sub },
    });
    if (existingGoogleOwner && existingGoogleOwner.id !== userId) {
      throw new ConflictException('حساب جوجل هذا مرتبط بحساب آخر بالفعل');
    }

    const emailOwner = await this.prisma.user.findUnique({
      where: { email: googleUser.email },
    });
    if (emailOwner && emailOwner.id !== userId) {
      throw new ConflictException('هذا البريد الإلكتروني مرتبط بحساب آخر بالفعل');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        googleSub: googleUser.sub,
        email: googleUser.email,
        emailVerifiedAt: new Date(),
      },
      select: { id: true, email: true, emailVerifiedAt: true, fullName: true },
    });

    await this.audit.log({
      actorId: userId,
      action: 'GOOGLE_ACCOUNT_LINKED',
      entityType: 'User',
      entityId: userId,
      ipAddress: ip,
    });

    return { linked: true, user: updated };
  }

  // ============================================================
  // OPTION B: PHONE + ARGON2ID PASSWORD REGISTRATION & LOGIN (NO OTP)
  // ============================================================

  async registerWithPhone(rawInput: unknown, ip?: string, ua?: string) {
    const parsed = phoneRegisterSchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    const existing = await this.prisma.user.findUnique({ where: { phoneE164 } });
    if (existing) {
      throw new ConflictException('رقم الموبايل مسجل بالفعل في أكاديمية بوصلة');
    }

    const whatsappCaps = await this.whatsappSettings.getPublicCapabilities();
    if (!whatsappCaps.enabled || !whatsappCaps.requireOnRegister) {
      throw new ServiceUnavailableException({
        code: 'WHATSAPP_REGISTRATION_UNAVAILABLE',
        message: 'التحقق عبر واتساب غير متاح حاليًا. حاول مرة أخرى أو تابع باستخدام Google.',
      });
    }

    const passwordHash = await argon2.hash(parsed.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const registrationToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(registrationToken).digest('hex');
    const now = new Date();
    const pendingSession = await this.prisma.pendingRegistrationSession.create({
      data: {
        tokenHash,
        fullName: parsed.fullName,
        phoneE164,
        passwordHash,
        termsAcceptedAt: now,
        privacyAcceptedAt: now,
        ipAddress: ip ?? null,
        userAgent: ua ?? null,
        expiresAt: new Date(now.getTime() + 20 * 60_000),
      },
    });

    try {
      const challenge = await this.whatsappOtp.issueChallenge({
        phoneE164,
        purpose: 'REGISTRATION',
        registrationSessionId: pendingSession.id,
        ipAddress: ip,
        userAgent: ua,
        metadata: { flow: 'register_phone' },
      });

      await this.prisma.pendingRegistrationSession.update({
        where: { id: pendingSession.id },
        data: { activeChallengeId: challenge.challengeId },
      });

      return {
        requiresPhoneOtp: true as const,
        registrationToken,
        maskedPhone: challenge.maskedPhone,
        challenge,
        messageAr: 'تم إرسال رمز التحقق عبر واتساب لإتمام إنشاء حسابك.',
      };
    } catch (err) {
      await this.prisma.pendingRegistrationSession
        .delete({ where: { id: pendingSession.id } })
        .catch(() => undefined);
      throw err;
    }
  }

  async loginWithPhone(rawInput: unknown, ip?: string, ua?: string) {
    const parsed = phoneLoginSchema.parse(rawInput);
    const identifier = parsed.phoneNumber.trim();
    const isEmail = identifier.includes('@');
    const phoneE164 = isEmail
      ? null
      : normalizePhoneToE164(identifier, parsed.countryCode);

    if (!isEmail && !phoneE164) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    const rateKey = isEmail
      ? `auth:login:email:${identifier.toLowerCase()}`
      : `auth:login:phone:${phoneE164}`;
    const attempts = await this.redis.incrementRateLimit(rateKey, 900);
    if (attempts.count > 20) {
      throw new HttpException(
        'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول. حاول بعد 15 دقيقة.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = isEmail
      ? await this.prisma.user.findFirst({
          where: { email: { equals: identifier, mode: 'insensitive' } },
        })
      : await this.prisma.user.findUnique({ where: { phoneE164: phoneE164! } });
    if (!user || !user.passwordHash) {
      await this.audit.log({ action: 'LOGIN_FAILED', entityType: 'User', ipAddress: ip });
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    if (user.status === 'SUSPENDED' || user.status === 'LOCKED') {
      throw new ForbiddenException('الحساب موقوف أو مقفل من قبل الإدارة');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException(
        'الحساب مقفل مؤقتاً بسبب محاولات دخول فاشلة متكررة. حاول لاحقاً أو ادخل ببصمة جهازك.',
      );
    }

    const valid = await argon2.verify(user.passwordHash, parsed.password);
    if (!valid) {
      const { nextFailed, shouldLock } = await this.recordPasswordFailure(user.id);
      await this.audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'PHONE_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        metadata: { failedLoginAttempts: nextFailed, locked: shouldLock },
        ipAddress: ip,
      });
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    await this.staffChallenge(user, ip, ua);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'PHONE_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: ip,
    });

    const sessionResult = await this.createSessionForUser({
      user,
      ipAddress: ip,
      userAgent: ua,
    });

    return {
      requiresPasskeyEnrollment: user.status === 'ENROLLMENT_PENDING',
      ...sessionResult,
    };
  }

  // ============================================================
  // WEBAUTHN / FIDO2 PASSKEY REGISTRATION & MANAGEMENT
  // ============================================================

  async startPasskeyRegistration(userId: string, requestOrigin?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { passkeys: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const { rpName, rpId, effectiveOrigin } = this.getWebAuthnConfig(requestOrigin);
    const options = await generateRegistrationOptions({
      rpName,
      rpID: rpId,
      userID: Uint8Array.from(Buffer.from(user.id, 'utf8')),
      userName: user.phoneE164 || user.email || user.id,
      userDisplayName: user.fullName,
      attestationType: 'none',
      timeout: 60000,
      excludeCredentials: user.passkeys.map((pk) => ({
        id: pk.credentialId,
        transports: pk.transports,
      })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
    });

    await this.prisma.webAuthnChallenge.create({
      data: {
        userId: user.id,
        challenge: options.challenge,
        purpose: 'REGISTRATION',
        rpId,
        origin: effectiveOrigin,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    });

    return options;
  }

  async verifyPasskeyRegistration(params: {
    userId: string;
    sessionId: string;
    response: RegistrationResponseJSON;
    friendlyName?: string;
    requestOrigin?: string;
    ip?: string;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      include: { passkeys: { select: { id: true } } },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    // Adding additional passkeys to an already active account requires recent reauth
    if (user.status === 'ACTIVE' && user.passkeys.length > 0) {
      await this.assertRecentReauthentication(params.sessionId);
    }

    const challengeRecord = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'REGISTRATION',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!challengeRecord) {
      throw new BadRequestException('انتهت صلاحية جلسة التحقق من الجهاز. أعد المحاولة.');
    }

    // Consume atomically BEFORE cryptographic verify or within atomic check to block replays
    const consumed = await this.prisma.webAuthnChallenge.updateMany({
      where: { id: challengeRecord.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException('تم استخدام التحدي مسبقاً');
    }

    const { expectedOrigins } = this.getWebAuthnConfig(params.requestOrigin);
    const allowedOrigins = Array.from(
      new Set([challengeRecord.origin, ...expectedOrigins]),
    );

    const verification = await verifyRegistrationResponse({
      response: params.response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: allowedOrigins,
      expectedRPID: challengeRecord.rpId,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw new BadRequestException('تعذر تأكيد بصمة أو قفل الجهاز، أعد المحاولة');
    }

    const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
      verification.registrationInfo;

    const existingCred = await this.prisma.passkeyCredential.findUnique({
      where: { credentialId: credential.id },
    });
    if (existingCred) {
      throw new ConflictException('مفتاح المرور هذا مسجل بالفعل');
    }

    const wasPending = user.status === 'ENROLLMENT_PENDING';

    await this.prisma.$transaction(async (tx) => {
      await tx.passkeyCredential.create({
        data: {
          userId: user.id,
          credentialId: credential.id,
          publicKey: Buffer.from(credential.publicKey),
          counter: BigInt(credential.counter),
          transports: credential.transports ?? [],
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
          friendlyName: params.friendlyName?.trim() || 'جهازي المعتمد',
          aaguid,
        },
      });

      if (wasPending) {
        await tx.user.update({
          where: { id: user.id },
          data: { status: 'ACTIVE' },
        });
      }

      await tx.session.update({
        where: { id: params.sessionId },
        data: { lastRecentAuthAt: new Date() },
      });
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: wasPending ? 'PASSKEY_INITIAL_ENROLLED_ACCOUNT_ACTIVATED' : 'PASSKEY_ADDED',
      entityType: 'PasskeyCredential',
      entityId: credential.id,
      metadata: { deviceType: credentialDeviceType, backedUp: credentialBackedUp },
      ipAddress: params.ip,
    });

    return {
      verified: true,
      accountActivated: wasPending,
      userStatus: 'ACTIVE',
    };
  }

  async startPasskeyLogin(phoneInput?: { countryCode?: string; phoneNumber?: string }, requestOrigin?: string) {
    const { rpId, effectiveOrigin } = this.getWebAuthnConfig(requestOrigin);

    let userId: string | null = null;
    let allowCredentials: Array<{ id: string; transports?: string[] }> | undefined;

    if (phoneInput?.phoneNumber) {
      const phoneE164 = normalizePhoneToE164(
        phoneInput.phoneNumber,
        phoneInput.countryCode || '+20',
      );
      if (phoneE164) {
        const user = await this.prisma.user.findUnique({
          where: { phoneE164 },
          include: { passkeys: true },
        });
        if (user && user.passkeys.length > 0) {
          userId = user.id;
          allowCredentials = user.passkeys.map((pk) => ({
            id: pk.credentialId,
            transports: pk.transports,
          }));
        }
      }
    }

    const options = await generateAuthenticationOptions({
      rpID: rpId,
      timeout: 60000,
      userVerification: 'required',
      ...(allowCredentials ? { allowCredentials } : {}),
    });

    await this.prisma.webAuthnChallenge.create({
      data: {
        userId,
        challenge: options.challenge,
        purpose: 'AUTHENTICATION',
        rpId,
        origin: effectiveOrigin,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    });

    return options;
  }

  async verifyPasskeyLogin(
    response: AuthenticationResponseJSON,
    requestOrigin?: string,
    ip?: string,
    ua?: string,
  ) {
    const passkey = await this.prisma.passkeyCredential.findUnique({
      where: { credentialId: response.id },
      include: { user: true },
    });
    if (!passkey) {
      throw new UnauthorizedException('مفتاح المرور غير مسجل في الأكاديمية');
    }
    if (passkey.user.status === 'SUSPENDED' || passkey.user.status === 'LOCKED') {
      throw new ForbiddenException('الحساب موقوف أو مقفل من قبل الإدارة');
    }

    let clientChallenge: string | undefined;
    try {
      const clientData = JSON.parse(
        Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8'),
      );
      clientChallenge = clientData.challenge;
    } catch {
      throw new BadRequestException('بيانات التحقق من الجهاز غير صالحة');
    }

    if (!clientChallenge) {
      throw new BadRequestException('تعذر إتمام التحقق من الجهاز');
    }

    const challengeRecord = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        challenge: clientChallenge,
        purpose: 'AUTHENTICATION',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!challengeRecord) {
      throw new UnauthorizedException('انتهت صلاحية تحدي الدخول أو تم استخدامه مسبقاً');
    }
    if (challengeRecord.userId && challengeRecord.userId !== passkey.userId) {
      throw new UnauthorizedException('عدم تطابق الحساب مع التحدي الأمني');
    }

    const consumed = await this.prisma.webAuthnChallenge.updateMany({
      where: { id: challengeRecord.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException('تم استهلاك التحدي مسبقاً');
    }

    const { expectedOrigins } = this.getWebAuthnConfig(requestOrigin);
    const allowedOrigins = Array.from(
      new Set([challengeRecord.origin, ...expectedOrigins]),
    );

    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: allowedOrigins,
      expectedRPID: challengeRecord.rpId,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: Uint8Array.from(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });

    if (!verification.verified) {
      throw new UnauthorizedException('تعذر التحقق من بصمة أو قفل الجهاز');
    }

    await this.prisma.passkeyCredential.update({
      where: { id: passkey.id },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        lastUsedAt: new Date(),
      },
    });

    await this.prisma.user.update({
      where: { id: passkey.userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...(passkey.user.status === 'ENROLLMENT_PENDING'
          ? { status: 'ACTIVE' }
          : {}),
      },
    });

    await this.audit.log({
      actorId: passkey.userId,
      actorRole: passkey.user.role,
      action: 'PASSKEY_LOGIN_SUCCESS',
      entityType: 'PasskeyCredential',
      entityId: passkey.id,
      ipAddress: ip,
    });

    return this.createSessionForUser({
      user: passkey.user,
      ipAddress: ip,
      userAgent: ua,
    });
  }

  async listUserPasskeys(userId: string) {
    const rows = await this.prisma.passkeyCredential.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      credentialId: p.credentialId,
      friendlyName: p.friendlyName,
      deviceType: p.deviceType,
      backedUp: p.backedUp,
      transports: p.transports,
      lastUsedAt: p.lastUsedAt,
      createdAt: p.createdAt,
    }));
  }

  async deleteUserPasskey(
    userId: string,
    sessionId: string,
    passkeyId: string,
    ip?: string,
  ) {
    await this.assertRecentReauthentication(sessionId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { passkeys: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const target = user.passkeys.find((p) => p.id === passkeyId);
    if (!target) throw new NotFoundException('مفتاح المرور غير موجود');

    if (user.authProvider === 'PHONE_PASSWORD' && user.passkeys.length <= 1) {
      throw new BadRequestException(
        'لا يمكن إزالة آخر جهاز موثق للحساب. أضف جهازاً بديلاً أولاً.',
      );
    }

    await this.prisma.passkeyCredential.delete({ where: { id: passkeyId } });
    await this.audit.log({
      actorId: userId,
      actorRole: user.role,
      action: 'PASSKEY_REMOVED',
      entityType: 'PasskeyCredential',
      entityId: passkeyId,
      ipAddress: ip,
    });

    return { deleted: true, id: passkeyId };
  }

  // ============================================================
  // REAUTHENTICATION (REQUIRED FOR SENSITIVE SETTINGS)
  // ============================================================

  async assertRecentReauthentication(sessionId: string) {
    const session = await this.prisma.session.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.revokedAt) {
      throw new UnauthorizedException('الجلسة غير صالحة');
    }
    const ageMs = Date.now() - session.lastRecentAuthAt.getTime();
    if (ageMs > REAUTH_WINDOW_MS) {
      throw new ForbiddenException(
        'يتطلب هذا الإجراء الحساس إعادة تأكيد هويتك (خلال آخر 10 دقائق) بكلمة المرور أو بصمة الجهاز.',
      );
    }
  }

  async reauthWithPassword(userId: string, sessionId: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'SUSPENDED' || user.status === 'LOCKED') {
      throw new ForbiddenException('الحساب موقوف أو مقفل من قبل الإدارة');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException(
        'تم قفل التحقق بكلمة المرور مؤقتاً بسبب محاولات فاشلة متكررة. حاول لاحقاً أو استخدم بصمة الجهاز.',
      );
    }
    if (!user.passwordHash) {
      throw new BadRequestException('الحساب لا يستخدم كلمة مرور. أكّد هويتك عبر بصمة أو قفل الجهاز.');
    }
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) {
      await this.recordPasswordFailure(user.id);
      throw new UnauthorizedException('كلمة المرور غير صحيحة');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { lastRecentAuthAt: new Date() },
    });
    return { reauthenticated: true };
  }

  async startReauthPasskey(userId: string, requestOrigin?: string) {
    const passkeys = await this.prisma.passkeyCredential.findMany({
      where: { userId },
    });
    if (passkeys.length === 0) {
      throw new BadRequestException('لا يوجد جهاز موثق مسجل لهذا الحساب');
    }
    const { rpId, effectiveOrigin } = this.getWebAuthnConfig(requestOrigin);
    const options = await generateAuthenticationOptions({
      rpID: rpId,
      timeout: 60000,
      userVerification: 'required',
      allowCredentials: passkeys.map((pk) => ({
        id: pk.credentialId,
        transports: pk.transports,
      })),
    });

    await this.prisma.webAuthnChallenge.create({
      data: {
        userId,
        challenge: options.challenge,
        purpose: 'REAUTH',
        rpId,
        origin: effectiveOrigin,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    });
    return options;
  }

  async verifyReauthPasskey(
    userId: string,
    sessionId: string,
    response: AuthenticationResponseJSON,
    requestOrigin?: string,
  ) {
    const passkey = await this.prisma.passkeyCredential.findUnique({
      where: { credentialId: response.id },
    });
    if (!passkey || passkey.userId !== userId) {
      throw new UnauthorizedException('مفتاح المرور لا يخص هذا الحساب');
    }

    const challengeRecord = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        userId,
        purpose: 'REAUTH',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challengeRecord) {
      throw new BadRequestException('انتهت صلاحية التحدي الأمني');
    }

    const consumed = await this.prisma.webAuthnChallenge.updateMany({
      where: { id: challengeRecord.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException('تم استهلاك التحدي مسبقاً');
    }

    const { expectedOrigins } = this.getWebAuthnConfig(requestOrigin);
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: Array.from(new Set([challengeRecord.origin, ...expectedOrigins])),
      expectedRPID: challengeRecord.rpId,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: Uint8Array.from(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });
    if (!verification.verified) {
      throw new UnauthorizedException('تعذر التحقق من بصمة أو قفل الجهاز');
    }

    await this.prisma.$transaction([
      this.prisma.passkeyCredential.update({
        where: { id: passkey.id },
        data: {
          counter: BigInt(verification.authenticationInfo.newCounter),
          lastUsedAt: new Date(),
        },
      }),
      this.prisma.session.update({
        where: { id: sessionId },
        data: { lastRecentAuthAt: new Date() },
      }),
    ]);

    return { reauthenticated: true };
  }

  // ============================================================
  // NON-OTP PASSWORD RECOVERY (PASSKEY / SUPPORT)
  // ============================================================

  async identifyRecoveryAccount(rawInput: unknown, ip?: string) {
    const { countryCode, phoneNumber } = recoveryIdentifySchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(phoneNumber, countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    const rl = await this.redis.incrementRateLimit(`auth:rec:id:${ip || 'local'}`, 900);
    if (rl.count > 25) {
      throw new HttpException(
        'تم تجاوز عدد محاولات الاسترداد المسموحة مؤقتاً',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { phoneE164 },
      include: {
        _count: {
          select: {
            passkeys: true,
          },
        },
      },
    });

    if (!user || user.status === 'SUSPENDED' || user.status === 'LOCKED') {
      // Do not allow password reset or leak suspended/locked status cleanly
      return {
        canSelfRecover: false,
        methods: {
          passkey: false,
          recoveryCode: false,
          supportAssisted: true,
        },
      };
    }

    return {
      canSelfRecover:
        user._count.passkeys > 0,
      methods: {
        passkey: user._count.passkeys > 0,
        recoveryCode: false,
        supportAssisted: true,
      },
    };
  }

  async startRecoveryPasskeyChallenge(rawInput: unknown, requestOrigin?: string) {
    const { countryCode, phoneNumber } = recoveryIdentifySchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(phoneNumber, countryCode);
    if (!phoneE164) {
      throw new BadRequestException('رقم الموبايل غير صالح');
    }

    const user = await this.prisma.user.findUnique({
      where: { phoneE164 },
      include: { passkeys: true },
    });
    if (!user || user.status === 'SUSPENDED' || user.status === 'LOCKED' || user.passkeys.length === 0) {
      throw new BadRequestException(
        'لا يوجد جهاز موثق مرتبط بهذا الحساب. استخدم كود الاسترداد أو طلب مساعدة الدعم.',
      );
    }

    const { rpId, effectiveOrigin } = this.getWebAuthnConfig(requestOrigin);
    const options = await generateAuthenticationOptions({
      rpID: rpId,
      timeout: 60000,
      userVerification: 'required',
      allowCredentials: user.passkeys.map((pk) => ({
        id: pk.credentialId,
        transports: pk.transports,
      })),
    });

    await this.prisma.webAuthnChallenge.create({
      data: {
        userId: user.id,
        challenge: options.challenge,
        purpose: 'RECOVERY',
        rpId,
        origin: effectiveOrigin,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
    });

    return options;
  }

  async verifyRecoveryPasskeyAssertion(params: {
    countryCode: string;
    phoneNumber: string;
    response: AuthenticationResponseJSON;
    requestOrigin?: string;
    ip?: string;
  }) {
    const phoneE164 = normalizePhoneToE164(params.phoneNumber, params.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('رقم الموبايل غير صالح');
    }

    const user = await this.prisma.user.findUnique({
      where: { phoneE164 },
      include: { passkeys: true },
    });
    if (!user || user.status === 'SUSPENDED' || user.status === 'LOCKED') {
      throw new UnauthorizedException('تعذر التحقق من الحساب');
    }

    const passkey = user.passkeys.find((p) => p.credentialId === params.response.id);
    if (!passkey) {
      throw new UnauthorizedException('مفتاح المرور لا يطابق هذا الحساب');
    }

    const challengeRecord = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'RECOVERY',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!challengeRecord) {
      throw new BadRequestException('انتهت صلاحية تحدي الاسترداد');
    }

    const consumed = await this.prisma.webAuthnChallenge.updateMany({
      where: { id: challengeRecord.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException('تم استخدام تحدي الاسترداد مسبقاً');
    }

    const { expectedOrigins } = this.getWebAuthnConfig(params.requestOrigin);
    const verification = await verifyAuthenticationResponse({
      response: params.response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: Array.from(new Set([challengeRecord.origin, ...expectedOrigins])),
      expectedRPID: challengeRecord.rpId,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: Uint8Array.from(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });
    if (!verification.verified) {
      throw new UnauthorizedException('تعذر التحقق من بصمة أو قفل الجهاز');
    }

    await this.prisma.passkeyCredential.update({
      where: { id: passkey.id },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        lastUsedAt: new Date(),
      },
    });

    const rawResetToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(rawResetToken).digest('hex');

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        method: 'PASSKEY',
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'PASSWORD_RECOVERY_VERIFIED_BY_PASSKEY',
      entityType: 'User',
      entityId: user.id,
      ipAddress: params.ip,
    });

    return {
      resetToken: rawResetToken,
      expiresInSeconds: RESET_TOKEN_TTL_MS / 1000,
    };
  }

  async confirmPasswordReset(rawInput: unknown, ip?: string) {
    const parsed = resetPasswordConfirmSchema.parse(rawInput);
    const tokenHash = createHash('sha256').update(parsed.resetToken).digest('hex');

    const newPasswordHash = await argon2.hash(parsed.newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const userId = await this.prisma.$transaction(async (tx) => {
      const record = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { id: true, status: true } } },
      });
      if (!record || record.method === 'RECOVERY_CODE' || record.consumedAt || record.expiresAt <= new Date()) {
        return null;
      }
      if (record.user.status === 'SUSPENDED' || record.user.status === 'LOCKED') {
        return null;
      }

      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        return null;
      }

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      // Revoke all existing sessions on password reset
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      return record.userId;
    });

    if (!userId) {
      throw new UnauthorizedException('رمز إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية');
    }

    await this.audit.log({
      actorId: userId,
      action: 'PASSWORD_RESET_COMPLETED_SESSIONS_REVOKED',
      entityType: 'User',
      entityId: userId,
      ipAddress: ip,
    });

    return {
      resetCompleted: true,
      messageAr: 'تم تحديث كلمة المرور بنجاح وإلغاء الجلسات السابقة.',
    };
  }

  async submitSupportRecoveryRequest(rawInput: unknown, ip?: string) {
    const parsed = supportRecoverySchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('رقم الموبايل غير صالح');
    }

    const user = await this.prisma.user.findUnique({ where: { phoneE164 } });

    const created = await this.prisma.supportRecoveryRequest.create({
      data: {
        userId: user?.id ?? null,
        phoneE164,
        fullName: parsed.fullName,
        notes: parsed.notes,
        status: 'PENDING',
      },
    });

    await this.audit.log({
      actorId: user?.id,
      action: 'SUPPORT_RECOVERY_REQUEST_CREATED',
      entityType: 'SupportRecoveryRequest',
      entityId: created.id,
      ipAddress: ip,
    });

    return {
      requestId: created.id,
      status: created.status,
      messageAr:
        'تم تسجيل طلب الاسترداد المدعوم من فريق الأكاديمية. سيراجع فريق الأمان الطلب ويتواصل معك بأمان.',
    };
  }

  async updateProfile(
    userId: string,
    rawInput: {
      fullName?: string;
      certificateNameAr?: string | null;
      certificateNameEn?: string | null;
      avatarUrl?: string | null;
      email?: string | null;
      headlineAr?: string | null;
      headlineEn?: string | null;
      bioAr?: string | null;
      bioEn?: string | null;
      preferredLocale?: 'ar' | 'en';
      preferredTheme?: 'light' | 'dark';
    },
  ) {
    const input = updateProfileSchema.parse(rawInput);
    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (!existingUser) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    const normalizedEmail =
      input.email !== undefined
        ? input.email?.trim().toLowerCase() || null
        : undefined;

    if (normalizedEmail) {
      const owner = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (owner && owner.id !== userId) {
        throw new ConflictException('البريد الإلكتروني مستخدم بحساب آخر');
      }
    }

    const emailChanged =
      normalizedEmail !== undefined &&
      normalizedEmail !== (existingUser.email?.trim().toLowerCase() || null);

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        certificateNameAr: input.certificateNameAr,
        certificateNameEn: input.certificateNameEn,
        ...(input.fullName ? { fullName: input.fullName.trim() } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(emailChanged ? { emailVerifiedAt: null } : {}),
        ...(input.headlineAr !== undefined
          ? { headlineAr: input.headlineAr?.trim() || null }
          : {}),
        ...(input.headlineEn !== undefined
          ? { headlineEn: input.headlineEn?.trim() || null }
          : {}),
        ...(input.bioAr !== undefined ? { bioAr: input.bioAr?.trim() || null } : {}),
        ...(input.bioEn !== undefined ? { bioEn: input.bioEn?.trim() || null } : {}),
        ...(input.preferredLocale ? { preferredLocale: input.preferredLocale } : {}),
        ...(input.preferredTheme ? { preferredTheme: input.preferredTheme } : {}),
      },
      select: {
        id: true,
        fullName: true,
        certificateNameAr: true,
        certificateNameEn: true,
        email: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        phoneE164: true,
        role: true,
        status: true,
        headlineAr: true,
        headlineEn: true,
        bioAr: true,
        bioEn: true,
        preferredLocale: true,
        preferredTheme: true,
      },
    });
  }

  async updatePreferences(userId: string, rawInput: unknown) {
    const input = userPreferencesUpdateSchema.parse(rawInput ?? {});
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.preferredLocale ? { preferredLocale: input.preferredLocale } : {}),
        ...(input.preferredTheme ? { preferredTheme: input.preferredTheme } : {}),
      },
      select: {
        id: true,
        preferredLocale: true,
        preferredTheme: true,
      },
    });
  }

  // ============================================================
  // VERIFIED EMAIL LOGIN, SINGLE-USE VERIFICATION & PASSWORD RESET
  // ============================================================

  async loginWithEmail(rawInput: unknown, ip?: string, ua?: string) {
    const body = (rawInput || {}) as { email?: string; password?: string };
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !email.includes('@') || password.length < 6) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      await this.audit.log({ action: 'LOGIN_FAILED', entityType: 'User', ipAddress: ip });
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    if (user.status === 'SUSPENDED' || user.status === 'LOCKED') {
      throw new ForbiddenException('تم إيقاف هذا الحساب أو قفله من قبل الإدارة');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException(
        'تم قفل الحساب مؤقتاً بسبب محاولات دخول فاشلة متكررة. حاول بعد 15 دقيقة.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!user.emailVerifiedAt) {
      throw new ForbiddenException(
        'لم يتم توثيق هذا البريد الإلكتروني بعد. يرجى تأكيد البريد عبر الرابط المرسل قبل تسجيل الدخول به.',
      );
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      await this.recordPasswordFailure(user.id);
      await this.audit.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'EMAIL_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: ip,
      });
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    await this.staffChallenge(user, ip, ua);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'EMAIL_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: ip,
    });

    const sessionResult = await this.createSessionForUser({
      user,
      ipAddress: ip,
      userAgent: ua,
    });

    return {
      requiresPasskeyEnrollment: user.status === 'ENROLLMENT_PENDING',
      ...sessionResult,
    };
  }

  async requestEmailVerification(
    userId: string,
    rawBody: unknown,
    requestOrigin?: string,
    ip?: string,
  ) {
    const parsed = emailVerifyRequestSchema.parse(rawBody ?? {});
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        emailVerifiedAt: true,
        preferredLocale: true,
      },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const targetEmail = (parsed.email || user.email || '').trim().toLowerCase();
    if (!targetEmail) {
      throw new BadRequestException('يرجى إضافة بريد إلكتروني إلى ملفك الشخصي أولاً');
    }

    if (user.email?.toLowerCase() !== targetEmail) {
      const existingOwner = await this.prisma.user.findUnique({ where: { email: targetEmail } });
      if (existingOwner && existingOwner.id !== userId) {
        throw new ConflictException('هذا البريد الإلكتروني مستخدم بحساب آخر بالفعل');
      }
      await this.prisma.user.update({
        where: { id: userId },
        data: { email: targetEmail, emailVerifiedAt: null },
      });
    } else if (user.emailVerifiedAt) {
      return {
        alreadyVerified: true,
        sent: false,
        messageAr: 'هذا البريد الإلكتروني موثّق بالفعل.',
      };
    }

    const { rawToken, expiresAt } = await this.mailIntegrations.issueEmailActionToken({
      userId,
      email: targetEmail,
      purpose: 'EMAIL_VERIFY',
      ttlMinutes: 30,
    });

    const verifyUrl = this.mailIntegrations.buildEmailVerificationUrl(rawToken, requestOrigin);
    const isEn = user.preferredLocale === 'en';
    const dispatch = await this.mailIntegrations.dispatchEmail({
      dedupeKey: `email_verify_${userId}_${expiresAt.getTime()}`,
      category: 'EMAIL_VERIFICATION',
      recipientEmail: targetEmail,
      recipientName: user.fullName,
      subjectAr: isEn
        ? 'Verify Your Email Address — BOSLA Academy'
        : 'تأكيد البريد الإلكتروني — أكاديمية بوصلة',
      textAr: isEn
        ? `Hello ${user.fullName}, please open the single-use verification link (valid for 30 minutes): ${verifyUrl}`
        : `مرحباً ${user.fullName}، لتوثيق بريدك الإلكتروني افتح الرابط التالي (صالح لمدة 30 دقيقة ولمرة واحدة فقط): ${verifyUrl}`,
      htmlAr: isEn
        ? `
        <div dir="ltr" style="font-family: Arial, sans-serif; line-height: 1.7; color: #0C1444; padding: 20px;">
          <h2 style="color: #5E22DC;">Verify Your Email Address</h2>
          <p>Hello <strong>${user.fullName}</strong>,</p>
          <p>Click the button below to verify your email address on BOSLA Academy (single-use link valid for 30 minutes):</p>
          <p style="margin: 20px 0;">
            <a href="${verifyUrl}" style="background:#5E22DC;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">
              Verify Email
            </a>
          </p>
        </div>
      `
        : `
        <div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.8; color: #0F172A; padding: 20px;">
          <h2 style="color: #1536B5;">تأكيد البريد الإلكتروني</h2>
          <p>مرحباً <strong>${user.fullName}</strong>،</p>
          <p>اضغط على الزر التالي لتوثيق بريدك الإلكتروني في أكاديمية بوصلة (الرابط صالح لمرة واحدة لمدة 30 دقيقة):</p>
          <p style="margin: 20px 0;">
            <a href="${verifyUrl}" style="background:#1536B5;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">
              توثيق البريد الإلكتروني
            </a>
          </p>
        </div>
      `,
    });

    await this.audit.log({
      actorId: userId,
      action: 'EMAIL_VERIFICATION_REQUESTED',
      entityType: 'User',
      entityId: userId,
      ipAddress: ip,
      metadata: { email: targetEmail, dispatchStatus: dispatch.status },
    });

    return {
      sent: dispatch.ok,
      warningAr: dispatch.warningAr ?? null,
      messageAr: dispatch.ok
        ? 'تم إرسال رابط التوثيق إلى بريدك الإلكتروني.'
        : dispatch.warningAr || 'تعذر إرسال رابط التوثيق عبر البريد.',
    };
  }

  async confirmEmailVerification(rawBody: unknown, ip?: string) {
    const parsed = emailVerifyConfirmSchema.parse(rawBody ?? {});
    const tokenRecord = await this.mailIntegrations.consumeEmailActionToken(
      parsed.token,
      'EMAIL_VERIFY',
    );

    const user = await this.prisma.user.findUnique({
      where: { id: tokenRecord.userId },
      select: { id: true, email: true, status: true },
    });
    if (!user || user.email?.trim().toLowerCase() !== tokenRecord.email) {
      throw new BadRequestException('لم يعد البريد المرتبط بهذا الرابط مطابقاً لبريد الحساب الحالي');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date() },
    });

    await this.audit.log({
      actorId: user.id,
      action: 'EMAIL_ADDRESS_VERIFIED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: ip,
    });

    return {
      verified: true,
      email: user.email,
      messageAr: 'تم توثيق بريدك الإلكتروني بنجاح.',
    };
  }

  async requestEmailPasswordRecovery(
    rawBody: unknown,
    requestOrigin?: string,
    ip?: string,
  ) {
    const parsed = emailRecoveryRequestSchema.parse(rawBody ?? {});
    const email = parsed.email.trim().toLowerCase();
    const genericResponse = {
      accepted: true,
      messageAr:
        'إذا كان هذا البريد الإلكتروني مسجلاً وموثّقاً لدينا، فسيتم إرسال رابط استعادة كلمة المرور خلال لحظات.',
    };

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        fullName: true,
        email: true,
        emailVerifiedAt: true,
        status: true,
        preferredLocale: true,
      },
    });

    // Strict anti-enumeration & verified-email-only guarantee
    if (
      !user ||
      !user.email ||
      !user.emailVerifiedAt ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED'
    ) {
      return genericResponse;
    }

    const { rawToken, expiresAt } = await this.mailIntegrations.issueEmailActionToken({
      userId: user.id,
      email: user.email.toLowerCase(),
      purpose: 'PASSWORD_RESET',
      ttlMinutes: 30,
    });

    const resetUrl = this.mailIntegrations.buildPasswordResetUrl(rawToken, requestOrigin);
    const isResetEn = user.preferredLocale === 'en';
    await this.mailIntegrations.dispatchEmail({
      dedupeKey: `pwd_reset_${user.id}_${expiresAt.getTime()}`,
      category: 'PASSWORD_RESET',
      recipientEmail: user.email,
      recipientName: user.fullName,
      subjectAr: isResetEn
        ? 'Reset Your Password — BOSLA Academy'
        : 'استعادة كلمة المرور — أكاديمية بوصلة',
      textAr: isResetEn
        ? `Hello ${user.fullName}, use this single-use link to set a new password (valid for 30 minutes): ${resetUrl}`
        : `مرحباً ${user.fullName}، لتعيين كلمة مرور جديدة استخدم الرابط التالي (صالح لمرة واحدة ولمدة 30 دقيقة): ${resetUrl}`,
      htmlAr: isResetEn
        ? `
        <div dir="ltr" style="font-family: Arial, sans-serif; line-height: 1.7; color: #0C1444; padding: 20px;">
          <h2 style="color: #5E22DC;">Password Reset Request</h2>
          <p>Hello <strong>${user.fullName}</strong>,</p>
          <p>Click the button below to choose a new password (single-use link valid for 30 minutes):</p>
          <p style="margin: 20px 0;">
            <a href="${resetUrl}" style="background:#5E22DC;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">
              Set New Password
            </a>
          </p>
        </div>
      `
        : `
        <div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.8; color: #0F172A; padding: 20px;">
          <h2 style="color: #4A1FB0;">طلب استعادة كلمة المرور</h2>
          <p>مرحباً <strong>${user.fullName}</strong>،</p>
          <p>استخدم الزر التالي لتعيين كلمة مرور جديدة (صالح لمرة واحدة فقط لمدة 30 دقيقة):</p>
          <p style="margin: 20px 0;">
            <a href="${resetUrl}" style="background:#4A1FB0;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold;">
              تعيين كلمة مرور جديدة
            </a>
          </p>
        </div>
      `,
    });

    await this.audit.log({
      actorId: user.id,
      action: 'EMAIL_PASSWORD_RESET_REQUESTED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: ip,
    });

    return genericResponse;
  }

  async confirmEmailPasswordRecovery(rawBody: unknown, ip?: string) {
    const parsed = emailRecoveryConfirmSchema.parse(rawBody ?? {});
    const tokenRecord = await this.mailIntegrations.consumeEmailActionToken(
      parsed.token,
      'PASSWORD_RESET',
    );

    const user = await this.prisma.user.findUnique({
      where: { id: tokenRecord.userId },
      select: { id: true, email: true, emailVerifiedAt: true, status: true },
    });
    if (
      !user ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED' ||
      !user.emailVerifiedAt ||
      user.email?.toLowerCase() !== tokenRecord.email
    ) {
      throw new BadRequestException('الحساب موقوف أو البريد الإلكتروني غير مؤكد');
    }

    const newHash = await argon2.hash(parsed.newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: user.id,
      action: 'EMAIL_PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: ip,
    });

    return {
      resetCompleted: true,
      messageAr: 'تم تحديث كلمة المرور بنجاح عبر البريد الموثّق وإنهاء الجلسات السابقة.',
    };
  }

  // ============================================================
  // WHATSAPP OTP VERIFICATION FLOWS (REGISTRATION, RECOVERY, LOGIN, PROFILE)
  // ============================================================

  private hashOpaqueToken(rawToken: string): string {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  private signDummyWhatsappChallenge(payload: {
    purpose: OtpVerificationPurpose;
    maskedPhone: string;
    expiresAtMs: number;
    nextResendAtMs: number;
    resendCooldownSeconds: number;
    codeLength: number;
    resendCount: number;
    maxResendAttempts: number;
    maxVerifyAttempts: number;
  }): string {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.getOAuthStateSecret())
      .update(body)
      .digest('base64url');
    return `dummy.${body}.${sig}`;
  }

  private verifyDummyWhatsappChallenge(token: string, expectedPurpose: OtpVerificationPurpose) {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'dummy' || !parts[1] || !parts[2]) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة أو منتهية الصلاحية.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }
    const expectedSig = createHmac('sha256', this.getOAuthStateSecret())
      .update(parts[1])
      .digest('base64url');
    const sigBuf = Buffer.from(parts[2]);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }
    let parsed: {
      purpose: OtpVerificationPurpose;
      maskedPhone: string;
      expiresAtMs: number;
      nextResendAtMs: number;
      resendCooldownSeconds: number;
      codeLength: number;
      resendCount: number;
      maxResendAttempts: number;
      maxVerifyAttempts: number;
    };
    try {
      parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }
    if (parsed.purpose !== expectedPurpose) {
      throw new UnauthorizedException({
        message: 'رمز التحقق غير مخصص لهذه العملية.',
        code: 'OTP_PURPOSE_MISMATCH',
      });
    }
    if (parsed.expiresAtMs <= Date.now()) {
      throw new BadRequestException({
        message: 'انتهت صلاحية رمز التحقق. اطلب رمزًا جديدًا.',
        code: 'OTP_EXPIRED',
      });
    }
    return parsed;
  }

  private async ensureWhatsappProviderConfiguredOrThrow() {
    const rt = await this.whatsappSettings.resolveRuntimeConfig();
    if (!rt.isEnabled || !rt.apiPublicKey || (rt.hmacEnabled && !rt.apiSecretKey)) {
      throw new HttpException(
        {
          message: 'خدمة التحقق عبر واتساب غير متاحة أو غير مهيأة حاليًا من قبل الإدارة.',
          code: 'WHATSAPP_OTP_UNAVAILABLE',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return rt;
  }

  private createDummyChallengeResponse(
    purpose: OtpVerificationPurpose,
    maskedPhone: string,
    rt: {
      otpLength: number;
      expirySeconds: number;
      resendCooldownSeconds: number;
      maxVerifyAttempts: number;
      maxResendAttempts: number;
    },
  ) {
    const nowMs = Date.now();
    const expiresAtMs = nowMs + rt.expirySeconds * 1000;
    const nextResendAtMs = nowMs + rt.resendCooldownSeconds * 1000;
    const challengeToken = this.signDummyWhatsappChallenge({
      purpose,
      maskedPhone,
      expiresAtMs,
      nextResendAtMs,
      resendCooldownSeconds: rt.resendCooldownSeconds,
      codeLength: rt.otpLength,
      resendCount: 0,
      maxResendAttempts: rt.maxResendAttempts,
      maxVerifyAttempts: rt.maxVerifyAttempts,
    });
    return {
      challengeId: `dummy_${nowMs}`,
      challengeToken,
      maskedPhone,
      purpose,
      codeLength: rt.otpLength,
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresInSeconds: rt.expirySeconds,
      nextResendAt: new Date(nextResendAtMs).toISOString(),
      resendCooldownSeconds: rt.resendCooldownSeconds,
      maxVerifyAttempts: rt.maxVerifyAttempts,
      maxResendAttempts: rt.maxResendAttempts,
    };
  }

  private resendDummyChallengeResponse(
    token: string,
    purpose: OtpVerificationPurpose,
  ) {
    const parsed = this.verifyDummyWhatsappChallenge(token, purpose);
    const nowMs = Date.now();
    if (parsed.nextResendAtMs > nowMs) {
      const waitSeconds = Math.max(1, Math.ceil((parsed.nextResendAtMs - nowMs) / 1000));
      throw new HttpException(
        {
          message: `يرجى الانتظار ${waitSeconds} ثانية قبل إعادة الإرسال.`,
          code: 'OTP_COOLDOWN_ACTIVE',
          retryAfterSeconds: waitSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (parsed.resendCount >= parsed.maxResendAttempts) {
      throw new HttpException(
        {
          message: 'تم استنفاد الحد الأقصى لمرات إعادة إرسال الرمز.',
          code: 'OTP_MAX_RESENDS',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const nextResendCount = parsed.resendCount + 1;
    const nextResendAtMs = nowMs + parsed.resendCooldownSeconds * 1000;
    const nextExpiresAtMs = Math.max(parsed.expiresAtMs, nowMs + 120_000);
    const challengeToken = this.signDummyWhatsappChallenge({
      ...parsed,
      expiresAtMs: nextExpiresAtMs,
      nextResendAtMs,
      resendCount: nextResendCount,
    });
    return {
      challengeId: `dummy_${nowMs}`,
      challengeToken,
      maskedPhone: parsed.maskedPhone,
      purpose,
      codeLength: parsed.codeLength,
      expiresAt: new Date(nextExpiresAtMs).toISOString(),
      expiresInSeconds: Math.max(30, Math.round((nextExpiresAtMs - nowMs) / 1000)),
      nextResendAt: new Date(nextResendAtMs).toISOString(),
      resendCooldownSeconds: parsed.resendCooldownSeconds,
      maxVerifyAttempts: parsed.maxVerifyAttempts,
      maxResendAttempts: parsed.maxResendAttempts,
      resendsRemaining: Math.max(0, parsed.maxResendAttempts - nextResendCount),
    };
  }

  async verifyPhoneRegistrationOtp(rawInput: unknown, ip?: string, ua?: string) {
    const parsed = phoneRegisterVerifyOtpSchema.parse(rawInput);
    const pendingTokenHash = this.hashOpaqueToken(parsed.registrationToken);

    const pending = await this.prisma.pendingRegistrationSession.findUnique({
      where: { tokenHash: pendingTokenHash },
    });
    if (!pending || pending.completedAt || pending.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        message: 'انتهت صلاحية جلسة التسجيل أو تم إتمامها مسبقًا. أعد إدخال بياناتك.',
        code: 'REGISTRATION_SESSION_INVALID',
      });
    }

    const verifiedChallenge = await this.whatsappOtp.verifyChallenge({
      challengeToken: parsed.challengeToken,
      code: parsed.code,
      expectedPurpose: 'REGISTRATION',
      expectedRegistrationSessionId: pending.id,
      ipAddress: ip,
      consumeImmediately: false,
    });

    const now = new Date();
    const user = await this.prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { phoneE164: pending.phoneE164 },
        select: { id: true },
      });
      if (existingUser) {
        throw new ConflictException('رقم الموبايل مسجل بالفعل في أكاديمية بوصلة');
      }

      const claimedPending = await tx.pendingRegistrationSession.updateMany({
        where: {
          id: pending.id,
          completedAt: null,
          expiresAt: { gt: now },
        },
        data: { completedAt: now },
      });
      if (claimedPending.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم إتمام جلسة التسجيل مسبقًا أو انتهت صلاحيتها.',
          code: 'REGISTRATION_SESSION_ALREADY_CONSUMED',
        });
      }

      const createdUser = await tx.user.create({
        data: {
          fullName: pending.fullName,
          phoneE164: pending.phoneE164,
          phoneVerifiedAt: verifiedChallenge.verifiedAt ?? now,
          passwordHash: pending.passwordHash,
          role: 'STUDENT',
          status: 'ACTIVE',
          authProvider: 'PHONE_PASSWORD',
          termsAcceptedAt: pending.termsAcceptedAt,
          privacyAcceptedAt: pending.privacyAcceptedAt,
        },
      });

      await tx.pendingRegistrationSession.update({
        where: { id: pending.id },
        data: { createdUserId: createdUser.id },
      });

      const consumedChallenge = await tx.otpVerificationChallenge.updateMany({
        where: {
          id: verifiedChallenge.id,
          status: 'VERIFIED',
          consumedAt: null,
        },
        data: {
          status: 'CONSUMED',
          consumedAt: now,
          userId: createdUser.id,
        },
      });
      if (consumedChallenge.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا.',
          code: 'OTP_REPLAY_DETECTED',
        });
      }

      return createdUser;
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'REGISTER_PHONE_WHATSAPP_VERIFIED',
      entityType: 'User',
      entityId: user.id,
      metadata: {
        maskedPhone: maskPhoneE164(user.phoneE164),
        challengeId: verifiedChallenge.id,
      },
      ipAddress: ip,
    });

    const sessionResult = await this.createSessionForUser({
      user,
      ipAddress: ip,
      userAgent: ua,
    });

    return {
      requiresPasskeyEnrollment: false,
      ...sessionResult,
    };
  }

  async resendPhoneRegistrationOtp(rawInput: unknown, ip?: string) {
    const parsed = phoneRegisterResendOtpSchema.parse(rawInput);
    const pendingTokenHash = this.hashOpaqueToken(parsed.registrationToken);

    const pending = await this.prisma.pendingRegistrationSession.findUnique({
      where: { tokenHash: pendingTokenHash },
    });
    if (!pending || pending.completedAt || pending.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        message: 'انتهت صلاحية جلسة التسجيل. أعد المحاولة.',
        code: 'REGISTRATION_SESSION_INVALID',
      });
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { phoneE164: pending.phoneE164 },
      select: { id: true },
    });
    if (existingUser) {
      throw new ConflictException('رقم الموبايل مسجل بالفعل في أكاديمية بوصلة');
    }

    const resent = await this.whatsappOtp.resendChallenge({
      challengeToken: parsed.challengeToken,
      expectedPurpose: 'REGISTRATION',
      expectedRegistrationSessionId: pending.id,
      ipAddress: ip,
    });

    if (resent.challengeId !== pending.activeChallengeId) {
      await this.prisma.pendingRegistrationSession.update({
        where: { id: pending.id },
        data: { activeChallengeId: resent.challengeId },
      });
    }

    return resent;
  }

  async requestWhatsappPasswordRecovery(rawInput: unknown, ip?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordRecovery) {
      throw new ForbiddenException('استعادة كلمة المرور عبر واتساب غير مفعلة حاليًا من قبل الإدارة.');
    }

    const rt = await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappPhoneChallengeRequestSchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    const user = await this.prisma.user.findUnique({
      where: { phoneE164 },
      select: {
        id: true,
        phoneE164: true,
        phoneVerifiedAt: true,
        status: true,
        preferredLocale: true,
      },
    });

    // Strict security & anti-enumeration: ONLY verified phones on non-suspended accounts trigger real OTP
    if (
      !user ||
      !user.phoneVerifiedAt ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED'
    ) {
      return this.createDummyChallengeResponse(
        'PASSWORD_RECOVERY',
        maskPhoneE164(phoneE164),
        rt,
      );
    }

    return this.whatsappOtp.issueChallenge({
      phoneE164,
      purpose: 'PASSWORD_RECOVERY',
      userId: user.id,
      lang: parsed.lang || (user.preferredLocale === 'en' ? 'en' : 'ar'),
      ipAddress: ip,
      metadata: { flow: 'password_recovery' },
    });
  }

  async resendWhatsappPasswordRecovery(rawInput: unknown, ip?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordRecovery) {
      throw new ForbiddenException('استعادة كلمة المرور عبر واتساب غير مفعلة حاليًا من قبل الإدارة.');
    }
    await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappOtpResendSchema.parse(rawInput);

    if (parsed.challengeToken.startsWith('dummy.')) {
      return this.resendDummyChallengeResponse(parsed.challengeToken, 'PASSWORD_RECOVERY');
    }

    return this.whatsappOtp.resendChallenge({
      challengeToken: parsed.challengeToken,
      expectedPurpose: 'PASSWORD_RECOVERY',
      ipAddress: ip,
    });
  }

  async verifyWhatsappPasswordRecovery(rawInput: unknown, ip?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordRecovery) {
      throw new ForbiddenException('استعادة كلمة المرور عبر واتساب غير مفعلة حاليًا من قبل الإدارة.');
    }
    await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappOtpVerifySchema.parse(rawInput);

    if (parsed.challengeToken.startsWith('dummy.')) {
      this.verifyDummyWhatsappChallenge(parsed.challengeToken, 'PASSWORD_RECOVERY');
      throw new UnauthorizedException({
        message: 'رمز التحقق غير صحيح أو الرقم غير موثّق للاستعادة.',
        code: 'OTP_INVALID_CODE',
      });
    }

    const verifiedChallenge = await this.whatsappOtp.verifyChallenge({
      challengeToken: parsed.challengeToken,
      code: parsed.code,
      expectedPurpose: 'PASSWORD_RECOVERY',
      ipAddress: ip,
      consumeImmediately: false,
    });

    if (!verifiedChallenge.userId) {
      throw new UnauthorizedException('تعذر مطابقة الحساب لطلب الاستعادة');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: verifiedChallenge.userId },
      select: {
        id: true,
        fullName: true,
        phoneE164: true,
        phoneVerifiedAt: true,
        status: true,
      },
    });
    if (
      !user ||
      !user.phoneVerifiedAt ||
      user.phoneE164 !== verifiedChallenge.phoneE164 ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED'
    ) {
      throw new ForbiddenException('هذا الحساب غير مؤهل للاستعادة عبر واتساب');
    }

    const rawResetToken = randomBytes(32).toString('base64url');
    const tokenHash = this.hashOpaqueToken(rawResetToken);
    const now = new Date();
    const resetExpiresAt = new Date(now.getTime() + 15 * 60_000);

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.otpVerificationChallenge.updateMany({
        where: {
          id: verifiedChallenge.id,
          status: 'VERIFIED',
          consumedAt: null,
        },
        data: {
          status: 'CONSUMED',
          consumedAt: now,
        },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا.',
          code: 'OTP_REPLAY_DETECTED',
        });
      }

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          method: 'WHATSAPP_OTP',
          expiresAt: resetExpiresAt,
        },
      });
    });

    await this.audit.log({
      actorId: user.id,
      action: 'RECOVERY_WHATSAPP_VERIFIED',
      entityType: 'User',
      entityId: user.id,
      metadata: {
        maskedPhone: maskPhoneE164(user.phoneE164),
        challengeId: verifiedChallenge.id,
      },
      ipAddress: ip,
    });

    return {
      verified: true,
      resetToken: rawResetToken,
      fullName: user.fullName,
      expiresAt: resetExpiresAt.toISOString(),
      messageAr: 'تم التحقق من رقم هاتفك عبر واتساب. يمكنك الآن تعيين كلمة مرور جديدة.',
    };
  }

  async requestWhatsappLogin(rawInput: unknown, ip?: string, ua?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordlessLogin) {
      throw new ForbiddenException('تسجيل الدخول برمز واتساب غير مفعل حاليًا من قبل الإدارة.');
    }

    const rt = await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappPhoneChallengeRequestSchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    const user = await this.prisma.user.findUnique({
      where: { phoneE164 },
      select: {
        id: true,
        phoneVerifiedAt: true,
        status: true,
        lockedUntil: true,
        preferredLocale: true,
      },
    });

    if (
      !user ||
      !user.phoneVerifiedAt ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED' ||
      (user.lockedUntil && user.lockedUntil > new Date())
    ) {
      return this.createDummyChallengeResponse('PASSWORDLESS_LOGIN', maskPhoneE164(phoneE164), rt);
    }

    return this.whatsappOtp.issueChallenge({
      phoneE164,
      purpose: 'PASSWORDLESS_LOGIN',
      userId: user.id,
      lang: parsed.lang || (user.preferredLocale === 'en' ? 'en' : 'ar'),
      ipAddress: ip,
      userAgent: ua,
      metadata: { flow: 'passwordless_login' },
    });
  }

  async resendWhatsappLogin(rawInput: unknown, ip?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordlessLogin) {
      throw new ForbiddenException('تسجيل الدخول برمز واتساب غير مفعل حاليًا من قبل الإدارة.');
    }
    await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappOtpResendSchema.parse(rawInput);

    if (parsed.challengeToken.startsWith('dummy.')) {
      return this.resendDummyChallengeResponse(parsed.challengeToken, 'PASSWORDLESS_LOGIN');
    }

    return this.whatsappOtp.resendChallenge({
      challengeToken: parsed.challengeToken,
      expectedPurpose: 'PASSWORDLESS_LOGIN',
      ipAddress: ip,
    });
  }

  async verifyWhatsappLogin(rawInput: unknown, ip?: string, ua?: string) {
    const caps = await this.whatsappSettings.getPublicCapabilities();
    if (!caps.enablePasswordlessLogin) {
      throw new ForbiddenException('تسجيل الدخول برمز واتساب غير مفعل حاليًا من قبل الإدارة.');
    }
    await this.ensureWhatsappProviderConfiguredOrThrow();
    const parsed = whatsappOtpVerifySchema.parse(rawInput);

    if (parsed.challengeToken.startsWith('dummy.')) {
      this.verifyDummyWhatsappChallenge(parsed.challengeToken, 'PASSWORDLESS_LOGIN');
      throw new UnauthorizedException({
        message: 'رمز التحقق غير صحيح أو الرقم غير موثّق للدخول عبر واتساب.',
        code: 'OTP_INVALID_CODE',
      });
    }

    const verifiedChallenge = await this.whatsappOtp.verifyChallenge({
      challengeToken: parsed.challengeToken,
      code: parsed.code,
      expectedPurpose: 'PASSWORDLESS_LOGIN',
      ipAddress: ip,
      consumeImmediately: false,
    });

    if (!verifiedChallenge.userId) {
      throw new UnauthorizedException('بيانات التحقق غير مرتبطة بحساب صالح');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: verifiedChallenge.userId },
    });
    if (
      !user ||
      !user.phoneVerifiedAt ||
      user.phoneE164 !== verifiedChallenge.phoneE164 ||
      user.status === 'SUSPENDED' ||
      user.status === 'LOCKED'
    ) {
      throw new ForbiddenException('هذا الحساب غير مؤهل لتسجيل الدخول عبر واتساب');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException(
        'تم قفل الحساب مؤقتاً بسبب محاولات دخول فاشلة متكررة. حاول بعد 15 دقيقة.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.otpVerificationChallenge.updateMany({
        where: {
          id: verifiedChallenge.id,
          status: 'VERIFIED',
          consumedAt: null,
        },
        data: {
          status: 'CONSUMED',
          consumedAt: now,
        },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا.',
          code: 'OTP_REPLAY_DETECTED',
        });
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
    });

    await this.audit.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'LOGIN_WHATSAPP_OTP_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      metadata: {
        maskedPhone: maskPhoneE164(user.phoneE164),
        challengeId: verifiedChallenge.id,
      },
      ipAddress: ip,
    });

    const sessionResult = await this.createSessionForUser({
      user,
      ipAddress: ip,
      userAgent: ua,
    });

    return {
      requiresPasskeyEnrollment: user.status === 'ENROLLMENT_PENDING',
      ...sessionResult,
    };
  }

  async requestUserPhoneOtp(
    userId: string,
    sessionId: string,
    rawInput: unknown,
    ip?: string,
    ua?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phoneE164: true,
        phoneVerifiedAt: true,
        authProvider: true,
        preferredLocale: true,
      },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const parsed = whatsappPhoneChallengeRequestSchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    if (user.phoneE164 === phoneE164 && user.phoneVerifiedAt) {
      throw new BadRequestException('رقم الهاتف هذا موثّق بالفعل في حسابك.');
    }

    const owner = await this.prisma.user.findUnique({
      where: { phoneE164 },
      select: { id: true },
    });
    if (owner && owner.id !== userId) {
      throw new ConflictException('رقم الموبايل مسجل بالفعل في حساب آخر.');
    }

    const isChange = Boolean(user.phoneE164 && user.phoneE164 !== phoneE164);
    const purpose: OtpVerificationPurpose = isChange
      ? 'CHANGE_PHONE'
      : user.authProvider === 'GOOGLE'
        ? 'GOOGLE_PHONE_LINK'
        : 'ADD_PHONE';

    return this.whatsappOtp.issueChallenge({
      phoneE164,
      purpose,
      userId,
      sessionId,
      lang: parsed.lang || (user.preferredLocale === 'en' ? 'en' : 'ar'),
      ipAddress: ip,
      userAgent: ua,
      metadata: {
        flow: isChange
          ? 'phone_change'
          : user.authProvider === 'GOOGLE'
            ? 'google_phone_link'
            : 'phone_add',
      },
    });
  }

  async resendUserPhoneOtp(
    userId: string,
    sessionId: string,
    rawInput: unknown,
    ip?: string,
  ) {
    const parsed = whatsappOtpResendSchema.parse(rawInput);
    const challengeTokenHash = this.hashOpaqueToken(parsed.challengeToken);
    const challenge = await this.prisma.otpVerificationChallenge.findUnique({
      where: { challengeTokenHash },
      select: { purpose: true },
    });
    if (
      !challenge ||
      (challenge.purpose !== 'ADD_PHONE' &&
        challenge.purpose !== 'CHANGE_PHONE' &&
        challenge.purpose !== 'GOOGLE_PHONE_LINK')
    ) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة لتحديث رقم الهاتف.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }

    return this.whatsappOtp.resendChallenge({
      challengeToken: parsed.challengeToken,
      expectedPurpose: challenge.purpose,
      expectedUserId: userId,
      expectedSessionId: sessionId,
      ipAddress: ip,
    });
  }

  async confirmUserPhoneOtp(
    userId: string,
    sessionId: string,
    rawInput: unknown,
    ip?: string,
  ) {
    const parsed = whatsappOtpVerifySchema.parse(rawInput);
    const challengeTokenHash = this.hashOpaqueToken(parsed.challengeToken);
    const preview = await this.prisma.otpVerificationChallenge.findUnique({
      where: { challengeTokenHash },
      select: { purpose: true },
    });
    if (
      !preview ||
      (preview.purpose !== 'ADD_PHONE' &&
        preview.purpose !== 'CHANGE_PHONE' &&
        preview.purpose !== 'GOOGLE_PHONE_LINK')
    ) {
      throw new UnauthorizedException({
        message: 'جلسة التحقق غير صالحة أو منتهية الصلاحية.',
        code: 'OTP_CHALLENGE_INVALID',
      });
    }

    const verifiedChallenge = await this.whatsappOtp.verifyChallenge({
      challengeToken: parsed.challengeToken,
      code: parsed.code,
      expectedPurpose: preview.purpose,
      expectedUserId: userId,
      expectedSessionId: sessionId,
      ipAddress: ip,
      consumeImmediately: false,
    });

    const now = new Date();
    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const conflict = await tx.user.findUnique({
        where: { phoneE164: verifiedChallenge.phoneE164 },
        select: { id: true },
      });
      if (conflict && conflict.id !== userId) {
        throw new ConflictException('رقم الموبايل مستخدم بالفعل في حساب آخر.');
      }

      const consumed = await tx.otpVerificationChallenge.updateMany({
        where: {
          id: verifiedChallenge.id,
          status: 'VERIFIED',
          consumedAt: null,
        },
        data: {
          status: 'CONSUMED',
          consumedAt: now,
        },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException({
          message: 'تم استخدام رمز التحقق مسبقًا.',
          code: 'OTP_REPLAY_DETECTED',
        });
      }

      return tx.user.update({
        where: { id: userId },
        data: {
          phoneE164: verifiedChallenge.phoneE164,
          phoneVerifiedAt: verifiedChallenge.verifiedAt ?? now,
        },
        select: {
          id: true,
          phoneE164: true,
          phoneVerifiedAt: true,
        },
      });
    });

    await this.audit.log({
      actorId: userId,
      action:
        preview.purpose === 'CHANGE_PHONE'
          ? 'USER_PHONE_CHANGED_VERIFIED'
          : preview.purpose === 'GOOGLE_PHONE_LINK'
            ? 'GOOGLE_USER_PHONE_VERIFIED'
            : 'USER_PHONE_WHATSAPP_VERIFIED',
      entityType: 'User',
      entityId: userId,
      metadata: {
        maskedPhone: maskPhoneE164(updatedUser.phoneE164),
        challengeId: verifiedChallenge.id,
      },
      ipAddress: ip,
    });

    return {
      verified: true,
      phoneE164: updatedUser.phoneE164,
      phoneVerifiedAt: updatedUser.phoneVerifiedAt?.toISOString() ?? null,
      messageAr: 'تم توثيق رقم هاتفك عبر واتساب وتحديث الحساب بنجاح.',
    };
  }

  async updateUserPhoneDirectly(userId: string, rawInput: unknown, ip?: string) {
    const parsed = userPhoneUpdateDirectSchema.parse(rawInput);
    const phoneE164 = normalizePhoneToE164(parsed.phoneNumber, parsed.countryCode);
    if (!phoneE164) {
      throw new BadRequestException('أدخل رقم موبايل صحيحاً');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phoneE164: true, phoneVerifiedAt: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');

    const conflict = await this.prisma.user.findUnique({
      where: { phoneE164 },
      select: { id: true },
    });
    if (conflict && conflict.id !== userId) {
      throw new ConflictException('رقم الموبايل مسجل بالفعل في حساب آخر.');
    }

    const isAdding = !user.phoneE164;
    const isChanging = Boolean(user.phoneE164 && user.phoneE164 !== phoneE164);
    const caps = await this.whatsappSettings.getPublicCapabilities();

    if ((isAdding && caps.verifyAddedPhone) || (isChanging && caps.verifyPhoneChange)) {
      throw new BadRequestException({
        message: 'تتطلب سياسة المنصة التحقق من رقم الهاتف عبر واتساب لإتمام هذا الإجراء.',
        code: 'WHATSAPP_OTP_REQUIRED',
      });
    }

    if (!isAdding && !isChanging) {
      return {
        updated: true,
        phoneE164: user.phoneE164,
        phoneVerifiedAt: user.phoneVerifiedAt?.toISOString() ?? null,
      };
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        phoneE164,
        phoneVerifiedAt: null,
      },
      select: {
        id: true,
        phoneE164: true,
        phoneVerifiedAt: true,
      },
    });

    await this.audit.log({
      actorId: userId,
      action: isChanging ? 'USER_PHONE_CHANGED_UNVERIFIED' : 'USER_PHONE_ADDED_UNVERIFIED',
      entityType: 'User',
      entityId: userId,
      metadata: {
        maskedPhone: maskPhoneE164(updated.phoneE164),
      },
      ipAddress: ip,
    });

    return {
      updated: true,
      phoneE164: updated.phoneE164,
      phoneVerifiedAt: null,
      messageAr: 'تم تحديث رقم الهاتف في حسابك.',
    };
  }
}
