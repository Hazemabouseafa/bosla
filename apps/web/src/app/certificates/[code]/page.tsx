import { AttendanceDownloads } from '@/components/student/AttendanceDownloads';
import { hasAttendancePdf } from '@/lib/certificate-download';
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Award, CheckCircle2, Download, ShieldAlert } from 'lucide-react';
import {
  formatLocaleDate,
  formatLocaleNumber,
  resolveLocalizedField,
  type BoslaLocale,
} from '@bosla/shared';
import { serverApiGet } from '@/lib/api';
import { buildLocalizedPageMetadata, getRequestI18n } from '@/i18n/server';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { PageHero } from '@/components/layout/PageHero';
import { AlertBanner, Badge, Button, Card } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const [{ code }, { locale }] = await Promise.all([params, getRequestI18n()]);
  return buildLocalizedPageMetadata({
    locale,
    pathname: `/certificates/${encodeURIComponent(code)}`,
    titleAr: `توثيق الشهادة ${code} | بوصلة`,
    titleEn: `Certificate Record ${code} | BOSLA`,
    descriptionAr: 'السجل الرسمي للتحقق من صحة واعتماد الشهادات الصادرة عن أكاديمية بوصلة.',
    descriptionEn: 'Official verification record for certificates issued by BOSLA Academy.',
  });
}

function getCertKindMeta(kind: string | undefined, locale: BoslaLocale): {
  label: string;
  tone: 'purple' | 'info' | 'success';
} {
  const isEn = locale === 'en';
  if (kind === 'ACCREDITED_PROGRAM') {
    return {
      label: isEn ? 'Accredited Training Program Certificate' : 'شهادة برنامج تدريبي معتمد',
      tone: 'purple',
    };
  }
  if (kind === 'COMPETENCY') {
    return {
      label: isEn
        ? 'Professional Competency & Applied Training Certificate'
        : 'شهادة التدريب المهني والكفاءة التطبيقية',
      tone: 'info',
    };
  }
  return {
    label: isEn ? 'Certificate of Completion (Attendance)' : 'شهادة إتمام الدورة (شهادة حضور)',
    tone: 'success',
  };
}

