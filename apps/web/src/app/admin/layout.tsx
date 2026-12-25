import { AdminWorkspaceLayout } from '@/components/admin/AdminWorkspaceLayout';
import React from 'react';
import type { Metadata } from 'next';
import { ALL_BOSLA_FONT_VAR_CLASSES } from '@/lib/bosla-fonts';

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className={ALL_BOSLA_FONT_VAR_CLASSES}>
    <React.Suspense fallback={null}>
      <AdminWorkspaceLayout>{children}</AdminWorkspaceLayout>
    </React.Suspense>
  </div>;
}
