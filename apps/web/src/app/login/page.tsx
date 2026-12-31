'use client';

import { supportsMobilePasskey } from '@/lib/mobile-passkey';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { startAuthentication } from '@simplewebauthn/browser';
import { Fingerprint, GraduationCap, Mail, MessageCircle, Phone, ShieldCheck } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { syncGuestCommerceOnAuth } from '@/lib/guest-commerce';
import { getDefaultDashboardForUser } from '@/lib/labels';
import {
  clearPendingPostAuthNext,
  readPendingPostAuthNext,
  sanitizeRelativeNextPath,
  savePendingPostAuthNext,
} from '@/lib/post-auth-redirect';
import { AuthSplitLayout, AuthSplitSkeleton } from '@/components/auth/AuthSplitLayout';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import {
  WhatsAppOtpStepCard,
  type WhatsAppOtpChallengeView,
} from '@/components/auth/WhatsAppOtpStepCard';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Button,
  Field,
  PasswordInput,
  inputClassName,
} from '@/components/ui/primitives';

function LoginContent() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeRelativeNextPath(searchParams.get('next'));
  const initialPortal = searchParams.get('portal') === 'instructor' ? 'instructor' : 'default';
  const [entryPortal, setEntryPortal] = useState<'default' | 'instructor'>(initialPortal);
  const { refreshSession, pushToast } = useAuth();
  const { locale, isEn, t, formatApiError } = useI18n();

  const envClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
  const [providers, setProviders] = useState<{
    googleEnabled: boolean;
    googleClientId: string | null;
    googleOAuthCodeFlowEnabled: boolean;
    whatsappPasswordlessEnabled: boolean;
    whatsappDefaultCountryCode: string;
  }>({
    googleEnabled: Boolean(envClientId) && !envClientId.includes('placeholder'),
    googleClientId: envClientId || null,
    googleOAuthCodeFlowEnabled: false,
    whatsappPasswordlessEnabled: false,
    whatsappDefaultCountryCode: '+20',
  });
  const [loginMethod, setLoginMethod] = useState<'phone' | 'email' | 'whatsapp'>('phone');
  const [staffStep, setStaffStep] = useState(false);
  function enterStaffStep(error: unknown) {
    if (!(error instanceof ApiError) || error.code !== 'STAFF_MFA_REQUIRED' || !error.challenge) return false;
    setStaffStep(true);
    setWaChallenge(error.challenge as WhatsAppOtpChallengeView);
    setWaOtpError(null);
    setWaAttemptsRemaining(null);
    setWaCooldownUntilMs(null);
    return true;
  }
  const [waChallenge, setWaChallenge] = useState<WhatsAppOtpChallengeView | null>(null);
  const [waOtpError, setWaOtpError] = useState<string | null>(null);
  const [waAttemptsRemaining, setWaAttemptsRemaining] = useState<number | null>(null);
  const [waCooldownUntilMs, setWaCooldownUntilMs] = useState<number | null>(null);
  const [waVerifying, setWaVerifying] = useState(false);
  const [waResending, setWaResending] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [verifiedEmailNotice, setVerifiedEmailNotice] = useState<string | null>(null);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const [busy, setBusy] = useState(false);
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passkeySupported, setPasskeySupported] = useState(false);

  const hasGoogleAuth = Boolean(
    providers.googleEnabled && providers.googleClientId && !providers.googleClientId.includes('placeholder'),
  );

  useEffect(() => {
    void supportsMobilePasskey().then(setPasskeySupported);
  }, []);

  const routeAfterAuth = (user: any, requiresPasskey?: boolean) => {
    const allRoles = new Set<string>([user?.role || '', ...((user?.roles || []) as string[])]);
    const instructorPortalTarget = allRoles.has('INSTRUCTOR')
      ? '/instructor'
      : allRoles.has('SUPER_ADMIN') || allRoles.has('ADMIN')
        ? '/admin'
        : '/apply-instructor';

    const instructorHome = allRoles.has('INSTRUCTOR') && !allRoles.has('ADMIN') && !allRoles.has('SUPER_ADMIN')
      ? '/instructor' : null;
    if (requiresPasskey) {
      const postPasskeyNext =
        instructorHome || nextPath || (entryPortal === 'instructor' ? instructorPortalTarget : null);
      if (postPasskeyNext) {
        savePendingPostAuthNext(postPasskeyNext);
        window.location.assign(`/security/passkey-setup?next=${encodeURIComponent(postPasskeyNext)}`);
      } else {
        clearPendingPostAuthNext();
        window.location.assign('/security/passkey-setup');
      }
      return;
    }

    const resolvedNext = instructorHome || nextPath || readPendingPostAuthNext();
    clearPendingPostAuthNext();
    if (resolvedNext) {
      window.location.assign(resolvedNext);
      return;
    }
    if (entryPortal === 'instructor') {
      window.location.assign(instructorPortalTarget);
      return;
    }
    const target = getDefaultDashboardForUser(user, locale);
    window.location.assign(target.href);
  };

  useEffect(() => {
    apiFetch<any>('/auth/providers')
      .then((res) => {
        if (!res) return;
        setProviders({
          googleEnabled: Boolean(res.googleEnabled && res.googleClientId),
          googleClientId: res.googleClientId || null,
          googleOAuthCodeFlowEnabled: Boolean(res.googleOAuthCodeFlowEnabled),
          whatsappPasswordlessEnabled: Boolean(
            res.whatsappOtp?.enabled && res.whatsappOtp?.enablePasswordlessLogin,
          ),
          whatsappDefaultCountryCode: res.whatsappOtp?.defaultCountryCode || '+20',
        });
      })
      .catch(() => {});

    const verifyToken = searchParams.get('verifyEmailToken');
    if (verifyToken) {
      void apiFetch('/auth/email/verify/confirm', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({ token: verifyToken }),
      })
        .then(() => {
          setVerifiedEmailNotice(t('auth.emailVerifiedSuccess'));
          pushToast(t('auth.emailVerifiedToast'), 'success');
        })
        .catch((err: any) => {
          setError(formatApiError(err?.code, err?.message) || t('auth.emailVerifyInvalid'));
        });
    }

    const googleError = searchParams.get('googleError');
    if (googleError) {
      setError(googleError);
    }

    if (searchParams.get('googleSuccess') === '1') {
      void syncGuestCommerceOnAuth()
        .catch(() => {})
        .finally(async () => {
          const u = await refreshSession();
          if (u) {
            pushToast(t('auth.loginSuccessToast'), 'success');
            routeAfterAuth(u, false);
          }
        });
    }
  }, []);

  const handlePhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        user: any;
        requiresPasskeyEnrollment: boolean;
      }>('/auth/login/phone', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: '+20',
          phoneNumber: phoneNumber.trim(),
          password,
        }),
      });
      await syncGuestCommerceOnAuth().catch(() => {});
      await refreshSession();
      pushToast(t('auth.loginSuccessToast'), 'success');
      routeAfterAuth(res.user, res.requiresPasskeyEnrollment);
    } catch (err: any) {
      if (enterStaffStep(err)) return;
      setError(formatApiError(err?.code, err?.message) || t('auth.loginFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        user: any;
        requiresPasskeyEnrollment: boolean;
      }>('/auth/login/email', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          email: emailInput.trim(),
          password,
        }),
      });
      await syncGuestCommerceOnAuth().catch(() => {});
      await refreshSession();
      pushToast(t('auth.loginSuccessToast'), 'success');
      routeAfterAuth(res.user, res.requiresPasskeyEnrollment);
    } catch (err: any) {
      if (enterStaffStep(err)) return;
      setError(formatApiError(err?.code, err?.message) || t('auth.loginFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleRequestWhatsappLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setWaOtpError(null);
    setBusy(true);
    try {
      const res = await apiFetch<WhatsAppOtpChallengeView>('/auth/login/whatsapp/request', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: providers.whatsappDefaultCountryCode || '+20',
          phoneNumber: phoneNumber.trim(),
        }),
      });
      setWaChallenge(res);
      setWaAttemptsRemaining(null);
      setWaCooldownUntilMs(null);
      pushToast(
        locale === 'en' ? 'WhatsApp code sent if eligible' : 'تم إرسال رمز الدخول عبر واتساب',
        'info',
      );
    } catch (err: any) {
      setError(formatApiError(err?.code, err?.message) || t('auth.loginFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyWhatsappLogin = async (code: string) => {
    if (!waChallenge) return;
    setWaVerifying(true);
    setWaOtpError(null);
    try {
      const res = await apiFetch<{ user: any; requiresPasskeyEnrollment?: boolean }>(
        staffStep ? '/auth/login/staff/verify' : '/auth/login/whatsapp/verify',
        {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            challengeToken: waChallenge.challengeToken,
            code,
          }),
        },
      );
      await syncGuestCommerceOnAuth().catch(() => {});
      await refreshSession();
      pushToast(t('auth.loginSuccessToast'), 'success');
      routeAfterAuth(res.user, res.requiresPasskeyEnrollment);
    } catch (err: any) {
      setWaOtpError(formatApiError(err?.code, err?.message) || t('auth.loginFailed'));
      if (err instanceof ApiError && typeof err.attemptsRemaining === 'number') {
        setWaAttemptsRemaining(err.attemptsRemaining);
      }
    } finally {
      setWaVerifying(false);
    }
  };

  const handleResendWhatsappLogin = async () => {
    if (!waChallenge) return;
    setWaResending(true);
    setWaOtpError(null);
    try {
      const next = await apiFetch<WhatsAppOtpChallengeView>(staffStep ? '/auth/login/staff/resend' : '/auth/login/whatsapp/resend', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          challengeToken: waChallenge.challengeToken,
        }),
      });
      setWaChallenge(next);
      setWaCooldownUntilMs(null);
      setWaAttemptsRemaining(null);
    } catch (err: any) {
      setWaOtpError(formatApiError(err?.code, err?.message) || t('auth.loginFailed'));
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setWaCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setWaResending(false);
    }
  };

  const handleDeviceLogin = async () => {
    setError(null);
    setDeviceBusy(true);
    try {
      const options = await apiFetch<any>('/auth/passkeys/login/options', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify(
          phoneNumber.trim()
            ? { countryCode: '+20', phoneNumber: phoneNumber.trim() }
            : {},
        ),
      });
      const assertion = await startAuthentication({ optionsJSON: options });
      const res = await apiFetch<{ user: any }>('/auth/passkeys/login/verify', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({ response: assertion }),
      });
      await syncGuestCommerceOnAuth().catch(() => {});
      await refreshSession();
      pushToast(t('auth.loginSuccessToast'), 'success');
      routeAfterAuth(res.user, false);
    } catch (err: any) {
      setError(formatApiError(err?.code, err?.message) || t('auth.passkeyFailed'));
    } finally {
      setDeviceBusy(false);
    }
  };

  const showAlternativeAuth = passkeySupported || hasGoogleAuth;

  return (
    <AuthSplitLayout
      title={nextPath === '/org' ? (isEn ? 'Organization admin sign-in' : 'دخول مسؤول الشركة') :
        nextPath === '/business-training/company' ? (isEn ? 'Sign in for team training' : 'دخول لتسجيل الشركة') : t('auth.loginTitle')}
      titleKey="auth.loginTitle"
      formTestId="login-form-panel"
      visualTestId="login-visual-panel"
    >
      {verifiedEmailNotice && <AlertBanner tone="success">{verifiedEmailNotice}</AlertBanner>}
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      <div
        role="group"
        aria-label={t('auth.loginPortalLabel')}
        className="space-y-2 rounded-xl border border-[#EDEDFD]/14 bg-[#101D54] p-2.5"
      >
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="login-student-entry"
            aria-pressed={entryPortal === 'default'}
            onClick={() => {
              setEntryPortal('default');
              setError(null);
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              entryPortal === 'default'
                ? 'bg-[#5E22DC] text-white'
                : 'bg-[#142660] text-[#EDEDFD]/80 hover:text-white'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('auth.loginStudentEntry')}
          </button>
          <button
            type="button"
            data-testid="login-instructor-entry"
            aria-pressed={entryPortal === 'instructor'}
            onClick={() => {
              setEntryPortal('instructor');
              setError(null);
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              entryPortal === 'instructor'
                ? 'bg-[#5E22DC] text-white'
                : 'bg-[#142660] text-[#EDEDFD]/80 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('auth.loginInstructorEntry')}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] sm:text-xs text-[#C2C9EC]">
          {entryPortal === 'instructor' && (
            <p className="leading-relaxed text-[#D8CEFF]">
              {t('auth.loginInstructorNotice')}
            </p>
          )}
          <Link
            href="/apply-instructor"
            data-testid="login-apply-instructor-link"
            className="font-semibold text-[#77E2B5] underline underline-offset-4 hover:text-white ms-auto"
          >
            {t('auth.applyAsInstructorLink')}
          </Link>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t('auth.loginMethodAria')}
        className={`grid ${
          providers.whatsappPasswordlessEnabled ? 'grid-cols-3' : 'grid-cols-2'
        } gap-1 rounded-xl border border-[#EDEDFD]/14 bg-[#142660] p-1`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={loginMethod === 'phone'}
          onClick={() => {
            setLoginMethod('phone');
            setStaffStep(false);
            setWaChallenge(null);
            setError(null);
          }}
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-[color,background-color] duration-150 cursor-pointer ${
            loginMethod === 'phone'
              ? 'bg-[#5E22DC] text-white'
              : 'text-[#EDEDFD]/80 hover:text-white'
          }`}
        >
          <Phone className="h-3.5 w-3.5" aria-hidden="true" />
          {t('auth.tabPhone')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={loginMethod === 'email'}
          onClick={() => {
            setLoginMethod('email');
            setStaffStep(false);
            setWaChallenge(null);
            setError(null);
          }}
          className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-[color,background-color] duration-150 cursor-pointer ${
            loginMethod === 'email'
              ? 'bg-[#5E22DC] text-white'
              : 'text-[#EDEDFD]/80 hover:text-white'
          }`}
        >
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          {t('auth.tabEmail')}
        </button>
        {providers.whatsappPasswordlessEnabled && (
          <button
            type="button"
            role="tab"
            aria-selected={loginMethod === 'whatsapp'}
            onClick={() => {
              setLoginMethod('whatsapp');
              if (staffStep) { setStaffStep(false); setWaChallenge(null); }
              setError(null);
              setWaOtpError(null);
            }}
            className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-[color,background-color] duration-150 cursor-pointer ${
              loginMethod === 'whatsapp'
                ? 'bg-[#5E22DC] text-white'
                : 'text-[#EDEDFD]/80 hover:text-white'
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {t('auth.otpLoginTab')}
          </button>
        )}
      </div>

      {staffStep || loginMethod === 'whatsapp' ? (
        waChallenge ? (
          <WhatsAppOtpStepCard
            surface="auth"
            challenge={waChallenge}
            title={staffStep ? (isEn ? 'Staff verification' : 'التحقق الإضافي للفريق') : t('auth.otpTitle')}
            subtitle={t('auth.otpSubtitle')}
            submitLabel={t('auth.otpConfirmBtn')}
            resendLabel={t('auth.otpResendBtn')}
            changePhoneLabel={t('auth.otpChangePhoneBtn')}
            onVerify={handleVerifyWhatsappLogin}
            onResend={handleResendWhatsappLogin}
            onChangePhone={() => {
              setStaffStep(false);
              setWaChallenge(null);
              setWaOtpError(null);
              setWaAttemptsRemaining(null);
            }}
            error={waOtpError}
            attemptsRemaining={waAttemptsRemaining}
            cooldownUntilMs={waCooldownUntilMs}
            verifying={waVerifying}
            resending={waResending}
          />
        ) : (
          <form method="post" onSubmit={handleRequestWhatsappLogin} className="space-y-4">
            <Field id="login-wa-phone" label={t('auth.phoneLabel')}>
              <input
                id="login-wa-phone"
                name="whatsappPhone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                autoComplete="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="01000000001"
                className={`${inputClassName} text-left`}
                required
              />
            </Field>
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!hydrated || busy}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {busy ? t('auth.loginBusy') : t('auth.otpLoginSendBtn')}
            </Button>
          </form>
        )
      ) : (
        <form
          method="post"
          onSubmit={loginMethod === 'phone' ? handlePhoneLogin : handleEmailLogin}
          className="space-y-4"
        >
        {loginMethod === 'phone' ? (
          <Field id="login-phone" label={t('auth.phoneLabel')} labelI18nKey="auth.phoneLabel">
            <input
              disabled={!hydrated}
              id="login-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="username webauthn"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="01000000001"
              className={`${inputClassName} text-left`}
              required
            />
          </Field>
        ) : (
          <Field id="login-email" label={t('auth.emailLabel')} labelI18nKey="auth.emailLabel">
            <input
              disabled={!hydrated}
              id="login-email"
              name="email"
              type="email"
              inputMode="email"
              dir="ltr"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="name@example.com"
              className={`${inputClassName} text-left`}
              required
            />
          </Field>
        )}

        <Field id="login-pass" label={t('auth.passwordLabel')} labelI18nKey="auth.passwordLabel">
          <div dir="ltr">
            <PasswordInput
              disabled={!hydrated}
              id="login-pass"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        </Field>

        <div className="flex items-center justify-end">
          <Link
            href="/recovery"
            className="py-1 text-xs sm:text-sm font-medium text-[#D8CEFF] hover:text-white hover:underline underline-offset-4 transition-colors duration-150"
          >
            <span data-bosla-i18n-key="auth.forgotPassword">{t('auth.forgotPassword')}</span>
          </Link>
        </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!hydrated || busy}>
            <span data-bosla-i18n-key={busy ? 'auth.loginBusy' : 'auth.loginSubmit'}>
              {busy ? t('auth.loginBusy') : t('auth.loginSubmit')}
            </span>
          </Button>
        </form>
      )}

      {showAlternativeAuth && (
        <>
          <div className="flex items-center gap-3 text-xs text-[#C2C9EC]">
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
            <span>{t('auth.orDivider')}</span>
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
          </div>

          <div className="space-y-3">
            {passkeySupported && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full border-[#EDEDFD]/16 bg-[#142660] text-[#EDEDFD] hover:border-[#D8CEFF]/45 hover:text-white"
                disabled={deviceBusy}
                onClick={handleDeviceLogin}
              >
                <Fingerprint className="h-4 w-4 text-[#D8CEFF]" aria-hidden="true" />
                {deviceBusy ? t('auth.passkeyBusy') : t('auth.passkeyBtn')}
              </Button>
            )}

            {hasGoogleAuth && (
              <GoogleSignInButton
                clientIdOverride={providers.googleClientId}
                codeFlowEnabled={providers.googleOAuthCodeFlowEnabled}
                nextPath={
                  nextPath || (entryPortal === 'instructor' ? '/apply-instructor' : undefined)
                }
                onSuccess={async () => {
                  const user = await refreshSession();
                  routeAfterAuth(user, false);
                }}
              />
            )}
          </div>
        </>
      )}

      <p className="pt-1 text-center text-sm text-[#C2C9EC]">
        {t('auth.noAccountPrompt')}{' '}
        <Link
          href={
            entryPortal === 'instructor'
              ? '/register?track=instructor'
              : nextPath
                ? `/register?next=${encodeURIComponent(nextPath)}`
                : '/register'
          }
          className="font-semibold text-white underline decoration-[#5E22DC] underline-offset-4 hover:text-[#D8CEFF] transition-colors duration-150"
        >
          {t('auth.createAccountLink')}
        </Link>
      </p>
    </AuthSplitLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthSplitSkeleton />}>
      <LoginContent />
    </Suspense>
  );
}
