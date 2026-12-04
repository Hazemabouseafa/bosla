'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, Settings } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import type { NotificationItem } from '@/components/community/types';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';

export default function NotificationsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, refreshSession, pushToast } = useAuth();
  useI18nScopes(['learning']);
  const { isEn, t, pick, formatDateTime, formatNumber, formatApiError } = useI18n();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadNotifications = useCallback(
    async (cursor?: string) => {
      if (!user) return;
      if (!cursor) setLoading(true);
      try {
        const params = new URLSearchParams({ limit: '25' });
        if (cursor) params.set('cursor', cursor);
        const res = await apiFetch<{
          items: NotificationItem[];
          unreadCount: number;
          nextCursor: string | null;
        }>(`/notifications?${params.toString()}`);
        setItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
        setUnreadCount(res.unreadCount);
        setNextCursor(res.nextCursor);
      } catch (err: any) {
        pushToast(
          formatApiError(
            err?.code,
            err?.message || (isEn ? 'Unable to load notifications' : 'تعذر تحميل الإشعارات'),
          ),
          'error',
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [user, pushToast, formatApiError, isEn],
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?next=/notifications');
      return;
    }
    void loadNotifications();
  }, [authLoading, user, router, loadNotifications]);

  const handleOpen = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await apiFetch(`/notifications/${item.id}/read`, { method: 'POST' });
        setUnreadCount((c) => Math.max(0, c - 1));
        setItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
        );
      } catch {
        // Proceed with navigation
      }
    }
    if (item.type === 'INSTRUCTOR_APPLICATION_APPROVED' || item.actionUrl === '/instructor') {
      await refreshSession().catch(() => {});
    }
    router.push(item.actionUrl || '/student');
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      setUnreadCount(0);
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      pushToast(
        isEn ? 'All notifications marked as read' : 'تم تحديد جميع الإشعارات كمقروءة',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Unable to update notifications' : 'تعذر تحديث الإشعارات'),
        ),
        'error',
      );
    }
  };

  return (
    <PublicPageLayout isRolePortal>
      <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge tone="info">
              {isEn ? 'Alerts & Activity' : 'التنبيهات والتفاعل'}
            </Badge>
            <h1 className="mt-2 text-2xl font-extrabold text-bosla-ink flex items-center gap-2">
              <Bell className="h-6 w-6 text-[var(--bosla-accent)]" />
              {t('notifications.title')} (
              {isEn
                ? `${formatNumber(unreadCount)} unread`
                : `${formatNumber(unreadCount)} غير مقروء`}
              )
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {unreadCount > 0 && (
              <Button variant="outline" size="sm" onClick={() => void handleMarkAllRead()}>
                <CheckCheck className="h-4 w-4" />
                {t('notifications.markAllRead')}
              </Button>
            )}
            <Link href="/student/settings">
              <Button variant="ghost" size="sm">
                <Settings className="h-4 w-4" />
                {isEn ? 'Notification Settings' : 'إعدادات الإشعارات'}
              </Button>
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm font-bold text-bosla-muted">
            {isEn ? 'Loading notifications...' : 'جاري تحميل الإشعارات...'}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title={t('notifications.empty')}
            description={
              isEn
                ? 'You will receive instant notifications here when an instructor answers your lesson or community question.'
                : 'ستصلك هنا إشعارات فورية عند إجابة المدرب أو اعتماد إجابة لسؤالك في الدرس أو مجتمع الكورس.'
            }
            action={
              <Link href="/courses">
                <Button variant="primary">
                  {isEn ? 'Explore Courses' : 'استعراض الكورسات'}
                </Button>
              </Link>
            }
          />
        ) : (
          <Card className="divide-y divide-[var(--bosla-border-subtle)] overflow-hidden">
            {items.map((item) => {
              const isApprovedInstructor =
                item.type === 'INSTRUCTOR_APPLICATION_APPROVED' ||
                item.actionUrl === '/instructor';
              const isRejectedInstructor =
                item.type === 'INSTRUCTOR_APPLICATION_REJECTED';
              const isReceivedInstructor =
                item.type === 'INSTRUCTOR_APPLICATION_RECEIVED';
              return (
                <div
                  key={item.id}
                  data-testid={`notification-item-${item.type}`}
                  className={`p-5 transition-colors hover:bg-[var(--bosla-surface-raised)] ${
                    !item.isRead
                      ? 'bg-[var(--bosla-brand-soft)]'
                      : 'bg-[var(--bosla-surface-card)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleOpen(item)}
                    className="w-full text-start cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-bosla-ink flex items-center gap-2">
                        {!item.isRead && (
                          <span className="h-2.5 w-2.5 rounded-full bg-[var(--bosla-accent)]" />
                        )}
                        <bdi>{pick(item, 'title').text || item.titleAr}</bdi>
                      </p>
                      <span className="text-xs tabular-nums text-bosla-muted">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-bosla-muted">
                      <bdi>{pick(item, 'body').text || item.bodyAr}</bdi>
                    </p>
                  </button>
                  {(isApprovedInstructor || isRejectedInstructor || isReceivedInstructor) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={isApprovedInstructor ? 'primary' : 'outline'}
                        size="sm"
                        data-testid={`notification-cta-${item.type}`}
                        onClick={() => void handleOpen(item)}
                      >
                        {isApprovedInstructor
                          ? isEn
                            ? 'Open Instructor Portal'
                            : 'افتح لوحة المدرب'
                          : isRejectedInstructor
                            ? isEn
                              ? 'Review & Resubmit Application'
                              : 'مراجعة وتعديل الطلب'
                            : isEn
                              ? 'Review Instructor Application'
                              : 'مراجعة طلب المدرب'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        )}

        {nextCursor && (
          <div className="text-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => {
                setLoadingMore(true);
                void loadNotifications(nextCursor);
              }}
            >
              {loadingMore
                ? isEn
                  ? 'Loading...'
                  : 'جاري التحميل...'
                : isEn
                  ? 'Show Older Notifications'
                  : 'عرض إشعارات أقدم'}
            </Button>
          </div>
        )}
      </section>
    </PublicPageLayout>
  );
}
