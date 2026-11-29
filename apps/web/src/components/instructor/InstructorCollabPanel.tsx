'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';
import { useI18n } from '@/i18n/I18nProvider';
import { apiFetch } from '../../lib/api';

function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5 space-y-4">
      <div className="border-b border-[#8CA2FF]/15 pb-3">
        <h3 className="text-base font-black text-[#EEF0FF]">{title}</h3>
        {subtitle && <p className="mt-1 text-xs text-[#A9B1E0]">{subtitle}</p>}
      </div>
      <div>{children}</div>
    </Card>
  );
}

type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'CANCELLED';

interface CourseRef {
  id: string;
  slug: string;
  status: string;
  titleAr: string;
}

interface InstructorTaskItem {
  id: string;
  instructorId: string;
  assignedById: string;
  courseId: string | null;
  titleAr: string;
  descriptionAr: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string | null;
  adminNotesAr: string | null;
  instructorNotesAr: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  assignedBy?: {
    id: string;
    fullName: string;
    role: string;
  };
  course?: CourseRef | null;
}

interface ChatMessageItem {
  id: string;
  instructorId: string;
  senderId: string;
  taskId: string | null;
  bodyAr: string;
  attachmentUrl: string | null;
  isSystemTaskEvent: boolean;
  readByInstructorAt: string | null;
  readByAdminAt: string | null;
  createdAt: string;
  sender: {
    id: string;
    fullName: string;
    role: string;
    avatarUrl?: string | null;
  };
  task?: {
    id: string;
    titleAr: string;
    status: TaskStatus;
    priority: TaskPriority;
  } | null;
}

interface InstructorWorkspacePayload {
  stats: {
    total: number;
    todo: number;
    inProgress: number;
    inReview: number;
    completed: number;
    cancelled: number;
    urgentOpen: number;
    unreadMessages: number;
  };
  tasks: InstructorTaskItem[];
  messages: ChatMessageItem[];
}

const PRIORITY_META: Record<
  TaskPriority,
  { label: string; labelEn: string; tone: 'neutral' | 'info' | 'warning' | 'danger' }
> = {
  LOW: { label: 'منخفضة', labelEn: 'Low', tone: 'neutral' },
  MEDIUM: { label: 'متوسطة', labelEn: 'Medium', tone: 'info' },
  HIGH: { label: 'مرتفعة', labelEn: 'High', tone: 'warning' },
  URGENT: { label: 'عاجلة جداً', labelEn: 'Urgent', tone: 'danger' },
};

const STATUS_META: Record<
  TaskStatus,
  {
    label: string;
    labelEn: string;
    tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'purple';
  }
> = {
  TODO: { label: 'بانتظار البدء', labelEn: 'To Do', tone: 'neutral' },
  IN_PROGRESS: { label: 'قيد التنفيذ', labelEn: 'In Progress', tone: 'info' },
  IN_REVIEW: { label: 'جاهزة للمراجعة', labelEn: 'In Review', tone: 'warning' },
  COMPLETED: { label: 'مكتملة', labelEn: 'Completed', tone: 'success' },
  CANCELLED: { label: 'ملغاة', labelEn: 'Cancelled', tone: 'danger' },
};

