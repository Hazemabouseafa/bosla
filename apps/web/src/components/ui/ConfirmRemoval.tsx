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
  finalWarning?: string;
  destinations?: Array<{id: string; name: string}>;
  onMoveAndRemove?: (destination: string) => Promise<void>;
}

export function ConfirmRemoval({ label, name, consequence, onConfirm, disabled, testId, finalWarning, destinations, onMoveAndRemove }: RemovalProps) {
  const { isEn } = useI18n();
  const [open, setOpen] = useState(false);
  const [finalStage, setFinalStage] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [destination, setDestination] = useState('');
  const choosing = !!destinations?.length && !!onMoveAndRemove;

  async function confirm() {
    if (pending.current || disabled) return;
    if (finalWarning && !finalStage) {
      setFinalStage(true);
      return;
    }
    if (finalWarning && typed.trim() !== name.trim()) return;
    pending.current = true;
    setBusy(true);
    try {
      if (choosing && destination !== 'delete') {
        if (!destination) return;
        await onMoveAndRemove(destination);
      } else await onConfirm();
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
        aria-label={label + ' ' + name} aria-haspopup="dialog" onClick={() => { setTyped(''); setDestination(''); setFinalStage(false); setOpen(true); }}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />{label}
      </Button>
      {open && createPortal(
        <NativeModal open title={finalStage ? (isEn ? 'Final warning' : 'تحذير أخير قبل حذف الكورس') : label} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <p className="break-words text-lg font-bold">
              {isEn ? 'Confirm removal of ' : 'هل تريد حذف '}«<bdi>{name}</bdi>»{isEn ? '?' : '؟'}
            </p>
            {choosing && <label className="block space-y-2 text-sm font-bold">
              <span>{isEn ? 'What happens to the lessons?' : 'ماذا تريد أن تفعل بالدروس؟'}</span>
              <select className="block min-h-11 w-full rounded-xl border border-bosla-line bg-bosla-surface px-3 text-bosla-ink"
                value={destination} onChange={e => setDestination(e.target.value)} disabled={busy}>
                <option disabled value="">{isEn ? 'Choose an action' : 'اختر قبل الحذف'}</option>
                {destinations?.map(d => <option key={d.id} value={d.id}>{isEn ? 'Move to ' : 'انقل إلى '}{d.name}</option>)}
                <option value="delete">{isEn ? 'Delete lessons too' : 'احذف الدروس مع القسم'}</option>
              </select>
            </label>}
            {(!choosing || destination === 'delete') && <p className="text-sm leading-7 text-bosla-muted">{finalStage ? finalWarning : consequence}</p>}
            {finalStage && (
              <label className="block space-y-2 text-sm font-bold">
                <span>{isEn ? 'Type the exact course name to confirm' : 'اكتب اسم الكورس كما هو لتأكيد الحذف'}</span>
                <input autoFocus autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)}
                  className="block min-h-11 w-full rounded-lg border border-bosla-line bg-bosla-surface px-3 text-bosla-ink" />
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                {isEn ? 'Cancel' : 'إلغاء'}
              </Button>
              <Button type="button" variant="danger" loading={busy} disabled={disabled || (choosing && !destination) || (finalStage && typed.trim() !== name.trim())} onClick={confirm}>
                {choosing && destination && destination !== 'delete' ? (isEn ? 'Move lessons and delete section' : 'نقل الدروس وحذف القسم') : finalWarning && !finalStage ? (isEn ? 'Review deletion' : 'متابعة لمراجعة الحذف')
                  : (isEn ? 'Confirm deletion' : 'تأكيد الحذف')}
              </Button>
            </div>
          </div>
        </NativeModal>, document.body,
      )}
    </>
  );
}

export function DeleteCourseButton({ name, onConfirm, impact }: Pick<RemovalProps, 'name' | 'onConfirm'> & { impact?: string }) {
  const { isEn } = useI18n();
  return (
    <ConfirmRemoval name={name} label={isEn ? 'Delete course' : 'حذف الكورس'}
      finalWarning={impact ? (isEn
        ? 'Access will stop for everyone. Unlinked courses are permanently deleted. Linked records are retained for history.'
        : 'سيتوقف الوصول للكورس للجميع. سيُحذف الكورس غير المرتبط بسجلات نهائيًا. لو فيه سجلات مرتبطة، هنحتفظ بيها مع إخفاء الكورس.') : undefined}
      consequence={impact || (isEn
        ? 'This permanently deletes the course, all versions, sections and lessons. Courses with learners, payments or linked programs cannot be deleted.'
        : 'سيُحذف الكورس بكل نسخه وأقسامه ودروسه نهائيًا. لا يمكن حذف كورس مرتبط بمتدربين أو معاملات مالية أو برامج تدريبية.')}
      onConfirm={onConfirm} />
  );
}
