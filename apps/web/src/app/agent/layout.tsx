import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/app/admin/actions';
import { requireAgentUser } from '@/lib/session';

export const metadata: Metadata = { title: { default: 'Agent', template: '%s · Railivo Agent' } };

const LINKS = [
  { href: '/agent', label: 'Bilties' },
  { href: '/agent/loads', label: 'Loads' },
  { href: '/agent/deliveries', label: 'Deliveries' },
  { href: '/agent/balance', label: 'My To Pay' },
];

export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireAgentUser();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <Link href="/agent" className="text-lg font-bold text-brand-900">
              Railivo
            </Link>
            <p className="text-xs text-slate-500">{user.name}</p>
          </div>
          <div className="flex items-center gap-3">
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
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2" aria-label="Agent area">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5">{children}</main>
    </div>
  );
}
