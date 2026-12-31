'use client';

import { TextInput } from '@/components/ui/FormControls';
import { DataTable } from '@/components/ui/DataTable';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgeDollarSign,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSearch,
  LifeBuoy,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  ALL_ASSIGNABLE_ROLES,
  getCommissionStatusMeta,
  getOrderStatusMeta,
  getPayoutStatusMeta,
  getRoleBadgeTone,
  getRoleLabel,
  getSellerStatusMeta,
} from '@/lib/labels';
import { BentoKpiCard } from '@/components/dashboard/DashboardWidgets';
import { AdminCrmProfessionalPanel } from '@/components/admin/AdminCrmProfessionalPanel';
import { AlertBanner, Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';

export type EnterpriseSubTab =
  | 'rbac'
  | 'sellers'
  | 'finance'
  | 'crm'
  | 'b2b'
  | 'lms'
  | 'support'
  | 'analytics'
  | 'audit';

function getTicketStatusMeta(
  status: string,
  isEn: boolean,
): { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' | 'purple' } {
  const map: Record<
    string,
    { ar: string; en: string; tone: 'info' | 'warning' | 'success' | 'neutral' | 'purple' }
  > = {
    OPEN: { ar: 'مفتوحة — بانتظار الرد', en: 'Open — Awaiting Reply', tone: 'warning' },
    IN_PROGRESS: { ar: 'قيد المعالجة', en: 'In Progress', tone: 'info' },
    WAITING_USER: { ar: 'بانتظار رد العميل', en: 'Waiting on Customer', tone: 'purple' },
    RESOLVED: { ar: 'تم الحل', en: 'Resolved', tone: 'success' },
    CLOSED: { ar: 'مغلقة نهائياً', en: 'Closed', tone: 'neutral' },
  };
  const entry = map[status];
  if (!entry) return { label: status, tone: 'info' };
  return { label: isEn ? entry.en : entry.ar, tone: entry.tone };
}

function getTicketPriorityMeta(
  priority: string,
  isEn: boolean,
): { label: string; tone: 'neutral' | 'info' | 'warning' | 'danger' } {
  const map: Record<
    string,
    { ar: string; en: string; tone: 'neutral' | 'info' | 'warning' | 'danger' }
  > = {
    LOW: { ar: 'عادية', en: 'Low', tone: 'neutral' },
    MEDIUM: { ar: 'متوسطة', en: 'Medium', tone: 'info' },
    HIGH: { ar: 'مرتفعة', en: 'High', tone: 'warning' },
    URGENT: { ar: 'عاجلة', en: 'Urgent', tone: 'danger' },
  };
  const entry = map[priority];
  if (!entry) return { label: priority, tone: 'neutral' };
  return { label: isEn ? entry.en : entry.ar, tone: entry.tone };
}

function getTicketCategoryLabel(category: string, isEn: boolean): string {
  const map: Record<string, { ar: string; en: string }> = {
    TECHNICAL: { ar: 'دعم تقني وتشغيل الفيديو', en: 'Technical & Video Playback Support' },
    BILLING: { ar: 'المدفوعات والفواتير', en: 'Payments & Invoices' },
    CONTENT: { ar: 'المحتوى والاختبارات', en: 'Content & Quizzes' },
    CERTIFICATES: { ar: 'الشهادات والتحقق', en: 'Certificates & Verification' },
    OTHER: { ar: 'استفسار عام', en: 'General Inquiry' },
  };
  const entry = map[category];
  if (!entry) return category;
  return isEn ? entry.en : entry.ar;
}

function getReconciliationCheckLabel(chk: any, isEn: boolean): string {
  const REC_EN: Record<string, string> = {
    'REC-01': 'Collected Payments match Order Allocations (Payments vs Allocations)',
    'REC-02': 'Total Order Payments match Order Item Allocations (Orders vs OrderItems)',
    'REC-03': 'Commission Net Formula Accuracy (Applied - Reversed = Net)',
    'REC-04': 'No Commissions Recorded on Monthly or Annual Subscriptions',
    'REC-05': 'Maker-Checker Integrity & Zero Negative Payouts',
    'REC-06': 'No Duplicate Commission Entries Across Active Settlements',
  };
  if (isEn) return chk.nameEn || REC_EN[chk.code] || chk.nameAr;
  return chk.nameAr;
}

const permissionNames: Record<string, string> = {
  'rbac.manage': 'إدارة الأدوار والصلاحيات',
  'audit.read': 'قراءة سجل التدقيق',
  'settings.manage': 'إدارة الإعدادات',
  'courses.manage': 'إدارة الكورسات',
  'courses.publish': 'نشر الكورسات',
  'courses.teach_assigned': 'تدريس الكورسات المسندة',
  'training.coordinate': 'تنسيق التدريب',
  'attendance.manage': 'إدارة الحضور',
  'lms.grade': 'تقييم المتدربين',
  'certificates.issue': 'إصدار الشهادات',
  'certificates.revoke': 'إلغاء الشهادات',
  'events.manage': 'إدارة الفعاليات',
  'community.moderate': 'الإشراف على المجتمع',
  'orders.read': 'عرض الطلبات',
  'orders.manual_payment': 'تسجيل دفع يدوي',
  'orders.refund': 'رد مبالغ الطلبات',
  'payments.allocate_manual': 'توزيع الدفعات اليدوية',
  'finance.dashboard.read': 'عرض التقارير المالية',
  'finance.expenses.manage': 'إدارة المصروفات',
  'finance.period.close': 'إقفال الفترة المالية',
  'finance.reconcile': 'مطابقة المدفوعات',
  'instructor.finance.manage': 'إدارة حسابات المدربين',
  'sellers.manage': 'إدارة البائعين',
  'sellers.portal': 'لوحة البائع',
  'commissions.rules.manage': 'إدارة قواعد العمولات',
  'commissions.approve': 'اعتماد العمولات',
  'settlements.create': 'إنشاء التسويات',
  'settlements.approve': 'اعتماد التسويات',
  'settlements.payout': 'صرف التسويات',
  'crm.manage': 'إدارة العملاء',
  'b2b.manage': 'إدارة الشركات',
  'b2b.org_admin': 'إدارة حساب الشركة',
  'support.manage': 'إدارة الدعم',
  'membership.grant': 'منح العضويات',
  'recommendations.manage': 'إدارة التوصيات',
  'careers.manage': 'إدارة الوظائف',
  'careers.applications.manage': 'إدارة طلبات التوظيف',
  'learning.access': 'الوصول إلى التعلم',
};

export function AdminEnterpriseSuitePanel({
  initialSection = 'sellers',
  forcedSection,
  hideTopSubNav = false,
  courses = [],
}: {
  initialSection?: EnterpriseSubTab;
  forcedSection?: EnterpriseSubTab;
  hideTopSubNav?: boolean;
  courses?: any[];
}) {
  const { user, pushToast } = useAuth();
  const { locale, isEn, formatNumber, formatDate, formatDateTime } = useI18n();
  const [section, setSection] = useState<EnterpriseSubTab>(forcedSection || initialSection);
  const [busy, setBusy] = useState(false);

  // RBAC & Audit
  const [matrix, setMatrix] = useState<any>(null);
  const [rbacUsers, setRbacUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditQuery, setAuditQuery] = useState('');

  // Sellers & Commissions
  const [sellers, setSellers] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [ruleForm, setRuleForm] = useState({ courseId: '', sellerId: '', fixedAmountEgp: '100', capPercent: '50' });
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});

  // Finance, Orders, Settlements, Reconciliation, Expenses
  const [orders, setOrders] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [financeDash, setFinanceDash] = useState<any>(null);
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [settleForm, setSettleForm] = useState({
    sellerId: '',
    periodYear: String(new Date().getFullYear()),
    periodMonth: String(new Date().getMonth() + 1),
    minPayoutEgp: '500',
  });
  const [expenseForm, setExpenseForm] = useState({
    categoryAr: 'تسويق وإعلانات داخلية',
    descriptionAr: '',
    amountEgp: '',
    incurredAt: new Date().toISOString().slice(0, 10),
  });

  // B2B
  const [orgs, setOrgs] = useState<any[]>([]);
  const [orgForm, setOrgForm] = useState({ nameAr: '', type: 'COMPANY', contactNameAr: '', contactPhone: '', seatCapacity: '25' });

  // LMS Advanced
  const [sessions, setSessions] = useState<any[]>([]);
  const [questionBank, setQuestionBank] = useState<any>(null);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [sessionForm, setSessionForm] = useState({ courseId: '', titleAr: '', sessionType: 'ONLINE_LIVE', startsAt: '', endsAt: '', manualMeetingUrl: '' });
  const [qbForm, setQbForm] = useState({ courseId: '', questionType: 'MCQ', promptAr: '', correctAnswer: 'a' });

  // Support & Analytics
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});
  const [ticketInternalNote, setTicketInternalNote] = useState<Record<string, boolean>>({});
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<string>('ALL');
  const [ticketPriorityFilter, setTicketPriorityFilter] = useState<string>('ALL');
  const [analytics, setAnalytics] = useState<any>(null);

  const perms = new Set(user?.permissions || []);
  const isSuper = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN' || (user?.roles || []).includes('SUPER_ADMIN');
  const can = (p: string) => isSuper || perms.has(p);

  const loadSection = useCallback(async (sec: EnterpriseSubTab) => {
    try {
      if (sec === 'rbac' && can('rbac.manage')) {
        const [m, u, a] = await Promise.all([
          apiFetch('/rbac/matrix'),
          apiFetch('/rbac/users'),
          apiFetch('/rbac/audit-logs?limit=50'),
        ]);
        setMatrix(m);
        setRbacUsers(Array.isArray(u) ? u : []);
        setAuditLogs(Array.isArray(a) ? a : []);
      } else if (sec === 'audit' && can('audit.read')) {
        const a = await apiFetch('/rbac/audit-logs?limit=80');
        setAuditLogs(Array.isArray(a) ? a : []);
      } else if (sec === 'sellers') {
        const [s, r, c] = await Promise.all([
          can('sellers.manage')
            ? apiFetch('/sellers/admin/list')
            : can('finance.dashboard.read')
              ? apiFetch('/finance/sellers-directory')
              : Promise.resolve([]),
          can('commissions.rules.manage') ? apiFetch('/finance/commission-rules') : Promise.resolve([]),
          can('finance.dashboard.read') ? apiFetch('/finance/commissions') : Promise.resolve([]),
        ]);
        setSellers(Array.isArray(s) ? s : []);
        setRules(Array.isArray(r) ? r : []);
        setCommissions(Array.isArray(c) ? c : []);
      } else if (sec === 'finance') {
        const [o, st, d, rec, exp, s] = await Promise.all([
          can('orders.read') ? apiFetch('/commerce/admin/orders') : Promise.resolve([]),
          can('finance.dashboard.read') ? apiFetch('/finance/settlements') : Promise.resolve([]),
          can('finance.dashboard.read') ? apiFetch('/finance/dashboard') : Promise.resolve(null),
          can('finance.reconcile') ? apiFetch('/finance/reconciliation') : Promise.resolve(null),
          can('finance.dashboard.read') ? apiFetch('/finance/expenses') : Promise.resolve([]),
          can('sellers.manage')
            ? apiFetch('/sellers/admin/list')
            : can('finance.dashboard.read')
              ? apiFetch('/finance/sellers-directory')
              : Promise.resolve([]),
        ]);
        setOrders(Array.isArray(o) ? o : []);
        setSettlements(Array.isArray(st) ? st : []);
        setFinanceDash(d);
        setReconciliation(rec);
        setExpenses(Array.isArray(exp) ? exp : []);
        setSellers(Array.isArray(s) ? s : []);
      } else if (sec === 'crm') {
        // Handled natively by AdminCrmProfessionalPanel
      } else if (sec === 'b2b') {
        const list = await apiFetch('/organizations');
        setOrgs(Array.isArray(list) ? list : []);
      } else if (sec === 'lms') {
        const [ses, qb, asg] = await Promise.all([
          apiFetch('/lms/sessions'),
          can('lms.grade') ? apiFetch('/lms/question-bank') : Promise.resolve(null),
          apiFetch('/lms/assignments'),
        ]);
        setSessions(Array.isArray(ses) ? ses : []);
        setQuestionBank(qb);
        setAssignments(Array.isArray(asg) ? asg : []);
      } else if (sec === 'support') {
        const t = await apiFetch('/support/tickets');
        setTickets(Array.isArray(t) ? t : []);
      } else if (sec === 'analytics' && can('audit.read')) {
        const a = await apiFetch('/support/analytics/executive');
        setAnalytics(a);
      }
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to load section data' : 'تعذر تحميل بيانات القسم'), 'error');
    }
  }, [pushToast, user, isEn]);

  useEffect(() => {
    setSection(forcedSection || initialSection);
  }, [forcedSection, initialSection]);

  useEffect(() => {
    void loadSection(section);
  }, [section, loadSection]);

  const tabs: Array<{ id: EnterpriseSubTab; label: string; icon: React.ReactNode; show: boolean }> = [
    { id: 'rbac', label: isEn ? 'Roles, Permissions & Audit' : 'الأدوار والصلاحيات والتدقيق', icon: <ShieldCheck className="h-4 w-4" />, show: can('rbac.manage') },
    { id: 'sellers', label: isEn ? 'Sellers & Commissions' : 'البائعون والعمولات', icon: <UserCheck className="h-4 w-4" />, show: can('sellers.manage') || can('commissions.rules.manage') || can('commissions.approve') },
    { id: 'finance', label: isEn ? 'Orders, Settlements & Reconciliation' : 'الطلبات والتسويات والمطابقة', icon: <Wallet className="h-4 w-4" />, show: can('finance.dashboard.read') || can('instructor.finance.manage') },
    { id: 'crm', label: isEn ? 'CRM & Campaigns' : 'CRM والحملات', icon: <TrendingUp className="h-4 w-4" />, show: can('crm.manage') },
    { id: 'b2b', label: isEn ? 'B2B Organizations' : 'المؤسسات B2B', icon: <Building2 className="h-4 w-4" />, show: can('b2b.manage') || can('b2b.org_admin') },
    { id: 'lms', label: isEn ? 'Training, Question Banks & Assignments' : 'التدريب والبنوك والواجبات', icon: <BookOpen className="h-4 w-4" />, show: can('training.coordinate') || can('lms.grade') },
    { id: 'support', label: isEn ? 'Support Tickets' : 'تذاكر الدعم الفني', icon: <LifeBuoy className="h-4 w-4" />, show: can('support.manage') },
    { id: 'analytics', label: isEn ? 'Executive Analytics' : 'التحليلات التنفيذية', icon: <BarChart3 className="h-4 w-4" />, show: can('audit.read') },
    { id: 'audit', label: isEn ? 'Audit Log' : 'سجل التدقيق', icon: <FileSearch className="h-4 w-4" />, show: can('audit.read') && !can('rbac.manage') },
  ];

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (ticketStatusFilter !== 'ALL' && t.status !== ticketStatusFilter) return false;
      if (ticketPriorityFilter !== 'ALL' && t.priority !== ticketPriorityFilter) return false;
      if (ticketSearch.trim()) {
        const q = ticketSearch.trim().toLowerCase();
        const hay = `${t.ticketNumber || ''} ${t.subjectAr || ''} ${t.descriptionAr || ''} ${t.user?.fullName || ''} ${t.user?.phoneE164 || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, ticketStatusFilter, ticketPriorityFilter, ticketSearch]);

  const ticketKpis = useMemo(() => {
    const open = tickets.filter((t) => t.status === 'OPEN').length;
    const active = tickets.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'WAITING_USER').length;
    const closed = tickets.filter((t) => t.status === 'RESOLVED' || t.status === 'CLOSED').length;
    const rated = tickets.filter((t) => typeof t.satisfactionRating === 'number');
    const avgCsat = rated.length > 0
      ? (rated.reduce((sum, t) => sum + Number(t.satisfactionRating || 0), 0) / rated.length).toFixed(1)
      : '—';
    return { open, active, closed, avgCsat };
  }, [tickets]);

  const handleMarkFailedSettlement = async (payoutId: string) => {
    const reason = window.prompt(
      isEn ? 'Enter bank / wallet transfer failure reason:' : 'اذكر سبب فشل التحويل البنكي / المحفظة:',
      isEn ? 'Bank account details require review' : 'بيانات الحساب البنكي تحتاج مراجعة',
    );
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/finance/settlements/${encodeURIComponent(payoutId)}/fail`, {
        method: 'POST',
        body: JSON.stringify({ failureReasonAr: reason.trim() }),
      });
      pushToast(
        isEn
          ? 'Transfer failure recorded and commissions released for retry'
          : 'تم تسجيل فشل التحويل وإعادة إتاحة العمولات لإعادة المحاولة',
        'info',
      );
      await loadSection('finance');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to record transfer failure' : 'تعذر تسجيل فشل التحويل'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, status: string) => {
    setBusy(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const label = getTicketStatusMeta(status, isEn).label;
      pushToast(isEn ? `Ticket status updated to: ${label}` : `تم تحديث حالة التذكرة إلى: ${label}`, 'success');
      await loadSection('support');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to update ticket status' : 'تعذر تحديث حالة التذكرة'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const bodyAr = (ticketReply[ticketId] || '').trim();
    if (!bodyAr) return;
    const isInternalNote = Boolean(ticketInternalNote[ticketId]);
    setBusy(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(ticketId)}/replies`, {
        method: 'POST',
        body: JSON.stringify({ bodyAr, isInternalNote }),
      });
      setTicketReply((p) => ({ ...p, [ticketId]: '' }));
      setTicketInternalNote((p) => ({ ...p, [ticketId]: false }));
      pushToast(
        isInternalNote
          ? isEn
            ? 'Internal team note saved'
            : 'تم حفظ الملاحظة الداخلية للفريق'
          : isEn
            ? 'Reply sent to customer successfully'
            : 'تم إرسال الرد للعميل بنجاح',
        'success',
      );
      await loadSection('support');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to send reply' : 'تعذر إرسال الرد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRolePermission = async (roleCode: string, currentPerms: string[], permCode: string) => {
    setBusy(true);
    try {
      const next = currentPerms.includes(permCode)
        ? currentPerms.filter((p) => p !== permCode)
        : [...currentPerms, permCode];
      await apiFetch(`/rbac/roles/${encodeURIComponent(roleCode)}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: next }),
      });
      pushToast(
        isEn
          ? `Updated permissions for ${getRoleLabel(roleCode, locale)}`
          : `تم تحديث صلاحيات ${getRoleLabel(roleCode)}`,
        'success',
      );
      await loadSection('rbac');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to update permission' : 'تعذر تعديل الصلاحية'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSeller = async (sellerId: string, decision: 'APPROVE' | 'REJECT' | 'CHANGES_REQUESTED') => {
    setBusy(true);
    try {
      await apiFetch(`/sellers/admin/${encodeURIComponent(sellerId)}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          initialCode: decision === 'APPROVE' ? codeInputs[sellerId] || undefined : undefined,
          verifyKycAndPayout: decision === 'APPROVE',
        }),
      });
      pushToast(isEn ? 'Seller status updated successfully' : 'تم تحديث حالة البائع بنجاح', 'success');
      await loadSection('sellers');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to update seller status' : 'تعذر تحديث حالة البائع'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.courseId) return;
    setBusy(true);
    try {
      await apiFetch('/finance/commission-rules', {
        method: 'POST',
        body: JSON.stringify({
          courseId: ruleForm.courseId,
          sellerId: ruleForm.sellerId || null,
          fixedAmountEgp: Number(ruleForm.fixedAmountEgp),
          capPercent: Number(ruleForm.capPercent),
          effectiveFrom: new Date().toISOString(),
          isActive: true,
        }),
      });
      pushToast(isEn ? 'Fixed commission rule saved successfully' : 'تم حفظ قاعدة العمولة الثابتة بنجاح', 'success');
      await loadSection('sellers');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to create commission rule' : 'تعذر إنشاء قاعدة العمولة'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunMaturation = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<any>('/finance/jobs/mature-commissions', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      pushToast(
        isEn
          ? `Checked ${formatNumber(res.checkedCount)} commissions and moved ${formatNumber(res.transitionedCount)} to ELIGIBLE`
          : `تم فحص ${res.checkedCount} عمولة وتحويل ${res.transitionedCount} إلى مؤهلة (ELIGIBLE)`,
        'success',
      );
      await loadSection('sellers');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to run commission maturation' : 'تعذر تشغيل استحقاق العمولات'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveCommission = async (commId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/finance/commissions/${encodeURIComponent(commId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action: 'APPROVE', reasonAr: 'اعتماد مالي عبر لوحة التحكم' }),
      });
      pushToast(isEn ? 'Commission approved successfully' : 'تم اعتماد العمولة بنجاح', 'success');
      await loadSection('sellers');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to approve commission' : 'تعذر اعتماد العمولة'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleForm.sellerId) return;
    setBusy(true);
    try {
      const res = await apiFetch<any>('/finance/settlements', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: settleForm.sellerId,
          periodYear: Number(settleForm.periodYear),
          periodMonth: Number(settleForm.periodMonth),
          minPayoutEgp: Number(settleForm.minPayoutEgp),
        }),
      });
      pushToast(
        isEn
          ? `Settlement ${res.settlementNumber} created (${res.status})`
          : `تم إنشاء التسوية ${res.settlementNumber} (${res.status})`,
        'success',
      );
      await loadSection('finance');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to create settlement' : 'تعذر إنشاء التسوية'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSettlement = async (payoutId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/finance/settlements/${encodeURIComponent(payoutId)}/approve`, {
        method: 'POST',
      });
      pushToast(
        isEn ? 'Settlement approved under Maker-Checker control' : 'تم اعتماد التسوية وفق مبدأ Maker-Checker',
        'success',
      );
      await loadSection('finance');
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn
            ? 'Unable to approve (verify checker differs from maker)'
            : 'تعذر الاعتماد (تأكد من اختلاف المراجع عن المنشئ)'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaidSettlement = async (payoutId: string) => {
    const ref = window.prompt(
      isEn ? 'Enter bank / wallet transfer reference number:' : 'أدخل رقم مرجع التحويل البنكي / المحفظة:',
    );
    if (!ref?.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/finance/settlements/${encodeURIComponent(payoutId)}/pay`, {
        method: 'POST',
        body: JSON.stringify({ transferReference: ref.trim() }),
      });
      pushToast(
        isEn ? 'Transfer documented and payout closed successfully' : 'تم توثيق التحويل وإغلاق الصرف بنجاح',
        'success',
      );
      await loadSection('finance');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to document payout' : 'تعذر توثيق الصرف'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordManualPayment = async (orderId: string, remainingEgp: number) => {
    const amtStr = window.prompt(
      isEn
        ? `Enter payment amount in EGP (remaining ${formatNumber(remainingEgp)} EGP):`
        : `أدخل قيمة الدفعة بالجنيه (المتبقي ${remainingEgp} ج.م):`,
      String(remainingEgp),
    );
    if (!amtStr) return;
    const ref = window.prompt(
      isEn ? 'Receipt / bank transfer reference number:' : 'رقم مرجع الإيصال / التحويل البنكي:',
      `BANK-${Date.now().toString().slice(-6)}`,
    );
    if (!ref?.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/commerce/admin/orders/${encodeURIComponent(orderId)}/payments/manual`, {
        method: 'POST',
        body: JSON.stringify({
          amountEgp: Number(amtStr),
          paymentMethod: 'BANK_TRANSFER',
          receiptReference: ref.trim(),
        }),
      });
      pushToast(
        isEn
          ? 'Payment documented and allocated across order items automatically'
          : 'تم توثيق الدفعة وتوزيعها تلقائياً على بنود الطلب',
        'success',
      );
      await loadSection('finance');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to record payment' : 'تعذر تسجيل الدفعة'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefundOrder = async (orderId: string, maxRefundEgp: number, currency = 'EGP') => {
    const amtStr = window.prompt(
      isEn
        ? `Enter refund amount (max ${formatNumber(maxRefundEgp)} ${currency}):`
        : `أدخل مبلغ الاسترداد (الحد الأقصى ${maxRefundEgp} ${currency}):`,
      String(maxRefundEgp),
    );
    if (!amtStr) return;
    const reasonAr = window.prompt(
      isEn ? 'Refund reason:' : 'سبب الاسترداد:',
      isEn ? 'Approved customer refund request' : 'طلب استرداد معتمد من العميل',
    );
    if (!reasonAr?.trim()) return;
    setBusy(true);
    try {
      const amt = Number(amtStr);
      await apiFetch('/finance/refunds', {
        method: 'POST',
        body: JSON.stringify({
          orderId,
          refundAmountEgp: amt,
          currency,
          refundType: amt >= maxRefundEgp ? 'FULL' : 'PARTIAL',
          revokeAccess: amt >= maxRefundEgp,
          reasonAr: reasonAr.trim(),
        }),
      });
      pushToast(isEn ? 'Refund processed and commission reversed successfully' : 'تم تنفيذ الاسترداد وعكس العمولة بنجاح', 'success');
      await loadSection('finance');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Unable to process refund' : 'تعذر تنفيذ الاسترداد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {!hideTopSubNav && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {tabs.filter((t) => t.show).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  section === t.id
                    ? 'border-[#7C95FF]/55 bg-[#121F5E] text-[#EEF0FF]'
                    : 'border-[#8CA2FF]/16 bg-[#09123A] text-[#A9B1E0] hover:border-[#8CA2FF]/35 hover:text-[#EEF0FF]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadSection(section)}>
            <RefreshCw className="h-3.5 w-3.5" /> {isEn ? 'Refresh' : 'تحديث'}
          </Button>
        </div>
      )}

      {/* 1. RBAC MATRIX & AUDIT LOG */}
      {section === 'rbac' && (
        <div className="space-y-6">
          <Card className="p-5 space-y-4 overflow-x-auto">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? 'Role permissions'
                : 'صلاحيات كل دور'}
            </h3>
            {matrix?.roles && (
              <div className="space-y-4">
                {matrix.roles.map((r: any) => {
                  const roleMeta = ALL_ASSIGNABLE_ROLES.find((ar) => ar.code === r.code);
                  return (
                  <details key={r.id} className="rounded-xl border border-bosla-line bg-bosla-surface p-4">
                    <summary className="cursor-pointer font-bold text-bosla-ink">
                      {isEn ? roleMeta?.labelEn || r.nameAr : r.nameAr}
                      <span className="mx-3 text-xs font-medium text-bosla-muted">{r.permissions.length} / {matrix.permissions.length}</span>
                      {['SUPER_ADMIN', 'ADMIN'].includes(r.code) && <span className="text-xs text-bosla-muted">{isEn ? 'Read only' : 'صلاحيات ثابتة'}</span>}
                    </summary>
                    <p className="my-3 text-xs text-bosla-muted">{isEn ? 'Changes are saved immediately.' : 'تُحفظ التغييرات فورًا لكل أصحاب الدور.'}</p>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {matrix.permissions.map((p: { code: string }) => {
                        const granted = r.permissions.includes(p.code);
                        const locked = ['SUPER_ADMIN', 'ADMIN'].includes(r.code) ||
                          (r.code === 'SUPPORT' && ['settlements.approve', 'settlements.payout'].includes(p.code));
                        return (
                          <label key={p.code} className={`flex min-h-11 items-center gap-3 rounded-lg border p-3 text-sm text-bosla-ink ${granted ? 'border-bosla-borderActive bg-bosla-surfaceHover' : 'border-bosla-line'} ${locked ? 'cursor-default' : 'cursor-pointer'}`}>
                            <input type="checkbox" disabled={busy || locked} checked={granted}
                              className="h-4 w-4 shrink-0 accent-indigo-600"
                              onChange={() => handleToggleRolePermission(r.code, r.permissions, p.code)} />
                            <span className="break-words">{isEn ? p.code.replace(/[._]/g, ' ') : permissionNames[p.code] || p.code}</span>
                            <span className="ms-auto text-xs text-bosla-muted">{granted ? (isEn ? 'On' : 'مفعّل') : (isEn ? 'Off' : 'معطّل')}</span>
                          </label>
                        );
                      })}
                    </div>
                  </details>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3 overflow-x-auto">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? `Users & Multi-Role Assignments (${formatNumber(rbacUsers.length)})`
                : `المستخدمون وتعدد الأدوار (${rbacUsers.length})`}
            </h3>
            <p className="text-xs text-[#A9B1E0]">
              {isEn
                ? 'Super Admins can assign a primary role and additional roles to any user (e.g., Customer Support, Finance Officer, Affiliate Seller, Academy Manager, Training Coordinator).'
                : 'يمكن للمدير الأعلى تعيين الدور الأساسي وإضافة أدوار إضافية لأي مستخدم (مثل: خدمة العملاء، المسؤول المالي، البائع المعتمد، مدير الأكاديمية، منسق التدريب).'}
            </p>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-[#22307A] text-xs text-[#A9B1E0]">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Name' : 'الاسم'}</th>
                  <th className="py-2 px-3">{isEn ? 'Phone' : 'الهاتف'}</th>
                  <th className="py-2 px-3">{isEn ? 'Primary Role' : 'الدور الأساسي'}</th>
                  <th className="py-2 px-3">{isEn ? 'Extra Roles (Multi-Role)' : 'الأدوار الإضافية (تعدد الأدوار)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22307A]/60">
                {rbacUsers.slice(0, 30).map((u) => {
                  const currentExtras = (u.roles || []).filter((rc: string) => rc !== u.primaryRole);
                  return (
                    <tr key={u.id}>
                      <td className="py-2.5 px-3 font-bold text-[#EEF0FF]">{u.fullName}</td>
                      <td dir="ltr" className="py-2.5 px-3 font-mono text-xs text-[#A9B1E0]">{u.phoneE164 || '—'}</td>
                      <td className="py-2.5 px-3 min-w-[200px]">
                        <select
                          aria-label={isEn ? `Primary role for ${u.fullName}` : `الدور الأساسي للمستخدم ${u.fullName}`}
                          className={inputClassName}
                          value={u.primaryRole}
                          disabled={busy || u.id === user?.id}
                          onChange={async (e) => {
                            const nextRole = e.target.value;
                            setBusy(true);
                            try {
                              await apiFetch(`/rbac/users/${encodeURIComponent(u.id)}/roles`, {
                                method: 'PUT',
                                body: JSON.stringify({
                                  primaryRole: nextRole,
                                  extraRoles: currentExtras.filter((rc: string) => rc !== nextRole),
                                }),
                              });
                              pushToast(
                                isEn
                                  ? `Primary role updated to ${getRoleLabel(nextRole, locale)}`
                                  : `تم تحديث الدور الأساسي إلى ${getRoleLabel(nextRole)}`,
                                'success',
                              );
                              await loadSection('rbac');
                            } catch (err: any) {
                              pushToast(err?.message || (isEn ? 'Unable to update role' : 'تعذر تعديل الدور'), 'error');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {ALL_ASSIGNABLE_ROLES.map((r) => (
                            <option key={r.code} value={r.code}>{isEn ? r.labelEn : r.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_ASSIGNABLE_ROLES.filter((r) => r.code !== u.primaryRole && r.code !== 'STUDENT').map((r) => {
                            const active = currentExtras.includes(r.code);
                            return (
                              <button
                                key={r.code}
                                type="button"
                                disabled={busy || u.id === user?.id}
                                onClick={async () => {
                                  const nextExtras = active
                                    ? currentExtras.filter((rc: string) => rc !== r.code)
                                    : [...currentExtras, r.code];
                                  setBusy(true);
                                  try {
                                    await apiFetch(`/rbac/users/${encodeURIComponent(u.id)}/roles`, {
                                      method: 'PUT',
                                      body: JSON.stringify({ primaryRole: u.primaryRole, extraRoles: nextExtras }),
                                    });
                                    pushToast(
                                      isEn
                                        ? `${active ? 'Removed' : 'Added'} role ${r.labelEn} for ${u.fullName}`
                                        : `تم ${active ? 'إزالة' : 'إضافة'} دور ${r.label} للمستخدم ${u.fullName}`,
                                      'success',
                                    );
                                    await loadSection('rbac');
                                  } catch (err: any) {
                                    pushToast(
                                      err?.message || (isEn ? 'Unable to update extra roles' : 'تعذر تحديث الأدوار الإضافية'),
                                      'error',
                                    );
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                aria-pressed={active}
                  className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-semibold ${active ? 'border-bosla-borderActive bg-bosla-surfaceHover text-bosla-ink' : 'border-bosla-line text-bosla-muted'}`}
                >
                  {active ? (isEn ? 'Assigned · ' : 'مُسنَد · ') : (isEn ? 'Add · ' : 'إضافة · ')}{isEn ? r.labelEn : r.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(u.roles || []).map((rc: string) => (
                            <Badge key={rc} tone={getRoleBadgeTone(rc)}>{getRoleLabel(rc, locale)}</Badge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>

          <Card className="p-5 space-y-3 overflow-x-auto">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn ? 'Immutable Audit Log' : 'سجل التدقيق غير القابل للتعديل (Audit Log)'}
            </h3>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap justify-between items-center gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs">
                  <div>
                    <span dir="ltr" className="font-mono font-bold text-[#8CA2FF]">{log.action}</span>
                    <span className="mx-2 text-[#A9B1E0]">• {log.actor?.fullName || (isEn ? 'System' : 'النظام')}</span>
                    {log.entityType && <span className="text-[#A9B1E0]">({log.entityType})</span>}
                  </div>
                  <span className="text-[#A9B1E0] tabular-nums">{formatDateTime(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* 2. SELLERS, CODES & COMMISSIONS */}
      {section === 'sellers' && (
        <div className="space-y-6">
          {can('sellers.manage') && (
          <Card className="p-5 space-y-4 overflow-x-auto">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-base font-extrabold text-[#EEF0FF]">
                {isEn
                  ? `Individual Sellers & Applications (${formatNumber(sellers.length)})`
                  : `البائعون الأفراد وطلبات الانضمام (${sellers.length})`}
              </h3>
              <Link href="/seller">
                <Button size="sm" variant="outline">
                  {isEn ? 'Preview Seller Portal' : 'معاينة بوابة البائع'}
                </Button>
              </Link>
            </div>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-[#22307A] text-xs text-[#A9B1E0]">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Seller' : 'البائع'}</th>
                  <th className="py-2 px-3">{isEn ? 'Codes' : 'الأكواد'}</th>
                  <th className="py-2 px-3">{isEn ? 'Verification' : 'التحقق'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Actions' : 'إجراءات'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22307A]/60">
                {sellers.map((s) => {
                  const meta = getSellerStatusMeta(s.status, locale);
                  return (
                    <tr key={s.id}>
                      <td className="py-3 px-3">
                        <p className="font-bold text-[#EEF0FF]">{s.fullName}</p>
                        <p dir="ltr" className="text-xs text-[#A9B1E0]">{s.phoneE164}</p>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {(s.codes || []).map((c: any) => (
                            <Badge key={c.id} tone={c.isActive ? 'info' : 'neutral'}>{c.code}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {s.kycVerified && s.payoutVerified
                          ? isEn
                            ? 'KYC + Payout Verified ✓'
                            : 'KYC + صرف موثّق ✓'
                          : isEn
                            ? 'Incomplete'
                            : 'غير مكتمل'}
                      </td>
                      <td className="py-3 px-3"><Badge tone={meta.tone}>{meta.label}</Badge></td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {s.status !== 'APPROVED' && (
                            <>
                              <input
                                dir="ltr"
                                placeholder={isEn ? 'Initial code (e.g. ALI2026)' : 'كود مبدئي (مثل ALI2026)'}
                                className="rounded-lg border border-[#22307A] bg-[#0B1440] px-2 py-1 text-xs w-32"
                                value={codeInputs[s.id] || ''}
                                onChange={(e) => setCodeInputs((p) => ({ ...p, [s.id]: e.target.value }))}
                              />
                              <Button size="sm" variant="primary" disabled={busy} onClick={() => handleReviewSeller(s.id, 'APPROVE')}>
                                {isEn ? 'Approve' : 'اعتماد'}
                              </Button>
                              <Button size="sm" variant="outline" disabled={busy} onClick={() => handleReviewSeller(s.id, 'REJECT')}>
                                {isEn ? 'Reject' : 'رفض'}
                              </Button>
                            </>
                          )}
                          {s.status === 'APPROVED' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={async () => {
                                await apiFetch(`/sellers/admin/${encodeURIComponent(s.id)}/status`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: 'SUSPENDED', reasonAr: 'إيقاف إداري مؤقت للمراجعة' }),
                                });
                                pushToast(isEn ? 'Seller suspended and payouts frozen' : 'تم إيقاف البائع وتجميد الصرف', 'success');
                                await loadSection('sellers');
                              }}
                            >
                              {isEn ? 'Suspend' : 'إيقاف مؤقت'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>
          )}

          {can('commissions.rules.manage') && (
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? 'Fixed Commission Rules (Per Course / Seller+Course — No Global Default)'
                : 'قواعد العمولات الثابتة (لكل كورس / بائع+كورس — بدون قاعدة عامة)'}
            </h3>
            <form onSubmit={handleCreateRule} className="grid gap-3 sm:grid-cols-5 items-end">
              <Field label={isEn ? 'Course' : 'الكورس'}>
                <select className={inputClassName} required value={ruleForm.courseId} onChange={(e) => setRuleForm({ ...ruleForm, courseId: e.target.value })}>
                  <option value="">{isEn ? 'Select course...' : 'اختر الكورس...'}</option>
                  {courses.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {isEn
                        ? c.titleEn || c.publishedVersion?.titleEn || c.titleAr || c.publishedVersion?.titleAr || c.slug
                        : c.titleAr || c.publishedVersion?.titleAr || c.slug}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={isEn ? 'Specific Seller (blank for course default)' : 'بائع محدد (اتركه فارغاً للافتراضي)'}>
                <select className={inputClassName} value={ruleForm.sellerId} onChange={(e) => setRuleForm({ ...ruleForm, sellerId: e.target.value })}>
                  <option value="">{isEn ? 'Course Default Rule' : 'القاعدة الافتراضية للكورس'}</option>
                  {sellers.map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName}</option>
                  ))}
                </select>
              </Field>
              <Field label={isEn ? 'Fixed Amount (EGP)' : 'المبلغ الثابت (ج.م)'}>
                <TextInput type="number" step="0.01" min="0"  required value={ruleForm.fixedAmountEgp} onChange={(e) => setRuleForm({ ...ruleForm, fixedAmountEgp: e.target.value })} />
              </Field>
              <Field label={isEn ? 'Commission Cap (%)' : 'سقف العمولة (%)'}>
                <TextInput type="number" min="1" max="100"  required value={ruleForm.capPercent} onChange={(e) => setRuleForm({ ...ruleForm, capPercent: e.target.value })} />
              </Field>
              <Button type="submit" variant="primary" disabled={busy}>{isEn ? 'Add Rule' : 'إضافة القاعدة'}</Button>
            </form>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-2">
              {rules.map((r) => (
                <div key={r.id} className="rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-bold text-[#EEF0FF]">
                      {isEn
                        ? r.course?.publishedVersion?.titleEn || r.course?.publishedVersion?.titleAr || r.course?.slug
                        : r.course?.publishedVersion?.titleAr || r.course?.slug}
                    </span>
                    <Badge tone={r.isActive ? 'success' : 'neutral'}>
                      {r.isActive ? (isEn ? 'Active' : 'نشطة') : (isEn ? 'Inactive' : 'متوقفة')}
                    </Badge>
                  </div>
                  <p className="text-[#8CA2FF]">
                    {r.seller
                      ? isEn
                        ? `Custom for seller: ${r.seller.fullName}`
                        : `مخصصة للبائع: ${r.seller.fullName}`
                      : isEn
                        ? 'Course default'
                        : 'افتراضية للكورس'}{' '}
                    — {formatNumber(Number(r.fixedAmount))} {isEn ? 'EGP' : 'ج.م'} ({isEn ? 'Cap' : 'سقف'}{' '}
                    {formatNumber(Number(r.capPercent))}%)
                  </p>
                </div>
              ))}
            </div>
          </Card>
          )}

          {can('finance.dashboard.read') && (
          <Card className="p-5 space-y-4 overflow-x-auto">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <h3 className="text-base font-extrabold text-[#EEF0FF]">
                {isEn
                  ? `Commission Management & Approval (${formatNumber(commissions.length)})`
                  : `إدارة واعتماد العمولات (${commissions.length})`}
              </h3>
              {can('commissions.approve') && (
                <Button size="sm" variant="primary" disabled={busy} onClick={handleRunMaturation}>
                  {isEn ? 'Run 14-Day Maturation Check (Cairo)' : 'تشغيل فحص استحقاق الـ 14 يوماً (القاهرة)'}
                </Button>
              )}
            </div>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-[#22307A] text-xs text-[#A9B1E0]">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Order' : 'الطلب'}</th>
                  <th className="py-2 px-3">{isEn ? 'Seller' : 'البائع'}</th>
                  <th className="py-2 px-3">{isEn ? 'Net' : 'الصافي'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Action' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22307A]/60">
                {commissions.map((c) => {
                  const meta = getCommissionStatusMeta(c.status, locale);
                  return (
                    <tr key={c.id}>
                      <td dir="ltr" className="py-2.5 px-3 font-mono text-xs text-[#8CA2FF]">{c.order?.orderNumber}</td>
                      <td className="py-2.5 px-3">{c.seller?.fullName}</td>
                      <td className="py-2.5 px-3 font-semibold tabular-nums text-emerald-300">
                        {formatNumber(Number(c.netAmount))} {isEn ? 'EGP' : 'ج.م'}
                      </td>
                      <td className="py-2.5 px-3"><Badge tone={meta.tone}>{meta.label}</Badge></td>
                      <td className="py-2.5 px-3">
                        {c.status === 'ELIGIBLE' && can('commissions.approve') && (
                          <Button size="sm" variant="primary" disabled={busy} onClick={() => handleApproveCommission(c.id)}>
                            {isEn ? 'Approve Payout' : 'اعتماد للصرف'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>
          )}
        </div>
      )}

      {/* 3. FINANCE, ORDERS, MAKER-CHECKER SETTLEMENTS & RECONCILIATION */}
      {section === 'finance' && (
        <div className="space-y-6">
          {financeDash?.summary && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <BentoKpiCard
                value={
                  isEn
                    ? `${formatNumber(financeDash.summary.totalCashCollectedEgp)} EGP`
                    : `${formatNumber(financeDash.summary.totalCashCollectedEgp)} ج.م`
                }
                label={isEn ? 'Actual Cash Collected' : 'التحصيل النقدي الفعلي'}
                delta={
                  isEn
                    ? `Recognized revenue: ${formatNumber(financeDash.summary.recognizedRevenueEgp)} EGP`
                    : `الإيراد المعترف به: ${formatNumber(financeDash.summary.recognizedRevenueEgp)} ج.م`
                }
                icon={<Wallet className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={
                  isEn
                    ? `${formatNumber(financeDash.summary.operatingNetProfitEgp)} EGP`
                    : `${formatNumber(financeDash.summary.operatingNetProfitEgp)} ج.م`
                }
                label={isEn ? 'Operating Net Profit (P&L)' : 'صافي الربح التشغيلي (P&L)'}
                delta={
                  isEn
                    ? `Net cash flow: ${formatNumber(financeDash.summary.netCashFlowEgp)} EGP`
                    : `التدفق النقدي: ${formatNumber(financeDash.summary.netCashFlowEgp)} ج.م`
                }
                deltaTone="info"
                icon={<BadgeDollarSign className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={
                  isEn
                    ? `${formatNumber(financeDash.summary.totalActiveCommissionsEgp)} EGP`
                    : `${formatNumber(financeDash.summary.totalActiveCommissionsEgp)} ج.م`
                }
                label={isEn ? 'Seller Commission Liabilities' : 'التزامات عمولات البائعين'}
                delta={
                  isEn
                    ? `Paid out: ${formatNumber(financeDash.commissionsByStatusEgp?.PAID ?? 0)} EGP`
                    : `مصروف: ${formatNumber(financeDash.commissionsByStatusEgp?.PAID ?? 0)} ج.م`
                }
                deltaTone="warning"
                icon={<UserCheck className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={
                  isEn
                    ? `${formatNumber(financeDash.summary.totalRefundsEgp)} EGP`
                    : `${formatNumber(financeDash.summary.totalRefundsEgp)} ج.م`
                }
                label={isEn ? 'Total Refunds & Expenses' : 'إجمالي الاستردادات والمصروفات'}
                delta={
                  isEn
                    ? `Expenses: ${formatNumber(financeDash.summary.totalExpensesEgp)} EGP`
                    : `المصروفات: ${formatNumber(financeDash.summary.totalExpensesEgp)} ج.م`
                }
                deltaTone="danger"
                icon={<FileCheck2 className="h-5 w-5" />}
              />
            </div>
          )}

          {/* Automated Reconciliation Checks + CSV Exports */}
          {reconciliation && (
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`h-5 w-5 ${reconciliation.allChecksPassed ? 'text-emerald-400' : 'text-rose-400'}`} />
                  <h3 className="text-base font-extrabold text-[#EEF0FF]">
                    {isEn
                      ? `Automated Financial Reconciliation Report (${reconciliation.allChecksPassed ? '100% Matched' : 'Discrepancies Found'})`
                      : `تقرير المطابقة المالية الآلي (${reconciliation.allChecksPassed ? 'مطابق 100%' : 'توجد فروقات'})`}
                  </h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['orders', 'commissions', 'payouts', 'reconciliation'] as const).map((ds) => (
                    <a
                      key={ds}
                      href={`/api/v1/finance/export/${ds}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#22307A] bg-[#0B1440] px-3 py-1.5 text-xs font-bold text-[#8CA2FF] hover:text-[#EEF0FF]"
                    >
                      <Download className="h-3.5 w-3.5" /> CSV: {ds}
                    </a>
                  ))}
                </div>
              </div>
              <div className="grid gap-2 md:grid-cols-2">
                {(reconciliation.checks || []).map((chk: any) => (
                  <div key={chk.code} className="flex items-center justify-between gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs">
                    <div>
                      <span dir="ltr" className="font-mono font-bold text-[#8CA2FF]">{chk.code}</span>
                      <p className="text-[#EEF0FF]">{getReconciliationCheckLabel(chk, isEn)}</p>
                    </div>
                    <Badge tone={chk.passed ? 'success' : 'danger'}>{chk.passed ? 'PASS' : 'FAIL'}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Maker-Checker Settlements */}
          {can('finance.dashboard.read') && (
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#EEF0FF]">
                  {isEn
                    ? 'Monthly Seller Settlements — Dual Control (Maker-Checker)'
                    : 'التسويات الشهرية للبائعين — رقابة مزدوجة (Maker-Checker)'}
                </h3>
                <p className="text-xs text-[#A9B1E0] mt-0.5">
                  {isEn
                    ? 'The finance officer who drafts a settlement (Maker) cannot approve it themselves — a different finance reviewer (Checker) must approve before transfer.'
                    : 'المسؤول المالي الذي يُنشئ مسودة التسوية (Maker) لا يمكنه اعتمادها لنفسه — يجب اعتمادها من مراجع مالي مختلف (Checker) قبل تنفيذ التحويل.'}
                </p>
              </div>
            </div>
            {can('settlements.create') && (
              <form onSubmit={handleCreateSettlement} className="grid gap-3 sm:grid-cols-5 items-end">
                <Field label={isEn ? 'Seller' : 'البائع'}>
                  <select className={inputClassName} required value={settleForm.sellerId} onChange={(e) => setSettleForm({ ...settleForm, sellerId: e.target.value })}>
                    <option value="">{isEn ? 'Select seller...' : 'اختر البائع...'}</option>
                    {sellers.map((s) => (
                      <option key={s.id} value={s.id}>{s.fullName}</option>
                    ))}
                  </select>
                </Field>
                <Field label={isEn ? 'Year' : 'السنة'}>
                  <TextInput type="number"  value={settleForm.periodYear} onChange={(e) => setSettleForm({ ...settleForm, periodYear: e.target.value })} />
                </Field>
                <Field label={isEn ? 'Month' : 'الشهر'}>
                  <TextInput type="number" min="1" max="12"  value={settleForm.periodMonth} onChange={(e) => setSettleForm({ ...settleForm, periodMonth: e.target.value })} />
                </Field>
                <Field label={isEn ? 'Minimum Payout (EGP)' : 'الحد الأدنى (ج.م)'}>
                  <TextInput type="number"  value={settleForm.minPayoutEgp} onChange={(e) => setSettleForm({ ...settleForm, minPayoutEgp: e.target.value })} />
                </Field>
                <Button type="submit" variant="primary" disabled={busy}>
                  {isEn ? 'Create Settlement (Maker)' : 'إنشاء تسوية (Maker)'}
                </Button>
              </form>
            )}

            <div className="overflow-x-auto">
              <DataTable className="text-sm text-start">
                <thead className="border-b border-[#22307A] text-xs text-[#A9B1E0]">
                  <tr>
                    <th className="py-2 px-3">{isEn ? 'Settlement #' : 'رقم التسوية'}</th>
                    <th className="py-2 px-3">{isEn ? 'Seller' : 'البائع'}</th>
                    <th className="py-2 px-3">{isEn ? 'Net Payable' : 'صافي الصرف'}</th>
                    <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                    <th className="py-2 px-3">{isEn ? 'Maker / Checker' : 'المنشئ (Maker) / المراجع (Checker)'}</th>
                    <th className="py-2 px-3">{isEn ? 'Approval & Payout Actions' : 'إجراءات الاعتماد والصرف'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#22307A]/60">
                  {settlements.map((st) => {
                    const meta = getPayoutStatusMeta(st.status, locale);
                    const isSelfMaker = st.createdById === user?.id;
                    return (
                      <tr key={st.id}>
                        <td dir="ltr" className="py-2.5 px-3 font-mono text-xs text-[#8CA2FF]">{st.settlementNumber}</td>
                        <td className="py-2.5 px-3">{st.seller?.fullName}</td>
                        <td className="py-2.5 px-3 font-semibold tabular-nums text-emerald-300">
                          {formatNumber(Number(st.netPayableAmount))} {isEn ? 'EGP' : 'ج.م'}
                        </td>
                        <td className="py-2.5 px-3"><Badge tone={meta.tone}>{meta.label}</Badge></td>
                        <td className="py-2.5 px-3 text-xs text-[#A9B1E0]">
                          <div>Maker: <span className="text-[#EEF0FF] font-bold">{st.createdBy?.fullName || '—'}</span></div>
                          <div>Checker: <span className="text-[#8CA2FF] font-bold">{st.approvedBy?.fullName || (isEn ? 'Awaiting Finance Checker' : 'بانتظار مراجع مالي')}</span></div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {st.status === 'DRAFT' && can('settlements.approve') && (
                              isSelfMaker ? (
                                <Badge tone="warning">
                                  <Lock className="h-3 w-3 inline me-1" />
                                  {isEn
                                    ? 'You are the Maker — awaiting Finance Checker'
                                    : 'أنت المنشئ (Maker) — بانتظار المراجع المالي (Checker)'}
                                </Badge>
                              ) : (
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => handleApproveSettlement(st.id)}>
                                  {isEn ? 'Approve Settlement (Checker)' : 'اعتماد التسوية (Checker)'}
                                </Button>
                              )
                            )}
                            {st.status === 'APPROVED' && can('settlements.payout') && (
                              <>
                                <Button size="sm" variant="primary" disabled={busy} onClick={() => handleMarkPaidSettlement(st.id)}>
                                  {isEn ? 'Mark Transferred (PAID)' : 'توثيق التحويل (PAID)'}
                                </Button>
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => handleMarkFailedSettlement(st.id)}>
                                  {isEn ? 'Record Transfer Failure' : 'تسجيل فشل التحويل'}
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </div>
          </Card>
          )}

          {/* Orders Table with Manual Payment & Refund Actions */}
          <Card className="p-5 space-y-4 overflow-x-auto">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? `Store Orders, Manual Payments & Refunds (${formatNumber(orders.length)})`
                : `طلبات المتجر والمدفوعات اليدوية والاسترداد (${orders.length})`}
            </h3>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-[#22307A] text-xs text-[#A9B1E0]">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Order #' : 'رقم الطلب'}</th>
                  <th className="py-2 px-3">{isEn ? 'Customer' : 'العميل'}</th>
                  <th className="py-2 px-3">{isEn ? 'Total / Paid' : 'الإجمالي / المدفوع'}</th>
                  <th className="py-2 px-3">{isEn ? 'Seller Code' : 'كود البائع'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Financial Actions' : 'إجراءات مالية'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22307A]/60">
                {orders.slice(0, 30).map((ord) => {
                  const meta = getOrderStatusMeta(ord.status, locale);
                  const remaining = Math.max(0, Number(ord.totalAmount) - Number(ord.paidAmount));
                  const refundable = Math.max(0, Number(ord.paidAmount) - Number(ord.refundedAmount));
                  return (
                    <tr key={ord.id}>
                      <td dir="ltr" className="py-2.5 px-3 font-mono text-xs text-[#8CA2FF]">{ord.orderNumber}</td>
                      <td className="py-2.5 px-3">{ord.user?.fullName}</td>
                      <td className="py-2.5 px-3 text-xs">
                        {formatNumber(Number(ord.totalAmount))} /{' '}
                        <span className="text-emerald-300 font-bold">
                          {formatNumber(Number(ord.paidAmount))} {ord.currency || 'EGP'}
                        </span>
                      </td>
                      <td dir="ltr" className="py-2.5 px-3 font-mono text-xs">{ord.sellerCodeSnapshot || '—'}</td>
                      <td className="py-2.5 px-3"><Badge tone={meta.tone}>{meta.label}</Badge></td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1.5">
                          {remaining > 0 && can('orders.manual_payment') && (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => handleRecordManualPayment(ord.id, remaining)}>
                              {isEn ? 'Record Payment' : 'تسجيل دفعة'}
                            </Button>
                          )}
                          {refundable > 0 && can('orders.refund') && (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => handleRefundOrder(ord.id, refundable, ord.currency)}>
                              {isEn ? 'Refund' : 'استرداد'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>

          {/* Expenses */}
          {can('finance.expenses.manage') && (
            <Card className="p-5 space-y-4">
              <h3 className="text-base font-extrabold text-[#EEF0FF]">
                {isEn
                  ? `Operating Expenses (${formatNumber(expenses.length)})`
                  : `المصروفات التشغيلية (${expenses.length})`}
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await apiFetch('/finance/expenses', {
                      method: 'POST',
                      body: JSON.stringify({ ...expenseForm, amountEgp: Number(expenseForm.amountEgp) }),
                    });
                    pushToast(isEn ? 'Expense recorded successfully' : 'تم تسجيل المصروف بنجاح', 'success');
                    setExpenseForm({ ...expenseForm, descriptionAr: '', amountEgp: '' });
                    await loadSection('finance');
                  } catch (err: any) {
                    pushToast(err?.message || (isEn ? 'Unable to record expense' : 'تعذر تسجيل المصروف'), 'error');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="grid gap-3 sm:grid-cols-4 items-end"
              >
                <Field label={isEn ? 'Category' : 'البند'}><TextInput  required value={expenseForm.categoryAr} onChange={(e) => setExpenseForm({ ...expenseForm, categoryAr: e.target.value })} /></Field>
                <Field label={isEn ? 'Description' : 'الوصف'}><TextInput  required value={expenseForm.descriptionAr} onChange={(e) => setExpenseForm({ ...expenseForm, descriptionAr: e.target.value })} /></Field>
                <Field label={isEn ? 'Amount (EGP)' : 'المبلغ (ج.م)'}><TextInput type="number" step="0.01"  required value={expenseForm.amountEgp} onChange={(e) => setExpenseForm({ ...expenseForm, amountEgp: e.target.value })} /></Field>
                <Button type="submit" variant="primary" disabled={busy}>{isEn ? 'Save Expense' : 'حفظ المصروف'}</Button>
              </form>
              {expenses.length > 0 && (
                <div className="space-y-2 pt-2">
                  {expenses.slice(0, 12).map((ex) => (
                    <div key={ex.id} className="flex flex-wrap justify-between items-center gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs">
                      <div>
                        <span className="font-bold text-[#EEF0FF]">{ex.categoryAr}</span>
                        <span className="mx-2 text-[#A9B1E0]">• {ex.descriptionAr}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold tabular-nums text-rose-300">
                          {formatNumber(Number(ex.amount))} {isEn ? 'EGP' : 'ج.م'}
                        </span>
                        <span className="text-[#A9B1E0] tabular-nums">{formatDate(ex.incurredAt || ex.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* 4. PROFESSIONAL CRM & CAMPAIGNS */}
      {section === 'crm' && <AdminCrmProfessionalPanel courses={courses} />}

      {/* 5. B2B ORGANIZATIONS */}
      {section === 'b2b' && (
        <Card className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn ? 'Companies, Universities & Organizations (B2B)' : 'الشركات والجامعات والمؤسسات (B2B)'}
            </h3>
            <Link href="/org">
              <Button size="sm" variant="outline">
                {isEn ? 'Open B2B Portal (/org)' : 'فتح بوابة المؤسسات (/org)'}
              </Button>
            </Link>
          </div>
          {can('b2b.manage') && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await apiFetch('/organizations', {
                    method: 'POST',
                    body: JSON.stringify({ ...orgForm, seatCapacity: Number(orgForm.seatCapacity) }),
                  });
                  pushToast(isEn ? 'Organization registered successfully' : 'تم تسجيل المؤسسة بنجاح', 'success');
                  setOrgForm({ nameAr: '', type: 'COMPANY', contactNameAr: '', contactPhone: '', seatCapacity: '25' });
                  await loadSection('b2b');
                } catch (err: any) {
                  pushToast(err?.message || (isEn ? 'Unable to register organization' : 'تعذر تسجيل المؤسسة'), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="grid gap-3 sm:grid-cols-5 items-end"
            >
              <Field label={isEn ? 'Organization Name' : 'اسم المؤسسة'}><TextInput  required value={orgForm.nameAr} onChange={(e) => setOrgForm({ ...orgForm, nameAr: e.target.value })} /></Field>
              <Field label={isEn ? 'Type' : 'النوع'}>
                <select className={inputClassName} value={orgForm.type} onChange={(e) => setOrgForm({ ...orgForm, type: e.target.value })}>
                  <option value="COMPANY">{isEn ? 'Company' : 'شركة'}</option>
                  <option value="UNIVERSITY">{isEn ? 'University / Academic Institution' : 'جامعة / جهة أكاديمية'}</option>
                </select>
              </Field>
              <Field label={isEn ? 'Contact Person' : 'مسؤول التواصل'}><TextInput  required value={orgForm.contactNameAr} onChange={(e) => setOrgForm({ ...orgForm, contactNameAr: e.target.value })} /></Field>
              <Field label={isEn ? 'Phone' : 'الهاتف'}><TextInput dir="ltr"  required value={orgForm.contactPhone} onChange={(e) => setOrgForm({ ...orgForm, contactPhone: e.target.value })} /></Field>
              <Button type="submit" variant="primary" disabled={busy}>{isEn ? 'Add Organization' : 'إضافة مؤسسة'}</Button>
            </form>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {orgs.map((o) => (
              <div key={o.id} className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4 text-xs space-y-1">
                <div className="flex justify-between">
                  <p className="font-extrabold text-[#EEF0FF]">{o.nameAr}</p>
                  <Badge tone="info">
                    {isEn ? (o.type === 'COMPANY' ? 'Company' : o.type === 'UNIVERSITY' ? 'University' : o.type) : o.type}
                  </Badge>
                </div>
                <p className="text-[#A9B1E0]">
                  {isEn
                    ? `Seats: ${formatNumber(o._count?.members ?? 0)} / ${formatNumber(o.seatCapacity)} | Contracts: ${formatNumber(o._count?.contracts ?? 0)} | Cohorts: ${formatNumber(o._count?.cohorts ?? 0)}`
                    : `المقاعد: ${o._count?.members ?? 0} / ${o.seatCapacity} | العقود: ${o._count?.contracts ?? 0} | الدفعات: ${o._count?.cohorts ?? 0}`}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* 6. ADVANCED LMS */}
      {section === 'lms' && (
        <div className="space-y-6">
          <AlertBanner tone="info" title={isEn ? 'Integration Scope Note (Section 15)' : 'ملاحظة نطاق التكاملات (القسم 15)'}>
            {isEn
              ? 'Live meeting links are entered manually per session (Zoom API and Google Meet API integrations are outside the scope of this release).'
              : 'روابط الاجتماعات المباشرة تُدخل يدوياً في الجلسات (تكاملات Zoom API و Google Meet API خارج نطاق هذا الإصدار).'}
          </AlertBanner>
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? `Schedule Training Sessions (Online / In-Person / Hybrid) (${formatNumber(sessions.length)})`
                : `جدولة الجلسات التدريبية (أونلاين / حضوري / هجين) (${sessions.length})`}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await apiFetch('/lms/sessions', { method: 'POST', body: JSON.stringify(sessionForm) });
                  pushToast(isEn ? 'Training session scheduled' : 'تمت جدولة الجلسة التدريبية', 'success');
                  await loadSection('lms');
                } catch (err: any) {
                  pushToast(err?.message || (isEn ? 'Unable to schedule session' : 'تعذر جدولة الجلسة'), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="grid gap-3 sm:grid-cols-5 items-end"
            >
              <Field label={isEn ? 'Course' : 'الكورس'}>
                <select className={inputClassName} required value={sessionForm.courseId} onChange={(e) => setSessionForm({ ...sessionForm, courseId: e.target.value })}>
                  <option value="">{isEn ? 'Select course...' : 'اختر الكورس...'}</option>
                  {courses.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {isEn
                        ? c.titleEn || c.publishedVersion?.titleEn || c.titleAr || c.publishedVersion?.titleAr || c.slug
                        : c.titleAr || c.publishedVersion?.titleAr || c.slug}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={isEn ? 'Session Title' : 'عنوان الجلسة'}><TextInput  required value={sessionForm.titleAr} onChange={(e) => setSessionForm({ ...sessionForm, titleAr: e.target.value })} /></Field>
              <Field label={isEn ? 'Starts At' : 'البداية'}><TextInput type="datetime-local"  required value={sessionForm.startsAt} onChange={(e) => setSessionForm({ ...sessionForm, startsAt: e.target.value })} /></Field>
              <Field label={isEn ? 'Ends At' : 'النهاية'}><TextInput type="datetime-local"  required value={sessionForm.endsAt} onChange={(e) => setSessionForm({ ...sessionForm, endsAt: e.target.value })} /></Field>
              <Button type="submit" variant="primary" disabled={busy}>{isEn ? 'Schedule Session' : 'جدولة الجلسة'}</Button>
            </form>
            <div className="space-y-2">
              {sessions.slice(0, 10).map((s) => (
                <div key={s.id} className="flex flex-wrap justify-between items-center gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs">
                  <div>
                    <p className="font-bold text-[#EEF0FF]">{s.titleAr}</p>
                    <p className="text-[#A9B1E0] tabular-nums">
                      {formatDateTime(s.startsAt)} — {s.venueAr || s.manualMeetingUrl || (isEn ? 'Online' : 'أونلاين')}
                    </p>
                  </div>
                  <Badge tone="info">{s.sessionType}</Badge>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-extrabold text-[#EEF0FF]">
              {isEn
                ? `Question Bank (${formatNumber(questionBank?.items?.length ?? 0)}) & Assignments (${formatNumber(assignments.length)})`
                : `بنك الأسئلة (${questionBank?.items?.length ?? 0}) والواجبات والمشاريع (${assignments.length})`}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await apiFetch('/lms/question-bank/items', { method: 'POST', body: JSON.stringify(qbForm) });
                  pushToast(isEn ? 'Question added to question bank' : 'تمت إضافة السؤال إلى بنك الأسئلة', 'success');
                  setQbForm({ ...qbForm, promptAr: '' });
                  await loadSection('lms');
                } catch (err: any) {
                  pushToast(err?.message || (isEn ? 'Unable to add question' : 'تعذر إضافة السؤال'), 'error');
                } finally {
                  setBusy(false);
                }
              }}
              className="grid gap-3 sm:grid-cols-4 items-end"
            >
              <Field label={isEn ? 'Type' : 'النوع'}>
                <select className={inputClassName} value={qbForm.questionType} onChange={(e) => setQbForm({ ...qbForm, questionType: e.target.value })}>
                  <option value="MCQ">{isEn ? 'Multiple Choice (MCQ)' : 'اختيار من متعدد'}</option>
                  <option value="TRUE_FALSE">{isEn ? 'True / False' : 'صح / خطأ'}</option>
                  <option value="WRITTEN">{isEn ? 'Written (Manual Grading)' : 'سؤال مقالي (تصحيح يدوي)'}</option>
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label={isEn ? 'Question Prompt' : 'نص السؤال'}><TextInput  required value={qbForm.promptAr} onChange={(e) => setQbForm({ ...qbForm, promptAr: e.target.value })} /></Field>
              </div>
              <Button type="submit" variant="primary" disabled={busy}>{isEn ? 'Add to Bank' : 'إضافة للبنك'}</Button>
            </form>
          </Card>
        </div>
      )}

      {/* 7. SUPPORT TICKETS DESK (DEDICATED CUSTOMER SUPPORT AGENT WORKSPACE) */}
      {section === 'support' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <BentoKpiCard
              value={formatNumber(ticketKpis.open)}
              label={isEn ? 'Open Tickets Awaiting Reply' : 'تذاكر مفتوحة بانتظار الرد'}
              delta={isEn ? `Total tickets: ${formatNumber(tickets.length)}` : `إجمالي التذاكر: ${tickets.length}`}
              deltaTone={ticketKpis.open > 0 ? 'warning' : 'success'}
              icon={<LifeBuoy className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={formatNumber(ticketKpis.active)}
              label={isEn ? 'In Progress & Follow-up' : 'قيد المعالجة والمتابعة'}
              delta={isEn ? 'Active tickets with team' : 'تذاكر نشطة مع الفريق'}
              deltaTone="info"
              icon={<MessageSquare className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={formatNumber(ticketKpis.closed)}
              label={isEn ? 'Resolved & Closed Tickets' : 'تذاكر محلولة ومغلقة'}
              delta={isEn ? 'Completed successfully' : 'مكتملة بنجاح'}
              deltaTone="success"
              icon={<CheckCircle2 className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={`${ticketKpis.avgCsat === '—' ? '—' : formatNumber(ticketKpis.avgCsat)} / ${formatNumber(5)}`}
              label={isEn ? 'Average Customer Satisfaction (CSAT)' : 'متوسط رضا العملاء (CSAT)'}
              delta={isEn ? 'Trainee ratings' : 'تقييمات المتدربين'}
              deltaTone="info"
              icon={<ShieldCheck className="h-5 w-5" />}
            />
          </div>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#EEF0FF]">
                  {isEn
                    ? `Customer Support & Tickets Desk (${formatNumber(filteredTickets.length)})`
                    : `مكتب تذاكر الدعم الفني وخدمة العملاء (${filteredTickets.length})`}
                </h3>
                <p className="text-xs text-[#A9B1E0]">
                  {isEn
                    ? 'Review all tickets, send public replies or internal team notes, and update or close resolved tickets.'
                    : 'يمكنك استعراض جميع التذاكر، إرسال رد عام للعميل أو ملاحظة داخلية للفريق، وتغيير حالة التذكرة أو إغلاقها بعد الحل.'}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void loadSection('support')}>
                <RefreshCw className="h-3.5 w-3.5" /> {isEn ? 'Refresh Tickets' : 'تحديث التذاكر'}
              </Button>
            </div>

            <div className="grid gap-3 md:grid-cols-4">
              <div className="relative md:col-span-2">
                <Search className="h-4 w-4 text-[#A9B1E0] absolute top-3.5 start-3 pointer-events-none" />
                <input
                  type="search"
                  aria-label={isEn ? 'Search support tickets' : 'بحث في تذاكر الدعم'}
                  placeholder={isEn ? 'Search by ticket #, customer name, or subject...' : 'ابحث برقم التذكرة أو اسم العميل أو الموضوع...'}
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  className={`${inputClassName} ps-9`}
                />
              </div>
              <select
                aria-label={isEn ? 'Filter tickets by status' : 'تصفية التذاكر حسب الحالة'}
                className={inputClassName}
                value={ticketStatusFilter}
                onChange={(e) => setTicketStatusFilter(e.target.value)}
              >
                <option value="ALL">
                  {isEn ? `All Statuses (${formatNumber(tickets.length)})` : `جميع الحالات (${tickets.length})`}
                </option>
                <option value="OPEN">{isEn ? 'Open (OPEN)' : 'مفتوحة (OPEN)'}</option>
                <option value="IN_PROGRESS">{isEn ? 'In Progress (IN_PROGRESS)' : 'قيد المعالجة (IN_PROGRESS)'}</option>
                <option value="WAITING_USER">{isEn ? 'Waiting on Customer (WAITING_USER)' : 'بانتظار العميل (WAITING_USER)'}</option>
                <option value="RESOLVED">{isEn ? 'Resolved (RESOLVED)' : 'تم الحل (RESOLVED)'}</option>
                <option value="CLOSED">{isEn ? 'Closed (CLOSED)' : 'مغلقة نهائياً (CLOSED)'}</option>
              </select>
              <select
                aria-label={isEn ? 'Filter tickets by priority' : 'تصفية التذاكر حسب الأولوية'}
                className={inputClassName}
                value={ticketPriorityFilter}
                onChange={(e) => setTicketPriorityFilter(e.target.value)}
              >
                <option value="ALL">{isEn ? 'All Priorities' : 'جميع الأولويات'}</option>
                <option value="URGENT">{isEn ? 'Urgent (URGENT)' : 'عاجلة (URGENT)'}</option>
                <option value="HIGH">{isEn ? 'High (HIGH)' : 'مرتفعة (HIGH)'}</option>
                <option value="MEDIUM">{isEn ? 'Medium (MEDIUM)' : 'متوسطة (MEDIUM)'}</option>
                <option value="LOW">{isEn ? 'Low (LOW)' : 'عادية (LOW)'}</option>
              </select>
            </div>

            {filteredTickets.length === 0 ? (
              <AlertBanner
                tone="info"
                title={isEn ? 'No tickets match the current filter' : 'لا توجد تذاكر مطابقة للتصفية الحالية'}
              >
                {isEn
                  ? 'New tickets opened by trainees or customers will appear here immediately.'
                  : 'ستظهر هنا أي تذاكر جديدة يفتحها المتدربون أو العملاء فور إرسالها.'}
              </AlertBanner>
            ) : (
              <div className="space-y-4">
                {filteredTickets.map((t) => {
                  const stMeta = getTicketStatusMeta(t.status, isEn);
                  const prMeta = getTicketPriorityMeta(t.priority, isEn);
                  const isClosed = t.status === 'RESOLVED' || t.status === 'CLOSED';
                  return (
                    <div key={t.id} className="rounded-2xl border border-[#22307A] bg-[#0B1440] p-4 space-y-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span dir="ltr" className="text-xs font-mono font-bold text-[#8CA2FF]">{t.ticketNumber}</span>
                            <Badge tone="neutral">{getTicketCategoryLabel(t.category, isEn)}</Badge>
                            <Badge tone={prMeta.tone}>{prMeta.label}</Badge>
                            <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
                          </div>
                          <h4 className="font-extrabold text-[#EEF0FF] text-base">{t.subjectAr}</h4>
                          <p className="text-xs text-[#A9B1E0]">
                            {isEn ? 'Customer:' : 'العميل:'}{' '}
                            <span className="text-[#EEF0FF] font-bold">
                              {t.user?.fullName || (isEn ? 'Customer' : 'عميل')}
                            </span>
                            {t.user?.phoneE164 && <span dir="ltr" className="mx-2 font-mono">{t.user.phoneE164}</span>}
                            <span className="tabular-nums">• {formatDateTime(t.createdAt)}</span>
                            {t.satisfactionRating && (
                              <span className="ms-2 text-amber-300 font-bold">
                                ★ {isEn ? 'Rating' : 'تقييم'} {formatNumber(t.satisfactionRating)}/{formatNumber(5)}
                              </span>
                            )}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={isEn ? `Change status for ticket ${t.ticketNumber}` : `تغيير حالة التذكرة ${t.ticketNumber}`}
                            className="min-h-[38px] rounded-xl border border-[#22307A] bg-[#0F1A4A] px-2.5 text-xs font-bold text-[#EEF0FF]"
                            value={t.status}
                            disabled={busy}
                            onChange={(e) => void handleUpdateTicketStatus(t.id, e.target.value)}
                          >
                            <option value="OPEN">{isEn ? 'Open' : 'مفتوحة'}</option>
                            <option value="IN_PROGRESS">{isEn ? 'In Progress' : 'قيد المعالجة'}</option>
                            <option value="WAITING_USER">{isEn ? 'Waiting on Customer' : 'بانتظار العميل'}</option>
                            <option value="RESOLVED">{isEn ? 'Resolved' : 'تم الحل'}</option>
                            <option value="CLOSED">{isEn ? 'Closed' : 'مغلقة نهائياً'}</option>
                          </select>
                          {!isClosed ? (
                            <>
                              {t.status === 'OPEN' && (
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleUpdateTicketStatus(t.id, 'IN_PROGRESS')}>
                                  {isEn ? 'Start Progress' : 'بدء المعالجة'}
                                </Button>
                              )}
                              <Button size="sm" variant="success" disabled={busy} onClick={() => void handleUpdateTicketStatus(t.id, 'RESOLVED')}>
                                <CheckCircle2 className="h-3.5 w-3.5" /> {isEn ? 'Resolve Ticket' : 'حل التذكرة'}
                              </Button>
                              <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleUpdateTicketStatus(t.id, 'CLOSED')}>
                                {isEn ? 'Close Ticket' : 'إغلاق التذكرة'}
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleUpdateTicketStatus(t.id, 'OPEN')}>
                              {isEn ? 'Reopen' : 'إعادة فتح'}
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#22307A]/70 bg-[#0F1A4A]/70 p-3 text-xs text-[#DCE2FF] leading-relaxed">
                        {t.descriptionAr}
                      </div>

                      {(t.replies || []).length > 0 && (
                        <div className="space-y-2 border-t border-[#22307A] pt-3">
                          <p className="text-[11px] font-bold text-[#A9B1E0]">
                            {isEn
                              ? `Conversation & Replies Log (${formatNumber(t.replies.length)})`
                              : `سجل المحادثة والردود (${t.replies.length})`}
                          </p>
                          {t.replies.map((r: any) => (
                            <div
                              key={r.id}
                              className={`rounded-xl border p-3 text-xs ${
                                r.isInternalNote
                                  ? 'border-amber-500/40 bg-amber-500/10'
                                  : 'border-[#22307A] bg-[#0F1A4A]'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-[#EEF0FF]">
                                    {r.author?.fullName || (isEn ? 'Team Member' : 'عضو الفريق')}
                                  </span>
                                  {r.isInternalNote ? (
                                    <Badge tone="warning">
                                      {isEn ? 'Internal Team Note' : 'ملاحظة داخلية للفريق'}
                                    </Badge>
                                  ) : (
                                    <Badge tone="info">
                                      {isEn ? 'Customer Reply' : 'رد للعميل'}
                                    </Badge>
                                  )}
                                </div>
                                <span className="text-[#A9B1E0] tabular-nums">{formatDateTime(r.createdAt)}</span>
                              </div>
                              <p className="text-[#EEF0FF] leading-relaxed">{r.bodyAr}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2 border-t border-[#22307A] pt-3">
                        <div className="flex flex-wrap gap-2">
                          <input
                            className={`${inputClassName} flex-1 min-w-[240px]`}
                            placeholder={
                              ticketInternalNote[t.id]
                                ? isEn
                                  ? 'Write an internal note for the team only...'
                                  : 'اكتب ملاحظة داخلية لفريق العمل فقط...'
                                : isEn
                                  ? 'Write your official reply to the customer...'
                                  : 'اكتب ردك الرسمي للعميل...'
                            }
                            value={ticketReply[t.id] || ''}
                            onChange={(e) => setTicketReply((p) => ({ ...p, [t.id]: e.target.value }))}
                          />
                          <Button
                            size="sm"
                            variant={ticketInternalNote[t.id] ? 'outline' : 'primary'}
                            disabled={busy || !(ticketReply[t.id] || '').trim()}
                            onClick={() => void handleReplyTicket(t.id)}
                          >
                            <Send className="h-3.5 w-3.5" />
                            {ticketInternalNote[t.id]
                              ? isEn
                                ? 'Save Internal Note'
                                : 'حفظ ملاحظة داخلية'
                              : isEn
                                ? 'Send Reply to Customer'
                                : 'إرسال الرد للعميل'}
                          </Button>
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs text-[#A9B1E0] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(ticketInternalNote[t.id])}
                            onChange={(e) => setTicketInternalNote((p) => ({ ...p, [t.id]: e.target.checked }))}
                            className="rounded border-[#22307A] bg-[#0F1A4A]"
                          />
                          {isEn
                            ? 'Internal note for team only (hidden from trainee)'
                            : 'ملاحظة داخلية للفريق فقط (لن تظهر للمتدرب)'}
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 8. EXECUTIVE ANALYTICS */}
      {section === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <BentoKpiCard
              value={
                isEn
                  ? `${formatNumber(analytics.salesEgp.daily)} EGP`
                  : `${formatNumber(analytics.salesEgp.daily)} ج.م`
              }
              label={isEn ? "Today's Sales" : 'مبيعات اليوم'}
              delta={
                isEn
                  ? `Month: ${formatNumber(analytics.salesEgp.monthly)} EGP`
                  : `الشهر: ${formatNumber(analytics.salesEgp.monthly)} ج.م`
              }
              icon={<TrendingUp className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={
                isEn
                  ? `${formatNumber(analytics.salesEgp.annual)} EGP`
                  : `${formatNumber(analytics.salesEgp.annual)} ج.م`
              }
              label={isEn ? 'Annual Sales' : 'المبيعات السنوية'}
              delta={
                isEn
                  ? `${formatNumber(analytics.learningKpis.newUsersThisMonth)} new users this month`
                  : `${formatNumber(analytics.learningKpis.newUsersThisMonth)} مستخدم جديد هذا الشهر`
              }
              deltaTone="info"
              icon={<BarChart3 className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={`${formatNumber(analytics.learningKpis.lessonCompletionRatePercent)}%`}
              label={isEn ? 'Lesson Completion Rate' : 'معدل إتمام الدروس'}
              delta={
                isEn
                  ? `Active enrollments: ${formatNumber(analytics.learningKpis.activeEnrollments)}`
                  : `تسجيلات نشطة: ${formatNumber(analytics.learningKpis.activeEnrollments)}`
              }
              icon={<BookOpen className="h-5 w-5" />}
            />
            <BentoKpiCard
              value={`${formatNumber(analytics.b2bKpis.utilizationPercent)}%`}
              label={isEn ? 'B2B Seat Utilization' : 'استهلاك مقاعد B2B'}
              delta={
                isEn
                  ? `Support CSAT: ${analytics.supportKpis.averageCsat ? formatNumber(analytics.supportKpis.averageCsat) : '—'} / 5`
                  : `CSAT الدعم: ${analytics.supportKpis.averageCsat ? formatNumber(analytics.supportKpis.averageCsat) : '—'} / 5`
              }
              deltaTone="warning"
              icon={<Building2 className="h-5 w-5" />}
            />
          </div>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#EEF0FF]">
              {isEn ? 'Top Performing Sellers' : 'أفضل البائعين أداءً'}
            </h3>
            {(analytics.topSellers || []).map((s: any) => (
              <div key={s.id} className="flex justify-between items-center rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-sm">
                <span className="font-bold text-[#EEF0FF]">{s.fullName}</span>
                <span className="text-xs tabular-nums text-[#8CA2FF]">
                  {isEn
                    ? `${formatNumber(s.ordersCount)} orders — Net commissions ${formatNumber(s.totalNetCommissionsEgp)} EGP`
                    : `${formatNumber(s.ordersCount)} طلبات — صافي عمولات ${formatNumber(s.totalNetCommissionsEgp)} ج.م`}
                </span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* 9. DEDICATED AUDIT LOG (FOR FINANCE OFFICERS & AUDIT READERS) */}
      {section === 'audit' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#EEF0FF]">
                {isEn
                  ? `Financial & Admin Audit Log (${formatNumber(auditLogs.length)})`
                  : `سجل التدقيق المالي والإداري (${auditLogs.length})`}
              </h3>
              <p className="text-xs text-[#A9B1E0]">
                {isEn
                  ? 'Immutable log of all approvals, settlements, refunds, and permission changes.'
                  : 'سجل غير قابل للتعديل لكافة عمليات الاعتماد والتسويات والاسترداد وتغيير الصلاحيات.'}
              </p>
            </div>
            <input
              type="search"
              placeholder={isEn ? 'Search by action or actor name...' : 'ابحث بالعملية أو اسم المنفذ...'}
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              className={`${inputClassName} w-64`}
            />
          </div>
          <div className="space-y-2 max-h-[520px] overflow-y-auto">
            {auditLogs
              .filter((log) => {
                if (!auditQuery.trim()) return true;
                const q = auditQuery.trim().toLowerCase();
                return `${log.action || ''} ${log.entityType || ''} ${log.actor?.fullName || ''}`.toLowerCase().includes(q);
              })
              .map((log) => (
                <div key={log.id} className="flex flex-wrap justify-between items-center gap-2 rounded-xl border border-[#22307A] bg-[#0B1440] p-3 text-xs">
                  <div>
                    <span dir="ltr" className="font-mono font-bold text-[#8CA2FF]">{log.action}</span>
                    <span className="mx-2 text-[#A9B1E0]">• {log.actor?.fullName || (isEn ? 'System' : 'النظام')}</span>
                    {log.entityType && <span className="text-[#A9B1E0]">({log.entityType})</span>}
                  </div>
                  <span className="text-[#A9B1E0] tabular-nums">{formatDateTime(log.createdAt)}</span>
                </div>
              ))}
          </div>
        </Card>
      )}
    </div>
  );
}
