'use client';
import { editorCourseTitle } from '@/lib/course-title';
import { QuickEdit } from '@/components/instructor/QuickEdit';

import { DeskLinks, QuickPanel, RemovedCourses, ViewOptions, type Preview } from './DeskTools';
import { DeleteCourseButton } from '@/components/ui/ConfirmRemoval';

import { TextInput } from '@/components/ui/FormControls';
import { DataTable, DataTableEmptyRow } from '@/components/ui/DataTable';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Archive,
  BookOpen,
  BookPlus,
  CalendarClock,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  FileEdit,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
  Trash2,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { slugifyTitle } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { ReportExport } from './ReportExport';
import {
  ALL_ASSIGNABLE_ROLES,
  getCourseStatusMeta,
  getDefaultDashboardForUser,
  getDifficultyLabel,
  getIntervalLabel,
  getPaymentStatusMeta,
  getRecoveryStatusMeta,
  getRoleBadgeTone,
  getRoleLabel,
  getUserStatusMeta,
} from '@/lib/labels';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { DashboardShell, type DashboardNavItem } from '@/components/layout/DashboardShell';
import { AdminCommunitiesPanel } from '@/components/community/AdminCommunitiesPanel';
import { AdminCmsSettingsPanel } from '@/components/admin/AdminCmsSettingsPanel';
import { AdminCareersWorkspacePanel } from '@/components/admin/AdminCareersWorkspacePanel';
import { AdminAppearanceSettingsCard } from '@/components/admin/AdminAppearanceSettingsCard';
import { AdminMuseAssistantSettingsCard } from '@/components/admin/AdminMuseAssistantSettingsCard';
import { AdminOfflineEventsPanel } from '@/components/admin/AdminOfflineEventsPanel';
import { AdminOverviewLedger } from '@/components/admin/AdminOverviewLedger';
import { AdminSectionVisibilityPanel } from '@/components/admin/AdminSectionVisibilityPanel';
import { AdminFinanceProgramsPanel } from '@/components/admin/AdminFinanceProgramsPanel';
import { AdminInstructorApplicationsPanel } from '@/components/admin/AdminInstructorApplicationsPanel';
import { AdminInstructorCollabPanel } from '@/components/admin/AdminInstructorCollabPanel';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';
import { AdminAvatarForm } from '@/components/admin/AdminAvatarForm';
import { AdminCrmProfessionalPanel } from '@/components/admin/AdminCrmProfessionalPanel';
import { AdminEnterpriseSuitePanel } from '@/components/admin/AdminEnterpriseSuitePanel';
import { AdminCommandPalette, type CommandItem } from '@/components/admin/AdminCommandPalette';
import {
  AdminCreateCourseModal,
  AdminEditCoursePanel,
} from '@/components/admin/AdminCourseModals';
import {
  AdminDiplomaFormModal,
  AdminGradeSubmissionModal,
  AdminPathFormModal,
} from '@/components/admin/AdminCatalogModals';
import { AdminMediaControlPanel } from '@/components/admin/AdminMediaControlPanel';
import {
  AdminCmsPageModal,
  AdminMembershipPlanModal,
} from '@/components/admin/AdminMembershipModals';
import {
  AdminCreateUserModal,
  AdminUserDetailPanel,
} from '@/components/admin/AdminUserControlPanel';
import { AdminCouponsAndTemplatesPanel } from '@/components/admin/AdminCouponsAndTemplatesPanel';
import { AdminLiveSiteEditorPanel } from '@/components/admin/AdminLiveSiteEditorPanel';
import { AdminPaymentGatewaysPanel } from '@/components/admin/AdminPaymentGatewaysPanel';
import {
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  PasswordInput,
  inputClassName,
} from '@/components/ui/primitives';

import { AdminGoogleAndMailSettingsPanel } from '@/components/admin/AdminGoogleAndMailSettingsPanel';
import { AdminWhatsAppOtpSettingsPanel } from '@/components/admin/AdminWhatsAppOtpSettingsPanel';
import { AdminSupportManualGrantPanel } from '@/components/admin/AdminSupportManualGrantPanel';
import { AdminCmsExtrasPanel } from '@/components/admin/AdminCmsExtrasPanel';
import { AdminRecommendationsPanel } from '@/components/admin/AdminRecommendationsPanel';
import {
  ADMIN_NAV_DESCRIPTORS,
  type AdminSectionKey,
  buildAdminAccordionNavItems,
  canAccessAdminSection,
  hasFullAdminAuthority,
  resolveLegacyAdminRedirectUrl,
} from '@/components/admin/AdminNavMap';

