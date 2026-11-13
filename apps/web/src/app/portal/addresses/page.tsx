import type { PartyAddressDto } from '@railivo/shared';
import type { Metadata } from 'next';
import { EmptyState, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';
import { AddAddressForm, RemoveAddressButton } from './address-forms';

export const metadata: Metadata = { title: 'Saved places' };

/** A customer's pickup places (decision 0040), chosen when they book a pickup. */
export default async function PortalAddresses() {
  const places = await adminFetch<PartyAddressDto[]>('/portal/addresses');
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Saved places"
        description="Where we pick up from. Choose one when you book a pickup, instead of typing it again."
        back={{ href: '/portal/book', label: 'Book' }}
      />
      {places.length ? (
        <ul className="space-y-2">
          {places.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-soft"
            >
              <div className="min-w-0">
                <p className="font-semibold text-ink">{p.label}</p>
                <p className="text-sm text-slate-600">
                  {p.address} · {p.pincode}
                </p>
                {p.contactName || p.contactMobile ? (
                  <p className="text-xs text-slate-500">
                    Contact: {[p.contactName, p.contactMobile].filter(Boolean).join(', ')}
                  </p>
                ) : null}
              </div>
              <RemoveAddressButton id={p.id} label={p.label} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No saved places yet">
          Add the places you send from most, like your shop or godown.
        </EmptyState>
      )}
      <AddAddressForm />
    </div>
  );
}
