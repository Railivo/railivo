'use client';

import type { BrandDto, Permissions, PlanFeature } from '@railivo/shared';
import { ChevronDown, KeyRound, LogOut, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrandLogo } from '@/components/brand';
import { PageTransition } from '@/components/motion';
import { ThemeToggle } from '@/components/theme';
import { logoutAction } from './actions';
import { activeFor, matchScore, type NavSection, visibleSections } from './nav-config';

/** Section tabs with a black pill that slides to the active one. */
function SectionTabs({ sections, active }: { sections: NavSection[]; active: string | undefined }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const el = wrap.current?.querySelector<HTMLElement>(`[data-key="${active}"]`);
      setPill(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
      el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [active]);

  return (
    <nav
      aria-label="Sections"
      className="order-last w-full min-w-0 overflow-x-auto [scrollbar-width:none] md:order-none md:w-auto md:flex-1"
    >
      <div
        ref={wrap}
        className="relative mx-auto flex w-max items-center gap-1 rounded-full bg-black/[0.04] p-1"
      >
        {pill ? (
          <span
            aria-hidden="true"
            className="absolute top-1 bottom-1 rounded-full bg-ink shadow-float transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ left: pill.left, width: pill.width }}
          />
        ) : null}
        {sections.map((s) => (
          <Link
            key={s.key}
            data-key={s.key}
            href={s.items[0]?.href ?? '/admin'}
            aria-current={s.key === active ? 'page' : undefined}
            className={`relative z-10 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
              s.key === active ? 'text-white' : 'text-ink/70 hover:text-ink'
            }`}
          >
            {s.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** The current section's pages as a floating dark dock: a column on wide screens, a row on phones. */
function Dock({
  section,
  pathname,
  search,
  counts,
}: {
  section: NavSection | undefined;
  pathname: string;
  search: string;
  /** Things waiting, by page address, shown as a badge on its icon. */
  counts: Record<string, number>;
}) {
  if (!section) return null;
  const activeHref = section.items.reduce<{ href: string; score: number }>(
    (best, item) => {
      const score = matchScore(item, pathname, search);
      return score > best.score ? { href: item.href, score } : best;
    },
    { href: '', score: -1 },
  ).href;
  return (
    <nav
      aria-label={`${section.label} pages`}
      className="fixed inset-x-0 bottom-3 z-30 mx-auto flex w-max max-w-[calc(100vw-1.5rem)] gap-0.5 overflow-x-auto rounded-[26px] bg-ink p-1.5 shadow-float [scrollbar-width:none] md:sticky md:top-28 md:bottom-auto md:mx-0 md:w-[84px] md:flex-col md:overflow-visible"
    >
      {section.items.map((item) => {
        const Icon = item.icon;
        const active = item.href === activeHref;
        const waiting = counts[item.href] ?? 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            title={
              waiting
                ? `${item.hint ?? item.label} (${waiting} waiting)`
                : (item.hint ?? item.label)
            }
            aria-current={active ? 'page' : undefined}
            className={`flex w-[68px] shrink-0 flex-col items-center gap-1 rounded-[20px] px-1 pt-2 pb-1.5 text-center transition-all duration-200 md:w-full ${
              active ? 'bg-white text-ink' : 'text-white/70 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="relative">
              <Icon className="size-[18px]" strokeWidth={2} aria-hidden="true" />
              {waiting ? (
                <span className="absolute -top-2 -right-3 grid h-4 min-w-4 place-items-center rounded-full bg-brand-600 px-1 text-[10px] leading-none font-bold text-white tabular-nums">
                  {waiting > 99 ? '99+' : waiting}
                </span>
              ) : null}
            </span>
            <span className="line-clamp-2 text-[10.5px] leading-tight font-semibold">
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function UserMenu({ name, role }: { name: string; role: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full py-1 pr-2 pl-1 hover:bg-black/5"
      >
        <span className="grid size-9 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">
          {initials}
        </span>
        <span className="hidden text-left leading-tight lg:block">
          <span className="block text-sm font-semibold text-ink">{name}</span>
          <span className="block text-xs text-ink/55">{role}</span>
        </span>
        <ChevronDown className="size-4 text-ink/50" />
      </button>
      {open ? (
        <div
          role="menu"
          className="animate-[rise_0.25s_cubic-bezier(0.22,1,0.36,1)] absolute right-0 mt-2 w-56 rounded-2xl border border-white bg-white p-1.5 shadow-float"
        >
          <p className="px-3 py-2 text-xs text-ink/55 lg:hidden">
            {name} · {role}
          </p>
          <Link
            href="/account/password"
            role="menuitem"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink hover:bg-canvas"
          >
            <KeyRound className="size-4" /> Change password
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-red-700 hover:bg-red-50"
            >
              <LogOut className="size-4" /> Log out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

export function AdminShell({
  user,
  canCreateBilty,
  theme,
  counts = {},
  children,
}: {
  user: {
    name: string;
    role: string;
    permissions: Permissions;
    platform?: boolean;
    features?: PlanFeature[] | null;
    brand?: BrandDto | null;
  };
  canCreateBilty: boolean;
  theme: 'light' | 'dark';
  /** Waiting work by page address, for the dock badges. */
  counts?: Record<string, number>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const sections = visibleSections(user.permissions, user.platform, user.features ?? null);
  const active = activeFor(sections, pathname, search);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[28px] border border-white/70 bg-white/75 py-2 pr-2 pl-3 shadow-soft backdrop-blur-xl md:flex-nowrap md:rounded-full">
          <Link href="/admin" className="shrink-0" aria-label="Railivo home">
            <span className="hidden sm:inline">
              <BrandLogo brand={user.brand} size={34} />
            </span>
            <span className="sm:hidden">
              <BrandLogo brand={user.brand} size={30} />
            </span>
          </Link>
          <SectionTabs sections={sections} active={active?.section.key} />
          <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
            {canCreateBilty ? (
              <Link
                href="/admin/bilties/new"
                className="hidden items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700 md:inline-flex"
              >
                <Plus className="size-4" strokeWidth={2.5} /> Bilty
              </Link>
            ) : null}
            <ThemeToggle initial={theme} />
            <UserMenu name={user.name} role={user.role} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1440px] gap-6 px-3 sm:px-5">
        <aside className="hidden pt-6 md:block">
          <Dock
            section={active?.section ?? sections[0]}
            pathname={pathname}
            search={search}
            counts={counts}
          />
        </aside>
        <div className="md:hidden">
          <Dock
            section={active?.section ?? sections[0]}
            pathname={pathname}
            search={search}
            counts={counts}
          />
        </div>
        <main className="min-w-0 flex-1 pt-6 pb-28 md:pb-12">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
