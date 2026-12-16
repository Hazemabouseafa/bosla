'use client';

import { useModalDialog } from '@/components/ui/useModalDialog';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Command,
  Search,
  User,
  X,
  Zap,
} from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';

export interface CommandItem {
  id: string;
  label: string;
  subtitle?: string;
  category:
    | 'تنقل سريع'
    | 'إجراءات فورية'
    | 'كورسات'
    | 'حسابات المستخدمين'
    | 'Navigation'
    | 'Quick Actions'
    | 'Courses'
    | 'Users';
  icon?: React.ReactNode;
  onSelect: () => void;
}

/**
 * Modern Spotlight / Command Palette (Ctrl+K / Cmd+K) built on native top-layer <dialog>
 * following semantic HTML dialog accessibility & pointer backdrop dismissal rules.
 */
export function AdminCommandPalette({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
}) {
  const { isEn, isRtl } = useI18n();
  const dialogRef = useModalDialog(open);
  const inputRef = useRef<HTMLInputElement>(null);
  const pressedOutsideRef = useRef(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.subtitle || '').toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const isPointerOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dlg = dialogRef.current;
    if (!dlg) return false;
    const rect = dlg.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  if (!open) return null;

  const runItem = (item: CommandItem) => {
    onClose();
    item.onSelect();
  };

  const ArrowEnterIcon = isRtl ? ArrowLeft : ArrowRight;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isPointerOutside(e);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isPointerOutside(e)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
      {...({ closedby: 'any' } as any)}
      aria-label={isEn ? 'Command Palette & Quick Search' : 'لوحة الأوامر والوصول السريع'}
      className="bosla-dash-dialog bosla-admin-scope max-sm:mt-auto max-sm:mb-0 max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)] w-[min(94vw,680px)] overflow-hidden rounded-xl border border-bosla-line bg-bosla-surface p-0 text-bosla-ink bosla-overlay-elevation"
    >
      <div className="flex items-center gap-3 border-b border-bosla-line bg-bosla-deep px-4 py-3">
        <Search className="h-5 w-5 shrink-0 text-bosla-tealText" />
        <input
          ref={inputRef}
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) =>
                filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0,
              );
            } else if (e.key === 'Enter' && filtered[activeIdx]) {
              e.preventDefault();
              runItem(filtered[activeIdx]);
            }
          }}
          placeholder={
            isEn
              ? 'Search courses, users, tabs, or quick actions...'
              : 'ابحث عن كورس، مستخدم، تبويب، أو إجراء فوري...'
          }
          className="w-full bg-transparent py-1.5 text-sm sm:text-base text-bosla-ink placeholder:text-bosla-muted/70 focus:outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label={isEn ? 'Close command palette' : 'إغلاق لوحة الأوامر'}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-bosla-line bg-bosla-deep text-bosla-muted hover:text-bosla-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="max-h-[60dvh] overflow-y-auto p-2 space-y-1">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-sm text-bosla-muted">
            {isEn ? `No matching commands or results for "${query}"` : `لا توجد أوامر أو نتائج مطابقة لـ «${query}»`}
          </div>
        ) : (
          filtered.map((item, idx) => {
            const isSelected = idx === activeIdx;
            const isCourse = item.category === 'كورسات' || item.category === 'Courses';
            const isUser = item.category === 'حسابات المستخدمين' || item.category === 'Users';
            const isAction = item.category === 'إجراءات فورية' || item.category === 'Quick Actions';
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => runItem(item)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-start transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-bosla-primary/15 border border-bosla-borderActive text-bosla-ink'
                    : 'border border-transparent hover:bg-bosla-surfaceHover text-bosla-ink'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bosla-deep border border-bosla-line text-bosla-tealText">
                    {item.icon ||
                      (isCourse ? (
                        <BookOpen className="h-4 w-4" />
                      ) : isUser ? (
                        <User className="h-4 w-4" />
                      ) : isAction ? (
                        <Zap className="h-4 w-4" />
                      ) : (
                        <Command className="h-4 w-4" />
                      ))}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-bosla-ink truncate">
                      <bdi>{item.label}</bdi>
                    </p>
                    {item.subtitle && (
                      <p className="text-xs text-bosla-muted truncate">
                        <bdi>{item.subtitle}</bdi>
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-md bg-bosla-deep border border-bosla-line px-2 py-0.5 text-[11px] font-bold text-bosla-muted">
                    {item.category}
                  </span>
                  <ArrowEnterIcon className="h-3.5 w-3.5 text-bosla-tealText" />
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="flex items-center justify-between border-t border-bosla-line bg-bosla-deep px-4 py-2 text-[11px] text-bosla-muted">
        <span>
          {isEn ? 'Use ↑↓ arrows to navigate and Enter to run' : 'استخدم الأسهم ↑↓ للتنقل و Enter للتنفيذ'}
        </span>
        <span dir="ltr" className="font-mono text-bosla-tealText">
          Ctrl + K / Esc
        </span>
      </div>
    </dialog>
  );
}
