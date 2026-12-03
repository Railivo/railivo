'use client';

import {
  BadgeIndianRupee,
  Images,
  Inbox,
  PackageCheck,
  Receipt,
  ScrollText,
  TrainFront,
  Wallet,
  WalletCards,
  Warehouse,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/agent', label: 'Bilties', icon: ScrollText, hint: 'Bilties from or to your stations' },
  {
    href: '/agent/work',
    label: 'Work',
    icon: Inbox,
    hint: 'Pickups and bookings the office gave you, to accept or give back',
  },
  {
    href: '/agent/hub',
    label: 'Hub',
    icon: Warehouse,
    hubOnly: true,
    hint: 'What is coming to your hub, and putting it on trains',
  },
  { href: '/agent/loads', label: 'Loads', icon: TrainFront, hint: 'Trains loading or arriving' },
  {
    href: '/agent/deliveries',
    label: 'Deliveries',
    icon: PackageCheck,
    hint: 'Parcels to hand over',
  },
  {
    href: '/agent/photos',
    label: 'Photos',
    icon: Images,
    hint: 'Parcel, loading and delivery photos at your stations',
  },
  {
    href: '/agent/charges',
    label: 'Charges',
    icon: Receipt,
    hubOnly: true,
    hint: 'Your loading charges and payments',
  },
  { href: '/agent/balance', label: 'My To Pay', icon: Wallet, hint: 'To Pay money you collected' },
  {
    href: '/agent/earnings',
    label: 'Earnings',
    icon: BadgeIndianRupee,
    hint: 'Your commission on delivered bilties, month by month',
  },
  {
    href: '/agent/wallet',
    label: 'Wallet',
    icon: WalletCards,
    hint: 'Money you keep with the office, and your credit',
  },
];

/** Agent area sections as a floating dark dock of icon-and-label tiles, at the bottom. */
export function AgentNav({ loadingAgent = false }: { loadingAgent?: boolean }) {
  const pathname = usePathname();
  const active = (href: string) =>
    href === '/agent' ? pathname === '/agent' : pathname.startsWith(href);
  return (
    <nav
      aria-label="Agent area"
      className="fixed inset-x-0 bottom-3 z-30 mx-auto flex w-max max-w-[calc(100vw-1.5rem)] gap-0.5 overflow-x-auto rounded-[26px] bg-ink p-1.5 shadow-float [scrollbar-width:none]"
    >
      {LINKS.filter((l) => loadingAgent || !l.hubOnly).map((l) => (
        <Link
          key={l.href}
          href={l.href}
          title={l.hint}
          aria-current={active(l.href) ? 'page' : undefined}
          className={`flex w-[54px] shrink-0 flex-col items-center gap-1 rounded-[20px] px-1 pt-2 pb-1.5 text-center transition sm:w-[72px] ${
            active(l.href) ? 'bg-white text-ink' : 'text-white/70 hover:text-white'
          }`}
        >
          <l.icon className="size-[18px]" aria-hidden="true" />
          <span className="text-[10.5px] leading-tight font-semibold">{l.label}</span>
        </Link>
      ))}
    </nav>
  );
}
