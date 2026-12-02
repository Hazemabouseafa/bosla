'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { startAuthentication } from '@simplewebauthn/browser';
import {
  ArrowLeft,
  ArrowRight,
  Fingerprint,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaCompassSvg } from '@/components/svg/BoslaCompassSvg';
import { StatusCheckSvg } from '@/components/svg/StatusCheckSvg';
import {
  WhatsAppOtpStepCard,
  type WhatsAppOtpChallengeView,
} from '@/components/auth/WhatsAppOtpStepCard';
import {
  AlertBanner,
  Button,
  Field,
  PasswordInput,
  inputClassName,
} from '@/components/ui/primitives';

export default function RecoveryPage() {
  useI18nScopes(['auth']);
  const { isEn, isRtl, pick, formatNumber, formatApiError } = useI18n();
  const BackArrowIcon = isRtl ? ArrowRight : ArrowLeft;

  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [emailToken, setEmailToken] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [identified, setIdentified] = useState<{
    canSelfRecover: boolean;
    methods: { passkey: boolean; recoveryCode: boolean; supportAssisted: boolean };
  } | null>(null);

  const [activeMethod, setActiveMethod] = useState<'passkey' | 'code' | 'whatsapp' | 'support'>('passkey');
  const [whatsappRecoveryEnabled, setWhatsappRecoveryEnabled] = useState(false);
  const [whatsappCountryCode, setWhatsappCountryCode] = useState('+20');
  const [waChallenge, setWaChallenge] = useState<WhatsAppOtpChallengeView | null>(null);
  const [waOtpError, setWaOtpError] = useState<string | null>(null);
  const [waAttemptsRemaining, setWaAttemptsRemaining] = useState<number | null>(null);
  const [waCooldownUntilMs, setWaCooldownUntilMs] = useState<number | null>(null);
  const [waSending, setWaSending] = useState(false);
  const [waVerifying, setWaVerifying] = useState(false);
  const [waResending, setWaResending] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [supportName, setSupportName] = useState('');
  const [supportNotes, setSupportNotes] = useState('');
  const [supportTicket, setSupportTicket] = useState<string | null>(null);

  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const token = sp.get('token');
    if (token && token.trim()) {
      setEmailToken(token.trim());
    }
    apiFetch<any>('/auth/providers')
      .then((res) => {
        if (!res) return;
        setWhatsappRecoveryEnabled(
          Boolean(res.whatsappOtp?.enabled && res.whatsappOtp?.enablePasswordRecovery),
        );
        if (res.whatsappOtp?.defaultCountryCode) {
          setWhatsappCountryCode(res.whatsappOtp.defaultCountryCode);
        }
      })
      .catch(() => {});
  }, []);

  const handleRequestEmailRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch<any>('/auth/recovery/email/request', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({ email: recoveryEmail.trim() }),
      });
      setEmailNotice(
        pick(res, 'message').text ||
          (isEn
            ? 'If this email address is registered and verified with us, you will receive a password reset link shortly.'
            : 'إذا كان البريد الإلكتروني مسجلاً وموثّقاً لدينا، فسيصلك رابط إعادة تعيين كلمة المرور خلال دقائق.'),
      );
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Unable to process request right now' : 'تعذر معالجة الطلب حالياً'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleIdentify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        canSelfRecover: boolean;
        methods: { passkey: boolean; recoveryCode: boolean; supportAssisted: boolean };
      }>('/auth/recovery/identify', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({ countryCode: '+20', phoneNumber: phoneNumber.trim() }),
      });
      setIdentified(res);
      setWaChallenge(null);
      setWaOtpError(null);
      if (res.methods.passkey) setActiveMethod('passkey');
      else if (whatsappRecoveryEnabled) setActiveMethod('whatsapp');
      else if (res.methods.recoveryCode) setActiveMethod('code');
      else setActiveMethod('support');
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Unable to verify the entered mobile number' : 'تعذر التحقق من رقم الموبايل المدخل'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePasskeyRecovery = async () => {
    setError(null);
    setBusy(true);
    try {
      const options = await apiFetch<any>('/auth/recovery/passkey/options', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({ countryCode: '+20', phoneNumber: phoneNumber.trim() }),
      });
      const assertion = await startAuthentication({ optionsJSON: options });
      const res = await apiFetch<{ resetToken: string }>('/auth/recovery/passkey/verify', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: '+20',
          phoneNumber: phoneNumber.trim(),
          response: assertion,
        }),
      });
      setResetToken(res.resetToken);
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn
              ? 'Device verification failed. Try using a backup recovery code or contact support.'
              : 'فشل التحقق عبر الجهاز، يمكنك تجربة كود الاسترداد أو الدعم.'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRequestWhatsappRecoveryOtp = async () => {
    setError(null);
    setWaOtpError(null);
    setWaSending(true);
    try {
      const res = await apiFetch<WhatsAppOtpChallengeView>('/auth/recovery/whatsapp/request', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: whatsappCountryCode || '+20',
          phoneNumber: phoneNumber.trim(),
        }),
      });
      setWaChallenge(res);
      setWaAttemptsRemaining(null);
      setWaCooldownUntilMs(null);
    } catch (err: any) {
      setWaOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Could not send WhatsApp verification code' : 'تعذر إرسال رمز التحقق عبر واتساب'),
      );
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setWaCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setWaSending(false);
    }
  };

  const handleVerifyWhatsappRecoveryOtp = async (code: string) => {
    if (!waChallenge) return;
    setWaVerifying(true);
    setWaOtpError(null);
    try {
      const res = await apiFetch<{ verified: boolean; resetToken: string }>(
        '/auth/recovery/whatsapp/verify',
        {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            challengeToken: waChallenge.challengeToken,
            code,
          }),
        },
      );
      setResetToken(res.resetToken);
      setWaChallenge(null);
    } catch (err: any) {
      setWaOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Invalid verification code' : 'رمز التحقق غير صحيح'),
      );
      if (err instanceof ApiError && typeof err.attemptsRemaining === 'number') {
        setWaAttemptsRemaining(err.attemptsRemaining);
      }
    } finally {
      setWaVerifying(false);
    }
  };

  const handleResendWhatsappRecoveryOtp = async () => {
    if (!waChallenge) return;
    setWaResending(true);
    setWaOtpError(null);
    try {
      const next = await apiFetch<WhatsAppOtpChallengeView>('/auth/recovery/whatsapp/resend', {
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
      setWaOtpError(
        err?.message ||
          formatApiError(err?.code, err?.message) ||
          (isEn ? 'Could not resend verification code' : 'تعذر إعادة إرسال الرمز'),
      );
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setWaCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setWaResending(false);
    }
  };

  const handleCodeRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ resetToken: string }>('/auth/recovery/code/verify', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: '+20',
          phoneNumber: phoneNumber.trim(),
          recoveryCode,
        }),
      });
      setResetToken(res.resetToken);
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn
              ? 'Recovery code is invalid or already used'
              : 'كود الاسترداد غير صحيح أو مستخدم مسبقاً'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken && !emailToken) return;
    if (newPassword !== confirmPassword) {
      setError(isEn ? 'Passwords do not match' : 'كلمتا المرور غير متطابقتين');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (emailToken) {
        await apiFetch('/auth/recovery/email/confirm', {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            token: emailToken,
            newPassword,
            confirmPassword,
          }),
        });
      } else {
        await apiFetch('/auth/recovery/reset-password', {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            resetToken,
            newPassword,
            confirmPassword,
          }),
        });
      }
      setCompleted(true);
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to set new password' : 'تعذر تعيين كلمة المرور الجديدة'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ requestId: string }>('/auth/recovery/support-request', {
        method: 'POST',
        skipCsrf: true,
        body: JSON.stringify({
          countryCode: '+20',
          phoneNumber: phoneNumber.trim(),
          fullName: supportName,
          notes: supportNotes,
        }),
      });
      setSupportTicket(res.requestId || 'PENDING-REVIEW');
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Unable to submit support request' : 'تعذر إرسال طلب المساعدة'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const currentStage = completed
    ? 3
    : resetToken || emailToken
      ? 3
      : identified
        ? 2
        : 1;

  return (
    <PublicPageLayout>
      <section className="relative overflow-hidden bg-[#070D2B] py-12 sm:py-16 text-[#EEF0FF]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bosla-blueprint-grid opacity-35"
        />

        <div className="relative mx-auto max-w-5xl px-4 sm:px-6 space-y-8">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-8 space-y-3">
              <p className="hero-seq-1 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#C084FC]">
                <ShieldCheck className="h-4 w-4 text-[#77E2B5]" />
                <span>{isEn ? 'Secure Account Recovery' : 'استرداد آمن للحساب'}</span>
              </p>
              <h1 className="hero-seq-2 text-3xl font-extrabold sm:text-4xl leading-[1.38]">
                {isEn
                  ? 'Forgot Your Password? Recover Safely'
                  : 'نسيت كلمة المرور؟ استعد حسابك بأمان'}
              </h1>
              <p className="hero-seq-3 text-sm sm:text-base text-[#A9B1E0]">
                {isEn
                  ? 'Use your registered device passkey, one of your backup recovery codes, verified email, or request admin support.'
                  : 'استخدم بصمة أو قفل جهازك المسجل، أو أحد أكواد الاسترداد، أو قدّم طلب مراجعة للدعم.'}
              </p>
            </div>
            <div className="hidden lg:flex lg:col-span-4 justify-end">
              <BoslaCompassSvg
                variant="seal"
                bearingDeg={currentStage * 30}
                className="h-28 w-28"
              />
            </div>
          </div>

          {/* 3-Step Recovery Progress Rail */}
          <ol className="hero-seq-3 grid grid-cols-3 gap-2 sm:gap-4 text-xs">
            {[
              { step: 1, label: isEn ? 'Identify Account' : 'تحديد الحساب' },
              { step: 2, label: isEn ? 'Verify Identity' : 'التحقق من الهوية' },
              { step: 3, label: isEn ? 'Set New Password' : 'تعيين كلمة جديدة' },
            ].map((item) => (
              <li
                key={item.step}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 ${
                  currentStage >= item.step
                    ? 'border-[#8CA2FF]/45 bg-[#0F1A4A] text-[#EEF0FF]'
                    : 'border-[#8CA2FF]/14 bg-[#0B1440]/60 text-[#A9B1E0]'
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                    currentStage >= item.step
                      ? 'bg-[#6B21A8] text-white'
                      : 'border border-[#8CA2FF]/20 bg-[#0B1440] text-[#A9B1E0]'
                  }`}
                >
                  {formatNumber(item.step)}
                </span>
                <span className="truncate font-semibold">{item.label}</span>
              </li>
            ))}
          </ol>

          <div
            data-sc-spotlight=""
            className="hero-seq-4 bosla-liquid-glass-portal mx-auto max-w-2xl rounded-3xl p-6 sm:p-8 space-y-6"
          >
            {error && <AlertBanner tone="danger">{error}</AlertBanner>}

            {completed ? (
              <div className="space-y-4 text-center py-4">
                <StatusCheckSvg size={52} tone="emerald" className="mx-auto" />
                <h2 className="text-xl font-extrabold text-[#EEF0FF]">
                  {isEn ? 'Password Updated Successfully' : 'تم تحديث كلمة المرور بنجاح'}
                </h2>
                <p className="text-sm text-[#A9B1E0]">
                  {isEn
                    ? 'All previous sessions have been closed for your security. You can now sign in with your new password.'
                    : 'تم إغلاق جميع الجلسات القديمة لأمانك. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.'}
                </p>
                <Link href="/login" className="block pt-2">
                  <Button variant="primary" size="lg" className="w-full">
                    {isEn ? 'Go to Sign In' : 'الانتقال لتسجيل الدخول'}
                  </Button>
                </Link>
              </div>
            ) : resetToken || emailToken ? (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                <AlertBanner tone="success">
                  {isEn
                    ? 'Identity verified! Enter your new password below.'
                    : 'تم التحقق من هويتك بنجاح! أدخل كلمة المرور الجديدة الآن.'}
                </AlertBanner>
                <Field
                  id="rst-pass"
                  label={isEn ? 'New Password' : 'كلمة المرور الجديدة'}
                  required
                >
                  <PasswordInput
                    id="rst-pass"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </Field>
                <Field
                  id="rst-confirm"
                  label={isEn ? 'Confirm New Password' : 'تأكيد كلمة المرور الجديدة'}
                  required
                >
                  <PasswordInput
                    id="rst-confirm"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                  <Lock className="h-4 w-4" />
                  {busy
                    ? isEn
                      ? 'Updating...'
                      : 'جاري التحديث...'
                    : isEn
                      ? 'Save New Password'
                      : 'حفظ كلمة المرور الجديدة'}
                </Button>
              </form>
            ) : !identified ? (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setChannel('phone');
                      setError(null);
                    }}
                    className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      channel === 'phone' ? 'bg-[#6B21A8] text-white' : 'text-[#A9B1E0] hover:text-[#EEF0FF]'
                    }`}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {isEn ? 'Via Mobile Number' : 'عبر رقم الموبايل'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChannel('email');
                      setError(null);
                    }}
                    className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      channel === 'email' ? 'bg-[#6B21A8] text-white' : 'text-[#A9B1E0] hover:text-[#EEF0FF]'
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {isEn ? 'Via Verified Email' : 'عبر البريد الموثّق'}
                  </button>
                </div>

                {channel === 'phone' ? (
                  <form onSubmit={handleIdentify} className="space-y-4">
                    <Field
                      id="rec-phone"
                      label={isEn ? 'Registered Mobile Number' : 'رقم الموبايل المسجل'}
                      required
                    >
                      <input
                        id="rec-phone"
                        type="tel"
                        dir="ltr"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="01012345678"
                        className={inputClassName}
                        required
                      />
                    </Field>
                    <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                      {busy
                        ? isEn
                          ? 'Checking...'
                          : 'جاري البحث...'
                        : isEn
                          ? 'Continue to Recovery Options'
                          : 'متابعة خيارات الاسترداد'}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleRequestEmailRecovery} className="space-y-4">
                    {emailNotice && <AlertBanner tone="success">{emailNotice}</AlertBanner>}
                    <Field
                      id="rec-email"
                      label={isEn ? 'Verified Account Email Address' : 'البريد الإلكتروني الموثّق في حسابك'}
                      required
                    >
                      <input
                        id="rec-email"
                        type="email"
                        dir="ltr"
                        value={recoveryEmail}
                        onChange={(e) => setRecoveryEmail(e.target.value)}
                        placeholder="name@example.com"
                        className={inputClassName}
                        required
                      />
                    </Field>
                    <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                      <Mail className="h-4 w-4" />
                      {busy
                        ? isEn
                          ? 'Sending...'
                          : 'جاري الإرسال...'
                        : isEn
                          ? 'Send Reset Link via Email'
                          : 'إرسال رابط إعادة التعيين بالبريد'}
                    </Button>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between text-xs rounded-xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-3">
                  <span>
                    {isEn ? 'Number: ' : 'الرقم: '}
                    <strong dir="ltr" className="tabular-nums">{phoneNumber}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIdentified(null);
                      setWaChallenge(null);
                      setWaOtpError(null);
                    }}
                    className="font-bold text-[#8CA2FF] hover:underline cursor-pointer"
                  >
                    {isEn ? 'Change Number' : 'تغيير الرقم'}
                  </button>
                </div>

                <div className={`grid gap-2 ${whatsappRecoveryEnabled ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
                  <button
                    type="button"
                    onClick={() => setActiveMethod('passkey')}
                    className={`min-h-[44px] rounded-xl border p-2.5 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      activeMethod === 'passkey'
                        ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                        : 'border-[#8CA2FF]/18 bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
                    }`}
                  >
                    <Fingerprint className={`mx-auto h-4 w-4 mb-1 ${activeMethod === 'passkey' ? 'text-white' : 'text-[#C084FC]'}`} />
                    {isEn ? 'Device Passkey' : 'بصمة الجهاز'}
                  </button>
                  {whatsappRecoveryEnabled && (
                    <button
                      type="button"
                      onClick={() => setActiveMethod('whatsapp')}
                      className={`min-h-[44px] rounded-xl border p-2.5 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                        activeMethod === 'whatsapp'
                          ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                          : 'border-[#8CA2FF]/18 bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
                      }`}
                    >
                      <MessageCircle className={`mx-auto h-4 w-4 mb-1 ${activeMethod === 'whatsapp' ? 'text-white' : 'text-[#21B8D6]'}`} />
                      {isEn ? 'WhatsApp OTP' : 'واتساب (OTP)'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveMethod('code')}
                    className={`min-h-[44px] rounded-xl border p-2.5 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      activeMethod === 'code'
                        ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                        : 'border-[#8CA2FF]/18 bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
                    }`}
                  >
                    <KeyRound className={`mx-auto h-4 w-4 mb-1 ${activeMethod === 'code' ? 'text-white' : 'text-[#C084FC]'}`} />
                    {isEn ? 'Recovery Code' : 'كود استرداد'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMethod('support')}
                    className={`min-h-[44px] rounded-xl border p-2.5 text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                      activeMethod === 'support'
                        ? 'border-[#C084FC]/60 bg-[#6B21A8] text-white'
                        : 'border-[#8CA2FF]/18 bg-[#0B1440] text-[#EEF0FF] hover:border-[#C084FC]/50'
                    }`}
                  >
                    <HelpCircle className={`mx-auto h-4 w-4 mb-1 ${activeMethod === 'support' ? 'text-white' : 'text-[#C084FC]'}`} />
                    {isEn ? 'Support Help' : 'مساعدة الدعم'}
                  </button>
                </div>

                {activeMethod === 'passkey' && (
                  <div className="space-y-4 pt-2">
                    <p className="text-xs sm:text-sm text-[#A9B1E0] leading-relaxed">
                      {isEn
                        ? 'Fastest and highest security method: click below and verify with your registered device biometrics or security key to authorize resetting your password.'
                        : 'الطريقة الأسرع والأعلى أماناً: اضغط بالأسفل وتأكد ببصمة الجهاز أو مفتاح الأمان المسجل للحصول على إذن تغيير كلمة المرور فوراً.'}
                    </p>
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      className="w-full"
                      disabled={busy || !identified.methods.passkey}
                      onClick={handlePasskeyRecovery}
                    >
                      <Fingerprint className="h-5 w-5" />
                      {!identified.methods.passkey
                        ? isEn
                          ? 'No verified passkey registered for this number'
                          : 'لا يوجد جهاز موثق مسجل لهذا الرقم'
                        : busy
                          ? isEn
                            ? 'Waiting for device confirmation...'
                            : 'بانتظار تأكيد الجهاز...'
                          : isEn
                            ? 'Verify With Your Device Now'
                            : 'التحقق عبر جهازك الآن'}
                    </Button>
                  </div>
                )}

                {activeMethod === 'whatsapp' && whatsappRecoveryEnabled && (
                  <div className="space-y-4 pt-2">
                    {!waChallenge ? (
                      <>
                        <p className="text-xs sm:text-sm text-[#A9B1E0] leading-relaxed">
                          {isEn
                            ? 'Available exclusively for verified phone numbers. We will send a single-use verification code to your WhatsApp to let you reset your password.'
                            : 'متاح للحسابات ذات رقم الهاتف الموثّق. سنرسل رمز تحقق لمرة واحدة عبر واتساب لتعيين كلمة مرور جديدة.'}
                        </p>
                        {waOtpError && <AlertBanner tone="danger">{waOtpError}</AlertBanner>}
                        <Button
                          type="button"
                          variant="primary"
                          size="lg"
                          className="w-full"
                          disabled={waSending}
                          onClick={() => void handleRequestWhatsappRecoveryOtp()}
                        >
                          <MessageCircle className="h-4 w-4" />
                          {waSending
                            ? isEn
                              ? 'Sending code...'
                              : 'جاري إرسال الرمز...'
                            : isEn
                              ? 'Send WhatsApp Recovery Code'
                              : 'إرسال رمز الاستعادة عبر واتساب'}
                        </Button>
                      </>
                    ) : (
                      <WhatsAppOtpStepCard
                        surface="auth"
                        challenge={waChallenge}
                        title={isEn ? 'Verify your phone number' : 'تحقق من رقم هاتفك'}
                        subtitle={
                          isEn
                            ? 'Enter the verification code sent via WhatsApp to reset your password.'
                            : 'أرسلنا رمز التحقق إلى رقم هاتفك عبر واتساب. أدخل الرمز لاستكمال استعادة كلمة المرور.'
                        }
                        submitLabel={isEn ? 'Confirm code' : 'تأكيد الرمز'}
                        resendLabel={isEn ? 'Resend code' : 'إعادة إرسال الرمز'}
                        changePhoneLabel={isEn ? 'Change phone number' : 'تعديل رقم الهاتف'}
                        onVerify={handleVerifyWhatsappRecoveryOtp}
                        onResend={handleResendWhatsappRecoveryOtp}
                        onChangePhone={() => {
                          setWaChallenge(null);
                          setWaOtpError(null);
                          setIdentified(null);
                        }}
                        error={waOtpError}
                        attemptsRemaining={waAttemptsRemaining}
                        cooldownUntilMs={waCooldownUntilMs}
                        verifying={waVerifying}
                        resending={waResending}
                      />
                    )}
                  </div>
                )}

                {activeMethod === 'code' && (
                  <form onSubmit={handleCodeRecovery} className="space-y-4 pt-2">
                    <Field
                      id="rec-code"
                      label={
                        isEn
                          ? `One of your ${formatNumber(10)} backup recovery codes (single-use)`
                          : `أحد أكواد الاسترداد الـ ${formatNumber(10)} (تُستهلك مرة واحدة)`
                      }
                      required
                    >
                      <input
                        id="rec-code"
                        dir="ltr"
                        className={`${inputClassName} font-mono tabular-nums`}
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        placeholder="XXXX-XXXX-XXXX"
                        required
                      />
                    </Field>
                    <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                      {busy
                        ? isEn
                          ? 'Verifying code...'
                          : 'جاري التحقق من الكود...'
                        : isEn
                          ? 'Verify & Consume Code'
                          : 'التحقق واستهلاك الكود'}
                    </Button>
                  </form>
                )}

                {activeMethod === 'support' && (
                  <div className="pt-2">
                    {supportTicket ? (
                      <AlertBanner
                        tone="success"
                        title={
                          isEn
                            ? 'Identity Verification Request Received'
                            : 'تم استلام طلب التحقق من الهوية'
                        }
                      >
                        {isEn ? 'Reference ID: ' : 'رقم المرجع: '}
                        <strong dir="ltr">{supportTicket}</strong>.{' '}
                        {isEn
                          ? 'Platform administrators will review your request and verify ownership before enabling recovery.'
                          : 'سيقوم مسؤولو الإدارة بمراجعة الطلب والتأكد من ملكية الحساب قبل تفعيل الاستعادة.'}
                      </AlertBanner>
                    ) : (
                      <form onSubmit={handleSupportSubmit} className="space-y-4">
                        <p className="text-xs sm:text-sm text-[#A9B1E0]">
                          {isEn
                            ? 'If you cannot access your passkey device or backup recovery codes, submit a request for review by BOSLA support.'
                            : 'في حال تعذر الوصول إلى جهازك الموثق وأكواد الاسترداد، أرسل طلباً ليراجعه فريق دعم بوصلة.'}
                        </p>
                        <Field
                          id="sup-name"
                          label={isEn ? 'Registered Full Name' : 'الاسم الكامل المسجل'}
                          required
                        >
                          <input
                            id="sup-name"
                            className={inputClassName}
                            value={supportName}
                            onChange={(e) => setSupportName(e.target.value)}
                            required
                          />
                        </Field>
                        <Field
                          id="sup-notes"
                          label={
                            isEn
                              ? 'Details to Verify Account Ownership'
                              : 'تفاصيل للتحقق من ملكيتك للحساب'
                          }
                          required
                        >
                          <textarea
                            id="sup-notes"
                            rows={3}
                            className={inputClassName}
                            value={supportNotes}
                            onChange={(e) => setSupportNotes(e.target.value)}
                            placeholder={
                              isEn
                                ? 'Mention the last course you watched or subscription details...'
                                : 'اذكر آخر كورس شاهدته أو تفاصيل الاشتراك...'
                            }
                            required
                            minLength={10}
                          />
                        </Field>
                        <Button type="submit" variant="navy" className="w-full" disabled={busy}>
                          {busy
                            ? isEn
                              ? 'Submitting...'
                              : 'جاري الإرسال...'
                            : isEn
                              ? 'Submit Support Recovery Request'
                              : 'إرسال طلب استرداد للدعم الإداري'}
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[#8CA2FF]/14 pt-4 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#A9B1E0] hover:text-[#EEF0FF]"
              >
                <BackArrowIcon className="h-3.5 w-3.5" />
                <span>
                  {isEn ? 'Back to Sign In Page' : 'العودة إلى صفحة تسجيل الدخول'}
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicPageLayout>
  );
}
