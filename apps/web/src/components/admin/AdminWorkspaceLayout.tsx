'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ADMIN_NAV_DESCRIPTORS, resolveLegacyAdminRedirectUrl } from './AdminNavMap';
import { AdminControlCenterWorkspace } from './AdminControlCenterWorkspace';

export function AdminWorkspaceLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname().replace(/\/$/, '');
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const redirect = pathname === '/admin'
    ? resolveLegacyAdminRedirectUrl(new URLSearchParams(params.toString())) : null;
  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (redirect) return null;
  const route = ADMIN_NAV_DESCRIPTORS.find(item => item.href === pathname);
  if (!route) return children;

  // Keep shared data in memory only while the same staff identity and grants are active.
  const scope = JSON.stringify([user?.id, user?.role, user?.roles, user?.permissions]);
  return <AdminControlCenterWorkspace key={scope} initialSection={route.section}>
    {children}
  </AdminControlCenterWorkspace>;
}
