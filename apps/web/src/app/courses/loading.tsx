import { PublicPageLayout } from '@/components/layout/SiteShell';
import { SkeletonBlock } from '@/components/ui/primitives';

export default function CoursesLoading() {
  return (
    <PublicPageLayout>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6" aria-busy="true" role="status">
        <SkeletonBlock className="h-10 w-2/3 max-w-md" />
        <SkeletonBlock className="h-24 w-full" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map(index => (
            <div key={index} className="space-y-4">
              <SkeletonBlock className="aspect-video w-full" />
              <SkeletonBlock className="h-6 w-3/4" />
              <SkeletonBlock className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </PublicPageLayout>
  );
}
