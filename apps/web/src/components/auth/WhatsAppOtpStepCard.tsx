'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  MessageCircle,
  PencilLine,
  RotateCcw,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner, Badge, Button } from '@/components/ui/primitives';

export interface WhatsAppOtpChallengeView {
  challengeId?: string;
  challengeToken: string;
  maskedPhone: string;
  purpose?: string;
  codeLength: number;
  expiresAt: string;
  expiresInSeconds?: number;
  nextResendAt: string;
  resendCooldownSeconds?: number;
  maxVerifyAttempts?: number;
  maxResendAttempts?: number;
  resendsRemaining?: number;
  providerRequestId?: string | null;
}

function normalizeDigitsOnly(raw: string, maxLen: number): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const extArabicIndic = '۰۱۲۳۴۵۶۷۸۹';
  let out = '';
  for (const ch of raw) {
    const idx1 = arabicIndic.indexOf(ch);
    if (idx1 !== -1) {
      out += String(idx1);
      continue;
    }
    const idx2 = extArabicIndic.indexOf(ch);
    if (idx2 !== -1) {
      out += String(idx2);
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      out += ch;
    }
  }
  return out.slice(0, maxLen);
}

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function WhatsAppOtpStepCard({
  challenge,
  title,
  subtitle,
  purposeLabel,
  submitLabel,
  resendLabel,
  changePhoneLabel,
  onVerify,
  onResend,
  onChangePhone,
  error,
  successMessage,
  attemptsRemaining,
  cooldownUntilMs,
  verifying = false,
  resending = false,
  disabled = false,
  autoSubmit = true,
  surface = 'dash',
  extraFooter,
}: {
  challenge: WhatsAppOtpChallengeView;
  title?: string;
  subtitle?: string;
  purposeLabel?: string;
  submitLabel?: string;
  resendLabel?: string;
  changePhoneLabel?: string;
  onVerify: (code: string) => Promise<void> | void;
  onResend: () => Promise<void> | void;
  onChangePhone?: () => void;
  error?: string | null;
  successMessage?: string | null;
  attemptsRemaining?: number | null;
  cooldownUntilMs?: number | null;
  verifying?: boolean;
  resending?: boolean;
  disabled?: boolean;
  autoSubmit?: boolean;
  surface?: 'dash' | 'auth';
  extraFooter?: React.ReactNode;
}) {
  const { isEn } = useI18n();
  const inputId = useId();
  const hintId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastAutoSubmittedRef = useRef<string>('');

  const codeLength = Math.max(4, Math.min(8, Number(challenge.codeLength) || 6));
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setCode('');
    lastAutoSubmittedRef.current = '';
    setNowMs(Date.now());
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [challenge.challengeToken]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const expiresAtMs = useMemo(() => {
    const t = Date.parse(challenge.expiresAt);
    return Number.isNaN(t) ? nowMs + 300_000 : t;
  }, [challenge.expiresAt, nowMs]);

  const effectiveResendAtMs = useMemo(() => {
    const base = Date.parse(challenge.nextResendAt);
    const parsed = Number.isNaN(base) ? 0 : base;
    return Math.max(parsed, cooldownUntilMs || 0);
  }, [challenge.nextResendAt, cooldownUntilMs]);

  const expiresInLeft = Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
  const resendCooldownLeft = Math.max(0, Math.ceil((effectiveResendAtMs - nowMs) / 1000));
  const isExpired = expiresInLeft <= 0;

  const handleCodeChange = (raw: string) => {
    const next = normalizeDigitsOnly(raw, codeLength);
    setCode(next);
    if (next.length < codeLength) {
      lastAutoSubmittedRef.current = '';
      return;
    }
    if (
      autoSubmit &&
      next.length === codeLength &&
      !verifying &&
      !disabled &&
      !isExpired &&
      lastAutoSubmittedRef.current !== next
    ) {
      lastAutoSubmittedRef.current = next;
      window.requestAnimationFrame(() => {
        formRef.current?.requestSubmit();
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying || disabled || code.length !== codeLength || isExpired) return;
    lastAutoSubmittedRef.current = code;
    await onVerify(code);
  };

  const slots = useMemo(() => {
    return Array.from({ length: codeLength }, (_, idx) => {
      const char = code[idx] || '';
      const isActive =
        focused && !disabled && !isExpired && idx === Math.min(code.length, codeLength - 1);
      return { idx, char, isActive };
    });
  }, [code, codeLength, focused, disabled, isExpired]);

  const resolvedTitle = title ?? (isEn ? 'Verify your phone number' : 'تحقق من رقم هاتفك');
  const resolvedSubtitle =
    subtitle ??
    (isEn
      ? 'We sent a verification code to your WhatsApp number. Enter the code below to continue.'
      : 'أرسلنا رمز التحقق إلى رقم هاتفك عبر واتساب. أدخل الرمز لاستكمال العملية.');

  const isAuth = surface === 'auth';
  const cardSurfaceCls = isAuth
    ? 'border-[#8CA2FF]/22 bg-[#0B1440] text-[#EEF0FF]'
    : 'border-bosla-line bg-bosla-surface text-bosla-ink';
  const subSurfaceCls = isAuth
    ? 'border-[#8CA2FF]/20 bg-[#080F3A]'
    : 'border-bosla-line bg-bosla-abyss/50';
  const mutedTextCls = isAuth ? 'text-[#A9B1E0]' : 'text-bosla-muted';
  const strongTextCls = isAuth ? 'text-white' : 'text-bosla-ink';
  const accentTextCls = isAuth ? 'text-[#21B8D6]' : 'text-bosla-tealText';

  return (
    <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${cardSurfaceCls}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              isAuth
                ? 'border-[#21B8D6]/35 bg-[#21B8D6]/10 text-[#21B8D6]'
                : 'border-bosla-borderActive/40 bg-bosla-primary/10 text-bosla-tealText'
            }`}
          >
            <MessageCircle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`text-base sm:text-lg font-bold ${strongTextCls}`}>{resolvedTitle}</h3>
              {purposeLabel && <Badge tone="info">{purposeLabel}</Badge>}
            </div>
            <p className={`text-xs sm:text-sm leading-relaxed ${mutedTextCls}`}>
              {resolvedSubtitle}
            </p>
          </div>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${subSurfaceCls} ${strongTextCls}`}
        >
          <Clock className={`h-3.5 w-3.5 shrink-0 ${accentTextCls}`} />
          <span>{isEn ? 'Expires in' : 'ينتهي خلال'}</span>
          <bdi
            dir="ltr"
            className={`font-mono tabular-nums font-bold ${
              isExpired ? 'text-rose-400' : accentTextCls
            }`}
          >
            {formatMmSs(expiresInLeft)}
          </bdi>
        </div>
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${subSurfaceCls}`}
      >
        <span className={mutedTextCls}>
          {isEn ? 'WhatsApp destination:' : 'رقم الواتساب المستلم:'}
        </span>
        <bdi dir="ltr" className={`font-mono tabular-nums font-bold ${strongTextCls}`}>
          {challenge.maskedPhone}
        </bdi>
      </div>

      {successMessage && (
        <AlertBanner tone="success">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        </AlertBanner>
      )}

      {error && (
        <AlertBanner tone="danger">
          <div className="space-y-1">
            <p>{error}</p>
            {typeof attemptsRemaining === 'number' && attemptsRemaining >= 0 && (
              <p className="text-xs opacity-90">
                {isEn
                  ? `Attempts remaining: ${attemptsRemaining}`
                  : `المحاولات المتبقية: ${attemptsRemaining}`}
              </p>
            )}
          </div>
        </AlertBanner>
      )}

      {isExpired && !successMessage && (
        <AlertBanner tone="warning">
          {isEn
            ? 'This verification code has expired. Request a new code below.'
            : 'انتهت صلاحية رمز التحقق الحالي. اضغط على إعادة إرسال الرمز للحصول على رمز جديد.'}
        </AlertBanner>
      )}

      <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={inputId} className={`block text-sm font-semibold ${strongTextCls}`}>
              {isEn ? 'WhatsApp Verification Code' : 'رمز التحقق عبر واتساب'}
            </label>
            <span id={hintId} className={`text-xs ${mutedTextCls}`}>
              {isEn
                ? `Enter the ${codeLength}-digit code`
                : `أدخل الرمز المكون من ${codeLength} أرقام`}
            </span>
          </div>

          <div
            className="relative"
            onClick={() => {
              inputRef.current?.focus();
            }}
          >
            <input
              ref={inputRef}
              id={inputId}
              name="whatsappOtpCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern={`[0-9]{${codeLength}}`}
              maxLength={codeLength}
              required
              disabled={disabled || verifying}
              dir="ltr"
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              aria-describedby={hintId}
              aria-invalid={Boolean(error)}
              className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0 text-base"
            />

            <div
              dir="ltr"
              aria-hidden="true"
              className="grid gap-2 sm:gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${codeLength}, minmax(0, 1fr))`,
              }}
            >
              {slots.map((slot) => (
                <div
                  key={slot.idx}
                  className={`flex h-12 sm:h-14 items-center justify-center rounded-xl border text-lg sm:text-xl font-bold font-mono tabular-nums transition-colors ${
                    error
                      ? isAuth
                        ? 'border-rose-400/75 bg-rose-500/10 text-white'
                        : 'border-bosla-danger/70 bg-bosla-danger/5 text-bosla-ink'
                      : slot.isActive
                        ? isAuth
                          ? 'border-[#21B8D6] bg-[#080F3A] text-white ring-2 ring-[#21B8D6]/30'
                          : 'border-bosla-borderActive bg-bosla-surface text-bosla-ink ring-2 ring-bosla-borderActive/25'
                        : slot.char
                          ? isAuth
                            ? 'border-[#21B8D6]/60 bg-[#080F3A] text-white'
                            : 'border-bosla-primary/60 bg-bosla-abyss/60 text-bosla-ink'
                          : isAuth
                            ? 'border-[#8CA2FF]/25 bg-[#080F3A]/85 text-[#A9B1E0]'
                            : 'border-bosla-line bg-bosla-abyss/40 text-bosla-muted'
                  }`}
                >
                  {slot.char ? (
                    <span>{slot.char}</span>
                  ) : slot.isActive ? (
                    <span
                      className={`h-5 w-0.5 rounded-full ${
                        isAuth ? 'bg-[#21B8D6]' : 'bg-bosla-primary'
                      }`}
                    />
                  ) : (
                    <span className="text-xs opacity-40">&bull;</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="submit"
            variant="primary"
            disabled={disabled || verifying || isExpired || code.length !== codeLength}
            className="flex-1 min-w-[160px]"
          >
            {verifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isEn ? 'Verifying...' : 'جارٍ التحقق...'}</span>
              </>
            ) : (
              <span>{submitLabel ?? (isEn ? 'Confirm code' : 'تأكيد الرمز')}</span>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            disabled={
              disabled ||
              resending ||
              verifying ||
              resendCooldownLeft > 0 ||
              challenge.resendsRemaining === 0
            }
            onClick={() => void onResend()}
          >
            {resending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isEn ? 'Sending...' : 'جارٍ الإرسال...'}</span>
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4" />
                <span>
                  {resendCooldownLeft > 0
                    ? isEn
                      ? `Resend (${resendCooldownLeft}s)`
                      : `إعادة الإرسال (${resendCooldownLeft} ث)`
                    : resendLabel ?? (isEn ? 'Resend code' : 'إعادة إرسال الرمز')}
                </span>
              </>
            )}
          </Button>
        </div>

        {(onChangePhone || extraFooter) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${
              isAuth ? 'border-[#8CA2FF]/20' : 'border-bosla-line/60'
            }`}
          >
            {onChangePhone ? (
              <button
                type="button"
                onClick={onChangePhone}
                disabled={verifying || resending}
                className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  isAuth
                    ? 'text-[#C2C9EC] hover:text-white'
                    : 'text-bosla-muted hover:text-bosla-ink'
                }`}
              >
                <PencilLine className="h-3.5 w-3.5" />
                <span>
                  {changePhoneLabel ?? (isEn ? 'Change phone number' : 'تعديل رقم الهاتف')}
                </span>
              </button>
            ) : (
              <span />
            )}
            {extraFooter}
          </div>
        )}
      </form>
    </div>
  );
}
