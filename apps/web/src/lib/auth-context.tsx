'use client';

import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { toast } from 'sonner';
import { AppToaster } from '@/components/ui/AppToaster';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { watchAccount } from './video-uploads';
import { apiFetch, setClientCsrfToken } from './api';
import { hasLocaleCookieInDocument, useI18n } from '@/i18n/I18nProvider';

export interface SessionUser {
  id: string;
  fullName: string;
  certificateNameAr?: string | null;
  certificateNameEn?: string | null;
  email: string | null;
  phoneE164: string | null;
  role: 'ADMIN' | 'SUPER_ADMIN' | 'ACADEMY_MANAGER' | 'TRAINING_COORDINATOR' | 'INSTRUCTOR' | 'FINANCE_OFFICER' | 'STUDENT' | 'AFFILIATE_SELLER' | 'SUPPORT';
  roles?: string[];
  permissions?: string[];
  sellerId?: string | null;
  organizationIds?: string[];
  status: 'ENROLLMENT_PENDING' | 'ACTIVE' | 'LOCKED' | 'SUSPENDED';
  authProvider: 'GOOGLE' | 'PHONE_PASSWORD';
  preferredLocale?: 'ar' | 'en' | null;
  preferredTheme?: 'light' | 'dark' | null;
  avatarUrl?: string | null;
  headlineAr?: string | null;
  headlineEn?: string | null;
  bioAr?: string | null;
  bioEn?: string | null;
  hasGoogleLinked?: boolean;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
  passkeyCount?: number;
  unusedRecoveryCodesCount?: number;
}

interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  requiresPasskeyEnrollment: boolean;
  refreshSession: () => Promise<SessionUser | null>;
  logout: () => Promise<void>;
  pushToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const { locale, setLocale, t } = useI18n();
  const [signingOut, setSigningOut] = useState(false);
  const logoutTask = useRef<Promise<void> | null>(null);
  const localeRef = useRef(locale);
  const setLocaleRef = useRef(setLocale);
  localeRef.current = locale;
  setLocaleRef.current = setLocale;
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            retry: 1,
          },
        },
      }),
  );

  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [requiresPasskeyEnrollment, setRequiresPasskeyEnrollment] = useState(false);
  const pushToast = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'info') => {
      toast[tone](text);
    },
    [],
  );

  const uploaderId = user && !requiresPasskeyEnrollment &&
    [user.role, ...(user.roles ?? [])].some(role => ['ADMIN', 'SUPER_ADMIN', 'INSTRUCTOR'].includes(role))
    ? user.id : undefined;
  useEffect(() => {
    if (!uploaderId) return;
    return watchAccount(uploaderId, (name, result) => {
      const en = localeRef.current === 'en';
      if (result === 'success') toast.success((en ? 'Uploaded • ' : 'تم الرفع • ') + name);
      else if (result === 'temporary') toast.warning(en ? 'Not enough local storage. Keep this page open.' : 'تعذر حفظ نسخة مؤقتة. سيب الصفحة مفتوحة لحد اكتمال الرفع.');
      else toast.error((en ? 'Upload interrupted • ' : 'توقف الرفع • ') + name);
    });
  }, [uploaderId]);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: SessionUser;
        csrfToken: string;
        requiresPasskeyEnrollment: boolean;
      }>('/auth/me');
      setClientCsrfToken(data.csrfToken);
      setUser(data.user);
      setRequiresPasskeyEnrollment(Boolean(data.requiresPasskeyEnrollment));

      if (data.user?.preferredTheme === 'dark' || data.user?.preferredTheme === 'light') {
        const dbTheme = data.user.preferredTheme;
        try {
          localStorage.setItem('bosla_dashboard_theme', dbTheme);
        } catch {
          // ignore
        }
        document.documentElement.dataset.boslaDashTheme = dbTheme;
        window.dispatchEvent(new CustomEvent('bosla-dash-theme-changed', { detail: dbTheme }));
      }

      if (
        !hasLocaleCookieInDocument() &&
        data.user?.preferredLocale &&
        (data.user.preferredLocale === 'ar' || data.user.preferredLocale === 'en') &&
        data.user.preferredLocale !== localeRef.current
      ) {
        void setLocaleRef.current(data.user.preferredLocale, { skipDbSync: true, force: true });
      }
      return data.user;
    } catch {
      setClientCsrfToken(null);
      setUser(null);
      setRequiresPasskeyEnrollment(false);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const logout = useCallback(() => {
    if (logoutTask.current) return logoutTask.current;
    setSigningOut(true);
    logoutTask.current = (async () => {
      await new Promise(resolve => window.setTimeout(resolve, 2000));
      await apiFetch('/auth/logout', { method: 'POST' });
      setClientCsrfToken(null);
      setUser(null);
      setRequiresPasskeyEnrollment(false);
      try {
        localStorage.removeItem('bosla_dashboard_theme');
      } catch {
        // ignore
      }
      document.documentElement.dataset.boslaDashTheme = 'light';
      window.dispatchEvent(new CustomEvent('bosla-dash-theme-changed', { detail: 'light' }));
      queryClient.clear();
      pushToast(t('common.toastLogoutSuccess'), 'info');
      window.location.replace('/');
    })().catch(() => {
      pushToast(localeRef.current === 'en' ? 'Sign out failed. Try again.' : 'تعذر تسجيل الخروج، حاول مرة أخرى', 'error');
      setSigningOut(false);
      logoutTask.current = null;
    });
    return logoutTask.current;
  }, [pushToast, queryClient, t]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider
        value={{
          user,
          isLoading,
          requiresPasskeyEnrollment,
          refreshSession,
          logout,
          pushToast,
        }}
      >
        <MotionConfig reducedMotion="user" transition={{ duration: 0.16, ease: 'easeOut' }}>
          <LazyMotion features={domAnimation}>{children}</LazyMotion>
        </MotionConfig>
        {signingOut && <div className="fixed inset-0 z-[99999] grid place-items-center bg-black/60 backdrop-blur-sm" role="status">
          <div className="flex items-center gap-3 rounded-2xl bg-bosla-surface p-6 font-bold text-bosla-ink">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            {locale === 'en' ? 'Signing out…' : 'جارٍ تسجيل الخروج…'}
          </div>
        </div>}
        <AppToaster />
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProviders');
  return ctx;
}
