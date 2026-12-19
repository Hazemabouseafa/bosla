'use client';
import { TextInput } from '@/components/ui/FormControls';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, uploadCourseImage } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';
import { AlertBanner, Button, Card, Field } from '@/components/ui/primitives';

export function AdminAvatarForm({ brand = false }: { brand?: boolean }) {
  const router = useRouter();
  const { user, refreshSession } = useAuth();
  const { isEn, formatApiError } = useI18n();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean }>();
  const id = brand ? 'brand-upload' : 'profile-photo-upload';
  const label = brand ? (isEn ? 'Academy logo' : 'لوجو الأكاديمية') : (isEn ? 'Profile photo' : 'صورة البروفايل');
  async function removePhoto() {
    setBusy(true);
    try {
      await apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ avatarUrl: null }) });
      await refreshSession();
      setStatus({ error: false, text: isEn ? 'Photo removed.' : 'تم حذف الصورة.' });
    } catch {
      setStatus({ error: true, text: isEn ? 'Unable to remove photo.' : 'تعذر حذف الصورة.' });
    } finally { setBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('image');
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      setStatus({ error: true, text: isEn ? 'Choose an image under 10 MB.' : 'اختار صورة حجمها أقل من ١٠ ميجابايت.' });
      return;
    }
    setBusy(true);
    setStatus(undefined);
    try {
      const { url } = await uploadCourseImage(file);
      if (brand) {
        await apiFetch('/admin/settings/website_brand', { method: 'PUT', body: JSON.stringify({ logoUrl: url }) });
        router.refresh();
      } else {
        await apiFetch('/auth/profile', { method: 'PATCH', body: JSON.stringify({ avatarUrl: url }) });
        await refreshSession();
      }
      form.reset();
      setStatus({ error: false, text: isEn ? 'Image updated.' : 'تم تحديث الصورة.' });
    } catch (err: any) {
      setStatus({ error: true, text: formatApiError(err?.code, err?.message) || (isEn ? 'Could not save image.' : 'تعذر حفظ الصورة.') });
    } finally { setBusy(false); }
  }
  return <Card className="space-y-4 p-5">
    <h2 className="text-lg font-extrabold">{label}</h2>
    {status && <AlertBanner tone={status.error ? 'danger' : 'success'}>{status.text}</AlertBanner>}
    <form method="post" onSubmit={save} className="flex flex-wrap items-end gap-3">
      {brand ? <BoslaBrandLogo /> : user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-14 w-14 rounded-full object-cover" /> : null}
      <div className="min-w-48 flex-1"><Field id={id} label={isEn ? 'Choose an image' : 'اختار صورة'} required>
        <TextInput id={id} name="image" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required  />
      </Field></div>
      <Button type="submit" disabled={busy || !user}>{isEn ? 'Save image' : 'حفظ الصورة'}</Button>
      {!brand && user?.avatarUrl && <Button type="button" disabled={busy} onClick={removePhoto}>
        {isEn ? 'Remove photo' : 'حذف الصورة'}
      </Button>}
    </form>
  </Card>;
}
