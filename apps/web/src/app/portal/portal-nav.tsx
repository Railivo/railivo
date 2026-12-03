'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/portal', label: 'Home' },
  { href: '/portal/shipments', label: 'Shipments' },
  { href: '/portal/requests', label: 'Requests' },
  { href: '/portal/bills', label: 'Bills' },
  { href: '/portal/claims', label: 'Claims' },
  { href: '/portal/wallet', label: 'Wallet' },
  { href: '/portal/book', label: 'Book' },
];

export function PortalNav() {
  const path = usePathname();
  return (
    <nav className="flex items-center gap-1" aria-label="Portal">
      {ITEMS.map((i) => {
        const on = i.href === '/portal' ? path === '/portal' : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? 'page' : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
              on ? 'bg-ink text-white' : 'text-ink/70 hover:text-ink'
            }`}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
