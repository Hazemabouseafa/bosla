'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Pencil } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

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
  const { user, isLoading, requiresPasskeyEnrollment } = useAuth();
  const isAuthorizedAdmin = Boolean(
    !isLoading && user && user.role === 'ADMIN' && !requiresPasskeyEnrollment,
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [isEditingMode, setIsEditingMode] = useState(true);

  useEffect(() => {
    if (!isAuthorizedAdmin || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('liveEdit') === '1') {
      setEditorOpen(true);
    }
  }, [isAuthorizedAdmin]);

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
            setIsEditingMode(true);
            setEditorOpen(true);
          }}
          className="fixed bottom-5 end-5 z-[70] inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#D8CEFF]/45 bg-[#5E22DC] px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-[0_14px_34px_-10px_rgba(94,34,220,0.75)] transition-all hover:bg-[#3002A5] hover:scale-[1.02] cursor-pointer"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          <span>تعديل الموقع</span>
        </button>
      )}

      {editorOpen && (
        <LazyBoslaOnSiteEditor
          pageKey={pageKey}
          externalSelectedSection={externalSelectedSection}
          onSelectSectionExternal={onSelectSectionExternal}
          onEditModeActiveChange={setIsEditingMode}
          onClose={() => {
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
