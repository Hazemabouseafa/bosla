'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiFetch, setClientCsrfToken } from './api';
import { hasLocaleCookieInDocument, useI18n } from '@/i18n/I18nProvider';

export interface SessionUser {
  id: string;
  fullName: string;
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

interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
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
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, tone, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    [],
  );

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

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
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
        {children}
        <div
          aria-live="polite"
          className="fixed bottom-4 start-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none"
        >
          {toasts.map((item) => (
            <div
              key={item.id}
              role="status"
              data-toast-tone={item.tone}
              className={`bosla-toast pointer-events-auto rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl border ${
                item.tone === 'success'
                  ? 'bosla-toast-success bg-emerald-950 text-emerald-50 border-emerald-700'
                  : item.tone === 'error'
                    ? 'bosla-toast-error bg-rose-950 text-rose-50 border-rose-700'
                    : 'bosla-toast-info bg-[#0B1440] text-[#EEF0FF] border-[#5E22DC]/55'
              }`}
            >
              {item.text}
            </div>
          ))}
        </div>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProviders');
  return ctx;
}
