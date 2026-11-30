'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { normalizePhoneToE164 } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AuthSplitLayout, AuthSplitSkeleton } from '@/components/auth/AuthSplitLayout';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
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
  const { refreshSession, pushToast } = useAuth();
  const { t, formatApiError } = useI18n();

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

  const validateFields = (): FieldErrors => {
    const errs: FieldErrors = {};
    if (fullName.trim().length < 2) {
      errs.fullName = t('auth.errNameMin');
    }
    if (!normalizePhoneToE164(phoneNumber.trim(), '+20')) {
      errs.phoneNumber = t('auth.errPhoneInvalid');
    }
    if (
      password.length < 8 ||
      !/[A-Za-z\u0600-\u06FF]/.test(password) ||
      !/\d/.test(password)
    ) {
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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const errs = validateFields();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/auth/register/phone', {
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
      await refreshSession();
      pushToast(t('auth.registerSuccessToast'), 'success');
      window.location.assign('/security/passkey-setup');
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

  return (
    <AuthSplitLayout
      title={t('auth.registerTitle')}
      titleKey="auth.registerTitle"
      formTestId="register-form-panel"
      visualTestId="register-visual-panel"
    >
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      <form onSubmit={handleRegister} noValidate className="space-y-4">
        <Field
          id="reg-name"
          label={t('auth.fullNameLabel')}
          error={fieldErrors.fullName}
          required
        >
          <input
            id="reg-name"
            name="fullName"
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
            className={inputClassName}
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

        <div className="space-y-2.5 pt-1 text-xs sm:text-sm text-[#EDEDFD]">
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

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
          {busy ? t('auth.registerBusy') : t('auth.registerSubmit')}
        </Button>
      </form>

      {hasGoogleAuth && (
        <>
          <div className="flex items-center gap-3 text-xs text-[#C2C9EC]">
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
            <span>{t('auth.orDivider')}</span>
            <span className="h-px flex-1 bg-[#EDEDFD]/14" />
          </div>

          <GoogleSignInButton
            mode="signup"
            clientIdOverride={providers.googleClientId}
            codeFlowEnabled={providers.googleOAuthCodeFlowEnabled}
            onSuccess={() => window.location.assign('/student')}
          />
        </>
      )}

      <p className="pt-1 text-center text-sm text-[#C2C9EC]">
        {t('auth.hasAccountPrompt')}{' '}
        <Link
          href="/login"
          className="font-semibold text-white underline decoration-[#5E22DC] underline-offset-4 hover:text-[#D8CEFF] transition-colors duration-150"
        >
          {t('auth.signInLink')}
        </Link>
      </p>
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
