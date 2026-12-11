import { AdminAvatarForm } from '@/components/admin/AdminAvatarForm';
import { AdminControlCenterWorkspace } from '@/components/admin/AdminControlCenterWorkspace';

export default function Page() {
  return <><div className="mx-auto max-w-5xl px-4 pt-5"><AdminAvatarForm /></div><AdminControlCenterWorkspace initialSection="settings" /></>;
}
