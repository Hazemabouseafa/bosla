'use client';

import React, { useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileUp, Lock, Send } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Button,
  Card,
  inputClassName,
  textareaClassName,
} from '@/components/ui/primitives';

interface FieldValidationErrors {
  applicantName?: string;
  applicantEmail?: string;
  phone?: string;
  cvFile?: string;
  portfolioUrl?: string;
  privacyConsentAccepted?: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `app_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function CareerApplicationForm({
  jobSlug,
  jobTitle,
  locale,
}: {
  jobSlug: string;
  jobTitle: string;
  locale: 'ar' | 'en';
}) {
  const { t } = useI18n();
  const isEn = locale === 'en';
  const headingId = useId();
  const announcerRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const cvRef = useRef<HTMLInputElement>(null);
  const portfolioRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);

  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [coverMessage, setCoverMessage] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [successData, setSuccessData] = useState<{
    referenceCode: string;
    mailWarning?: string | null;
  } | null>(null);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const errors: FieldValidationErrors = useMemo(() => {
    const e: FieldValidationErrors = {};
    if (applicantName.trim().length < 2) {
      e.applicantName = isEn
        ? 'Enter your full name (at least 2 characters).'
        : 'يرجى إدخال الاسم الكامل (حرفان على الأقل).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(applicantEmail.trim())) {
      e.applicantEmail = isEn
        ? 'Enter a valid email address (e.g. name@example.com).'
        : 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com).';
    }
    if (!/^[+0-9()\s-]{7,25}$/.test(phone.trim())) {
      e.phone = isEn
        ? 'Enter a valid phone number (7–25 digits).'
        : 'يرجى إدخال رقم هاتف صحيح للتواصل.';
    }
    if (portfolioUrl.trim() && !/^https?:\/\//i.test(portfolioUrl.trim())) {
      e.portfolioUrl = isEn
        ? 'URL must start with https:// or http://'
        : 'يجب أن يبدأ الرابط بـ https:// أو http://';
    }
    if (!cvFile) {
      e.cvFile = isEn
        ? 'Please attach your CV in PDF or DOCX format.'
        : 'يرجى إرفاق السيرة الذاتية بصيغة PDF أو DOCX.';
    } else {
      const lower = cvFile.name.toLowerCase();
      if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
        e.cvFile = isEn
          ? 'Only PDF and DOCX files are accepted.'
          : 'يُسمح فقط بملفات PDF وDOCX.';
      } else if (cvFile.size > 10 * 1024 * 1024) {
        e.cvFile = isEn
          ? 'Selected file exceeds the maximum allowed size.'
          : 'حجم الملف المختار يتجاوز الحد الأقصى المسموح.';
      }
    }
    if (!consentChecked) {
      e.privacyConsentAccepted = isEn
        ? 'Please confirm your consent before submitting.'
        : 'يلزم الموافقة على معالجة البيانات قبل إرسال الطلب.';
    }
    return e;
  }, [applicantEmail, applicantName, consentChecked, cvFile, isEn, phone, portfolioUrl]);

  const showError = (field: keyof FieldValidationErrors) =>
    Boolean((touched[field] || submittedAttempt) && errors[field]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmittedAttempt(true);
    setServerError(null);

    const order: Array<[keyof FieldValidationErrors, React.RefObject<HTMLInputElement | null>]> = [
      ['applicantName', nameRef],
      ['applicantEmail', emailRef],
      ['phone', phoneRef],
      ['cvFile', cvRef],
      ['portfolioUrl', portfolioRef],
      ['privacyConsentAccepted', consentRef],
    ];
    for (const [key, ref] of order) {
      if (errors[key]) {
        setAnnouncement(errors[key]!);
        ref.current?.focus();
        return;
      }
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set('applicantName', applicantName.trim());
      fd.set('applicantEmail', applicantEmail.trim());
      fd.set('phone', phone.trim());
      if (portfolioUrl.trim()) fd.set('portfolioUrl', portfolioUrl.trim());
      if (coverMessage.trim()) fd.set('coverMessage', coverMessage.trim());
      fd.set('privacyConsentAccepted', 'true');
      fd.set('submissionLocale', locale);
      fd.set('idempotencyKey', idempotencyKeyRef.current);
      if (cvFile) fd.set('cvFile', cvFile);

      const res = await fetch(
        `${API_BASE_URL}/catalog/careers/${encodeURIComponent(jobSlug)}/apply`,
        {
          method: 'POST',
          headers: {
            'X-Idempotency-Key': idempotencyKeyRef.current,
          },
          body: fd,
        },
      );
      const raw = await res.json().catch(() => null);
      const payload = raw?.data ?? raw;

      if (!res.ok) {
        const msg =
          payload?.message ||
          raw?.message ||
          (isEn
            ? 'Unable to submit your application right now.'
            : 'تعذر إرسال طلب التوظيف حاليًا.');
        setServerError(msg);
        setAnnouncement(msg);
        return;
      }

      setSuccessData({
        referenceCode: payload.referenceCode,
        mailWarning: payload?.mail?.warning || null,
      });
      setAnnouncement(
        isEn
          ? `Application submitted. Reference code: ${payload.referenceCode}`
          : `تم استلام طلب التوظيف بنجاح. الرقم المرجعي: ${payload.referenceCode}`,
      );
    } catch {
      const msg = isEn
        ? 'Network connection issue while uploading your CV. Please retry safely.'
        : 'حدث تعذر مؤقت أثناء إرسال الطلب، يمكنك إعادة المحاولة بأمان.';
      setServerError(msg);
      setAnnouncement(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (successData) {
    return (
      <Card
        id="apply-form"
        data-testid="career-apply-success"
        className="p-6 sm:p-8 border-bosla-success/45 space-y-4"
      >
        <div role="status" aria-live="polite" className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-bosla-success/15 text-bosla-success">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <h2
                data-bosla-i18n-key="careers.successTitle"
                className="text-xl font-extrabold text-bosla-ink"
              >
                {t('careers.successTitle')}
              </h2>
              <p className="text-xs text-bosla-muted">{jobTitle}</p>
            </div>
          </div>

          <div className="rounded-xl border border-bosla-line bg-bosla-deep/45 p-4 flex flex-wrap items-center justify-between gap-3">
            <span
              data-bosla-i18n-key="careers.successRefLabel"
              className="text-sm font-semibold text-bosla-muted"
            >
              {t('careers.successRefLabel')}
            </span>
            <strong
              dir="ltr"
              data-testid="career-reference-code"
              className="rounded-lg bg-bosla-surface px-3 py-1.5 font-mono text-base font-extrabold text-bosla-ink border border-bosla-line"
            >
              {successData.referenceCode}
            </strong>
          </div>

          <p className="text-xs text-bosla-muted">
            {isEn
              ? 'Save this reference code for your records. Your CV is stored privately and securely for recruitment evaluation only.'
              : 'احتفظ بهذا الرقم المرجعي للمتابعة. تم حفظ سيرتك الذاتية في مخزن خاص وآمن لمراجعتها من فريق التوظيف فقط.'}
          </p>

          {successData.mailWarning && (
            <AlertBanner tone="warning">{successData.mailWarning}</AlertBanner>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card id="apply-form" className="p-6 sm:p-8 space-y-5 border-[#22307A]">
      <div className="space-y-1.5">
        <h2
          id={headingId}
          data-bosla-i18n-key="careers.applyFormHeading"
          className="text-xl font-extrabold text-bosla-ink"
        >
          {t('careers.applyFormHeading')}
        </h2>
        <p
          data-bosla-i18n-key="careers.applyFormSubtitle"
          className="text-xs sm:text-sm text-bosla-muted"
        >
          {t('careers.applyFormSubtitle')}
        </p>
      </div>

      {/* Single polite live region for dynamic screen-reader feedback */}
      <div ref={announcerRef} role="status" aria-live="polite" className="visually-hidden">
        {announcement}
      </div>

      {serverError && (
        <AlertBanner tone="danger" title={isEn ? 'Submission Notice' : 'تنبيه الإرسال'}>
          <span data-testid="career-apply-error">{serverError}</span>
        </AlertBanner>
      )}

      <form
        method="POST"
        onSubmit={handleSubmit}
        aria-labelledby={headingId}
        noValidate
        className="bosla-career-form space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="apply-name" className="text-sm font-semibold text-bosla-ink">
              {isEn ? 'Full Name' : 'الاسم الكامل'}{' '}
              <span className="text-bosla-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={nameRef}
              id="apply-name"
              name="applicantName"
              type="text"
              autoComplete="name"
              required
              minLength={2}
              data-testid="career-apply-name"
              aria-invalid={showError('applicantName') ? 'true' : 'false'}
              aria-describedby={showError('applicantName') ? 'apply-name-error' : undefined}
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              onBlur={() => setTouched((p) => ({ ...p, applicantName: true }))}
              className={inputClassName}
            />
            {showError('applicantName') && (
              <p id="apply-name-error" className="text-xs font-semibold text-bosla-danger">
                {errors.applicantName}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="apply-email" className="text-sm font-semibold text-bosla-ink">
              {isEn ? 'Email Address' : 'البريد الإلكتروني'}{' '}
              <span className="text-bosla-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={emailRef}
              id="apply-email"
              name="applicantEmail"
              type="email"
              dir="ltr"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              data-testid="career-apply-email"
              aria-invalid={showError('applicantEmail') ? 'true' : 'false'}
              aria-describedby={showError('applicantEmail') ? 'apply-email-error' : undefined}
              value={applicantEmail}
              onChange={(e) => setApplicantEmail(e.target.value)}
              onBlur={() => setTouched((p) => ({ ...p, applicantEmail: true }))}
              className={inputClassName}
              placeholder="name@example.com"
            />
            {showError('applicantEmail') && (
              <p id="apply-email-error" className="text-xs font-semibold text-bosla-danger">
                {errors.applicantEmail}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="apply-phone" className="text-sm font-semibold text-bosla-ink">
              {isEn ? 'Phone Number' : 'رقم الهاتف'}{' '}
              <span className="text-bosla-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={phoneRef}
              id="apply-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              dir="ltr"
              autoComplete="tel"
              required
              data-testid="career-apply-phone"
              aria-invalid={showError('phone') ? 'true' : 'false'}
              aria-describedby={showError('phone') ? 'apply-phone-error' : undefined}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setTouched((p) => ({ ...p, phone: true }))}
              className={inputClassName}
              placeholder="+201001234567"
            />
            {showError('phone') && (
              <p id="apply-phone-error" className="text-xs font-semibold text-bosla-danger">
                {errors.phone}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="apply-portfolio" className="text-sm font-semibold text-bosla-ink">
              {isEn ? 'LinkedIn or Portfolio URL (Optional)' : 'رابط LinkedIn أو Portfolio (اختياري)'}
            </label>
            <input
              ref={portfolioRef}
              id="apply-portfolio"
              name="portfolioUrl"
              type="url"
              dir="ltr"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-testid="career-apply-portfolio"
              aria-invalid={showError('portfolioUrl') ? 'true' : 'false'}
              aria-describedby={showError('portfolioUrl') ? 'apply-portfolio-error' : undefined}
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              onBlur={() => setTouched((p) => ({ ...p, portfolioUrl: true }))}
              className={inputClassName}
              placeholder="https://linkedin.com/in/..."
            />
            {showError('portfolioUrl') && (
              <p id="apply-portfolio-error" className="text-xs font-semibold text-bosla-danger">
                {errors.portfolioUrl}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="apply-cv" className="text-sm font-semibold text-bosla-ink">
            {isEn ? 'Upload CV (PDF or DOCX)' : 'إرفاق السيرة الذاتية (PDF أو DOCX)'}{' '}
            <span className="text-bosla-danger" aria-hidden="true">*</span>
          </label>
          <span id="apply-cv-hint" className="text-xs text-bosla-muted flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-bosla-tealText" />
            {isEn
              ? 'Stored privately for hiring review only (PDF / DOCX, max 5 MB; macros & executables rejected).'
              : 'تُحفظ السيرة الذاتية في مسار خاص محمي للمراجعة الوظيفية فقط (PDF أو DOCX بحد أقصى 5 ميجابايت).'}
          </span>
          <input
            ref={cvRef}
            id="apply-cv"
            name="cvFile"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            required
            data-testid="career-apply-cv"
            aria-invalid={showError('cvFile') ? 'true' : 'false'}
            aria-describedby={
              showError('cvFile') ? 'apply-cv-hint apply-cv-error' : 'apply-cv-hint'
            }
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setCvFile(f);
              setTouched((p) => ({ ...p, cvFile: true }));
            }}
            className={`${inputClassName} file:me-3 file:rounded-lg file:border-0 file:bg-bosla-primary file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-bosla-ctaInk cursor-pointer`}
          />
          {cvFile && !errors.cvFile && (
            <p className="text-xs text-bosla-success flex items-center gap-1.5">
              <FileUp className="h-3.5 w-3.5" />
              {cvFile.name} ({Math.max(1, Math.round(cvFile.size / 1024))} KB)
            </p>
          )}
          {showError('cvFile') && (
            <p id="apply-cv-error" className="text-xs font-semibold text-bosla-danger">
              {errors.cvFile}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="apply-message" className="text-sm font-semibold text-bosla-ink">
            {isEn ? 'Brief Cover Note (Optional)' : 'رسالة تعريفية مختصرة (اختياري)'}
          </label>
          <textarea
            id="apply-message"
            name="coverMessage"
            rows={3}
            maxLength={3000}
            data-testid="career-apply-message"
            value={coverMessage}
            onChange={(e) => setCoverMessage(e.target.value)}
            className={textareaClassName}
            placeholder={
              isEn
                ? 'Highlight relevant field or leadership experience...'
                : 'اذكر باختصار أبرز خبراتك أو دوافعك للتقديم...'
            }
          />
        </div>

        <div className="space-y-1.5">
          <label className="flex items-start gap-2.5 text-xs sm:text-sm text-bosla-ink cursor-pointer">
            <input
              ref={consentRef}
              id="apply-consent"
              name="privacyConsentAccepted"
              type="checkbox"
              required
              data-testid="career-apply-consent"
              aria-invalid={showError('privacyConsentAccepted') ? 'true' : 'false'}
              aria-describedby={
                showError('privacyConsentAccepted') ? 'apply-consent-error' : undefined
              }
              checked={consentChecked}
              onChange={(e) => {
                setConsentChecked(e.target.checked);
                setTouched((p) => ({ ...p, privacyConsentAccepted: true }));
              }}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#5E22DC]"
            />
            <span data-bosla-i18n-key="careers.consentText">{t('careers.consentText')}</span>
          </label>
          {showError('privacyConsentAccepted') && (
            <p id="apply-consent-error" className="text-xs font-semibold text-bosla-danger">
              {errors.privacyConsentAccepted}
            </p>
          )}
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            data-testid="career-apply-submit"
            disabled={submitting}
            aria-busy={submitting}
            className="w-full sm:w-auto"
          >
            <Send className="h-4 w-4" />
            {submitting ? (
              isEn ? (
                'Submitting Application...'
              ) : (
                'جاري حفظ وإرسال الطلب...'
              )
            ) : (
              <span data-bosla-i18n-key="careers.submitAppBtn">{t('careers.submitAppBtn')}</span>
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
