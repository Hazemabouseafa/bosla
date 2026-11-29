'use client';

import React, { useState } from 'react';
import { Building2, CheckCircle2, Handshake, Send } from 'lucide-react';
import { PARTNER_INTEREST_TYPES, partnerApplicationSchema } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';

const PARTNER_INTEREST_OPTIONS: Array<{
  value: (typeof PARTNER_INTEREST_TYPES)[number];
  ar: string;
  en: string;
}> = [
  {
    value: 'CORPORATE_TRAINING',
    ar: 'تأهيل وتدريب فرق الشركة والمزارع',
    en: 'Corporate Team & Farm Staff Training',
  },
  {
    value: 'CURRICULUM_SPONSORSHIP',
    ar: 'رعاية كورس أو برنامج تخصصي',
    en: 'Course or Track Sponsorship',
  },
  {
    value: 'FIELD_INTERNSHIP',
    ar: 'استضافة وتدريب ميداني للخريجين',
    en: 'Field Internships for Graduates',
  },
  {
    value: 'EVENT_PARTNERSHIP',
    ar: 'شراكة فعاليات وملتقيات علمية',
    en: 'Scientific Workshops & Event Partnerships',
  },
  {
    value: 'RESEARCH_COOP',
    ar: 'تعاون تقني وبحثي مشترك',
    en: 'Applied R&D Collaboration',
  },
];