export default async function CertificatePublicRecordPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [{ code }, { locale, isEn }] = await Promise.all([params, getRequestI18n()]);
  const cert =
    (await serverApiGet<any>(`/lms/certificates/${encodeURIComponent(code)}/verify`)) ||
    (await serverApiGet<any>(`/learning/credentials/verify/${encodeURIComponent(code)}`));

  const isRecommendation =
    cert?.credentialType === 'RECOMMENDATION' ||
    cert?.type === 'RECOMMENDATION_LETTER';
  const isRevoked = Boolean(cert?.revokedAt || cert?.isValid === false || cert?.status === 'REVOKED');
  const resolvedCode = String(cert?.code || cert?.verificationCode || cert?.certificateCode || code);
  const accBodyName = resolveLocalizedField(
    cert?.accreditation?.bodyNameAr || cert?.accreditingBodyNameAr || '',
    cert?.accreditation?.bodyNameEn || cert?.accreditingBodyNameEn,
    locale,
  ).value;
  const accBodyCode = cert?.accreditation?.bodyCode || cert?.accreditingBodyCode || null;
  const accAuthRef = cert?.accreditation?.authorizationRef || cert?.authorizationRef || null;
  const kindMeta = isRecommendation
    ? {
        label: isEn ? 'Instructor-Approved Recommendation Letter' : 'خطاب توصية معتمد من المدرب',
        tone: 'purple' as const,
      }
    : getCertKindMeta(cert?.kind, locale);

  const holderName = resolveLocalizedField(
    cert?.holderNameAr || cert?.recipientNameAr || cert?.recipientName || '',
    cert?.holderNameEn || cert?.recipientNameEn || cert?.recipientName,
    locale,
  ).value;
  const contentTitle = resolveLocalizedField(
    cert?.contentTitleAr ||
      cert?.programTitleAr ||
      cert?.titleAr ||
      cert?.course?.publishedVersion?.titleAr ||
      cert?.learningPath?.titleAr ||
      cert?.diploma?.titleAr ||
      '',
    cert?.contentTitleEn ||
      cert?.programTitleEn ||
      cert?.titleEn ||
      cert?.course?.publishedVersion?.titleEn ||
      cert?.learningPath?.titleEn ||
      cert?.diploma?.titleEn,
    locale,
  ).value;

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Verified Official Document' : 'وثيقة رسمية موثقة'}
        title={isEn ? 'Verification Record for' : 'سجل التحقق من'}
        highlight={isEn ? 'BOSLA Certificates' : 'شهادات بوصلة'}
        subtitle={
          isEn
            ? 'Official verification data from the BOSLA Academy registry to confirm document validity and accreditation.'
            : 'بيانات رسمية صادرة من قاعدة بيانات أكاديمية بوصلة للتحقق الفوري من حالة الشهادة واعتمادها.'
        }
        align="center"
      />
      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
        {!cert ? (
          <AlertBanner tone="danger" title={isEn ? 'Certificate Not Found' : 'الشهادة غير موجودة'}>
            <p className="mb-4">
              {isEn ? (
                <>
                  No certificate matching <bdi dir="ltr">{code}</bdi> was found. Please check that the serial code is entered correctly.
                </>
              ) : (
                <>
                  تعذر العثور على شهادة مسجّلة بالرمز <bdi dir="ltr">{code}</bdi>. تأكد من كتابة الرمز التسلسلي بشكل صحيح.
                </>
              )}
            </p>
            <Link href="/certificates/verify">
              <Button variant="primary" size="sm">
                {isEn ? 'Verify Another Code' : 'البحث برمز آخر'}
              </Button>
            </Link>
          </AlertBanner>
        ) : (
          <Card
            className={`border-2 p-8 text-center space-y-5 ${
              isRevoked ? 'border-[#FF9CAA]/60' : 'border-[#8CA2FF]'
            }`}
          >
            <div
              className={`mx-auto inline-flex h-16 w-16 items-center justify-center rounded-full border ${
                isRevoked
                  ? 'border-[#FF9CAA]/45 bg-[#FF9CAA]/15 text-[#FF9CAA]'
                  : 'border-[#8CA2FF]/35 bg-[#7C95FF]/18 text-[#8CA2FF]'
              }`}
            >
              {isRevoked ? <ShieldAlert className="h-8 w-8" /> : <Award className="h-8 w-8" />}
            </div>

            {isRevoked ? (
              <Badge tone="danger">
                {isRecommendation
                  ? isEn
                    ? 'Revoked Recommendation Letter — Invalid'
                    : 'خطاب توصية ملغى — غير ساري'
                  : isEn
                    ? 'Revoked Certificate — Invalid'
                    : 'شهادة مسحوبة / ملغاة — غير سارية'}
              </Badge>
            ) : (
              <Badge tone={kindMeta.tone}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {resolveLocalizedField(
                  cert.credentialLabelAr || cert.kindLabelAr || kindMeta.label,
                  cert.credentialLabelEn || cert.kindLabelEn || kindMeta.label,
                  locale,
                ).value}{' '}
                — {isEn ? 'BOSLA Academy' : 'أكاديمية بوصلة'}
              </Badge>
            )}

            <h2 className="text-2xl font-extrabold text-[#EEF0FF] sm:text-3xl">
              {holderName}
            </h2>
            <p className="text-sm text-[#A9B1E0]">
              {isRevoked
                ? isEn
                  ? 'The revoked document was linked to:'
                  : 'الوثيقة المسحوبة كانت مرتبطة بـ:'
                : isEn
                  ? 'Has successfully completed the requirements for:'
                  : 'أتم بنجاح متطلبات:'}
            </p>
            <p className="text-xl font-extrabold text-[#8CA2FF]">
              {contentTitle}
            </p>
            {isRecommendation && cert.instructorNameAr && (
              <p className="text-xs text-[#A9B1E0]">
                {isEn ? 'Issued by instructor: ' : 'صادر عن المدرب: '}
                <strong className="text-[#EEF0FF]">
                  {resolveLocalizedField(cert.instructorNameAr, cert.instructorNameEn, locale).value}
                </strong>
              </p>
            )}

            {isRevoked && (
              <AlertBanner
                tone="danger"
                title={isEn ? 'Officially Revoked Document' : 'وثيقة ملغاة / مسحوبة رسمياً'}
              >
                {isEn
                  ? `This document was revoked on ${formatLocaleDate(cert.revokedAt, locale)} and is no longer valid for official use.`
                  : `تم سحب وإلغاء هذه الوثيقة بتاريخ ${formatLocaleDate(cert.revokedAt, locale)} ولم تعد صالحة للاستخدام الرسمي.`}
              </AlertBanner>
            )}

            {!isRecommendation && !isRevoked && accBodyName && (
              <div className="rounded-2xl border border-[#C084FC]/40 bg-[#6B21A8]/16 p-4 text-sm text-[#EEF0FF] space-y-1">
                <p className="font-extrabold text-[#E9D5FF]">
                  {isEn ? 'Accrediting Body: ' : 'الجهة المانحة للاعتماد: '}
                  {accBodyName}
                  {accBodyCode ? ` (${accBodyCode})` : ''}
                </p>
                {accAuthRef && (
                  <p className="text-xs text-[#A9B1E0]">
                    {isEn ? 'Official Authorization Ref: ' : 'مرجع التفويض الرسمي: '}
                    <bdi dir="ltr">{accAuthRef}</bdi>
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 rounded-2xl border border-[#22307A] bg-[#0B1440] p-4 text-sm">
              <div>
                <p className="text-xs text-[#A9B1E0]">
                  {isEn ? 'Serial Verification Code' : 'رمز التحقق التسلسلي'}
                </p>
                <p dir="ltr" className="font-mono font-bold text-[#8CA2FF]">
                  {resolvedCode}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#A9B1E0]">
                  {isEn ? 'Issue Date' : 'تاريخ الإصدار'}
                </p>
                <p className="font-semibold tabular-nums text-[#EEF0FF]">
                  {formatLocaleDate(cert.issuedAt, locale)}
                  {cert.reissueCount > 0
                    ? isEn
                      ? ` (Reissue #${formatLocaleNumber(cert.reissueCount, locale)})`
                      : ` (إعادة إصدار #${formatLocaleNumber(cert.reissueCount, locale)})`
                    : ''}
                </p>
              </div>
            </div>

            {!isRevoked && cert.qrSvg && (
              <div className="flex flex-col items-center gap-2 pt-2">
                <div
                  className="rounded-xl bg-white p-2 shadow"
                  dangerouslySetInnerHTML={{ __html: cert.qrSvg }}
                />
                <p className="text-xs text-[#A9B1E0]">
                  {isEn
                    ? 'Scan the QR code to verify document authenticity immediately'
                    : 'امسح رمز QR للتحقق الفوري من صحة الوثيقة'}
                </p>
              </div>
            )}

            {(cert.accreditationNoticeAr || cert.accreditationNoticeEn) && !isRevoked && (
              <p className="text-xs text-[#A9B1E0]">
                {resolveLocalizedField(
                  cert.accreditationNoticeAr || '',
                  cert.accreditationNoticeEn,
                  locale,
                ).value}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {!isRevoked && !isRecommendation && resolvedCode && (
                hasAttendancePdf(cert) ? (
                  <AttendanceDownloads code={resolvedCode} options={cert.attendanceOptions} isEn={isEn} />
                ) : (
                  <Button asChild variant="primary" size="sm">
                    <a href={`/api/v1/lms/certificates/${encodeURIComponent(resolvedCode)}/download.svg?locale=${locale}`} target="_blank" rel="noopener noreferrer">
                      <Download className="size-4" />
                      {isEn ? 'Download document' : 'تحميل الوثيقة'}
                    </a>
                  </Button>
                )
              )}
              <Link href="/certificates/verify">
                <Button variant="outline">
                  {isEn ? 'Verify Another Certificate' : 'التحقق من شهادة أخرى'}
                </Button>
              </Link>
            </div>
          </Card>
        )}
      </section>
    </PublicPageLayout>
  );
}
