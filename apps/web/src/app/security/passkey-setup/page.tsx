'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { startRegistration } from '@simplewebauthn/browser';
import { CheckCircle2, Copy, Download, Fingerprint, KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  clearPendingPostAuthNext,
  readPendingPostAuthNext,
  sanitizeRelativeNextPath,
} from '@/lib/post-auth-redirect';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BoslaCompassSvg } from '@/components/svg/BoslaCompassSvg';
import { StatusCheckSvg } from '@/components/svg/StatusCheckSvg';
import {
  AlertBanner,
  Button,
  Field,
  SkeletonBlock,
  inputClassName,
} from '@/components/ui/primitives';

function PasskeySetupContent() {
  const searchParams = useSearchParams();
  const nextQuery = sanitizeRelativeNextPath(searchParams.get('next'));
  const [postAuthHref, setPostAuthHref] = useState<string>(nextQuery || '/student');
  const { user, isLoading, refreshSession, pushToast } = useAuth();
  useI18nScopes(['auth']);
  const { isEn, formatApiError } = useI18n();

  useEffect(() => {
    const resolved = nextQuery || readPendingPostAuthNext();
    if (resolved) {
      setPostAuthHref(resolved);
    }
  }, [nextQuery]);

  const [friendlyName, setFriendlyName] = useState(
    isEn ? 'My Primary Device' : 'جهازي الأساسي',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [acknowledgedSaved, setAcknowledgedSaved] = useState(false);

  useEffect(() => {
    setFriendlyName((prev) =>
      prev === 'جهازي الأساسي' || prev === 'My Primary Device'
        ? isEn
          ? 'My Primary Device'
          : 'جهازي الأساسي'
        : prev,
    );
  }, [isEn]);

  const handleEnrollPasskey = async () => {
    setError(null);
    setBusy(true);
    try {
      const options = await apiFetch<any>('/auth/passkeys/register/options', {
        method: 'POST',
      });
      const attestation = await startRegistration({ optionsJSON: options });
      const res = await apiFetch<{
        verified: boolean;
        accountActivated: boolean;
        recoveryCodes: string[] | null;
      }>('/auth/passkeys/register/verify', {
        method: 'POST',
        body: JSON.stringify({
          response: attestation,
          friendlyName:
            friendlyName.trim() || (isEn ? 'My Verified Device' : 'جهازي المعتمد'),
        }),
      });
      await refreshSession();
      pushToast(
        isEn
          ? 'Device secured and account activated successfully.'
          : 'تم تأمين الجهاز وتفعيل حسابك بنجاح.',
        'success',
      );
      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
      } else {
        clearPendingPostAuthNext();
        window.location.assign(postAuthHref);
      }
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn
              ? 'Unable to enable device security. Make sure device biometrics or screen lock is active in your browser.'
              : 'تعذر تفعيل أمان الجهاز. تأكد من تفعيل بصمة الجهاز أو قفل الشاشة في المتصفح.'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCodes = async () => {
    if (!recoveryCodes) return;
    await navigator.clipboard.writeText(recoveryCodes.join('\n'));
    pushToast(
      isEn ? 'All recovery codes copied to clipboard' : 'تم نسخ جميع أكواد الاسترداد إلى الحافظة',
      'success',
    );
  };

  const handleDownloadCodes = () => {
    if (!recoveryCodes) return;
    const content = [
      isEn
        ? 'BOSLA ACADEMY — Backup Recovery Codes (single-use each)'
        : 'BOSLA ACADEMY — أكواد الاسترداد الاحتياطية (تُستخدم كل منها لمرة واحدة)',
      `${isEn ? 'Account' : 'الحساب'}: ${user?.fullName || ''} (${user?.phoneE164 || ''})`,
      '------------------------------------------------------',
      ...recoveryCodes,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bosla-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <PublicPageLayout>
        <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-12">
            <SkeletonBlock className="h-64 lg:col-span-4" />
            <SkeletonBlock className="h-96 lg:col-span-8" />
          </div>
        </div>
      </PublicPageLayout>
    );
  }

  if (!user) {
    return (
      <PublicPageLayout>
        <section className="mx-auto max-w-xl px-4 py-16 text-center">
          <AlertBanner
            tone="warning"
            title={isEn ? 'Sign In Required First' : 'يجب تسجيل الدخول أولاً'}
          >
            <p className="mb-4">
              {isEn
                ? 'Please sign in or create an account before configuring device protection.'
                : 'يرجى تسجيل الدخول أو إنشاء حساب جديد قبل إعداد حماية الحساب.'}
            </p>
            <Link href="/register">
              <Button variant="primary">
                {isEn ? 'Go to Registration' : 'الانتقال إلى التسجيل'}
              </Button>
            </Link>
          </AlertBanner>
        </section>
      </PublicPageLayout>
    );
  }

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
              <p className="hero-seq-1 text-xs sm:text-sm font-semibold text-[#C084FC]">
                {isEn ? 'Final Step to Activate Your Account' : 'الخطوة الأخيرة لتفعيل الحساب'}
              </p>
              <h1 className="hero-seq-2 text-3xl font-extrabold sm:text-4xl leading-[1.38]">
                {isEn ? (
                  <>
                    Protect & <span className="text-[#C084FC]">Activate Your Account</span>
                  </>
                ) : (
                  <>
                    حماية حسابك <span className="text-[#C084FC]">وتفعيله</span>
                  </>
                )}
              </h1>
              <p className="hero-seq-3 text-sm sm:text-base text-[#A9B1E0] leading-[1.8]">
                {isEn
                  ? `Welcome ${user.fullName}. To protect your account and prevent unauthorized access, link your device biometrics, face unlock, or screen lock passkey for fast sign-in and easy recovery.`
                  : `أهلاً ${user.fullName}. لحماية حسابك ومنع الوصول غير المصرح به، قم بربطه ببصمة الإصبع أو الوجه أو قفل الشاشة الخاص بجهازك. ستستخدم هذه الطريقة للدخول السريع واستعادة الحساب بسهولة عند الحاجة.`}
              </p>
            </div>
            <div className="hidden lg:flex lg:col-span-4 justify-end">
              <BoslaCompassSvg
                variant="seal"
                bearingDeg={recoveryCodes ? 90 : 24}
                className="h-32 w-32"
              />
            </div>
          </div>

          <div
            data-sc-spotlight=""
            className="hero-seq-4 bosla-liquid-glass-portal rounded-3xl p-6 sm:p-8 space-y-6"
          >
            {error && <AlertBanner tone="danger">{error}</AlertBanner>}

            {!recoveryCodes ? (
              <>
                <div className="grid gap-3.5 sm:grid-cols-3 text-sm">
                  <div className="rounded-2xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-4">
                    <Fingerprint className="h-5 w-5 text-[#8CA2FF] mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-[#EEF0FF]">
                      {isEn ? 'Biometrics or Screen Lock' : 'البصمة أو قفل الشاشة'}
                    </p>
                    <p className="text-[#A9B1E0] mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'Works seamlessly with your phone fingerprint, Face ID, or device PIN.'
                        : 'يعمل عبر بصمة الهاتف أو الوجه أو رمز قفل جهازك.'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-4">
                    <ShieldCheck className="h-5 w-5 text-[#77E2B5] mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-[#EEF0FF]">
                      {isEn ? 'Hardware-Encrypted Security' : 'حماية بالتشفير'}
                    </p>
                    <p className="text-[#A9B1E0] mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'Your private cryptographic keys never leave your device.'
                        : 'بيانات القفل تبقى محفوظة على جهازك فقط.'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[#8CA2FF]/18 bg-[#0B1440]/85 p-4">
                    <KeyRound className="h-5 w-5 text-[#C084FC] mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-[#EEF0FF]">
                      {isEn ? 'Emergency Codes' : 'أكواد طوارئ'}
                    </p>
                    <p className="text-[#A9B1E0] mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'You will immediately receive 10 single-use backup recovery codes.'
                        : 'ستحصل فوراً على 10 أكواد استرداد للاستعمال مرة واحدة.'}
                    </p>
                  </div>
                </div>

                <Field
                  id="pk-name"
                  label={
                    isEn ? 'Device Name (to recognize it in settings)' : 'اسم الجهاز لتمييزه في الإعدادات'
                  }
                >
                  <input
                    id="pk-name"
                    className={inputClassName}
                    value={friendlyName}
                    onChange={(e) => setFriendlyName(e.target.value)}
                    placeholder={isEn ? 'e.g. Work Laptop or My Phone' : 'مثال: لابتوب العمل أو هاتفي'}
                  />
                </Field>

                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  disabled={busy}
                  onClick={handleEnrollPasskey}
                >
                  <Fingerprint className="h-5 w-5" />
                  {busy
                    ? isEn
                      ? 'Waiting for confirmation from your device...'
                      : 'بانتظار التأكيد من جهازك...'
                    : isEn
                      ? 'Activate Account & Verify Passkey Now'
                      : 'تفعيل الحساب وتأكيد الأمان الآن'}
                </Button>
              </>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <StatusCheckSvg size={48} tone="emerald" />
                  <div className="flex-1">
                    <AlertBanner
                      tone="success"
                      title={
                        isEn ? 'Account Activated Successfully' : 'تم تفعيل حسابك بنجاح'
                      }
                    >
                      {isEn
                        ? 'Save these 10 backup recovery codes in a safe place now. They will not be displayed again and are stored encrypted on our servers.'
                        : 'احفظ أكواد الاسترداد العشرة التالية في مكان آمن الآن. لن تُعرض هذه الأكواد مرة أخرى وتُخزن لدينا بشكل مشفر وغير قابل للاسترجاع.'}
                    </AlertBanner>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[#8CA2FF]/20 bg-[#0B1440]/90 p-4 sm:grid-cols-5">
                  {recoveryCodes.map((code) => (
                    <code
                      key={code}
                      dir="ltr"
                      className="rounded-lg border border-[#8CA2FF]/20 bg-[#0F1A4A] px-2 py-2.5 text-center font-mono text-xs font-bold tabular-nums text-[#8CA2FF]"
                    >
                      {code}
                    </code>
                  ))}
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="outline" size="sm" onClick={handleCopyCodes}>
                    <Copy className="h-4 w-4" />
                    {isEn ? 'Copy All Codes' : 'نسخ جميع الأكواد'}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={handleDownloadCodes}>
                    <Download className="h-4 w-4" />
                    {isEn ? 'Download Text File (.txt)' : 'تحميل ملف نصي (.txt)'}
                  </Button>
                </div>

                <label className="flex items-center gap-2.5 rounded-xl border border-[#C084FC]/45 bg-[#6B21A8]/18 p-3.5 text-sm font-bold text-[#E9D5FF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acknowledgedSaved}
                    onChange={(e) => setAcknowledgedSaved(e.target.checked)}
                    className="h-4 w-4 accent-[#6B21A8]"
                  />
                  <span>
                    {isEn
                      ? 'I confirm that I have saved my backup recovery codes in a secure place.'
                      : 'أقر أنني حفظت أكواد الاسترداد الاحتياطية في مكان آمن ولن أفقدها.'}
                  </span>
                </label>

                <Button
                  type="button"
                  variant="success"
                  size="lg"
                  className="w-full"
                  disabled={!acknowledgedSaved}
                  onClick={() => {
                    clearPendingPostAuthNext();
                    window.location.assign(postAuthHref);
                  }}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {postAuthHref === '/apply-instructor'
                    ? isEn
                      ? 'Continue to Instructor Application'
                      : 'استكمال طلب الانضمام كمدرب'
                    : isEn
                      ? 'Enter Learning Portal'
                      : 'الدخول إلى لوحة التعلم'}
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>
    </PublicPageLayout>
  );
}

export default function PasskeySetupPage() {
  return (
    <Suspense
      fallback={
        <PublicPageLayout>
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
            <SkeletonBlock className="h-64 w-full" />
          </div>
        </PublicPageLayout>
      }
    >
      <PasskeySetupContent />
    </Suspense>
  );
}