export function BoslaPartnerApplySection({
  titleAr,
  subtitleAr,
}: {
  titleAr?: string;
  subtitleAr?: string;
}) {
  const { pushToast } = useAuth();
  const { isEn, t, formatApiError } = useI18n();
  const resolvedTitle = titleAr?.trim() || t('partnerApply.title');
  const resolvedSubtitle =
    subtitleAr?.trim() ||
    (isEn
      ? 'We partner with veterinary pharmaceuticals, feed mills, livestock farms, and agribusiness leaders on structured training and field internships.'
      : 'نرحب بشراكات شركات الأدوية البيطرية ومصانع الأعلاف ومزارع الإنتاج الحيواني والداجني لبناء برامج تأهيل متخصصة، رعاية مسارات تطبيقية، أو تنسيق فرص تدريب ميداني للخريجين.');

  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [partnershipInterest, setPartnershipInterest] =
    useState<(typeof PARTNER_INTEREST_TYPES)[number]>('CORPORATE_TRAINING');
  const [notes, setNotes] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsed = partnerApplicationSchema.safeParse({
      fullName,
      organizationName,
      phoneNumber: phoneNumber.trim() || undefined,
      email: email.trim() || undefined,
      partnershipInterest,
      notes: notes.trim() || undefined,
      website: websiteHoneypot,
    });

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setErrorMsg(
        isEn
          ? 'Please double-check the required partnership fields.'
          : firstIssue?.message || 'يرجى التحقق من البيانات المدخلة',
      );
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; messageAr?: string }>(
        '/catalog/partner-applications',
        {
          method: 'POST',
          skipCsrf: true,
          body: JSON.stringify({
            fullName: fullName.trim(),
            organizationName: organizationName.trim(),
            phoneNumber: phoneNumber.trim() || undefined,
            countryCode: '+20',
            email: email.trim() || undefined,
            partnershipInterest,
            notes: notes.trim() || undefined,
            website: websiteHoneypot,
          }),
        },
      );
      if (!res?.ok) {
        throw new Error(isEn ? 'Unable to submit request' : 'تعذر تسجيل الطلب على الخادم');
      }
      const msg = isEn
        ? 'Your partnership request has been received. Our team will review it shortly.'
        : res.messageAr || 'تم استلام طلب الشراكة بنجاح وسيتم مراجعته من إدارة أكاديمية بوصلة';
      setSuccessMsg(msg);
      setFullName('');
      setOrganizationName('');
      setPhoneNumber('');
      setEmail('');
      setNotes('');
      setWebsiteHoneypot('');
      pushToast(msg, 'success');
    } catch (err: any) {
      setErrorMsg(formatApiError(err?.code, err?.message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id="partner-apply"
      style={{
        backgroundColor: 'var(--bosla-navy-deep)',
        backgroundImage: 'var(--bosla-band-partners)',
      }}
      className="relative py-14 sm:py-20 text-[var(--bosla-color-ink)]"
      aria-labelledby="partner-apply-heading"
    >
      <div className="mx-auto grid max-w-[1320px] px-4 sm:px-8 gap-10 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[var(--bosla-color-purple-ink)]">
              <Handshake className="h-4 w-4 text-[var(--bosla-color-purple-ink)]" strokeWidth={1.8} aria-hidden="true" />
              <span>{isEn ? 'Institutional Collaboration' : 'التعاون المؤسسي والرعاية'}</span>
            </div>
            <h2
              id="partner-apply-heading"
              className="text-[clamp(1.8rem,3.1vw,2.6rem)] font-black leading-[1.28] text-[var(--bosla-color-white)] bosla-display-font"
            >
              {resolvedTitle}
            </h2>
            <p className="text-sm sm:text-base leading-[1.8] font-medium text-[var(--bosla-color-ink-muted)]">
              {resolvedSubtitle}
            </p>
          </div>

          <ul className="space-y-3 border-t border-[var(--bosla-home-divider)] pt-5 text-sm font-bold text-[var(--bosla-color-ink)]">
            <li className="flex items-start gap-2.5">
              <span className="mt-2 h-2 w-2 rounded-full bg-[var(--bosla-color-purple-royal)] shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Custom technical & commercial training tracks for veterinarians, farm engineers, and sales teams'
                  : 'برامج تأهيل فني وتجاري مخصصة لفرق البيطريين ومهندسي الإنتاج والمبيعات'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-2 h-2 w-2 rounded-full bg-[var(--bosla-color-purple-royal)] shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Applied curriculum sponsorship and industry-focused field workshops'
                  : 'رعاية محتوى تطبيقي أو ورش عمل أوفلاين متخصصة في القطاع'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-2 h-2 w-2 rounded-full bg-[var(--bosla-color-purple-royal)] shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Connecting qualified graduates with practical internships inside partner facilities'
                  : 'ربط الكوادر المؤهلة بفرص التدريب العملي داخل منشآت الشركاء'}
              </span>
            </li>
          </ul>
        </div>

        <div className="lg:col-span-7">
          <form
            onSubmit={handleSubmit}
            className="rounded-3xl border border-[var(--bosla-home-border-strong)] bg-[var(--bosla-color-surface)] p-6 sm:p-8 space-y-5 shadow-[0_24px_48px_-24px_rgba(4,8,28,0.75)]"
            noValidate={false}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--bosla-home-divider)] pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-[var(--bosla-color-white)] bosla-display-font">
                  {t('partnerApply.title')}
                </h3>
                <p className="text-xs sm:text-sm font-medium text-[var(--bosla-color-ink-muted)] mt-0.5">
                  {isEn
                    ? 'Enter your contact and organization details and desired collaboration area'
                    : 'أدخل بيانات المسؤول والمؤسسة ومجال التعاون المطلوب'}
                </p>
              </div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[image:var(--bosla-gradient-purple)] text-[var(--bosla-color-white)] shrink-0">
                <Building2 className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-[rgba(190,18,60,0.35)] bg-[var(--bosla-color-danger-tint)] px-4 py-3 text-sm font-bold text-[var(--bosla-color-danger-ink)]"
              >
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-[rgba(15,92,78,0.35)] bg-[var(--bosla-color-success-tint)] px-4 py-3 text-sm font-bold text-[var(--bosla-color-success-bg)]"
              >
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="visually-hidden" aria-hidden="true">
              <label htmlFor="partner-website-trap">Website</label>
              <input
                id="partner-website-trap"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHoneypot}
                onChange={(e) => setWebsiteHoneypot(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="partner-full-name" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                  {isEn ? 'Full Name *' : 'الاسم الكامل *'}
                </label>
                <input
                  id="partner-full-name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isEn ? 'Your full name' : 'الاسم الثلاثي'}
                  className="w-full min-h-[46px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3.5 text-sm text-[var(--bosla-color-ink)] placeholder:text-[var(--bosla-color-ink-muted)]/65 focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="partner-org-name" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                  {isEn ? 'Organization / Company Name *' : 'اسم الشركة أو المؤسسة *'}
                </label>
                <input
                  id="partner-org-name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="organization"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder={isEn ? 'Company, farm, or lab name' : 'اسم الشركة، المزرعة، أو المعمل'}
                  className="w-full min-h-[46px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3.5 text-sm text-[var(--bosla-color-ink)] placeholder:text-[var(--bosla-color-ink-muted)]/65 focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="partner-phone" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                  {isEn ? 'Phone Number (or Email)' : 'رقم الهاتف (أو أدخل البريد)'}
                </label>
                <input
                  id="partner-phone"
                  type="tel"
                  dir="ltr"
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="01001234567"
                  className="w-full min-h-[46px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3.5 text-end text-sm text-[var(--bosla-color-ink)] placeholder:text-[var(--bosla-color-ink-muted)]/65 focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="partner-email" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                  {isEn ? 'Official Email' : 'البريد الإلكتروني الرسمي'}
                </label>
                <input
                  id="partner-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="partnerships@company.com"
                  className="w-full min-h-[46px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3.5 text-end text-sm text-[var(--bosla-color-ink)] placeholder:text-[var(--bosla-color-ink-muted)]/65 focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="partner-interest" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                {isEn ? 'Partnership Area *' : 'مجال الشراكة المطلوب *'}
              </label>
              <select
                id="partner-interest"
                value={partnershipInterest}
                onChange={(e) =>
                  setPartnershipInterest(e.target.value as (typeof PARTNER_INTEREST_TYPES)[number])
                }
                className="w-full min-h-[46px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] px-3.5 text-sm font-semibold text-[var(--bosla-color-ink)] focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
              >
                {PARTNER_INTEREST_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isEn ? opt.en : opt.ar}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="partner-notes" className="block text-sm font-extrabold text-[var(--bosla-color-ink)]">
                {isEn ? 'Additional Details (Optional)' : 'نبذة أو تفاصيل إضافية (اختياري)'}
              </label>
              <textarea
                id="partner-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  isEn
                    ? 'Target team size, sector, or initial collaboration proposal'
                    : 'حجم الفريق المستهدف، القطاع، أو المقترح المبدئي للتعاون'
                }
                className="w-full min-h-[96px] rounded-xl border border-[var(--bosla-home-border)] bg-[var(--bosla-navy-deep)] p-3.5 text-sm text-[var(--bosla-color-ink)] placeholder:text-[var(--bosla-color-ink-muted)]/65 focus:border-[var(--bosla-color-purple-ink)] focus:bg-[var(--bosla-navy-primary)] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[var(--bosla-color-purple-royal)] px-7 text-sm font-extrabold text-[var(--bosla-color-white)] transition-colors hover:bg-[var(--bosla-color-purple-support)] disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <Send className="h-4 w-4 rtl:-scale-x-100" strokeWidth={1.8} aria-hidden="true" />
              <span>{busy ? t('common.saving') : t('partnerApply.submitBtn')}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
