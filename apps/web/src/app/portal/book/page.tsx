import type { PartyAddressDto, StationRef } from '@railivo/shared';
import type { Metadata } from 'next';
import { BookingForm } from '@/app/book/booking-form';
import { PageHeader } from '@/components/ui';
import { adminFetch } from '@/lib/admin';

export const metadata: Metadata = { title: 'Book' };

export default async function PortalBook() {
  const [stations, places] = await Promise.all([
    adminFetch<StationRef[]>('/portal/stations'),
    adminFetch<PartyAddressDto[]>('/portal/addresses'),
  ]);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Book a parcel"
        description="Tell us where and what. You see an estimate now; the office confirms the price and pickup, then it appears under Requests and Shipments."
      />
      <BookingForm stations={stations} variant="portal" places={places} />
    </div>
  );
}
