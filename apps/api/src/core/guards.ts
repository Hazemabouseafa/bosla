import { staffMfaRequired } from './security-policy';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { UserRole } from '@bosla/db';
import type { PermissionCode } from '@bosla/shared';
import { PrismaService } from './prisma.service';
import {
  ALLOW_PENDING_ENROLLMENT_KEY,
  AuthenticatedContextUser,
  EXACT_SUPER_ADMIN_KEY,
  PERMISSIONS_KEY,
  ROLES_KEY,
  SKIP_CSRF_KEY,
} from './decorators';
import { resolveUserAccess, roleMatchesRequired } from './rbac-resolver';

export const SESSION_COOKIE_NAME = 'bosla_session';

export function hashSessionToken(rawToken: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.trim().length < 16) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SESSION_SECRET is missing or too weak in production');
    }
  }
  const effectiveSecret =
    secret || 'dev_only_replace_with_64_char_random_secret_for_production_use';
  return createHash('sha256').update(`${effectiveSecret}:${rawToken}`).digest('hex');
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const rawCookie: string | undefined = request.cookies?.[SESSION_COOKIE_NAME];
    if (!rawCookie) {
      throw new UnauthorizedException('يلزم تسجيل الدخول للوصول إلى هذا المورد');
    }

    const tokenHash = hashSessionToken(rawCookie);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجددًا');
    }

    if (session.user.status === 'SUSPENDED' || session.user.status === 'LOCKED') {
      throw new ForbiddenException('الحساب موقوف أو مقفل مؤقتًا');
    }

    const allowPending = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PENDING_ENROLLMENT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (session.user.status === 'ENROLLMENT_PENDING' && !allowPending) {
      throw new ForbiddenException({
        code: 'PASSKEY_ENROLLMENT_REQUIRED',
        message: 'يلزم إتمام خطوة تأمين الحساب أولاً قبل تفعيل الوصول',
      });
    }

    const access = await resolveUserAccess(this.prisma, session.user.id, session.user.role);
    if (staffMfaRequired(access.roles) && !session.staffVerifiedAt) {
      throw new UnauthorizedException('سجّل الدخول مجددًا لتأكيد حساب الفريق');
    }
    const authUser: AuthenticatedContextUser = {
      id: session.user.id,
      sessionId: session.id,
      role: session.user.role,
      roles: access.roles,
      permissions: access.permissions,
      sellerId: access.sellerId,
      organizationIds: access.organizationIds,
      status: session.user.status,
      fullName: session.user.fullName,
      email: session.user.email,
      phoneE164: session.user.phoneE164,
      csrfSecret: session.csrfSecret,
      lastRecentAuthAt: session.lastRecentAuthAt,
    };

    request.authUser = authUser;
    return true;
  }
}

@Injectable()
export class OptionalSessionAuthGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const rawCookie: string | undefined = request.cookies?.[SESSION_COOKIE_NAME];
    if (!rawCookie) return true;

    const tokenHash = hashSessionToken(rawCookie);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (session && !session.revokedAt && session.expiresAt > new Date() && session.user.status === 'ACTIVE') {
      const access = await resolveUserAccess(this.prisma, session.user.id, session.user.role);
      if (staffMfaRequired(access.roles) && !session.staffVerifiedAt) return true;
      request.authUser = {
        id: session.user.id,
        sessionId: session.id,
        role: session.user.role,
        roles: access.roles,
        permissions: access.permissions,
        sellerId: access.sellerId,
        organizationIds: access.organizationIds,
        status: session.user.status,
        fullName: session.user.fullName,
        email: session.user.email,
        phoneE164: session.user.phoneE164,
        csrfSecret: session.csrfSecret,
        lastRecentAuthAt: session.lastRecentAuthAt,
      } satisfies AuthenticatedContextUser;
    }
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requireExactSuperAdmin = this.reflector.getAllAndOverride<boolean>(
      EXACT_SUPER_ADMIN_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<PermissionCode[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (
      !requireExactSuperAdmin &&
      (!requiredRoles || requiredRoles.length === 0) &&
      (!requiredPermissions || requiredPermissions.length === 0)
    ) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedContextUser | undefined = request.authUser;
    if (!user) {
      throw new UnauthorizedException('يلزم تسجيل الدخول');
    }

    const effectiveRoles =
      Array.isArray(user.roles) && user.roles.length > 0 ? user.roles : ([user.role] as any);
    if (requireExactSuperAdmin) {
      const hasSuperAdmin =
        user.role === 'SUPER_ADMIN' || effectiveRoles.includes('SUPER_ADMIN');
      if (!hasSuperAdmin) {
        throw new ForbiddenException('هذا الإجراء متاح للمدير الأعلى (SUPER_ADMIN) فقط');
      }
    }
    if (requiredRoles && requiredRoles.length > 0 && !roleMatchesRequired(effectiveRoles, requiredRoles)) {
      throw new ForbiddenException('ليس لديك صلاحية تنفيذ هذا الإجراء');
    }

    if (requiredPermissions && requiredPermissions.length > 0) {
      const permSet = new Set<PermissionCode>(user.permissions || []);
      const hasAll = requiredPermissions.every((p) => permSet.has(p));
      if (!hasAll) {
        throw new ForbiddenException('ليس لديك الصلاحية المحددة لتنفيذ هذا الإجراء');
      }
    }

    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const method = (request.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skipCsrf) return true;

    const user: AuthenticatedContextUser | undefined = request.authUser;
    // CSRF binds to authenticated cookie sessions
    if (!user) return true;

    const headerToken = request.headers['x-csrf-token'];
    const tokenValue = typeof headerToken === 'string' ? headerToken : '';
    const expectedValue = user.csrfSecret || '';
    const providedBuf = Buffer.from(tokenValue, 'utf8');
    const expectedBuf = Buffer.from(expectedValue, 'utf8');
    if (
      !tokenValue ||
      !expectedValue ||
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new ForbiddenException({
        code: 'CSRF_INVALID',
        message: 'انتهت جلسة الأمان، حدّث الصفحة وحاول مرة أخرى',
      });
    }
    return true;
  }
}
