import type { HubDto } from '@railivo/shared';
import { KeyRound, LogOut } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/app/admin/actions';
import { BrandLogo, Splash } from '@/components/brand';
import { EnterToNext } from '@/components/enter-to-next';
import { PageTransition } from '@/components/motion';
import { ThemeRoot, ThemeToggle } from '@/components/theme';
import { adminFetch } from '@/lib/admin';
import { requireAgentUser } from '@/lib/session';
import { currentTheme } from '@/lib/theme';
import { AgentNav } from './agent-nav';

export const metadata: Metadata = { title: { default: 'Agent', template: '%s · Railivo Agent' } };

export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, theme] = await Promise.all([requireAgentUser(), currentTheme()]);
  // Loading agents (docs/PLAN.md 5.5a) also get the Hub page.
  const hubs = await adminFetch<HubDto[]>('/agent/hub').catch(() => [] as HubDto[]);
  return (
    <ThemeRoot theme={theme}>
      <Splash />
      <EnterToNext />
      <header className="sticky top-0 z-30 px-3 pt-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-full border border-white/70 bg-white/75 py-2 pr-2 pl-3 shadow-soft backdrop-blur-xl">
          <Link href="/agent" aria-label="Railivo agent home" className="flex items-center gap-2">
            <BrandLogo brand={user.brand} size={30} />
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle initial={theme} />
            <span className="hidden max-w-40 truncate px-2 text-sm font-medium text-ink/70 sm:block">
              {user.name}
            </span>
            <Link
              href="/account/password"
              aria-label="Change password"
              className="grid size-9 place-items-center rounded-full text-ink/70 hover:bg-black/5"
            >
              <KeyRound className="size-4" />
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="Log out"
                className="grid size-9 place-items-center rounded-full bg-ink text-white"
              >
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pt-6 pb-28">
        <PageTransition>{children}</PageTransition>
      </main>
      <AgentNav loadingAgent={hubs.length > 0} />
    </ThemeRoot>
  );
}
