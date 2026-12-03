import type { Metadata } from 'next';
import Link from 'next/link';
import { BrandLogo } from '@/components/brand';
import { buttonClass, Card } from '@/components/ui';
import { currentSite } from '@/lib/site';

export const metadata: Metadata = { title: 'Request sent', robots: { index: false } };

export default async function BookingDonePage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string }>;
}) {
  const { n } = await searchParams;
  const number = n && /^[A-Z0-9/-]{5,40}$/i.test(n) ? n : null;
  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 py-6">
      <Link href="/" aria-label="Railivo home">
        <BrandLogo brand={(await currentSite()).brand} size={32} />
      </Link>
      <h1 className="animate-blur-in mt-10 text-4xl font-extrabold tracking-tight text-ink">
        Request sent
      </h1>
      <Card className="mt-6 space-y-4 p-6">
        {number ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Your request number
            </p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-ink">{number}</p>
          </div>
        ) : null}
        <ol className="space-y-2 text-sm text-slate-700">
          <li>1. Our office calls you on your mobile to confirm the price and the date.</li>
          <li>2. We arrange pickup, or tell you where and when to drop it at the station.</li>
          <li>3. You get a bilty (LR) number to track the parcel all the way.</li>
        </ol>
        <div className="flex flex-wrap gap-3">
          <Link href="/book/status" className={buttonClass('primary')}>
            Check this request
          </Link>
          <Link href="/book" className={buttonClass('secondary')}>
            Book another
          </Link>
        </div>
      </Card>
    </main>
  );
}
