'use client';

import { CompanyFields, readCompanyDetails, type CompanyDetails } from '@/components/business/CompanyFields';
import { TextInput } from '@/components/ui/FormControls';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import { normalizePhoneToE164 } from '@bosla/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  clearPendingPostAuthNext,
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

interface FieldErrors {
  fullName?: string;
  phoneNumber?: string;
  password?: string;
  confirmPassword?: string;
  acceptTerms?: string;
  acceptPrivacy?: string;
}

function RegisterContent() {
  const searchParams = useSearchParams();
  const initialTrack =
    searchParams.get('track') === 'instructor' ||
    searchParams.get('next') === '/apply-instructor'
      ? 'instructor'
      : 'student';
  const safeNextParam = sanitizeRelativeNextPath(searchParams.get('next'));
  const { user, requiresPasskeyEnrollment, refreshSession, pushToast } = useAuth();
  const { isEn, t, formatApiError } = useI18n();
  const [accountTrack, setAccountTrack] = useState<'student' | 'instructor'>(initialTrack);

  const effectiveNextPath =
    accountTrack === 'instructor' ? '/apply-instructor' : safeNextParam;

  useEffect(() => {
    if (effectiveNextPath) {
      savePendingPostAuthNext(effectiveNextPath);
    } else {
      clearPendingPostAuthNext();
    }
  }, [effectiveNextPath]);

  const companySignup = effectiveNextPath === '/business-training/company';
  const [company, setCompany] = useState<CompanyDetails>();
  const [companyRetry, setCompanyRetry] = useState(false);

  const [otpStep, setOtpStep] = useState<{
    registrationToken: string;
    challenge: WhatsAppOtpChallengeView;
  } | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpAttemptsRemaining, setOtpAttemptsRemaining] = useState<number | null>(null);
  const [otpCooldownUntilMs, setOtpCooldownUntilMs] = useState<number | null>(null);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpResending, setOtpResending] = useState(false);

  const envClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
  const [providers, setProviders] = useState<{
    googleEnabled: boolean;
    googleClientId: string | null;
    googleOAuthCodeFlowEnabled: boolean;
  }>({
    googleEnabled: Boolean(envClientId) && !envClientId.includes('placeholder'),
    googleClientId: envClientId || null,
    googleOAuthCodeFlowEnabled: false,
  });

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const hasGoogleAuth = Boolean(
    providers.googleEnabled &&
      providers.googleClientId &&
      !providers.googleClientId.includes('placeholder'),
  );

  useEffect(() => {
    apiFetch<any>('/auth/providers')
      .then((res) => {
        if (!res) return;
        setProviders({
          googleEnabled: Boolean(res.googleEnabled && res.googleClientId),
          googleClientId: res.googleClientId || null,
          googleOAuthCodeFlowEnabled: Boolean(res.googleOAuthCodeFlowEnabled),
        });
      })
      .catch(() => {});
  }, []);

  const passwordMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;

  const passwordValid = password.length>=8 && /[A-Za-z\u0600-\u06FF]/.test(password) && /\d/.test(password);
  const strength=passwordValid?2+Number(password.length>=12)+Number(/[^\p{L}\d]/u.test(password)):1;
  const contactValid=fullName.trim().length>=2 && Boolean(normalizePhoneToE164(phoneNumber.trim(),'+20'));
  const registerStep=!contactValid?1:!passwordValid||password!==confirmPassword?2:3;
  const validateFields = (): FieldErrors => {
    const errs: FieldErrors = {};
    if (fullName.trim().length < 2) {
      errs.fullName = t('auth.errNameMin');
    }
    if (!normalizePhoneToE164(phoneNumber.trim(), '+20')) {
      errs.phoneNumber = t('auth.errPhoneInvalid');
    }
    if (!passwordValid) {
      errs.password = t('auth.errPasswordPolicy');
    }
    if (password !== confirmPassword) {
      errs.confirmPassword = t('auth.errPasswordMismatch');
    }
    if (!acceptTerms) {
      errs.acceptTerms = t('auth.errTermsRequired');
    }
    if (!acceptPrivacy) {
      errs.acceptPrivacy = t('auth.errPrivacyRequired');
    }
    return errs;
  };

  const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const errs = validateFields();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      return;
    }

    if (companySignup) {
      if (!e.currentTarget.reportValidity()) return;
      const details = readCompanyDetails(e.currentTarget);
      if (!/^[1-9]\d{0,5}$/.test(details.teamSize) || Number(details.teamSize) > 100000) {
        setError(isEn ? 'Enter a team size between 1 and 100,000.' : 'اكتب عدد أفراد الفريق من 1 إلى 100000.');
        return;
      }
      setCompany(details);
    }

    setBusy(true);
    try {
      const res = await apiFetch<any>('/auth/register/phone', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          fullName: fullName.trim(),
          countryCode: '+20',
          phoneNumber: phoneNumber.trim(),
          password,
          confirmPassword,
          acceptTerms: true,
          acceptPrivacy: true,
        }),
      });
      if (res?.requiresPhoneOtp && res?.registrationToken && res?.challenge) {
        setOtpStep({
          registrationToken: res.registrationToken,
          challenge: res.challenge,
        });
        setOtpError(null);
        setOtpAttemptsRemaining(null);
        setOtpCooldownUntilMs(null);
        pushToast(
          res.messageAr ||
            (isEn ? 'Verification code sent via WhatsApp' : 'تم إرسال رمز التحقق عبر واتساب'),
          'info',
        );
        return;
      }
      setError(isEn ? 'WhatsApp verification could not be started.' : 'تعذر بدء التحقق عبر واتساب.');
    } catch (err: any) {
      if (Array.isArray(err?.errors)) {
        const mapped: FieldErrors = {};
        for (const item of err.errors) {
          if (item?.path === 'fullName') mapped.fullName = item.message;
          if (item?.path === 'phoneNumber') mapped.phoneNumber = item.message;
          if (item?.path === 'password') mapped.password = item.message;
          if (item?.path === 'confirmPassword') mapped.confirmPassword = item.message;
          if (item?.path === 'acceptTerms') mapped.acceptTerms = item.message;
          if (item?.path === 'acceptPrivacy') mapped.acceptPrivacy = item.message;
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
        }
      }
      setError(formatApiError(err?.code, err?.message) || t('auth.registerFailed'));
    } finally {
      setBusy(false);
    }
  };

  async function submitVerifiedCompany(details: CompanyDetails) {
    setBusy(true);
    try {
      await apiFetch('/catalog/business-requests', {
        method: 'POST',
        body: JSON.stringify({
          ...details,
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim(),
          service: 'TEAM_TRAINING',
        }),
      });
      clearPendingPostAuthNext();
      window.location.assign('/business-training/company');
    } catch {
      // The login already exists. Retry only the idempotent training request.
      setCompanyRetry(true);
      setOtpStep(null);
      setPassword('');
      setConfirmPassword('');
      setBusy(false);
    }
  }

  const handleVerifyRegisterOtp = async (code: string) => {
    if (!otpStep) return;
    setOtpVerifying(true);
    setOtpError(null);
    try {
      await apiFetch('/auth/register/phone/verify-otp', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          registrationToken: otpStep.registrationToken,
          challengeToken: otpStep.challenge.challengeToken,
          code,
        }),
      });
      if (companySignup && company) {
        await submitVerifiedCompany(company);
        return;
      }
      await refreshSession();
      pushToast(t('auth.registerSuccessToast'), 'success');
      window.location.assign(effectiveNextPath || '/student/settings');
    } catch (err: any) {
      setOtpError(formatApiError(err?.code, err?.message) || t('auth.registerFailed'));
      if (err instanceof ApiError && typeof err.attemptsRemaining === 'number') {
        setOtpAttemptsRemaining(err.attemptsRemaining);
      }
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleResendRegisterOtp = async () => {
    if (!otpStep) return;
    setOtpResending(true);
    setOtpError(null);
    try {
      const nextChallenge = await apiFetch<WhatsAppOtpChallengeView>(
        '/auth/register/phone/resend-otp',
        {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            registrationToken: otpStep.registrationToken,
            challengeToken: otpStep.challenge.challengeToken,
          }),
        },
      );
      setOtpStep((prev) => (prev ? { ...prev, challenge: nextChallenge } : prev));
      setOtpCooldownUntilMs(null);
      setOtpAttemptsRemaining(null);
      pushToast(
        isEn ? 'New verification code sent via WhatsApp' : 'تم إرسال رمز تحقق جديد عبر واتساب',
        'info',
      );
    } catch (err: any) {
      setOtpError(formatApiError(err?.code, err?.message) || t('auth.registerFailed'));
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setOtpCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setOtpResending(false);
    }
  };

  const googleSignup = hasGoogleAuth ? (
          <GoogleSignInButton
            mode="signup"
            clientIdOverride={providers.googleClientId}
            codeFlowEnabled={providers.googleOAuthCodeFlowEnabled}
            nextPath={effectiveNextPath}
            onSuccess={() => {
              clearPendingPostAuthNext();
              window.location.assign(effectiveNextPath || '/student');
            }}
          />
  ) : null;

  return (
    <AuthSplitLayout
      title={otpStep ? t('auth.otpTitle') : companySignup ? (isEn ? 'Create a company account' : 'إنشاء حساب شركة') : t('auth.registerTitle')}
      titleKey={companySignup ? undefined : 'auth.registerTitle'}
      formTestId="register-form-panel"
      visualTestId="register-visual-panel"
    >
      {companyRetry && company ? (
        <div className="space-y-4">
          <AlertBanner tone="danger">
            {isEn
              ? 'Your account is verified. We could not confirm the training request. Retry without signing up again.'
              : 'حسابك اتفعّل، لكن مقدرناش نأكد وصول طلب التدريب. أعد إرسال الطلب من غير تسجيل جديد.'}
          </AlertBanner>
          <Button type="button" disabled={busy} onClick={() => void submitVerifiedCompany(company)}>
            {isEn ? 'Retry request' : 'إعادة إرسال الطلب'}
          </Button>
          <Link className="block underline" href="/business-training/company">
            {isEn ? 'Check status or edit details' : 'مراجعة حالة الطلب أو تعديل البيانات'}
          </Link>
        </div>
      ) : otpStep ? (
        <WhatsAppOtpStepCard
          surface="auth"
          challenge={otpStep.challenge}
          title={t('auth.otpTitle')}
          subtitle={t('auth.otpSubtitle')}
          submitLabel={t('auth.otpConfirmBtn')}
          resendLabel={t('auth.otpResendBtn')}
          changePhoneLabel={t('auth.otpChangePhoneBtn')}
          onVerify={handleVerifyRegisterOtp}
          onResend={handleResendRegisterOtp}
          onChangePhone={() => {
            setOtpStep(null);
            setOtpError(null);
            setOtpAttemptsRemaining(null);
          }}
          error={otpError}
          attemptsRemaining={otpAttemptsRemaining}
          cooldownUntilMs={otpCooldownUntilMs}
          verifying={otpVerifying}
          resending={otpResending}
        />
      ) : (
        <>
          {error && <AlertBanner tone="danger">{error}</AlertBanner>}

          {companySignup ? (
            <p className="text-sm leading-relaxed text-bosla-muted">{isEn?'Use the contact person’s mobile number. Once verified, your team training request goes to the academy for review.':'سجّل برقم موبايل مسؤول التواصل. بعد تأكيد الرقم، طلب تدريب الفريق هيوصل للإدارة للمراجعة.'}</p>
          ) : <fieldset className="space-y-2.5">
            <legend className="text-xs sm:text-sm font-semibold text-[#D8CEFF] mb-2">
              {t('auth.registerTrackLegend')}
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label
                htmlFor="track-student"
                data-testid="register-track-student"
                className={`relative flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  accountTrack === 'student'
                    ? 'border-[#8C68FF] bg-[#1D154E] text-white'
                    : 'border-[#EDEDFD]/16 bg-[#142660]/70 text-[#EDEDFD]/85 hover:border-[#D8CEFF]/40'
                }`}
              >
                <input
                  id="track-student"
                  type="radio"
                  name="accountTrack"
                  value="student"
                  checked={accountTrack === 'student'}
                  onChange={() => setAccountTrack('student')}
                  className="mt-0.5 h-4 w-4 accent-[#5E22DC] shrink-0"
                />
                <span className="space-y-0.5">
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    <GraduationCap className="h-4 w-4 text-[#D8CEFF]" aria-hidden="true" />
                    {t('auth.registerTrackStudentTitle')}
                  </span>
                  <span className="block text-[11px] leading-relaxed text-[#C2C9EC]">
                    {t('auth.registerTrackStudentDesc')}
                  </span>
                </span>
              </label>

              <label
                htmlFor="track-instructor"
                data-testid="register-track-instructor"
                className={`relative flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                  accountTrack === 'instructor'
                    ? 'border-[#8C68FF] bg-[#1D154E] text-white'
                    : 'border-[#EDEDFD]/16 bg-[#142660]/70 text-[#EDEDFD]/85 hover:border-[#D8CEFF]/40'
                }`}
              >
                <input
                  id="track-instructor"
                  type="radio"
                  name="accountTrack"
                  value="instructor"
                  checked={accountTrack === 'instructor'}
                  onChange={() => setAccountTrack('instructor')}
                  className="mt-0.5 h-4 w-4 accent-[#5E22DC] shrink-0"
                />
                <span className="space-y-0.5">
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    <ShieldCheck className="h-4 w-4 text-[#77E2B5]" aria-hidden="true" />
                    {t('auth.registerTrackInstructorTitle')}
                  </span>
                  <span className="block text-[11px] leading-relaxed text-[#C2C9EC]">
                    {t('auth.registerTrackInstructorDesc')}
                  </span>
                </span>
              </label>
            </div>
            <Link href={user ? "/business-training/company" : "/register?next=%2Fbusiness-training%2Fcompany"} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-bosla-line px-3 text-sm font-bold hover:bg-bosla-surfaceHover">
              {isEn?'Register a company':'تسجيل شركة وتدريب فريق'}<span aria-hidden="true">{isEn?'→':'←'}</span>
            </Link>
          </fieldset>}

          {accountTrack === 'instructor' && (
            <div
              data-testid="register-instructor-callout"
              className="rounded-xl border border-[#8C68FF]/35 bg-[#19164B]/90 p-3.5 text-xs sm:text-sm space-y-2 text-[#EDEDFD]"
            >
              <p className="leading-relaxed text-[#D8CEFF]">
                {t('auth.registerInstructorNotice')}
              </p>
              {user && !requiresPasskeyEnrollment ? (
                <Link
                  href="/apply-instructor"
                  data-testid="register-authenticated-continue"
                  className="inline-flex font-semibold text-[#77E2B5] underline underline-offset-4 hover:text-white"
                >
                  {t('auth.continueToInstructorApp')}
                </Link>
              ) : (
                <Link
                  href="/login?portal=instructor&next=%2Fapply-instructor"
                  data-testid="register-existing-instructor-login"
                  className="inline-flex font-semibold text-white underline decoration-[#8C68FF] underline-offset-4 hover:text-[#D8CEFF]"
                >
                  {t('auth.alreadyHaveAccountApply')}
                </Link>
              )}
            </div>
          )}

          {companySignup && hasGoogleAuth && (
            <div className="space-y-2 border-b border-white/15 pb-4">
              {googleSignup}
              <p className="text-xs text-bosla-muted">
                {isEn ? 'With Google, add company details after sign-in. Or register by mobile below.' : 'مع جوجل هتكمّل بيانات الشركة بعد الدخول. أو سجّل بالموبايل من هنا.'}
              </p>
            </div>
          )}
          <form onSubmit={handleRegister} noValidate className="space-y-4">
        {companySignup ? (
          <h2 className="font-bold text-white">{isEn ? 'Contact person' : 'بيانات مسؤول التواصل'}</h2>
        ) : <div className="space-y-2 text-sm font-semibold" aria-live="polite">
          {registerStep} / 3 · {(isEn?['Contact','Password','Terms']:['بيانات التواصل','كلمة المرور','الموافقات'])[registerStep-1]}
          <progress max={3} value={registerStep} className="block h-1.5 w-full accent-bosla-primary"/>
        </div>}
        <fieldset className="min-w-0 space-y-4">
        <legend className="sr-only">{isEn?'Contact':'بيانات التواصل'}</legend>
        <Field
          id="reg-name"
          label={companySignup ? (isEn ? 'Contact person’s full name' : 'اسم مسؤول التواصل بالكامل') : t('auth.fullNameLabel')}
          error={fieldErrors.fullName}
          required
        >
          <TextInput
            id="reg-name"
            name="fullName"
            maxLength={companySignup ? 150 : undefined}
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (fieldErrors.fullName) {
                setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
              }
            }}
            placeholder={t('auth.fullNamePlaceholder')}
            aria-invalid={Boolean(fieldErrors.fullName)}
            required
          />
        </Field>

        <Field
          id="reg-phone"
          label={t('auth.phoneLabel')}
          error={fieldErrors.phoneNumber}
          required
        >
          <input
            id="reg-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            autoComplete="tel"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            value={phoneNumber}
            onChange={(e) => {
              setPhoneNumber(e.target.value);
              if (fieldErrors.phoneNumber) {
                setFieldErrors((prev) => ({ ...prev, phoneNumber: undefined }));
              }
            }}
            placeholder="01012345678"
            className={`${inputClassName} text-left`}
            aria-invalid={Boolean(fieldErrors.phoneNumber)}
            required
          />
        </Field>

        </fieldset>
        {companySignup && (
          <fieldset className="min-w-0 space-y-4 border-t border-white/15 pt-4">
            <legend className="pe-3 text-base font-bold text-white">
              {isEn ? 'Company and team details' : 'بيانات الشركة والفريق'}
            </legend>
            <CompanyFields initial={company} />
          </fieldset>
        )}
        <fieldset hidden={!contactValid && !password} className="min-w-0 space-y-4">
        <legend className="sr-only">{isEn?'Password':'كلمة المرور'}</legend>
        <Field
          id="reg-pass"
          label={t('auth.passwordLabel')}
          hint={t('auth.passwordHint')}
          error={fieldErrors.password}
          required
        >
          <div dir="ltr">
            <PasswordInput
              id="reg-pass"
              name="new-password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              ariaInvalid={Boolean(fieldErrors.password)}
              required
            />
          </div>
        </Field>

        {password && <div className="text-sm text-bosla-muted" role="status">
          {isEn?'Password strength':'قوة كلمة المرور'} · {(isEn?['Incomplete','Basic','Good','Strong']:['غير مستوفية للشروط','مقبولة','جيدة','قوية'])[strength-1]}
          <meter className="ms-3" min={0} max={4} low={2} high={3} optimum={4} value={strength}/>
        </div>}
        <Field
          id="reg-pass-confirm"
          label={t('auth.confirmPasswordLabel')}
          error={
            fieldErrors.confirmPassword ||
            (passwordMismatch ? t('auth.errPasswordMismatch') : undefined)
          }
          required
        >
          <div dir="ltr">
            <PasswordInput
              id="reg-pass-confirm"
              name="confirm-password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              ariaInvalid={Boolean(fieldErrors.confirmPassword || passwordMismatch)}
              required
            />
          </div>
        </Field>

        </fieldset>
        <div hidden={registerStep<3 && !acceptTerms && !acceptPrivacy} className="space-y-2.5 pt-1 text-xs sm:text-sm text-[#EDEDFD]">
          <div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => {
                  setAcceptTerms(e.target.checked);
                  if (fieldErrors.acceptTerms) {
                    setFieldErrors((prev) => ({ ...prev, acceptTerms: undefined }));
                  }
                }}
                className="mt-1 h-4 w-4 rounded accent-[#5E22DC]"
                required
              />
              <span>
                {t('auth.acceptTermsPrefix')}{' '}
                <Link
                  href="/terms"
                  className="font-semibold text-[#D8CEFF] hover:text-white underline underline-offset-4"
                >
                  {t('auth.termsLinkText')}
                </Link>
              </span>
            </label>
            {fieldErrors.acceptTerms && (
              <p className="mt-1 text-xs text-rose-300 font-medium">{fieldErrors.acceptTerms}</p>
            )}
          </div>

          <div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptPrivacy}
                onChange={(e) => {
                  setAcceptPrivacy(e.target.checked);
                  if (fieldErrors.acceptPrivacy) {
                    setFieldErrors((prev) => ({ ...prev, acceptPrivacy: undefined }));
                  }
                }}
                className="mt-1 h-4 w-4 rounded accent-[#5E22DC]"
                required
              />
              <span>
                {t('auth.privacyPrefix')}{' '}
                <Link
                  href="/privacy"
                  className="font-semibold text-[#D8CEFF] hover:text-white underline underline-offset-4"
                >
                  {t('auth.privacyLinkText')}
                </Link>
              </span>
            </label>
            {fieldErrors.acceptPrivacy && (
              <p className="mt-1 text-xs text-rose-300 font-medium">{fieldErrors.acceptPrivacy}</p>
            )}
          </div>
        </div>

        {registerStep<3 && <p className="text-sm text-bosla-muted">{registerStep===1?(isEn?'Enter your name and a valid mobile number to continue.':'اكتب اسمك ورقم موبايل صحيح عشان تكمل.'):(isEn?'Enter and confirm a valid password to continue.':'اكتب كلمة مرور مستوفية للشروط وأكّدها عشان تكمل.')}</p>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy||registerStep<3}>
          {busy ? t('auth.registerBusy') : companySignup
            ? (isEn ? 'Verify mobile and register company' : 'تأكيد الموبايل وتسجيل الشركة')
            : t('auth.registerSubmit')}
        </Button>
      </form>

      {!companySignup && hasGoogleAuth && (
        <>
          <div className="flex items-center gap-3 text-xs text-[#C2C9EC]">
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
            <span>{t('auth.orDivider')}</span>
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
          </div>

          {googleSignup}
        </>
      )}

      <p className="pt-1 text-center text-sm text-[#C2C9EC]">
        {t('auth.hasAccountPrompt')}{' '}
        <Link
          href={
            accountTrack === 'instructor'
              ? '/login?portal=instructor&next=%2Fapply-instructor'
              : effectiveNextPath
                ? `/login?next=${encodeURIComponent(effectiveNextPath)}`
                : '/login'
          }
          className="font-semibold text-white underline decoration-[#5E22DC] underline-offset-4 hover:text-[#D8CEFF] transition-colors duration-150"
        >
          {t('auth.signInLink')}
        </Link>
      </p>
        </>
      )}
    </AuthSplitLayout>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthSplitSkeleton />}>
      <RegisterContent />
    </Suspense>
  );
}