export function AdminControlCenterWorkspace({
  initialSection = 'overview',
  children,
}: {
  initialSection?: AdminSectionKey;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const { user, isLoading: authLoading, pushToast } = useAuth();
  const { locale, isEn, t, pick, formatNumber, formatDate, formatDateTime, formatEgp } =
    useI18n();
  useI18nScopes(['dashboard']);
  const activeSection = initialSection;
  const refreshedAt = useRef(0);
  const requestVersion = useRef(0);
  const pending = useRef(false);
  const [loading, setLoading] = useState(true);
  const bootstrappedUserIdRef = useRef<string | null>(null);

  const [overview, setOverview] = useState<any | null>(null);
  const [queue, setQueue] = useState<any[]>([]);
  const [allCourses, setAllCourses] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [paths, setPaths] = useState<any[]>([]);
  const [diplomas, setDiplomas] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [orderFilter, setOrderFilter] = useState('');
  const [paymentsData, setPaymentsData] = useState<any | null>(null);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [recoveryRequests, setRecoveryRequests] = useState<any[]>([]);
  const [cmsPages, setCmsPages] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [offlineEvents, setOfflineEvents] = useState<any[]>([]);
  const [instructorAppsPendingCount, setInstructorAppsPendingCount] = useState<number | null>(null);

  // Search & filter state
  const [courseSearch, setCourseSearch] = useState('');
  const rememberFilter = (kind: 'course' | 'user', value: string) => {
    if (!user) return;
    try { localStorage.setItem('bosla.filter.' + user.id + '.' + kind, value); }
    catch { /* Filters can still be used for this visit. */ }
  };
  useEffect(() => {
    if (!user) return;
    try {
      setCourseStatusFilter(localStorage.getItem('bosla.filter.' + user.id + '.course') || 'ALL');
      setUserRoleFilter(localStorage.getItem('bosla.filter.' + user.id + '.user') || 'ALL');
    } catch { /* Storage is optional. */ }
  }, [user?.id]);
  const [courseStatusFilter, setCourseStatusFilter] = useState<string>('ALL');
  const [overviewCoursePage, setOverviewCoursePage] = useState(1);
  const searchParams = useSearchParams();
  const view = searchParams.get('view');
  const [courseWorkspace, setCourseWorkspace] = useState<'catalog' | 'review' | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [record, setRecord] = useState<Preview>();
  const [hiddenColumns, hideColumns] = useState<number[]>([]);
  const [userRoleFilter, setUserRoleFilter] = useState<string>('ALL');

  // Editorial review state
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [scheduleTimes, setScheduleTimes] = useState<Record<string, string>>({});

  // Course modals
  const [createCourseOpen, setCreateCourseOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<any | null>(null);

  // Create instructor modal
  const [instModalOpen, setInstModalOpen] = useState(false);
  const [instName, setInstName] = useState('');
  const [instPhone, setInstPhone] = useState('');
  const [instEmail, setInstEmail] = useState('');
  const [instPassword, setInstPassword] = useState('');
  const [instHeadline, setInstHeadline] = useState('');

  // New Category form
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSlugManual, setCatSlugManual] = useState(false);

  // Learning Path & Diploma & Grading modals
  const [pathModalOpen, setPathModalOpen] = useState(false);
  const [editingPath, setEditingPath] = useState<any | null>(null);
  const [dipModalOpen, setDipModalOpen] = useState(false);
  const [editingDiploma, setEditingDiploma] = useState<any | null>(null);
  const [gradingSubmission, setGradingSubmission] = useState<any | null>(null);

  // Membership Plan & Page modals
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<any | null>(null);
  const [editingPage, setEditingPage] = useState<any | null>(null);

  // Full Control Executive State
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [confirmDeletePathId, setConfirmDeletePathId] = useState<string | null>(null);
  const [confirmDeleteDiplomaId, setConfirmDeleteDiplomaId] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [showWebhooks, setShowWebhooks] = useState(false);


  const [liveArea, setLiveArea] = useState<'editor' | 'sections'>('editor');
  const [settingsFocus, setSettingsFocus] = useState<'all' | 'paymob' | 'assistant'>('all');

  useEffect(() => {
    setEditingCourse(null);
    setSelectedUserId(null);
    setRecord(undefined);
    setCommandOpen(false);
    setCourseWorkspace(null);
    setCreateCourseOpen(false);
    setSelectedCourseIds([]);
    setCreateUserOpen(false);
    setInstModalOpen(false);
    setInstPassword('');
    setInstName('');
    setInstEmail('');
    setInstPhone('');
    setInstHeadline('');
    setPathModalOpen(false);
    setEditingPath(null);
    setDipModalOpen(false);
    setEditingDiploma(null);
    setGradingSubmission(null);
    setPlanModalOpen(false);
    setEditingPlan(null);
    setEditingPage(null);
    setConfirmDeletePathId(null);
    setConfirmDeleteDiplomaId(null);
    setShowWebhooks(false);
    hideColumns([]);
  }, [activeSection]);

  useEffect(() => {
    const sp = searchParams;
    setLiveArea(sp.get('area') === 'sections' ? 'sections' : 'editor');
    setOrderFilter(sp.get('order') ?? '');
    const secParam = sp.get('section');
    if (secParam === 'paymob' || secParam === 'payments') setSettingsFocus('paymob');
    else if (secParam === 'assistant') setSettingsFocus('assistant');
    else setSettingsFocus('all');
  }, [activeSection, searchParams]);

  const userPerms = useMemo(() => new Set(user?.permissions || []), [user?.permissions]);
  const isFullAdmin = useMemo(() => hasFullAdminAuthority(user), [user]);
  const hasPerm = useCallback(
    (code: string) => isFullAdmin || userPerms.has(code),
    [isFullAdmin, userPerms],
  );
  const canViewSection = useMemo(
    () => canAccessAdminSection(activeSection, user),
    [activeSection, user],
  );

  const navigateToSection = useCallback(
    (sec: AdminSectionKey) => {
      setEditingCourse(null);
      setSelectedUserId(null);
      const target = ADMIN_NAV_DESCRIPTORS.find((d) => d.section === sec)?.href || '/admin';
      router.push(target);
    },
    [router],
  );

  const navigateToLegacyOrSection = useCallback(
    (rawTab: string) => {
      const isDirectSection = ADMIN_NAV_DESCRIPTORS.some((d) => d.section === rawTab);
      if (isDirectSection) {
        navigateToSection(rawTab as AdminSectionKey);
        return;
      }
      const mapped = resolveLegacyAdminRedirectUrl(new URLSearchParams({ tab: rawTab }));
      router.push(mapped || '/admin');
    },
    [navigateToSection, router],
  );

  const loadEverything = useCallback(async () => {
    if (!user) return;
    const version = ++requestVersion.current;
    pending.current = true;
    if (!bootstrappedUserIdRef.current) {
      setLoading(true);
    }
    try {
      const safe = <T,>(promise: Promise<T>, fallback: T): Promise<T> =>
        promise.catch(() => fallback);

      const [
        ov,
        q,
        coursesRes,
        usersRes,
        cats,
        pathsRes,
        diplomasRes,
        subsRes,
        plansRes,
        payRes,
        certsRes,
        recRes,
        cmsRes,
        auditRes,
        eventsRes,
      ] = await Promise.all([
        safe(apiFetch<any>('/admin/overview'), null),
        safe(apiFetch<any[]>('/admin/editorial/queue'), []),
        safe(apiFetch<any[]>('/admin/courses'), []),
        safe(apiFetch<any[]>('/admin/users'), []),
        safe(apiFetch<any[]>('/admin/categories'), []),
        safe(apiFetch<any[]>('/admin/learning-paths'), []),
        safe(apiFetch<any[]>('/admin/diplomas'), []),
        safe(apiFetch<any[]>('/admin/diplomas/submissions'), []),
        safe(apiFetch<any[]>('/admin/membership-plans'), []),
        safe(apiFetch<any>('/admin/payments'), null),
        safe(apiFetch<any[]>('/admin/certificates'), []),
        safe(apiFetch<any[]>('/admin/support-recovery'), []),
        safe(apiFetch<any[]>('/admin/cms/pages'), []),
        safe(apiFetch<any[]>('/admin/audit-logs?limit=60'), []),
        safe(apiFetch<any[]>('/admin/events'), []),
      ]);

      if (version !== requestVersion.current) return;
      refreshedAt.current = Date.now();
      setOverview(ov);
      setInstructorAppsPendingCount(
        typeof ov?.queues?.pendingInstructorApplications === 'number'
          ? ov.queues.pendingInstructorApplications
          : null,
      );
      setQueue(Array.isArray(q) ? q : []);
      if (Array.isArray(coursesRes) && coursesRes.length > 0) {
        setAllCourses(coursesRes);
      } else {
        const pubCourses = await safe(apiFetch<any[]>('/catalog/courses'), []);
        setAllCourses(Array.isArray(pubCourses) ? pubCourses : []);
      }
      setUsers(Array.isArray(usersRes) ? usersRes : []);
      setCategories(Array.isArray(cats) ? cats : []);
      setPaths(Array.isArray(pathsRes) ? pathsRes : []);
      setDiplomas(Array.isArray(diplomasRes) ? diplomasRes : []);
      setSubmissions(Array.isArray(subsRes) ? subsRes : []);
      setPlans(Array.isArray(plansRes) ? plansRes : []);
      setPaymentsData(payRes);
      setCertificates(Array.isArray(certsRes) ? certsRes : []);
      setRecoveryRequests(Array.isArray(recRes) ? recRes : []);
      setCmsPages(Array.isArray(cmsRes) ? cmsRes : []);
      setAuditLogs(Array.isArray(auditRes) ? auditRes : []);
      setOfflineEvents(Array.isArray(eventsRes) ? eventsRes : []);
      bootstrappedUserIdRef.current = user.id;
    } catch (err: any) {
      pushToast(err?.message || 'تعذر تحميل لوحة التحكم الإدارية', 'error');
    } finally {
      if (version === requestVersion.current) {
        pending.current = false;
        setLoading(false);
      }
    }
  }, [pushToast, user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      const nextHref = ADMIN_NAV_DESCRIPTORS.find((d) => d.section === activeSection)?.href || '/admin';
      router.replace(`/login?next=${encodeURIComponent(nextHref)}`);
      return;
    }
    const staffRoles = new Set([
      'ADMIN',
      'SUPER_ADMIN',
      'ACADEMY_MANAGER',
      'TRAINING_COORDINATOR',
      'FINANCE_OFFICER',
      'SUPPORT',
    ]);
    const userRoles = new Set([user.role, ...(user.roles || [])]);
    const hasStaffAccess = Array.from(userRoles).some((r) => staffRoles.has(r));
    if (!hasStaffAccess) {
      router.replace(
        user.role === 'INSTRUCTOR'
          ? '/instructor'
          : user.role === 'AFFILIATE_SELLER'
            ? '/seller'
            : '/student',
      );
      return;
    }
    if (!canViewSection) {
      setLoading(false);
      return;
    }
    // Mutations still call loadEverything directly. Navigation reuses recent results.
    if (!pending.current && Date.now() - refreshedAt.current >= 30_000) void loadEverything();
  }, [authLoading, user, router, loadEverything, activeSection, canViewSection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleReview = async (
    versionId: string,
    decision: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT',
  ) => {
    const comment =
      reviewComments[versionId]?.trim() ||
      (decision === 'APPROVE' ? 'معتمد للنشر وفق معايير بوصلة' : 'يرجى استكمال المراجعة');
    try {
      await apiFetch(`/admin/editorial/versions/${versionId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, comment }),
      });
      pushToast(isEn ? 'Editorial review recorded' : 'تم تسجيل قرار المراجعة الإدارية', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to submit review' : 'تعذر تنفيذ القرار'), 'error');
    }
  };

  const handlePublish = async (versionId: string) => {
    try {
      await apiFetch(`/admin/editorial/versions/${versionId}/publish`, {
        method: 'POST',
      });
      pushToast(isEn ? 'Course published to students!' : 'تم نشر الكورس للطلاب بنجاح!', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Publish failed (ensure approved first)' : 'تعذر النشر (تأكد من اعتماده أولاً)'),
        'error',
      );
    }
  };

  const handleDirectCoursePublish = async (courseId: string) => {
    try {
      await apiFetch(`/admin/courses/${courseId}/publish`, { method: 'POST' });
      pushToast(isEn ? 'Course published to students!' : 'تم نشر الكورس للطلاب بنجاح!', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Failed to publish course' : 'تعذر نشر الكورس'), 'error');
    }
  };

  const handleUnpublish = async (courseId: string) => {
    try {
      await apiFetch(`/admin/courses/${courseId}/unpublish`, {
        method: 'POST',
      });
      pushToast(isEn ? 'Course unpublished' : 'تم إيقاف نشر الكورس', 'info');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to unpublish' : 'تعذر إيقاف النشر'), 'error');
    }
  };

  const handleDeleteCourse = async (courseId: string, slug: string) => {
    try {
      const result = await apiFetch<{ retained: boolean }>(`/admin/courses/${courseId}`, { method: 'DELETE', body: JSON.stringify({ courseId, slug }) });
      setSelectedCourseIds((prev) => prev.filter((id) => id !== courseId));
      pushToast(result.retained
        ? (isEn ? 'Course removed. Linked records retained.' : 'تم حذف الكورس من العرض مع حفظ السجلات المرتبطة.')
        : (isEn ? 'Course deleted' : 'تم حذف الكورس بنجاح'), 'info');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete course' : 'تعذر حذف الكورس'), 'error');
    }
  };

  const handleDuplicateCourse = async (courseId: string) => {
    try {
      await apiFetch(`/admin/courses/${courseId}/duplicate`, { method: 'POST' });
      pushToast(isEn ? 'Course duplicated as draft' : 'تم نسخ الكورس كمسودة جديدة بنجاح', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to duplicate course' : 'تعذر نسخ الكورس'), 'error');
    }
  };

  const handleBulkCourseAction = async (action: 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE') => {
    if (selectedCourseIds.length === 0) return;
    try {
      const res = await apiFetch<{ processedCount: number }>('/admin/courses/bulk-action', {
        method: 'POST',
        body: JSON.stringify({ courseIds: selectedCourseIds, action }),
      });
      setSelectedCourseIds([]);
      pushToast(
        isEn
          ? `Bulk action applied to ${res.processedCount} courses`
          : `تم تنفيذ الإجراء الجماعي على ${res.processedCount} كورس بنجاح`,
        'success',
      );
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Bulk action failed' : 'تعذر تنفيذ الإجراء الجماعي'), 'error');
    }
  };

  const handleDeletePath = async (id: string) => {
    try {
      await apiFetch(`/admin/learning-paths/${id}`, { method: 'DELETE' });
      setConfirmDeletePathId(null);
      pushToast(isEn ? 'Learning path deleted' : 'تم حذف المسار التعليمي', 'info');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete learning path' : 'تعذر حذف المسار'), 'error');
    }
  };

  const handleDeleteDiploma = async (id: string) => {
    try {
      await apiFetch(`/admin/diplomas/${id}`, { method: 'DELETE' });
      setConfirmDeleteDiplomaId(null);
      pushToast(isEn ? 'Diploma deleted' : 'تم حذف الدبلومة', 'info');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete diploma' : 'تعذر حذف الدبلومة'), 'error');
    }
  };

  const handleUpdateSubscriptionStatus = async (
    subId: string,
    status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED',
    extendDays?: number,
  ) => {
    try {
      await apiFetch(`/admin/subscriptions/${subId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, ...(extendDays ? { extendDays } : {}) }),
      });
      pushToast(isEn ? 'Subscription updated' : 'تم تحديث الاشتراك بنجاح', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to update subscription' : 'تعذر تحديث الاشتراك'), 'error');
    }
  };

  const handleSchedule = async (courseId: string) => {
    const dt = scheduleTimes[courseId];
    if (!dt) {
      pushToast(isEn ? 'Select a future date and time first' : 'اختر تاريخاً ووقتاً مستقبلياً أولاً', 'error');
      return;
    }
    try {
      await apiFetch(`/admin/editorial/courses/${courseId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({ scheduledPublishAt: new Date(dt).toISOString() }),
      });
      pushToast(isEn ? 'Publish scheduled successfully' : 'تم جدولة النشر بنجاح', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Scheduling failed' : 'تعذر الجدولة'), 'error');
    }
  };

  const handleUserRoleChange = async (
    targetUserId: string,
    role: string,
    status: string,
  ) => {
    try {
      await apiFetch(`/admin/users/${targetUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, status }),
      });
      pushToast(isEn ? 'Account role and status updated' : 'تم تحديث صلاحيات وحالة الحساب', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Update failed' : 'تعذر التحديث'), 'error');
    }
  };

  const handleCreateInstructor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/instructors', {
        method: 'POST',
        body: JSON.stringify({
          fullName: instName,
          phoneNumber: instPhone,
          countryCode: '+20',
          email: instEmail.trim() || undefined,
          password: instPassword,
          headlineAr: instHeadline,
          activateImmediately: true,
        }),
      });
      pushToast(
        isEn ? 'Instructor account created & activated' : 'تم إنشاء حساب المدرب وتفعيله بنجاح',
        'success',
      );
      setInstModalOpen(false);
      setInstName('');
      setInstPhone('');
      setInstEmail('');
      setInstPassword('');
      setInstHeadline('');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to create instructor' : 'تعذر إنشاء المدرب'), 'error');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalSlug = (catSlug.trim() || slugifyTitle(catName, 'cat')).toLowerCase();
    try {
      await apiFetch('/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ slug: finalSlug, nameAr: catName.trim() }),
      });
      setCatSlug('');
      setCatName('');
      setCatSlugManual(false);
      pushToast(isEn ? 'Category saved successfully' : 'تم حفظ القسم بنجاح', 'success');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Save failed' : 'تعذر الحفظ'), 'error');
    }
  };

  const handleDeleteCategory = async (categoryId: string) => {
    try {
      await apiFetch(`/admin/categories/${categoryId}`, { method: 'DELETE' });
      pushToast(isEn ? 'Category deleted' : 'تم حذف القسم', 'info');
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to delete category' : 'تعذر حذف القسم'), 'error');
    }
  };

  const handleResolveRecovery = async (requestId: string, status: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await apiFetch<any>(`/admin/support-recovery/${requestId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          resolutionNotes: status === 'APPROVED' ? 'تم التحقق وإصدار رمز تعيين' : 'بيانات غير كافية',
        }),
      });
      if (res.supportResetToken) {
        await navigator.clipboard?.writeText(res.supportResetToken).catch(() => {});
        pushToast(
          isEn
            ? `Approved! Reset token: ${res.supportResetToken}`
            : `تمت الموافقة! رمز الاسترداد: ${res.supportResetToken}`,
          'success',
        );
      } else {
        pushToast(isEn ? 'Recovery request status updated' : 'تم تحديث حالة طلب الاسترداد', 'info');
      }
      await loadEverything();
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Processing failed' : 'تعذر المعالجة'), 'error');
    }
  };

  const openEditCoursePanel = useCallback((course: any) => {
    setSelectedUserId(null);
    setEditingCourse(course);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);


  const effectiveUserRoles = useMemo(
    () => new Set<string>([user?.role || '', ...(user?.roles || [])].filter(Boolean)),
    [user],
  );
  const roleDash = useMemo(() => getDefaultDashboardForUser(user, locale), [user, locale]);

  const commandItems: CommandItem[] = useMemo(() => {
    const canManageCourses = hasFullAdminAuthority(user) || hasPerm('courses.manage');
    const canManageUsers = hasFullAdminAuthority(user) || hasPerm('users.manage');
    const catNav = isEn ? ('Navigation' as const) : ('تنقل سريع' as const);
    const catAction = isEn ? ('Quick Actions' as const) : ('إجراءات فورية' as const);
    const catCourse = isEn ? ('Courses' as const) : ('كورسات' as const);
    const catUser = isEn ? ('Users' as const) : ('حسابات المستخدمين' as const);

    const candidateNavCmds: Array<{ section: AdminSectionKey; item: CommandItem }> = [
      { section: 'overview', item: { id: 'tab-overview', label: isEn ? 'Overview & Health' : 'نظرة عامة والبنية', category: catNav, onSelect: () => { navigateToSection('overview'); } } },
      { section: 'instructor_collab', item: { id: 'tab-instructor-collab', label: isEn ? 'Instructor Tasks & Chat' : 'التواصل المباشر وشات ومهام المدربين', category: catNav, onSelect: () => { navigateToSection('instructor_collab'); } } },
      { section: 'instructor_applications', item: { id: 'tab-instructor-applications', label: isEn ? 'Instructor Applications' : 'طلبات المدربين', category: catNav, onSelect: () => { navigateToSection('instructor_applications'); } } },
      { section: 'editorial', item: { id: 'tab-editorial', label: isEn ? 'Courses Management & Review' : 'إدارة ومراجعة الكورسات', category: catNav, onSelect: () => { navigateToSection('editorial'); } } },
      { section: 'finance', item: { id: 'tab-finance', label: isEn ? 'Finance, Instructors & Competency' : 'المالية والمدربون وطلبات الكفاءة', category: catNav, onSelect: () => { navigateToSection('finance'); } } },
      { section: 'media', item: { id: 'tab-media', label: isEn ? 'Media Library & Assets' : 'مكتبة الوسائط والأصول (صور وفيديو)', category: catNav, onSelect: () => { navigateToSection('media'); } } },
      { section: 'events', item: { id: 'tab-events', label: isEn ? 'Offline Events & Workshops' : 'الفعاليات والكورسات الأوفلاين', category: catNav, onSelect: () => { navigateToSection('events'); } } },
      { section: 'live_editor', item: { id: 'tab-sections', label: isEn ? 'Homepage Section Visibility & Order' : 'التحكم في إظهار وإخفاء أقسام الموقع', category: catNav, onSelect: () => { router.push('/admin/live-editor?area=sections'); } } },
      { section: 'users', item: { id: 'tab-users', label: isEn ? 'Users & Permissions 360°' : 'إدارة المستخدمين والصلاحيات 360°', category: catNav, onSelect: () => { navigateToSection('users'); } } },
      { section: 'memberships', item: { id: 'tab-memberships', label: isEn ? 'Memberships & Subscriptions' : 'العضويات والاشتراكات والمدفوعات', category: catNav, onSelect: () => { navigateToSection('memberships'); } } },
      { section: 'cms_leads', item: { id: 'tab-cms', label: isEn ? 'Platform Settings, Reviews & Alerts' : 'إعدادات المنصة والتقييمات والإشعارات', category: catNav, onSelect: () => { navigateToSection('cms_leads'); } } },
      { section: 'settings', item: { id: 'tab-settings', label: isEn ? 'General Settings, Google, SMTP & Paymob' : 'الإعدادات والتكاملات (Google / SMTP / Paymob)', category: catNav, onSelect: () => { navigateToSection('settings'); } } },
      { section: 'settings_whatsapp', item: { id: 'tab-settings-whatsapp', label: isEn ? 'External Integrations -> WhatsApp OTP (ArabyBot)' : 'الإعدادات <- التكاملات الخارجية <- التحقق عبر واتساب', category: catNav, onSelect: () => { navigateToSection('settings_whatsapp'); } } },
    ];
    const navCmds: CommandItem[] = candidateNavCmds
      .filter((c) => canAccessAdminSection(c.section, user))
      .map((c) => c.item);
    const quickCmds: CommandItem[] = [
      ...(canManageCourses
        ? [{ id: 'act-new-course', label: isEn ? 'Create New Course' : 'إنشاء كورس جديد على المنصة', category: catAction, onSelect: () => setCreateCourseOpen(true) }]
        : []),
      ...(canManageUsers
        ? [{ id: 'act-new-user', label: isEn ? 'Create New User Account' : 'إنشاء حساب مستخدم جديد (طالب/مدرب/مدير)', category: catAction, onSelect: () => setCreateUserOpen(true) }]
        : []),
      { id: 'act-refresh', label: isEn ? 'Refresh Dashboard Data Now' : 'تحديث بيانات لوحة التحكم الآن', category: catAction, onSelect: () => void loadEverything() },
    ];
    const courseCmds: CommandItem[] = (canManageCourses ? allCourses : []).map((c) => ({
      id: `course-${c.id}`,
      label: editorCourseTitle(c, locale),
      subtitle: `${c.instructor?.fullName || ''} • /${c.slug}`,
      category: catCourse,
      onSelect: () => openEditCoursePanel(c),
    }));
    const userCmds: CommandItem[] = (canManageUsers ? users : []).map((u) => ({
      id: `user-${u.id}`,
      label: u.fullName,
      subtitle: `${u.phoneE164 || u.email || ''} • ${getRoleLabel(u.role, locale)}`,
      category: catUser,
      onSelect: () => {
        setEditingCourse(null);
        navigateToSection('users');
        setSelectedUserId(u.id);
      },
    }));
    const orders: CommandItem[] = canAccessAdminSection('memberships', user)
      ? (paymentsData?.payments ?? []).filter((tx: { merchantOrderId?: string }) => tx.merchantOrderId)
        .map((tx: { merchantOrderId: string; status: string }) => ({
          id: 'payment-' + tx.merchantOrderId,
          label: tx.merchantOrderId,
          subtitle: (isEn ? 'Payment' : 'عملية دفع') + ' · ' + tx.status,
          category: catNav,
          onSelect: () => {
            setOrderFilter(tx.merchantOrderId);
            router.push('/admin/memberships?order=' + encodeURIComponent(tx.merchantOrderId) + '#transactions');
            document.getElementById('transactions')?.scrollIntoView();
          },
        })) : [];
    return [...quickCmds, ...navCmds, ...courseCmds, ...userCmds, ...orders];
  }, [allCourses, users, paymentsData, loadEverything, openEditCoursePanel, navigateToSection, router, isEn, locale, pick, user, hasPerm]);

  const navItems: DashboardNavItem[] = useMemo(
    () =>
      buildAdminAccordionNavItems({
        activeSection,
        user,
        locale,
        queueCount: overview?.queues?.pendingEditorialReviews ?? queue.length,
        eventsCount: offlineEvents.length,
        usersCount: users.length,
        instructorAppsCount:
          instructorAppsPendingCount ??
          overview?.queues?.pendingInstructorApplications ??
          0,
        onItemNavigate: () => {
          setEditingCourse(null);
          setSelectedUserId(null);
        },
      }),
    [
      activeSection,
      user,
      locale,
      overview,
      queue.length,
      offlineEvents.length,
      users.length,
      instructorAppsPendingCount,
    ],
  );

  if (authLoading || loading) {
    return (
      <div className="bosla-dash-root bosla-admin-scope min-h-dvh bg-bosla-abyss text-bosla-ink flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-bosla-line bg-bosla-surface p-8 text-center space-y-3 shadow-lg">
          <BoslaBrandLogo alt={isEn ? 'BOSLA Logo' : 'شعار بوصلة'} className="mx-auto h-10 w-auto object-contain" />
          <p className="text-sm font-bold text-bosla-ink">
            {isEn ? 'Loading Admin Control Center...' : 'جاري تحميل لوحة التحكم الإدارية...'}
          </p>
          <p className="text-xs text-bosla-muted">
            {isEn ? 'Preparing data, permissions, and operational reports' : 'تهيئة البيانات والصلاحيات والتقارير التشغيلية'}
          </p>
        </div>
      </div>
    );
  }

  const activeCourseWorkspace = courseWorkspace ?? (view === 'catalog' ? 'catalog' : queue.length ? 'review' : 'catalog');
  const activeDescriptor = ADMIN_NAV_DESCRIPTORS.find((d) => d.section === activeSection);
  const activeDescriptorLabel = activeDescriptor
    ? isEn
      ? activeDescriptor.labelEn
      : activeDescriptor.label
    : '';
  const activeBreadcrumbGroup = activeDescriptor
    ? isEn
      ? activeDescriptor.breadcrumbGroupEn
      : activeDescriptor.breadcrumbGroup
    : isEn
      ? 'Core & Reports'
      : 'الرئيسية والتقارير';

  const dynamicTitle = editingCourse
    ? isEn
      ? `Edit Course: ${pick(editingCourse.draftVersion ?? editingCourse.publishedVersion, 'title').text || editingCourse.slug}`
      : `تعديل كورس: ${editingCourse.draftVersion?.titleAr || editingCourse.publishedVersion?.titleAr || editingCourse.slug}`
    : selectedUserId
      ? isEn
        ? 'User Profile & Permissions 360°'
        : 'ملف المستخدم وإدارة الصلاحيات 360°'
      : activeDescriptorLabel || (isEn ? 'Academy Management' : 'إدارة الأكاديمية');
  const dynamicBreadcrumb = editingCourse
    ? isEn
      ? 'Admin Portal / Academic Content / Edit Course'
      : 'لوحة الإدارة / المحتوى الأكاديمي / تعديل الكورس'
    : selectedUserId
      ? isEn
        ? 'Admin Portal / Users & Permissions / Profile 360°'
        : 'لوحة الإدارة / المستخدمون والصلاحيات / ملف 360°'
      : `${isEn ? 'Admin Portal' : 'لوحة الإدارة'} / ${activeBreadcrumbGroup} / ${activeDescriptorLabel}`;

  const studentCount = Number(overview?.usersByRole?.STUDENT ?? 0);
  const instructorCount = Number(overview?.usersByRole?.INSTRUCTOR ?? 0);
  const adminCount = Number(overview?.usersByRole?.ADMIN ?? 0);

  const matchingPayments = (paymentsData?.payments ?? []).filter((tx: { merchantOrderId?: string }) =>
    !orderFilter.trim() || tx.merchantOrderId?.toLowerCase().includes(orderFilter.trim().toLowerCase()));
  const filteredCourses = allCourses.filter((c) => {
    if (courseStatusFilter !== 'ALL' && c.status !== courseStatusFilter) return false;
    if (!courseSearch.trim()) return true;
    const q = courseSearch.trim().toLowerCase();
    const title = [c.draftVersion?.titleAr, c.draftVersion?.titleEn,
      c.publishedVersion?.titleAr, c.publishedVersion?.titleEn].filter(Boolean).join(' ').toLowerCase();
    const inst = (c.instructor?.fullName || '').toLowerCase();
    const cat = (c.category?.nameAr || c.category?.nameEn || '').toLowerCase();
    return title.includes(q) || inst.includes(q) || cat.includes(q) || c.slug.includes(q);
  });

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'ALL') {
      const uRoles = [u.role, ...(u.assignedUserRoles || []).map((a: any) => a.role?.code)].filter(Boolean);
      if (!uRoles.includes(userRoleFilter)) return false;
    }
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.phoneE164 || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });


  return (
    <DashboardShell
      variant="admin"
      portalBadge={isFullAdmin ? (isEn ? 'Administration' : 'الإدارة') : roleDash.portalBadgeAr}
      breadcrumbLabel={dynamicBreadcrumb}
      portalTitle={dynamicTitle}
      portalSubtitle={
        isFullAdmin
          ? isEn
            ? 'Operational governance & academy control workspace for BOSLA Academy'
            : 'مركز التحكم الإداري والرقابة التشغيلية لأكاديمية بوصلة'
          : `${user?.fullName || ''} — ${roleDash.portalSubtitleAr}`
      }
      navItems={navItems}
      searchPlaceholder={isFullAdmin ? t('dash.commandPalette') : undefined}
      onSearchTrigger={isFullAdmin ? () => setCommandOpen(true) : undefined}
      headerActions={
        isFullAdmin ? (
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 max-sm:w-full max-sm:[&>button]:grow max-sm:[&>button]:!min-h-11">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              aria-label={t('dash.commandPalette')}
              className="!min-h-[38px] !px-2.5 xl:!px-3 text-xs whitespace-nowrap"
            >
              <Search className="h-4 w-4 text-[var(--bosla-accent)]" />
              <span className="md:hidden">{isEn ? 'Search' : 'بحث سريع'}</span>
              <span className="hidden md:inline">{t('dash.commandPalette')}</span>
            </Button>
            {(activeSection !== 'overview' || !overview) && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreateCourseOpen(true)}
              aria-label={isEn ? 'Create New Course' : 'إضافة كورس جديد'}
              className="!min-h-[38px] !px-2.5 xl:!px-3 text-xs whitespace-nowrap"
            >
              <BookPlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isEn ? 'Add New Course' : 'إضافة كورس جديد'}
              </span>
              <span className="sm:hidden">{isEn ? 'Course' : 'كورس'}</span>
            </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadEverything()}
              aria-label={isEn ? 'Refresh Data' : 'تحديث البيانات'}
              className="!min-h-[38px] !px-2.5 xl:!px-3 text-xs whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="sm:hidden">{isEn ? 'Refresh' : 'تحديث'}</span>
              <span className="hidden 2xl:inline">
                {isEn ? 'Refresh Data' : 'تحديث البيانات'}
              </span>
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={getRoleBadgeTone(user?.role)}>{getRoleLabel(user?.role, locale)}</Badge>
            {effectiveUserRoles.has('AFFILIATE_SELLER') && (
              <Link href="/seller">
                <Button variant="outline" size="sm">
                  {t('seller.portalBadge')}
                </Button>
              </Link>
            )}
            {effectiveUserRoles.has('INSTRUCTOR') && (
              <Link href="/instructor">
                <Button variant="outline" size="sm">
                  {t('instructor.portalBadge')}
                </Button>
              </Link>
            )}
          </div>
        )
      }
      sidebarFooter={
        isFullAdmin && overview ? (
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-bosla-muted">
              {isEn ? 'Review Queue' : 'طابور المراجعة'}
            </span>
            <span className="font-extrabold text-[var(--bosla-status-warning)] tabular-nums">
              {isEn
                ? `${formatNumber(overview.queues?.pendingEditorialReviews ?? queue.length)} pending`
                : `${formatNumber(overview.queues?.pendingEditorialReviews ?? queue.length)} معلق`}
            </span>
          </div>
        ) : (
          <div className="space-y-1 text-[11px]">
            <div className="font-extrabold text-bosla-ink">{getRoleLabel(user?.role, locale)}</div>
            <div className="text-bosla-muted tabular-nums">
              {isEn
                ? `Active permissions: ${formatNumber((user?.permissions || []).length)}`
                : `صلاحيات مفعّلة: ${formatNumber((user?.permissions || []).length)} صلاحية`}
            </div>
          </div>
        )
      }
    >
      <div className="space-y-6">
        {!authLoading && user && !canViewSection ? (
          <Card className="p-8 text-center space-y-4 border-rose-500/30">
            <ShieldAlert className="h-10 w-10 text-rose-400 mx-auto" />
            <h2 className="text-xl font-black text-bosla-ink">
              {isEn ? 'You do not have permission to view this section' : 'ليس لديك صلاحية للوصول إلى هذا القسم'}
            </h2>
            <p className="text-xs text-bosla-muted max-w-md mx-auto">
              {isEn
                ? `Access to "${activeDescriptorLabel || activeSection}" was denied (403) because your current account lacks the required permission.`
                : `تم رفض عرض صفحة «${activeDescriptorLabel || activeSection}» (403) لأن حسابك الحالي لا يمتلك الصلاحية المطلوبة.`}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button variant="primary" size="sm" onClick={() => router.push(navItems[0]?.href || '/admin')}>
                {isEn ? 'Go to Available Section' : 'العودة إلى القسم المتاح'}
              </Button>
            </div>
          </Card>
        ) : editingCourse ? (
          <AdminEditCoursePanel
            course={editingCourse}
            onClose={() => setEditingCourse(null)}
            categories={categories}
            users={users}
            onUpdated={async (updatedCourse) => {
              await loadEverything();
              if (updatedCourse) {
                setEditingCourse((prev: any) =>
                  prev ? { ...prev, ...updatedCourse } : updatedCourse,
                );
              }
            }}
            onPublish={async (id) => {
              await handleDirectCoursePublish(id);
              setEditingCourse((prev: any) =>
                prev ? { ...prev, status: 'PUBLISHED' } : prev,
              );
            }}
            onUnpublish={async (id) => {
              await handleUnpublish(id);
              setEditingCourse((prev: any) =>
                prev ? { ...prev, status: 'UNPUBLISHED' } : prev,
              );
            }}
          />
        ) : (
          <>
        {/* TAB: OVERVIEW (Architectural Cobalt Operations Ledger) */}
        {activeSection === 'overview' && overview && (
          <>
          {user && <DeskLinks key={user.id} owner={user.id} items={navItems} />}
          <AdminOverviewLedger owner={user?.id||''} key={user?.id}
            overview={overview}
            allCourses={allCourses}
            queueCount={overview.queues?.pendingEditorialReviews ?? queue.length}
            offlineEvents={offlineEvents}
            paymentsData={paymentsData}
            studentCount={studentCount}
            instructorCount={instructorCount}
            adminCount={adminCount}
            overviewCoursePage={overviewCoursePage}
            setOverviewCoursePage={setOverviewCoursePage}
            onOpenCreateCourse={() => setCreateCourseOpen(true)}
            onOpenCreateInstructor={() => setInstModalOpen(true)}
            onSelectTab={(nextTab) => {
              if (nextTab === 'editorial') setCourseWorkspace('review');
              navigateToLegacyOrSection(String(nextTab));
            }}
            onEditCourse={openEditCoursePanel}
          />
          </>
        )}

        {activeSection === 'overview' && !overview && !loading && (
          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-bosla-ink">
              {isEn
                ? `Welcome, ${user?.fullName || ''} — Authorized Section Shortcuts`
                : `مرحباً ${user?.fullName || ''} — اختصارات الأقسام المصرح بها`}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {navItems.filter((item) => item.id !== 'overview').map((item) => (
                <Link
                  key={item.id}
                  href={item.href || '/admin'}
                  className="rounded-xl border border-bosla-line p-4 hover:border-[#8CA2FF]/50 transition-colors flex items-center gap-3 text-sm font-bold text-bosla-ink"
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          </Card>
        )}

        {/* TAB: COURSES & EDITORIAL PUBLISHING */}
        {activeSection === 'editorial' && (
          <div className="space-y-7">
            <nav aria-label={isEn ? 'Course workspace views' : 'أقسام إدارة الكورسات'} className="flex flex-wrap gap-2 border-b border-bosla-line pb-4">
              <Button type="button" size="sm" variant={activeCourseWorkspace === 'catalog' ? 'primary' : 'outline'}
                aria-pressed={activeCourseWorkspace === 'catalog'}
                onClick={() => setCourseWorkspace('catalog')}>
                {isEn ? 'All courses' : 'كل الكورسات'}
              </Button>
              <Button type="button" size="sm" variant={activeCourseWorkspace === 'review' ? 'primary' : 'outline'}
                aria-pressed={activeCourseWorkspace === 'review'}
                onClick={() => setCourseWorkspace('review')}>
                {isEn ? 'Pending review' : 'بانتظار المراجعة'} ({formatNumber(queue.length)})
              </Button>
            </nav>
            <div className="space-y-4" hidden={activeCourseWorkspace !== 'review'}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-extrabold text-bosla-ink tabular-nums">
                  {isEn
                    ? `Editorial Review & Publishing Queue (${formatNumber(queue.length)})`
                    : `طابور المراجعة والنشر التحريري (${formatNumber(queue.length)})`}
                </h2>
              </div>
              {queue.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] px-4 py-3 text-xs sm:text-sm text-bosla-muted">
                  <CheckCircle2 className="h-4 w-4 text-[var(--bosla-status-success)] shrink-0" />
                  <span>
                    {isEn
                      ? 'The review queue is currently empty — all submissions have been processed.'
                      : 'طابور المراجعة فارغ حالياً — جميع الطلبات تمت معالجتها.'}
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  {queue.map((ver) => {
                    const st = getCourseStatusMeta(ver.status, locale);
                    return (
                      <Card key={ver.id} className="p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <Badge tone={st.tone}>{st.label}</Badge>
                              <span className="text-xs font-bold text-bosla-muted tabular-nums">
                                {isEn
                                  ? `Version #${formatNumber(ver.versionNumber)} • Instructor: ${ver.course?.instructor?.fullName}`
                                  : `الإصدار رقم ${formatNumber(ver.versionNumber)} • المدرب: ${ver.course?.instructor?.fullName}`}
                              </span>
                            </div>
                            <h3 className="mt-1 text-lg font-extrabold text-bosla-ink">
                              <bdi>{pick(ver, 'title').text || ver.titleAr}</bdi>
                            </h3>
                          </div>
                          <Link href={`/instructor/courses/${ver.courseId}`}>
                            <Button variant="ghost" size="sm">
                              <ExternalLink className="h-4 w-4" />
                              {isEn ? 'Preview Lessons' : 'معاينة الدروس'}
                            </Button>
                          </Link>
                        </div>

                        <div className="grid gap-3 md:grid-cols-2">
                          <TextInput
                            placeholder={
                              isEn
                                ? 'Admin review feedback (required for requesting changes or rejection)'
                                : 'ملاحظات المراجعة الإدارية (مطلوبة عند طلب تعديلات أو الرفض)'
                            }
                            value={reviewComments[ver.id] || ''}
                            onChange={(e) =>
                              setReviewComments((prev) => ({
                                ...prev,
                                [ver.id]: e.target.value,
                              }))
                            }
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="success"
                              size="sm"
                              onClick={() => handleReview(ver.id, 'APPROVE')}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {isEn ? 'Approve Course' : 'اعتماد الكورس'}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleReview(ver.id, 'REQUEST_CHANGES')}
                            >
                              {isEn ? 'Request Changes' : 'طلب تعديلات'}
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleReview(ver.id, 'REJECT')}
                            >
                              {isEn ? 'Reject' : 'رفض'}
                            </Button>
                            {ver.status === 'APPROVED' && (
                              <Button
                                variant="gold"
                                size="sm"
                                onClick={() => handlePublish(ver.id)}
                              >
                                {isEn ? 'Publish Now' : 'نشر فوري للطلاب'}
                              </Button>
                            )}
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Full Courses Management */}
            <div className="space-y-5" hidden={activeCourseWorkspace !== 'catalog'}>
              {isFullAdmin && <RemovedCourses reload={loadEverything} />}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-bosla-ink tabular-nums">
                    {isEn
                      ? `Manage All Courses (${formatNumber(filteredCourses.length)} of ${formatNumber(allCourses.length)})`
                      : `إدارة جميع الكورسات (${formatNumber(filteredCourses.length)} من ${formatNumber(allCourses.length)})`}
                  </h2>
                  <p className="text-xs text-bosla-muted">
                    {isEn
                      ? 'Create a course, edit its curriculum and details, or manage publishing status'
                      : 'أنشئ كورساً جديداً، عدّل بياناته، افتح محرر الدروس، أو تحكم في نشره وإيقافه'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="h-4 w-4 text-bosla-muted absolute top-3.5 start-3 pointer-events-none" />
                    <input
                      type="search"
                      aria-label={isEn ? 'Search courses' : 'بحث في الكورسات'}
                      placeholder={isEn ? 'Search course or instructor...' : 'ابحث باسم الكورس أو المدرب...'}
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                      className="min-h-[44px] w-60 rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] ps-9 pe-3 text-sm text-bosla-ink placeholder:text-bosla-muted/70 focus:border-[var(--bosla-accent)] focus:outline-none"
                    />
                  </div>
                  <select
                    aria-label={isEn ? 'Filter by status' : 'تصفية حسب الحالة'}
                    value={courseStatusFilter}
                    onChange={e => { setCourseStatusFilter(e.target.value); rememberFilter('course', e.target.value); }}
                    className="min-h-[44px] rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] px-3 text-sm font-bold text-bosla-ink focus:border-[var(--bosla-accent)] focus:outline-none"
                  >
                    <option value="ALL">{isEn ? 'All Statuses' : 'جميع الحالات'}</option>
                    <option value="PUBLISHED">{isEn ? 'Published' : 'منشور للطلاب'}</option>
                    <option value="DRAFT">{isEn ? 'Draft' : 'مسودة'}</option>
                    <option value="SUBMITTED_FOR_REVIEW">{isEn ? 'In Review' : 'قيد المراجعة'}</option>
                    <option value="UNPUBLISHED">{isEn ? 'Unpublished' : 'موقوف'}</option>
                    <option value="ARCHIVED">{isEn ? 'Archived' : 'مؤرشف'}</option>
                  </select>
                  <ReportExport report={() => [
                        'bosla-courses',
                        isEn
                          ? ['ID', 'Title', 'Slug', 'Status', 'Instructor', 'Category', 'Free', 'Learners']
                          : ['المعرف', 'العنوان', 'الرابط', 'الحالة', 'المدرب', 'التخصص', 'مجاني', 'الطلاب'],
                        filteredCourses.map((c) => [
                          c.id,
                          c.draftVersion?.titleAr || c.publishedVersion?.titleAr || c.slug,
                          c.slug,
                          c.status,
                          c.instructor?.fullName || '',
                          c.category?.nameAr || '',
                          c.isFree ? (isEn ? 'Yes' : 'نعم') : isEn ? 'No' : 'لا',
                          c._count?.enrollments ?? 0,
                        ]),
                    ]} />
                </div>
              </div>

              {selectedCourseIds.length > 0 && (
                <Card className="p-3.5 border-[var(--bosla-accent)]/45 bg-[var(--bosla-surface-raised)] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--bosla-accent)] tabular-nums">
                    {isEn
                      ? `${formatNumber(selectedCourseIds.length)} courses selected for bulk action:`
                      : `تم تحديد ${formatNumber(selectedCourseIds.length)} كورس للإجراء الجماعي:`}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() => void handleBulkCourseAction('PUBLISH')}
                    >
                      {isEn ? 'Publish Selected' : 'نشر المحدد'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleBulkCourseAction('UNPUBLISH')}
                    >
                      {isEn ? 'Unpublish Selected' : 'إيقاف نشر المحدد'}
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => void handleBulkCourseAction('ARCHIVE')}
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {isEn ? 'Archive Selected' : 'أرشفة المحدد'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedCourseIds([])}
                    >
                      {isEn ? 'Clear Selection' : 'إلغاء التحديد'}
                    </Button>
                  </div>
                </Card>
              )}

              {filteredCourses.length === 0 ? (
                <Card className="p-8 text-center space-y-3">
                  <BookOpen className="h-8 w-8 mx-auto text-bosla-muted" />
                  <p className="text-sm font-bold text-bosla-muted">
                    {isEn ? 'No courses match your search.' : 'لا توجد كورسات مطابقة لبحثك.'}
                  </p>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredCourses.map((c) => {
                    const st = getCourseStatusMeta(c.status, locale);
                    const ver = c.draftVersion ?? c.publishedVersion;
                    const title = editorCourseTitle(c, locale);
                    const trainers = new Set([c.instructorId, ...(c.instructorAssignments ?? []).map(
                      (row: { instructorId: string }) => row.instructorId,
                    )].filter(Boolean)).size;
                    const isChecked = selectedCourseIds.includes(c.id);

                    return (
                      <Card key={c.id} className="p-5 space-y-4 bosla-card-hover">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <input
                              type="checkbox"
                              aria-label={isEn ? `Select ${title}` : `تحديد كورس ${title}`}
                              checked={isChecked}
                              onChange={(e) =>
                                setSelectedCourseIds((prev) =>
                                  e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                                )
                              }
                              className="mt-1 h-4 w-4 shrink-0 accent-[#7C95FF] cursor-pointer"
                            />
                            {ver?.thumbnailUrl ? (
                              <img
                                src={ver.thumbnailUrl}
                                alt={title}
                                className="h-16 w-24 shrink-0 rounded-xl object-cover border border-bosla-line"
                              />
                            ) : (
                              <div className="h-16 w-24 shrink-0 rounded-xl bg-[var(--bosla-surface-raised)] border border-bosla-line flex items-center justify-center text-[var(--bosla-accent)]">
                                <BookOpen className="h-6 w-6" />
                              </div>
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone={st.tone}>{st.label}</Badge>
                                <Badge tone={c.isFree ? 'success' : 'neutral'}>
                                  {c.isFree
                                    ? isEn
                                      ? 'Free'
                                      : 'مجاني'
                                    : getDifficultyLabel(c.difficulty, locale)}
                                </Badge>
                                {Number(c.featuredOrder ?? 0) > 0 && (
                                  <Badge tone="info">
                                    {isEn
                                      ? `Priority #${formatNumber(c.featuredOrder)}`
                                      : `أولوية #${formatNumber(c.featuredOrder)}`}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                              <h3 className="text-sm font-extrabold text-bosla-ink line-clamp-2">
                                <button className="text-start hover:underline" type="button" onClick={()=>setRecord({id:c.id,type:'Course',title,fields:[c.instructor?.fullName,c.slug,getCourseStatusMeta(c.status,locale).label]})}><bdi>{title}</bdi></button>
                              </h3>
                              {isFullAdmin && <QuickEdit courseId={c.id} item={ver} onSaved={updated =>
                                setAllCourses(items => items.map(row => row.id === c.id ? { ...row, draftVersion: updated.draftVersion } : row))
                              } />}
                            </div>
                              <p className="text-[11px] text-bosla-muted tabular-nums">
                                {isEn ? 'Instructor: ' : 'المدرب: '}
                                <bdi>{c.instructor?.fullName || (isEn ? 'Unassigned' : 'غير محدد')}</bdi>
                                {c.category ? ` • ${pick(c.category, 'name').text || c.category.nameAr}` : ''} •{' '}
                                {isEn
                                  ? `${formatNumber(c._count?.enrollments ?? 0)} learners`
                                  : `${formatNumber(c._count?.enrollments ?? 0)} طالب مسجل`}
                              </p>
                              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-bosla-muted">
                                <span>{c.isFree ? (isEn ? 'Free' : 'مجاني') : c.allowIndividualPurchase === false
                                  ? (isEn ? 'Membership only' : 'عضوية فقط') : formatEgp(c.priceCents)}</span>
                                {!c.isFree && c.allowIndividualPurchase !== false && c.internationalPriceCents > 0 &&
                                  <bdi dir="ltr">USD {(c.internationalPriceCents / 100).toFixed(2)}</bdi>}
                                {ver?.durationMinutes > 0 && <span>{formatNumber(ver.durationMinutes)} {isEn ? 'min' : 'دقيقة'}</span>}
                                {c.includedInMembership && !c.isFree && c.allowIndividualPurchase !== false &&
                                  <span>{isEn ? 'Eligible for membership' : 'قابل للإدراج في العضوية'}</span>}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/instructor/courses/${c.id}`}>
                            <Button variant="primary" size="sm">
                              <ExternalLink className="h-3.5 w-3.5" />
                              {isEn ? 'Open Curriculum Builder' : 'فتح محرر المنهج'}
                            </Button>
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditCoursePanel(c)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            {isEn ? 'Edit Details' : 'تعديل البيانات'}
                          </Button>
                        </div>
                        <details className="rounded-lg border border-bosla-line">
                          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-bosla-muted">
                            {isEn ? 'More actions' : 'إجراءات أخرى'}
                          </summary>
                          <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleDuplicateCourse(c.id)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                            نسخ
                          </Button>
                          {c.status !== 'PUBLISHED' ? (
                            <Button
                              variant="gold"
                              size="sm"
                              onClick={() => void handleDirectCoursePublish(c.id)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              نشر فوري
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleUnpublish(c.id)}
                            >
                              إيقاف النشر
                            </Button>
                          )}

                          <DeleteCourseButton name={title} onConfirm={() => handleDeleteCourse(c.id, c.slug)}
                            impact={isEn
                              ? `Removing this course affects all instructors (${trainers}) and enrolled learners (${c._count?.enrollments ?? 0}). Courses without linked records are permanently deleted.`
                              : `هيتم حذف الكورس من الكتالوج ولوحات التحكم لكل المدربين. عدد المدربين: ${trainers}، المتدربين المسجلين: ${c._count?.enrollments ?? 0}، الشهادات: ${c._count?.certificates ?? 0}. لو مفيش سجلات مرتبطة، الحذف نهائي.`} />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#8CA2FF]/15">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="datetime-local"
                              dir="ltr"
                              aria-label={
                                isEn ? `Schedule publish time for ${title}` : `موعد جدولة نشر ${title}`
                              }
                              className="!w-48 min-h-[38px] rounded-lg border border-[#8CA2FF]/20 bg-bosla-deep px-2.5 text-xs text-bosla-ink focus:border-[#8CA2FF] focus:outline-none"
                              value={scheduleTimes[c.id] || ''}
                              onChange={(e) =>
                                setScheduleTimes((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                            />
                            <Button
                              variant="outline"
                              size="sm"
                              className="!min-h-[38px]"
                              onClick={() => void handleSchedule(c.id)}
                            >
                              <CalendarClock className="h-3.5 w-3.5" />
                              {isEn ? 'Schedule Publish' : 'جدولة النشر'}
                            </Button>
                          </div>
                        </div>
                        </details>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}


        {record && <QuickPanel item={record} logs={auditLogs} close={() => setRecord(undefined)} more={() => {
          setRecord(undefined);
          if(record.type === 'User') setSelectedUserId(record.id);
          else { const found = allCourses.find(row => row.id === record.id); if(found) openEditCoursePanel(found); }
        }}/>}
        {activeSection === 'media' && <AdminMediaControlPanel infrastructure={overview?.infrastructure} />}

        {activeSection === 'users' && (
          <div className="space-y-8">
            {selectedUserId ? (
              <AdminUserDetailPanel
                userId={selectedUserId}
                currentAdminId={user?.id}
                plans={plans}
                courses={allCourses}
                paths={paths}
                diplomas={diplomas}
                onClose={() => setSelectedUserId(null)}
                onGlobalRefresh={loadEverything}
              />
            ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Accounts & Roles (${formatNumber(filteredUsers.length)})`
                  : `إدارة الحسابات والأدوار (${formatNumber(filteredUsers.length)})`}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-bosla-muted absolute top-3 start-3 pointer-events-none" />
                  <input
                    type="search"
                    aria-label={isEn ? 'Search accounts' : 'بحث في الحسابات'}
                    placeholder={isEn ? 'Search by name or phone...' : 'ابحث بالاسم أو الهاتف...'}
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="min-h-[44px] w-56 rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] ps-9 pe-3 text-sm text-bosla-ink placeholder:text-bosla-muted/70 focus:border-[var(--bosla-accent)] focus:outline-none"
                  />
                </div>
                <select
                  aria-label={isEn ? 'Filter by role' : 'تصفية حسب الدور'}
                  value={userRoleFilter}
                  onChange={e => { setUserRoleFilter(e.target.value); rememberFilter('user', e.target.value); }}
                  className="min-h-[44px] rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] px-3 text-xs font-bold text-bosla-ink focus:border-[var(--bosla-accent)] focus:outline-none"
                >
                  <option value="ALL">
                    {isEn ? `All Roles (${formatNumber(users.length)})` : `جميع الأدوار (${formatNumber(users.length)})`}
                  </option>
                  {ALL_ASSIGNABLE_ROLES.map((r) => (
                    <option key={r.code} value={r.code}>
                      {getRoleLabel(r.code, locale)}
                    </option>
                  ))}
                </select>
                <Button variant="outline" size="sm" onClick={() => setCreateUserOpen(true)}>
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Add User' : 'إضافة مستخدم جديد'}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setInstModalOpen(true)}>
                  <UserPlus className="h-4 w-4" />
                  {isEn ? 'Add Instructor' : 'إضافة مدرب جديد'}
                </Button>
                <ReportExport report={() => [
                      'bosla-users',
                      isEn
                        ? ['ID', 'Name', 'Phone', 'Email', 'Role', 'Status', 'Created']
                        : ['المعرف', 'الاسم', 'الهاتف', 'البريد', 'الدور', 'الحالة', 'تاريخ التسجيل'],
                      filteredUsers.map((u) => [
                        u.id,
                        u.fullName,
                        u.phoneE164 || '',
                        u.email || '',
                        u.role,
                        u.status,
                        formatDate(u.createdAt),
                      ]),
                    ]} />
              </div>
            </div>

            {user && <ViewOptions owner={user.id} role={userRoleFilter} hidden={hiddenColumns} apply={(role,cols)=>{
              setUserRoleFilter(role); rememberFilter('user',role); hideColumns(cols);
            }} />}
            <Card className="overflow-hidden p-0 border-bosla-line bg-[var(--bosla-surface-card)]">
              <div className="overflow-x-auto">
                <DataTable aria-label={isEn?'Accounts and roles':'إدارة الحسابات والأدوار'} className="w-full text-start text-sm">
                  <thead>
                    <tr className="text-bosla-muted">
                      <th className="py-3.5 px-4 text-start">{isEn ? 'Name' : 'الاسم'}</th>
                      <th hidden={hiddenColumns.includes(0)} className="py-3.5 px-4 text-start">{isEn ? 'Phone / Email' : 'الهاتف / البريد'}</th>
                      <th hidden={hiddenColumns.includes(1)} className="py-3.5 px-4 text-start">{isEn ? 'Role' : 'الدور'}</th>
                      <th hidden={hiddenColumns.includes(2)} className="py-3.5 px-4 text-start">{isEn ? 'Status' : 'الحالة'}</th>
                      <th className="py-3.5 px-4 text-start">{isEn ? 'Quick Actions' : 'التحكم السريع'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.length === 0 ? (
                      <DataTableEmptyRow colSpan={5} className="py-10 text-sm">
                          {isEn
                            ? 'No accounts match your search and filter criteria.'
                            : 'لا توجد حسابات مطابقة لمعايير البحث والتصفية الحالية.'}
                      </DataTableEmptyRow>
                    ) : (
                      filteredUsers.map((u) => {
                      const uMeta = getUserStatusMeta(u.status, locale);
                      return (
                        <tr key={u.id} className="hover:bg-[var(--bosla-surface-raised)] transition-colors">
                          <td className="py-3 px-4 font-bold text-bosla-ink whitespace-nowrap">
                            <button className="hover:underline" onClick={()=>setRecord({id:u.id,type:'User',title:u.fullName,fields:[getRoleLabel(u.role,locale),u.phoneE164,u.email]})}><bdi>{u.fullName}</bdi></button>
                          </td>
                          <td hidden={hiddenColumns.includes(0)} className="py-3 px-4 text-bosla-muted font-mono text-xs whitespace-nowrap" dir="ltr">
                            {u.phoneE164 || u.email || '—'}
                          </td>
                          <td hidden={hiddenColumns.includes(1)} className="py-3 px-4">
                            <div className="flex flex-wrap gap-1.5">
                              <Badge tone={getRoleBadgeTone(u.role)} className="bosla-admin-pill-nowrap">
                                {getRoleLabel(u.role, locale)}
                              </Badge>
                              {(u.assignedUserRoles || [])
                                .map((a: any) => a.role?.code)
                                .filter((rc: string) => rc && rc !== u.role)
                                .map((rc: string) => (
                                  <Badge key={rc} tone={getRoleBadgeTone(rc)} className="bosla-admin-pill-nowrap">
                                    + {getRoleLabel(rc, locale)}
                                  </Badge>
                                ))}
                            </div>
                          </td>
                          <td hidden={hiddenColumns.includes(2)} className="py-3 px-4 whitespace-nowrap">
                            <Badge tone={uMeta.tone} className="bosla-admin-pill-nowrap">
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${
                                  uMeta.tone === 'success'
                                    ? 'bg-[#77E2B5]'
                                    : uMeta.tone === 'warning'
                                      ? 'bg-[#F5B94A]'
                                      : 'bg-[#FF9CAA]'
                                }`}
                              />
                              {uMeta.label}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              <Button
                                variant="outline"
                                size="sm"
                                className="!min-h-[36px]"
                                onClick={() => setSelectedUserId(u.id)}
                              >
                                <UserCog className="h-3.5 w-3.5 text-bosla-tealText" />
                                {isEn ? 'Manage 360°' : 'إدارة 360°'}
                              </Button>
                              <select
                                aria-label={isEn ? `Change role for ${u.fullName}` : `تغيير دور ${u.fullName}`}
                                value={u.role}
                                disabled={u.id === user?.id}
                                onChange={(e) =>
                                  void handleUserRoleChange(u.id, e.target.value, u.status)
                                }
                                className="min-h-[36px] rounded-lg border border-[#8CA2FF]/20 bg-bosla-deep px-2.5 text-xs font-bold text-bosla-ink focus:border-[#8CA2FF] focus:outline-none"
                              >
                                {ALL_ASSIGNABLE_ROLES.map((r) => (
                                  <option key={r.code} value={r.code}>
                                    {getRoleLabel(r.code, locale)}
                                  </option>
                                ))}
                              </select>

                              {u.id !== user?.id &&
                                (u.status !== 'SUSPENDED' ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="!min-h-[36px] !text-bosla-danger hover:!bg-[#FF9CAA]/15"
                                    onClick={() => void handleUserRoleChange(u.id, u.role, 'SUSPENDED')}
                                  >
                                    تعليق
                                  </Button>
                                ) : (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="!min-h-[36px] !border-[#77E2B5]/40 !text-bosla-success"
                                    onClick={() => void handleUserRoleChange(u.id, u.role, 'ACTIVE')}
                                  >
                                    تنشيط
                                  </Button>
                                ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                    )}
                  </tbody>
                </DataTable>
              </div>
            </Card>
          </div>
          )}
            {hasPerm('rbac.manage') && (
              <AdminEnterpriseSuitePanel
                forcedSection="rbac"
                hideTopSubNav
                courses={allCourses}
              />
            )}
          </div>
        )}

        {/* TAB: LEARNING PATHS, DIPLOMAS, CATEGORIES & GRADING */}
        {activeSection === 'paths_diplomas' && (
          <div className="space-y-8">
            {/* Categories */}
            <details className="rounded-xl border border-bosla-line bg-bosla-surface">
              <summary className="cursor-pointer px-5 py-4 font-semibold text-bosla-ink">
                {isEn ? 'Categories & Specialties' : 'الأقسام والتخصصات'}
              </summary>
              <div className="space-y-4 border-t border-bosla-line p-5">
              <form onSubmit={handleCreateCategory} className="flex flex-wrap items-center gap-3">
                <input
                  className={`${inputClassName} !w-full sm:!w-56`}
                  placeholder={isEn ? 'Category name (AR)' : 'اسم القسم بالعربية'}
                  value={catName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCatName(v);
                    if (!catSlugManual) setCatSlug(slugifyTitle(v, 'cat'));
                  }}
                  required
                />
                <input
                  dir="ltr"
                  className={`${inputClassName} !w-full sm:!w-48 font-mono text-xs`}
                  placeholder="slug-name"
                  value={catSlug}
                  onChange={(e) => {
                    setCatSlugManual(true);
                    setCatSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
                  }}
                  required
                />
                <Button type="submit" variant="primary" size="sm">
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Add Category' : 'إضافة قسم'}
                </Button>
              </form>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <span
                    key={cat.id}
                    className="inline-flex items-center gap-2 rounded-full border border-bosla-line bg-[var(--bosla-surface-raised)] px-3.5 py-1.5 text-xs font-bold text-bosla-ink tabular-nums"
                  >
                    <span>
                      {pick(cat, 'name').text || cat.nameAr} ({formatNumber(cat._count?.courses ?? 0)})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat.id)}
                      aria-label={isEn ? `Delete category ${cat.nameAr}` : `حذف قسم ${cat.nameAr}`}
                      className="text-[var(--bosla-status-danger)] hover:opacity-80 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              </div>
            </details>

            {/* Learning Paths */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-bosla-ink tabular-nums">
                  {isEn
                    ? `Learning Paths (${formatNumber(paths.length)})`
                    : `المسارات التعليمية (${formatNumber(paths.length)})`}
                </h2>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingPath(null);
                    setPathModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Create Learning Path' : 'إنشاء مسار تعلم'}
                </Button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {paths.map((p) => {
                  const st = getCourseStatusMeta(p.status, locale);
                  return (
                    <Card key={p.id} className="p-5 space-y-3 bosla-card-hover">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          {p.thumbnailUrl ? (
                            <img
                              src={p.thumbnailUrl}
                              alt={pick(p, 'title').text || p.titleAr}
                              className="h-12 w-16 shrink-0 rounded-lg object-cover border border-bosla-line bg-bosla-bg"
                            />
                          ) : null}
                          <h3 className="text-base font-extrabold text-bosla-ink truncate">
                            <bdi>{pick(p, 'title').text || p.titleAr}</bdi>
                          </h3>
                        </div>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="text-xs text-bosla-muted tabular-nums">
                        {isEn
                          ? `Includes ${formatNumber(p.courses?.length ?? 0)} courses`
                          : `يضم ${formatNumber(p.courses?.length ?? 0)} كورسات`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingPath(p);
                            setPathModalOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {isEn ? 'Edit Path' : 'تعديل المسار'}
                        </Button>
                        {p.status !== 'PUBLISHED' ? (
                          <Button
                            variant="success"
                            size="sm"
                            onClick={() =>
                              void apiFetch(`/admin/learning-paths/${p.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'PUBLISHED' }),
                              }).then(loadEverything)
                            }
                          >
                            نشر المسار
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void apiFetch(`/admin/learning-paths/${p.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'UNPUBLISHED' }),
                              }).then(loadEverything)
                            }
                          >
                            إيقاف النشر
                          </Button>
                        )}
                        {confirmDeletePathId === p.id ? (
                          <>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => void handleDeletePath(p.id)}
                            >
                              تأكيد حذف المسار
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeletePathId(null)}
                            >
                              إلغاء
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeletePathId(p.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-bosla-danger" />
                            حذف
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>

            {/* Diplomas & Submissions */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold text-bosla-ink flex items-center gap-2 tabular-nums">
                  <GraduationCap className="h-5 w-5 text-[var(--bosla-status-warning)]" />
                  {isEn
                    ? `Applied Diplomas & Capstone Projects (${formatNumber(diplomas.length)})`
                    : `الدبلومات التطبيقية وتقييم المشاريع (${formatNumber(diplomas.length)})`}
                </h2>
                <Button
                  variant="gold"
                  size="sm"
                  onClick={() => {
                    setEditingDiploma(null);
                    setDipModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Create New Diploma' : 'إنشاء دبلومة جديدة'}
                </Button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {diplomas.map((d) => {
                  const st = getCourseStatusMeta(d.status, locale);
                  return (
                    <Card key={d.id} className="p-5 space-y-3 bosla-card-hover">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-extrabold text-bosla-ink tabular-nums">
                          <bdi>{pick(d, 'title').text || d.titleAr}</bdi> ({formatNumber(d.totalHours)}{' '}
                          {isEn ? 'hrs' : 'ساعة'})
                        </h3>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <p className="text-xs text-bosla-muted tabular-nums">
                        {isEn
                          ? `Includes ${formatNumber(d.courses?.length ?? 0)} training courses`
                          : `تضم ${formatNumber(d.courses?.length ?? 0)} كورسات تدريبية`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingDiploma(d);
                            setDipModalOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {isEn ? 'Edit Diploma' : 'تعديل الدبلومة'}
                        </Button>
                        {d.status !== 'PUBLISHED' ? (
                          <Button
                            variant="success"
                            size="sm"
                            onClick={() =>
                              void apiFetch(`/admin/diplomas/${d.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'PUBLISHED' }),
                              }).then(loadEverything)
                            }
                          >
                            نشر الدبلومة
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void apiFetch(`/admin/diplomas/${d.id}/status`, {
                                method: 'POST',
                                body: JSON.stringify({ status: 'UNPUBLISHED' }),
                              }).then(loadEverything)
                            }
                          >
                            إيقاف النشر
                          </Button>
                        )}
                        {confirmDeleteDiplomaId === d.id ? (
                          <>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => void handleDeleteDiploma(d.id)}
                            >
                              تأكيد حذف الدبلومة
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteDiplomaId(null)}
                            >
                              إلغاء
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteDiplomaId(d.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-bosla-danger" />
                            حذف
                          </Button>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>

              {submissions.length > 0 && (
                <Card className="p-5 space-y-3">
                  <h3 className="text-base font-extrabold text-bosla-ink">
                    تسليمات مشاريع الدبلومات ({submissions.length})
                  </h3>
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-3.5 text-xs"
                    >
                      <div className="space-y-1 max-w-2xl">
                        <p className="font-extrabold text-bosla-ink">
                          {sub.user?.fullName} — {sub.assessment?.diploma?.titleAr}
                        </p>
                        <p className="text-bosla-muted line-clamp-2">{sub.submissionText}</p>
                        {sub.feedbackAr && (
                          <p className="text-bosla-tealText font-semibold">
                            ملاحظات التقييم: {sub.feedbackAr}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {sub.scorePercent !== null && (
                          <Badge tone={sub.passed ? 'success' : 'danger'}>
                            النتيجة: {sub.scorePercent}% ({sub.passed ? 'ناجح' : 'لم يجتز'})
                          </Badge>
                        )}
                        <Button
                          variant={sub.scorePercent === null ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => setGradingSubmission(sub)}
                        >
                          {sub.scorePercent === null ? 'مراجعة وتقييم المشروع' : 'تعديل التقييم'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          </div>
        )}


        {/* TAB: MEMBERSHIPS & SUBSCRIPTIONS */}
        {activeSection === 'memberships' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Membership Plans & Included Content (${formatNumber(plans.length)})`
                  : `خطط العضوية والمحتوى المشمول (${formatNumber(plans.length)})`}
              </h2>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingPlan(null);
                  setPlanModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {isEn ? 'Add Membership Plan' : 'إضافة باقة عضوية جديدة'}
              </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {plans.map((p) => {
                const rev = p.revisions?.[0];
                return (
                  <Card key={p.id} className="p-5 space-y-3 bosla-card-hover">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-extrabold text-bosla-ink">
                        <bdi>{pick(p, 'name').text || p.nameAr}</bdi>
                      </h3>
                      <div className="flex items-center gap-1.5">
                        <Badge tone="info">{getIntervalLabel(p.interval, locale)}</Badge>
                        <Badge tone={p.isActive ? 'success' : 'neutral'}>
                          {p.isActive ? (isEn ? 'Active' : 'مفعّلة') : isEn ? 'Paused' : 'موقوفة'}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-2xl font-extrabold text-bosla-ink tabular-nums">
                      {formatEgp(p.priceCents)}
                    </p>
                    <p className="text-xs text-bosla-muted tabular-nums">
                      {isEn
                        ? `Subscribers: ${formatNumber(p._count?.subscriptions ?? 0)} • Includes ${formatNumber(rev?.courses?.length ?? 0)} courses, ${formatNumber(rev?.learningPaths?.length ?? 0)} paths, ${formatNumber(rev?.diplomas?.length ?? 0)} diplomas`
                        : `المشتركون: ${formatNumber(p._count?.subscriptions ?? 0)} • تشمل ${formatNumber(rev?.courses?.length ?? 0)} كورس، ${formatNumber(rev?.learningPaths?.length ?? 0)} مسار، و${formatNumber(rev?.diplomas?.length ?? 0)} دبلومة`}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingPlan(p);
                        setPlanModalOpen(true);
                      }}
                    >
                      {isEn ? 'Edit Pricing & Included Programs' : 'تعديل السعر والمحتوى المشمول'}
                    </Button>
                  </Card>
                );
              })}
            </div>

            {paymentsData && (
              <div className="space-y-6">
                <Card className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-extrabold text-bosla-ink tabular-nums">
                      {isEn
                        ? `Active & Past Subscriptions (${formatNumber((paymentsData.subscriptions ?? []).length)})`
                        : `الاشتراكات النشطة والسابقة (${formatNumber((paymentsData.subscriptions ?? []).length)})`}
                    </h3>
                    <ReportExport report={() => [
                          'bosla-subscriptions',
                          isEn
                            ? ['Subscriber', 'Phone', 'Plan', 'Status', 'Expires At']
                            : ['المشترك', 'الهاتف', 'الباقة', 'الحالة', 'تاريخ الانتهاء'],
                          (paymentsData.subscriptions ?? []).map((s: any) => [
                            s.user?.fullName || '',
                            s.user?.phoneE164 || '',
                            s.plan?.nameAr || '',
                            s.status,
                            formatDate(s.currentPeriodEnd),
                          ]),
                    ]} />
                  </div>
                  {(paymentsData.subscriptions ?? []).length === 0 ? (
                    <p className="text-xs text-bosla-muted">
                      {isEn ? 'No subscriptions recorded yet.' : 'لا توجد اشتراكات مسجلة حتى الآن.'}
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {(paymentsData.subscriptions ?? []).slice(0, 25).map((sub: any) => (
                        <div
                          key={sub.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-3"
                        >
                          <div>
                            <p className="font-extrabold text-bosla-ink">
                              <bdi>{sub.user?.fullName}</bdi> —{' '}
                              <bdi>{pick(sub.plan, 'name').text || sub.plan?.nameAr}</bdi>
                            </p>
                            <p className="text-bosla-muted tabular-nums">
                              <span dir="ltr">{sub.user?.phoneE164}</span> •{' '}
                              {isEn ? 'Expires: ' : 'ينتهي: '}
                              {formatDate(sub.currentPeriodEnd)}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={sub.status === 'ACTIVE' ? 'success' : 'neutral'}>
                              {sub.status}
                            </Badge>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'ACTIVE', 30)}
                            >
                              {isEn ? 'Extend +30 Days' : 'تمديد +30 يوم'}
                            </Button>
                            {sub.status !== 'CANCELLED' ? (
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'CANCELLED')}
                              >
                                {isEn ? 'Cancel' : 'إلغاء'}
                              </Button>
                            ) : (
                              <Button
                                variant="success"
                                size="sm"
                                onClick={() => void handleUpdateSubscriptionStatus(sub.id, 'ACTIVE')}
                              >
                                {isEn ? 'Reactivate' : 'إعادة تفعيل'}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card id="transactions" className="scroll-mt-24 p-6 space-y-4">
                  <input type="search" value={orderFilter} onChange={event => setOrderFilter(event.target.value)}
                    aria-label={isEn ? 'Order number' : 'رقم الطلب'} placeholder={isEn ? 'Search by order number' : 'ابحث برقم الطلب'}
                    className="min-h-11 w-full rounded-lg border border-bosla-line bg-bosla-surface px-3 text-bosla-ink" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-extrabold text-bosla-ink tabular-nums">
                      {isEn
                        ? `Recent Payment Transactions (${formatNumber(matchingPayments.length)})`
                        : `أحدث معاملات الدفع (${formatNumber(matchingPayments.length)})`}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowWebhooks((v) => !v)}
                      >
                        <Sliders className="h-4 w-4" />
                        {showWebhooks
                          ? isEn
                            ? 'Hide Webhooks Log'
                            : 'إخفاء سجل Webhooks'
                          : isEn
                            ? `Inspect Webhooks (${formatNumber((paymentsData.webhooks ?? []).length)})`
                            : `فحص سجل Webhooks (${formatNumber((paymentsData.webhooks ?? []).length)})`}
                      </Button>
                      <ReportExport report={() => [
                            'bosla-payments',
                            isEn
                              ? ['Customer', 'Plan / Event', 'Order ID', 'Amount (EGP)', 'Status']
                              : ['العميل', 'الباقة / الفعالية', 'رقم الطلب', 'المبلغ (جنيه)', 'الحالة'],
                            matchingPayments.map((tx: any) => [
                              tx.user?.fullName || '',
                              tx.plan?.nameAr || tx.event?.titleAr || '',
                              tx.merchantOrderId,
                              (tx.amountCents / 100).toFixed(2),
                              tx.status,
                            ]),
                    ]} />
                    </div>
                  </div>
                  {matchingPayments.length === 0 ? (
                    <p className="text-xs text-bosla-muted">
                      {isEn ? 'No payment transactions recorded yet.' : 'لا توجد معاملات دفع مسجلة حتى الآن.'}
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {matchingPayments.slice(0, 20).map((tx: any) => {
                        const pMeta = getPaymentStatusMeta(tx.status, locale);
                        return (
                          <div
                            key={tx.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line p-3"
                          >
                            <span>
                              <strong>
                                <bdi>{tx.user?.fullName}</bdi>
                              </strong>{' '}
                              —{' '}
                              <bdi>
                                {pick(tx.plan, 'name').text ||
                                  pick(tx.event, 'title').text ||
                                  tx.plan?.nameAr ||
                                  tx.event?.titleAr ||
                                  (isEn ? 'Online Transaction' : 'معاملة إلكترونية')}
                              </bdi>{' '}
                              (<code dir="ltr">{tx.merchantOrderId}</code>)
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-bold tabular-nums">{formatEgp(tx.amountCents)}</span>
                              <Badge tone={pMeta.tone}>{pMeta.label}</Badge>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showWebhooks && (
                    <div className="pt-3 border-t border-bosla-line space-y-2 text-xs">
                      <p className="font-extrabold text-[var(--bosla-accent)]">
                        {isEn
                          ? 'Payment Gateway Callback Log (Webhook Events)'
                          : 'سجل استجابات بوابة الدفع (Webhook Events)'}
                      </p>
                      {(paymentsData.webhooks ?? []).slice(0, 20).map((wh: any) => (
                        <div
                          key={wh.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-bosla-line bg-[var(--bosla-surface-raised)] px-3 py-2"
                        >
                          <span dir="ltr" className="font-mono text-bosla-muted">
                            {wh.provider} • {wh.eventType} • {wh.externalId}
                          </span>
                          <Badge tone={wh.processed ? 'success' : 'warning'}>
                            {wh.processed
                              ? isEn
                                ? 'Processed'
                                : 'معالج'
                              : isEn
                                ? 'Pending'
                                : 'معلق'}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>
        )}


        {activeSection === 'analytics' && (
          <AdminEnterpriseSuitePanel
            forcedSection="analytics"
            hideTopSubNav
            courses={allCourses}
          />
        )}

        {activeSection === 'audit' && (
          <div className="space-y-8">
            <AdminEnterpriseSuitePanel
              forcedSection="audit"
              hideTopSubNav
              courses={allCourses}
            />
            <Card className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold text-bosla-ink tabular-nums">
                  {isEn
                    ? `Admin Operations & Audit Log (${formatNumber(auditLogs.length)})`
                    : `سجل العمليات والأحداث الإدارية (${formatNumber(auditLogs.length)})`}
                </h2>
                <input
                  type="search"
                  aria-label={isEn ? 'Filter audit log' : 'تصفية سجل الأحداث'}
                  placeholder={isEn ? 'Filter by action or actor...' : 'صفّ بالعملية أو اسم المنفذ...'}
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="min-h-[40px] w-60 rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] px-3 text-xs text-bosla-ink placeholder:text-bosla-muted/70 focus:border-[var(--bosla-accent)] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5 max-h-96 overflow-y-auto text-xs">
                {auditLogs
                  .filter((log) => {
                    if (!auditSearch.trim()) return true;
                    const q = auditSearch.trim().toLowerCase();
                    return (
                      (log.action || '').toLowerCase().includes(q) ||
                      (log.actor?.fullName || '').toLowerCase().includes(q) ||
                      (log.entityType || '').toLowerCase().includes(q)
                    );
                  })
                  .map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line py-2.5 px-1 tabular-nums"
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <code
                        dir="ltr"
                        className="rounded bg-[var(--bosla-surface-raised)] px-1.5 py-0.5 font-mono font-bold text-[var(--bosla-accent)]"
                      >
                        {log.action}
                      </code>
                      <span>
                        <bdi>{log.actor?.fullName || (isEn ? 'System' : 'النظام')}</bdi> ({log.entityType})
                      </span>
                    </span>
                    <span className="text-bosla-muted">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {activeSection === 'lms' && (
          <AdminEnterpriseSuitePanel
            forcedSection="lms"
            hideTopSubNav
            courses={allCourses}
          />
        )}

        {activeSection === 'events' && (
          <AdminOfflineEventsPanel
            events={offlineEvents}
            users={users}
            onReload={loadEverything}
          />
        )}

        {activeSection === 'communities' && <AdminCommunitiesPanel />}

        {activeSection === 'instructor_collab' && (
          <AdminInstructorCollabPanel
            allCourses={allCourses}
            pushToast={pushToast}
          />
        )}

        {activeSection === 'instructor_applications' && (
          <AdminInstructorApplicationsPanel
            onPendingCountChange={(nextPending) => {
              setInstructorAppsPendingCount(nextPending);
            }}
          />
        )}

        {activeSection === 'support' && (
          <div className="space-y-8">
            {hasPerm('membership.grant') && (
              <AdminSupportManualGrantPanel onGranted={loadEverything} />
            )}
            {(hasPerm('support.manage') || hasPerm('users.manage')) && (
              <>
            <Card className="p-6 space-y-4">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink tabular-nums">
                <ShieldAlert className="h-5 w-5 text-[var(--bosla-status-danger)]" />
                {isEn
                  ? `Account Recovery Help Requests (${formatNumber(recoveryRequests.length)})`
                  : `طلبات مساعدة استرداد الحساب (${formatNumber(recoveryRequests.length)})`}
              </h2>
              {recoveryRequests.length === 0 ? (
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'No pending recovery requests.' : 'لا توجد طلبات استرداد معلقة.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {recoveryRequests.map((req) => {
                    const rMeta = getRecoveryStatusMeta(req.status, locale);
                    return (
                      <div
                        key={req.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line p-4 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-bosla-ink">
                            <bdi>{req.fullName}</bdi> — <span dir="ltr">{req.phoneE164}</span>
                          </p>
                          <p className="text-bosla-muted mt-1">
                            <bdi>{req.notes}</bdi>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={rMeta.tone}>{rMeta.label}</Badge>
                          {req.status === 'PENDING' && (
                            <>
                              <Button
                                variant="success"
                                size="sm"
                                onClick={() => void handleResolveRecovery(req.id, 'APPROVED')}
                              >
                                {isEn ? 'Approve & Issue Reset Code' : 'اعتماد وإصدار رمز تعيين'}
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => void handleResolveRecovery(req.id, 'REJECTED')}
                              >
                                {isEn ? 'Reject' : 'رفض'}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

              </>
            )}
            {hasPerm('support.manage') && (
              <AdminEnterpriseSuitePanel
                forcedSection="support"
                hideTopSubNav
                courses={allCourses}
              />
            )}
          </div>
        )}

        {activeSection === 'finance' && (
          <div className="space-y-8">
            {(isFullAdmin || hasPerm('instructor.finance.manage')) && (
              <AdminFinanceProgramsPanel
                courses={allCourses}
                paths={paths}
                diplomas={diplomas}
                users={users}
                onReload={loadEverything}
              />
            )}
            {(isFullAdmin || hasPerm('finance.dashboard.read') || hasPerm('instructor.finance.manage')) && (
              <AdminEnterpriseSuitePanel
                forcedSection="finance"
                hideTopSubNav
                courses={allCourses}
              />
            )}
          </div>
        )}

        {activeSection === 'sellers' && (
          <AdminEnterpriseSuitePanel
            forcedSection="sellers"
            hideTopSubNav
            courses={allCourses}
          />
        )}

        {activeSection === 'coupons' && (
          <AdminCouponsAndTemplatesPanel
            mode="coupons"
            courses={allCourses}
            paths={paths}
            diplomas={diplomas}
            plans={plans}
          />
        )}

        {activeSection === 'consultations' && children}
        {activeSection === 'crm' && (
          <div className="space-y-4">
            <Link href="/admin/company-consultations" className="inline-flex min-h-11 items-center rounded-xl border border-bosla-line px-4 text-sm font-bold text-bosla-ink">
              {isEn ? 'Company consultation requests' : 'طلبات استشارة الشركات'}
            </Link>
            <AdminCrmProfessionalPanel courses={allCourses} />
          </div>
        )}

        {activeSection === 'b2b' && (
          <AdminEnterpriseSuitePanel
            forcedSection="b2b"
            hideTopSubNav
            courses={allCourses}
          />
        )}

        {activeSection === 'certificates' && (
          <div className="space-y-8">
            <AdminCouponsAndTemplatesPanel
              mode="templates"
              courses={allCourses}
              paths={paths}
              diplomas={diplomas}
              plans={plans}
            />
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Issued Certificates (${formatNumber(certificates.length)})`
                  : `الشهادات الصادرة (${formatNumber(certificates.length)})`}
              </h2>
              <div className="space-y-2 text-xs">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex flex-wrap items-center justify-between rounded-xl border border-bosla-line p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-extrabold">
                          <bdi>{cert.recipientNameAr}</bdi>
                        </p>
                        <Badge
                          tone={
                            cert.kind === 'ACCREDITED_PROGRAM'
                              ? 'success'
                              : cert.kind === 'COMPETENCY'
                                ? 'purple'
                                : 'neutral'
                          }
                        >
                          {cert.kind === 'ACCREDITED_PROGRAM'
                            ? isEn
                              ? 'Accredited Program Certificate'
                              : 'شهادة برنامج معتمد'
                            : cert.kind === 'COMPETENCY'
                              ? isEn
                                ? 'Competency Certificate'
                                : 'شهادة تدريب مهني وكفاءة'
                              : isEn
                                ? 'Completion Certificate'
                                : 'شهادة إتمام وحضور'}
                        </Badge>
                      </div>
                      <p className="text-bosla-muted">
                        <bdi>{pick(cert, 'title').text || cert.titleAr}</bdi> •{' '}
                        <code dir="ltr">{cert.certificateCode}</code>
                      </p>
                    </div>
                    {cert.revokedAt ? (
                      <div className="flex items-center gap-2">
                        <Badge tone="danger">{isEn ? 'Revoked' : 'ملغاة'}</Badge>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void apiFetch(`/admin/certificates/${cert.id}/restore`, {
                              method: 'POST',
                            }).then(loadEverything)
                          }
                        >
                          {isEn ? 'Restore Certificate' : 'استعادة الشهادة'}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void apiFetch(`/admin/certificates/${cert.id}/revoke`, {
                            method: 'POST',
                          }).then(loadEverything)
                        }
                      >
                        {isEn ? 'Revoke Certificate' : 'إلغاء الشهادة'}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
            <AdminRecommendationsPanel />
          </div>
        )}

        {activeSection === 'live_editor' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={liveArea === 'editor' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setLiveArea('editor')}
              >
                {t('admin.liveEditorBtn')}
              </Button>
              <Button
                variant={liveArea === 'sections' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setLiveArea('sections')}
              >
                {isEn ? 'Public Section Visibility' : 'إظهار وإخفاء الأقسام العامة'}
              </Button>
            </div>
            {liveArea === 'editor' ? (
              <AdminLiveSiteEditorPanel
                onNavigateToPlansManagement={() => navigateToSection('memberships')}
              />
            ) : (
              <AdminSectionVisibilityPanel />
            )}
          </div>
        )}

        {activeSection === 'cms_leads' && (
          <div className="space-y-8">
            <AdminCmsExtrasPanel />
            <AdminCmsSettingsPanel courses={allCourses} />
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-bosla-ink tabular-nums">
                {isEn
                  ? `Static & Info CMS Pages (${formatNumber(cmsPages.length)})`
                  : `صفحات الموقع التعريفية (${formatNumber(cmsPages.length)})`}
              </h2>
              <div className="grid gap-3 sm:grid-cols-3 text-xs">
                {cmsPages.map((pg) => (
                  <div
                    key={pg.id}
                    className="rounded-xl border border-bosla-line p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-extrabold text-bosla-ink">
                          <bdi>{pick(pg, 'title').text || pg.titleAr}</bdi>
                        </p>
                        <Badge tone={pg.isPublished ? 'success' : 'neutral'}>
                          {pg.isPublished ? (isEn ? 'Published' : 'منشورة') : isEn ? 'Hidden' : 'مخفية'}
                        </Badge>
                      </div>
                      <p dir="ltr" className="font-mono text-bosla-muted mt-1">
                        /{pg.slug}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingPage(pg)}
                    >
                      <FileEdit className="h-3.5 w-3.5" />
                      {isEn ? 'Edit Page Data' : 'تعديل بيانات الصفحة'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>

          </div>
        )}

        {activeSection === 'careers' && <AdminCareersWorkspacePanel />}

        {(activeSection === 'settings' || activeSection === 'settings_whatsapp') && (
          <div className="space-y-6">
            <nav
              aria-label={isEn ? 'Settings and External Integrations' : 'أقسام الإعدادات والتكاملات الخارجية'}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bosla-line bg-bosla-surface p-3 sm:px-4"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-bosla-muted">
                <span>{isEn ? 'Settings' : 'الإعدادات'}</span>
                <span aria-hidden="true">/</span>
                <span>{isEn ? 'External Integrations' : 'التكاملات الخارجية'}</span>
                {activeSection === 'settings_whatsapp' && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span className="font-semibold text-bosla-tealText">
                      {isEn ? 'WhatsApp Verification' : 'التحقق عبر واتساب'}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/admin/settings"
                  onClick={() => setSettingsFocus('all')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeSection === 'settings' && settingsFocus === 'all'
                      ? 'bg-bosla-primary text-bosla-ctaInk'
                      : 'border border-bosla-line bg-bosla-abyss/50 text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  {isEn ? 'General, Google & SMTP' : 'الإعدادات العامة والبريد'}
                </Link>
                <Link
                  href="/admin/settings?section=assistant"
                  onClick={() => setSettingsFocus('assistant')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeSection === 'settings' && settingsFocus === 'assistant'
                      ? 'bg-bosla-primary text-bosla-ctaInk'
                      : 'border border-bosla-line bg-bosla-abyss/50 text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  {isEn ? 'Ask Sara (Muse AI)' : 'المساعد الذكي (اسأل سارة)'}
                </Link>
                <Link
                  href="/admin/settings?section=payments"
                  onClick={() => setSettingsFocus('paymob')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeSection === 'settings' && settingsFocus === 'paymob'
                      ? 'bg-bosla-primary text-bosla-ctaInk'
                      : 'border border-bosla-line bg-bosla-abyss/50 text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  {isEn ? 'Payment Settings (Paymob, Kashier, Sha7nawy, EasyKash)' : 'إعدادات الدفع (Paymob • Kashier • شحناوي • EasyKash)'}
                </Link>
                <Link
                  href="/admin/settings/integrations/whatsapp"
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeSection === 'settings_whatsapp'
                      ? 'bg-bosla-primary text-bosla-ctaInk'
                      : 'border border-bosla-line bg-bosla-abyss/50 text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  {isEn ? 'WhatsApp OTP (ArabyBot)' : 'التحقق عبر واتساب (ArabyBot)'}
                </Link>
              </div>
            </nav>

            {activeSection === 'settings' && (
              <div className="space-y-8">
                {settingsFocus === 'assistant' && <AdminMuseAssistantSettingsCard />}
                {settingsFocus === 'all' && (
                  <>
                    <div className="grid gap-4 lg:grid-cols-2">
                      <AdminAvatarForm />
                      <AdminAvatarForm brand />
                    </div>
                    <AdminAppearanceSettingsCard />
                    <AdminMuseAssistantSettingsCard />
                    <AdminGoogleAndMailSettingsPanel mode="both" />
                    <AdminPaymentGatewaysPanel />
                  </>
                )}
                {settingsFocus === 'paymob' && <AdminPaymentGatewaysPanel />}
              </div>
            )}

            {activeSection === 'settings_whatsapp' && <AdminWhatsAppOtpSettingsPanel />}
          </div>
        )}
          </>
        )}

        {/* Modular Admin Course Create Modal */}
        <AdminCreateCourseModal
          open={createCourseOpen}
          onClose={() => setCreateCourseOpen(false)}
          categories={categories}
          users={users}
          onCreated={async (created, openEditorAfter) => {
            if (openEditorAfter && created?.id) {
              router.push(`/instructor/courses/${created.id}`);
              return;
            }
            await loadEverything();
            navigateToSection('editorial');
          }}
        />

        {/* Create Instructor Modal */}
        <NativeModal
          open={instModalOpen}
          onClose={() => setInstModalOpen(false)}
          title={isEn ? 'Create New Instructor Account' : 'إنشاء حساب مدرب جديد'}
        >
          <form onSubmit={handleCreateInstructor} className="space-y-4">
            <Field id="ai-name" label={isEn ? 'Full Name' : 'الاسم الكامل'} required>
              <TextInput
                id="ai-name"
                value={instName}
                onChange={(e) => setInstName(e.target.value)}
                required
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="ai-phone" label={isEn ? 'Mobile Phone' : 'رقم الهاتف المحمول'} required>
                <TextInput
                  id="ai-phone"
                  dir="ltr"
                  value={instPhone}
                  onChange={(e) => setInstPhone(e.target.value)}
                  placeholder="01012345678"
                  required
                />
              </Field>
              <Field id="ai-email" label={isEn ? 'Email (optional)' : 'البريد الإلكتروني (اختياري)'}>
                <TextInput
                  id="ai-email"
                  type="email"
                  dir="ltr"
                  value={instEmail}
                  onChange={(e) => setInstEmail(e.target.value)}
                />
              </Field>
            </div>
            <Field id="ai-head" label={isEn ? 'Specialty / Headline' : 'التخصص / المسمى الوظيفي'}>
              <TextInput
                id="ai-head"
                value={instHeadline}
                onChange={(e) => setInstHeadline(e.target.value)}
              />
            </Field>
            <Field id="ai-pass" label={isEn ? 'Temporary Password' : 'كلمة المرور المؤقتة'} required>
              <PasswordInput
                id="ai-pass"
                value={instPassword}
                onChange={(e) => setInstPassword(e.target.value)}
                required
              />
            </Field>
            <Button type="submit" variant="primary" className="w-full">
              {isEn ? 'Create Instructor Account' : 'إنشاء حساب المدرب'}
            </Button>
          </form>
        </NativeModal>

        {/* Modular Path, Diploma, Grading, Membership & Page Modals */}
        <AdminPathFormModal
          open={pathModalOpen}
          editingPath={editingPath}
          onClose={() => {
            setPathModalOpen(false);
            setEditingPath(null);
          }}
          allCourses={allCourses}
          onSaved={loadEverything}
        />

        <AdminDiplomaFormModal
          open={dipModalOpen}
          editingDiploma={editingDiploma}
          onClose={() => {
            setDipModalOpen(false);
            setEditingDiploma(null);
          }}
          allCourses={allCourses}
          onSaved={loadEverything}
        />

        <AdminGradeSubmissionModal
          submission={gradingSubmission}
          onClose={() => setGradingSubmission(null)}
          onGraded={loadEverything}
        />

        <AdminMembershipPlanModal
          open={planModalOpen}
          plan={editingPlan}
          onClose={() => {
            setPlanModalOpen(false);
            setEditingPlan(null);
          }}
          allCourses={allCourses}
          paths={paths}
          diplomas={diplomas}
          onSaved={loadEverything}
        />

        <AdminCmsPageModal
          page={editingPage}
          onClose={() => setEditingPage(null)}
          onSaved={loadEverything}
        />

        <AdminCreateUserModal
          open={createUserOpen}
          onClose={() => setCreateUserOpen(false)}
          onCreated={loadEverything}
        />

        <AdminCommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          items={commandItems}
        />
      </div>
    </DashboardShell>
  );
}
