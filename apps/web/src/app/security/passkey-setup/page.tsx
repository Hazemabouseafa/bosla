'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { startRegistration } from '@simplewebauthn/browser';
import { Fingerprint, KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  clearPendingPostAuthNext,
  readPendingPostAuthNext,
  sanitizeRelativeNextPath,
} from '@/lib/post-auth-redirect';
import { getDefaultDashboardForUser } from '@/lib/labels';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import {
  AlertBanner,
  Button,
  Field,
  SkeletonBlock,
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
      await apiFetch('/auth/passkeys/register/verify', {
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
      clearPendingPostAuthNext();
      window.location.assign(postAuthHref === '/student' ? getDefaultDashboardForUser(user).href : postAuthHref);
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
      <section className="relative overflow-hidden bg-bosla-void py-12 sm:py-16 text-bosla-ink">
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
              <p className="hero-seq-3 text-sm sm:text-base text-bosla-muted leading-[1.8]">
                {isEn
                  ? `Welcome ${user.fullName}. To protect your account and prevent unauthorized access, link your device biometrics, face unlock, or screen lock passkey for fast sign-in and easy recovery.`
                  : `أهلاً ${user.fullName}. لحماية حسابك ومنع الوصول غير المصرح به، قم بربطه ببصمة الإصبع أو الوجه أو قفل الشاشة الخاص بجهازك. ستستخدم هذه الطريقة للدخول السريع واستعادة الحساب بسهولة عند الحاجة.`}
              </p>
            </div>
            <div className="hidden lg:flex lg:col-span-4 justify-end">
              <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-[#8CA2FF]/30 bg-bosla-deep p-4 shadow-[0_14px_34px_-12px_rgba(3,7,28,0.8)]">
                <BoslaBrandLogo
                  onDark
                  alt={isEn ? 'BOSLA Academy' : 'أكاديمية بوصلة'}
                  className="h-14 w-14 object-contain"
                />
              </div>
            </div>
          </div>

          <div
            data-sc-spotlight=""
            className="hero-seq-4 bosla-liquid-glass-portal rounded-3xl p-6 sm:p-8 space-y-6"
          >
            {error && <AlertBanner tone="danger">{error}</AlertBanner>}

              <>
                <div className="grid gap-3.5 sm:grid-cols-3 text-sm">
                  <div className="rounded-2xl border border-bosla-line bg-bosla-deep/85 p-4">
                    <Fingerprint className="h-5 w-5 text-bosla-tealText mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-bosla-ink">
                      {isEn ? 'Biometrics or Screen Lock' : 'البصمة أو قفل الشاشة'}
                    </p>
                    <p className="text-bosla-muted mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'Works seamlessly with your phone fingerprint, Face ID, or device PIN.'
                        : 'يعمل عبر بصمة الهاتف أو الوجه أو رمز قفل جهازك.'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-bosla-line bg-bosla-deep/85 p-4">
                    <ShieldCheck className="h-5 w-5 text-bosla-success mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-bosla-ink">
                      {isEn ? 'Hardware-Encrypted Security' : 'حماية بالتشفير'}
                    </p>
                    <p className="text-bosla-muted mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'Your private cryptographic keys never leave your device.'
                        : 'بيانات القفل تبقى محفوظة على جهازك فقط.'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-bosla-line bg-bosla-deep/85 p-4">
                    <KeyRound className="h-5 w-5 text-[#C084FC] mb-2" strokeWidth={1.6} />
                    <p className="font-bold text-bosla-ink">
                      {isEn ? 'Emergency Codes' : 'أكواد طوارئ'}
                    </p>
                    <p className="text-bosla-muted mt-1 text-xs sm:text-sm">
                      {isEn
                        ? 'You can use this device to sign in again.'
                        : 'يمكنك استخدام هذا الجهاز لتسجيل الدخول لاحقًا.'}
                    </p>
                  </div>
                </div>

                <Field
                  id="pk-name"
                  label={
                    isEn ? 'Device Name (to recognize it in settings)' : 'اسم الجهاز لتمييزه في الإعدادات'
                  }
                >
                  <TextInput
                    id="pk-name"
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
