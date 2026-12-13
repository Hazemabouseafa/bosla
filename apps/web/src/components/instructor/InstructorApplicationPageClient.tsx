'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  GraduationCap,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { INSTRUCTOR_APPLICATION_FIELD_LIMITS } from '@bosla/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { clearPendingPostAuthNext } from '@/lib/post-auth-redirect';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  SkeletonBlock,
  textareaClassName,
} from '@/components/ui/primitives';

type AppFieldKey =
  | 'professionalBio'
  | 'academicQualifications'
  | 'trainingExperience'
  | 'fieldExperience';

interface DecisionLogView {
  id: string;
  action: 'SUBMITTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED' | string;
  reason?: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string; role: string } | null;
}

interface InstructorApplicationView {
  id: string;
  userId: string;
  professionalBio: string;
  academicQualifications: string;
  trainingExperience: string;
  fieldExperience: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submittedAt: string;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  revisionCount: number;
  reviewedBy?: { id: string; fullName: string; role: string } | null;
  decisions: DecisionLogView[];
}

interface MeApplicationResponse {
  user: {
    id: string;
    fullName: string;
    email: string | null;
    phoneE164: string | null;
    role: string;
    roles: string[];
  };
  isAlreadyInstructor: boolean;
  application: InstructorApplicationView | null;
}

const FIELD_ORDER: readonly AppFieldKey[] = [
  'professionalBio',
  'academicQualifications',
  'trainingExperience',
  'fieldExperience',
];

