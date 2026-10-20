'use client';

import { PackageCheck, ScrollText, TrainFront, Wallet, Warehouse } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/agent', label: 'Bilties', icon: ScrollText },
  { href: '/agent/hub', label: 'Hub', icon: Warehouse, hubOnly: true },
  { href: '/agent/loads', label: 'Loads', icon: TrainFront },
  { href: '/agent/deliveries', label: 'Deliveries', icon: PackageCheck },
  { href: '/agent/balance', label: 'My To Pay', icon: Wallet },
];

/** Agent area sections as a floating dark dock, at the bottom of the phone screen. */
export function AgentNav({ loadingAgent = false }: { loadingAgent?: boolean }) {
  const pathname = usePathname();
  const active = (href: string) =>
    href === '/agent' ? pathname === '/agent' : pathname.startsWith(href);
  return (
    <nav
      aria-label="Agent area"
      className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-max gap-1 rounded-full bg-ink p-1.5 shadow-float"
    >
      {LINKS.filter((l) => loadingAgent || !l.hubOnly).map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={active(l.href) ? 'page' : undefined}
          className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${
            active(l.href) ? 'bg-white text-ink' : 'text-white/70 hover:text-white'
          }`}
        >
          <l.icon className="size-4" />
          <span>{l.label}</span>
        </Link>
      ))}
    </nav>
  );
}
