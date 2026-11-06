import { can } from '@railivo/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Splash } from '@/components/brand';
import { ThemeRoot } from '@/components/theme';
import { requireAdminUser } from '@/lib/session';
import { currentTheme } from '@/lib/theme';
import { AdminShell } from './admin-shell';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Railivo Admin' } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, theme] = await Promise.all([requireAdminUser(), currentTheme()]);
  const role = user.roles.includes('SUPER_ADMIN') ? 'Super admin' : (user.roleName ?? 'No role');

  return (
    <ThemeRoot theme={theme}>
      <Splash />
      <Suspense>
        <AdminShell
          user={{ name: user.name, role, permissions: user.permissions }}
          canCreateBilty={can(user.permissions, 'bilties', 'EDIT')}
          theme={theme}
        >
          {children}
        </AdminShell>
      </Suspense>
    </ThemeRoot>
  );
}
