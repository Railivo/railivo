import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand';
import { currentSite } from '@/lib/site';
import { StatusForm } from './status-form';

export const metadata: Metadata = {
  title: 'Check your booking request',
  robots: { index: false },
};

export default async function RequestStatusPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 py-6">
      <Link href="/" aria-label="Railivo home">
        <BrandLogo brand={(await currentSite()).brand} size={32} />
      </Link>
      <h1 className="animate-blur-in mt-10 text-4xl font-extrabold tracking-tight text-ink">
        Check your request
      </h1>
      <p className="animate-fade mt-2 mb-6 text-sm text-slate-500 [animation-delay:120ms]">
        Enter the request number and the mobile you booked with.
      </p>
      <StatusForm />
    </main>
  );
}
