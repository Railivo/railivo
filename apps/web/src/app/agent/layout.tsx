import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/app/admin/actions';
import { requireAgentUser } from '@/lib/session';

export const metadata: Metadata = { title: { default: 'Agent', template: '%s · Railivo Agent' } };

export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAgentUser();
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <div>
          <Link href="/agent" className="text-lg font-bold text-brand-900">
            Railivo
          </Link>
          <p className="text-xs text-slate-500">{user.name}</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/agent" className="text-sm text-slate-600 hover:text-slate-900">
            Bilties
          </Link>
          <Link href="/agent/loads" className="text-sm text-slate-600 hover:text-slate-900">
            Loads
          </Link>
          <Link href="/account/password" className="text-sm text-slate-600 hover:text-slate-900">
            Password
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
            >
              Log out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5">{children}</main>
    </div>
  );
}
