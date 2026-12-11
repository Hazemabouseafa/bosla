'use client';

import { useState, type FormEvent } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { Button, Card, Field, inputClassName } from '@/components/ui/primitives';

export function AdminAvatarForm() {
  const { user, refreshSession, pushToast } = useAuth();
  const { isEn, formatApiError } = useI18n();
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('avatarUrl');
    const avatarUrl = typeof value === 'string' ? value.trim() || null : null;
    setBusy(true);
    try {
      await apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ avatarUrl }) });
      await refreshSession();
      pushToast(isEn ? 'Profile photo updated' : 'تم تحديث صورة الحساب', 'success');
    } catch (err: any) {
      pushToast(formatApiError(err?.code, err?.message) || (isEn ? 'Could not save photo' : 'تعذر حفظ الصورة'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="p-5">
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        {user?.avatarUrl && <img src={user.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />}
        <div className="min-w-48 flex-1">
          <Field id="admin-avatar-url" label={isEn ? 'Profile photo URL' : 'رابط صورة حساب الأدمن'}>
            <input id="admin-avatar-url" name="avatarUrl" type="url" dir="ltr" maxLength={500} defaultValue={user?.avatarUrl || ''} placeholder="https://" className={inputClassName} />
          </Field>
        </div>
        <Button type="submit" disabled={busy}>{isEn ? 'Save photo' : 'حفظ الصورة'}</Button>
      </form>
    </Card>
  );
}
