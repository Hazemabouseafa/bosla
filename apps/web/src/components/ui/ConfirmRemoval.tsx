'use client';

import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { Button, NativeModal } from './primitives';

interface RemovalProps {
  label: string;
  name: string;
  consequence: string;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  testId?: string;
}

export function ConfirmRemoval({ label, name, consequence, onConfirm, disabled, testId }: RemovalProps) {
  const { isEn } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function confirm() {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      pending.current = false;
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="ghost" disabled={disabled} data-testid={testId}
        className="text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
        aria-label={label + ' ' + name} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />{label}
      </Button>
      {open && createPortal(
        <NativeModal open title={label} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <p className="break-words text-lg font-bold">
              {isEn ? 'Confirm removal of ' : 'هل تريد حذف '}«<bdi>{name}</bdi>»{isEn ? '?' : '؟'}
            </p>
            <p className="text-sm leading-7 text-bosla-muted">{consequence}</p>
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                {isEn ? 'Cancel' : 'إلغاء'}
              </Button>
              <Button type="button" variant="danger" loading={busy} disabled={disabled} onClick={confirm}>
                {isEn ? 'Confirm deletion' : 'تأكيد الحذف'}
              </Button>
            </div>
          </div>
        </NativeModal>, document.body,
      )}
    </>
  );
}

export function DeleteCourseButton({ name, onConfirm }: Pick<RemovalProps, 'name' | 'onConfirm'>) {
  const { isEn } = useI18n();
  return (
    <ConfirmRemoval name={name} label={isEn ? 'Delete course' : 'حذف الكورس'}
      consequence={isEn
        ? 'This permanently deletes the course, all versions, sections and lessons. Courses with learners, payments or linked programs cannot be deleted.'
        : 'سيُحذف الكورس بكل نسخه وأقسامه ودروسه نهائيًا. لا يمكن حذف كورس مرتبط بمتدربين أو معاملات مالية أو برامج تدريبية.'}
      onConfirm={onConfirm} />
  );
}
