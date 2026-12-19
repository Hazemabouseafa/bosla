import type { PrismaService } from './prisma.service';

export function staffMfaRequired(roles: readonly string[]) {
  return process.env.STAFF_MFA_REQUIRED === 'true' &&
    roles.some(role => role !== 'STUDENT' && role !== 'AFFILIATE_SELLER');
}

// Throttle notifications per incident class. Never include credentials, OTPs or phone numbers.
export async function securityAlert(db: PrismaService, kind: 'lockout' | 'otp' | 'mail', subject = 'provider') {
  const lockout = kind === 'lockout';
  try {
    const admins = await db.user.findMany({
      where: { status: 'ACTIVE', OR: [
        { role: { in: ['SUPER_ADMIN', 'ADMIN'] } },
        { id: { in: (await db.userRoleAssignment.findMany({
          where: { role: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } } }, select: { userId: true },
        })).map(row => row.userId) } },
      ] },
      select: { id: true },
    });
    if (!admins.length) return;
    await db.notification.createMany({
      data: admins.map(({ id }) => ({
        userId: id, type: 'SECURITY_ALERT' as const,
        dedupKey: 'security:' + kind + ':' + subject + ':' + Math.floor(Date.now() / 900000),
        titleAr: kind === 'mail' ? 'تعذر إرسال البريد' : lockout ? 'قفل مؤقت بعد محاولات دخول متكررة' : 'تعذر تنفيذ طلب تحقق واتساب',
        titleEn: kind === 'mail' ? 'Email delivery failed' : lockout ? 'Repeated failed sign-ins' : 'WhatsApp OTP delivery or verification failure',
        bodyAr: kind === 'mail' ? 'راجع سجل الإرسال وإعدادات البريد.' : lockout ? 'راجع سجل التدقيق لمعرفة الحساب المتأثر. مدة القفل ١٥ دقيقة.' : 'راجع حالة اتصال عربي بوت وسجل الإرسال ورصيد الرسائل.',
        bodyEn: kind === 'mail' ? 'Review mail settings and delivery logs.' : lockout ? 'Check the audit log. The account is locked for 15 minutes.' : 'Check ArabyBot connection, quota and delivery logs.',
        actionUrl: '/admin',
      })), skipDuplicates: true,
    });
  } catch {
    console.error('Security notification unavailable', kind);
  }
}
