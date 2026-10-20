import { can } from '@railivo/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Splash } from '@/components/brand';
import { requireAdminUser } from '@/lib/session';
import { AdminShell } from './admin-shell';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Railivo Admin' } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdminUser();
  const role = user.roles.includes('SUPER_ADMIN') ? 'Super admin' : (user.roleName ?? 'No role');

  return (
    <>
      <Splash />
      <Suspense>
        <AdminShell
          user={{ name: user.name, role, permissions: user.permissions }}
          canCreateBilty={can(user.permissions, 'bilties', 'EDIT')}
        >
          {children}
        </AdminShell>
      </Suspense>
    </>
  );
}
