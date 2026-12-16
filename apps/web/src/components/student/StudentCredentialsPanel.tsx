'use client';

import { AttendanceDownloads } from '@/components/student/AttendanceDownloads';
import { hasAttendancePdf } from '@/lib/certificate-download';
import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, FileText, Printer, Send, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  inputClassName,
} from '@/components/ui/primitives';

function getRecStatusMeta(
  status: string,
  isEn: boolean,
): { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' } {
  const map: Record<
    string,
    { labelAr: string; labelEn: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
  > = {
    PENDING: {
      labelAr: 'بانتظار كتابة واعتماد المدرب',
      labelEn: 'Awaiting Instructor Draft & Approval',
      tone: 'warning',
    },
    DRAFT_INSTRUCTOR: {
      labelAr: 'المدرب يكتب المسودة',
      labelEn: 'Instructor Writing Draft',
      tone: 'info',
    },
    APPROVED: {
      labelAr: 'معتمد وصادر',
      labelEn: 'Approved & Issued',
      tone: 'success',
    },
    REJECTED: {
      labelAr: 'مرفوض من المدرب',
      labelEn: 'Declined by Instructor',
      tone: 'danger',
    },
    REVOKED: {
      labelAr: 'مسحوب / ملغى',
      labelEn: 'Revoked',
      tone: 'danger',
    },
  };
  const found = map[status];
  if (!found) return { label: status, tone: 'neutral' };
  return { label: isEn ? found.labelEn : found.labelAr, tone: found.tone };
}

export function StudentCredentialsPanel({
  certificates,
  enrolledCourses,
  pathProgress,
  catalogCourses,
  catalogPaths,
  onReload,
}: {
  certificates: any[];
  enrolledCourses: any[];
  pathProgress: any[];
  catalogCourses: any[];
  catalogPaths: any[];
  onReload?: () => void;
}) {
  const { user,pushToast } = useAuth();
  const [skills,setSkills]=useState('');
  useEffect(()=>{
    if(!user)return;
    try{setSkills(localStorage.getItem('bosla.skills.'+user.id)||'')}catch{setSkills('')}
  },[user?.id]);
  const { isEn, pick, formatDate, formatNumber, formatApiError } = useI18n();
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [recLoading, setRecLoading] = useState(true);
  const [targetKey, setTargetKey] = useState('');
  const [studentGoalAr, setStudentGoalAr] = useState('');
  const [submittingRec, setSubmittingRec] = useState(false);

  const [printCertDetail, setPrintCertDetail] = useState<any | null>(null);
  const [loadingCertDetail, setLoadingCertDetail] = useState(false);
  const [printRec, setPrintRec] = useState<any | null>(null);

  const loadRecommendations = useCallback(async () => {
    setRecLoading(true);
    try {
      const res = await apiFetch<any[]>('/learning/recommendations/my');
      setRecommendations(Array.isArray(res) ? res : []);
    } catch {
      setRecommendations([]);
    } finally {
      setRecLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecommendations();
  }, [loadRecommendations]);

  const requestOptions: Array<{
    value: string;
    label: string;
    targetType: 'COURSE' | 'LEARNING_PATH';
    targetId: string;
  }> = [];
  const seen = new Set<string>();
  for (const ec of enrolledCourses || []) {
    const cId = ec.courseId || ec.id;
    if (cId && !seen.has(`COURSE:${cId}`)) {
      seen.add(`COURSE:${cId}`);
      const cTitle =
        pick(ec, 'title').text || pick(ec.publishedVersion, 'title').text || cId;
      requestOptions.push({
        value: `COURSE:${cId}`,
        label: `${isEn ? 'Course' : 'كورس'}: ${cTitle}`,
        targetType: 'COURSE',
        targetId: cId,
      });
    }
  }
  for (const pp of pathProgress || []) {
    if (pp.id && !seen.has(`LEARNING_PATH:${pp.id}`)) {
      seen.add(`LEARNING_PATH:${pp.id}`);
      requestOptions.push({
        value: `LEARNING_PATH:${pp.id}`,
        label: `${isEn ? 'Path' : 'مسار'}: ${pick(pp, 'title').text || pp.id}`,
        targetType: 'LEARNING_PATH',
        targetId: pp.id,
      });
    }
  }
  if (requestOptions.length === 0) {
    for (const c of (catalogCourses || []).slice(0, 6)) {
      if (c.id && !seen.has(`COURSE:${c.id}`)) {
        seen.add(`COURSE:${c.id}`);
        requestOptions.push({
          value: `COURSE:${c.id}`,
          label: `${isEn ? 'Course' : 'كورس'}: ${pick(c.publishedVersion, 'title').text || c.slug}`,
          targetType: 'COURSE',
          targetId: c.id,
        });
      }
    }
    for (const p of (catalogPaths || []).slice(0, 4)) {
      if (p.id && !seen.has(`LEARNING_PATH:${p.id}`)) {
        seen.add(`LEARNING_PATH:${p.id}`);
        requestOptions.push({
          value: `LEARNING_PATH:${p.id}`,
          label: `${isEn ? 'Path' : 'مسار'}: ${pick(p, 'title').text || p.titleAr}`,
          targetType: 'LEARNING_PATH',
          targetId: p.id,
        });
      }
    }
  }

  const handleRequestRecommendation = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = requestOptions.find((o) => o.value === targetKey) || requestOptions[0];
    if (!chosen) {
      pushToast(
        isEn
          ? 'Choose a program or course first to request a recommendation letter'
          : 'اختر برنامجاً أو كورساً أولاً لتقديم طلب التوصية',
        'error',
      );
      return;
    }
    const goal =
      studentGoalAr.trim().length >= 10
        ? studentGoalAr.trim()
        : isEn
          ? `I would like an official professional recommendation letter confirming completion of ${chosen.label} for career applications.`
          : `أرغب في الحصول على خطاب توصية مهنية لإثبات إتمام ${chosen.label} والتقديم في قطاع العمل.`;

    setSubmittingRec(true);
    try {
      await apiFetch('/learning/recommendations/request', {
        method: 'POST',
        body: JSON.stringify({
          targetType: chosen.targetType,
          courseId: chosen.targetType === 'COURSE' ? chosen.targetId : undefined,
          learningPathId: chosen.targetType === 'LEARNING_PATH' ? chosen.targetId : undefined,
          studentGoalAr: goal,
        }),
      });
      pushToast(
        isEn
          ? 'Recommendation request sent to the assigned instructor'
          : 'تم إرسال طلب خطاب التوصية إلى المدرب المختص بنجاح',
        'success',
      );
      setStudentGoalAr('');
      await loadRecommendations();
      onReload?.();
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to submit request' : 'تعذر إرسال طلب التوصية'),
        ),
        'error',
      );
    } finally {
      setSubmittingRec(false);
    }
  };

  const openPrintableCertificate = async (certId: string) => {
    setLoadingCertDetail(true);
    try {
      const detail = await apiFetch<any>(
        `/learning/certificates/${encodeURIComponent(certId)}/detail`,
      );
      setPrintCertDetail(detail);
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Unable to load certificate details for printing' : 'تعذر تحميل تفاصيل الشهادة للطباعة'),
        ),
        'error',
      );
    } finally {
      setLoadingCertDetail(false);
    }
  };

  return (
    <div className="space-y-6">
      <details className="rounded-xl border border-bosla-line bg-bosla-surface p-5">
        <summary className="cursor-pointer font-bold">{isEn?'My professional portfolio':'ملفي المهني'}</summary>
        <article className="space-y-3 py-4">
          <h2 className="text-xl font-bold">{user?.fullName}</h2>
          <label className="block text-sm">{isEn?'Self-reported skills and achievements':'مهاراتي وإنجازاتي الشخصية'}
            <textarea rows={3} maxLength={600} className="mt-2 block w-full rounded-lg border border-bosla-line bg-bosla-surface p-3"
              value={skills} onChange={e=>{setSkills(e.target.value);try{if(user)localStorage.setItem('bosla.skills.'+user.id,e.target.value)}catch{/* temporary */}}}/>
          </label>
          <p className="text-sm text-bosla-muted">{isEn?'Saved on this device. Sharing includes your name, text and certificate links.':'النص محفوظ على الجهاز ده. المشاركة تشمل اسمك والنص وروابط شهاداتك.'}</p>
          {certificates.map(cert=><a key={cert.id} className="block underline" href={'/certificates/'+encodeURIComponent(cert.certificateCode)}>{pick(cert,'title').text||cert.titleAr}</a>)}
          <button type="button" className="min-h-11 rounded-lg bg-bosla-primary px-4 text-bosla-ctaInk" onClick={async()=>{
            const text=[user?.fullName,skills,...certificates.map(cert=>(pick(cert,'title').text||cert.titleAr)+' '+location.origin+'/certificates/'+encodeURIComponent(cert.certificateCode))].filter(Boolean).join('\n');
            try{
              if(navigator.share)await navigator.share({text});
              else{await navigator.clipboard.writeText(text);pushToast(isEn?'Copied':'اتنسخ الملف','success')}
            }catch(e){if(!(e instanceof Error&&e.name==='AbortError'))pushToast(isEn?'Could not share':'تعذرت المشاركة','error')}
          }}>{isEn?'Share portfolio':'مشاركة الملف المهني'}</button>
        </article>
      </details>
      {/* Issued Certificates */}
      <Card className="p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
          <Award className="h-5 w-5 text-emerald-600 dark:text-[#77E2B5]" />
          {isEn
            ? `Verified Completion & Attendance Certificates (${formatNumber(certificates.length)})`
            : `شهادات الحضور والإتمام المعتمدة (${formatNumber(certificates.length)})`}
        </h2>
        {certificates.length > 0 && (
          <button type="button" className="min-h-11 font-bold text-bosla-tealText hover:underline"
            onClick={async () => {
              const text = certificates.map(cert =>
                (pick(cert, 'title').text || cert.titleAr) + '\n' + window.location.origin + '/certificates/' + encodeURIComponent(cert.certificateCode)
              ).join('\n\n');
              try {
                if (navigator.share) await navigator.share({ title: isEn ? 'My Bosla certificates' : 'شهاداتي من بوصلة', text });
                else {
                  await navigator.clipboard.writeText(text);
                  pushToast(isEn ? 'Certificate links copied' : 'تم نسخ روابط الشهادات', 'success');
                }
              } catch (error) {
                if (!(error instanceof Error && error.name === 'AbortError')) pushToast(isEn ? 'Sharing is unavailable' : 'المشاركة غير متاحة', 'error');
              }
            }}>{isEn ? 'Share my verified certificates' : 'مشاركة روابط التحقق من شهاداتي'}</button>
        )}
        {certificates.length === 0 ? (
          <p className="text-sm text-bosla-muted">
            {isEn
              ? 'Certificates are issued automatically after completing all lessons and passing any required tests.'
              : 'تُصدر شهادة الحضور تلقائيًا بعد إتمام كل الدروس واجتياز أي اختبارات مطلوبة.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {certificates.map((cert: any) => (
              <div
                key={cert.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-[var(--bosla-surface-raised)] p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-extrabold text-bosla-ink">
                      {pick(cert, 'title').text || cert.titleAr}
                    </p>
                    <Badge
                      tone={
                        cert.kind === 'ACCREDITED_PROGRAM'
                          ? 'purple'
                          : cert.kind === 'COMPETENCY'
                            ? 'warning'
                            : 'success'
                      }
                    >
                      {cert.kind === 'ACCREDITED_PROGRAM'
                        ? isEn
                          ? 'Accredited Diploma / Program'
                          : 'شهادة دبلومة / برنامج معتمد'
                        : cert.kind === 'COMPETENCY'
                          ? isEn
                            ? 'Professional Competency Certificate'
                            : 'شهادة التدريب المهني والكفاءة'
                          : cert.learningPathId
                            ? isEn
                              ? 'Learning Path Attendance Certificate'
                              : 'شهادة حضور مسار تعليمي'
                            : isEn
                              ? 'Course Completion Certificate'
                              : 'شهادة حضور وإتمام كورس'}
                    </Badge>
                  </div>
                  <p dir="ltr" className="font-mono text-xs text-[var(--bosla-accent)] text-end sm:text-start">
                    {cert.certificateCode}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasAttendancePdf(cert) ? (
                    <AttendanceDownloads owner code={cert.certificateCode} options={cert.attendanceOptions} isEn={isEn} />
                  ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={loadingCertDetail}
                    onClick={() => void openPrintableCertificate(cert.id)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {isEn ? 'View / Print PDF' : 'عرض / طباعة PDF'}
                  </Button>
                  )}
                  <Link href={`/certificates/${encodeURIComponent(cert.certificateCode)}`}>
                    <Button variant="outline" size="sm">
                      {isEn ? 'Verification Record' : 'صفحة التحقق'}
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Recommendation Letters Section */}
      <Card className="p-6 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
            <FileText className="h-5 w-5 text-amber-500 dark:text-[#F5B94A]" />
            {isEn
              ? `Instructor-Endorsed Recommendation Letters (${formatNumber(recommendations.length)})`
              : `خطابات التوصية المعتمدة من المدربين (${formatNumber(recommendations.length)})`}
          </h2>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn
              ? 'Request a personalized recommendation letter after completing your program; your instructor reviews, writes, and endorses each letter manually.'
              : 'اطلب خطاب توصية شخصي بعد إنهاء برنامجك؛ يقوم المدرب نفسه بصياغة الخطاب واعتماده ولا يصدر أي خطاب آلياً.'}
          </p>
        </div>

        <form onSubmit={handleRequestRecommendation} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] items-end rounded-xl border border-bosla-line p-4">
          <Field label={isEn ? 'Related Course or Path' : 'الكورس أو المسار المرتبط'}>
            <select
              className={inputClassName}
              value={targetKey || requestOptions[0]?.value || ''}
              onChange={(e) => setTargetKey(e.target.value)}
            >
              {requestOptions.length === 0 && (
                <option value="">{isEn ? 'No programs available' : 'لا توجد برامج متاحة'}</option>
              )}
              {requestOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={
              isEn
                ? 'Career Goal / Notes for Instructor (min 10 chars)'
                : 'الهدف المهني / ملاحظاتك للمدرب (10 أحرف فأكثر)'
            }
          >
            <TextInput
              placeholder={
                isEn
                  ? 'e.g. Applying for poultry farm supervision role...'
                  : 'مثال: أرغب بالتقديم لوظيفة إشراف مزارع دواجن...'
              }
              value={studentGoalAr}
              onChange={(e) => setStudentGoalAr(e.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" size="sm" disabled={submittingRec || requestOptions.length === 0}>
            <Send className="h-3.5 w-3.5" />
            {submittingRec
              ? isEn
                ? 'Sending...'
                : 'جاري الإرسال...'
              : isEn
                ? 'Request Letter'
                : 'طلب خطاب توصية'}
          </Button>
        </form>

        {recLoading ? (
          <p className="text-xs text-bosla-muted">
            {isEn ? 'Loading recommendation letters...' : 'جاري تحميل خطابات التوصية...'}
          </p>
        ) : recommendations.length === 0 ? (
          <p className="text-xs text-bosla-muted">
            {isEn
              ? 'You have not requested any recommendation letters yet.'
              : 'لم تطلب أي خطاب توصية حتى الآن.'}
          </p>
        ) : (
          <div className="space-y-2.5">
            {recommendations.map((rec) => {
              const st = getRecStatusMeta(rec.status, isEn);
              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-bosla-ink text-sm">
                        {pick(rec.course?.publishedVersion, 'title').text ||
                          pick(rec.learningPath, 'title').text ||
                          (isEn ? 'BOSLA Program' : 'برنامج بوصلة')}
                      </span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <p className="text-bosla-muted">
                      {isEn ? 'Instructor: ' : 'المدرب: '}
                      {rec.instructor?.fullName} • {isEn ? 'Requested: ' : 'تاريخ الطلب: '}
                      {formatDate(rec.requestedAt || rec.createdAt)}
                      {rec.verificationCode && (
                        <>
                          {' • '}
                          <code dir="ltr" className="text-[var(--bosla-accent)] font-mono">
                            {rec.verificationCode}
                          </code>
                        </>
                      )}
                    </p>
                    {rec.status === 'REJECTED' && rec.rejectionReasonAr && (
                      <p className="text-rose-600 dark:text-rose-300 font-semibold flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" />
                        {isEn ? 'Decline reason: ' : 'سبب الرفض: '}
                        <bdi>{rec.rejectionReasonAr}</bdi>
                      </p>
                    )}
                    {rec.status === 'REVOKED' && rec.revokeReasonAr && (
                      <p className="text-rose-600 dark:text-rose-300 font-semibold">
                        {isEn ? 'Revocation reason: ' : 'سبب الإبطال: '}
                        <bdi>{rec.revokeReasonAr}</bdi>
                      </p>
                    )}
                  </div>
                  {rec.status === 'APPROVED' && (
                    <div className="flex items-center gap-2">
                      <Button variant="primary" size="sm" onClick={() => setPrintRec(rec)}>
                        <Printer className="h-3.5 w-3.5" />
                        {isEn ? 'View & Print PDF' : 'عرض وطباعة PDF'}
                      </Button>
                      <Link href={`/certificates/verify?code=${encodeURIComponent(rec.verificationCode)}`}>
                        <Button variant="outline" size="sm">
                          {isEn ? 'Public Verify' : 'تحقق عام'}
                        </Button>
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Printable Certificate Sheet Modal */}
      <NativeModal
        open={Boolean(printCertDetail)}
        onClose={() => setPrintCertDetail(null)}
        title={
          isEn
            ? 'Preview & Print Certificate (PDF)'
            : 'معاينة وطباعة الشهادة (PDF)'
        }
      >
        {printCertDetail && (() => {
          const cert = printCertDetail.certificate ?? printCertDetail;
          const tpl = printCertDetail.template ?? cert?.template;
          const layout = tpl?.layoutConfig || {};
          const pos = (k: string, defX: number, defY: number, defSize = 18) => ({
            left: `${layout[k]?.xPercent ?? defX}%`,
            top: `${layout[k]?.yPercent ?? defY}%`,
            fontSize: `${layout[k]?.fontSizePx ?? layout[k]?.fontSize ?? defSize}px`,
            color: layout[k]?.color || '#0B1440',
          });
          const certTitle = pick(cert, 'title').text || cert.titleAr;
          const certRecipient = pick(cert, 'recipientName').text || cert.recipientNameAr;

          return (
            <div className="space-y-4">
              {(printCertDetail.isPreviewOnly || !tpl?.templateImageUrl) && (
                <AlertBanner
                  tone="warning"
                  title={isEn ? 'Temporary Preview Sheet' : 'نموذج معاينة مؤقت'}
                >
                  {isEn
                    ? 'The administration has not uploaded an official custom certificate artwork for this template yet — you can still inspect and print your verified completion record.'
                    : 'لم ترفع الإدارة صورة التصميم الرسمي المعتمد لهذا القالب بعد — يمكنك معاينة البيانات أو طباعتها كإثبات مؤقت لحين اعتماد القالب النهائي.'}
                </AlertBanner>
              )}

              <div className="bosla-print-sheet relative overflow-hidden rounded-xl border border-bosla-line bg-white text-[#0B1440] shadow-lg">
                {tpl?.templateImageUrl ? (
                  <div className="relative aspect-[1.414/1] w-full">
                    <img
                      src={tpl.templateImageUrl}
                      alt={certTitle}
                      className="h-full w-full object-cover"
                    />
                    {layout.recipientName?.visible !== false && (
                      <span
                        style={pos('recipientName', 50, 45, 24)}
                        className="absolute -translate-x-1/2 -translate-y-1/2 font-black text-center whitespace-nowrap"
                      >
                        {certRecipient}
                      </span>
                    )}
                    {layout.programTitle?.visible !== false && (
                      <span
                        style={pos('programTitle', 50, 57, 17)}
                        className="absolute -translate-x-1/2 -translate-y-1/2 font-bold text-center whitespace-nowrap"
                      >
                        {certTitle}
                      </span>
                    )}
                    {layout.issueDate?.visible !== false && (
                      <span
                        style={pos('issueDate', 25, 78, 13)}
                        className="absolute -translate-x-1/2 -translate-y-1/2 font-semibold whitespace-nowrap"
                      >
                        {formatDate(cert.issuedAt)}
                      </span>
                    )}
                    {layout.verificationCode?.visible !== false && (
                      <span
                        style={pos('verificationCode', 75, 78, 12)}
                        dir="ltr"
                        className="absolute -translate-x-1/2 -translate-y-1/2 font-mono font-bold whitespace-nowrap"
                      >
                        {cert.certificateCode}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="relative p-8 text-center space-y-4 border-[8px] border-[#1536B5]/20 min-h-[340px] flex flex-col justify-center">
                    <span className="pointer-events-none select-none absolute inset-0 flex items-center justify-center text-2xl font-black text-[#1536B5]/10 -rotate-12">
                      {isEn
                        ? 'PREVIEW SHEET — BOSLA ACADEMY'
                        : 'نموذج معاينة مؤقت — أكاديمية بوصلة'}
                    </span>
                    <p className="text-xs font-extrabold tracking-wide text-[#4A1FB0]">
                      أكاديمية بوصلة للتدريب التطبيقي • BOSLA ACADEMY
                    </p>
                    <h3 className="text-2xl font-black text-[#0A2A8A]">
                      {cert.learningPathId
                        ? isEn
                          ? 'Learning Path Completion Certificate'
                          : 'شهادة إتمام وحضور مسار تدريبي'
                        : isEn
                          ? 'Course Completion Certificate'
                          : 'شهادة إتمام وحضور كورس'}
                    </h3>
                    <p className="text-sm text-slate-600">
                      {isEn ? 'This is to certify that' : 'تشهد الأكاديمية بأن المتدرب/ة'}
                    </p>
                    <p className="text-2xl font-black text-[#1536B5]">{certRecipient}</p>
                    <p className="text-sm text-slate-600">
                      {isEn
                        ? 'has successfully completed all requirements of'
                        : 'قد أتمّ المتطلبات الكاملة للبرنامج التدريبي'}
                    </p>
                    <p className="text-lg font-extrabold text-[#2F1675]">{certTitle}</p>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-600">
                      <span>
                        {isEn ? 'Issue Date: ' : 'تاريخ الإصدار: '}
                        {formatDate(cert.issuedAt)}
                      </span>
                      <span dir="ltr" className="font-mono font-bold">
                        {cert.certificateCode}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2 no-print">
                <Button variant="primary" size="sm" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" />
                  {isEn ? 'Print / Save as PDF' : 'طباعة / حفظ كـ PDF'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setPrintCertDetail(null)}>
                  {isEn ? 'Close' : 'إغلاق'}
                </Button>
              </div>
            </div>
          );
        })()}
      </NativeModal>

      {/* Printable Recommendation Letter Modal */}
      <NativeModal
        open={Boolean(printRec)}
        onClose={() => setPrintRec(null)}
        title={
          isEn
            ? 'Verified Recommendation Letter — Ready to Print (PDF)'
            : 'خطاب توصية مهنية معتمد — جاهز للطباعة (PDF)'
        }
      >
        {printRec && (
          <div className="space-y-4">
            <div className="bosla-print-sheet rounded-xl border border-slate-200 bg-white p-8 text-[#0B1440] space-y-5 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-extrabold text-[#4A1FB0]">أكاديمية بوصلة • BOSLA ACADEMY</p>
                  <h3 className="text-xl font-black text-[#0A2A8A]">
                    <bdi>
                      {printRec.letterTitleAr ||
                        (isEn ? 'Professional Recommendation Letter' : 'خطاب توصية مهنية')}
                    </bdi>
                  </h3>
                </div>
                <div className="text-end text-xs text-slate-600">
                  <p>
                    {isEn ? 'Approved Date: ' : 'تاريخ الاعتماد: '}
                    {formatDate(printRec.approvedAt || printRec.requestedAt)}
                  </p>
                  <p dir="ltr" className="font-mono font-bold text-[#1536B5]">
                    {printRec.verificationCode}
                  </p>
                </div>
              </div>

              <div className="text-sm leading-loose whitespace-pre-line text-slate-800">
                <bdi>{printRec.letterBodyAr}</bdi>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 border-t border-slate-200 pt-4 text-xs text-slate-700">
                <div>
                  <p className="font-bold text-slate-500">
                    {isEn ? 'Issued By (Instructor):' : 'مُصدر التوصية (المدرب):'}
                  </p>
                  <p className="font-extrabold text-[#0A2A8A]">{printRec.instructor?.fullName}</p>
                  {printRec.instructor?.headlineAr && (
                    <p>
                      {pick(printRec.instructor, 'headline').text || printRec.instructor.headlineAr}
                    </p>
                  )}
                </div>
                <div className="sm:text-end">
                  <p className="font-bold text-slate-500">
                    {isEn ? 'Online Verification:' : 'التحقق الإلكتروني:'}
                  </p>
                  <p className="flex items-center sm:justify-end gap-1 text-emerald-700 font-bold">
                    <ShieldCheck className="h-4 w-4" />
                    {isEn
                      ? `Verified code ${printRec.verificationCode} via bosla.academy/certificates/verify`
                      : `موثّق برمز ${printRec.verificationCode} عبر bosla.academy/certificates/verify`}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 no-print">
              <Button variant="primary" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                {isEn ? 'Print / Save as PDF' : 'طباعة / حفظ كـ PDF'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPrintRec(null)}>
                {isEn ? 'Close' : 'إغلاق'}
              </Button>
            </div>
          </div>
        )}
      </NativeModal>
    </div>
  );
}
