import type { StationRef } from '@railivo/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand';
import { apiFetch } from '@/lib/api';
import { currentSite } from '@/lib/site';
import { BookingForm } from './booking-form';

export const metadata: Metadata = {
  title: 'Book a railway parcel',
  description:
    'Book a railway parcel online: pickup or self-drop, a price estimate, and we call to confirm.',
};

export default async function BookPage() {
  const stations = await apiFetch<StationRef[]>(
    `/public/stations/${(await currentSite()).slug}`,
  ).catch(() => null);
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 py-6">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Railivo home">
          <BrandLogo brand={(await currentSite()).brand} size={32} />
        </Link>
        <Link href="/book/status" className="text-sm font-medium text-slate-600 hover:text-ink">
          Check a request
        </Link>
      </div>
      <h1 className="animate-blur-in mt-10 text-4xl font-extrabold tracking-tight text-ink">
        Book a railway parcel
      </h1>
      <p className="animate-fade mt-2 mb-6 text-sm text-slate-500 [animation-delay:120ms]">
        Tell us where and what. You’ll see a price estimate now; our office calls you to confirm and
        arrange pickup or drop.
      </p>
      {stations ? (
        <BookingForm stations={stations} />
      ) : (
        <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Booking is starting up, which can take up to a minute. Please reload the page.
        </p>
      )}
    </main>
  );
}