export function InstructorCollabPanel({
  currentUserId,
  pushToast,
  onSummaryChange,
}: {
  currentUserId: string;
  pushToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onSummaryChange?: (stats: InstructorWorkspacePayload['stats']) => void;
}) {
  const { isEn, formatNumber, formatDate, formatDateTime, pick } = useI18n();
  const [workspace, setWorkspace] = useState<InstructorWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Task note editing state
  const [taskNotes, setTaskNotes] = useState<Record<string, string>>({});
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  // Chat composer state
  const [chatBody, setChatBody] = useState('');
  const [chatTaskId, setChatTaskId] = useState('');
  const [chatAttachmentUrl, setChatAttachmentUrl] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadWorkspace = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiFetch<InstructorWorkspacePayload>(
          '/instructor/collab/workspace',
        );
        setWorkspace(res);
        setTaskNotes((prev) => {
          const next = { ...prev };
          for (const t of res.tasks) {
            if (next[t.id] === undefined) {
              next[t.id] = t.instructorNotesAr || '';
            }
          }
          return next;
        });
        if (res.stats.unreadMessages > 0) {
          await apiFetch('/instructor/collab/messages/read', {
            method: 'POST',
            body: JSON.stringify({}),
          }).catch(() => {});
          const updatedStats = { ...res.stats, unreadMessages: 0 };
          onSummaryChange?.(updatedStats);
        } else {
          onSummaryChange?.(res.stats);
        }
      } catch (err: any) {
        if (!silent) {
          pushToast(
            err?.message ||
              (isEn
                ? 'Failed to load senior management tasks and chat'
                : 'تعذر تحميل مهام ومحادثة الإدارة العليا'),
            'error',
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [pushToast, onSummaryChange, isEn],
  );

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadWorkspace(true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [loadWorkspace]);

  const filteredTasks = useMemo(() => {
    const list = workspace?.tasks ?? [];
    if (statusFilter === 'ALL') return list;
    return list.filter((t) => t.status === statusFilter);
  }, [workspace, statusFilter]);

  const handleUpdateTaskStatus = async (
    task: InstructorTaskItem,
    nextStatus: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED',
  ) => {
    setUpdatingTaskId(task.id);
    try {
      const note = taskNotes[task.id]?.trim();
      const res = await apiFetch<any>(`/instructor/collab/tasks/${task.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          instructorNotesAr: note !== undefined ? note : task.instructorNotesAr,
        }),
      });
      pushToast(
        isEn
          ? `Task status updated to: ${STATUS_META[nextStatus].labelEn}`
          : `تم تحديث حالة المهمة إلى: ${STATUS_META[nextStatus].label}`,
        'success',
      );
      if (res?.emailDelivery?.warningAr) {
        pushToast(pick(res.emailDelivery, 'warning').text || res.emailDelivery.warningAr, 'info');
      }
      await loadWorkspace(true);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to update task status' : 'تعذر تحديث حالة المهمة'),
        'error',
      );
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatBody.trim()) {
      pushToast(isEn ? 'Please enter a message' : 'يرجى كتابة نص الرسالة', 'error');
      return;
    }
    setSendingChat(true);
    try {
      const res = await apiFetch<any>('/instructor/collab/messages', {
        method: 'POST',
        body: JSON.stringify({
          bodyAr: chatBody.trim(),
          taskId: chatTaskId || null,
          attachmentUrl: chatAttachmentUrl.trim() || null,
        }),
      });
      if (res?.emailDelivery?.warningAr) {
        pushToast(pick(res.emailDelivery, 'warning').text || res.emailDelivery.warningAr, 'info');
      }
      setChatBody('');
      setChatAttachmentUrl('');
      await loadWorkspace(true);
      window.setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 80);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to send message' : 'تعذر إرسال الرسالة'),
        'error',
      );
    } finally {
      setSendingChat(false);
    }
  };

  if (loading && !workspace) {
    return (
      <SectionCard
        title={
          isEn
            ? 'Direct Communication & Management Tasks'
            : 'التواصل المباشر والمهام المسندة من الإدارة العليا'
        }
      >
        <div className="py-12 text-center text-sm text-slate-300">
          {isEn
            ? 'Loading tasks and management chat history...'
            : 'جاري تحميل المهام وسجل المحادثة مع الإدارة...'}
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-6" data-testid="instructor-collab-panel">
      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <p className="text-xs font-semibold text-slate-400">
            {isEn ? 'Total Tasks' : 'إجمالي مهامي'}
          </p>
          <p className="mt-1 text-2xl font-black text-white">
            {formatNumber(workspace?.stats.total ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4">
          <p className="text-xs font-semibold text-slate-400">
            {isEn ? 'To Do' : 'بانتظار البدء'}
          </p>
          <p className="mt-1 text-2xl font-black text-slate-200">
            {formatNumber(workspace?.stats.todo ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-4">
          <p className="text-xs font-semibold text-sky-300">
            {isEn ? 'In Progress' : 'قيد التنفيذ'}
          </p>
          <p className="mt-1 text-2xl font-black text-sky-300">
            {formatNumber(workspace?.stats.inProgress ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4">
          <p className="text-xs font-semibold text-amber-300">
            {isEn ? 'Under Admin Review' : 'قيد مراجعة الإدارة'}
          </p>
          <p className="mt-1 text-2xl font-black text-amber-300">
            {formatNumber(workspace?.stats.inReview ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
          <p className="text-xs font-semibold text-emerald-300">
            {isEn ? 'Completed Tasks' : 'مهام مكتملة'}
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-300">
            {formatNumber(workspace?.stats.completed ?? 0)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tasks Column (7 cols) */}
        <div className="space-y-4 lg:col-span-7">
          <SectionCard
            title={isEn ? 'Tasks Assigned by Senior Management' : 'مهامي المسندة من الإدارة العليا'}
            subtitle={
              isEn
                ? 'Update task completion status and add your progress notes or delivery links to notify management immediately'
                : 'حدّث حالة إنجاز كل مهمة وأضف ملاحظاتك أو روابط التسليم ليصل إشعار فوري للمدير الأعلى'
            }
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  ['ALL', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED'] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      statusFilter === st
                        ? 'bg-sky-600 text-white'
                        : 'border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {st === 'ALL'
                      ? isEn
                        ? 'All Tasks'
                        : 'كل المهام'
                      : isEn
                      ? STATUS_META[st].labelEn
                      : STATUS_META[st].label}
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => void loadWorkspace()}
              >
                {isEn ? 'Refresh' : 'تحديث'}
              </Button>
            </div>

            {filteredTasks.length === 0 ? (
              <EmptyState
                title={isEn ? 'No tasks assigned right now' : 'لا توجد مهام مسندة حالياً'}
                description={
                  isEn
                    ? 'When senior management assigns a new task to you, it will appear here immediately with a notification.'
                    : 'عندما يقوم المدير الأعلى بإسناد مهمة جديدة لك ستظهر هنا فوراً مع إشعار.'
                }
              />
            ) : (
              <div className="space-y-4" data-testid="instructor-tasks-list">
                {filteredTasks.map((task) => {
                  const taskTitle = pick(task, 'title').text || task.titleAr;
                  const taskDescription = pick(task, 'description').text || task.descriptionAr;
                  const taskAdminNotes = pick(task, 'adminNotes').text || task.adminNotesAr;
                  const courseTitle = task.course
                    ? pick(task.course, 'title').text || task.course.titleAr
                    : '';

                  return (
                    <div
                      key={task.id}
                      data-testid={`instructor-task-card-${task.id}`}
                      className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={PRIORITY_META[task.priority].tone}>
                            {isEn ? 'Priority:' : 'الأولوية:'}{' '}
                            {isEn
                              ? PRIORITY_META[task.priority].labelEn
                              : PRIORITY_META[task.priority].label}
                          </Badge>
                          <Badge tone={STATUS_META[task.status].tone}>
                            {isEn
                              ? STATUS_META[task.status].labelEn
                              : STATUS_META[task.status].label}
                          </Badge>
                          {task.course && (
                            <span className="rounded bg-[var(--bosla-brand-soft)] px-2 py-0.5 text-xs text-[var(--bosla-accent)]">
                              {isEn ? 'Course:' : 'الكورس:'} <bdi>{courseTitle}</bdi>
                            </span>
                          )}
                        </div>
                        {task.dueAt && (
                          <span className="text-xs font-bold text-[var(--bosla-status-warning)] tabular-nums">
                            {isEn ? 'Due date:' : 'موعد التسليم:'} {formatDate(task.dueAt)}
                          </span>
                        )}
                      </div>

                      <div>
                        <h4 className="text-sm font-black text-bosla-ink">
                          <bdi>{taskTitle}</bdi>
                        </h4>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-bosla-muted">
                          <bdi>{taskDescription}</bdi>
                        </p>
                      </div>

                      {taskAdminNotes && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                          <strong>
                            {isEn ? 'Management directives:' : 'توجيهات الإدارة العليا:'}
                          </strong>{' '}
                          <bdi>{taskAdminNotes}</bdi>
                        </div>
                      )}

                      <div className="space-y-2 border-t border-bosla-line pt-3">
                        <label className="block text-xs font-bold text-bosla-muted">
                          {isEn
                            ? 'Progress notes / delivery summary for management:'
                            : 'ملاحظات التنفيذ / ملخص الإنجاز للإدارة:'}
                        </label>
                        <input
                          type="text"
                          data-testid={`instructor-task-note-${task.id}`}
                          value={taskNotes[task.id] ?? ''}
                          onChange={(e) =>
                            setTaskNotes((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            isEn
                              ? 'Write your notes on progress or delivery...'
                              : 'اكتب ملاحظاتك حول التقدم أو التسليم...'
                          }
                          className="w-full rounded-lg border border-bosla-line bg-[var(--bosla-surface-raised)] px-3 py-1.5 text-xs text-bosla-ink"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              size="sm"
                              variant={
                                task.status === 'IN_PROGRESS' ? 'primary' : 'outline'
                              }
                              disabled={updatingTaskId === task.id}
                              data-testid={`task-btn-in-progress-${task.id}`}
                              onClick={() =>
                                void handleUpdateTaskStatus(task, 'IN_PROGRESS')
                              }
                            >
                              {isEn ? 'Start Task' : 'بدء التنفيذ'}
                            </Button>
                            <Button
                              size="sm"
                              variant={
                                task.status === 'IN_REVIEW' ? 'primary' : 'outline'
                              }
                              disabled={updatingTaskId === task.id}
                              data-testid={`task-btn-in-review-${task.id}`}
                              onClick={() =>
                                void handleUpdateTaskStatus(task, 'IN_REVIEW')
                              }
                            >
                              {isEn ? 'Submit for Review' : 'إرسال للمراجعة'}
                            </Button>
                            <Button
                              size="sm"
                              variant={
                                task.status === 'COMPLETED' ? 'primary' : 'outline'
                              }
                              disabled={updatingTaskId === task.id}
                              data-testid={`task-btn-completed-${task.id}`}
                              onClick={() =>
                                void handleUpdateTaskStatus(task, 'COMPLETED')
                              }
                            >
                              {isEn ? 'Mark Completed' : 'تم الإنجاز بالكامل'}
                            </Button>
                          </div>

                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setChatTaskId(task.id);
                              setChatBody(
                                isEn
                                  ? `Inquiry/update regarding task "${taskTitle}": `
                                  : `استفسار/تحديث بخصوص المهمة "${taskTitle}": `,
                              );
                            }}
                          >
                            {isEn ? 'Discuss in Chat' : 'مناقشة في الشات'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Direct Chat with Super Admin Column (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          <SectionCard
            title={isEn ? 'Direct Executive Chat' : 'شات الإدارة العليا المباشر'}
            subtitle={
              isEn
                ? 'Direct messaging with Super Admin and academy management for inquiries, coordination, and task follow-up'
                : 'تواصل مباشر مع المدير الأعلى وإدارة الأكاديمية للاستفسارات والتنسيق ومتابعة المهام'
            }
          >
            <div className="space-y-4">
              <div
                className="max-h-[460px] min-h-[300px] space-y-3 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3.5"
                data-testid="instructor-chat-messages"
              >
                {(workspace?.messages.length ?? 0) === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    {isEn
                      ? 'No messages yet. You can send a direct message to senior management anytime.'
                      : 'لا توجد رسائل بعد. يمكنك إرسال رسالة مباشرة للإدارة العليا في أي وقت.'}
                  </div>
                ) : (
                  workspace!.messages.map((msg) => {
                    const isMine = msg.senderId === currentUserId;
                    const msgBody = pick(msg, 'body').text || msg.bodyAr;
                    const msgTaskTitle = msg.task
                      ? pick(msg.task, 'title').text || msg.task.titleAr
                      : '';
                    if (msg.isSystemTaskEvent) {
                      return (
                        <div
                          key={msg.id}
                          className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold">
                              {isEn ? '📋 Task notification' : '📋 إشعار مهام'}
                            </span>
                            <span className="text-[11px] text-amber-300/80">
                              {formatDateTime(msg.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 leading-relaxed">{msgBody}</p>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col rounded-xl border p-3 ${
                          isMine
                            ? 'ml-auto max-w-[90%] border-sky-500/40 bg-sky-950/40 text-white'
                            : 'mr-auto max-w-[90%] border-slate-700 bg-slate-900 text-slate-100'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-black text-sky-300">
                            {msg.sender.fullName}{' '}
                            <span className="font-normal text-slate-400">
                              ({isMine ? (isEn ? 'You' : 'أنت') : isEn ? 'Senior Management' : 'الإدارة العليا'})
                            </span>
                          </span>
                          <span className="text-slate-400">
                            {formatDateTime(msg.createdAt)}
                          </span>
                        </div>

                        {msg.task && (
                          <div className="mt-1.5 inline-flex items-center gap-1 rounded bg-slate-950/80 px-2 py-0.5 text-[11px] text-amber-300">
                            <span>{isEn ? 'Linked to task:' : 'مرتبطة بمهمة:'}</span>
                            <strong>{msgTaskTitle}</strong>
                          </div>
                        )}

                        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed">
                          {msgBody}
                        </p>

                        {msg.attachmentUrl && (
                          <a
                            href={msg.attachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1.5 inline-block text-xs font-bold text-sky-400 underline"
                          >
                            {isEn ? 'Open attached link' : 'فتح الرابط المرفق'}
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3"
              >
                <select
                  aria-label={isEn ? 'Link message to a task' : 'ربط الرسالة بمهمة'}
                  value={chatTaskId}
                  onChange={(e) => setChatTaskId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">
                    {isEn
                      ? '— Link message to a specific task (optional) —'
                      : '— ربط الرسالة بمهمة محددة (اختياري) —'}
                  </option>
                  {(workspace?.tasks ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {pick(t, 'title').text || t.titleAr} (
                      {isEn ? STATUS_META[t.status].labelEn : STATUS_META[t.status].label})
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  value={chatAttachmentUrl}
                  onChange={(e) => setChatAttachmentUrl(e.target.value)}
                  placeholder={
                    isEn
                      ? 'File or reference URL (optional) https://...'
                      : 'رابط ملف أو مرجع (اختياري) https://...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />

                <textarea
                  rows={2}
                  data-testid="instructor-chat-input"
                  value={chatBody}
                  onChange={(e) => setChatBody(e.target.value)}
                  placeholder={
                    isEn ? 'Write your message to senior management...' : 'اكتب رسالتك للإدارة العليا...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={sendingChat}
                  data-testid="instructor-chat-send-btn"
                  className="w-full"
                >
                  {isEn ? 'Send Message to Management' : 'إرسال الرسالة للإدارة العليا'}
                </Button>
              </form>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
