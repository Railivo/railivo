import type { Metadata } from 'next';
import Link from 'next/link';
import { TrackForm } from './track-form';

export const metadata: Metadata = {
  title: 'Track your parcel',
  description: 'Track a Railivo railway parcel with the bilty number and mobile number.',
};

export default function TrackPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 py-10">
      <Link href="/" className="text-lg font-bold text-brand-900">
        Railivo
      </Link>
      <h1 className="mt-6 text-2xl font-semibold text-slate-900">Track your parcel</h1>
      <p className="mt-1 mb-6 text-sm text-slate-500">
        Enter the bilty number and the sender&apos;s or receiver&apos;s mobile number.
      </p>
      <TrackForm />
    </main>
  );
}
