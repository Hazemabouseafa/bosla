'use client';
import { useId, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Pencil } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { useModalDialog } from '@/components/ui/useModalDialog';
import { AlertBanner, Button, inputClassName } from '@/components/ui/primitives';

type Editable = {
  titleAr: string;
  titleEn?: string | null;
  descriptionAr?: string | null;
  articleContentAr?: string | null;
  type?: string;
  status?: string;
};
type UpdatedCourse = { id: string; draftVersion: Editable };
type Props = {
  courseId: string;
  item: Editable;
  lessonId?: string;
  disabled?: boolean;
  onSaved: (course: UpdatedCourse) => void;
};
export function QuickEdit({ courseId, item, lessonId, disabled, onSaved }: Props) {
  const { isEn, formatApiError } = useI18n();
  const { pushToast } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useModalDialog(open);
  const heading = useId();
  if (!item || item.status === 'SUBMITTED_FOR_REVIEW') return null;
  const action = lessonId
    ? isEn
      ? 'Edit lesson'
      : 'تعديل الدرس'
    : isEn
      ? 'Rename course'
      : 'تعديل اسم الكورس';
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (busy || disabled) return;
    const data = new FormData(event.currentTarget);
    const patch: Record<string, string> = {};
    for (const key of ['titleAr', 'titleEn', 'descriptionAr', 'articleContentAr'] as const) {
      if (!data.has(key)) continue;
      const value = String(data.get(key)).trim();
      if (key === 'titleAr' && value.length < (lessonId ? 2 : 3)) {
        setError(
          isEn ? 'Enter a longer name.' : lessonId ? 'اكتب حرفين على الأقل.' : 'اكتب ٣ حروف على الأقل.',
        );
        return;
      }
      if (value !== (item[key] ?? '').trim()) patch[key] = value;
    }
    if (!Object.keys(patch).length) {
      setOpen(false);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await apiFetch<UpdatedCourse>(
        '/instructor/courses/' + courseId + (lessonId ? '/lessons/' + lessonId : '/draft'),
        { method: lessonId ? 'PUT' : 'PATCH', body: JSON.stringify(patch) },
      );
      setOpen(false);
      onSaved(updated);
      pushToast(isEn ? 'Draft updated' : 'تم حفظ التعديل في المسودة', 'success');
    } catch (e) {
      const problem = e as { code?: string; message?: string };
      setError(
        formatApiError(problem?.code, problem?.message) ||
          (isEn ? 'Save failed. Try again.' : 'تعذر الحفظ. حاول مرة تانية.'),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        title={action}
        aria-label={action + ' — ' + item.titleAr}
        disabled={disabled}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-bosla-muted hover:bg-bosla-surfaceHover hover:text-bosla-ink disabled:opacity-50"
        onClick={(event) => {
          event.stopPropagation();
          setError('');
          setOpen(true);
        }}
      >
        <Pencil aria-hidden className="size-4" />
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            aria-labelledby={heading}
            dir={isEn ? 'ltr' : 'rtl'}
            className="m-auto max-h-[90dvh] w-[min(32rem,92vw)] overflow-y-auto rounded-2xl border border-bosla-line bg-bosla-surface p-5 text-bosla-ink shadow-xl backdrop:bg-black/50 sm:p-7"
            onCancel={(event) => {
              event.preventDefault();
              if (!busy) setOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <form onSubmit={save} className="space-y-5">
              <h2 id={heading} className="text-xl font-bold">
                {action}
              </h2>
              <label className="block">
                {isEn ? 'Arabic name' : lessonId ? 'اسم الدرس' : 'اسم الكورس'}
                <input
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  className={inputClassName + ' mt-2'}
                  name="titleAr"
                  dir="auto"
                  defaultValue={item.titleAr}
                  minLength={lessonId ? 2 : 3}
                  maxLength={200}
                  required
                />
              </label>
              {(!lessonId || item.titleEn || isEn) && (
                <label className="block">
                  {isEn ? 'English name' : 'الاسم بالإنجليزية'}
                  <input
                    name="titleEn"
                    dir="ltr"
                    className={inputClassName + ' mt-2'}
                    defaultValue={item.titleEn ?? ''}
                    maxLength={200}
                  />
                </label>
              )}
              {lessonId && (
                <label className="block">
                  {isEn ? 'Lesson description' : 'وصف الدرس'}
                  <textarea
                    rows={3}
                    className={inputClassName + ' mt-2'}
                    name="descriptionAr"
                    defaultValue={item.descriptionAr ?? ''}
                  />
                </label>
              )}
              {lessonId && item.type === 'ARTICLE' && (
                <label className="block">
                  {isEn ? 'Article' : 'نص الدرس'}
                  <textarea
                    rows={6}
                    className={inputClassName + ' mt-2'}
                    name="articleContentAr"
                    defaultValue={item.articleContentAr ?? ''}
                  />
                </label>
              )}
              <p className="text-sm leading-6 text-bosla-muted">
                {isEn
                  ? 'Changes stay in the draft until publication.'
                  : 'التعديل هيتحفظ في المسودة ويظهر للمتدربين بعد النشر.'}
              </p>
              {error && <AlertBanner tone="danger">{error}</AlertBanner>}
              <div className="flex gap-3">
                <Button type="submit" disabled={busy || disabled}>
                  {busy ? (isEn ? 'Saving…' : 'جارٍ الحفظ…') : isEn ? 'Save changes' : 'حفظ التعديلات'}
                </Button>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                  {isEn ? 'Cancel' : 'إلغاء'}
                </Button>
              </div>
            </form>
          </dialog>,
          document.body,
        )}
    </>
  );
}
