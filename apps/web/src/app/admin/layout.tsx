import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminUser } from '@/lib/session';
import { logoutAction } from './actions';
import { AdminNav } from './admin-nav';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Railivo Admin' } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdminUser();

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <Link href="/admin" className="text-xl font-bold text-brand-900">
            Railivo
          </Link>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400 md:mt-1">
            Admin
          </p>
        </div>
        <AdminNav permissions={user.permissions} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-5 py-3">
          <div className="text-right">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">
              {user.roles.includes('SUPER_ADMIN') ? 'Super admin' : (user.roleName ?? 'No role')}
            </p>
          </div>
          <Link href="/account/password" className="text-sm text-slate-600 hover:text-slate-900">
            Password
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Log out
            </button>
          </form>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
