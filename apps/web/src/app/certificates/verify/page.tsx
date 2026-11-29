'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, Download, FileCheck2, Search, ShieldAlert } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { AlertBanner, Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';

export default function VerifyCertificatePage() {
  const { locale, isEn, pick, formatDate, formatApiError } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const performLookup = useCallback(
    async (rawCode: string) => {
      const trimmed = rawCode.trim();
      if (!trimmed) return;
      setError(null);
      setResult(null);
      setBusy(true);
      try {
        const data = await apiFetch<any>(
          `/learning/credentials/verify/${encodeURIComponent(trimmed)}`,
        );
        setResult(data);
      } catch (err: any) {
        setError(
          formatApiError(
            err?.code,
            err?.message ||
              (isEn
                ? 'No registered certificate or recommendation letter was found matching this code.'
                : 'لم يتم العثور على شهادة أو خطاب توصية مسجّل بهذا الرمز.'),
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [formatApiError, isEn],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const initialCode = sp.get('code');
    if (initialCode && initialCode.trim()) {
      setCode(initialCode.trim());
      void performLookup(initialCode.trim());
    }
  }, [performLookup]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLookup(code);
  };

  const isRecommendation =
    result?.credentialType === 'RECOMMENDATION' ||
    result?.type === 'RECOMMENDATION_LETTER';
  const isRevoked = Boolean(
    result?.revokedAt || result?.isValid === false || result?.status === 'REVOKED',
  );
  const resolvedCode = String(
    result?.code || result?.verificationCode || result?.certificateCode || '',
  );
  const accBodyName =
    pick(result?.accreditation, 'bodyName').text ||
    pick(result, 'accreditingBodyName').text ||
    null;
  const accBodyCode =
    result?.accreditation?.bodyCode || result?.accreditingBodyCode || null;
  const accAuthRef =
    result?.accreditation?.authorizationRef || result?.authorizationRef || null;
  const kindLabel =
    pick(result, 'credentialLabel').text ||
    pick(result, 'kindLabel').text ||
    (isRecommendation
      ? isEn
        ? 'Instructor-Approved Recommendation Letter'
        : 'خطاب توصية معتمد من المدرب'
      : result?.kind === 'ACCREDITED_PROGRAM'
        ? isEn
          ? 'Accredited Training Program Certificate'
          : 'شهادة برنامج تدريبي معتمد'
        : result?.kind === 'COMPETENCY'
          ? isEn
            ? 'Professional Competency & Applied Training Certificate'
            : 'شهادة التدريب المهني والكفاءة التطبيقية'
          : isEn
            ? 'Certificate of Completion & Attendance'
            : 'شهادة إتمام وحضور');

  const holderName =
    pick(result, 'holderName').text ||
    pick(result, 'recipientName').text ||
    result?.recipientName;
  const programTitle =
    pick(result, 'contentTitle').text ||
    pick(result, 'programTitle').text ||
    pick(result, 'title').text ||
    pick(result?.course?.publishedVersion, 'title').text ||
    pick(result?.learningPath, 'title').text ||
    pick(result?.diploma, 'title').text ||
    (isEn ? 'BOSLA Academy Training Program' : 'برنامج تدريبي بأكاديمية بوصلة');
  const instructorName = pick(result, 'instructorName').text;

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Unified Official Verification Registry' : 'نظام التوثيق الرسمي الموحد'}
        title={isEn ? 'Instant Verification for' : 'التحقق الفوري من'}
        highlight={isEn ? 'Certificates & Letters' : 'الشهادات وخطابات التوصية'}
        subtitle={
          isEn
            ? 'Enter the serial code (e.g. BOSLA-2026-XXXX for certificates or BOSLA-REC-XXXX for recommendation letters) to verify status and accreditation without exposing private data.'
            : 'أدخل الرمز التسلسلي (مثال: BOSLA-2026-XXXX للشهادات أو BOSLA-REC-XXXX لخطابات التوصية) للتأكد من سريان الوثيقة واعتمادها دون كشف أي بيانات خاصة.'
        }
        align="center"
      />

      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
        <Card className="p-6 sm:p-8">
          <form onSubmit={handleVerify} className="space-y-4">
            <Field
              id="cert-code"
              label={isEn ? 'Certificate or Recommendation Serial Code' : 'رمز التحقق للشهادة أو خطاب التوصية'}
              required
            >
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="cert-code"
                  dir="ltr"
                  className={inputClassName}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={isEn ? 'BOSLA-2026-XXXX or BOSLA-REC-XXXX' : 'BOSLA-2026-XXXX أو BOSLA-REC-XXXX'}
                  required
                />
                <Button type="submit" variant="primary" disabled={busy} className="shrink-0">
                  <Search className="h-4 w-4" />
                  {busy
                    ? isEn
                      ? 'Verifying...'
                      : 'جاري التحقق...'
                    : isEn
                      ? 'Verify Now'
                      : 'تحقق الآن'}
                </Button>
              </div>
            </Field>
          </form>

          {error && (
            <div className="mt-5">
              <AlertBanner tone="danger">{error}</AlertBanner>
            </div>
          )}

          {result && (
            <div
              className={`mt-6 rounded-2xl border bg-[#0B1440] p-6 space-y-4 ${
                isRevoked ? 'border-[#FF9CAA]/55' : 'border-[#77E2B5]/45'
              }`}
            >
              {isRevoked ? (
                <div className="flex flex-wrap items-center gap-2 text-[#FF9CAA] font-extrabold">
                  <ShieldAlert className="h-5 w-5 text-[#FF9CAA]" />
                  <span>
                    {isRecommendation
                      ? isEn
                        ? 'Revoked Recommendation Letter — No Longer Valid'
                        : 'خطاب توصية مسحوب / ملغى — لم يعد سارياً'
                      : isEn
                        ? 'Revoked Certificate — No Longer Valid'
                        : 'شهادة مسحوبة / ملغاة — لم تعد سارية'}
                  </span>
                  {result.revokedAt && (
                    <Badge tone="danger">
                      {isEn
                        ? `Revoked on ${formatDate(result.revokedAt)}`
                        : `ملغاة بتاريخ ${formatDate(result.revokedAt)}`}
                    </Badge>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-[#77E2B5] font-extrabold">
                  {isRecommendation ? (
                    <FileCheck2 className="h-5 w-5 text-[#77E2B5]" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 text-[#77E2B5]" />
                  )}
                  <span>
                    {isRecommendation
                      ? isEn
                        ? 'Verified & Valid Recommendation Letter from a BOSLA Instructor'
                        : 'خطاب توصية موثّق وساري من مدرب في أكاديمية بوصلة'
                      : isEn
                        ? 'Verified & Valid Certificate from BOSLA Academy'
                        : 'شهادة معتمدة وسارية من أكاديمية بوصلة'}
                  </span>
                  <Badge tone={result.kind === 'ACCREDITED_PROGRAM' ? 'purple' : 'info'}>
                    {kindLabel}
                  </Badge>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 text-sm pt-1">
                <div>
                  <p className="text-xs text-[#A9B1E0]">
                    {isRecommendation
                      ? isEn
                        ? 'Recommended Trainee'
                        : 'اسم المتدرب الموصى له'
                      : isEn
                        ? 'Certificate Holder'
                        : 'اسم الحاصل على الشهادة'}
                  </p>
                  <p className="font-extrabold text-[#EEF0FF]">
                    {holderName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#A9B1E0]">
                    {isEn ? 'Reference Code' : 'الرمز المرجعي'}
                  </p>
                  <p dir="ltr" className="font-mono font-bold text-[#8CA2FF] text-end sm:text-start">
                    {resolvedCode}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#A9B1E0]">
                    {isEn ? 'Program / Course' : 'البرنامج / الكورس'}
                  </p>
                  <p className="font-bold text-[#EEF0FF]">
                    {programTitle}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#A9B1E0]">
                    {isRecommendation
                      ? isEn
                        ? 'Endorsement Date & Instructor'
                        : 'تاريخ الاعتماد والمدرب'
                      : isEn
                        ? 'Issue Date'
                        : 'تاريخ الإصدار'}
                  </p>
                  <p className="font-semibold tabular-nums text-[#EEF0FF]">
                    {isRecommendation ? (
                      <>
                        {instructorName ? `${instructorName} • ` : ''}
                        {result.issuedAt ? formatDate(result.issuedAt) : ''}
                      </>
                    ) : (
                      formatDate(result.issuedAt)
                    )}
                  </p>
                </div>
              </div>

              {!isRecommendation && !isRevoked && accBodyName && (
                <div className="rounded-xl border border-[#C084FC]/35 bg-[#6B21A8]/15 p-3 text-xs text-[#EEF0FF]">
                  {isEn ? 'Accrediting Body: ' : 'الجهة المانحة للاعتماد: '}
                  <strong>{accBodyName}</strong>
                  {accBodyCode ? ` (${accBodyCode})` : ''}
                  {accAuthRef
                    ? isEn
                      ? ` • Authorization Ref: ${accAuthRef}`
                      : ` • مرجع التفويض: ${accAuthRef}`
                    : ''}
                </div>
              )}

              {!isRecommendation && resolvedCode && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link href={`/certificates/${encodeURIComponent(resolvedCode)}`}>
                    <Button variant="outline" size="sm">
                      <Award className="h-4 w-4" />
                      {isEn ? 'Open Permanent Record' : 'فتح السجل الدائم للشهادة'}
                    </Button>
                  </Link>
                  {!isRevoked && (
                    <a
                      href={`/api/v1/lms/certificates/${encodeURIComponent(resolvedCode)}/download.svg?locale=${locale}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Button variant="primary" size="sm">
                        <Download className="h-4 w-4" />
                        {isEn ? 'Download Document (SVG)' : 'تنزيل الوثيقة (SVG)'}
                      </Button>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      </section>
    </PublicPageLayout>
  );
}
