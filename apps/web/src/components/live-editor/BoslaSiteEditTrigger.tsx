'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { isAdminRole, normalizeLiveEditorPageKey, type BoslaLocale } from '@bosla/shared';
import { useAuth } from '@/lib/auth-context';
import { useI18nScopes } from '@/i18n/I18nProvider';

const EDITOR_SESSION_OPEN_KEY = 'bosla_onsite_editor_open';
const EDITOR_SESSION_LOCALE_KEY = 'bosla_onsite_editor_locale';

const LazyBoslaOnSiteEditor = dynamic(
  () =>
    import('./BoslaOnSiteVisualEditor').then(
      (mod) => mod.BoslaOnSiteVisualEditor,
    ),
  { ssr: false },
);

export function BoslaSiteEditTrigger({
  pageKey = 'home',
  onEditingActiveChange,
  onSelectSectionExternal,
  externalSelectedSection,
}: {
  pageKey?: string;
  onEditingActiveChange?: (active: boolean) => void;
  onSelectSectionExternal?: (sectionKey: string) => void;
  externalSelectedSection?: string | null;
}) {
  const pathname = usePathname() || '/';
  const normalizedPageKey = normalizeLiveEditorPageKey(pageKey);
  const isExcludedAdminRoute =
    normalizedPageKey === 'admin' ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/');
  const { user, isLoading, requiresPasskeyEnrollment } = useAuth();
  const isAuthorizedAdmin = Boolean(
    !isLoading &&
      user &&
      !isExcludedAdminRoute &&
      (isAdminRole(user.role, user.roles) ||
        (user.permissions || []).includes('settings.manage')) &&
      !requiresPasskeyEnrollment,
  );
  const { isEn } = useI18nScopes(isAuthorizedAdmin ? ['dashboard'] : []);
  const [editorOpen, setEditorOpen] = useState(false);
  const [isEditingMode, setIsEditingMode] = useState(true);
  const [persistedLocale, setPersistedLocale] = useState<BoslaLocale | null>(null);

  useEffect(() => {
    if (!isAuthorizedAdmin || typeof window === 'undefined') {
      if (!isLoading && !isAuthorizedAdmin && typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem(EDITOR_SESSION_OPEN_KEY);
          sessionStorage.removeItem(EDITOR_SESSION_LOCALE_KEY);
        } catch {
          // ignore
        }
      }
      return;
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const urlOpen = params.get('liveEdit') === '1';
      const sessionOpen = sessionStorage.getItem(EDITOR_SESSION_OPEN_KEY) === '1';
      const savedLoc = sessionStorage.getItem(EDITOR_SESSION_LOCALE_KEY);
      if (savedLoc === 'ar' || savedLoc === 'en') {
        setPersistedLocale(savedLoc);
      }
      if (urlOpen || sessionOpen) {
        setEditorOpen(true);
        sessionStorage.setItem(EDITOR_SESSION_OPEN_KEY, '1');
      }
    } catch {
      // ignore storage failure
    }
  }, [isAuthorizedAdmin, isLoading]);

  useEffect(() => {
    onEditingActiveChange?.(editorOpen && isEditingMode);
  }, [editorOpen, isEditingMode, onEditingActiveChange]);

  if (!isAuthorizedAdmin) {
    return null;
  }

  return (
    <>
      {!editorOpen && (
        <button
          type="button"
          data-testid="onsite-live-editor-trigger"
          data-bosla-editor-chrome="true"
          onClick={() => {
            try {
              sessionStorage.setItem(EDITOR_SESSION_OPEN_KEY, '1');
            } catch {
              // ignore
            }
            setIsEditingMode(true);
            setEditorOpen(true);
          }}
          className="fixed bottom-5 end-5 z-[70] inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#D8CEFF]/45 bg-[#5E22DC] px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-[0_14px_34px_-10px_rgba(94,34,220,0.75)] transition-all hover:bg-[#3002A5] hover:scale-[1.02] cursor-pointer"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          <span>{isEn ? 'Edit Page' : 'تعديل الصفحة'}</span>
        </button>
      )}

      {editorOpen && (
        <LazyBoslaOnSiteEditor
          pageKey={normalizedPageKey}
          initialEditLocale={persistedLocale}
          externalSelectedSection={externalSelectedSection}
          onSelectSectionExternal={onSelectSectionExternal}
          onEditModeActiveChange={setIsEditingMode}
          onClose={() => {
            try {
              sessionStorage.removeItem(EDITOR_SESSION_OPEN_KEY);
              sessionStorage.removeItem(EDITOR_SESSION_LOCALE_KEY);
            } catch {
              // ignore
            }
            setEditorOpen(false);
            setIsEditingMode(false);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              if (url.searchParams.has('liveEdit')) {
                url.searchParams.delete('liveEdit');
                window.history.replaceState({}, '', url.toString());
              }
            }
          }}
        />
      )}
    </>
  );
}
