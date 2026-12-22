'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CreditCard,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
  UserPlus,
  ArrowRight,
} from 'lucide-react';
import { apiFetch, uploadCourseImage } from '@/lib/api';
import {
  ALL_ASSIGNABLE_ROLES,
  getDefaultDashboardForUser,
  getIntervalLabel,
  getRoleBadgeTone,
  getRoleLabel,
  getUserStatusMeta,
} from '@/lib/labels';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  PasswordInput,
  inputClassName,
} from '@/components/ui/primitives';

export function AdminCreateUserModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}) {
  const { pushToast } = useAuth();
  const { isEn } = useI18n();
  const [fullName, setFullName] = useState('');
  const [avatar, setAvatar] = useState<string | null | undefined>();
  const [showOnHomepage, setShowOnHomepage] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<string>('STUDENT');
  const [extraRoles, setExtraRoles] = useState<string[]>([]);
  const [status, setStatus] = useState<'ACTIVE' | 'ENROLLMENT_PENDING'>('ACTIVE');
  const [headlineAr, setHeadlineAr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleCreateExtraRole = (rc: string) => {
    setExtraRoles((prev) =>
      prev.includes(rc) ? prev.filter((x) => x !== rc) : [...prev, rc],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setSubmitting(true);
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          avatarUrl: avatar,
          ...(role === 'INSTRUCTOR' || extraRoles.includes('INSTRUCTOR') ? { showOnHomepage } : {}),
          phoneNumber: phoneNumber.trim(),
          countryCode: '+20',
          email: email.trim() || undefined,
          password,
          role,
          extraRoles: extraRoles.filter((r) => r !== role),
          status,
          headlineAr: headlineAr.trim() || undefined,
        }),
      });
      pushToast(
        isEn
          ? 'Account created and roles/dashboard assigned successfully'
          : 'تم إنشاء الحساب وتعيين الأدوار ولوحة التحكم بنجاح',
        'success',
      );
      setFullName('');
      setPhoneNumber('');
      setEmail('');
      setPassword('');
      setExtraRoles([]);
      setHeadlineAr('');
      onClose();
      await onCreated();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to create account' : 'تعذر إنشاء الحساب'),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedRoleMeta = ALL_ASSIGNABLE_ROLES.find((r) => r.code === role);

  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={
        isEn
          ? 'Create New User Account & Assign Roles (RBAC)'
          : 'إنشاء حساب مستخدم جديد وتخصيص الأدوار (RBAC)'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <InstructorPhoto value={avatar} onChange={setAvatar} busy={uploading} setBusy={setUploading}
            visible={showOnHomepage} setVisible={setShowOnHomepage} instructor={role === 'INSTRUCTOR' || extraRoles.includes('INSTRUCTOR')} />
          <Field id="cu-name" label={isEn ? 'Full Name' : 'الاسم الكامل'} required>
            <TextInput
              id="cu-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </Field>
          <Field id="cu-phone" label={isEn ? 'Mobile Phone Number' : 'رقم الهاتف المحمول'} required>
            <TextInput
              id="cu-phone"
              dir="ltr"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="01012345678"
              required
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="cu-role" label={isEn ? 'Primary Role' : 'الدور الأساسي (Primary Role)'}>
            <select
              id="cu-role"
              className={inputClassName}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {ALL_ASSIGNABLE_ROLES.map((r) => (
                <option key={r.code} value={r.code}>
                  {isEn ? r.labelEn : r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field id="cu-status" label={isEn ? 'Account Status' : 'حالة الحساب'}>
            <select
              id="cu-status"
              className={inputClassName}
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
            >
              <option value="ACTIVE">{isEn ? 'Active Immediately' : 'مفعّل فوري'}</option>
              <option value="ENROLLMENT_PENDING">
                {isEn ? 'Pending Activation' : 'بانتظار التفعيل'}
              </option>
            </select>
          </Field>
          <Field id="cu-email" label={isEn ? 'Email (optional)' : 'البريد (اختياري)'}>
            <TextInput
              id="cu-email"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
        </div>

        {selectedRoleMeta && (
          <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs space-y-1">
            <p className="font-extrabold text-[#8CA2FF]">
              {isEn
                ? `Assigned role dashboard: ${selectedRoleMeta.portalLabelEn} (${selectedRoleMeta.portalHref})`
                : `لوحة التحكم المخصصة للدور: ${selectedRoleMeta.portalLabel} (${selectedRoleMeta.portalHref})`}
            </p>
            <p className="text-[#A9B1E0]">
              {isEn ? selectedRoleMeta.descriptionEn : selectedRoleMeta.descriptionAr}
            </p>
          </div>
        )}

        <Field
          id="cu-extra-roles"
          label={
            isEn
              ? 'Additional Compatible Roles (Multi-Role RBAC — optional)'
              : 'أدوار إضافية متوافقة (Multi-Role RBAC — اختياري)'
          }
        >
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#22307A] bg-[#0B1440] p-2.5">
            {ALL_ASSIGNABLE_ROLES.filter((r) => r.code !== role).map((r) => {
              const active = extraRoles.includes(r.code);
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => toggleCreateExtraRole(r.code)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    active
                      ? 'bg-[#7C95FF] text-[#070D2B] font-extrabold'
                      : 'border border-[#22307A] bg-[#0F1A4A] text-[#A9B1E0] hover:text-[#EEF0FF]'
                  }`}
                >
                  {active ? '✓ ' : '+ '}{isEn ? r.labelEn : r.label}
                </button>
              );
            })}
          </div>
        </Field>

        <Field id="cu-head" label={isEn ? 'Specialty or Job Title' : 'التخصص أو المسمى الوظيفي'}>
          <TextInput
            id="cu-head"
            value={headlineAr}
            onChange={(e) => setHeadlineAr(e.target.value)}
            placeholder={
              isEn
                ? 'e.g. Veterinarian — Broiler Farms'
                : 'مثال: طبيب بيطري — مزارع التسمين'
            }
          />
        </Field>

        <Field
          id="cu-pass"
          label={isEn ? 'Password (at least 8 characters)' : 'كلمة المرور (8 أحرف على الأقل)'}
          required
        >
          <PasswordInput
            id="cu-pass"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>

        <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
          <UserPlus className="h-4 w-4" />
          {submitting
            ? isEn
              ? 'Creating...'
              : 'جاري الإنشاء...'
            : isEn
              ? 'Create Account'
              : 'إنشاء الحساب'}
        </Button>
      </form>
    </NativeModal>
  );
}

/**
 * Full 360-degree Inline User Management Panel (No Popups):
 * Edit identity/role/status, reset password, revoke active sessions,
 * grant/extend/cancel subscriptions, grant direct course enrollment, and issue certificates.
 */
export function AdminUserDetailPanel({
  userId,
  currentAdminId,
  plans,
  courses,
  paths,
  diplomas,
  onClose,
  onGlobalRefresh,
}: {
  userId: string;
  currentAdminId?: string;
  plans: any[];
  courses: any[];
  paths: any[];
  diplomas: any[];
  onClose: () => void;
  onGlobalRefresh: () => Promise<void> | void;
}) {
  const { pushToast } = useAuth();
  const { isEn, locale, pick, formatDate, formatEgp, formatNumber } = useI18n();
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;
  const [details, setDetails] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  // Editable Profile State
  const [fullName, setFullName] = useState('');
  const [avatar, setAvatar] = useState<string | null | undefined>();
  const [showOnHomepage, setShowOnHomepage] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [role, setRole] = useState<string>('STUDENT');
  const [extraRoles, setExtraRoles] = useState<string[]>([]);
  const [status, setStatus] = useState<'ENROLLMENT_PENDING' | 'ACTIVE' | 'LOCKED' | 'SUSPENDED'>('ACTIVE');
  const [headlineAr, setHeadlineAr] = useState('');
  const [bioAr, setBioAr] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Quick Overrides State
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantDays, setGrantDays] = useState('');
  const [grantCourseId, setGrantCourseId] = useState('');
  const [certTargetType, setCertTargetType] = useState<'COURSE' | 'LEARNING_PATH' | 'DIPLOMA'>('COURSE');
  const [certKind, setCertKind] = useState<'ATTENDANCE_COMPLETION' | 'COMPETENCY' | 'ACCREDITED_PROGRAM'>('ATTENDANCE_COMPLETION');
  const [certTargetId, setCertTargetId] = useState('');

  const loadDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>(`/admin/users/${userId}/details`);
      setDetails(res);
      setAvatar(res.avatarUrl || null);
      setShowOnHomepage(res.instructorProfile?.showOnHomepage !== false);
      setFullName(res.fullName || '');
      setEmail(res.email || '');
      setPhoneNumber(res.phoneE164 || '');
      setRole(res.role || 'STUDENT');
      const assigned = Array.isArray(res.assignedUserRoles)
        ? res.assignedUserRoles.map((a: any) => a.role?.code).filter((c: any) => c && c !== res.role)
        : [];
      setExtraRoles(assigned);
      setStatus(res.status || 'ACTIVE');
      setHeadlineAr(res.headlineAr || '');
      setBioAr(res.bioAr || '');
      setNewPassword('');
    } catch (err: any) {
      pushToast(
        err?.message || (isEnRef.current ? 'Unable to load user profile' : 'تعذر تحميل ملف المستخدم'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [userId, pushToast]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    if (!grantPlanId && plans.length > 0) setGrantPlanId(plans[0].id);
    if (!grantCourseId && courses.length > 0) setGrantCourseId(courses[0].id);
  }, [plans, courses, grantPlanId, grantCourseId]);

  useEffect(() => {
    if (certTargetType === 'COURSE' && courses.length > 0) setCertTargetId(courses[0].id);
    else if (certTargetType === 'LEARNING_PATH' && paths.length > 0) setCertTargetId(paths[0].id);
    else if (certTargetType === 'DIPLOMA' && diplomas.length > 0) setCertTargetId(diplomas[0].id);
    else setCertTargetId('');
  }, [certTargetType, courses, paths, diplomas]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    setSavingProfile(true);
    try {
      await apiFetch(`/admin/users/${userId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          avatarUrl: avatar,
          ...(role === 'INSTRUCTOR' || extraRoles.includes('INSTRUCTOR') ? { showOnHomepage } : {}),
          email: email.trim() || null,
          phoneNumber: phoneNumber.trim() || undefined,
          countryCode: '+20',
          role,
          extraRoles: extraRoles.filter((r) => r !== role),
          status,
          headlineAr: headlineAr.trim() || null,
          bioAr: bioAr.trim() || null,
          ...(newPassword.trim() ? { newPassword: newPassword.trim() } : {}),
        }),
      });
      pushToast(
        newPassword.trim()
          ? isEn
            ? 'Profile updated and new password set successfully'
            : 'تم تحديث البيانات وتعيين كلمة المرور الجديدة بنجاح'
          : isEn
            ? 'Account profile updated successfully'
            : 'تم تحديث بيانات الحساب بنجاح',
        'success',
      );
      await Promise.all([loadDetails(), onGlobalRefresh()]);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save changes' : 'تعذر حفظ التعديلات'),
        'error',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRevokeSessions = async () => {
    try {
      const res = await apiFetch<{ revokedCount: number }>(
        `/admin/users/${userId}/revoke-sessions`,
        { method: 'POST' },
      );
      pushToast(
        isEn
          ? `Successfully terminated ${formatNumber(res.revokedCount)} active sessions`
          : `تم إنهاء ${res.revokedCount} جلسة نشطة بنجاح`,
        'success',
      );
      await loadDetails();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to terminate sessions' : 'تعذر إنهاء الجلسات'),
        'error',
      );
    }
  };

  const handleGrantSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantPlanId) return;
    try {
      await apiFetch('/admin/subscriptions/grant', {
        method: 'POST',
        body: JSON.stringify({
          userId,
          planId: grantPlanId,
          durationDays: grantDays ? Number(grantDays) : undefined,
        }),
      });
      pushToast(
        isEn
          ? 'Subscription granted and activated immediately'
          : 'تم منح الاشتراك وتفعيله للطالب فوراً',
        'success',
      );
      await Promise.all([loadDetails(), onGlobalRefresh()]);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to grant subscription' : 'تعذر منح الاشتراك'),
        'error',
      );
    }
  };

  const handleSubAction = async (
    subId: string,
    nextStatus: 'ACTIVE' | 'CANCELLED' | 'EXPIRED',
    extendDays?: number,
  ) => {
    try {
      await apiFetch(`/admin/subscriptions/${subId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, ...(extendDays ? { extendDays } : {}) }),
      });
      pushToast(isEn ? 'Subscription status updated' : 'تم تحديث حالة الاشتراك', 'success');
      await Promise.all([loadDetails(), onGlobalRefresh()]);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to update subscription' : 'تعذر تحديث الاشتراك'),
        'error',
      );
    }
  };

  const handleGrantEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantCourseId) return;
    try {
      await apiFetch('/admin/enrollments/grant', {
        method: 'POST',
        body: JSON.stringify({ userId, courseId: grantCourseId }),
      });
      pushToast(
        isEn ? 'Direct course access granted' : 'تم منح حق الوصول المباشر للكورس',
        'success',
      );
      await loadDetails();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to grant enrollment' : 'تعذر منح التسجيل'),
        'error',
      );
    }
  };

  const handleRevokeEnrollment = async (courseId: string) => {
    try {
      await apiFetch(`/admin/enrollments/${userId}/${courseId}`, { method: 'DELETE' });
      pushToast(
        isEn ? 'Direct course enrollment revoked' : 'تم سحب التسجيل المباشر من الكورس',
        'info',
      );
      await loadDetails();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to revoke enrollment' : 'تعذر السحب'),
        'error',
      );
    }
  };

  const handleIssueCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certTargetId) return;
    try {
      await apiFetch('/admin/certificates/issue', {
        method: 'POST',
        body: JSON.stringify({
          userId,
          kind: certKind,
          targetType: certTargetType,
          courseId: certTargetType === 'COURSE' ? certTargetId : undefined,
          learningPathId: certTargetType === 'LEARNING_PATH' ? certTargetId : undefined,
          diplomaId: certTargetType === 'DIPLOMA' ? certTargetId : undefined,
        }),
      });
      pushToast(
        isEn
          ? 'Certificate issued and added to user account'
          : 'تم إصدار الشهادة وإضافتها لحساب المستخدم بنجاح',
        'success',
      );
      await Promise.all([loadDetails(), onGlobalRefresh()]);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to issue certificate' : 'تعذر إصدار الشهادة'),
        'error',
      );
    }
  };

  if (loading || !details) {
    return (
      <Card className="p-8 text-center text-sm font-bold text-[#A9B1E0]">
        {isEn
          ? 'Loading comprehensive user control profile...'
          : 'جاري تحميل ملف التحكم الشامل للحساب...'}
      </Card>
    );
  }

  const uMeta = getUserStatusMeta(details.status, locale);
  const activeSessionsCount = (details.sessions || []).filter((s: any) => !s.revokedAt && Date.parse(s.expiresAt) > Date.now()).length;

  return (
    <section
      aria-label={isEn ? 'Comprehensive user account management' : 'إدارة شاملة لحساب المستخدم'}
      className="space-y-6"
    >
      <Card className="p-5 border-[#8CA2FF]/40 bg-[#0F1A4A]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              <ArrowRight className="h-4 w-4" />
              {isEn ? 'Back to Users List' : 'العودة لقائمة المستخدمين'}
            </Button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-extrabold text-[#EEF0FF]">{details.fullName}</h2>
                <Badge tone={getRoleBadgeTone(details.role)}>
                  {getRoleLabel(details.role, locale)}
                </Badge>
                {(details.assignedUserRoles || [])
                  .map((a: any) => a.role?.code)
                  .filter((c: any) => c && c !== details.role)
                  .map((c: string) => (
                    <Badge key={c} tone="info">+ {getRoleLabel(c, locale)}</Badge>
                  ))}
                <Badge tone={uMeta.tone}>{uMeta.label}</Badge>
              </div>
              <p className="text-xs text-[#A9B1E0] mt-0.5">
                <span dir="ltr">{details.phoneE164 || details.email}</span> •{' '}
                {isEn
                  ? `Active sessions: ${formatNumber(activeSessionsCount)} • Completed lessons: ${formatNumber(details._count?.lessonProgress ?? 0)} • Quizzes: ${formatNumber(details._count?.quizAttempts ?? 0)}`
                  : `الجلسات النشطة: ${activeSessionsCount} • الدروس المنجزة: ${details._count?.lessonProgress ?? 0} • الاختبارات: ${details._count?.quizAttempts ?? 0}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void loadDetails()}>
              <RefreshCw className="h-4 w-4" />
              {isEn ? 'Refresh' : 'تحديث'}
            </Button>
            {userId !== currentAdminId && (
              <Button variant="danger" size="sm" onClick={handleRevokeSessions}>
                <LogOut className="h-4 w-4" />
                {isEn
                  ? `Force Sign Out All Devices (${formatNumber(activeSessionsCount)})`
                  : `تسجيل خروج قسري لكل الأجهزة (${activeSessionsCount})`}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {details.failedLoginAttempts > 0 && (
        <AlertBanner tone="warning">
          {isEn
            ? `${formatNumber(details.failedLoginAttempts)} failed sign-in attempts recorded for this account. You can reset access by setting status to Active or assigning a new password.`
            : `تم تسجيل ${details.failedLoginAttempts} محاولات دخول فاشلة لهذا الحساب. يمكنك إعادة ضبطه بتفعيل الحالة أو تعيين كلمة مرور جديدة.`}
        </AlertBanner>
      )}

      <div className="grid gap-6 xl:grid-cols-12 items-start">
        {/* Column 1: Profile & Security Credentials */}
        <Card className="p-6 xl:col-span-6 space-y-4">
          <h3 className="text-base font-extrabold text-[#EEF0FF] border-b border-[#22307A] pb-3 flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#8CA2FF]" />
            {isEn ? 'Identity, Security & Password' : 'الهوية والأمان وكلمة المرور'}
          </h3>
          <form onSubmit={handleSaveProfile} className="space-y-3.5">
            <InstructorPhoto value={avatar} onChange={setAvatar} busy={uploading} setBusy={setUploading}
              visible={showOnHomepage} setVisible={setShowOnHomepage} instructor={role === 'INSTRUCTOR' || extraRoles.includes('INSTRUCTOR')} />
            <Field id="ud-name" label={isEn ? 'Full Name' : 'الاسم الكامل'} required>
              <TextInput
                id="ud-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="ud-phone" label={isEn ? 'Phone Number' : 'رقم الهاتف'}>
                <TextInput
                  id="ud-phone"
                  dir="ltr"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </Field>
              <Field id="ud-email" label={isEn ? 'Email Address' : 'البريد الإلكتروني'}>
                <TextInput
                  id="ud-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="ud-role" label={isEn ? 'Primary Role & Dashboard' : 'الدور الأساسي ولوحة التحكم'}>
                <select
                  id="ud-role"
                  className={inputClassName}
                  value={role}
                  disabled={userId === currentAdminId}
                  onChange={(e) => setRole(e.target.value)}
                >
                  {ALL_ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.code} value={r.code}>
                      {isEn ? r.labelEn : r.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="ud-status" label={isEn ? 'Account Status' : 'حالة الحساب'}>
                <select
                  id="ud-status"
                  className={inputClassName}
                  value={status}
                  disabled={userId === currentAdminId}
                  onChange={(e) => setStatus(e.target.value as any)}
                >
                  <option value="ACTIVE">{isEn ? 'Active' : 'نشط'}</option>
                  <option value="ENROLLMENT_PENDING">
                    {isEn ? 'Pending Activation' : 'بانتظار التفعيل'}
                  </option>
                  <option value="LOCKED">{isEn ? 'Temporarily Locked' : 'مقفل مؤقتاً'}</option>
                  <option value="SUSPENDED">{isEn ? 'Suspended' : 'موقوف'}</option>
                </select>
              </Field>
            </div>

            {(() => {
              const dashInfo = getDefaultDashboardForUser({ role, roles: extraRoles }, locale);
              const roleMeta = ALL_ASSIGNABLE_ROLES.find((r) => r.code === role);
              return (
                <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs space-y-1">
                  <p className="font-extrabold text-[#8CA2FF]">
                    {isEn
                      ? `Assigned user dashboard: ${dashInfo.label} (${dashInfo.href})`
                      : `لوحة التحكم المعتمدة لهذا المستخدم: ${dashInfo.label} (${dashInfo.href})`}
                  </p>
                  <p className="text-[#A9B1E0]">
                    {isEn
                      ? roleMeta?.descriptionEn || dashInfo.portalSubtitleAr
                      : roleMeta?.descriptionAr || dashInfo.portalSubtitleAr}
                  </p>
                  {details.sellerAccount?.codes?.length > 0 && (
                    <p className="text-emerald-300 font-bold">
                      {isEn
                        ? `Active seller code: ${details.sellerAccount.codes.map((c: any) => c.code).join(', ')}`
                        : `كود البائع الفعّال: ${details.sellerAccount.codes.map((c: any) => c.code).join('، ')}`}
                    </p>
                  )}
                </div>
              );
            })()}

            <Field
              id="ud-extra-roles"
              label={
                isEn
                  ? 'Additional Compatible Roles (Multi-Role RBAC)'
                  : 'الأدوار الإضافية المتوافقة (Multi-Role RBAC)'
              }
            >
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#22307A] bg-[#0B1440] p-2.5">
                {ALL_ASSIGNABLE_ROLES.filter((r) => r.code !== role).map((r) => {
                  const active = extraRoles.includes(r.code);
                  return (
                    <button
                      key={r.code}
                      type="button"
                      disabled={userId === currentAdminId}
                      onClick={() =>
                        setExtraRoles((prev) =>
                          prev.includes(r.code) ? prev.filter((x) => x !== r.code) : [...prev, r.code],
                        )
                      }
                      className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'border border-[#7C95FF] bg-[#142263] text-[#EEF0FF]'
                          : 'border border-[#8CA2FF]/18 bg-[#09123A] text-[#A9B1E0] hover:border-[#8CA2FF]/40 hover:text-[#EEF0FF]'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}{isEn ? r.labelEn : r.label}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field id="ud-head" label={isEn ? 'Job Title / Specialty' : 'المسمى الوظيفي / التخصص'}>
              <TextInput
                id="ud-head"
                value={headlineAr}
                onChange={(e) => setHeadlineAr(e.target.value)}
              />
            </Field>
            <Field id="ud-bio" label={isEn ? 'Bio' : 'النبذة التعريفية'}>
              <textarea
                id="ud-bio"
                rows={2}
                className={inputClassName}
                value={bioAr}
                onChange={(e) => setBioAr(e.target.value)}
              />
            </Field>
            <Field
              id="ud-newpass"
              label={
                isEn
                  ? 'Set New Password (leave blank to keep current)'
                  : 'تعيين كلمة مرور جديدة (اتركه فارغاً للإبقاء على الحالية)'
              }
            >
              <PasswordInput
                id="ud-newpass"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={
                  isEn ? 'At least 8 characters when changing' : '8 أحرف على الأقل عند التغيير'
                }
              />
            </Field>
            <Button type="submit" variant="primary" className="w-full" disabled={savingProfile}>
              <Save className="h-4 w-4" />
              {savingProfile
                ? isEn
                  ? 'Saving...'
                  : 'جاري الحفظ...'
                : isEn
                  ? 'Save Account & Security Changes'
                  : 'حفظ تعديلات الحساب والأمان'}
            </Button>
          </form>
        </Card>

        {/* Column 2: Subscriptions, Course Access & Certificates */}
        <div className="space-y-6 xl:col-span-6">
          {/* Subscriptions Control */}
          <Card className="p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-[#8CA2FF]" />
              {isEn
                ? `Subscriptions & Plans (${formatNumber(details.subscriptions?.length ?? 0)})`
                : `الاشتراكات والباقات (${details.subscriptions?.length ?? 0})`}
            </h3>

            <form onSubmit={handleGrantSubscription} className="grid gap-2.5 sm:grid-cols-12 items-end">
              <div className="sm:col-span-6">
                <Field
                  id="gs-plan"
                  label={isEn ? 'Grant Free / Manual Subscription' : 'منح اشتراك مجاني / يدوي'}
                >
                  <select
                    id="gs-plan"
                    className={inputClassName}
                    value={grantPlanId}
                    onChange={(e) => setGrantPlanId(e.target.value)}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isEn ? pick(p, 'name').text || p.nameAr : p.nameAr} (
                        {getIntervalLabel(p.interval, locale)} — {formatEgp(p.priceCents)})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Field id="gs-days" label={isEn ? 'Duration (days)' : 'المدة (أيام)'}>
                  <TextInput
                    id="gs-days"
                    type="number"
                    min={1}
                    max={1825}
                    dir="ltr"
                    placeholder={isEn ? 'Use plan duration' : 'مدة الباقة تلقائيًا'}
                    value={grantDays}
                    onChange={(e) => setGrantDays(e.target.value)}
                  />
                </Field>
              </div>
              <div className="sm:col-span-3">
                <Button type="submit" variant="primary" size="sm" className="w-full">
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Grant Now' : 'منح الآن'}
                </Button>
              </div>
            </form>

            {(details.subscriptions || []).length > 0 && (
              <div className="space-y-2 text-xs">
                {details.subscriptions.map((sub: any) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3"
                  >
                    <div>
                      <p className="font-extrabold text-[#EEF0FF]">
                        {isEn ? pick(sub.plan, 'name').text || sub.plan?.nameAr : sub.plan?.nameAr}
                      </p>
                      <p className="text-[#A9B1E0] tabular-nums">
                        {isEn ? 'Expires:' : 'ينتهي:'} {formatDate(sub.currentPeriodEnd)} •{' '}
                        <span className="font-bold">{sub.status}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleSubAction(sub.id, 'ACTIVE', 30)}
                      >
                        {isEn ? 'Extend +30 Days' : 'تمديد +30 يوم'}
                      </Button>
                      {sub.status !== 'CANCELLED' && (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={() => void handleSubAction(sub.id, 'CANCELLED')}
                        >
                          {isEn ? 'Cancel' : 'إلغاء'}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Direct Course Enrollments */}
          <Card className="p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#8CA2FF]" />
              {isEn
                ? `Direct Course Access (${formatNumber(details.courseEnrollments?.length ?? 0)})`
                : `الوصول المباشر للكورسات (${details.courseEnrollments?.length ?? 0})`}
            </h3>
            <form onSubmit={handleGrantEnrollment} className="flex flex-wrap gap-2">
              <select
                aria-label={isEn ? 'Select course to grant access' : 'اختيار كورس لمنح الوصول'}
                className={`${inputClassName} flex-1 min-w-[200px]`}
                value={grantCourseId}
                onChange={(e) => setGrantCourseId(e.target.value)}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isEn
                      ? pick(c.publishedVersion || c.draftVersion, 'title').text ||
                        c.publishedVersion?.titleAr ||
                        c.draftVersion?.titleAr ||
                        c.slug
                      : c.publishedVersion?.titleAr || c.draftVersion?.titleAr || c.slug}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="outline" size="sm">
                <Plus className="h-4 w-4" />
                {isEn ? 'Unlock Course for User' : 'فتح الكورس للمستخدم'}
              </Button>
            </form>

            {(details.courseEnrollments || []).length > 0 && (
              <div className="space-y-2 text-xs max-h-48 overflow-y-auto">
                {details.courseEnrollments.map((enr: any) => (
                  <div
                    key={enr.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] px-3 py-2"
                  >
                    <div>
                      <p className="font-bold text-[#EEF0FF]">
                        {isEn
                          ? pick(
                              enr.course?.publishedVersion || enr.course?.draftVersion,
                              'title',
                            ).text ||
                            enr.course?.publishedVersion?.titleAr ||
                            enr.course?.draftVersion?.titleAr ||
                            enr.course?.slug
                          : enr.course?.publishedVersion?.titleAr ||
                            enr.course?.draftVersion?.titleAr ||
                            enr.course?.slug}
                      </p>
                      <p className="text-[#A9B1E0]">
                        {isEn ? `Source: ${enr.source}` : `المصدر: ${enr.source}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRevokeEnrollment(enr.courseId)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#FF9CAA]" />
                      {isEn ? 'Revoke' : 'سحب'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Direct Certificate Issuance & Sessions */}
          <Card className="p-6 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF] flex items-center gap-2">
              <Award className="h-4 w-4 text-[#F5B94A]" />
              {isEn
                ? `Direct Certificate Issuance (${formatNumber(details.certificates?.length ?? 0)})`
                : `إصدار شهادة إتمام مباشرة (${details.certificates?.length ?? 0})`}
            </h3>
            <form onSubmit={handleIssueCert} className="grid gap-2 sm:grid-cols-12">
              <select
                aria-label={isEn ? 'Certificate tier' : 'فئة الشهادة'}
                className={`${inputClassName} sm:col-span-3`}
                value={certKind}
                onChange={(e) => setCertKind(e.target.value as any)}
              >
                <option value="ATTENDANCE_COMPLETION">
                  {isEn ? 'Completion Certificate (Attendance)' : 'شهادة إتمام (حضور)'}
                </option>
                <option value="COMPETENCY">
                  {isEn
                    ? 'Professional Training & Competency'
                    : 'شهادة تدريب مهني وكفاءة'}
                </option>
                <option value="ACCREDITED_PROGRAM">
                  {isEn ? 'Accredited Program Certificate' : 'شهادة برنامج معتمد'}
                </option>
              </select>
              <select
                aria-label={isEn ? 'Certificate target type' : 'نوع الشهادة'}
                className={`${inputClassName} sm:col-span-3`}
                value={certTargetType}
                onChange={(e) => setCertTargetType(e.target.value as any)}
              >
                <option value="COURSE">{isEn ? 'Course' : 'كورس'}</option>
                <option value="LEARNING_PATH">{isEn ? 'Learning Path' : 'مسار'}</option>
                <option value="DIPLOMA">{isEn ? 'Diploma' : 'دبلومة'}</option>
              </select>
              <select
                aria-label={isEn ? 'Target program for certificate' : 'الجهة التعليمية للشهادة'}
                className={`${inputClassName} sm:col-span-4`}
                value={certTargetId}
                onChange={(e) => setCertTargetId(e.target.value)}
              >
                {certTargetType === 'COURSE' &&
                  courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isEn
                        ? pick(c.publishedVersion || c.draftVersion, 'title').text ||
                          c.publishedVersion?.titleAr ||
                          c.draftVersion?.titleAr ||
                          c.slug
                        : c.publishedVersion?.titleAr || c.draftVersion?.titleAr || c.slug}
                    </option>
                  ))}
                {certTargetType === 'LEARNING_PATH' &&
                  paths.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isEn ? pick(p, 'title').text || p.titleAr : p.titleAr}
                    </option>
                  ))}
                {certTargetType === 'DIPLOMA' &&
                  diplomas.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isEn ? pick(d, 'title').text || d.titleAr : d.titleAr}
                    </option>
                  ))}
              </select>
              <Button type="submit" variant="gold" size="sm" className="sm:col-span-2">
                {isEn ? 'Issue Certificate' : 'إصدار الشهادة'}
              </Button>
            </form>

            {(details.sessions || []).length > 0 && (
              <div className="pt-2 border-t border-[#22307A] space-y-2 text-xs">
                <p className="font-bold text-[#A9B1E0] flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#8CA2FF]" />
                  {isEn
                    ? `Recent Sessions (${formatNumber(details.sessions.length)})`
                    : `أحدث الجلسات (${details.sessions.length})`}
                </p>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {details.sessions.slice(0, 6).map((s: any) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#22307A] bg-[#0B1440] px-3 py-1.5"
                    >
                      <span dir="ltr" className="truncate max-w-[260px] text-[#A9B1E0]">
                        {s.ipAddress || (isEn ? 'Unrecorded IP' : 'IP غير مسجل')} •{' '}
                        {(s.userAgent || '').slice(0, 36)}
                      </span>
                      <Badge tone={s.revokedAt ? 'danger' : 'success'}>
                        {s.revokedAt ? (isEn ? 'Ended' : 'منتهية') : isEn ? 'Active' : 'نشطة'}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}

function InstructorPhoto({ value, onChange, busy, setBusy, visible, setVisible, instructor }: {
  value?: string | null; onChange: (url: string | null) => void; busy: boolean;
  setBusy: (busy: boolean) => void; visible: boolean; setVisible: (v: boolean) => void; instructor: boolean;
}) {
  const { isEn } = useI18n();
  const { pushToast } = useAuth();
  return <div className="col-span-full flex flex-wrap items-center gap-3">
    {value && <img src={value} alt="" className="size-14 rounded-full object-cover" />}
    <label className="grid min-w-0 gap-1 text-sm">
      {busy ? (isEn ? 'Uploading…' : 'جارٍ رفع الصورة…') : (isEn ? 'Profile photo · up to 10 MB' : 'صورة الحساب · حتى ١٠ ميجابايت')}
      <input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp,image/gif" className="min-w-0 max-w-full"
        onChange={async e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file) return;
          if (file.size > 10485760 || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
            pushToast(isEn ? 'Choose a supported image up to 10 MB.' : 'اختر صورة JPG أو PNG أو WebP أو GIF حتى ١٠ ميجابايت.', 'error');
            return;
          }
          setBusy(true);
          try {
            onChange((await uploadCourseImage(file)).url);
            pushToast(isEn ? 'Uploaded' : 'تم الرفع', 'success');
          }
          catch { pushToast(isEn ? 'Image upload failed' : 'تعذر رفع الصورة', 'error'); }
          finally { setBusy(false); }
        }} />
    </label>
    {value && <button type="button" disabled={busy} onClick={() => onChange(null)}>{isEn ? 'Remove photo' : 'إزالة الصورة'}</button>}
    {instructor && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} />
      {isEn ? 'Show in instructor directory and homepage' : 'إظهار المدرب في الرئيسية وصفحة المدربين'}
    </label>}
  </div>;
}
