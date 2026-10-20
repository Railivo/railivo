import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/brand';
import { TrackForm } from './track-form';

export const metadata: Metadata = {
  title: 'Track your parcel',
  description: 'Track a Railivo railway parcel with the bilty number and mobile number.',
};

export default function TrackPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 py-6">
      <Link href="/" aria-label="Railivo home">
        <Logo size={32} />
      </Link>
      <h1 className="animate-blur-in mt-10 text-4xl font-extrabold tracking-tight text-ink">
        Track your parcel
      </h1>
      <p className="animate-fade mt-2 mb-6 text-sm text-slate-500 [animation-delay:120ms]">
        Enter the bilty number and the sender&apos;s or receiver&apos;s mobile number.
      </p>
      <TrackForm />
    </main>
  );
}
