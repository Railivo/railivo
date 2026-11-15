import type { PartyAddressDto, PortalBookAgainDto, StationRef } from '@railivo/shared';
import type { Metadata } from 'next';
import { BookingForm } from '@/app/book/booking-form';
import { LinkButton, PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Book' };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PortalBook({
  searchParams,
}: {
  searchParams: Promise<{ again?: string; bilty?: string }>;
}) {
  const { again, bilty } = await searchParams;
  const [stations, places, initial] = await Promise.all([
    adminFetch<StationRef[]>('/portal/stations'),
    adminFetch<PartyAddressDto[]>('/portal/addresses'),
    // "Book again" from one of their requests (decision 0047); a wrong id just starts empty.
    again && UUID.test(again)
      ? adminFetch<PortalBookAgainDto>(`/portal/requests/${again}/again`).catch(() => undefined)
      : bilty && UUID.test(bilty)
        ? adminFetch<PortalBookAgainDto>(`/portal/bilties/${bilty}/again`).catch(() => undefined)
        : Promise.resolve(undefined),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Book a parcel"
        description="Tell us where and what. You see an estimate now; the office confirms the price and pickup, then it appears under Requests and Shipments."
        actions={
          <LinkButton
            href="/portal/book/bulk"
            variant="secondary"
            hint="Send many bookings at once from a spreadsheet (CSV). Each becomes its own request."
          >
            Book many at once
          </LinkButton>
        }
      />
      <BookingForm stations={stations} variant="portal" places={places} initial={initial} />
    </div>
  );
}
