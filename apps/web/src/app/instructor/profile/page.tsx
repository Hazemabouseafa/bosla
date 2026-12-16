import { IntroEditor } from '@/components/instructor/TeachingDesk';
import { AdminAvatarForm } from '@/components/admin/AdminAvatarForm';
import { PublicPageLayout } from '@/components/layout/SiteShell';

export default function InstructorProfilePage() {
  return <PublicPageLayout isRolePortal><main className="mx-auto max-w-3xl px-4 py-12"><AdminAvatarForm /><IntroEditor /></main></PublicPageLayout>;
}
