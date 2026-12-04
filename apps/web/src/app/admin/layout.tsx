import { can } from '@railivo/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Splash } from '@/components/brand';
import { EnterToNext } from '@/components/enter-to-next';
import { ThemeRoot } from '@/components/theme';
import { adminFetch } from '@/lib/admin';
import { requireAdminUser } from '@/lib/session';
import { currentTheme } from '@/lib/theme';
import { AdminShell } from './admin-shell';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Railivo Admin' } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, theme] = await Promise.all([requireAdminUser(), currentTheme()]);
  const role = user.roles.includes('SUPER_ADMIN') ? 'Super admin' : (user.roleName ?? 'No role');
  // What is waiting for the office, as badges in the dock. A failure only hides the badges.
  const seesBilties = can(user.permissions, 'bilties', 'VIEW');
  const [newRequirements, pendingApprovals, openClaims] = seesBilties
    ? await Promise.all([
        adminFetch<{ count: number }>('/requirements/new-count')
          .then((r) => r.count)
          .catch(() => 0),
        adminFetch<unknown[]>('/approvals?status=PENDING')
          .then((r) => r.length)
          .catch(() => 0),
        adminFetch<{ count: number }>('/claims/open-count')
          .then((r) => r.count)
          .catch(() => 0),
      ])
    : [0, 0, 0];

  return (
    <ThemeRoot theme={theme}>
      <Splash />
      <EnterToNext />
      <Suspense>
        <AdminShell
          user={{
            name: user.name,
            role,
            permissions: user.permissions,
            platform: user.platform,
            features: user.features,
            brand: user.brand,
          }}
          canCreateBilty={can(user.permissions, 'bilties', 'EDIT')}
          theme={theme}
          counts={{
            '/admin/requirements': newRequirements,
            '/admin/approvals': pendingApprovals,
            '/admin/claims': openClaims,
          }}
        >
          {children}
        </AdminShell>
      </Suspense>
    </ThemeRoot>
  );
}
