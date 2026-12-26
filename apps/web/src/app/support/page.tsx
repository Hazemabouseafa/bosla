'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, LifeBuoy, MessageSquare, Send, ShieldCheck, Star } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { PageHero } from '@/components/layout/PageHero';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AdminSupportManualGrantPanel } from '@/components/admin/AdminSupportManualGrantPanel';
import { AlertBanner, Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';

export default function SupportPortalPage() {
  const { user, isLoading: loading, pushToast } = useAuth();
  const { isEn, formatNumber, formatDateTime, formatApiError } = useI18n();
  useI18nScopes(['dashboard']);

  const [tickets, setTickets] = useState<any[]>([]);
  const [category, setCategory] = useState('TECHNICAL');
  const [priority, setPriority] = useState('MEDIUM');
  const [subjectAr, setSubjectAr] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [agentMode, setAgentMode] = useState(false);
  const [busy, setBusy] = useState(false);

  const isSupportStaff = Boolean(
    user &&
      (user.role === 'SUPPORT' ||
        user.role === 'ADMIN' ||
        user.role === 'SUPER_ADMIN' ||
        (user.permissions || []).includes('support.manage')),
  );

  const canGrantMembership = Boolean(
    user &&
      (user.role === 'ADMIN' ||
        user.role === 'SUPER_ADMIN' ||
        (user.permissions || []).includes('membership.grant')),
  );

  const loadTickets = useCallback(async () => {
    if (!user) return;
    try {
      const endpoint =
        isSupportStaff && agentMode ? '/support/tickets' : '/support/tickets?mineOnly=true';
      const res = await apiFetch<any[]>(endpoint);
      setTickets(Array.isArray(res) ? res : []);
    } catch {
      setTickets([]);
    }
  }, [user, isSupportStaff, agentMode]);

  useEffect(() => {
    if (isSupportStaff) setAgentMode(true);
  }, [isSupportStaff]);

  useEffect(() => {
    if (!loading && user) void loadTickets();
  }, [loading, user, loadTickets]);

  const handleCloseTicket = async (ticketId: string, status: 'RESOLVED' | 'CLOSED') => {
    setBusy(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      pushToast(
        status === 'RESOLVED'
          ? isEn
            ? 'Ticket resolved successfully'
            : 'تم حل التذكرة بنجاح'
          : isEn
            ? 'Ticket closed permanently'
            : 'تم إغلاق التذكرة نهائياً',
        'success',
      );
      await loadTickets();
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to update ticket status' : 'تعذر تحديث حالة التذكرة'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({ category, priority, subjectAr, descriptionAr }),
      });
      pushToast(
        isEn
          ? 'Support ticket submitted successfully. Our team will follow up shortly.'
          : 'تم فتح تذكرة الدعم بنجاح وسيتابعها الفريق قريباً',
        'success',
      );
      setSubjectAr('');
      setDescriptionAr('');
      await loadTickets();
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to submit ticket' : 'تعذر فتح التذكرة'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (ticketId: string) => {
    const bodyAr = (replyDrafts[ticketId] || '').trim();
    if (!bodyAr) return;
    setBusy(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(ticketId)}/replies`, {
        method: 'POST',
        body: JSON.stringify({ bodyAr, isInternalNote: false }),
      });
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      pushToast(isEn ? 'Reply sent' : 'تم إرسال الرد', 'success');
      await loadTickets();
    } catch (err: any) {
      pushToast(formatApiError(err, isEn ? 'Unable to send reply' : 'تعذر إرسال الرد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRate = async (ticketId: string, rating: number) => {
    setBusy(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(ticketId)}/satisfaction`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
      pushToast(isEn ? 'Thank you for rating our support!' : 'شكراً لتقييمك لخدمة الدعم!', 'success');
      await loadTickets();
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to save rating' : 'تعذر حفظ التقييم'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const getCategoryLabel = (cat: string) => {
    if (!isEn) {
      const arMap: Record<string, string> = {
        TECHNICAL: 'تقني',
        BILLING: 'مدفوعات',
        CONTENT: 'محتوى',
        CERTIFICATES: 'شهادات',
        OTHER: 'عام',
      };
      return arMap[cat] || cat;
    }
    const enMap: Record<string, string> = {
      TECHNICAL: 'Technical',
      BILLING: 'Billing & Refunds',
      CONTENT: 'Course Content',
      CERTIFICATES: 'Certificates',
      OTHER: 'General',
    };
    return enMap[cat] || cat;
  };

  const getTicketStatusLabel = (st: string) => {
    if (!isEn) {
      const arMap: Record<string, string> = {
        OPEN: 'مفتوحة',
        IN_PROGRESS: 'قيد المعالجة',
        WAITING_USER: 'بانتظار ردك',
        RESOLVED: 'تم الحل',
        CLOSED: 'مغلقة',
      };
      return arMap[st] || st;
    }
    const enMap: Record<string, string> = {
      OPEN: 'Open',
      IN_PROGRESS: 'In Progress',
      WAITING_USER: 'Awaiting Reply',
      RESOLVED: 'Resolved',
      CLOSED: 'Closed',
    };
    return enMap[st] || st;
  };

  return (
    <PublicPageLayout isRolePortal>
      <PageHero
        badge={isEn ? 'Help Center & Support' : 'مركز المساعدة والدعم الفني'}
        title={isEn ? 'Support Tickets' : 'تذاكر الدعم'}
        highlight={isEn ? '& Direct Assistance' : 'والمساعدة المباشرة'}
        subtitle={
          isEn
            ? 'Open a support ticket for technical, billing, or certificate inquiries and track replies and service quality.'
            : 'افتح تذكرة دعم لأي استفسار تقني أو مالي أو يتعلق بالشهادات وتابع الردود ومستوى جودة الخدمة.'
        }
      />

      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-8">
        {!loading && !user ? (
          <Card className="p-8 text-center space-y-4">
            <LifeBuoy className="mx-auto h-10 w-10 text-bosla-tealText" />
            <h2 className="text-xl font-extrabold text-bosla-ink">
              {isEn
                ? 'Sign in to open and track support tickets'
                : 'سجّل دخولك لفتح ومتابعة تذاكر الدعم'}
            </h2>
            <Link href="/login">
              <Button variant="primary">{isEn ? 'Sign In' : 'تسجيل الدخول'}</Button>
            </Link>
          </Card>
        ) : (
          <>
            {isSupportStaff && (
              <Card className="p-5 border-[#7C95FF]/50 bg-bosla-surface flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-6 w-6 text-bosla-tealText shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-extrabold text-bosla-ink">
                      {isEn
                        ? 'Customer Support & Technical Staff Mode'
                        : 'وضع موظف خدمة العملاء والدعم الفني'}
                    </h2>
                    <p className="text-xs text-bosla-muted">
                      {isEn
                        ? 'You can view all customer tickets, reply, resolve or close them — or open the integrated support workspace.'
                        : 'لديك صلاحية عرض جميع تذاكر العملاء، الرد عليها، وإغلاقها — كما يمكنك الدخول مباشرة إلى لوحة خدمة العملاء المتكاملة.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={agentMode ? 'primary' : 'outline'}
                    onClick={() => setAgentMode((prev) => !prev)}
                  >
                    {agentMode
                      ? isEn
                        ? 'Show My Tickets Only'
                        : 'عرض تذاكري فقط'
                      : isEn
                        ? 'Show All Customer Tickets'
                        : 'عرض جميع تذاكر العملاء'}
                  </Button>
                  <Link href="/admin/support">
                    <Button size="sm" variant="primary">
                      {isEn ? 'Open Full Support Console' : 'فتح لوحة خدمة العملاء الكاملة'}
                    </Button>
                  </Link>
                </div>
              </Card>
            )}

            {agentMode && canGrantMembership && <AdminSupportManualGrantPanel />}

            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-bosla-ink">
                {isEn ? 'Open a New Support Ticket' : 'فتح تذكرة دعم جديدة'}
              </h2>
              <form onSubmit={handleCreateTicket} className="grid gap-4 sm:grid-cols-2">
                <Field label={isEn ? 'Category' : 'التصنيف'}>
                  <select
                    className={inputClassName}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="TECHNICAL">
                      {isEn ? 'Technical & Video Playback' : 'دعم تقني وتشغيل الفيديو'}
                    </option>
                    <option value="BILLING">
                      {isEn ? 'Payments, Invoices & Refunds' : 'المدفوعات والفواتير والاسترداد'}
                    </option>
                    <option value="CONTENT">
                      {isEn ? 'Courses & Quizzes Content' : 'المحتوى التعليمي والاختبارات'}
                    </option>
                    <option value="CERTIFICATES">
                      {isEn ? 'Certificates & Verification' : 'الشهادات والتحقق'}
                    </option>
                    <option value="OTHER">{isEn ? 'General Inquiry' : 'استفسار عام'}</option>
                  </select>
                </Field>
                <Field label={isEn ? 'Priority' : 'الأولوية'}>
                  <select
                    className={inputClassName}
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="LOW">{isEn ? 'Low' : 'عادية'}</option>
                    <option value="MEDIUM">{isEn ? 'Medium' : 'متوسطة'}</option>
                    <option value="HIGH">{isEn ? 'High' : 'مرتفعة'}</option>
                    <option value="URGENT">{isEn ? 'Urgent' : 'عاجلة'}</option>
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  <Field label={isEn ? 'Ticket Subject' : 'موضوع التذكرة'}>
                    <TextInput
                      required
                      value={subjectAr}
                      onChange={(e) => setSubjectAr(e.target.value)}
                      placeholder={
                        isEn ? 'Brief summary of your issue or inquiry...' : 'ملخص المشكلة أو الاستفسار...'
                      }
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={isEn ? 'Issue Details' : 'تفاصيل المشكلة'}>
                    <textarea
                      rows={3}
                      className={inputClassName}
                      required
                      value={descriptionAr}
                      onChange={(e) => setDescriptionAr(e.target.value)}
                      placeholder={
                        isEn
                          ? 'Provide full details to help our team resolve your request faster...'
                          : 'اكتب كافة التفاصيل التي تساعد الفريق على حل مشكلتك سريعاً...'
                      }
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="primary" disabled={busy}>
                    <Send className="h-4 w-4" />
                    {isEn ? 'Submit Ticket' : 'إرسال التذكرة'}
                  </Button>
                </div>
              </form>
            </Card>

            <div className="space-y-4">
              <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-bosla-tealText" />{' '}
                {isSupportStaff && agentMode
                  ? isEn
                    ? `All Customer Tickets (${formatNumber(tickets.length)})`
                    : `جميع تذاكر العملاء (${formatNumber(tickets.length)})`
                  : isEn
                    ? `My Tickets (${formatNumber(tickets.length)})`
                    : `تذاكري (${formatNumber(tickets.length)})`}
              </h2>
              {tickets.length === 0 ? (
                <AlertBanner
                  tone="info"
                  title={isEn ? 'No tickets right now' : 'لا توجد تذاكر حالياً'}
                >
                  {isEn
                    ? 'You can open a new ticket above and our support team will contact you.'
                    : 'يمكنك فتح تذكرة جديدة من النموذج أعلاه وسيتواصل معك فريق الدعم.'}
                </AlertBanner>
              ) : (
                tickets.map((tk) => (
                  <Card key={tk.id} className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span dir="ltr" className="text-xs font-mono text-bosla-tealText">
                          {tk.ticketNumber}
                        </span>
                        <h3 className="font-extrabold text-bosla-ink">
                          <bdi>{tk.subjectAr}</bdi>
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="info">{getCategoryLabel(tk.category)}</Badge>
                        <Badge
                          tone={
                            tk.status === 'RESOLVED' || tk.status === 'CLOSED'
                              ? 'success'
                              : 'warning'
                          }
                        >
                          {getTicketStatusLabel(tk.status)}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-sm text-bosla-muted">
                      <bdi>{tk.descriptionAr}</bdi>
                    </p>

                    {(tk.replies || []).length > 0 && (
                      <div className="space-y-2 border-t border-bosla-line pt-3">
                        {tk.replies.map((r: any) => (
                          <div
                            key={r.id}
                            className="rounded-xl border border-bosla-line bg-bosla-deep p-3 text-sm"
                          >
                            <div className="flex justify-between text-xs text-bosla-tealText mb-1">
                              <span className="font-bold">
                                <bdi>{r.author?.fullName}</bdi>
                              </span>
                              <span className="tabular-nums">{formatDateTime(r.createdAt)}</span>
                            </div>
                            <p className="text-bosla-ink">
                              <bdi>{r.bodyAr}</bdi>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <input
                        className={`${inputClassName} flex-1 min-w-[200px]`}
                        placeholder={isEn ? 'Add a reply or note...' : 'أضف رداً أو توضيحاً...'}
                        value={replyDrafts[tk.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        onClick={() => handleReply(tk.id)}
                      >
                        {isEn ? 'Send' : 'إرسال'}
                      </Button>
                      {isSupportStaff && tk.status !== 'RESOLVED' && tk.status !== 'CLOSED' && (
                        <>
                          <Button
                            size="sm"
                            variant="success"
                            disabled={busy}
                            onClick={() => void handleCloseTicket(tk.id, 'RESOLVED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {isEn ? 'Resolve' : 'حل التذكرة'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleCloseTicket(tk.id, 'CLOSED')}
                          >
                            {isEn ? 'Close' : 'إغلاق التذكرة'}
                          </Button>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bosla-line pt-3 text-xs">
                      <span className="text-bosla-muted">
                        {isEn ? 'Rate technical support quality:' : 'قيّم جودة الدعم الفني:'}
                      </span>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            disabled={busy}
                            onClick={() => handleRate(tk.id, star)}
                            className={`p-1 rounded ${
                              (tk.satisfactionRating || 0) >= star
                                ? 'text-amber-400'
                                : 'text-[#5A669E]'
                            }`}
                            aria-label={
                              isEn
                                ? `Rate ${star} out of 5`
                                : `تقييم ${formatNumber(star)} من ${formatNumber(5)}`
                            }
                          >
                            <Star className="h-4 w-4 fill-current" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          </>
        )}
      </section>
    </PublicPageLayout>
  );
}
