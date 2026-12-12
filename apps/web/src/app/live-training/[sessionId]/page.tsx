import { PublicPageLayout } from '@/components/layout/SiteShell';
import { TrainingRoom } from '@/components/lms/TrainingRoom';

export default async function LiveRoomPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <PublicPageLayout isRolePortal><TrainingRoom sessionId={sessionId} /></PublicPageLayout>;
}
