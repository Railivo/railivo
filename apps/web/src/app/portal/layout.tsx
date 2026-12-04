import { KeyRound, LogOut } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/app/admin/actions';
import { BrandLogo, Splash } from '@/components/brand';
import { EnterToNext } from '@/components/enter-to-next';
import { PageTransition } from '@/components/motion';
import { ThemeRoot, ThemeToggle } from '@/components/theme';
import { requirePortalUser } from '@/lib/session';
import { currentTheme } from '@/lib/theme';
import { PortalNav } from './portal-nav';

export const metadata: Metadata = {
  title: { default: 'Your shipments', template: '%s · Railivo' },
  robots: { index: false },
};

/** The customer portal (decision 0038): a business customer's own shipments. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, theme] = await Promise.all([requirePortalUser(), currentTheme()]);
  return (
    <ThemeRoot theme={theme}>
      <Splash />
      <EnterToNext />
      <header className="sticky top-0 z-30 px-3 pt-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 rounded-full border border-white/70 bg-white/75 py-2 pr-2 pl-3 shadow-soft backdrop-blur-xl">
          <Link href="/portal" aria-label="Your shipments" className="flex items-center gap-2">
            <BrandLogo brand={user.brand} size={30} />
          </Link>
          <div className="hidden sm:block">
            <PortalNav />
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle initial={theme} />
            <span className="hidden max-w-40 truncate px-2 text-sm font-medium text-ink/70 md:block">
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
        {/* On phones the tabs get their own row, so nothing is pushed off the screen. */}
        <div className="mx-auto mt-2 flex max-w-5xl justify-center sm:hidden">
          <div className="rounded-full border border-white/70 bg-white/75 p-1 shadow-soft backdrop-blur-xl">
            <PortalNav />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-16">
        <PageTransition>{children}</PageTransition>
      </main>
    </ThemeRoot>
  );
}