export function InstructorApplicationPageClient() {
  const router = useRouter();
  const {
    user,
    isLoading: authLoading,
    requiresPasskeyEnrollment,
    refreshSession,
    pushToast,
  } = useAuth();
  const { isEn, isRtl, dir, t, formatDateTime, formatApiError } = useI18n();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [meData, setMeData] = useState<MeApplicationResponse | null>(null);

  const [values, setValues] = useState<Record<AppFieldKey, string>>({
    professionalBio: '',
    academicQualifications: '',
    trainingExperience: '',
    fieldExperience: '',
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AppFieldKey, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const formInitRef = useRef<string | null>(null);
  const fieldRefs = useRef<Record<AppFieldKey, HTMLTextAreaElement | null>>({
    professionalBio: null,
    academicQualifications: null,
    trainingExperience: null,
    fieldExperience: null,
  });

  useEffect(() => {
    clearPendingPostAuthNext();
  }, []);

  const userRolesSet = new Set<string>(user ? [user.role, ...(user.roles || [])] : []);
  const hasSessionInstructor = userRolesSet.has('INSTRUCTOR');

  const loadMyApplication = useCallback(async () => {
    if (!user || requiresPasskeyEnrollment) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<MeApplicationResponse>('/instructor-applications/me');
      setMeData(res);

      if (res.isAlreadyInstructor || res.application?.status === 'APPROVED') {
        if (!hasSessionInstructor) {
          await refreshSession().catch(() => {});
        }
        router.replace('/instructor');
        return;
      }

      if (
        res.application?.status === 'REJECTED' &&
        formInitRef.current !== `${res.application.id}:${res.application.revisionCount}`
      ) {
        formInitRef.current = `${res.application.id}:${res.application.revisionCount}`;
        setValues({
          professionalBio: res.application.professionalBio || '',
          academicQualifications: res.application.academicQualifications || '',
          trainingExperience: res.application.trainingExperience || '',
          fieldExperience: res.application.fieldExperience || '',
        });
      }
    } catch (err: any) {
      setLoadError(
        formatApiError(err?.code, err?.message) ||
          (isEn ? 'Unable to load instructor application status' : 'تعذر تحميل حالة طلب المدرب'),
      );
    } finally {
      setLoading(false);
    }
  }, [user, requiresPasskeyEnrollment, hasSessionInstructor, refreshSession, router, formatApiError, isEn]);

  useEffect(() => {
    if (authLoading) return;
    if (hasSessionInstructor) {
      router.replace('/instructor');
      return;
    }
    void loadMyApplication();
  }, [authLoading, hasSessionInstructor, loadMyApplication, router]);

  const validateSingleField = (key: AppFieldKey, rawVal: string): string | undefined => {
    const trimmed = rawVal.trim();
    if (trimmed.length === 0) {
      return isEn ? 'This field is required.' : 'هذا الحقل مطلوب ويجب استكماله.';
    }
    if (trimmed.length < INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength) {
      return isEn
        ? `Please write at least ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength} characters.`
        : `يرجى كتابة ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength} أحرف على الأقل لتوضيح بياناتك.`;
    }
    if (trimmed.length > INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength) {
      return isEn
        ? `Maximum allowed length is ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength} characters.`
        : `الحد الأقصى هو ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength} حرفًا.`;
    }
    return undefined;
  };

  const handleFieldBlur = (key: AppFieldKey) => {
    const msg = validateSingleField(key, values[key]);
    setFieldErrors((prev) => {
      if (!msg) {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: msg };
    });
  };

  const handleFieldChange = (key: AppFieldKey, nextValue: string) => {
    setValues((prev) => ({ ...prev, [key]: nextValue }));
    if (fieldErrors[key] && !validateSingleField(key, nextValue)) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const nextErrors: Partial<Record<AppFieldKey, string>> = {};
    for (const key of FIELD_ORDER) {
      const msg = validateSingleField(key, values[key]);
      if (msg) nextErrors[key] = msg;
    }
    setFieldErrors(nextErrors);

    const firstInvalid = FIELD_ORDER.find((key) => Boolean(nextErrors[key]));
    if (firstInvalid) {
      setSubmitError(
        isEn
          ? 'Please review and correct the highlighted field(s) below.'
          : 'يرجى مراجعة الحقول الموضحة وتصحيحها قبل الإرسال.',
      );
      fieldRefs.current[firstInvalid]?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ application: InstructorApplicationView; messageAr: string }>(
        '/instructor-applications',
        {
          method: 'POST',
          body: JSON.stringify({
            professionalBio: values.professionalBio.trim(),
            academicQualifications: values.academicQualifications.trim(),
            trainingExperience: values.trainingExperience.trim(),
            fieldExperience: values.fieldExperience.trim(),
          }),
        },
      );
      setMeData((prev) =>
        prev
          ? { ...prev, application: res.application }
          : prev,
      );
      setFieldErrors({});
      pushToast(t('instructorApply.submittedSuccessTitle'), 'success');
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'INSTRUCTOR_APPLICATION_ALREADY_PENDING') {
        pushToast(
          isEn
            ? 'You already have a pending instructor application under review.'
            : 'لديك طلب انضمام قيد المراجعة بالفعل.',
          'info',
        );
        await loadMyApplication();
        return;
      }
      if (err instanceof ApiError && Array.isArray(err.errors) && err.errors.length > 0) {
        const mapped: Partial<Record<AppFieldKey, string>> = {};
        for (const item of err.errors) {
          const p = item?.path as AppFieldKey;
          if (FIELD_ORDER.includes(p)) mapped[p] = item.message;
        }
        setFieldErrors(mapped);
        const firstBad = FIELD_ORDER.find((k) => Boolean(mapped[k]));
        if (firstBad) fieldRefs.current[firstBad]?.focus();
      }
      setSubmitError(
        formatApiError(err?.code, err?.message) ||
          (isEn ? 'Unable to submit application' : 'تعذر إرسال الطلب حالياً'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const fieldDefinitions: Array<{
    key: AppFieldKey;
    id: string;
    label: string;
    hint: string;
    placeholder: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'professionalBio',
      id: 'inst-app-bio',
      label: t('instructorApply.fieldBioLabel'),
      hint: t('instructorApply.fieldBioHint'),
      placeholder: isEn
        ? 'Example: Poultry & agribusiness consultant with 8 years leading biosecurity and nutrition programs...'
        : 'مثال: استشاري طب بيطري وإنتاج داجني بخبرة 8 سنوات في الأمن الحيوي وإدارة المزارع...',
      icon: <UserCheck className="h-4 w-4 text-[#8CA2FF]" aria-hidden="true" />,
    },
    {
      key: 'academicQualifications',
      id: 'inst-app-academic',
      label: t('instructorApply.fieldAcademicLabel'),
      hint: t('instructorApply.fieldAcademicHint'),
      placeholder: isEn
        ? 'Example: B.V.Sc. Veterinary Medicine — Cairo University; M.Sc. Animal Nutrition...'
        : 'مثال: بكالوريوس الطب البيطري - جامعة القاهرة، وماجستير في تغذية الحيوان والدواجن...',
      icon: <GraduationCap className="h-4 w-4 text-[#8CA2FF]" aria-hidden="true" />,
    },
    {
      key: 'trainingExperience',
      id: 'inst-app-training',
      label: t('instructorApply.fieldTrainingLabel'),
      hint: t('instructorApply.fieldTrainingHint'),
      placeholder: isEn
        ? 'Example: Delivered 25+ workshops on clinical diagnostics and farm KPIs for veterinarians and fresh graduates...'
        : 'مثال: تدريب الأطباء البيطريين وحديثي التخرج في دورات إدارة المزارع، التشخيص العملي، وبرامج التحصين...',
      icon: <BookOpen className="h-4 w-4 text-[#8CA2FF]" aria-hidden="true" />,
    },
    {
      key: 'fieldExperience',
      id: 'inst-app-field',
      label: t('instructorApply.fieldExperienceLabel'),
      hint: t('instructorApply.fieldExperienceHint'),
      placeholder: isEn
        ? 'Example: Technical supervisor for broiler farms & feed mill quality assurance projects across Delta...'
        : 'مثال: الإشراف الفني على مزارع التسمين والأمهات ومشروعات تطوير جودة الأعلاف في عدة شركات ومزارع...',
      icon: <Briefcase className="h-4 w-4 text-[#8CA2FF]" aria-hidden="true" />,
    },
  ];

  const app = meData?.application ?? null;

  return (
    <div dir={dir} className="bosla-public-scope min-h-[calc(100dvh-5rem)] bg-[#080F3A] text-[#EEF0FF]">
      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 space-y-6">
        {/* Header Hero */}
        <div className="space-y-3">
          <Badge tone="purple">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('instructorApply.badge')}
          </Badge>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-bosla-ink leading-tight">
            {t('instructorApply.title')}
          </h1>
          <p className="text-sm sm:text-base text-[#C2C9EC] leading-relaxed max-w-2xl">
            {t('instructorApply.subtitle')}
          </p>
        </div>

        {/* Auth Loading */}
        {(authLoading || loading) && (
          <Card className="p-6 space-y-4">
            <SkeletonBlock className="h-8 w-56" />
            <SkeletonBlock className="h-24 w-full" />
            <SkeletonBlock className="h-40 w-full" />
          </Card>
        )}

        {/* Guest View */}
        {!authLoading && !loading && !user && (
          <Card
            data-testid="apply-inst-guest-card"
            className="p-6 sm:p-8 space-y-5 border-bosla-line bg-bosla-surface"
          >
            <h2 className="text-lg sm:text-xl font-bold text-bosla-ink">
              {isEn ? 'Sign in or create an account to apply as an instructor' : 'أنشئ حسابك أو سجّل الدخول لتقديم طلب الانضمام كمدرب'}
            </h2>
            <p className="text-sm text-[#C2C9EC] leading-relaxed">
              {isEn
                ? 'Instructor applications are tied directly to your verified BOSLA account so existing trainees keep all courses, purchases, and certificates while adding Instructor capabilities once approved.'
                : 'يرتبط طلب المدرب بحسابك الموثّق على أكاديمية بوصلة مباشرة؛ فإذا كنت مسجلاً كمتدرب ستحتفظ بكل كورساتك واشتراكاتك وشهاداتك وتُضاف لك صلاحيات المدرب فور موافقة المدير الأعلى.'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 pt-2">
              <Link href="/register?track=instructor" data-testid="apply-inst-guest-register">
                <Button variant="primary" size="lg" className="w-full">
                  {isEn ? 'Create Account & Apply as Instructor' : 'إنشاء حساب والتقديم كمدرب'}
                  <ArrowIcon className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link
                href="/login?portal=instructor&next=%2Fapply-instructor"
                data-testid="apply-inst-guest-login"
              >
                <Button variant="outline" size="lg" className="w-full">
                  {isEn ? 'I Already Have an Account — Sign In' : 'عندي حساب بالفعل — تسجيل الدخول والمتابعة'}
                </Button>
              </Link>
            </div>
          </Card>
        )}

        {/* Pending Passkey Enrollment */}
        {!authLoading && !loading && user && requiresPasskeyEnrollment && (
          <AlertBanner
            tone="warning"
            title={isEn ? 'Account activation step required first' : 'يلزم إتمام خطوة تأمين الحساب أولاً'}
          >
            <p className="mb-3">
              {isEn
                ? 'Complete device security verification to finish activating your account, then you will return automatically to complete your instructor application.'
                : 'أتمّ خطوة تفعيل وحماية الحساب أولاً، وستعود تلقائياً لاستكمال نموذج التقديم كمدرب.'}
            </p>
            <Link href="/security/passkey-setup?next=%2Fapply-instructor">
              <Button variant="primary" size="sm">
                {isEn ? 'Complete Security Verification' : 'إتمام التفعيل والمتابعة للتقديم'}
              </Button>
            </Link>
          </AlertBanner>
        )}

        {/* Already approved Instructor */}
        {!authLoading && !loading && user && !requiresPasskeyEnrollment && (meData?.isAlreadyInstructor || hasSessionInstructor) && (
          <Card className="p-6 space-y-4">
            <AlertBanner
              tone="success"
              title={isEn ? 'You already have approved instructor access' : 'حسابك يمتلك صلاحيات المدرب المعتمدة بالفعل'}
            >
              <p className="mb-3">
                {isEn
                  ? 'Redirecting you directly to your Instructor Dashboard.'
                  : 'سيتم توجيهك الآن مباشرة إلى لوحة المدرب.'}
              </p>
              <Link href="/instructor">
                <Button variant="success" size="md">
                  {t('instructorApply.openInstructorBtn')}
                </Button>
              </Link>
            </AlertBanner>
          </Card>
        )}

        {/* Authenticated Applicant Workspace */}
        {!authLoading &&
          !loading &&
          user &&
          !requiresPasskeyEnrollment &&
          !(meData?.isAlreadyInstructor || hasSessionInstructor) && (
            <>
              {loadError && (
                <AlertBanner tone="danger">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{loadError}</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadMyApplication()}>
                      {t('common.retry')}
                    </Button>
                  </div>
                </AlertBanner>
              )}

              {/* Existing Account Summary Card */}
              <Card
                data-testid="apply-inst-account-card"
                className="p-5 sm:p-6 border-bosla-line bg-bosla-surface"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2">
                    <h2 className="text-base sm:text-lg font-bold text-bosla-ink flex items-center gap-2">
                      <UserCheck className="h-5 w-5 text-[#8CA2FF]" aria-hidden="true" />
                      {t('instructorApply.accountCardTitle')}
                    </h2>
                    <p className="text-sm sm:text-base font-semibold text-[#EEF0FF]">
                      <bdi>{meData?.user?.fullName || user.fullName}</bdi>
                    </p>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-[#C2C9EC]">
                      {(meData?.user?.phoneE164 || user.phoneE164) && (
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-[#8CA2FF]" aria-hidden="true" />
                          <bdi dir="ltr" className="font-mono tabular-nums">
                            {meData?.user?.phoneE164 || user.phoneE164}
                          </bdi>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 text-[#8CA2FF]" aria-hidden="true" />
                        <bdi dir="ltr">
                          {meData?.user?.email || user.email || (isEn ? 'No email added yet' : 'لم يُضف بريد إلكتروني بعد')}
                        </bdi>
                      </span>
                    </div>
                  </div>
                  <Link href="/student" data-testid="apply-inst-return-student">
                    <Button variant="outline" size="sm">
                      {t('instructorApply.returnStudentBtn')}
                    </Button>
                  </Link>
                </div>
              </Card>

              {/* State 1: PENDING */}
              {app?.status === 'PENDING' && (
                <Card
                  data-testid="apply-inst-pending-card"
                  className="p-6 sm:p-7 space-y-5 border-[#77E2B5]/35 bg-[#0C1444]"
                >
                  <AlertBanner tone="success" title={t('instructorApply.submittedSuccessTitle')}>
                    <p>{t('instructorApply.submittedSuccessDesc')}</p>
                  </AlertBanner>

                  <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                    <Badge tone="warning" data-testid="apply-inst-status-badge">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('instructorApply.statusPending')}
                    </Badge>
                    <span className="text-[#C2C9EC]">
                      {t('instructorApply.submittedAtLabel')}:{' '}
                      <strong className="text-bosla-ink tabular-nums">
                        {formatDateTime(app.submittedAt)}
                      </strong>
                    </span>
                  </div>

                  <div className="grid gap-4 pt-2">
                    {fieldDefinitions.map((f) => (
                      <div
                        key={f.key}
                        className="rounded-xl border border-[#8CA2FF]/18 bg-[#080F3A]/85 p-4 space-y-1.5"
                      >
                        <p className="text-xs font-bold text-[#8CA2FF] flex items-center gap-1.5">
                          {f.icon}
                          {f.label}
                        </p>
                        <p className="text-sm text-[#EEF0FF] whitespace-pre-wrap leading-relaxed">
                          {app[f.key]}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Link href="/student">
                      <Button variant="primary" size="md">
                        {t('instructorApply.returnStudentBtn')}
                      </Button>
                    </Link>
                  </div>
                </Card>
              )}

              {/* State 2: REJECTED Banner */}
              {app?.status === 'REJECTED' && (
                <AlertBanner
                  tone="danger"
                  title={t('instructorApply.rejectedTitle')}
                  data-testid="apply-inst-rejected-banner"
                >
                  <div className="space-y-2">
                    <p className="font-semibold text-bosla-ink whitespace-pre-wrap">
                      {app.rejectionReason}
                    </p>
                    {app.reviewedAt && (
                      <p className="text-xs text-[#C2C9EC]">
                        {t('instructorApply.reviewedAtLabel')}: {formatDateTime(app.reviewedAt)}
                      </p>
                    )}
                    <p className="text-xs text-[#D8CEFF]">
                      {t('instructorApply.rejectedEditHint')}
                    </p>
                  </div>
                </AlertBanner>
              )}

              {/* State 3: Editable Application Form (Initial or Resubmit after Rejection) */}
              {(!app || app.status === 'REJECTED') && (
                <Card className="p-6 sm:p-8 border-bosla-line bg-bosla-surface">
                  <form
                    onSubmit={handleSubmit}
                    noValidate
                    aria-labelledby="apply-inst-form-heading"
                    className="space-y-6"
                  >
                    <h2 id="apply-inst-form-heading" className="text-lg sm:text-xl font-bold text-bosla-ink">
                      {app?.status === 'REJECTED'
                        ? t('instructorApply.resubmitBtn')
                        : t('instructorApply.title')}
                    </h2>

                    {submitError && (
                      <AlertBanner tone="danger" data-testid="apply-inst-submit-error">
                        {submitError}
                      </AlertBanner>
                    )}

                    {fieldDefinitions.map((f, index) => {
                      const err = fieldErrors[f.key];
                      const hintId = `${f.id}-hint`;
                      const errId = `${f.id}-error`;
                      return (
                        <div key={f.key} className="flex flex-col gap-1.5">
                          <label
                            htmlFor={f.id}
                            className="text-sm sm:text-base font-bold text-bosla-ink flex items-center gap-2"
                          >
                            {f.icon}
                            <span>
                              {index + 1}. {f.label}
                            </span>
                            <span className="text-[#FF9CAA]" aria-hidden="true">
                              *
                            </span>
                          </label>
                          <p id={hintId} className="text-xs sm:text-sm text-[#A9B1E0]">
                            {f.hint}
                          </p>
                          <textarea
                            ref={(el) => {
                              fieldRefs.current[f.key] = el;
                            }}
                            id={f.id}
                            name={f.key}
                            rows={4}
                            required
                            minLength={INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength}
                            maxLength={INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength}
                            value={values[f.key]}
                            onChange={(e) => handleFieldChange(f.key, e.target.value)}
                            onBlur={() => handleFieldBlur(f.key)}
                            placeholder={f.placeholder}
                            aria-invalid={err ? 'true' : 'false'}
                            aria-describedby={err ? `${hintId} ${errId}` : hintId}
                            className={`${textareaClassName} text-[max(1rem,1em)] ${
                              err ? 'border-[#FF9CAA] focus:border-[#FF9CAA]' : ''
                            }`}
                          />
                          {err && (
                            <p
                              id={errId}
                              role="alert"
                              data-testid={`err-${f.key}`}
                              className="text-xs sm:text-sm font-semibold text-[#FF9CAA] flex items-center gap-1.5"
                            >
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{err}</span>
                            </p>
                          )}
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <Link href="/student">
                        <Button type="button" variant="outline" size="md">
                          {t('instructorApply.returnStudentBtn')}
                        </Button>
                      </Link>
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        disabled={submitting}
                        data-testid="apply-inst-submit-btn"
                        className="min-h-[48px]"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {submitting
                          ? t('instructorApply.submittingBtn')
                          : app?.status === 'REJECTED'
                            ? t('instructorApply.resubmitBtn')
                            : t('instructorApply.submitBtn')}
                      </Button>
                    </div>
                  </form>
                </Card>
              )}

              {/* Decision & Submission History */}
              {app && app.decisions.length > 0 && (
                <Card
                  data-testid="apply-inst-history-card"
                  className="p-5 sm:p-6 border-[#8CA2FF]/18 bg-[#0B1440]/85 space-y-3"
                >
                  <h3 className="text-sm sm:text-base font-bold text-bosla-ink flex items-center gap-2">
                    <Award className="h-4 w-4 text-[#8CA2FF]" aria-hidden="true" />
                    {t('instructorApply.historyTitle')}
                  </h3>
                  <ul className="space-y-2.5 text-xs sm:text-sm">
                    {app.decisions.map((d) => (
                      <li
                        key={d.id}
                        className="rounded-xl border border-[#8CA2FF]/16 bg-[#080F3A]/80 px-3.5 py-2.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-bosla-ink">
                            {d.action === 'SUBMITTED'
                              ? isEn
                                ? 'Initial Submission'
                                : 'تقديم الطلب الأول'
                              : d.action === 'RESUBMITTED'
                                ? isEn
                                  ? 'Edited & Resubmitted'
                                  : 'تعديل وإعادة التقديم'
                                : d.action === 'APPROVED'
                                  ? isEn
                                    ? 'Approved by Super Admin'
                                    : 'تمت الموافقة من المدير الأعلى'
                                  : isEn
                                    ? 'Declined by Super Admin'
                                    : 'تم الرفض من المدير الأعلى'}
                          </span>
                          <span className="text-[#A9B1E0] tabular-nums">
                            {formatDateTime(d.createdAt)}
                          </span>
                        </div>
                        {d.reason && (
                          <p className="text-[#FF9CAA] whitespace-pre-wrap">
                            {isEn ? 'Reason: ' : 'السبب: '}
                            {d.reason}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}
      </section>
    </div>
  );
}
