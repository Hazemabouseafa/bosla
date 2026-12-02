'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import {
  Bell,
  BookOpen,
  Compass,
  Copy,
  Fingerprint,
  Globe,
  KeyRound,
  Lock,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { DashboardShell, type DashboardNavItem } from '@/components/layout/DashboardShell';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import {
  WhatsAppOtpStepCard,
  type WhatsAppOtpChallengeView,
} from '@/components/auth/WhatsAppOtpStepCard';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  PasswordInput,
  inputClassName,
  selectClassName,
} from '@/components/ui/primitives';

export default function StudentSettingsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, refreshSession, pushToast } = useAuth();
  useI18nScopes(['learning', 'auth']);
  const { locale, isEn, t, formatDate, formatNumber, formatApiError } = useI18n();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [headlineAr, setHeadlineAr] = useState('');
  const [bioAr, setBioAr] = useState('');

  const [passkeys, setPasskeys] = useState<any[]>([]);
  const [newPasskeyName, setNewPasskeyName] = useState('');
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<{
    notifyOnNewStudentQuestion: boolean;
    notifyOnInstructorReply: boolean;
    notifyOnDiscussionReply: boolean;
    notifyOnAcceptedAnswer: boolean;
  } | null>(null);

  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPass, setReauthPass] = useState('');
  const [recentlyReauthed, setRecentlyReauthed] = useState(false);

  const [busy, setBusy] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [phoneCountryCode, setPhoneCountryCode] = useState('+20');
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneOtpChallenge, setPhoneOtpChallenge] = useState<WhatsAppOtpChallengeView | null>(null);
  const [phoneOtpError, setPhoneOtpError] = useState<string | null>(null);
  const [phoneAttemptsRemaining, setPhoneAttemptsRemaining] = useState<number | null>(null);
  const [phoneCooldownUntilMs, setPhoneCooldownUntilMs] = useState<number | null>(null);
  const [phoneOtpResending, setPhoneOtpResending] = useState(false);
  const [whatsappCaps, setWhatsappCaps] = useState<{
    enabled: boolean;
    verifyAddedPhone: boolean;
    verifyPhoneChange: boolean;
    optionalVerifyForGoogleUsers: boolean;
    defaultCountryCode: string;
  } | null>(null);

  const loadSecurityData = async () => {
    try {
      const [pks, prefs, provs] = await Promise.all([
        apiFetch<any[]>('/auth/passkeys'),
        apiFetch<any>('/notifications/preferences').catch(() => null),
        apiFetch<any>('/auth/providers').catch(() => null),
      ]);
      setPasskeys(pks);
      if (prefs) setNotifPrefs(prefs);
      if (provs?.whatsappOtp) {
        setWhatsappCaps(provs.whatsappOtp);
        if (provs.whatsappOtp.defaultCountryCode) {
          setPhoneCountryCode(provs.whatsappOtp.defaultCountryCode);
        }
      }
    } catch {
      setPasskeys([]);
    }
  };

  const handleTogglePref = async (
    key:
      | 'notifyOnNewStudentQuestion'
      | 'notifyOnInstructorReply'
      | 'notifyOnDiscussionReply'
      | 'notifyOnAcceptedAnswer',
    val: boolean,
  ) => {
    try {
      const updated = await apiFetch<any>('/notifications/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ [key]: val }),
      });
      setNotifPrefs(updated);
      pushToast(
        isEn ? 'Notification preferences updated' : 'تم تحديث تفضيلات الإشعارات',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Failed to save notification preferences' : 'تعذر حفظ تفضيلات الإشعارات'),
        ),
        'error',
      );
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?next=/student/settings');
      return;
    }
    setFullName(user.fullName || '');
    setEmail(user.email || '');
    setPhoneInput(user.phoneE164 || '');
    setHeadlineAr(user.headlineAr || '');
    setBioAr(user.bioAr || '');
    void loadSecurityData();
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const token = sp.get('verifyEmailToken');
      if (token) {
        void apiFetch('/auth/email/verify/confirm', {
          method: 'POST',
          body: JSON.stringify({ token }),
        })
          .then(async () => {
            await refreshSession();
            pushToast(t('auth.emailVerifiedToast'), 'success');
            router.replace('/student/settings');
          })
          .catch((err: any) => {
            pushToast(
              formatApiError(err?.code, err?.message || t('auth.emailVerifyInvalid')),
              'error',
            );
          });
      }
    }
  }, [authLoading, user, router, refreshSession, pushToast, formatApiError, t]);

  const handleRequestEmailVerify = async () => {
    setError(null);
    setVerifyingEmail(true);
    try {
      const res = await apiFetch<any>('/auth/email/verify/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() || undefined }),
      });
      if (res?.warningAr || res?.warningEn) {
        pushToast(isEn ? res.warningEn || res.warningAr : res.warningAr, 'info');
      } else {
        pushToast(
          isEn
            ? res?.messageEn || res?.messageAr || 'Verification link sent to your email address'
            : res?.messageAr || 'تم إرسال رابط تأكيد البريد الإلكتروني إلى بريدك',
          'success',
        );
      }
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Unable to send verification link' : 'تعذر إرسال رابط التفعيل بالبريد'),
        ),
        'error',
      );
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleRequestPhoneOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setPhoneOtpError(null);
    setPhoneBusy(true);
    try {
      const challenge = await apiFetch<WhatsAppOtpChallengeView>('/auth/phone/request-otp', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: phoneCountryCode,
          phoneNumber: phoneInput.trim(),
        }),
      });
      setPhoneOtpChallenge(challenge);
      setPhoneAttemptsRemaining(null);
      setPhoneCooldownUntilMs(null);
      pushToast(
        isEn
          ? 'Verification code sent to your WhatsApp number'
          : 'تم إرسال رمز التحقق إلى رقمك عبر واتساب',
        'info',
      );
    } catch (err: any) {
      setPhoneOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Failed to send WhatsApp verification code' : 'تعذر إرسال رمز التحقق عبر واتساب'),
      );
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setPhoneCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleConfirmPhoneOtp = async (code: string) => {
    if (!phoneOtpChallenge) return;
    setPhoneBusy(true);
    setPhoneOtpError(null);
    try {
      const res = await apiFetch<{ phoneE164: string; messageAr?: string }>(
        '/auth/phone/confirm-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeToken: phoneOtpChallenge.challengeToken,
            code,
          }),
        },
      );
      setPhoneOtpChallenge(null);
      await refreshSession();
      pushToast(
        isEn
          ? 'Phone number verified and updated successfully'
          : res?.messageAr || 'تم توثيق رقم هاتفك عبر واتساب بنجاح',
        'success',
      );
    } catch (err: any) {
      setPhoneOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Verification failed' : 'فشل التحقق من الرمز'),
      );
      if (err instanceof ApiError && typeof err.attemptsRemaining === 'number') {
        setPhoneAttemptsRemaining(err.attemptsRemaining);
      }
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleResendPhoneOtp = async () => {
    if (!phoneOtpChallenge) return;
    setPhoneOtpResending(true);
    setPhoneOtpError(null);
    try {
      const next = await apiFetch<WhatsAppOtpChallengeView>('/auth/phone/resend-otp', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken: phoneOtpChallenge.challengeToken,
        }),
      });
      setPhoneOtpChallenge(next);
      setPhoneCooldownUntilMs(null);
      setPhoneAttemptsRemaining(null);
    } catch (err: any) {
      setPhoneOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Resend failed' : 'تعذر إعادة إرسال الرمز'),
      );
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setPhoneCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setPhoneOtpResending(false);
    }
  };

  const handleSavePhoneDirectly = async () => {
    setPhoneOtpError(null);
    setPhoneBusy(true);
    try {
      await apiFetch('/auth/phone/update', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: phoneCountryCode,
          phoneNumber: phoneInput.trim(),
        }),
      });
      await refreshSession();
      pushToast(
        isEn ? 'Phone number updated' : 'تم تحديث رقم الهاتف في حسابك',
        'success',
      );
    } catch (err: any) {
      setPhoneOtpError(
        err?.message ||
          (isEn ? 'Could not update phone number' : 'تعذر تحديث رقم الهاتف'),
      );
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          email: email.trim() ? email.trim() : null,
          headlineAr: headlineAr.trim() ? headlineAr.trim() : null,
          bioAr: bioAr.trim() ? bioAr.trim() : null,
        }),
      });
      await refreshSession();
      pushToast(
        isEn ? 'Profile settings saved successfully' : 'تم حفظ بيانات الملف الشخصي بنجاح',
        'success',
      );
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to save changes' : 'تعذر حفظ التعديلات'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddPasskey = async () => {
    setError(null);
    setBusy(true);
    try {
      const options = await apiFetch<any>('/auth/passkeys/register/options', {
        method: 'POST',
      });
      const attestation = await startRegistration({ optionsJSON: options });
      await apiFetch('/auth/passkeys/register/verify', {
        method: 'POST',
        body: JSON.stringify({
          response: attestation,
          friendlyName:
            newPasskeyName.trim() || (isEn ? 'Additional Device' : 'جهاز إضافي'),
        }),
      });
      setNewPasskeyName('');
      await Promise.all([loadSecurityData(), refreshSession()]);
      pushToast(isEn ? 'Trusted device added successfully' : 'تمت إضافة الجهاز الموثق بنجاح', 'success');
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Unable to register new device' : 'تعذر إضافة الجهاز الجديد'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePasskey = async (passkeyId: string) => {
    setError(null);
    try {
      await apiFetch(`/auth/passkeys/${passkeyId}`, { method: 'DELETE' });
      await Promise.all([loadSecurityData(), refreshSession()]);
      pushToast(isEn ? 'Device removed from your account' : 'تمت إزالة الجهاز من الحساب', 'info');
    } catch (err: any) {
      if (
        err?.status === 403 ||
        err?.code === 'REAUTH_REQUIRED' ||
        String(err?.message).includes('إعادة') ||
        String(err?.message).toLowerCase().includes('re-auth')
      ) {
        setReauthOpen(true);
      } else {
        setError(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Unable to remove device' : 'تعذر إزالة الجهاز'),
          ),
        );
      }
    }
  };

  const handleReauthWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/auth/reauth/password', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPass }),
      });
      setRecentlyReauthed(true);
      setReauthOpen(false);
      setReauthPass('');
      pushToast(
        isEn
          ? 'Identity confirmed for 10 minutes for sensitive actions'
          : 'تم تأكيد الهوية لمدة 10 دقائق للإجراءات الحساسة',
        'success',
      );
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Incorrect password' : 'كلمة المرور غير صحيحة'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReauthWithPasskey = async () => {
    setError(null);
    setBusy(true);
    try {
      const options = await apiFetch<any>('/auth/reauth/passkey/options', {
        method: 'POST',
      });
      const assertion = await startAuthentication({ optionsJSON: options });
      await apiFetch('/auth/reauth/passkey/verify', {
        method: 'POST',
        body: JSON.stringify({ response: assertion }),
      });
      setRecentlyReauthed(true);
      setReauthOpen(false);
      pushToast(
        isEn ? 'Identity verified for 10 minutes' : 'تم تأكيد الهوية بنجاح لمدة 10 دقائق',
        'success',
      );
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Device passkey verification failed' : 'تعذر التحقق من بصمة أو قفل الجهاز'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ recoveryCodes: string[] }>(
        '/auth/recovery-codes/regenerate',
        { method: 'POST' },
      );
      setNewRecoveryCodes(res.recoveryCodes);
      await refreshSession();
      pushToast(
        isEn
          ? '10 new recovery codes issued; previous codes invalidated'
          : 'تم إصدار 10 أكواد استرداد جديدة وإبطال القديمة',
        'success',
      );
    } catch (err: any) {
      if (
        err?.status === 403 ||
        err?.code === 'REAUTH_REQUIRED' ||
        String(err?.message).includes('إعادة') ||
        String(err?.message).toLowerCase().includes('re-auth')
      ) {
        setReauthOpen(true);
      } else {
        setError(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Unable to regenerate recovery codes' : 'تعذر تجديد أكواد الاسترداد'),
          ),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !user) {
    return (
      <PublicPageLayout isRolePortal>
        <div className="py-20 text-center text-sm font-bold text-bosla-muted">
          {isEn ? 'Loading account settings...' : 'جاري تحميل إعدادات الحساب...'}
        </div>
      </PublicPageLayout>
    );
  }

  const navItems: DashboardNavItem[] = [
    {
      id: 'home',
      label: isEn ? 'Learning Dashboard' : 'لوحة التعلم',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <Compass className="h-4 w-4" />,
      href: '/student',
    },
    {
      id: 'courses',
      label: isEn ? 'Browse Courses' : 'تصفح الكورسات',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <BookOpen className="h-4 w-4" />,
      href: '/courses',
    },
    {
      id: 'settings',
      label: t('settings.title'),
      group: isEn ? 'Account & Security' : 'الحساب والأمان',
      icon: <ShieldCheck className="h-4 w-4" />,
      href: '/student/settings',
      active: true,
    },
    {
      id: 'notifications',
      label: isEn ? 'Notifications' : 'الإشعارات',
      group: isEn ? 'Account & Security' : 'الحساب والأمان',
      icon: <Bell className="h-4 w-4" />,
      href: '/notifications',
    },
  ];

  return (
    <DashboardShell
      portalBadge={t('learn.portalBadge')}
      portalTitle={isEn ? 'Profile & Account Security' : 'الملف الشخصي وأمان الحساب'}
      portalSubtitle={
        isEn
          ? 'Manage your profile details, preferred language, and trusted sign-in devices'
          : 'إدارة بياناتك المهنية واللغة المفضلة والأجهزة الموثقة للدخول السريع'
      }
      navItems={navItems}
      headerActions={
        <Button
          variant={recentlyReauthed ? 'success' : 'outline'}
          size="sm"
          onClick={() => setReauthOpen(true)}
        >
          <ShieldCheck className="h-4 w-4" />
          {recentlyReauthed
            ? isEn
              ? 'Identity Confirmed'
              : 'الهوية مؤكدة للإجراءات الحساسة'
            : isEn
              ? 'Verify Identity (Sensitive Actions)'
              : 'تأكيد الهوية (للحذف أو التجديد)'}
        </Button>
      }
    >
      <div className="space-y-6">
        {error && <AlertBanner tone="danger">{error}</AlertBanner>}

        {/* Preferred Platform Language Card */}
        <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-bosla-ink">
              <Globe className="h-4 w-4 text-[var(--bosla-accent)]" />
              {t('settings.languagePreferenceLabel')}
            </h2>
            <p className="text-xs text-bosla-muted">
              {isEn
                ? `Current language: English (${locale.toUpperCase()}). Saved automatically to your account.`
                : `اللغة الحالية: العربية (${locale.toUpperCase()}). يتم حفظ اختيارك في حسابك تلقائياً.`}
            </p>
          </div>
          <LanguageSwitcher />
        </Card>

        {/* Profile Form */}
        <Card className="p-6 sm:p-8 space-y-5">
          <h2 className="text-lg font-extrabold text-bosla-ink">
            {isEn ? 'Basic Profile Information' : 'البيانات الأساسية'}
          </h2>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="set-name" label={t('auth.fullNameLabel')} required>
                <input
                  id="set-name"
                  className={inputClassName}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </Field>
              <Field
                id="set-email"
                label={
                  isEn
                    ? 'Email Address (for notifications & recovery)'
                    : 'البريد الإلكتروني (للتنبيهات واسترداد الحساب)'
                }
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="set-email"
                      type="email"
                      dir="ltr"
                      className={`${inputClassName} flex-1 min-w-[200px]`}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                    />
                    {user.emailVerifiedAt ? (
                      <Badge tone="success">{isEn ? 'Verified' : 'موثّق'}</Badge>
                    ) : (
                      <Badge tone="warning">{isEn ? 'Unverified' : 'غير موثّق'}</Badge>
                    )}
                  </div>
                  {email.trim() && !user.emailVerifiedAt && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={verifyingEmail}
                      onClick={() => void handleRequestEmailVerify()}
                    >
                      {verifyingEmail
                        ? isEn
                          ? 'Sending...'
                          : 'جاري الإرسال...'
                        : isEn
                          ? 'Send Verification Link Now'
                          : 'إرسال رابط توثيق البريد الآن'}
                    </Button>
                  )}
                </div>
              </Field>
            </div>
            <Field
              id="set-headline"
              label={isEn ? 'Professional Title / Specialty' : 'المسمى المهني / التخصص'}
            >
              <input
                id="set-headline"
                className={inputClassName}
                value={headlineAr}
                onChange={(e) => setHeadlineAr(e.target.value)}
                placeholder={
                  isEn
                    ? 'Veterinarian — Poultry Farm Supervision'
                    : 'طبيب بيطري — إشراف مزارع دواجن'
                }
              />
            </Field>
            <Field id="set-bio" label={isEn ? 'Short Bio' : 'نبذة تعريفية'}>
              <textarea
                id="set-bio"
                rows={3}
                className={inputClassName}
                value={bioAr}
                onChange={(e) => setBioAr(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" disabled={busy}>
              {t('settings.saveProfileBtn')}
            </Button>
          </form>
        </Card>

        {/* Phone Number & WhatsApp Verification */}
        <Card className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
                <Phone className="h-5 w-5 text-[var(--bosla-accent)]" />
                {isEn
                  ? 'Phone Number & WhatsApp Verification'
                  : 'رقم الهاتف والتحقق عبر واتساب'}
              </h2>
              <p className="text-xs text-bosla-muted">
                {isEn
                  ? 'Keep your WhatsApp phone number verified for account protection and password recovery.'
                  : 'توثيق رقم هاتفك عبر واتساب يحمي حسابك ويمكّنك من استعادة كلمة المرور عند الحاجة.'}
              </p>
            </div>

            {user.phoneE164 ? (
              user.phoneVerifiedAt ? (
                <Badge tone="success">
                  {isEn ? 'Verified via WhatsApp' : 'موثّق عبر واتساب'}
                </Badge>
              ) : (
                <Badge tone="warning">
                  {isEn ? 'Not Verified Yet' : 'غير موثّق بعد'}
                </Badge>
              )
            ) : (
              <Badge tone="neutral">
                {isEn ? 'No Phone Linked' : 'لا يوجد رقم هاتف مسجل'}
              </Badge>
            )}
          </div>

          {user.phoneE164 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line bg-bosla-abyss/45 px-3.5 py-2.5 text-xs sm:text-sm">
              <span className="text-bosla-muted">
                {isEn ? 'Current Account Phone:' : 'رقم الهاتف الحالي:'}
              </span>
              <bdi dir="ltr" className="font-mono font-bold tabular-nums text-bosla-ink">
                {user.phoneE164}
              </bdi>
            </div>
          )}

          {!user.phoneVerifiedAt &&
            user.hasGoogleLinked &&
            whatsappCaps?.enabled &&
            whatsappCaps?.optionalVerifyForGoogleUsers && (
              <AlertBanner tone="info">
                {isEn
                  ? 'Google Sign-In Recommendation: Optionally link and verify your WhatsApp phone number below for backup recovery and notifications.'
                  : 'توصية اختيارية لحسابات Google: يمكنك إضافة وتوثيق رقم هاتفك عبر واتساب أدناه لتسهيل التواصل واستعادة الحساب مستقبلاً.'}
              </AlertBanner>
            )}

          {phoneOtpError && !phoneOtpChallenge && (
            <AlertBanner tone="danger">{phoneOtpError}</AlertBanner>
          )}

          {phoneOtpChallenge ? (
            <WhatsAppOtpStepCard
              surface="dash"
              challenge={phoneOtpChallenge}
              title={isEn ? 'Verify your phone number' : 'تحقق من رقم هاتفك'}
              subtitle={
                isEn
                  ? 'Enter the verification code sent to your WhatsApp number to confirm this phone.'
                  : 'أرسلنا رمز التحقق إلى رقم هاتفك عبر واتساب. أدخل الرمز لتأكيد حفظ الرقم في حسابك.'
              }
              submitLabel={isEn ? 'Confirm code' : 'تأكيد الرمز'}
              resendLabel={isEn ? 'Resend code' : 'إعادة إرسال الرمز'}
              changePhoneLabel={isEn ? 'Change phone number' : 'تعديل رقم الهاتف'}
              onVerify={handleConfirmPhoneOtp}
              onResend={handleResendPhoneOtp}
              onChangePhone={() => {
                setPhoneOtpChallenge(null);
                setPhoneOtpError(null);
              }}
              error={phoneOtpError}
              attemptsRemaining={phoneAttemptsRemaining}
              cooldownUntilMs={phoneCooldownUntilMs}
              verifying={phoneBusy}
              resending={phoneOtpResending}
            />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const isAdding = !user.phoneE164;
                const isSameUnverified =
                  Boolean(user.phoneE164 && !user.phoneVerifiedAt && phoneInput.trim() === user.phoneE164);
                const requiresOtp =
                  (isAdding && Boolean(whatsappCaps?.verifyAddedPhone)) ||
                  (!isAdding &&
                    phoneInput.trim() !== (user.phoneE164 || '') &&
                    Boolean(whatsappCaps?.verifyPhoneChange));
                if (requiresOtp || isSameUnverified || whatsappCaps?.enabled) {
                  void handleRequestPhoneOtp();
                } else {
                  void handleSavePhoneDirectly();
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <Field id="set-phone-cc" label={isEn ? 'Country Code' : 'رمز الدولة'}>
                    <select
                      id="set-phone-cc"
                      value={phoneCountryCode}
                      onChange={(e) => setPhoneCountryCode(e.target.value)}
                      className={selectClassName}
                    >
                      <option value="+20">{isEn ? 'Egypt (+20)' : 'مصر (+20)'}</option>
                      <option value="+966">{isEn ? 'Saudi Arabia (+966)' : 'السعودية (+966)'}</option>
                      <option value="+971">{isEn ? 'UAE (+971)' : 'الإمارات (+971)'}</option>
                      <option value="+965">{isEn ? 'Kuwait (+965)' : 'الكويت (+965)'}</option>
                      <option value="+974">{isEn ? 'Qatar (+974)' : 'قطر (+974)'}</option>
                      <option value="+962">{isEn ? 'Jordan (+962)' : 'الأردن (+962)'}</option>
                    </select>
                  </Field>
                </div>
                <div className="sm:col-span-8">
                  <Field
                    id="set-phone-num"
                    label={isEn ? 'Mobile / WhatsApp Number' : 'رقم الموبايل (واتساب)'}
                    required
                  >
                    <input
                      id="set-phone-num"
                      type="tel"
                      dir="ltr"
                      className={`${inputClassName} font-mono`}
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="01012345678"
                      required
                    />
                  </Field>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {whatsappCaps?.enabled && (
                  <Button type="submit" variant="primary" disabled={phoneBusy}>
                    <MessageCircle className="h-4 w-4" />
                    <span>
                      {phoneBusy
                        ? isEn
                          ? 'Sending code...'
                          : 'جارٍ الإرسال...'
                        : !user.phoneE164
                          ? isEn
                            ? 'Add & Verify via WhatsApp'
                            : 'إضافة وتوثيق الرقم عبر واتساب'
                          : !user.phoneVerifiedAt && phoneInput.trim() === user.phoneE164
                            ? isEn
                              ? 'Verify Current Phone via WhatsApp'
                              : 'توثيق الرقم الحالي عبر واتساب'
                            : isEn
                              ? 'Verify New Phone via WhatsApp'
                              : 'تحديث وتوثيق الرقم عبر واتساب'}
                    </span>
                  </Button>
                )}

                {(!whatsappCaps?.enabled ||
                  ((!user.phoneE164 && !whatsappCaps?.verifyAddedPhone) ||
                    (Boolean(user.phoneE164) && !whatsappCaps?.verifyPhoneChange))) && (
                  <Button
                    type="button"
                    variant={whatsappCaps?.enabled ? 'outline' : 'primary'}
                    disabled={phoneBusy || !phoneInput.trim()}
                    onClick={() => void handleSavePhoneDirectly()}
                  >
                    {isEn ? 'Save Phone Without OTP' : 'حفظ رقم الهاتف'}
                  </Button>
                )}
              </div>
            </form>
          )}
        </Card>

        {/* Trusted Devices Management */}
        <Card className="p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
                <Fingerprint className="h-5 w-5 text-[var(--bosla-accent)]" />
                {isEn
                  ? `Trusted Devices for Passkey Sign-In (${formatNumber(passkeys.length)})`
                  : `الأجهزة الموثقة للدخول السريع (${formatNumber(passkeys.length)})`}
              </h2>
              <p className="text-xs text-bosla-muted mt-1">
                {isEn
                  ? 'You can register multiple devices; removing any passkey requires recent identity verification.'
                  : 'يمكنك إضافة أكثر من جهاز، ولا يُسمح بإزالة أي جهاز موثق إلا بعد إعادة تأكيد الهوية.'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {passkeys.length === 0 ? (
              <p className="text-xs text-bosla-muted">
                {isEn
                  ? 'No trusted devices registered yet (Google accounts can optionally add a device passkey).'
                  : 'لا توجد أجهزة موثقة مسجلة حالياً (يمكن لحسابات Google إضافة جهاز للتحقق اختيارياً).'}
              </p>
            ) : (
              passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-bosla-line p-4"
                >
                  <div>
                    <p className="text-sm font-extrabold text-bosla-ink">
                      {pk.friendlyName || (isEn ? 'Trusted Device' : 'جهاز موثق')}
                    </p>
                    <p className="text-xs text-bosla-muted mt-0.5 tabular-nums">
                      {pk.deviceType === 'multiDevice'
                        ? isEn
                          ? 'Synced across your devices'
                          : 'متزامن عبر أجهزتك'
                        : isEn
                          ? 'Bound to this device'
                          : 'مربوط بهذا الجهاز'}{' '}
                      • {isEn ? 'Added ' : 'أضيف في '}
                      {formatDate(pk.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDeletePasskey(pk.id)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-500 dark:text-[#FF9CAA]" />
                    {isEn ? 'Remove' : 'إزالة'}
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row border-t border-bosla-line pt-4">
            <input
              className={inputClassName}
              value={newPasskeyName}
              onChange={(e) => setNewPasskeyName(e.target.value)}
              placeholder={
                isEn ? 'New device name (e.g. My Phone)' : 'اسم الجهاز الجديد (مثال: هاتفي الشخصي)'
              }
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={handleAddPasskey}
              className="shrink-0"
            >
              <Plus className="h-4 w-4" />
              {isEn ? 'Add Trusted Device' : 'إضافة جهاز موثق جديد'}
            </Button>
          </div>
        </Card>

        {/* Recovery Codes + Google Linking */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
              <KeyRound className="h-5 w-5 text-amber-500 dark:text-[#F5B94A]" />
              {isEn ? 'Backup Recovery Codes' : 'أكواد الاسترداد الاحتياطية'}
            </h2>
            <p className="text-xs text-bosla-muted">
              {isEn ? (
                <>
                  You have <strong>{formatNumber(user.unusedRecoveryCodesCount ?? 0)}</strong> unused recovery codes. Regenerate and save them securely if you run low or replace your device.
                </>
              ) : (
                <>
                  لديك <strong>{formatNumber(user.unusedRecoveryCodesCount ?? 0)}</strong> أكواد استرداد غير مستخدمة. يُنصح بتجديدها وحفظها إذا نفدت أو استبدلت جهازك.
                </>
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={handleRegenerateCodes}
            >
              <RefreshCw className="h-4 w-4" />
              {isEn
                ? 'Issue 10 New Codes (Revokes Old Ones)'
                : 'إصدار 10 أكواد جديدة (يلغي القديمة)'}
            </Button>
            {newRecoveryCodes && (
              <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-[var(--bosla-surface-raised)] p-3">
                <div className="grid grid-cols-2 gap-1.5">
                  {newRecoveryCodes.map((c) => (
                    <code
                      key={c}
                      dir="ltr"
                      className="rounded border border-[var(--bosla-border-subtle)] bg-[var(--bosla-surface-card)] px-2 py-1 text-center font-mono text-xs font-bold text-emerald-700 dark:text-[#77E2B5]"
                    >
                      {c}
                    </code>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(newRecoveryCodes.join('\n'));
                    pushToast(
                      isEn ? 'New codes copied to clipboard' : 'تم نسخ الأكواد الجديدة',
                      'success',
                    );
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  {isEn ? 'Copy Codes' : 'نسخ الأكواد'}
                </Button>
              </div>
            )}
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'Link Google Account' : 'ربط حساب Google'}
            </h2>
            <p className="text-xs text-bosla-muted">
              {user.hasGoogleLinked
                ? isEn
                  ? 'Your account is already linked with Google for quick sign-in.'
                  : 'حسابك مرتبط بالفعل بحساب Google للدخول السريع.'
                : isEn
                  ? 'Link your Google account to sign in quickly in the future (requires identity confirmation first).'
                  : 'اربط حساب Google بحسابك الحالي لتتمكن من الدخول به مستقبلاً (يتطلب تأكيد الهوية أولاً).'}
            </p>
            {user.hasGoogleLinked ? (
              <Badge tone="success">{isEn ? 'Linked to Google' : 'مرتبط بحساب Google'}</Badge>
            ) : (
              <GoogleSignInButton
                endpoint="/auth/google/link"
                mode="link"
                onSuccess={() => void refreshSession()}
              />
            )}
          </Card>
        </div>

        {/* Notification Preferences */}
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
                <Bell className="h-5 w-5 text-[var(--bosla-accent)]" />
                {t('settings.notificationsTab')}
              </h2>
              <p className="text-xs text-bosla-muted mt-1">
                {isEn
                  ? 'Control which alerts appear in your notification bell when instructors or peers reply.'
                  : 'تحكم في التنبيهات التي تصلك داخل جرس الإشعارات عند الرد على أسئلتك أو اعتماد الإجابات.'}
              </p>
            </div>
          </div>
          {notifPrefs && (
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line p-3 cursor-pointer">
                <span className="font-bold text-bosla-ink">
                  {isEn
                    ? 'Notify when an instructor answers my question'
                    : 'إشعار عند إجابة المدرب على سؤالي'}
                </span>
                <input
                  type="checkbox"
                  checked={notifPrefs.notifyOnInstructorReply}
                  onChange={(e) =>
                    void handleTogglePref('notifyOnInstructorReply', e.target.checked)
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line p-3 cursor-pointer">
                <span className="font-bold text-bosla-ink">
                  {isEn
                    ? 'Notify on replies to my discussions and comments'
                    : 'إشعار عند الرد على مناقشاتي وتعليقاتي'}
                </span>
                <input
                  type="checkbox"
                  checked={notifPrefs.notifyOnDiscussionReply}
                  onChange={(e) =>
                    void handleTogglePref('notifyOnDiscussionReply', e.target.checked)
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line p-3 cursor-pointer">
                <span className="font-bold text-bosla-ink">
                  {isEn
                    ? 'Notify when an answer to my question is accepted'
                    : 'إشعار عند اعتماد إجابة لسؤالي'}
                </span>
                <input
                  type="checkbox"
                  checked={notifPrefs.notifyOnAcceptedAnswer}
                  onChange={(e) =>
                    void handleTogglePref('notifyOnAcceptedAnswer', e.target.checked)
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line p-3 cursor-pointer">
                <span className="font-bold text-bosla-ink">
                  {isEn
                    ? 'Notify on new student questions (for instructors)'
                    : 'إشعارات أسئلة الطلاب الجديدة (للمدربين)'}
                </span>
                <input
                  type="checkbox"
                  checked={notifPrefs.notifyOnNewStudentQuestion}
                  onChange={(e) =>
                    void handleTogglePref('notifyOnNewStudentQuestion', e.target.checked)
                  }
                />
              </label>
            </div>
          )}
        </Card>

        {/* Reauthentication Modal */}
        <NativeModal
          open={reauthOpen}
          onClose={() => setReauthOpen(false)}
          title={
            isEn
              ? 'Verify Identity Before Sensitive Actions'
              : 'تأكيد الهوية قبل الإجراءات الحساسة'
          }
        >
          <div className="space-y-5">
            <p className="text-xs text-bosla-muted">
              {isEn
                ? 'To protect your account when removing a device, regenerating recovery codes, or linking Google, verify your identity with a passkey or password.'
                : 'لحماية حسابك عند إزالة جهاز موثق أو تجديد أكواد الاسترداد أو ربط حساب Google، أكّد هويتك ببصمة الجهاز أو كلمة المرور.'}
            </p>
            <Button
              type="button"
              variant="primary"
              className="w-full"
              disabled={busy}
              onClick={handleReauthWithPasskey}
            >
              <Fingerprint className="h-5 w-5" />
              {isEn ? 'Confirm With Device Passkey' : 'التأكيد ببصمة أو قفل الجهاز'}
            </Button>
            {user.authProvider === 'PHONE_PASSWORD' && (
              <form onSubmit={handleReauthWithPassword} className="space-y-3 border-t border-bosla-line pt-4">
                <Field
                  id="reauth-pwd"
                  label={isEn ? 'Or enter your current password' : 'أو أدخل كلمة المرور الحالية'}
                >
                  <PasswordInput
                    id="reauth-pwd"
                    value={reauthPass}
                    onChange={(e) => setReauthPass(e.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" variant="outline" className="w-full" disabled={busy}>
                  <Lock className="h-4 w-4" />
                  {isEn ? 'Verify With Password' : 'تأكيد بكلمة المرور'}
                </Button>
              </form>
            )}
          </div>
        </NativeModal>
      </div>
    </DashboardShell>
  );
}
